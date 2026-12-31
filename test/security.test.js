// Guards the promises in SECURITY.md so a later change cannot quietly break them.
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const root = path.join(__dirname, "..");
const read = (name) => fs.readFileSync(path.join(root, name), "utf8");
const scripts = ["guard.js", "csv.js", "payout.js", "sample.js", "summary.js", "app.js"];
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

test("every download is saved by one function, and no script opens a window", () => {
  const app = read("app.js");
  assert.equal([...app.matchAll(/\.download = /g)].length, 1);
  assert.equal([...app.matchAll(/createObjectURL\(/g)].length, 1);
  assert.match(app, /saveCsv\(rows, "partner-payouts\.csv"\)/);
  assert.match(app, /saveCsv\(rows, "partner-statements\.csv"\)/);
  assert.match(app, /saveCsv\(rows, "period-comparison\.csv"\)/);
  assert.match(app, /saveCsv\(rows, "what-if\.csv"\)/);
  assert.match(app, /saveCsv\(rows, "period-run\.csv"\)/);
  // Five downloads, and each file name is fixed text, never built from a file.
  const saves = [...app.matchAll(/saveCsv\(([^\n]*)\);/g)].map((m) => m[1]);
  assert.deepEqual(saves.sort(), ['rows, "partner-payouts.csv"', 'rows, "partner-statements.csv"', 'rows, "period-comparison.csv"', 'rows, "period-run.csv"', 'rows, "what-if.csv"']);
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
  // The file pickers for last period, for adjustments, and for several
  // periods go through the same two limits: one reader and one parser for
  // all four.
  assert.equal([...app.matchAll(/Csv\.parse\(/g)].length, 1);
  assert.equal([...app.matchAll(/new FileReader\(/g)].length, 1);
  assert.equal([...app.matchAll(/\.readAsText\(/g)].length, 1);
  assert.equal([...html.matchAll(/<input[^>]*type="file"/g)].length, 4);
  assert.equal([...app.matchAll(/loadFile\(event\./g)].length, 5);
});

test("no exchange rate is built in, looked up, or filled in", () => {
  const { batch } = require("../payout.js");
  require("../sample.js");
  // Nothing maps a currency code to a number in any script or in the sample.
  for (const name of scripts) {
    assert.doesNotMatch(read(name), /\b[A-Z]{3}["']?\s*[:=]\s*["']?\d/, `${name} holds something that looks like a rate`);
    assert.doesNotMatch(read(name), /exchange|forex|\bfx\b/i, `${name} mentions a rate source`);
  }
  // The rate fields are made empty apart from what was typed into them, and
  // the reporting code is the only currency value in the page.
  const app = read("app.js");
  assert.match(app, /input\.value = state\.rateText\[code\] \|\| "";/);
  assert.equal([...app.matchAll(/state\.rateText\[code\] = /g)].length, 1);
  assert.match(app, /state\.rateText\[code\] = input\.value;/);
  assert.doesNotMatch(html, /<input[^>]*id="rate/);
  // With nothing typed, every row in another currency is skipped.
  const deal = { model: "flat", rate: 30, deductions: 0, guarantee: 0, cap: null, threshold: 0 };
  const codes = ["EUR", "GBP", "JPY", "CAD", "AUD", "CHF", "USD"];
  const result = batch(deal, codes.map((code) => ({ partner: code, gross: 100, currency: code })));
  assert.equal(result.rows.length, 0);
  assert.deepEqual(result.problems.map((problem) => problem.reason), codes.map((code) => "no rate was entered for " + code));
});

test("a hostile currency or adjustment cell is never used, repeated, or written out", () => {
  const { serialize } = require("../csv.js");
  const { batch, readCurrency, currencyCodes, parseAmount } = require("../payout.js");
  const deal = { model: "flat", rate: 30, deductions: 0, guarantee: 0, cap: null, threshold: 0 };
  const hostile = ['=HYPERLINK("x")', "+1+1", "@SUM(A1)", "<script>alert(1)</script>", "<b>", "=1+", "__proto__", "constructor", "EUR\n=1+1", "E=R", "E\u200bUR", "eur<"];
  for (const cell of hostile) assert.deepEqual(readCurrency(cell), { error: "the currency is not a three-letter code" });
  const rows = hostile.map((cell) => ({ partner: "P", gross: 100, currency: cell }));
  assert.deepEqual(currencyCodes(rows, "USD"), []);
  // Even with a rate under the hostile text as a key, the row is not paid.
  const rates = Object.fromEntries(hostile.map((cell) => [cell, 2]));
  const result = batch(deal, rows, { rates, reporting: "USD" });
  assert.equal(result.rows.length, 0);
  for (const problem of result.problems) assert.equal(problem.reason, "the currency is not a three-letter code");
  // A code that is repeated in a reason is three capital letters and nothing else.
  const missing = batch(deal, [{ partner: "P", gross: 100, currency: "abc" }]);
  assert.equal(missing.problems[0].reason, "no rate was entered for ABC");
  assert.equal(serialize([[missing.problems[0].reason]]), "no rate was entered for ABC");
  // A formula in an adjustment cell is not a number, so the row is skipped.
  for (const cell of ["=1+1", "+5", "@SUM(A1)", "-5+3", "1e5", "0x10", "<b>5</b>"]) {
    const amount = parseAmount(cell);
    assert.ok(isNaN(amount), cell);
    const out = batch(deal, [{ partner: "P", gross: 100, adjust: amount }]);
    assert.deepEqual(out.problems.map((problem) => problem.reason), ["the adjustment is not a usable amount"]);
  }
});

test("the comparison keeps hostile partner names as text", () => {
  const { serialize, parse } = require("../csv.js");
  const { comparePeriods } = require("../payout.js");
  const hostile = ['=HYPERLINK("x")', "+1+1", "-2+3", "@SUM(A1)", "\t=1+1", "<script>alert(1)</script>", "__proto__", "constructor"];
  const result = comparePeriods(
    hostile.map((partner) => ({ partner, gross: 100, payout: 30 })),
    hostile.slice(2).map((partner) => ({ partner, gross: 50, payout: 10 })),
  );
  assert.equal(result.rows.length, hostile.length);
  // Apart from the name, a row holds numbers, nulls, and one of three fixed words.
  for (const row of result.rows) {
    assert.ok(["both", "new", "dropped"].includes(row.status));
    for (const [name, value] of Object.entries(row)) {
      if (name !== "partner" && name !== "status") assert.ok(value === null || Number.isFinite(value));
    }
  }
  const text = serialize(result.rows.map((row) => [row.partner, row.status, row.grossChange]));
  const back = parse("Partner,Status,Change\r\n" + text);
  for (const line of back.rows) assert.doesNotMatch(line[0], /^[=+\-@\t\r]/);
  // The page shows a name with textContent, through the one node builder.
  const app = read("app.js");
  assert.match(app, /row\.appendChild\(make\("td", "", item\.partner\)\);/);
});

test("a negative amount in a download is a plain number, not a formula", () => {
  const { serialize } = require("../csv.js");
  const app = read("app.js");
  // Amounts go through the rounding function, which returns a number.
  assert.match(app, /function cents2\(value\) \{\n\s+return value < 0 \? -\(Math\.round\(-value \* 100\) \/ 100\) : Math\.round\(value \* 100\) \/ 100;/);
  assert.equal(serialize([[-200, -0.5, "-200"]]), "-200,-0.5,'-200");
});

test("a hostile hold or withholding cell is never used, repeated, or written out", () => {
  const { serialize } = require("../csv.js");
  const { batch, readHold, statement } = require("../payout.js");
  const deal = { model: "flat", rate: 30, deductions: 0, guarantee: 0, cap: null, threshold: 0, withholding: 10 };
  const hostile = ['=HYPERLINK("x")', "+1+1", "-2+3", "@SUM(A1)", "<script>alert(1)</script>", "yes<b>", "yes\n=1+1", "__proto__", "constructor", "10%; =1+1"];
  for (const cell of hostile) assert.deepEqual(readHold(cell), { error: "the hold mark is not yes or no" });
  for (const name of ["hold", "withholding"]) {
    const result = batch(deal, hostile.map((cell) => ({ partner: "P", gross: 100, terms: { [name]: cell } })));
    assert.equal(result.rows.length, 0);
    assert.equal(result.problems.length, hostile.length);
    for (const problem of result.problems) assert.doesNotMatch(problem.reason, /[=+@<>()_;]|script|HYPERLINK|SUM|proto|constructor/);
    assert.deepEqual(result.payment, { onHold: 0, holdPartners: 0, withheld: 0, withheldPartners: 0, paid: 0, rated: 0 });
  }
  // What a good cell leaves behind is a number or true, never the cell's text.
  const good = batch(deal, [{ partner: "P", gross: 100, terms: { hold: " YES ", withholding: " 12.5% " } }]).rows[0];
  assert.equal(good.hold, true);
  assert.equal(good.deal.withholding, 12.5);
  assert.doesNotMatch(JSON.stringify(statement(good)), /YES|12\.5%/);
  // The download writes the hold as one of two fixed words and the rest as numbers.
  const app = read("app.js");
  assert.match(app, /line\.push\(result\.onHold \? "Yes" : "No", percentCell\(result\.withholdingRate\), cents2\(result\.withheld\), cents2\(RevShare\.afterWithholding\(result\.payable, result\.withheld\)\)\);/);
  assert.equal(serialize([["Yes", 12.5, -0, 87.5]]), "Yes,12.5,0,87.5");
});

test("the columns for holds and withholding come last in the payouts download", () => {
  const app = read("app.js");
  const pushes = [...app.slice(app.indexOf("function exportBatch"), app.indexOf("var rows = [header];")).matchAll(/header\.push\(([^\n]*)\);/g)].map((m) => m[1]);
  // The next period estimate, added later, comes after them, as every newer
  // column does. So do the columns for advances and for partner IDs.
  assert.deepEqual(pushes.slice(-5), [
    '"Refunds", "Clawback from refunds", "Adjustment applied", "Original currency", "Original gross revenue", "Rate used"',
    '"Payment on hold", "Withholding %", "Withheld", "Paid after withholding"',
    '"Next period assumption", "Estimated next period gross revenue", "Estimated next period payout", "Estimated next period paid now", "Estimated next period balance to carry forward"',
    '"Advance brought in", "Recoupment %", "Advance recouped this period", "Unrecouped advance balance"',
    '"Partner ID", "Earlier names"',
  ]);
  // The first columns are where they have always been.
  assert.match(app, /var header = \["Partner", "Gross revenue", "Deductions", "Net revenue", "Payout", "Held balance in", "Paid now", "Held", "Balance to carry forward", "Effective rate %", "Status"\];/);
  // The page does not pick its own hold column back up from a payouts file,
  // so last period's hold is not repeated without anyone asking.
  const patterns = app.match(/var HOLD_COLUMN = \{[^\n]*patterns: \[([^\n]*)\] \};/)[1].split(", ").map((text) => new RegExp(text.slice(1, text.lastIndexOf("/")), "i"));
  assert.equal(patterns.length, 3);
  for (const header of ["Hold", "On hold", "hold payment", "Payment Hold", "Payout hold"]) assert.ok(patterns.some((pattern) => pattern.test(header)), header);
  for (const header of ["Payment on hold", "Held", "Held balance in", "Withheld", "Withholding %", "Payout Threshold", "Household"]) assert.ok(!patterns.some((pattern) => pattern.test(header)), header);
});

test("printing every statement stays in the page, uses the print dialog, and has a limit", () => {
  const app = read("app.js");
  const css = read("style.css");
  assert.match(app, /var MAX_PRINT = 500;/);
  const body = app.slice(app.indexOf("function printAll()"), app.indexOf("function closeStatement()"));
  assert.match(body, /all\.slice\(0, MAX_PRINT\)/);
  assert.match(body, /window\.print\(\);/);
  assert.doesNotMatch(body, /Blob|createObjectURL|saveCsv|createElement|iframe/);
  // The print dialog is the only thing either print button asks the browser for.
  assert.equal([...app.matchAll(/window\.print\(\)/g)].length, 2);
  assert.equal([...app.matchAll(/window\.\w+\(/g)].filter((m) => !/window\.(print|scrollTo|addEventListener)\(/.test(m[0])).length, 0);
  // Every statement, alone or with the others, is made by the one builder.
  assert.equal([...app.matchAll(/statementSheet\(/g)].length, 2);
  assert.equal([...app.matchAll(/make\("p", "statement-name"/g)].length, 1);
  // The page break between partners comes from the stylesheet, inside the
  // print rules, and from nowhere else.
  const print = css.slice(css.indexOf("@media print"));
  assert.match(print, /\.statement-open \.statement-sheet \+ \.statement-sheet \{[^}]*break-before: page;/);
  assert.doesNotMatch(css.slice(0, css.indexOf("@media print")), /break-before|page-break/);
  assert.doesNotMatch(css, /@import|url\(/);
  const section = html.match(/<section id="statement"[\s\S]*?<\/section>/)[0];
  assert.match(section, /id="statement-count"/);
  assert.match(html, /<button type="button" id="print-all" class="button">Print all statements<\/button>/);
});

test("withholding always says it is not tax advice", () => {
  const app = read("app.js");
  assert.match(app, /This is arithmetic only, not tax advice\./);
  assert.match(app, /Arithmetic only, not tax advice/);
  assert.match(html, /This is arithmetic only, not tax advice\./);
  assert.match(read("README.md"), /not tax advice/);
  for (const name of ["app.js", "payout.js", "index.html"]) assert.doesNotMatch(read(name), /\b(1099|W-?8|W-?9|IRS|VAT|GST|treaty|backup withholding)\b/i, `${name} names a tax rule or form`);
});

test("the sample data holds no contact details", () => {
  require("../sample.js");
  const { text } = globalThis.RevShareSample;
  assert.doesNotMatch(text, /@|https?:|www\.|\.(com|net|org|io)\b/i);
  assert.doesNotMatch(text, /\d{3}\D{0,2}\d{3}\D\d{4}/);
  // The sample for last period is mostly bare numbers side by side, which
  // would look like phone numbers. Every cell that is not a bare number is
  // checked the same way.
  const { parse } = require("../csv.js");
  const last = globalThis.RevShareSample.previous.text;
  assert.doesNotMatch(last, /@|https?:|www\.|\.(com|net|org|io)\b/i);
  const file = parse(last);
  for (const row of [file.headers].concat(file.rows)) {
    for (const cell of row) if (!/^-?\d+(\.\d+)?$/.test(cell)) assert.doesNotMatch(cell, /\d{3}\D{0,2}\d{3}\D\d{4}/);
  }
});

test("there are no dependencies to compromise", () => {
  const pkg = JSON.parse(read("package.json"));
  assert.equal(pkg.dependencies, undefined);
  assert.equal(pkg.devDependencies, undefined);
});

test("the Markdown summary is built by summary.js, and the page only copies it or shows it in a read-only box", () => {
  const app = read("app.js");
  const summary = read("summary.js");
  // The text comes from the two builders, which escape every value they place.
  assert.equal([...app.matchAll(/RevShareSummary\.(dealMarkdown|batchMarkdown)\(/g)].length, 2);
  assert.equal([...app.matchAll(/clipboard\.writeText\(text\)\.then\(done, fallback\)/g)].length, 1);
  // The page writes to the clipboard and never reads from it.
  for (const name of scripts) assert.doesNotMatch(read(name), /clipboard\.read|addEventListener\(\s*["']paste/, `${name} reads the clipboard`);
  // The partner name and the file name both go through the escape.
  assert.match(summary, /function tableLine\(cells\) \{\s*return "\| " \+ cells\.map\(function \(cell\) \{\s*return escapeMarkdown\(cell\);/);
  assert.match(summary, /escapeMarkdown\(input\.fileName\)/);
  // Paid after withholding is taken from the same function the page uses.
  assert.equal([...summary.matchAll(/RevShare\.afterWithholding\(/g)].length, 2);
  assert.match(summary, /Withholding is arithmetic only, not tax advice\./);
  // The fallback boxes are read-only fields in the page, filled through .value.
  for (const id of ["copy-markdown-box-text", "batch-markdown-box-text"]) assert.match(html, new RegExp('<textarea id="' + id + '"[^>]*\\sreadonly'));
  for (const id of ["copy-markdown-status", "batch-markdown-status"]) assert.match(html, new RegExp('<span id="' + id + '"[^>]*role="status"'));
});

test("a hostile adjustments file is never used, repeated, or run", () => {
  const { batch, applyLedger, ledgerReport, parseAmount, statement, MAX_NOTE } = require("../payout.js");
  const { parse, serialize } = require("../csv.js");
  const deal = { model: "flat", rate: 30, tierMode: "marginal", tiers: [{ upTo: null, rate: 30 }], deductions: 5, guarantee: 0, cap: null, threshold: 50 };
  const rows = [{ partner: "Alder Row", gross: 10000 }];
  const hostile = ["=1+1", "@SUM(A1:A9)", "<script>alert(1)</script>", "1e5", "0x10", "100; DROP", "--5", "Infinity", "NaN", ""];
  const entries = hostile.map((cell) => ({ partner: "Alder Row", amount: parseAmount(cell), note: "ok" }));
  const ledger = applyLedger(rows, entries);
  const result = batch(deal, ledger.rows);
  const report = ledgerReport(ledger, result);
  // Not one of them is read as an amount, so the payout is untouched.
  assert.equal(report.applied, 0);
  assert.equal(report.bad, hostile.length);
  assert.equal(result.rows[0].result.payout, 2850);
  for (const problem of report.problems) {
    assert.equal(problem.reason, "the amount is not a number");
    assert.equal(problem.amount, 0);
  }
  // A hostile partner name or reason stays text. The reason for a line that
  // is not applied is fixed text, and a note is one line of limited length.
  const names = ['=HYPERLINK("http://evil.example","Pay")', "<img src=x onerror=alert(1)>", "+1+1"];
  const second = applyLedger(
    names.map((name) => ({ partner: name, gross: 1000 })),
    names.map((name) => ({ partner: name, amount: -10, note: "=cmd|' /C calc'!A0\r\n<b>" + "N".repeat(500) })),
  );
  const paid = batch(deal, second.rows);
  const fixed = [
    "the line has no partner name",
    "the amount is not a number",
    "the amount is too large",
    "no partner in the partner file has this name",
    "the partner was skipped in the partner file",
  ];
  ledgerReport(second, paid).problems.forEach((problem) => assert.ok(fixed.indexOf(problem.reason) !== -1));
  assert.equal(ledgerReport(second, batch(deal, second.rows)).applied, 3);
  for (const line of second.lines) {
    assert.doesNotMatch(line.note, /[\r\n\t]/);
    assert.ok(line.note.length <= MAX_NOTE + 3);
  }
  // In a download a note that starts like a formula gets the same guard as
  // any other cell.
  const again = batch(deal, second.rows);
  ledgerReport(second, again);
  const note = statement(again.rows[0]).lines.find((line) => line.kind === "adjust").ledger[0].note;
  const back = parse(serialize([["Detail"], [note]]));
  assert.ok(back.rows[0][0].startsWith("'="));
});

test("the adjustments file comes in through the same reader and limits, and adds no download", () => {
  const app = read("app.js");
  assert.match(app, /function loadLedger\(text, fileName\) \{\s*var file = readText\(text, fileName, byId\("ledger-error"\), byId\("ledger-status"\)\);/);
  assert.match(app, /loadFile\(event\.target\.files\[0\], loadLedger, byId\("ledger-error"\), byId\("ledger-status"\)\);/);
  // Amounts are read by the strict amount reader, never by Number or parseFloat.
  assert.match(app, /amount: RevShare\.parseAmount\(row\[amount\]\)/);
  assert.doesNotMatch(app.slice(app.indexOf("function ledgerEntries"), app.indexOf("function renderLedger")), /Number\(row|parseFloat/);
  assert.equal([...app.matchAll(/saveCsv\(/g)].length, 6);
});

test("the sample adjustments hold no contact details", () => {
  require("../sample.js");
  const text = globalThis.RevShareSample.adjustments.text;
  assert.doesNotMatch(text, /@|https?:|www\.|\.(com|net|org|io)\b/i);
  assert.doesNotMatch(text, /\d{3}\D{0,2}\d{3}\D\d{4}/);
});

test("a hostile cell for the next period estimate is never used, repeated, or written out", () => {
  const { serialize } = require("../csv.js");
  const { batch, forecast, readGrowth } = require("../payout.js");
  const deal = { model: "flat", rate: 30, deductions: 0, guarantee: 0, cap: null, threshold: 0 };
  const hostile = ['=HYPERLINK("x")', "+1+1", "-2+3", "@SUM(A1)", "<script>alert(1)</script>", "10%<b>", "10\n=1+1", "__proto__", "constructor", "10%; =1+1", "1e5", "0x10"];
  for (const cell of hostile) assert.deepEqual(readGrowth(cell), { error: "the expected change is not a number" });
  for (const name of ["growth", "next"]) {
    const rows = hostile.map((cell) => ({ partner: "P", gross: 100, [name]: cell }));
    const current = batch(deal, rows);
    // This period's payouts do not read the cell at all.
    assert.equal(current.rows.length, hostile.length);
    const out = forecast(deal, rows, undefined, current, { growth: 10 });
    assert.equal(out.rows.length, 0);
    assert.equal(out.left, hostile.length);
    assert.deepEqual(out.totals.next, { gross: 0, payout: 0, payable: 0, carry: 0, withheld: 0 });
    for (const problem of out.problems) assert.doesNotMatch(problem.reason, /[=+@<>()_;]|script|HYPERLINK|SUM|proto|constructor/);
  }
  // What a good cell leaves behind is numbers and one of four fixed words.
  const good = [{ partner: "P", gross: 100, growth: " 12.5% " }, { partner: "Q", gross: 100, next: " $250.00 " }];
  const made = forecast(deal, good, undefined, batch(deal, good), {});
  assert.deepEqual(made.rows.map((row) => row.basis), [{ kind: "file", percent: 12.5 }, { kind: "typed", percent: null }]);
  assert.doesNotMatch(JSON.stringify(made), /12\.5%|\$250/);
  // The estimate adds no download, no file reader, and no way out of the page.
  const app = read("app.js");
  assert.equal([...app.matchAll(/saveCsv\(/g)].length, 6);
  assert.equal(serialize([["No estimate", "", -0]]), "No estimate,,0");
});
