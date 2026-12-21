// Guards the promises in SECURITY.md so a later change cannot quietly break them.
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const root = path.join(__dirname, "..");
const read = (name) => fs.readFileSync(path.join(root, name), "utf8");
const scripts = ["guard.js", "csv.js", "payout.js", "sample.js", "app.js"];
const html = read("index.html");

test("the page forbids all network requests and unsafe script sinks", () => {
  const policy = html.match(/http-equiv="Content-Security-Policy"\s+content="([^"]+)"/)[1];
  assert.match(policy, /default-src 'none'/);
  assert.match(policy, /script-src 'self'(;|$)/);
  assert.match(policy, /form-action 'none'/);
  assert.match(policy, /require-trusted-types-for 'script'/);
  assert.doesNotMatch(policy, /unsafe-inline|unsafe-eval|https?:|\*|connect-src/);
});

test("the page loads nothing from another site", () => {
  const loaded = [...html.matchAll(/<(?:script|link|img|iframe)[^>]*\s(?:src|href)="([^"]+)"/g)].map((m) => m[1]);
  assert.ok(loaded.length > 0);
  for (const url of loaded) assert.doesNotMatch(url, /^(https?:)?\/\//, `${url} is loaded from another site`);
});

test("the page has no inline scripts, handlers, or styles", () => {
  assert.doesNotMatch(html, /<script(?![^>]*\ssrc=)[^>]*>/);
  assert.doesNotMatch(html, /\son[a-z]+\s*=/i);
  assert.doesNotMatch(html, /\sstyle\s*=|<style/i);
});

test("the frame guard runs before every other script", () => {
  const order = [...html.matchAll(/<script src="([^"]+)"/g)].map((m) => m[1]);
  assert.deepEqual(order, scripts);
});

test("scripts never build HTML from text, run text as code, store data, or call out", () => {
  const banned =
    /innerHTML|outerHTML|insertAdjacentHTML|document\.write|\beval\s*\(|new Function|localStorage|sessionStorage|indexedDB|document\.cookie|\bfetch\s*\(|XMLHttpRequest|WebSocket|sendBeacon|importScripts|\bimport\s*\(/;
  for (const name of scripts) assert.doesNotMatch(read(name), banned, `${name} uses a banned API`);
});

test("the numbers and the file never reach the address bar or browser history", () => {
  for (const name of scripts) assert.doesNotMatch(read(name), /pushState|replaceState|location\.(hash|href|assign|replace)/);
});

test("the export neutralizes spreadsheet formulas but keeps real numbers", () => {
  const { serialize } = require("../csv.js");
  const out = serialize([["=1+1", "+1", "-1", "@SUM(A1)", "\tx", "plain", -12.5]]);
  assert.equal(out.trim(), "'=1+1,'+1,'-1,'@SUM(A1),'\tx,plain,-12.5");
});

test("every download goes through the safe CSV writer", () => {
  const app = read("app.js");
  const blobs = [...app.matchAll(/new Blob\(([^\n]*)/g)].map((m) => m[1]);
  assert.equal(blobs.length, 1);
  assert.match(blobs[0], /Csv\.serialize\(/);
  assert.doesNotMatch(app, /data:text|encodeURIComponent/);
});

test("the export keeps hostile partner names and terms as text", () => {
  const { serialize } = require("../csv.js");
  const { batch } = require("../payout.js");
  const deal = { model: "flat", rate: 30, deductions: 0, guarantee: 0, cap: null, threshold: 0 };
  const hostile = ['=HYPERLINK("x")', "+1+1", "-2+3", "@SUM(A1)", "<script>alert(1)</script>"];
  const result = batch(
    deal,
    hostile.map((cell) => ({ partner: cell, gross: 100, terms: { rate: cell, cap: cell, balance: cell } })),
  );
  // A formula or markup in a terms cell is never used as a number.
  assert.equal(result.rows.length, 0);
  assert.equal(result.problems.length, hostile.length);
  for (const problem of result.problems) {
    // The reason never repeats what the cell held.
    assert.doesNotMatch(problem.reason, /[=+@<>()]|script|HYPERLINK|SUM/);
  }
  const lines = serialize(result.problems.map((problem) => [problem.partner, problem.reason])).trim().split(/\r?\n/);
  for (const line of lines.slice(0, 4)) assert.match(line, /^"?'/);
});

test("hostile tiers text is never used, repeated, or written to the export", () => {
  const { serialize } = require("../csv.js");
  const { batch, parseTiers, formatTiers } = require("../payout.js");
  const deal = { model: "flat", rate: 30, deductions: 0, guarantee: 0, cap: null, threshold: 0 };
  const hostile = [
    '=HYPERLINK("x")',
    "+1+1",
    "@SUM(A1)",
    "<script>alert(1)</script>",
    "<img src=x onerror=alert(1)> to 100; 5% above",
    "20% to =1+1; 5% above",
    "20% to 100; =cmd|x above",
    "20% to 100; 5% above (<b>whole</b>)",
    "__proto__ to constructor; 5% above",
    "20% to 100; 5% above\n=1+1",
  ];
  const result = batch(
    deal,
    hostile.map((cell) => ({ partner: cell, gross: 100, terms: { tiers: cell } })),
  );
  assert.equal(result.rows.length, 0);
  assert.equal(result.problems.length, hostile.length);
  for (const problem of result.problems) {
    assert.doesNotMatch(problem.reason, /[=+@<>()|_]|script|HYPERLINK|SUM|img|onerror|proto|cmd/);
  }
  // The export writes tiers from the numbers that were read, never from the
  // cell, so the text is always digits, a few fixed words, and punctuation.
  const safe = /^(\d+(\.\d+)?% (to \d+(\.\d+)?; |above))+ \((marginal|whole)\)$/;
  for (const text of ["20% to $10,000; 30% above", "0.5% to 1; 2% to 3.5; 100% above (WHOLE)", "5% above"]) {
    const read = parseTiers(text);
    const written = formatTiers(read.tiers, read.tierMode);
    assert.match(written, safe);
    assert.equal(serialize([[written]]), written);
  }
});

test("a long or deeply repeated tiers cell is refused quickly", () => {
  const { parseTiers } = require("../payout.js");
  const started = Date.now();
  for (const cell of ["1% to 1; ".repeat(200000), " ".repeat(300) + "to" + " ".repeat(300), "5% " + "to ".repeat(120) + "above", ";".repeat(399), "a to ".repeat(79) + "b"]) {
    assert.ok(parseTiers(cell).error);
  }
  assert.ok(Date.now() - started < 1000);
});

test("both downloads are saved by one function, and no script opens a window", () => {
  const app = read("app.js");
  assert.equal([...app.matchAll(/\.download = /g)].length, 1);
  assert.equal([...app.matchAll(/createObjectURL\(/g)].length, 1);
  assert.match(app, /saveCsv\(rows, "partner-payouts\.csv"\)/);
  assert.match(app, /saveCsv\(rows, "partner-statements\.csv"\)/);
  for (const name of scripts) assert.doesNotMatch(read(name), /window\.open|\.open\(|document\.domain|postMessage|execCommand/, `${name} opens a window or talks to one`);
});

test("statements keep hostile partner names as text and never repeat a bad cell", () => {
  const { serialize, parse } = require("../csv.js");
  const { batch, statement } = require("../payout.js");
  const deal = { model: "flat", rate: 30, deductions: 5, guarantee: 0, cap: null, threshold: 50 };
  const hostile = ['=HYPERLINK("x")', "+1+1", "-2+3", "@SUM(A1)", "\t=1+1", "<script>alert(1)</script>", '"><img src=x onerror=alert(1)>', "__proto__", "constructor"];
  const result = batch(
    deal,
    hostile.flatMap((cell) => [
      { partner: cell, gross: 100, terms: { rate: "40%", balance: "5" } },
      { partner: cell, gross: 100, terms: {} },
    ]),
    { combine: true },
  );
  assert.equal(result.rows.length, hostile.length);
  // The statement holds numbers and fixed words only. The name is not in it.
  const rows = [];
  for (const row of result.rows) {
    assert.equal(row.count, 2);
    const parts = statement(row);
    assert.doesNotMatch(JSON.stringify(parts), /HYPERLINK|SUM|script|onerror|proto|constructor/);
    for (const line of parts.lines) {
      assert.equal(typeof line.amount, "number");
      rows.push([row.partner, "Statement", line.kind, "", line.amount]);
    }
  }
  // Written the way the statements download writes them, every formula-like
  // name gets its leading apostrophe on every line, and reads back as text.
  const text = serialize(rows);
  const back = parse("Partner,Section,Line,Detail,Amount\r\n" + text);
  assert.equal(back.rows.length, rows.length);
  for (const line of back.rows) {
    assert.doesNotMatch(line[0], /^[=+\-@\t\r]/);
    assert.ok(hostile.includes(line[0]) || hostile.includes(line[0].slice(1)));
  }
  assert.equal(back.rows.filter((line) => line[0].startsWith("'")).length, rows.filter((row) => /^[=+\-@\t]/.test(row[0])).length);
});

test("the statement says it is an estimate and carries no payment details", () => {
  const app = read("app.js");
  assert.match(app, /var STATEMENT_NOTE = "This is an estimate worked out from the terms entered\. It is not an invoice\.";/);
  assert.match(app, /make\("p", "statement-note", STATEMENT_NOTE\)/);
  assert.match(app, /rows\.push\(\[item\.partner, "Note", STATEMENT_NOTE, "", ""\]\)/);
  assert.doesNotMatch(app, /\b(iban|swift|routing|account number|bank|wire|remit|invoice number|due date)\b/i);
  const section = html.match(/<section id="statement"[\s\S]*?<\/section>/)[0];
  assert.doesNotMatch(section, /<img|<svg|<a\s|logo/i);
});

test("a 50,000 row file with hostile names is paid, added up, and turned into statements quickly", () => {
  const { batch, statement } = require("../payout.js");
  const deal = { model: "flat", rate: 30, deductions: 5, guarantee: 0, cap: null, threshold: 50 };
  const rows = [];
  for (let i = 0; i < 50000; i++) {
    rows.push({
      partner: (i % 3 === 0 ? "=cmd|" : "<b>") + (i % 30000),
      gross: 100 + (i % 7),
      terms: { rate: i % 2 ? "35%" : "", tiers: i % 2 ? "" : "20% to 100; 40% above", cap: "500", balance: "" },
    });
  }
  const started = Date.now();
  const each = batch(deal, rows);
  const added = batch(deal, rows, { combine: true });
  let lines = 0;
  for (const row of each.rows) lines += statement(row).lines.length;
  assert.ok(Date.now() - started < 3000, "took " + (Date.now() - started) + " ms");
  assert.equal(each.rows.length + each.skipped, 50000);
  assert.deepEqual(added.combined, { rows: 50000, partners: 30000 });
  assert.ok(lines > 400000);
});

test("the chart is built node by node, with no inline styles or handlers", () => {
  for (const name of scripts) {
    const text = read(name);
    assert.doesNotMatch(text, /\.style\b|cssText|setAttribute\(\s*["']style["']|setAttribute\(\s*["']on/i, `${name} sets an inline style or handler`);
    assert.doesNotMatch(text, /DOMParser|createContextualFragment|srcdoc|xlink:href|setAttribute\(\s*["']href["']|foreignObject/, `${name} uses a risky DOM API`);
    for (const use of text.matchAll(/createElementNS\(([^,)]*)/g)) assert.equal(use[1].trim(), "SVG", `${name} makes a node in an unknown namespace`);
  }
  assert.match(read("app.js"), /var SVG = "http:\/\/www\.w3\.org\/2000\/svg";/);
  // The namespace name is an identifier, not an address the page loads.
  assert.equal([...read("app.js").matchAll(/https?:\/\//g)].length, 1);
});

test("the file size and row limits are still in place", () => {
  const app = read("app.js");
  assert.match(app, /var MAX_BYTES = 20 \* 1024 \* 1024;/);
  assert.match(app, /var MAX_ROWS = 50000;/);
  assert.match(app, /file\.size > MAX_BYTES/);
  assert.match(app, /Csv\.parse\(text, \{ maxRows: MAX_ROWS \}\)/);
});

test("the sample data holds no contact details", () => {
  require("../sample.js");
  const { text } = globalThis.RevShareSample;
  assert.doesNotMatch(text, /@|https?:|www\.|\.(com|net|org|io)\b/i);
  assert.doesNotMatch(text, /\d{3}\D{0,2}\d{3}\D\d{4}/);
});

test("there are no dependencies to compromise", () => {
  const pkg = JSON.parse(read("package.json"));
  assert.equal(pkg.dependencies, undefined);
  assert.equal(pkg.devDependencies, undefined);
});
