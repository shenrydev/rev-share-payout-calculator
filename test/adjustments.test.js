// The adjustments file: a second small CSV of amounts per partner. Its
// amounts go through the same adjustment step the partner file has, so no
// payout is worked out a new way.
const test = require("node:test");
const assert = require("node:assert/strict");
const { parse, serialize } = require("../csv.js");
const { batch, statement, applyLedger, ledgerReport, parseAmount, MAX_NOTE, MAX_MONEY } = require("../payout.js");
const { batchMarkdown } = require("../summary.js");
require("../sample.js");
const sample = globalThis.RevShareSample;

const pageDeal = { model: "flat", rate: 30, tierMode: "marginal", tiers: [{ upTo: null, rate: 30 }], deductions: 5, guarantee: 0, cap: null, threshold: 50 };
const typed = { rates: { EUR: 1.1, GBP: 1.25 }, reporting: "USD" };
const cents = (value) => Math.round(value * 100) / 100;

function sampleRows() {
  const file = parse(sample.text);
  const at = (name) => file.headers.indexOf(name);
  const picked = {
    rate: "Share Rate %",
    tiers: "Tiers",
    deductions: "Deductions %",
    guarantee: "Minimum Guarantee",
    cap: "Payout Cap",
    threshold: "Payout Threshold",
    balance: "Held Balance",
    withholding: "Withholding %",
    hold: "Hold",
  };
  return file.rows.map((row) => {
    const terms = {};
    for (const name of Object.keys(picked)) terms[name] = row[at(picked[name])];
    const item = { partner: row[at("Partner")], gross: parseAmount(row[at("Gross Revenue")]), terms, currency: row[at("Currency")] };
    item.adjust = row[at("Adjustment")].trim() === "" ? 0 : parseAmount(row[at("Adjustment")]);
    return item;
  });
}

function sampleEntries() {
  const file = parse(sample.adjustments.text);
  assert.deepEqual(file.headers, ["Partner", "Amount", "Reason"]);
  return file.rows.map((row) => ({ partner: row[0], amount: parseAmount(row[1]), note: row[2] }));
}

function run(rows, entries, options) {
  const ledger = applyLedger(rows, entries);
  const result = batch(pageDeal, ledger.rows, options);
  return { ledger, result, report: ledgerReport(ledger, result, options) };
}

test("an amount from the adjustments file gives the same payout as the same amount in the adjustment column", () => {
  const rows = [
    { partner: "Alder Row", gross: 10000 },
    { partner: "Birch Lane", gross: 4000, adjust: -100 },
  ];
  const entries = [
    { partner: "alder row ", amount: -500, note: "Returned orders" },
    { partner: "Birch Lane", amount: 250, note: "Bonus" },
  ];
  const { result, report } = run(rows, entries);
  const inColumn = batch(pageDeal, [
    { partner: "Alder Row", gross: 10000, adjust: -500 },
    { partner: "Birch Lane", gross: 4000, adjust: 150 },
  ]);
  assert.deepEqual(
    result.rows.map((row) => row.result),
    inColumn.rows.map((row) => row.result),
  );
  assert.deepEqual(result.totals, inColumn.totals);
  assert.equal(result.rows[0].result.payout, 2850 - 500);
  assert.equal(report.applied, 2);
  assert.equal(report.partners, 2);
  assert.equal(report.added, 250);
  assert.equal(report.taken, -500);
  assert.equal(report.net, -250);
  assert.deepEqual(report.problems, []);
  // The rows handed in are not changed.
  assert.equal(rows[0].adjust, undefined);
  assert.equal(rows[1].adjust, -100);
});

test("with no lines the payouts are the ones the partner file gives on its own", () => {
  const rows = sampleRows();
  const base = batch(pageDeal, rows, typed);
  const { result, report } = run(rows, [], typed);
  assert.deepEqual(result.totals, base.totals);
  assert.deepEqual(result.payment, base.payment);
  assert.equal(report.lines, 0);
  assert.equal(report.applied, 0);
  assert.ok(result.rows.every((row) => row.ledger === undefined));
});

test("a clawback larger than the payout is not paid and is carried forward as a negative balance", () => {
  const { result } = run([{ partner: "Cedar Mews", gross: 1000 }], [{ partner: "Cedar Mews", amount: -400, note: "" }]);
  const paid = result.rows[0].result;
  assert.equal(paid.payout, 285 - 400);
  assert.equal(paid.payable, 0);
  assert.equal(paid.carry, -115);
  assert.equal(result.totals.owed, -115);
  assert.equal(result.totals.owedPartners, 1);
});

test("several lines for one partner are added up, and each one is kept for the statement", () => {
  const entries = [
    { partner: "Dove Court", amount: -100, note: "First" },
    { partner: "Dove Court", amount: -50, note: "Second" },
    { partner: "Dove Court", amount: 20, note: "" },
  ];
  const { result, report } = run([{ partner: "Dove Court", gross: 2000 }], entries);
  assert.equal(result.rows[0].result.adjust, -130);
  assert.equal(report.partners, 1);
  assert.equal(report.applied, 3);
  const line = statement(result.rows[0]).lines.find((item) => item.kind === "adjust");
  assert.equal(line.amount, -130);
  assert.deepEqual(
    line.ledger.map((item) => [item.amount, item.note]),
    [[-100, "First"], [-50, "Second"], [20, ""]],
  );
});

test("lines that add up to zero still show on the statement and leave the payout alone", () => {
  const entries = [
    { partner: "Elm Yard", amount: -75, note: "Taken" },
    { partner: "Elm Yard", amount: 75, note: "Given back" },
  ];
  const { result } = run([{ partner: "Elm Yard", gross: 2000 }], entries);
  assert.equal(result.rows[0].result.payout, 570);
  const lines = statement(result.rows[0]).lines;
  const line = lines.find((item) => item.kind === "adjust");
  assert.equal(line.amount, 0);
  assert.equal(line.ledger.length, 2);
  // A partner with no adjustment at all still has no adjustment line.
  const plain = batch(pageDeal, [{ partner: "Elm Yard", gross: 2000 }]);
  assert.equal(statement(plain.rows[0]).lines.find((item) => item.kind === "adjust"), undefined);
});

test("a line that cannot be used is listed with a reason and changes no payout", () => {
  const rows = [
    { partner: "Fir Close", gross: 5000 },
    { partner: "Gorse Hill", gross: NaN },
  ];
  const entries = [
    { partner: "Nobody Here", amount: -40, note: "x" },
    { partner: "", amount: -10, note: "x" },
    { partner: "Fir Close", amount: NaN, note: "x" },
    { partner: "Fir Close", amount: MAX_MONEY * 2, note: "x" },
    { partner: "Gorse Hill", amount: -20, note: "x" },
  ];
  const base = batch(pageDeal, rows);
  const { result, report } = run(rows, entries);
  assert.deepEqual(result.totals, base.totals);
  assert.equal(report.applied, 0);
  assert.equal(report.unmatched, 1);
  assert.equal(report.unmatchedTotal, -40);
  assert.equal(report.bad, 3);
  assert.equal(report.skipped, 1);
  assert.deepEqual(
    report.problems.map((problem) => problem.reason),
    [
      "no partner in the partner file has this name",
      "the line has no partner name",
      "the amount is not a number",
      "the amount is too large",
      "the partner was skipped in the partner file",
    ],
  );
});

test("each row its own payout: the amount goes to the partner's first row, once", () => {
  const rows = [
    { partner: "Hazel Wharf", gross: 1000 },
    { partner: "Hazel Wharf", gross: 3000 },
  ];
  const entries = [{ partner: "HAZEL WHARF", amount: -60, note: "" }];
  const each = run(rows, entries);
  assert.deepEqual(
    each.result.rows.map((row) => row.result.adjust),
    [-60, 0],
  );
  const added = run(rows, entries, { combine: true });
  assert.equal(added.result.rows.length, 1);
  assert.equal(added.result.rows[0].result.adjust, -60);
  assert.equal(each.result.totals.payout, added.result.totals.payout);
  assert.equal(added.report.partners, 1);
});

test("an amount for a partner in another currency is converted at the rate typed for that currency", () => {
  const rows = [{ partner: "Iris Quay", gross: 1000, currency: "EUR" }];
  const { result, report } = run(rows, [{ partner: "Iris Quay", amount: 100, note: "Fee" }], typed);
  assert.equal(cents(result.rows[0].result.adjust), 110);
  assert.deepEqual(result.rows[0].ledger, [{ amount: 100, code: "EUR", converted: 100 * 1.1, note: "Fee" }]);
  assert.equal(cents(report.added), 110);
  // With no rate typed the partner is skipped, and so is the line.
  const none = run(rows, [{ partner: "Iris Quay", amount: 100, note: "Fee" }], { reporting: "USD" });
  assert.equal(none.result.rows.length, 0);
  assert.equal(none.report.skipped, 1);
});

test("a note is kept as one line of at most 80 characters", () => {
  const entries = [
    { partner: "Juniper Row", amount: 1, note: "line one\r\nline two\tend" },
    { partner: "Juniper Row", amount: 1, note: "N".repeat(5000) },
    { partner: "Juniper Row", amount: 1, note: undefined },
  ];
  const { ledger } = run([{ partner: "Juniper Row", gross: 100 }], entries);
  assert.equal(MAX_NOTE, 80);
  assert.equal(ledger.lines[0].note, "line one line two end");
  assert.equal(ledger.lines[1].note, "N".repeat(80) + "...");
  assert.equal(ledger.lines[2].note, "");
});

test("the sample adjustments give the numbers the README states", () => {
  for (const combine of [false, true]) {
    const options = Object.assign({ combine }, typed);
    const base = batch(pageDeal, sampleRows(), options);
    const { result, report } = run(sampleRows(), sampleEntries(), options);
    assert.equal(report.lines, 7);
    assert.equal(report.applied, 4);
    assert.equal(report.partners, 3);
    assert.equal(cents(report.added), 465);
    assert.equal(cents(report.taken), -1335.5);
    assert.equal(cents(report.net), -870.5);
    assert.equal(report.unmatched, 1);
    assert.equal(report.unmatchedTotal, -40);
    assert.equal(report.skipped, 1);
    assert.equal(report.bad, 1);
    assert.equal(report.problems.length, 3);
    assert.equal(cents(base.totals.payout), 99971.29);
    assert.equal(cents(result.totals.payout), 99100.79);
    assert.equal(cents(result.totals.payout - base.totals.payout), -870.5);
    assert.equal(cents(result.totals.payable), combine ? 98119.44 : 98062.44);
    const payout = (name) => cents(result.rows.find((row) => row.partner === name).result.payout);
    assert.equal(payout("Northgate Deals"), 16648.89);
    assert.equal(payout("Lanternfish Video"), 1873.95);
    assert.equal(payout("Wren Hollow Journal"), 1795.2);
    // Every other partner is paid what the partner file alone gives.
    const touched = ["Northgate Deals", "Lanternfish Video", "Wren Hollow Journal"];
    result.rows.forEach((row, index) => {
      if (touched.indexOf(row.partner) === -1) assert.deepEqual(row.result, base.rows[index].result);
    });
  }
});

test("the Markdown summary has one line for the adjustments file, and none without it", () => {
  const format = {
    money: (value) => (value < 0 ? "-$" : "$") + Math.abs(value).toFixed(2),
    percent: (value) => String(Math.round(value * 10) / 10) + "%",
    count: (number) => String(number),
    terms: () => "30% share",
    status: () => "Pay",
  };
  const { result, report } = run(sampleRows(), sampleEntries(), typed);
  const withFile = batchMarkdown({ deal: pageDeal, batch: result, fileName: sample.name, ledger: report }, format).split("\n");
  assert.ok(withFile.includes("- **Adjustments file:** 4 lines applied to 3 payouts, $465.00 added and -$1335.50 taken off, 3 lines not applied"));
  const without = batchMarkdown({ deal: pageDeal, batch: result, fileName: sample.name }, format);
  assert.doesNotMatch(without, /Adjustments file/);
});

test("the sample adjustments file reads back the same after a round trip through the CSV writer", () => {
  const file = parse(sample.adjustments.text);
  const back = parse(serialize([file.headers].concat(file.rows)));
  assert.equal(back.rows.length, 7);
  // The writer marks a cell that starts with a minus as text. The amounts
  // still read as the same numbers.
  assert.deepEqual(
    back.rows.map((row) => parseAmount(row[1].replace(/^'/, ""))),
    file.rows.map((row) => parseAmount(row[1])),
  );
});

test("a line with no ID whose name is on two partner IDs is not applied, and says why", () => {
  const rows = [
    { id: "P-1", partner: "Acme", gross: 5000 },
    { id: "P-2", partner: "Acme", gross: 7000 },
    { id: "P-3", partner: "Birch", gross: 1000 },
    { id: "P-3", partner: "Birch", gross: 1000 },
  ];
  const entries = [
    { partner: "acme", amount: -40, note: "which one" },
    { partner: "Acme", id: "P-2", amount: -25, note: "by ID" },
    // One ID on two rows is one partner, so its name is enough.
    { partner: "Birch", amount: 10, note: "" },
  ];
  const base = batch(pageDeal, rows);
  const { ledger, result, report } = run(rows, entries);
  assert.deepEqual(ledger.lines.map((line) => [line.target, line.reason]), [
    [-1, "the name matches more than one partner ID, so give the line a partner ID"],
    [1, ""],
    [2, ""],
  ]);
  assert.deepEqual(result.rows.map((row) => row.result.adjust), [0, -25, 10, 0]);
  assert.equal(result.rows[0].result.payout, base.rows[0].result.payout);
  assert.equal(report.applied, 2);
  assert.equal(report.ambiguous, 1);
  assert.equal(report.ambiguousTotal, -40);
  assert.deepEqual([report.unmatched, report.bad, report.skipped], [0, 0, 0]);
  assert.deepEqual(report.problems, [{ index: 0, partner: "acme", amount: -40, reason: "the name matches more than one partner ID, so give the line a partner ID" }]);
  // The same when rows are added up: the two IDs are two partners.
  const added = run(rows, entries, { combine: true });
  assert.deepEqual(added.result.rows.map((row) => row.result.adjust), [0, -25, 10]);
  assert.equal(added.report.ambiguous, 1);
  // A name on one partner only still finds it, as before.
  const plainRows = [{ partner: "Acme", gross: 5000 }, { partner: "Acme", gross: 7000 }];
  assert.deepEqual(applyLedger(plainRows, [{ partner: "Acme", amount: 5 }]).lines.map((line) => [line.target, line.reason]), [[0, ""]]);
  // The page says so in the note, and the Markdown counts the line as not applied.
  const app = require("node:fs").readFileSync(require("node:path").join(__dirname, "..", "app.js"), "utf8");
  assert.match(app, /if \(report\.ambiguous > 0\) \{\n\s+notes\.push\(plural\(report\.ambiguous, "line"\) \+ ", " \+ signedMoney\(report\.ambiguousTotal\) \+ " in all, "/);
  assert.match(app, /no partner ID and a name that more than one partner ID has\. Give /);
  const format = { money: (value) => (value < 0 ? "-$" : "$") + Math.abs(value).toFixed(2), percent: (value) => value + "%", count: (number) => String(number), terms: () => "30% share", status: () => "Pay" };
  const text = batchMarkdown({ deal: pageDeal, batch: result, fileName: "partners.csv", ledger: report }, format);
  assert.match(text, /2 lines applied to 2 payouts, \$10\.00 added and -\$25\.00 taken off, 1 line not applied/);
});

test("a name shared by a partner with an ID and a partner without one does not say which is meant", () => {
  const { applyLedger, ledgerReport } = require("../payout.js");
  const MIXED = "the name matches a partner with an ID and a partner without one, so give that partner an ID too and the line a partner ID";
  const lines = (rows, entries) => applyLedger(rows, entries).lines.map((line) => [line.target, line.reason]);
  // Whichever of the two is first in the file, the line is not applied.
  assert.deepEqual(lines([{ partner: "Acme", id: "P1" }, { partner: "Acme", id: "" }], [{ partner: "Acme", amount: -300 }]), [[-1, MIXED]]);
  assert.deepEqual(lines([{ partner: "Acme", id: "" }, { partner: " acme ", id: "P1" }], [{ partner: "ACME", amount: -300 }]), [[-1, MIXED]]);
  assert.deepEqual(lines([{ partner: "Acme", id: "P1" }, { partner: "Acme" }], [{ partner: "Acme", amount: -300 }]), [[-1, MIXED]]);
  // The rows are left as they were.
  const rows = [{ partner: "Acme", id: "P1", gross: 100 }, { partner: "Acme", id: "", gross: 100 }];
  const ledger = applyLedger(rows, [{ partner: "Acme", amount: -300 }, { partner: "Acme", id: "P1", amount: -20 }]);
  assert.deepEqual(ledger.rows.map((row) => row.adjust), [-20, undefined]);
  // A line with the ID still reaches the partner that has it.
  assert.deepEqual(ledger.lines.map((line) => [line.target, line.reason]), [[-1, MIXED], [0, ""]]);
  // An earlier name of a partner with an ID counts as one of its names.
  assert.deepEqual(lines([{ partner: "Acme", id: "P1" }, { partner: "Acme Group", id: "P1" }, { partner: "Acme", id: "" }], [{ partner: "Acme", amount: 5 }, { partner: "Acme Group", amount: 5 }]), [[-1, MIXED], [0, ""]]);
  // Two IDs and a partner without one: the reason for two IDs, as before.
  assert.deepEqual(lines([{ partner: "Acme", id: "P1" }, { partner: "Acme", id: "P2" }, { partner: "Acme", id: "" }], [{ partner: "Acme", amount: 5 }]), [[-1, "the name matches more than one partner ID, so give the line a partner ID"]]);
  // One partner only, with or without an ID, is found by its name, as before.
  assert.deepEqual(lines([{ partner: "Acme", id: "" }, { partner: "Acme", id: "" }], [{ partner: "Acme", amount: 5 }]), [[0, ""]]);
  assert.deepEqual(lines([{ partner: "Acme", id: "P1" }, { partner: "Acme", id: "P1" }, { partner: "Birch", id: "" }], [{ partner: "Acme", amount: 5 }, { partner: "Birch", amount: 5 }]), [[0, ""], [2, ""]]);
  // The report counts the line as one that does not say which partner, and lists the reason.
  const report = ledgerReport(ledger, batch(pageDeal, ledger.rows));
  assert.deepEqual([report.applied, report.ambiguous, report.mixed, report.mixedTotal, report.unmatched, report.bad], [1, 0, 1, -300, 0, 0]);
  assert.deepEqual(report.problems, [{ index: 0, partner: "Acme", amount: -300, reason: MIXED }]);
  const app = require("node:fs").readFileSync(require("node:path").join(__dirname, "..", "app.js"), "utf8");
  assert.match(app, /if \(report\.mixed > 0\) \{\n\s+notes\.push\(plural\(report\.mixed, "line"\) \+ ", " \+ signedMoney\(report\.mixedTotal\) \+ " in all, "/);
  assert.match(app, /no partner ID and a name that a partner with an ID and a partner without one both have\. Give that partner an ID too, and /);
});
