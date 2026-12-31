// An optional partner ID column. When rows carry an ID, partners are matched
// by the ID and not by the name, in the partner file, the adjustments file,
// last period's file, and the several periods run, so a renamed partner
// keeps one history. Without the column nothing changes. These tests pin
// both halves.
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { parse, serialize } = require("../csv.js");
const { batch, groupRows, applyLedger, ledgerReport, comparePeriods, concentration, forecast, periodRun, statement, partnerId, matchKey, parseAmount, MAX_NAMES } = require("../payout.js");
const { batchMarkdown } = require("../summary.js");
require("../sample.js");
const sample = globalThis.RevShareSample;

const root = path.join(__dirname, "..");
const read = (name) => fs.readFileSync(path.join(root, name), "utf8");
const cents = (value) => Math.round(value * 100) / 100;

const flat = { model: "flat", rate: 30, deductions: 5, guarantee: 0, cap: null, threshold: 50 };
const plain = { model: "flat", rate: 10, deductions: 0, guarantee: 0, cap: null, threshold: 0 };

// The regular expressions of one column constant in app.js.
function patternsOf(name) {
  const app = read("app.js");
  const source = app.match(new RegExp("var " + name + " = \\{[^\\n]*patterns: \\[([^\\n]*?)\\](, skip: \\[[^\\n]*\\])? \\};"))[1];
  return source.split(/, (?=\/)/).map((text) => new RegExp(text.slice(1, text.lastIndexOf("/")), "i"));
}

test("an ID is one line of text, matched exactly once outer spaces are taken off", () => {
  assert.equal(partnerId("  P-101 "), "P-101");
  assert.equal(partnerId("P\n101\t"), "P 101");
  for (const blank of ["", "   ", null, undefined, "\n"]) assert.equal(partnerId(blank), "");
  assert.equal(partnerId(101), "101");
  assert.equal(matchKey({ id: " P-101 ", partner: "Anything" }), matchKey({ id: "P-101", partner: "Other" }));
  // Letter case counts: two IDs that differ only in case can be two partners.
  assert.notEqual(matchKey({ id: "ab1" }), matchKey({ id: "AB1" }));
  // A row with no ID is matched by name, ignoring case and outer spaces, as before.
  assert.equal(matchKey({ partner: " Harbor Pine " }), matchKey({ partner: "harbor pine" }));
  assert.equal(matchKey({ partner: "", id: "" }), "");
  assert.equal(matchKey({}), "");
  // A name can never pass for an ID, whatever it says.
  assert.notEqual(matchKey({ partner: "i:P-101" }), matchKey({ id: "P-101" }));
  assert.notEqual(matchKey({ partner: "P-101" }), matchKey({ id: "P-101" }));
  assert.notEqual(matchKey({ id: "n:harbor" }), matchKey({ partner: "harbor" }));
});

test("rows with the same ID are added up as one partner under the latest name, with the earlier names listed", () => {
  const rows = [
    { id: "P-1", partner: "Osprey Lane Digest", gross: 90 },
    { id: "P-2", partner: "Wren Hollow", gross: 1000 },
    { id: "P-1", partner: "Osprey Lane Weekly", gross: 110 },
  ];
  const result = batch(flat, rows, { combine: true });
  assert.equal(result.rows.length, 2);
  const osprey = result.rows[0];
  assert.equal(osprey.partner, "Osprey Lane Weekly");
  assert.deepEqual(osprey.names, ["Osprey Lane Digest"]);
  assert.equal(osprey.id, "P-1");
  assert.equal(osprey.count, 2);
  // 200 of revenue pays 57, over the 50 threshold. As two partners both would be held.
  assert.equal(cents(osprey.result.payable), 57);
  assert.deepEqual(result.combined, { rows: 3, partners: 2 });
  assert.equal(result.repeated, 1);
  // The same rows without the ID column are two partners, each held, as today.
  const byName = batch(flat, rows.map((row) => ({ partner: row.partner, gross: row.gross })), { combine: true });
  assert.equal(byName.rows.length, 3);
  assert.equal(byName.totals.heldPartners, 2);
  assert.equal(byName.rows[0].partner, "Osprey Lane Digest");
});

test("without an ID column the result is exactly what it was, and carries no ID", () => {
  const file = parse(sample.text);
  const at = (name) => file.headers.indexOf(name);
  const rows = (withId) =>
    file.rows.map((row) => {
      const item = { partner: row[at("Partner")], gross: parseAmount(row[at("Gross Revenue")]), terms: { rate: row[at("Share Rate %")], cap: row[at("Payout Cap")], guarantee: row[at("Minimum Guarantee")], balance: row[at("Held Balance")], threshold: row[at("Payout Threshold")] } };
      if (withId) item.id = row[at("Partner ID")];
      return item;
    });
  for (const combine of [false, true]) {
    const without = batch(flat, rows(false), { combine });
    for (const row of without.rows) {
      assert.equal(Object.prototype.hasOwnProperty.call(row, "id"), false);
      assert.equal(Object.prototype.hasOwnProperty.call(row, "names"), false);
    }
    // The sample's IDs agree with its names, so the ID column changes no amount.
    const withIds = batch(flat, rows(true), { combine });
    assert.deepEqual(withIds.totals, without.totals);
    assert.deepEqual(withIds.payment, without.payment);
    assert.deepEqual(withIds.problems, without.problems);
    assert.deepEqual(withIds.rows.map((row) => [row.partner, row.result, row.index, row.count]), without.rows.map((row) => [row.partner, row.result, row.index, row.count]));
    assert.equal(withIds.repeated, without.repeated);
    for (const row of withIds.rows) assert.deepEqual(row.names, []);
  }
  // A row object with an id of undefined, as a file with no ID column gives, is a row with no ID.
  const loose = batch(flat, [{ partner: "A", id: undefined, gross: 1000 }]);
  assert.equal(Object.prototype.hasOwnProperty.call(loose.rows[0], "id"), false);
});

test("a blank ID is matched by name, and never with a row that has an ID", () => {
  const rows = [
    { id: "P-1", partner: "Harbor Pine", gross: 100 },
    { id: "", partner: "Harbor Pine", gross: 100 },
    { id: "  ", partner: "harbor pine ", gross: 100 },
    { id: "P-2", partner: "Harbor Pine", gross: 100 },
    { id: "", partner: "", gross: 100 },
    { id: "", partner: "", gross: 100 },
  ];
  const result = batch(plain, rows, { combine: true });
  // P-1, the two rows with no ID and the same name, P-2, and two rows with neither.
  assert.deepEqual(result.rows.map((row) => [row.id, row.count]), [["P-1", 1], [undefined, 2], ["P-2", 1], [undefined, 1], [undefined, 1]]);
  // Two IDs with one name stay two partners.
  assert.equal(result.rows[0].partner, "Harbor Pine");
  assert.equal(result.rows[2].partner, "Harbor Pine");
  // A row with an ID and no name is still a partner, joined by its ID.
  const unnamed = batch(plain, [{ id: "X", partner: "", gross: 1 }, { id: "X", partner: " ", gross: 2 }], { combine: true });
  assert.equal(unnamed.rows.length, 1);
  assert.equal(unnamed.rows[0].result.gross, 3);
  assert.deepEqual(unnamed.rows[0].names, []);
});

test("the latest name is the last one in the file, and a name that comes back is not listed as earlier", () => {
  const names = ["Alpha", "Beta", " alpha ", "Gamma", "BETA"];
  const rows = names.map((name) => ({ id: "P-9", partner: name, gross: 10 }));
  const result = batch(plain, rows, { combine: true });
  assert.equal(result.rows[0].partner, "BETA");
  assert.deepEqual(result.rows[0].names, ["alpha", "Gamma"]);
  // When each row is its own payout, every row of the ID shows the latest name.
  const each = batch(plain, rows);
  assert.deepEqual(each.rows.map((row) => row.partner), ["BETA", "BETA", "BETA", "BETA", "BETA"]);
  assert.equal(each.repeated, 1);
  // Terms that disagree across the rows of one ID are refused, as they are for one name.
  const differ = batch(plain, [{ id: "P-9", partner: "Old", gross: 10, terms: { rate: "10" } }, { id: "P-9", partner: "New", gross: 10, terms: { rate: "20" } }], { combine: true });
  assert.deepEqual(differ.problems, [{ index: 0, partner: "New", reason: "its rows have different share rates", count: 2 }]);
});

test("a partner keeps at most a fixed number of earlier names", () => {
  const rows = [];
  for (let i = 0; i < 60; i++) rows.push({ id: "P-1", partner: "Name " + i, gross: 1 });
  const row = batch(plain, rows, { combine: true }).rows[0];
  assert.equal(row.partner, "Name 59");
  assert.equal(row.names.length, MAX_NAMES);
  assert.equal(row.names[0], "Name 0");
});

test("an adjustment with an ID goes to that partner, and one without is matched by any name the partner had", () => {
  const rows = [
    { id: "P-1", partner: "Osprey Lane Digest", gross: 1000 },
    { id: "P-2", partner: "Wren Hollow", gross: 1000 },
    { id: "P-1", partner: "Osprey Lane Weekly", gross: 1000 },
  ];
  const entries = [
    { id: "P-1", partner: "Some other spelling", amount: -10, note: "by ID" },
    { partner: "osprey lane weekly", amount: -5, note: "by the new name" },
    { partner: "Osprey Lane Digest", amount: -1, note: "by the old name" },
    { id: "P-404", partner: "Wren Hollow", amount: -99, note: "an ID that is not in the file" },
    { id: "p-1", partner: "", amount: -99, note: "another letter case" },
    { partner: "", amount: 5 },
  ];
  const ledger = applyLedger(rows, entries);
  // All three land on the first row of P-1. An unknown ID never falls back to the name.
  assert.deepEqual(ledger.lines.map((line) => line.target), [0, 0, 0, -1, -1, -1]);
  assert.equal(ledger.rows[0].adjust, -16);
  assert.equal(ledger.rows[1].adjust, undefined);
  assert.deepEqual(ledger.lines.slice(3).map((line) => line.reason), ["no partner in the partner file has this ID", "no partner in the partner file has this ID", "the line has no partner name"]);
  for (const combine of [true, false]) {
    const options = { combine };
    const result = batch(plain, ledger.rows, options);
    const report = ledgerReport(ledger, result, options);
    assert.equal(report.applied, 3);
    assert.equal(report.partners, 1);
    assert.equal(report.unmatched, 2);
    assert.equal(report.unmatchedTotal, -198);
    assert.equal(report.skipped, 0);
    assert.equal(report.net, -16);
  }
  // Without IDs an adjustments file works as it always did.
  const old = applyLedger([{ partner: "A", gross: 1 }, { partner: "a ", gross: 1 }], [{ partner: " A", amount: 3 }, { partner: "B", amount: 1 }]);
  assert.deepEqual(old.lines.map((line) => [line.target, line.reason]), [[0, ""], [-1, "no partner in the partner file has this name"]]);
  assert.equal(Object.prototype.hasOwnProperty.call(old.lines[0], "id"), false);
});

test("a renamed partner keeps its balance and its running totals across the periods of a run", () => {
  const rows = [
    { id: "P-1", partner: "Osprey Lane Digest", period: "2026-01", gross: 100 },
    { id: "P-1", partner: "Osprey Lane Digest", period: "2026-02", gross: 50 },
    { id: "P-1", partner: "Osprey Lane Weekly", period: "2026-03", gross: 40 },
  ];
  const run = periodRun(flat, rows);
  // 28.50 is held, 14.25 more makes 42.75, and 11.40 more makes 54.15, paid under the new name.
  assert.equal(run.partners.length, 1);
  assert.deepEqual(run.partners[0].names, ["Osprey Lane Digest"]);
  assert.equal(run.partners[0].partner, "Osprey Lane Weekly");
  assert.equal(run.partners[0].id, "P-1");
  assert.deepEqual(run.lines.map((line) => [line.partner, line.id, cents(line.result.balance), cents(line.result.payable)]), [
    ["Osprey Lane Weekly", "P-1", 0, 0],
    ["Osprey Lane Weekly", "P-1", 28.5, 0],
    ["Osprey Lane Weekly", "P-1", 42.75, 54.15],
  ]);
  assert.equal(cents(run.lines[2].runningPayout), 54.15);
  // Without the ID the same rows are two partners, and the held 42.75 is never paid.
  const byName = periodRun(flat, rows.map((row) => ({ partner: row.partner, period: row.period, gross: row.gross })));
  assert.equal(byName.partners.length, 2);
  assert.equal(cents(byName.totals.payable), 0);
  assert.equal(cents(byName.totals.carry), 54.15);
  for (const partner of byName.partners) assert.equal(Object.prototype.hasOwnProperty.call(partner, "id"), false);
  for (const item of byName.lines) assert.equal(Object.prototype.hasOwnProperty.call(item, "id"), false);
  // A row with an ID and no name can be placed. One with neither cannot.
  const loose = periodRun(flat, [{ id: "P-7", partner: "", period: "1", gross: 1000 }, { id: "", partner: "", period: "1", gross: 1000 }]);
  assert.equal(loose.lines.length, 1);
  assert.deepEqual(loose.problems.map((problem) => problem.reason), ["the row has no partner name, so no balance can be carried for it"]);
});

test("the sample with a renamed partner is one partner with its ID and two without", () => {
  const file = parse(sample.periodTerms.text);
  const at = (name) => file.headers.indexOf(name);
  const rows = (withId) =>
    file.rows.map((row) => {
      const item = { partner: row[at("Partner")], period: row[at("Period")], gross: parseAmount(row[at("Gross Revenue")]), terms: { tiers: row[at("Tiers")], advance: row[at("Advance")], recoup: row[at("Recoupment %")] } };
      if (withId) item.id = row[at("Partner ID")];
      return item;
    });
  const one = periodRun(flat, rows(true));
  assert.deepEqual(one.partners.map((partner) => [partner.partner, partner.id, partner.names, partner.periods]), [
    ["Kestrel Row Studio", "P-201", [], 3],
    ["Marrow Lane Press", "P-202", ["Marrow Lane Books"], 3],
    ["Tansy Field Audio", "P-203", [], 3],
  ]);
  const two = periodRun(flat, rows(false));
  assert.deepEqual(two.partners.map((partner) => [partner.partner, partner.periods]), [["Kestrel Row Studio", 3], ["Marrow Lane Books", 2], ["Tansy Field Audio", 3], ["Marrow Lane Press", 1]]);
  // As two partners the advance is counted from the start again under the new name.
  assert.equal(cents(one.advance.left), 1722.5);
  assert.equal(cents(two.advance.left), 3005 + 5000 - 1282.5);
});

test("the comparison with last period matches a renamed partner to itself by ID, and an older file by name", () => {
  const current = [
    { id: "P-1", partner: "Osprey Lane Weekly", gross: 300, payout: 30 },
    { id: "P-2", partner: "Wren Hollow", gross: 200, payout: 20 },
    { id: "P-3", partner: "Dapple Court", gross: 100, payout: 10 },
    { partner: "No ID Here", gross: 50, payout: 5 },
  ];
  const previous = [
    { id: "P-1", partner: "Osprey Lane Digest", gross: 200, payout: 20 },
    { partner: "wren hollow", gross: 100, payout: 10 },
    { id: "P-9", partner: "Dapple Court", gross: 100, payout: 10 },
    { id: "P-5", partner: "No ID Here", gross: 40, payout: 4 },
  ];
  const result = comparePeriods(current, previous);
  assert.deepEqual(result.rows.map((row) => [row.partner, row.status, row.id, row.names, row.previousGross, row.gross]), [
    // Same ID on both sides: one partner under its latest name.
    ["Osprey Lane Weekly", "both", "P-1", ["Osprey Lane Digest"], 200, 300],
    // An ID on one side only: matched by name.
    ["Wren Hollow", "both", "P-2", [], 100, 200],
    // Two different IDs with one name are two partners.
    ["Dapple Court", "new", "P-3", [], null, 100],
    ["No ID Here", "both", "P-5", [], 40, 50],
    ["Dapple Court", "dropped", "P-9", [], 100, null],
  ]);
  assert.deepEqual(result.counts, { both: 3, added: 1, dropped: 1 });
  // Without IDs the renamed partner is one that dropped out and one that is new, as today.
  const strip = (list) => list.map((item) => ({ partner: item.partner, gross: item.gross, payout: item.payout }));
  const byName = comparePeriods(strip(current), strip(previous));
  assert.deepEqual(byName.counts, { both: 3, added: 1, dropped: 1 });
  assert.deepEqual(byName.rows.map((row) => [row.partner, row.status]), [["Osprey Lane Weekly", "new"], ["Wren Hollow", "both"], ["Dapple Court", "both"], ["No ID Here", "both"], ["Osprey Lane Digest", "dropped"]]);
  for (const row of byName.rows) {
    assert.equal(Object.prototype.hasOwnProperty.call(row, "id"), false);
    assert.equal(Object.prototype.hasOwnProperty.call(row, "names"), false);
  }
  // Rows of one ID on one side are added up first, whatever their names.
  const added = comparePeriods([{ id: "P-1", partner: "B", gross: 1, payout: 1 }], [{ id: "P-1", partner: "A", gross: 1, payout: 1 }, { id: "P-1", partner: "A2", gross: 2, payout: 2 }]);
  assert.deepEqual(added.rows.map((row) => [row.partner, row.names, row.previousGross]), [["B", ["A", "A2"], 3]]);
  // Neither a name nor an ID: left out and counted.
  assert.deepEqual(comparePeriods([{ partner: "", id: " ", gross: 1, payout: 1 }], []).unnamed, { current: 1, previous: 0 });
});

test("payout concentration and the next period estimate count a renamed partner once", () => {
  const rows = [
    { id: "P-1", partner: "Old Name", gross: 1000 },
    { id: "P-1", partner: "New Name", gross: 1000 },
    { id: "P-2", partner: "Other", gross: 1000 },
  ];
  const each = batch(plain, rows);
  const spread = concentration(each.rows);
  assert.equal(spread.partners, 2);
  assert.equal(cents(spread.largest.share), 66.67);
  const options = { combine: true };
  const current = batch(plain, rows, options);
  const next = forecast(plain, rows, options, current, { growth: 10 });
  assert.equal(next.rows.length, 2);
  assert.equal(cents(next.rows[0].next.gross), 2200);
  assert.equal(next.left, 0);
});

test("a hostile ID stays text: it is never a number, a reason, a formula in a download, or a key that breaks the math", () => {
  const hostile = ['=HYPERLINK("https://evil.example","x")', "+1+1", "-2+3", "@SUM(A1)", "<script>alert(1)</script>", "__proto__", "constructor", "toString", "hasOwnProperty", "\u202Eevil", "x".repeat(5000), "a\nb,c\"d"];
  const rows = [];
  hostile.forEach((id) => {
    rows.push({ id, partner: "First " + rows.length, gross: 100 });
    rows.push({ id, partner: "Second " + rows.length, gross: 100 });
  });
  const result = batch(plain, rows, { combine: true });
  assert.equal(result.rows.length, hostile.length);
  assert.equal(result.problems.length, 0);
  for (const row of result.rows) {
    assert.equal(row.result.gross, 200);
    assert.equal(row.result.payout, 20);
    assert.equal(row.names.length, 1);
  }
  assert.equal(Object.prototype.hasOwnProperty.call(Object.prototype, "gross"), false);
  // In a download an ID goes through the same formula guard as a name.
  const lines = serialize(result.rows.slice(0, 4).map((row) => [row.partner, row.id])).trim().split(/\r?\n/);
  for (const line of lines) assert.match(line, /,"?'/);
  // A bad term names no ID in its reason.
  const bad = batch(plain, [{ id: "=1+1<script>", partner: "A", gross: 100, terms: { rate: "abc" } }], { combine: true });
  assert.doesNotMatch(bad.problems[0].reason, /[=<>]|script/);
  // The periods run and the comparison take the same IDs.
  const run = periodRun(plain, rows.map((row, index) => Object.assign({ period: String(index % 2) }, row)));
  assert.equal(run.partners.length, hostile.length);
  const compared = comparePeriods(result.rows.map((row) => ({ id: row.id, partner: row.partner, gross: 1, payout: 1 })), rows.map((row) => ({ id: row.id, partner: row.partner, gross: 1, payout: 1 })));
  assert.equal(compared.counts.both, hostile.length);
  // The statement math does not read the ID at all.
  assert.equal(statement(result.rows[0]).lines.some((line) => JSON.stringify(line).indexOf("HYPERLINK") !== -1), false);
});

test("50,000 rows with IDs and changing names are added up quickly", () => {
  const rows = [];
  for (let i = 0; i < 50000; i++) rows.push({ id: "P-" + (i % 5000), partner: "Name " + (i % 5000) + " v" + Math.floor(i / 5000), gross: 10 });
  const started = Date.now();
  const result = batch(plain, rows, { combine: true });
  assert.ok(Date.now() - started < 5000);
  assert.equal(result.rows.length, 5000);
  assert.equal(result.rows[0].partner, "Name 0 v9");
  assert.equal(result.rows[0].names.length, 9);
  assert.equal(groupRows(rows).length, 5000);
});

test("the page picks an ID column only when the header plainly names the partner's ID", () => {
  const patterns = patternsOf("ID_COLUMN");
  for (const header of ["Partner ID", "partner id", "PartnerID", "partner_id", "Partner-Id", "Publisher ID", "Affiliate ID", "Creator ID"]) assert.ok(patterns.some((pattern) => pattern.test(header)), header);
  // A bare ID could number the rows, which would stop rows of one partner from adding up.
  for (const header of ["ID", "Id", "Order ID", "Invoice ID", "Row ID", "Transaction ID", "Partner", "Partner name", "Partner IDs", "Paid", "Partner ID type"]) assert.ok(!patterns.some((pattern) => pattern.test(header)), header);
  const app = read("app.js");
  // The ID column is never taken for the partner name, in any of the four files.
  assert.match(app, /var PARTNER_SKIP = ID_COLUMN\.patterns\.concat\(\[\/\^earlier names\$\/i\]\);/);
  assert.equal([...app.matchAll(/guess\(file\.headers, PARTNER_PATTERNS, PARTNER_SKIP\)/g)].length, 4);
  assert.equal([...app.matchAll(/guess\(file\.headers, PARTNER_PATTERNS\)/g)].length, 0);
  // Every file has its own picker, and "Not in the file" is always a choice.
  const html = read("index.html");
  for (const id of ["col-id", "ledger-id", "prev-id", "run-id"]) assert.match(html, new RegExp('<select id="' + id + '"></select>'));
  assert.match(app, /fillSelect\("ledger-id", file\.headers, guess\(file\.headers, ID_COLUMN\.patterns\), "Not in the file"\);/);
  assert.match(app, /fillSelect\("prev-id", file\.headers, guess\(file\.headers, ID_COLUMN\.patterns\), "Not in the file"\);/);
  assert.match(app, /fillSelect\("run-id", file\.headers, guess\(file\.headers, ID_COLUMN\.patterns\), "Not in the file"\);/);
  assert.match(app, /if \(columns\.id >= 0\) item\.id = row\[columns\.id\];/);
  // The sample partner file has an ID column that agrees with its names.
  assert.ok(patterns.some((pattern) => pattern.test(parse(sample.text).headers[0])));
  // The older sample files have none, and still load: their rows are matched by name.
  for (const text of [sample.periods.text, sample.adjustments.text, sample.previous.text]) {
    assert.equal(parse(text).headers.some((header) => patterns.some((pattern) => pattern.test(header))), false);
  }
});

test("the ID and the earlier names are written only when an ID column is picked, at the end of each download", () => {
  const app = read("app.js");
  assert.match(app, /if \(ownId\) header\.push\("Partner ID", "Earlier names"\);/);
  assert.match(app, /if \(ownId\) line\.push\(item\.id \|\| "", \(item\.names \|\| \[\]\)\.join\("; "\)\);\s*rows\.push\(line\);/);
  assert.match(app, /if \(view\.ownId\) rows\[0\]\.push\("Partner ID", "Earlier names"\);\s*run\.lines\.forEach/);
  assert.match(app, /if \(withId\) rows\[0\]\.push\("Partner ID", "Earlier names"\);/);
  // The statement names the ID and the earlier names as plain text nodes.
  assert.match(app, /lines\.push\(\["Partner ID", item\.id\]\);/);
  assert.match(app, /sheet\.appendChild\(make\("p", "statement-note", line\[0\] \+ ": " \+ line\[1\]\)\);/);
  // The page says which way partners are matched.
  assert.match(app, /"Partners are matched by the ID in the " \+ file\.headers\[columns\.id\] \+ " column, not by name\. A row with a blank ID is matched by name\."/);
});

const format = {
  money: (value) => (value < 0 ? "-$" : "$") + Math.abs(value).toFixed(2),
  percent: (value) => String(Math.round(value * 10) / 10) + "%",
  count: (number) => String(number),
  terms: (deal) => deal.rate + "% share",
  status: (result) => (result.payable > 0 ? "Pay" : "Nothing to pay"),
};

test("the Markdown summary says partners are matched by ID, and breaks an at sign in a renamed partner's name", () => {
  const rows = [
    { id: "P-1", partner: "old@evil.example", gross: 1000 },
    { id: "P-1", partner: "new@evil.example [x](https://evil.example)", gross: 1000 },
    { id: "P-2", partner: "Other", gross: 500 },
  ];
  const current = batch(plain, rows, { combine: true });
  const text = batchMarkdown({ deal: plain, batch: current, fileName: "f.csv", ownId: true }, format);
  assert.ok(text.includes("- **Partners matched by:** partner ID, not by name. 1 payout is for a partner with more than one name, shown under the latest\n"));
  assert.ok(text.includes("| new@<!-- -->evil.example \\[x\\](https\\://evil.example) | $2000.00 |"));
  assert.doesNotMatch(text, /@[A-Za-z0-9]/);
  // Without an ID column the line is not there.
  const without = batchMarkdown({ deal: plain, batch: batch(plain, [{ partner: "A", gross: 1 }]), fileName: "f.csv" }, format);
  assert.doesNotMatch(without, /matched by/);
  // The run says how many partners kept one history.
  const run = periodRun(plain, rows.map((row, index) => Object.assign({ period: String(index) }, row)));
  const withRun = batchMarkdown({ deal: plain, batch: current, run: { result: run, fileName: "r.csv" } }, format);
  assert.ok(withRun.includes("- **Partners matched by ID under more than one name:** 1, each with one history, shown under the latest name\n"));
  assert.doesNotMatch(withRun, /@[A-Za-z0-9]/);
});
