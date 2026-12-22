// Refunds, clawbacks, and negative balances: the rules the README states,
// one test per rule.
const test = require("node:test");
const assert = require("node:assert/strict");
const { calculate, settle, batch, groupRows, statement, rowDeal, parseAmount } = require("../payout.js");

const flat = (extra) => Object.assign({ model: "flat", rate: 30, deductions: 5, guarantee: 0, cap: null, threshold: 50 }, extra);
const tiered = (extra) =>
  Object.assign(
    {
      model: "tiered",
      tierMode: "marginal",
      tiers: [
        { upTo: 10000, rate: 20 },
        { upTo: 50000, rate: 30 },
        { upTo: null, rate: 40 },
      ],
      deductions: 0,
      guarantee: 0,
      cap: null,
      threshold: 0,
    },
    extra,
  );
const cents = (value) => Math.round(value * 100) / 100;
const near = (actual, expected) => assert.ok(Math.abs(actual - expected) < 1e-6, `${actual} is not ${expected}`);
const lineOf = (parts, kind) => parts.lines.find((line) => line.kind === kind);

test("a deal with no refunds and no adjustment pays exactly what it did before", () => {
  const result = calculate(flat({ guarantee: 1000 }), 2000, 0);
  assert.equal(result.payout, 1000);
  assert.equal(result.raised, 1000 - result.share);
  assert.equal(result.clawback, 0);
  assert.equal(result.adjust, 0);
  assert.equal(result.capped, 0);
  assert.equal(result.refunds, 0);
  assert.equal(result.sales, 2000);
  assert.equal(calculate(flat({ cap: 100 }), 2000).payout, 100);
  assert.equal(calculate(flat({ cap: 100 }), 2000).capped, 100 - 570);
});

test("a refund is revenue below zero and lowers the share like revenue that never came in", () => {
  // 1,000 of revenue and a 400 refund is 600 of gross revenue.
  const result = calculate(flat(), 600, 0, { refunds: -400 });
  assert.equal(result.sales, 1000);
  assert.equal(result.refunds, -400);
  near(result.net, 570);
  near(result.share, 171);
  near(result.shareBefore, 285);
  near(result.clawback, -114);
  near(result.payout, 171);
  near(result.payable, 171);
  assert.equal(result.adjustment, "");
});

test("refunds larger than revenue leave a negative payout that is not paid and is carried forward", () => {
  const result = calculate(flat(), -200, 0, { refunds: -1200 });
  near(result.net, -190);
  near(result.share, -57);
  near(result.payout, -57);
  assert.equal(result.payable, 0);
  assert.equal(result.held, 0);
  near(result.carry, -57);
  assert.equal(result.effectiveRate, 0);
  // A gross below zero with nothing else said is all refunds.
  const alone = calculate(flat(), -200);
  assert.equal(alone.sales, 0);
  assert.equal(alone.refunds, -200);
  near(alone.payout, -57);
});

test("net revenue below zero is charged at the first tier's rate, for both kinds of tier", () => {
  for (const tierMode of ["marginal", "whole"]) {
    const result = calculate(tiered({ tierMode }), -1000);
    near(result.share, -200);
    assert.deepEqual(result.bands.map((band) => band.revenue), [-1000, 0, 0]);
    assert.deepEqual(result.bands.map((band) => cents(band.share)), [-200, 0, 0]);
  }
});

test("a refund unwinds tiers from the top", () => {
  // 60,000 before refunds pays 2,000 + 12,000 + 4,000. A 15,000 refund takes
  // back the 10,000 in the top tier at 40% and 5,000 of the middle one at 30%.
  const result = calculate(tiered(), 45000, 0, { refunds: -15000 });
  near(result.shareBefore, 18000);
  near(result.share, 12500);
  near(result.clawback, -5500);
  near(result.payout, 12500);
});

test("the guarantee does not swallow a clawback from refunds", () => {
  // Share on revenue before refunds is 285, so the guarantee adds 715. The
  // refund took 114 off the share and that still comes off: 1,000 less 114.
  const result = calculate(flat({ guarantee: 1000 }), 600, 0, { refunds: -400 });
  near(result.shareBefore, 285);
  near(result.raised, 715);
  near(result.clawback, -114);
  near(result.payout, 886);
  assert.equal(result.adjustment, "guarantee");
  // With no refund the same partner gets the guarantee and no less.
  assert.equal(calculate(flat({ guarantee: 1000 }), 1000).payout, 1000);
  // The payout moves smoothly as refunds pass revenue. There is no cliff.
  near(calculate(flat({ guarantee: 1000 }), 0, 0, { refunds: -1000 }).payout, 715);
  near(calculate(flat({ guarantee: 1000 }), -1, 0, { refunds: -1001 }).payout, 714.715);
});

test("the guarantee does not swallow a negative adjustment either", () => {
  const result = calculate(flat({ guarantee: 500 }), 640, 0, { adjust: -700 });
  near(result.share, 182.4);
  near(result.raised, 317.6);
  near(result.payout, -200);
  assert.equal(result.payable, 0);
  near(result.carry, -200);
  near(result.share + result.raised + result.adjust + result.capped, result.payout);
});

test("the cap comes after clawbacks and adjustments and only ever lowers a payout", () => {
  // The share is 28,500. A 2,000 clawback leaves 26,500, still over the cap.
  const over = calculate(flat({ cap: 25000 }), 100000, 0, { adjust: -2000 });
  assert.equal(over.payout, 25000);
  near(over.capped, -1500);
  assert.equal(over.adjustment, "cap");
  // A 5,000 clawback leaves 23,500, under the cap, so the cap does nothing.
  const under = calculate(flat({ cap: 25000 }), 100000, 0, { adjust: -5000 });
  near(under.payout, 23500);
  assert.equal(under.capped, 0);
  assert.equal(under.adjustment, "");
  // An adjustment in the partner's favor cannot lift a payout over the cap.
  const lifted = calculate(flat({ cap: 25000 }), 50000, 0, { adjust: 20000 });
  assert.equal(lifted.payout, 25000);
  // A cap never touches a negative payout.
  near(calculate(flat({ cap: 100 }), 0, 0, { adjust: -300 }).payout, -300);
  // The guarantee and the cap can both change one payout. Both are shown.
  const both = calculate(flat({ guarantee: 500, cap: 600 }), 100, 0, { adjust: 400 });
  assert.equal(both.payout, 600);
  near(both.raised, 471.5);
  near(both.capped, -300);
  assert.equal(both.adjustment, "cap");
  const kinds = statement({ result: both, deal: flat({ guarantee: 500, cap: 600 }), fromFile: [], count: 1 }).lines.map((line) => line.kind);
  assert.deepEqual(kinds, ["gross", "deductions", "net", "band", "guarantee", "adjust", "cap", "payout", "balance", "payable", "carry"]);
});

test("a total below zero is never paid and never held, whatever the threshold", () => {
  assert.deepEqual(settle(-200, 50, 0), { total: -200, payable: 0, held: 0, carry: -200 });
  assert.deepEqual(settle(-200, 0, 0), { total: -200, payable: 0, held: 0, carry: -200 });
  assert.deepEqual(settle(-10, 50, 30), { total: 20, payable: 0, held: 0, carry: 20 });
  assert.deepEqual(settle(-40, 50, 30), { total: -10, payable: 0, held: 0, carry: -10 });
});

test("a negative balance comes off the payout before the threshold is checked", () => {
  // 300 earned less 200 brought in is 100, over the threshold, so 100 is paid.
  assert.deepEqual(settle(300, 50, -200), { total: 100, payable: 100, held: 0, carry: 0 });
  // 220 less 200 is 20, under the threshold. Only the 20 is held.
  assert.deepEqual(settle(220, 50, -200), { total: 20, payable: 0, held: 20, carry: 20 });
  // 150 less 200 is still below zero. The smaller negative balance is carried.
  assert.deepEqual(settle(150, 50, -200), { total: -50, payable: 0, held: 0, carry: -50 });
  // A payout that clears the balance exactly leaves nothing either way.
  assert.deepEqual(settle(200, 50, -200), { total: 0, payable: 0, held: 0, carry: 0 });
});

test("the guarantee and the cap never see a negative balance", () => {
  // The guarantee is paid on this period's share. The balance then comes off.
  const guaranteed = calculate(flat({ guarantee: 1000 }), 1000, -200);
  assert.equal(guaranteed.payout, 1000);
  assert.equal(guaranteed.payable, 800);
  assert.equal(guaranteed.carry, 0);
  // The cap does not grow to make room for the balance.
  const capped = calculate(flat({ cap: 25000 }), 100000, -200);
  assert.equal(capped.payout, 25000);
  assert.equal(capped.payable, 24800);
  // A guarantee smaller than the negative balance pays nothing and carries the rest.
  const short = calculate(flat({ guarantee: 100 }), 0, -250);
  assert.equal(short.payout, 100);
  assert.equal(short.payable, 0);
  assert.equal(short.carry, -150);
});

test("a balance that a payout clears to within half a cent is closed, not left open", () => {
  // 0.1 + 0.2 is 0.30000000000000004 in floating point, so it does not
  // quite cancel a balance of -0.3.
  assert.notEqual(0.1 + 0.2 - 0.3, 0);
  assert.deepEqual(settle(0.1 + 0.2, 0, -0.3), { total: 0.1 + 0.2 - 0.3, payable: 0, held: 0, carry: 0 });
  const result = calculate(flat({ threshold: 0 }), 640, -182.4);
  assert.equal(result.payable, 0);
  assert.equal(result.carry, 0);
  assert.deepEqual(settle(0.004, 0, 0), { total: 0.004, payable: 0, held: 0, carry: 0 });
  assert.equal(settle(0.006, 0, 0).payable, 0.006);
  assert.equal(settle(-0.006, 0, 0).carry, -0.006);
});

test("a partner file can bring a negative balance in, written with a minus or in brackets", () => {
  assert.equal(rowDeal(flat(), { balance: "-200" }).balance, -200);
  assert.equal(rowDeal(flat(), { balance: "($217.60)" }).balance, -217.6);
  assert.equal(rowDeal(flat(), { balance: "-$217.60" }).balance, -217.6);
  assert.deepEqual(rowDeal(flat(), { balance: "-9000000000000" }).errors, ["the held balance is too large"]);
  // Every other term still refuses a negative amount.
  assert.deepEqual(rowDeal(flat(), { guarantee: "-5" }).errors, ["the minimum guarantee is negative"]);
  assert.deepEqual(rowDeal(flat(), { threshold: "(5)" }).errors, ["the payout threshold is negative"]);
  assert.equal(parseAmount("$-300"), -300);
  assert.equal(parseAmount("-$1,250.50"), -1250.5);
  assert.equal(parseAmount("($1,250.50)"), -1250.5);
  assert.ok(isNaN(parseAmount("--5")));
  assert.ok(isNaN(parseAmount("5-")));
});

test("batch pays a refund row on its own, and nets it against revenue when rows are added up", () => {
  const rows = [
    { partner: "Alder Row Test", gross: 1000 },
    { partner: "Alder Row Test", gross: -400 },
    { partner: "Birch Lane Test", gross: 500, adjust: -100 },
    { partner: "Cedar Gate Test", gross: 100, adjust: NaN },
    { partner: "Dune Path Test", gross: 100, adjust: 25 },
  ];
  const each = batch(flat(), rows);
  assert.deepEqual(each.rows.map((row) => cents(row.result.payout)), [285, -114, 42.5, 53.5]);
  assert.deepEqual(each.rows.map((row) => cents(row.result.carry)), [0, -114, 42.5, 0]);
  assert.deepEqual(each.problems, [{ index: 3, partner: "Cedar Gate Test", reason: "the adjustment is not a usable amount" }]);
  near(each.totals.clawbacks, -214);
  assert.equal(each.totals.clawbackPartners, 2);
  near(each.totals.owed, -114);
  assert.equal(each.totals.owedPartners, 1);
  near(each.totals.carry, 42.5);
  assert.equal(each.totals.heldPartners, 1);

  const added = batch(flat(), rows, { combine: true });
  const alder = added.rows[0];
  assert.equal(alder.count, 2);
  near(alder.result.gross, 600);
  near(alder.result.refunds, -400);
  near(alder.result.payout, 171);
  near(alder.result.payable, 171);
  assert.equal(added.totals.owedPartners, 0);
  assert.equal(added.problems[0].reason, "the adjustment is not a usable amount");
  assert.equal(added.problems[0].count, 1);
});

test("adding up rows sums adjustments and keeps refunds apart from revenue", () => {
  const groups = groupRows([
    { partner: "Elm Court Test", gross: 300, adjust: -20 },
    { partner: "elm court test ", gross: -50, adjust: -5 },
    { partner: "Elm Court Test", gross: 100 },
    { partner: "Fir Hill Test", gross: 10, adjust: Infinity },
  ]);
  assert.equal(groups[0].gross, 350);
  assert.equal(groups[0].refunds, -50);
  assert.equal(groups[0].adjust, -25);
  assert.deepEqual(groups[0].reasons, []);
  assert.deepEqual(groups[1].reasons, ["the adjustment is not a usable amount"]);
});

test("what came in plus what was earned still equals what is paid plus what is carried", () => {
  const result = batch(flat({ guarantee: 40 }), [
    { partner: "A", gross: 1000, terms: { balance: "-100" } },
    { partner: "B", gross: 100, terms: { balance: "-100" } },
    { partner: "C", gross: -900, terms: { balance: "20" } },
    { partner: "D", gross: 50, adjust: -30, terms: { balance: "12.5" } },
    { partner: "E", gross: 400, adjust: -900 },
  ]);
  const totals = result.totals;
  assert.equal(result.skipped, 0);
  near(totals.balance + totals.owedIn + totals.payout, totals.payable + totals.carry + totals.owed);
  near(totals.balance, 32.5);
  near(totals.owedIn, -200);
  assert.ok(totals.owed < 0);
});

test("the statement shows every step of a clawback, and its lines add up to the payout", () => {
  const deal = flat({ guarantee: 1000, threshold: 50 });
  const [row] = batch(deal, [
    { partner: "Gorse Bank Test", gross: 1000, adjust: -150, terms: { balance: "-80" } },
    { partner: "Gorse Bank Test", gross: -400 },
  ], { combine: true }).rows;
  const parts = statement(row);
  assert.deepEqual(
    parts.lines.map((line) => [line.kind, cents(line.amount)]),
    [
      ["sales", 1000],
      ["refunds", -400],
      ["gross", 600],
      ["deductions", -30],
      ["net", 570],
      ["band", 171],
      ["guarantee", 715],
      ["adjust", -150],
      ["payout", 736],
      ["balance", -80],
      ["payable", 656],
      ["carry", 0],
    ],
  );
  const guarantee = lineOf(parts, "guarantee");
  near(guarantee.before, 285);
  assert.equal(guarantee.after, 1000);
  near(guarantee.clawback, -114);
  // Share, guarantee, adjustment, and cap are the lines that make the payout.
  const sum = parts.lines.filter((line) => ["band", "guarantee", "adjust", "cap"].includes(line.kind)).reduce((total, line) => total + line.amount, 0);
  near(sum, lineOf(parts, "payout").amount);
  assert.equal(lineOf(parts, "payable").isOwed, false);

  const [owing] = batch(flat(), [{ partner: "Heath End Test", gross: -200 }]).rows;
  const owed = statement(owing);
  assert.equal(lineOf(owed, "payable").isOwed, true);
  assert.equal(lineOf(owed, "payable").amount, 0);
  near(lineOf(owed, "carry").amount, -57);
  assert.equal(lineOf(owed, "sales").amount, 0);
});

test("a statement with no refunds, adjustment, or other currency has the lines it always had", () => {
  const [row] = batch(flat({ guarantee: 1000 }), [{ partner: "Ivy Yard Test", gross: 2000 }]).rows;
  assert.deepEqual(
    statement(row).lines.map((line) => line.kind),
    ["gross", "deductions", "net", "band", "guarantee", "payout", "balance", "payable", "carry"],
  );
});

// Money is never rounded between steps. Each step below is checked to the
// cent, and the last check shows why: rounding on the way would drift.
test("rounding: every step of a clawback is exact to the cent, with one rounding at the end", () => {
  const deal = flat({ rate: 33.3, deductions: 2.9, guarantee: 0, threshold: 0 });
  const result = calculate(deal, 1234.56 - 78.9, -10.01, { refunds: -78.9, adjust: -3.33 });
  assert.equal(cents(result.sales), 1234.56);
  assert.equal(cents(result.gross), 1155.66);
  assert.equal(cents(result.deducted), 33.51);
  assert.equal(cents(result.net), 1122.15);
  assert.equal(cents(result.shareBefore), 399.19);
  assert.equal(cents(result.share), 373.67);
  assert.equal(cents(result.clawback), -25.51);
  assert.equal(cents(result.payout), 370.34);
  assert.equal(cents(result.payable), 360.33);
  assert.equal(cents(result.keep), 751.8);
  // Rounding the net to the cent first would move the share by a cent.
  assert.equal(cents((cents(result.net) * 33.3) / 100), 373.68);
  // Many small rows added up are not rounded row by row.
  const rows = [];
  for (let i = 0; i < 1000; i++) rows.push({ partner: "Juniper Way Test", gross: i % 2 ? -0.014 : 0.035 });
  const added = batch(flat({ rate: 50, deductions: 0, threshold: 0 }), rows, { combine: true }).rows[0];
  assert.equal(cents(added.result.gross), 10.5);
  assert.equal(cents(added.result.refunds), -7);
  assert.equal(cents(added.result.payout), 5.25);
});
