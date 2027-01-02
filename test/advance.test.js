// Advances as their own term: money paid to a partner ahead of its earnings,
// recouped from each payout, all of it or a percent, until none is left.
// These tests pin the arithmetic, that a file with no advance is worked out
// as it always was, how an advance flows across periods, and what the page,
// the statement, the downloads, and the Markdown say about it.
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { parse, serialize } = require("../csv.js");
const { batch, calculate, rowDeal, statement, forecast, whatIf, periodRun, parseAmount } = require("../payout.js");
const { batchMarkdown } = require("../summary.js");
require("../sample.js");
const sample = globalThis.RevShareSample;

const root = path.join(__dirname, "..");
const read = (name) => fs.readFileSync(path.join(root, name), "utf8");
const cents = (value) => Math.round(value * 100) / 100;

const flat = { model: "flat", rate: 30, deductions: 5, guarantee: 0, cap: null, threshold: 50 };
const plain = { model: "flat", rate: 10, deductions: 0, guarantee: 0, cap: null, threshold: 0 };

function patternsOf(name) {
  const app = read("app.js");
  const source = app.match(new RegExp("var " + name + " = \\{[^\\n]*patterns: \\[([^\\n]*?)\\](, skip: \\[[^\\n]*\\])? \\};"))[1];
  return source.split(/, (?=\/)/).map((text) => new RegExp(text.slice(1, text.lastIndexOf("/")), "i"));
}

test("an advance is recouped from the payout, at the recoupment percent, and never more than is left of it", () => {
  // 6,000 of revenue, 5% deductions, 30% share: a 1,710 payout.
  const half = calculate(flat, 6000, 0, { advance: 5000, recoup: 50 });
  assert.equal(half.payout, 1710);
  assert.equal(half.recouped, 855);
  assert.equal(half.advanceLeft, 4145);
  assert.equal(half.payable, 855);
  assert.equal(half.recoupRate, 50);
  // With no percent, all of the payout recoups the advance.
  const all = calculate(flat, 6000, 0, { advance: 5000 });
  assert.equal(all.recoupRate, 100);
  assert.equal(all.recouped, 1710);
  assert.equal(all.payable, 0);
  assert.equal(all.advanceLeft, 3290);
  // The last of an advance: only what is left is recouped, and the rest is paid.
  const last = calculate(flat, 6000, 0, { advance: 400 });
  assert.equal(last.recouped, 400);
  assert.equal(last.advanceLeft, 0);
  assert.equal(last.payable, 1310);
  const lastHalf = calculate(flat, 6000, 0, { advance: 400, recoup: 50 });
  assert.equal(lastHalf.recouped, 400);
  assert.equal(lastHalf.payable, 1310);
  // A rate of 0% recoups nothing.
  const none = calculate(flat, 6000, 0, { advance: 400, recoup: 0 });
  assert.deepEqual([none.recouped, none.advanceLeft, none.payable], [0, 400, 1710]);
});

test("the payout, what you keep, and the effective rate are before recoupment", () => {
  const without = calculate(flat, 6000);
  const withAdvance = calculate(flat, 6000, 0, { advance: 5000, recoup: 50 });
  for (const name of ["gross", "net", "share", "payout", "keep", "effectiveRate", "raised", "capped", "adjustment"]) assert.equal(withAdvance[name], without[name], name);
  assert.equal(without.payable - withAdvance.payable, withAdvance.recouped);
});

test("with no advance every amount is what it was, and the new fields are zero", () => {
  const cases = [
    [flat, 6000, 0, undefined],
    [flat, 100, 30, undefined],
    [flat, -200, 0, { adjust: -50 }],
    [Object.assign({}, flat, { guarantee: 1000, cap: 1500, withholding: 10 }), 9000, -200, { hold: true }],
  ];
  for (const [deal, gross, balance, extra] of cases) {
    const base = calculate(deal, gross, balance, extra);
    assert.deepEqual([base.advance, base.recouped, base.advanceLeft, base.recoupRate, base.position], [0, 0, 0, 100, null]);
    for (const advance of [0, -500, NaN, "5000", null, undefined, Infinity, {}, "=1+1"]) {
      const same = calculate(deal, gross, balance, Object.assign({}, extra, { advance }));
      assert.deepEqual(same, base, String(advance));
    }
    // A recoupment rate with no advance does nothing but ride along.
    const rate = calculate(deal, gross, balance, Object.assign({}, extra, { recoup: 40 }));
    assert.deepEqual(Object.assign({}, rate, { recoupRate: 100 }), base);
  }
});

test("nothing is recouped from a payout that is not above zero, and a negative balance still comes off", () => {
  // A clawback larger than the earnings: -200. The advance waits.
  const below = calculate(Object.assign({}, flat, { guarantee: 500 }), 640, 0, { adjust: -700, advance: 1000 });
  assert.equal(below.payout, -200);
  assert.deepEqual([below.recouped, below.advanceLeft, below.payable, below.carry], [0, 1000, 0, -200]);
  const zero = calculate(flat, 0, 0, { advance: 1000 });
  assert.deepEqual([zero.recouped, zero.advanceLeft], [0, 1000]);
  // 1,710 less 855 recouped is 855. The -200 brought in comes off that: 655 is paid.
  const owing = calculate(flat, 6000, -200, { advance: 5000, recoup: 50 });
  assert.deepEqual([owing.recouped, owing.payable, owing.carry], [855, 655, 0]);
  // A held balance brought in is not earnings, so it is never recouped. It is paid with the rest.
  const held = calculate(flat, 6000, 300, { advance: 5000 });
  assert.deepEqual([held.recouped, held.payable], [1710, 300]);
});

test("the threshold, a hold, and withholding work on what is left after recoupment", () => {
  // 285 less 256.50 recouped is 28.50, under the 50 threshold: held.
  const under = calculate(flat, 1000, 0, { advance: 5000, recoup: 90 });
  assert.equal(cents(under.recouped), 256.5);
  assert.deepEqual([under.payable, cents(under.held), cents(under.carry)], [0, 28.5, 28.5]);
  // On hold: the recoupment still happens, and what is left is carried.
  const hold = calculate(flat, 6000, 0, { advance: 5000, recoup: 50, hold: true });
  assert.deepEqual([hold.recouped, hold.payable, hold.carry, hold.onHold], [855, 0, 855, true]);
  // Withholding is a percent of what is paid now, after recoupment.
  const withheld = calculate(Object.assign({}, flat, { withholding: 10 }), 6000, 0, { advance: 5000, recoup: 50 });
  assert.deepEqual([withheld.payable, withheld.withheld, withheld.paid], [855, 85.5, 769.5]);
  // What came in plus what was earned is what was recouped, paid, and carried.
  for (const result of [under, hold, withheld]) assert.equal(cents(result.balance + result.payout), cents(result.recouped + result.payable + result.carry));
});

test("a guarantee and a cap set the payout first, and the advance is recouped from the result", () => {
  // The share is 285. The guarantee makes it 1,000, and all of that recoups the advance.
  const raised = calculate(Object.assign({}, flat, { guarantee: 1000 }), 1000, 0, { advance: 5000 });
  assert.deepEqual([raised.payout, raised.recouped, raised.payable], [1000, 1000, 0]);
  const capped = calculate(Object.assign({}, flat, { cap: 1000 }), 6000, 0, { advance: 5000, recoup: 25 });
  assert.deepEqual([capped.payout, capped.recouped, capped.payable], [1000, 250, 750]);
});

test("a partner file reads an advance and a recoupment rate per partner, and refuses a cell it cannot use", () => {
  const read = rowDeal(flat, { advance: "$5,000.00", recoup: "50%" });
  assert.deepEqual([read.advance, read.advanceFromFile, read.recoup, read.recoupFromFile, read.errors], [5000, true, 50, true, []]);
  // An advance is not a term of the deal.
  assert.deepEqual(read.fromFile, []);
  assert.equal(read.deal, flat);
  const blank = rowDeal(flat, { advance: " ", recoup: "" });
  assert.deepEqual([blank.advance, blank.advanceFromFile, blank.recoup, blank.recoupFromFile], [0, false, 100, false]);
  assert.deepEqual([rowDeal(flat, undefined).advance, rowDeal(flat, undefined).recoup], [0, 100]);
  const bad = [
    [{ advance: "-500" }, "the advance is negative"],
    [{ advance: "(500)" }, "the advance is negative"],
    [{ advance: "soon" }, "the advance is not a number"],
    [{ advance: "1e15" }, "the advance is not a number"],
    [{ advance: "9999999999999" }, "the advance is too large"],
    [{ recoup: "150" }, "the recoupment rate is over 100%"],
    [{ recoup: "-5" }, "the recoupment rate is negative"],
    [{ recoup: "half" }, "the recoupment rate is not a number"],
  ];
  for (const [terms, reason] of bad) {
    const refused = rowDeal(flat, terms);
    assert.equal(refused.deal, null);
    assert.deepEqual(refused.errors, [reason]);
  }
  // 0.5 could be 50% or half a percent, so it is asked about, as every rate is.
  assert.match(rowDeal(flat, { recoup: "0.5" }).errors[0], /^the recoupment rate is 0\.5, which could be a fraction/);
  assert.equal(rowDeal(flat, { recoup: "0.5%" }).recoup, 0.5);
});

test("batch adds up what was brought in, recouped, and left, and a file with no advance column is unchanged", () => {
  const rows = [
    { partner: "Marrow Lane Books", gross: 6000, terms: { advance: "5000", recoup: "50" } },
    { partner: "Kestrel Row", gross: 9000, terms: { advance: "", recoup: "" } },
    { partner: "Tansy Field", gross: 2000, terms: { advance: "100", recoup: "" } },
    { partner: "Vireo", gross: 0, terms: { advance: "700", recoup: "" } },
    { partner: "Bad", gross: 100, terms: { advance: "n/a", recoup: "" } },
  ];
  const result = batch(flat, rows);
  assert.deepEqual(result.advance, { partners: 3, brought: 5800, recouped: 955, recoupedPartners: 2, left: 4845 });
  assert.deepEqual(result.problems, [{ index: 4, partner: "Bad", reason: "the advance is not a number" }]);
  assert.deepEqual(result.rows.map((row) => [Boolean(row.advanceFromFile), Boolean(row.recoupFromFile)]), [[true, true], [false, false], [true, false], [true, false]]);
  // Total payout and what you keep are before recoupment. Paid now is after it.
  const without = batch(flat, rows.slice(0, 4).map((row) => ({ partner: row.partner, gross: row.gross })));
  assert.equal(result.totals.payout, without.totals.payout);
  assert.equal(result.totals.keep, without.totals.keep);
  assert.equal(cents(without.totals.payable - result.totals.payable), 955);
  assert.deepEqual(without.advance, { partners: 0, brought: 0, recouped: 0, recoupedPartners: 0, left: 0 });
  for (const row of without.rows) {
    assert.equal(Object.prototype.hasOwnProperty.call(row, "advanceFromFile"), false);
    assert.equal(row.result.recouped, 0);
  }
  // The main sample has no advance column: its totals are the ones it always had.
  const file = parse(sample.text);
  assert.equal(file.headers.some((header) => /advance|recoup/i.test(header)), false);
});

test("rows of one partner that give different advances are refused, not added or picked from", () => {
  const rows = [
    { partner: "A", gross: 1000, terms: { advance: "5000", recoup: "50%" } },
    { partner: "A", gross: 1000, terms: { advance: "$5,000.00", recoup: "50" } },
    { partner: "B", gross: 1000, terms: { advance: "5000" } },
    { partner: "B", gross: 1000, terms: { advance: "4000" } },
    { partner: "C", gross: 1000, terms: { advance: "100", recoup: "50" } },
    { partner: "C", gross: 1000, terms: { advance: "", recoup: "60" } },
  ];
  const result = batch(plain, rows, { combine: true });
  // The same advance on each row of A is one advance of 5,000, not 10,000.
  assert.equal(result.rows.length, 1);
  assert.deepEqual([result.rows[0].result.advance, result.rows[0].result.recouped], [5000, 100]);
  assert.deepEqual(result.problems.map((problem) => problem.reason), ["its rows have different advances", "its rows have different recoupment rates"]);
});

test("an advance flows across the periods of a run, and one in the file is used only once", () => {
  const rows = [
    { partner: "A", period: "2026-01", gross: 6000, terms: { advance: "5000", recoup: "50" } },
    { partner: "A", period: "2026-02", gross: 8000, terms: { advance: "5000", recoup: "50" } },
    { partner: "A", period: "2026-03", gross: NaN, terms: { advance: "5000", recoup: "50" } },
    { partner: "A", period: "2026-05", gross: 9000, terms: { advance: "5000", recoup: "50" } },
    { partner: "A", period: "2026-06", gross: 30000, terms: { advance: "5000", recoup: "50" } },
    { partner: "A", period: "2026-07", gross: 1000, terms: { advance: "5000", recoup: "50" } },
    { partner: "B", period: "2026-02", gross: 1000 },
  ];
  const run = periodRun(flat, rows);
  const lines = run.lines.filter((line) => line.partner === "A");
  assert.deepEqual(lines.map((line) => [line.period, cents(line.result.advance), cents(line.result.recouped), cents(line.result.advanceLeft), cents(line.result.payable)]), [
    ["2026-01", 5000, 855, 4145, 855],
    ["2026-02", 4145, 1140, 3005, 1140],
    // Skipped in 2026-03 and absent from 2026-04: the 3,005 waits.
    ["2026-05", 3005, 1282.5, 1722.5, 1282.5],
    // Half of 8,550 is more than the 1,722.50 left, so only that is recouped.
    ["2026-06", 1722.5, 1722.5, 0, 6827.5],
    // The advance in the file is not started again once it is recouped.
    ["2026-07", 0, 0, 0, 285],
  ]);
  assert.deepEqual(run.advance.periods.map((period) => [cents(period.recouped), cents(period.left)]), [[855, 4145], [1140, 3005], [0, 3005], [1282.5, 1722.5], [1722.5, 0], [0, 0]]);
  assert.deepEqual([run.advance.partners, run.advance.brought, run.advance.recouped, run.advance.left], [1, 5000, 5000, 0]);
  assert.deepEqual([run.partners[0].recouped, run.partners[0].advanceLeft], [5000, 0]);
  // Over the run, what was earned is what was recouped plus what was paid.
  assert.equal(cents(run.partners[0].payout), cents(run.partners[0].recouped + run.partners[0].payable));
  // The totals and the periods carry no new keys, so an older reader of them is not surprised.
  assert.deepEqual(Object.keys(run.totals), ["partners", "gross", "payout", "payable", "carry", "owed"]);
  assert.deepEqual(Object.keys(run.periods[0]), ["name", "partners", "gross", "payout", "payable", "carry", "owed", "skipped", "runningPayout", "runningPaid"]);
});

test("the advance sample gives the numbers the README states", () => {
  const file = parse(sample.periodTerms.text);
  const at = (name) => file.headers.indexOf(name);
  const rows = file.rows.map((row) => ({ id: row[at("Partner ID")], partner: row[at("Partner")], period: row[at("Period")], gross: parseAmount(row[at("Gross Revenue")]), terms: { tiers: row[at("Tiers")], advance: row[at("Advance")], recoup: row[at("Recoupment %")] } }));
  const run = periodRun(Object.assign({ tierMode: "marginal", tiers: [{ upTo: null, rate: 30 }] }, flat), rows);
  const lines = run.lines.filter((line) => line.id === "P-202");
  assert.deepEqual(lines.map((line) => [cents(line.result.payout), cents(line.result.recouped), cents(line.result.advanceLeft), cents(line.result.payable)]), [
    [1710, 855, 4145, 855],
    [2280, 1140, 3005, 1140],
    [2565, 1282.5, 1722.5, 1282.5],
  ]);
  assert.deepEqual([run.advance.partners, run.advance.brought, cents(run.advance.recouped), cents(run.advance.left)], [1, 5000, 3277.5, 1722.5]);
  assert.equal(cents(run.totals.payout), 17950);
  assert.equal(cents(run.totals.payable), 14672.5);
});

test("the next period estimate brings in what is left of the advance, not the advance in the file again", () => {
  const rows = [
    { partner: "A", gross: 6000, terms: { advance: "2000", recoup: "" } },
    { partner: "B", gross: 6000, terms: { advance: "", recoup: "" } },
  ];
  const current = batch(flat, rows);
  assert.deepEqual([current.rows[0].result.recouped, current.rows[0].result.advanceLeft], [1710, 290]);
  const next = forecast(flat, rows, {}, current, { growth: 0 });
  // 290 is left, so 290 of the same 1,710 is recouped and 1,420 is paid.
  assert.deepEqual([next.rows[0].next.advance, next.rows[0].next.recouped, next.rows[0].next.payable, next.rows[0].next.advanceLeft], [290, 290, 1420, 0]);
  assert.deepEqual([next.rows[1].next.advance, next.rows[1].next.payable], [0, 1710]);
  // A what-if keeps the advance the file gives: only the terms move.
  const other = whatIf(flat, rows, {}, current, { points: 10 });
  assert.deepEqual([other.rows[0].next.advance, other.rows[0].next.payout, other.rows[0].next.recouped, other.rows[0].next.payable], [2000, 2280, 2000, 280]);
});

test("the statement has a line for what was recouped and one for the unrecouped balance, and none without an advance", () => {
  const kindsOf = (row) => statement(row).lines.map((line) => line.kind);
  const result = batch(flat, [
    { partner: "A", gross: 6000, terms: { advance: "5000", recoup: "50" } },
    { partner: "B", gross: 6000, terms: { advance: "", recoup: "" } },
    { partner: "C", gross: 0, terms: { advance: "700", recoup: "" } },
  ]);
  assert.deepEqual(kindsOf(result.rows[0]), ["gross", "deductions", "net", "band", "payout", "recoup", "balance", "payable", "carry", "advance"]);
  assert.deepEqual(kindsOf(result.rows[1]), ["gross", "deductions", "net", "band", "payout", "balance", "payable", "carry"]);
  const lines = statement(result.rows[0]).lines;
  assert.deepEqual(lines.find((line) => line.kind === "recoup"), { kind: "recoup", amount: -855, advance: 5000, rate: 50, after: 855 });
  assert.deepEqual(lines.find((line) => line.kind === "advance"), { kind: "advance", amount: 4145, before: 5000 });
  assert.equal(lines.find((line) => line.kind === "payable").total, 855);
  // The payout, the recoupment, and the balance add up to what is paid and carried.
  const amount = (kind) => lines.find((line) => line.kind === kind).amount;
  assert.equal(amount("payout") + amount("recoup") + amount("balance"), amount("payable") + amount("carry"));
  // Nothing recouped is written as zero, never as minus zero.
  const idle = statement(result.rows[2]).lines.find((line) => line.kind === "recoup");
  assert.ok(Object.is(idle.amount, 0));
  assert.deepEqual(statement(result.rows[0]).terms.slice(-2), [{ name: "advance", value: 5000, fromFile: true }, { name: "recoup", value: 50, fromFile: true }]);
  assert.deepEqual(statement(result.rows[2]).terms.slice(-2), [{ name: "advance", value: 700, fromFile: true }, { name: "recoup", value: 100, fromFile: false }]);
  assert.equal(statement(result.rows[1]).terms.some((term) => term.name === "advance" || term.name === "recoup"), false);
  // A statement built from an older result, with no advance fields, still works.
  const old = JSON.parse(JSON.stringify(result.rows[1]));
  for (const name of ["advance", "recouped", "advanceLeft", "recoupRate", "position"]) delete old.result[name];
  assert.deepEqual(kindsOf(old), kindsOf(result.rows[1]));
});

test("a hostile advance or recoupment cell is never used, repeated, or written out", () => {
  const hostile = ['=HYPERLINK("https://evil.example","x")', "+5000", "@SUM(A1)", "<script>alert(1)</script>", "5000; DROP TABLE", "5,000,000,000,000,000", "0x1388", "1e4", "५०००", "Infinity", "NaN", "5000\n=1+1"];
  for (const column of ["advance", "recoup"]) {
    const result = batch(flat, hostile.map((cell) => ({ partner: "P", gross: 6000, terms: { [column]: cell } })));
    assert.equal(result.rows.length, 0, column);
    assert.equal(result.problems.length, hostile.length);
    for (const problem of result.problems) {
      assert.match(problem.reason, /^the (advance|recoupment rate) is (not a number|too large|over 100%)$/);
      assert.doesNotMatch(problem.reason, /[=+@<>()]|script|HYPERLINK|SUM|DROP/);
    }
    assert.deepEqual(result.advance, { partners: 0, brought: 0, recouped: 0, recoupedPartners: 0, left: 0 });
  }
  // The amounts the download writes are numbers the page worked out.
  const result = batch(flat, [{ partner: "=cmd|x", gross: 6000, terms: { advance: "5000", recoup: "50" } }]).rows[0].result;
  assert.equal(serialize([["=cmd|x", result.advance, result.recoupRate, result.recouped, result.advanceLeft]]).trim(), "'=cmd|x,5000,50,855,4145");
});

test("the page picks the advance columns by plain headers, and reads its own download back without counting twice", () => {
  const advance = patternsOf("ADVANCE_COLUMN");
  const recoup = patternsOf("RECOUP_COLUMN");
  const balance = patternsOf("BALANCE_COLUMN");
  const app = read("app.js");
  const balanceSkip = app.match(/var BALANCE_COLUMN = \{[^\n]*skip: \[([^\n]*)\] \};/)[1].split(/, (?=\/)/).map((text) => new RegExp(text.slice(1, text.lastIndexOf("/")), "i"));
  const hit = (patterns, header) => patterns.some((pattern) => pattern.test(header));
  for (const header of ["Advance", "advance", "Advance balance", "Unrecouped advance", "Unrecouped advance balance", "Outstanding advance"]) assert.ok(hit(advance, header), header);
  // What came in and what was recouped last period are not next period's advance.
  for (const header of ["Advance brought in", "Advance recouped this period", "Advanced tier", "Recoupment %", "Balance to carry forward", "Held balance in"]) assert.ok(!hit(advance, header), header);
  for (const header of ["Recoupment %", "Recoup", "Recoupment", "Recoupment rate", "recoup pct", "Recoupment rate (%)"]) assert.ok(hit(recoup, header), header);
  for (const header of ["Advance recouped this period", "Unrecouped advance balance", "Withholding %"]) assert.ok(!hit(recoup, header), header);
  // The unrecouped balance is never taken for the held balance, and the held balance is still found.
  for (const header of ["Unrecouped advance balance", "Advance balance", "Advance brought in"]) assert.ok(hit(balanceSkip, header), header);
  for (const header of ["Balance to carry forward", "Held Balance", "Carry forward"]) {
    assert.ok(hit(balance, header), header);
    assert.ok(!hit(balanceSkip, header), header);
  }
  // Every place that picks the held balance column leaves the advance columns out of it.
  assert.equal([...app.matchAll(/guess\(file\.headers, column\.patterns, column\.skip\)/g)].length, 3);
  assert.equal([...app.matchAll(/guess\(file\.headers, column\.patterns\)/g)].length, 0);
  assert.match(app, /if \(showAdvance\) header\.push\("Advance brought in", "Recoupment %", "Advance recouped this period", "Unrecouped advance balance"\);/);
  // The balance and its percent are the partner's, after all of its rows. See the round trip tests below.
  assert.match(app, /if \(showAdvance\) \{\n[^\n]*\n[^\n]*\n\s+var lent = RevShare\.advanceCells\(item\);\n\s+line\.push\(cents2\(lent\.brought\), lent\.rate === null \? "" : percentCell\(lent\.rate\), cents2\(lent\.recouped\), cents2\(lent\.left\)\);\n\s+\}/);
  assert.match(app, /if \(view\.showAdvance\) rows\[0\]\.push\("Advance brought in", "Recoupment %", "Advance recouped this period", "Unrecouped advance balance"\);/);
  // The periods file reads the two columns by their headers, like its other terms.
  assert.match(app, /file\.terms = FILE_COLUMNS\.concat\(\[HOLD_COLUMN, ADVANCE_COLUMN, RECOUP_COLUMN\]\)/);
  // The page shows the two amounts in the totals, the table, and the statement.
  const html = read("index.html");
  assert.match(html, /<dt>Advance recouped this period<\/dt>\s*<dd id="batch-recouped">/);
  assert.match(html, /<dt>Unrecouped advance balance<\/dt>\s*<dd id="batch-advance">/);
  assert.match(html, /<label for="col-advance">Advance column \(\$\)<\/label>/);
  assert.match(html, /<label for="col-recoup">Recoupment column \(%\)<\/label>/);
  assert.match(app, /label = "Advance recouped this period";/);
  assert.match(app, /label = "Unrecouped advance balance";/);
  assert.match(app, /if \(showAdvance\) titles\.push\("Advance recouped this period", "Unrecouped advance balance"\);/);
});

const format = {
  money: (value) => (value < 0 ? "-$" : "$") + Math.abs(value).toFixed(2),
  percent: (value) => String(Math.round(value * 10) / 10) + "%",
  count: (number) => String(number),
  terms: (deal) => deal.rate + "% share",
  status: (result) => (result.payable > 0 ? "Pay" : "Nothing to pay"),
};
const cells = (text) => text.replace(/\\[\s\S]/g, "xx").split("|").slice(1, -1).map((cell) => cell.trim());

test("the Markdown summary has the recouped amount and the unrecouped balance, for the file and for a run", () => {
  const rows = [
    { partner: "Marrow Lane Books", gross: 6000, terms: { advance: "5000", recoup: "50" } },
    { partner: "Kestrel Row", gross: 9000, terms: {} },
  ];
  const current = batch(flat, rows);
  const text = batchMarkdown({ deal: flat, batch: current, fileName: "f.csv", showAdvance: true }, format);
  assert.ok(text.includes("- **Advance recouped this period:** $855.00 from 1 payout, not paid again\n"));
  assert.ok(text.includes("- **Unrecouped advance balance:** $4145.00 of the $5000.00 brought in by 1 partner\n"));
  // A file with no advance has neither line.
  const without = batchMarkdown({ deal: flat, batch: batch(flat, [{ partner: "A", gross: 6000 }]), fileName: "f.csv" }, format);
  assert.doesNotMatch(without, /[Aa]dvance|recoup/);
  const periods = [0, 1, 2].map((index) => ({ partner: "Marrow Lane Books", period: "2026-0" + (index + 1), gross: [6000, 8000, 9000][index], terms: { advance: "5000", recoup: "50" } }));
  const run = periodRun(flat, periods);
  const withRun = batchMarkdown({ deal: flat, batch: current, run: { result: run, fileName: "r.csv" } }, format);
  assert.ok(withRun.includes("- **Advance recouped, all periods:** $3277.50 of the $5000.00 brought in by 1 partner\n"));
  assert.ok(withRun.includes("- **Unrecouped advance balance after the last period:** $1722.50\n"));
  assert.ok(withRun.includes("| Period | Partners | Gross revenue | Total payout | Paid now | Held balance carried forward | Running total payout | Advance recouped this period | Unrecouped advance balance |"));
  assert.ok(withRun.includes("| 2026-02 | 1 | $8000.00 | $2280.00 | $1140.00 | $0.00 | $3990.00 | $1140.00 | $3005.00 |"));
  const section = withRun.slice(withRun.indexOf("### Several periods in one run"));
  const table = section.split("\n").filter((row) => /^\| /.test(row)).slice(0, 5);
  for (const row of table) assert.equal(cells(row).length, 9, row);
  // A run with no advance keeps the seven columns it had.
  const plainRun = batchMarkdown({ deal: flat, batch: current, run: { result: periodRun(flat, [{ partner: "A", period: "1", gross: 1000 }]), fileName: "r.csv" } }, format);
  assert.ok(plainRun.includes("| Period | Partners | Gross revenue | Total payout | Paid now | Held balance carried forward | Running total payout |\n| --- | --- | --- | --- | --- | --- | --- |\n"));
});

test("in a run the recoupment percent comes along with the advance, and a later period that states one replaces it", () => {
  const rows = [
    { partner: "A", period: "2026-01", gross: 6000, terms: { advance: "5000", recoup: "50" } },
    // Blank cells: the 4,145 that is left is still recouped at 50%, not at 100%.
    { partner: "A", period: "2026-02", gross: 8000, terms: { advance: "", recoup: "" } },
    { partner: "A", period: "2026-03", gross: 4000 },
    // A percent stated later takes over from here on.
    { partner: "A", period: "2026-04", gross: 4000, terms: { advance: "", recoup: "25" } },
    { partner: "A", period: "2026-05", gross: 4000, terms: { advance: "", recoup: "" } },
    // A partner with an advance and no percent anywhere is recouped at 100%, as before.
    { partner: "B", period: "2026-01", gross: 1000, terms: { advance: "1000", recoup: "" } },
    { partner: "B", period: "2026-02", gross: 1000, terms: { advance: "", recoup: "" } },
  ];
  const run = periodRun(flat, rows);
  assert.deepEqual(run.problems, []);
  const of = (partner) => run.lines.filter((line) => line.partner === partner).map((line) => [line.period, line.result.recoupRate, cents(line.result.advance), cents(line.result.recouped), cents(line.result.advanceLeft), cents(line.result.payable)]);
  assert.deepEqual(of("A"), [
    ["2026-01", 50, 5000, 855, 4145, 855],
    ["2026-02", 50, 4145, 1140, 3005, 1140],
    ["2026-03", 50, 3005, 570, 2435, 570],
    ["2026-04", 25, 2435, 285, 2150, 855],
    ["2026-05", 25, 2150, 285, 1865, 855],
  ]);
  assert.deepEqual(of("B"), [
    ["2026-01", 100, 1000, 285, 715, 0],
    ["2026-02", 100, 715, 285, 430, 0],
  ]);
  // Rows of one period that state the percent on one row only agree, as they always did.
  const split = periodRun(flat, [
    { partner: "A", period: "1", gross: 3000, terms: { advance: "5000", recoup: "50" } },
    { partner: "A", period: "1", gross: 3000, terms: { advance: "", recoup: "" } },
    { partner: "A", period: "2", gross: 8000 },
  ]);
  assert.deepEqual(split.lines.map((line) => [line.result.recoupRate, cents(line.result.recouped)]), [[50, 855], [50, 1140]]);
  // The page and the run download show the percent in use next to what it recouped.
  const app = read("app.js");
  assert.match(app, /if \(showAdvance\) lineTitles\.push\("Recoupment %", "Advance recouped this period", "Unrecouped advance balance"\);/);
  assert.match(app, /if \(showAdvance\) cells\.push\(result\.advance > 0 \? percent\(result\.recoupRate\) : "", money\(result\.recouped\), money\(result\.advanceLeft\)\);/);
  assert.match(app, /if \(view\.showAdvance\) rows\[0\]\.push\("Advance brought in", "Recoupment %", "Advance recouped this period", "Unrecouped advance balance"\);/);
  assert.match(app, /if \(view\.showAdvance\) extra\.push\(cents2\(result\.advance\), result\.advance > 0 \? percentCell\(result\.recoupRate\) : "", cents2\(result\.recouped\), cents2\(result\.advanceLeft\)\);/);
});

test("each row its own payout: rows of one partner draw one advance down in file order, and the totals count it once", () => {
  const rows = [
    { partner: "A", gross: 4000, terms: { advance: "500", recoup: "" } },
    { partner: "B", gross: 4000, terms: { advance: "300", recoup: "" } },
    { partner: " a ", gross: 4000, terms: { advance: "500", recoup: "" } },
    { partner: "A", gross: 4000, terms: { advance: "500", recoup: "" } },
  ];
  const result = batch(plain, rows);
  assert.deepEqual(result.problems, []);
  // 400 of payout on each row. The 500 is recouped once: 400, then the 100 that is left, then nothing.
  assert.deepEqual(result.rows.map((item) => [item.result.advance, item.result.recouped, item.result.advanceLeft, item.result.payable]), [
    [500, 400, 100, 0],
    [300, 300, 0, 100],
    [100, 100, 0, 300],
    [0, 0, 0, 400],
  ]);
  assert.deepEqual(result.advance, { partners: 2, brought: 800, recouped: 800, recoupedPartners: 3, left: 0 });
  // Only the first row of a partner brings in the advance its file states.
  assert.deepEqual(result.rows.map((item) => Boolean(item.advanceFromFile)), [true, true, false, false]);
  // The same partner is the same ID when rows have one, whatever the names say.
  const byId = batch(plain, [
    { id: "P-1", partner: "Old name", gross: 4000, terms: { advance: "500", recoup: "50" } },
    { id: "P-1", partner: "New name", gross: 4000, terms: { advance: "500", recoup: "" } },
    { id: "P-2", partner: "New name", gross: 4000, terms: { advance: "500", recoup: "" } },
    { id: "P-1", partner: "New name", gross: 4000, terms: { advance: "", recoup: "" } },
  ]);
  // The percent stated on the first row comes along with the advance.
  assert.deepEqual(byId.rows.map((item) => [item.result.advance, item.result.recoupRate, item.result.recouped, item.result.advanceLeft]), [
    [500, 50, 200, 300],
    [300, 50, 200, 100],
    [500, 100, 400, 100],
    [100, 50, 100, 0],
  ]);
  assert.deepEqual(byId.advance, { partners: 2, brought: 1000, recouped: 900, recoupedPartners: 4, left: 100 });
  // A row that is skipped draws nothing, and a row with no name or ID stands alone.
  const mixed = batch(plain, [
    { partner: "A", gross: NaN, terms: { advance: "500", recoup: "" } },
    { partner: "A", gross: 4000, terms: { advance: "500", recoup: "" } },
    { partner: "", gross: 4000, terms: { advance: "500", recoup: "" } },
    { partner: "", gross: 4000, terms: { advance: "500", recoup: "" } },
  ]);
  assert.deepEqual(mixed.rows.map((item) => [item.result.advance, item.result.recouped]), [[500, 400], [500, 400], [500, 400]]);
  // One row per partner, and rows added up, are worked out as they were.
  const single = batch(plain, rows.slice(0, 2));
  assert.deepEqual(single.advance, { partners: 2, brought: 800, recouped: 700, recoupedPartners: 2, left: 100 });
  const added = batch(plain, rows, { combine: true });
  assert.deepEqual(added.rows.map((item) => [item.result.advance, item.result.recouped, item.result.advanceLeft]), [[500, 500, 0], [300, 300, 0]]);
  // The next period estimate brings in what the partner has left after its last row, once.
  const two = [
    { partner: "A", gross: 2000, terms: { advance: "1000", recoup: "" } },
    { partner: "A", gross: 2000, terms: { advance: "1000", recoup: "" } },
  ];
  const current = batch(plain, two);
  assert.deepEqual(current.rows.map((item) => [item.result.recouped, item.result.advanceLeft]), [[200, 800], [200, 600]]);
  const next = forecast(plain, two, {}, current, { growth: 0 });
  assert.deepEqual(next.rows.map((item) => [item.next.advance, item.next.recouped, item.next.advanceLeft]), [[600, 200, 400], [400, 200, 200]]);
});

// The advance cells of the payouts download, written and read back the way
// the page does it: "Unrecouped advance balance" is picked as the advance
// and "Recoupment %" as the recoupment percent.
const { advanceCells } = require("../payout.js");
const cents2 = (value) => (value < 0 ? -(Math.round(-value * 100) / 100) : Math.round(value * 100) / 100);
const percentCell = (value) => (value > 0 && value < 1 ? value + "%" : value);

function download(result) {
  const lines = [["Partner", "Gross revenue", "Advance brought in", "Recoupment %", "Advance recouped this period", "Unrecouped advance balance", "Partner ID"]];
  result.rows.forEach((item) => {
    const lent = advanceCells(item);
    lines.push([item.partner, cents2(item.result.gross), cents2(lent.brought), lent.rate === null ? "" : percentCell(lent.rate), cents2(lent.recouped), cents2(lent.left), item.id || ""]);
  });
  return serialize(lines);
}

function nextPeriod(text) {
  const parsed = parse(text);
  // Every row was skipped, so the download has a header and nothing else.
  if (!parsed.ok) return [];
  const at = (name) => parsed.headers.indexOf(name);
  return parsed.rows.map((cells) => ({
    partner: cells[at("Partner")],
    id: cells[at("Partner ID")],
    gross: parseAmount(cells[at("Gross revenue")]),
    terms: { advance: cells[at("Unrecouped advance balance")], recoup: cells[at("Recoupment %")] },
  }));
}

test("the payouts download carries each partner's final advance balance, so reading it back brings in exactly what is left", () => {
  const rows = [
    { partner: "Alder Row", gross: 4000, terms: { advance: "2000", recoup: "50" } },
    { partner: "Alder Row", gross: 3000, terms: { advance: "", recoup: "" } },
    { partner: "Beech Lane", gross: 2500, terms: { advance: "", recoup: "" } },
  ];
  const result = batch(flat, rows);
  assert.deepEqual(result.problems, []);
  assert.deepEqual([result.advance.brought, result.advance.recouped, result.advance.left], [2000, 997.5, 1002.5]);
  // Each row still says what it recouped. The balance is the partner's, after all of its rows.
  assert.deepEqual(result.rows.map((item) => [item.result.advanceLeft, item.advanceOut, item.recoupOut]), [[1430, 1002.5, 50], [1002.5, 1002.5, 50], [0, 0, null]]);
  assert.deepEqual(result.rows.map(advanceCells), [
    { brought: 2000, rate: 50, recouped: 570, left: 1002.5 },
    { brought: 1430, rate: 50, recouped: 427.5, left: 1002.5 },
    { brought: 0, rate: null, recouped: 0, left: 0 },
  ]);
  const file = download(result);
  assert.deepEqual(file.split(/\r?\n/).slice(1, 4), ["Alder Row,4000,2000,50,570,1002.5,", "Alder Row,3000,1430,50,427.5,1002.5,", "Beech Lane,2500,0,,0,0,"]);
  // Next period, each row its own payout and rows added up: $1,002.50 comes in, once.
  const each = batch(flat, nextPeriod(file));
  assert.deepEqual(each.problems, []);
  assert.deepEqual([each.advance.partners, each.advance.brought], [1, 1002.5]);
  assert.deepEqual(each.rows.map((item) => [item.result.advance, item.result.recoupRate]), [[1002.5, 50], [432.5, 50], [0, 100]]);
  const added = batch(flat, nextPeriod(file), { combine: true });
  assert.deepEqual(added.problems, []);
  assert.deepEqual([added.advance.partners, added.advance.brought], [1, 1002.5]);
  // The statement ends with the same balance on every row of the partner, and says what the row itself left.
  const ends = result.rows.map((item) => statement(item).lines.find((line) => line.kind === "advance"));
  assert.deepEqual(ends, [{ kind: "advance", amount: 1002.5, before: 2000, own: 1430 }, { kind: "advance", amount: 1002.5, before: 1430 }, undefined]);
  // The page writes those cells, and the statement says when the balance is after later rows.
  const app = read("app.js");
  assert.match(app, /var lent = RevShare\.advanceCells\(item\);\n\s+line\.push\(cents2\(lent\.brought\), lent\.rate === null \? "" : percentCell\(lent\.rate\), cents2\(lent\.recouped\), cents2\(lent\.left\)\);/);
  assert.match(app, /if \(line\.own !== undefined\) detail = "What is left after every row of this partner in the file\. This row left " \+ money\(line\.own\);/);
  // Rows added up: one row for each partner, with its own balance, as before.
  const summed = batch(flat, rows, { combine: true });
  assert.deepEqual(summed.rows.map(advanceCells), [{ brought: 2000, rate: 50, recouped: 997.5, left: 1002.5 }, { brought: 0, rate: null, recouped: 0, left: 0 }]);
  // A result from before these fields existed is written from what it has.
  assert.deepEqual(advanceCells({ result: { advance: 500, recoupRate: 40, recouped: 100, advanceLeft: 400 } }), { brought: 500, rate: 40, recouped: 100, left: 400 });
  assert.deepEqual(advanceCells({ result: {} }), { brought: 0, rate: null, recouped: 0, left: 0 });
});

test("a fuzz of made-up files: download, then load as the next period, brings forward exactly the balance left, in both modes", () => {
  // A small seeded generator, so a failure can be run again.
  let seed = 20270102;
  const random = () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const pick = (list) => list[Math.floor(random() * list.length)];
  const names = ["Alder Row", "alder row ", "Beech Lane", "Cedar Works", "Dune & Sons", ""];
  const ids = ["", "", "P-1", "P-2", "p-1"];
  let withAdvance = 0;
  let shared = 0;
  for (let round = 0; round < 400; round++) {
    const useIds = random() < 0.4;
    const rows = [];
    const count = 1 + Math.floor(random() * 8);
    for (let index = 0; index < count; index++) {
      const row = {
        partner: pick(names),
        gross: random() < 0.1 ? -Math.round(random() * 50000) / 100 : Math.round(random() * 1000000) / 100,
        terms: {
          advance: random() < 0.5 ? "" : String(Math.round(random() * 500000) / 100),
          recoup: pick(["", "", "100", "50", "25", "33.3", "0", "0.5%"]),
        },
      };
      if (useIds) row.id = pick(ids);
      rows.push(row);
    }
    const deal = pick([flat, plain]);
    [false, true].forEach((combine) => {
      const result = batch(deal, rows, { combine });
      const file = download(result);
      // What each partner has left, to the cent, as the download says it.
      const left = new Map();
      const exact = new Map();
      result.rows.forEach((item) => {
        const named = item.id ? "i:" + item.id : item.partner.trim() === "" ? "" : "n:" + item.partner.trim().toLowerCase();
        const key = named === "" ? Symbol("a row with no name and no ID") : named;
        const balance = cents2(advanceCells(item).left);
        if (left.has(key)) {
          assert.equal(left.get(key), balance, `round ${round}: one balance for ${named}`);
          shared++;
        }
        left.set(key, balance);
        exact.set(key, item.advanceOut);
      });
      // Those balances add up to what the totals say is left.
      const sum = [...exact.values()].reduce((all, balance) => all + balance, 0);
      assert.ok(Math.abs(sum - result.advance.left) < 1e-6, `round ${round}: ${sum} is not ${result.advance.left}`);
      const expected = [...left.values()].filter((balance) => balance > 0);
      const total = expected.reduce((sum, balance) => sum + Math.round(balance * 100), 0) / 100;
      if (expected.length > 0) withAdvance++;
      [false, true].forEach((again) => {
        const next = batch(deal, nextPeriod(file), { combine: again });
        const label = `round ${round}, written with combine ${combine}, read with combine ${again}\n${file}`;
        assert.deepEqual(next.problems, [], label);
        assert.equal(next.advance.partners, expected.length, label);
        assert.equal(cents2(next.advance.brought), total, label);
      });
    });
  }
  // The fuzz did reach what it is for.
  assert.ok(withAdvance > 400, String(withAdvance));
  assert.ok(shared > 200, String(shared));
});
