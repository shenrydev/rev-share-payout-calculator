const test = require("node:test");
const assert = require("node:assert/strict");
const { validateDeal, settle, calculate, compare, sensitivity, batch, groupRows, statement, rowDeal, parseTiers, formatTiers, parseAmount } = require("../payout.js");
const csv = require("../csv.js");

const flat = (over) => Object.assign({ model: "flat", rate: 30, deductions: 0, guarantee: 0, cap: null, threshold: 0 }, over);
const tiered = (over) =>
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
    over,
  );
const near = (actual, expected) => assert.ok(Math.abs(actual - expected) < 0.01, `${actual} is not close to ${expected}`);

test("a flat deal pays its rate on net revenue", () => {
  const result = calculate(flat({ deductions: 10 }), 20000);
  near(result.deducted, 2000);
  near(result.net, 18000);
  near(result.payout, 5400);
  near(result.keep, 12600);
  near(result.effectiveRate, 27);
});

test("marginal tiers pay each rate only on the revenue inside that tier", () => {
  const result = calculate(tiered(), 60000);
  assert.deepEqual(result.bands.map((band) => band.revenue), [10000, 40000, 10000]);
  near(result.payout, 2000 + 12000 + 4000);
  near(calculate(tiered(), 10000).payout, 2000);
  near(calculate(tiered(), 10001).payout, 2000.3);
});

test("whole tiers pay the reached tier's rate on all revenue", () => {
  const deal = tiered({ tierMode: "whole" });
  near(calculate(deal, 10000).payout, 2000);
  near(calculate(deal, 10001).payout, 3000.3);
  near(calculate(deal, 60000).payout, 24000);
  near(calculate(deal, 0).payout, 0);
});

test("tiers are measured on net revenue, after deductions", () => {
  near(calculate(tiered({ deductions: 50 }), 20000).payout, 2000);
});

test("a minimum guarantee lifts a small payout and can cost more than the revenue", () => {
  const result = calculate(flat({ guarantee: 1000 }), 2000);
  near(result.share, 600);
  near(result.payout, 1000);
  assert.equal(result.adjustment, "guarantee");
  near(calculate(flat({ guarantee: 1000 }), 500).keep, -500);
});

test("a cap limits a large payout", () => {
  const result = calculate(flat({ cap: 5000 }), 100000);
  near(result.payout, 5000);
  assert.equal(result.adjustment, "cap");
  near(result.keep, 95000);
});

test("a payout under the threshold is held, not paid", () => {
  const held = calculate(flat({ threshold: 100 }), 200);
  near(held.payout, 60);
  near(held.payable, 0);
  near(held.held, 60);
  const paid = calculate(flat({ threshold: 100 }), 1000);
  near(paid.payable, 300);
  near(paid.held, 0);
  assert.equal(calculate(flat({ threshold: 100 }), 0).held, 0);
});

test("zero revenue gives zeros, not errors", () => {
  const result = calculate(flat(), 0);
  assert.equal(result.payout, 0);
  assert.equal(result.effectiveRate, 0);
});

test("compare shows the change and what each side needs to break even", () => {
  const result = compare(flat({ rate: 30 }), flat({ rate: 40 }), 10000);
  near(result.payoutChange, 1000);
  near(result.keepChange, -1000);
  // You keep 7000 today. At 60% of revenue that takes 11,666.67.
  near(result.youBreakEven, 7000 / 0.6);
  // The partner earns 3000 today. At 40% that takes 7500.
  near(result.partnerBreakEven, 7500);
});

test("break-even is zero when the new deal is already at least as good", () => {
  const result = compare(flat({ rate: 30 }), flat({ rate: 20 }), 10000);
  near(result.youBreakEven, (7000 / 0.8));
  assert.ok(result.youBreakEven < 10000);
  near(result.partnerBreakEven, 15000);
  assert.equal(compare(flat({ rate: 30 }), flat({ rate: 30, guarantee: 5000 }), 10000).partnerBreakEven, 0);
});

test("break-even is null when no amount of revenue gets there", () => {
  const result = compare(flat({ rate: 30 }), flat({ rate: 100 }), 10000);
  assert.equal(result.youBreakEven, null);
  assert.equal(compare(flat({ rate: 30 }), flat({ rate: 40, cap: 1000 }), 10000).partnerBreakEven, null);
});

test("break-even works across tier boundaries", () => {
  const result = compare(flat({ rate: 25 }), tiered(), 40000);
  // Partner earns 10,000 today. Tiers: 2000 on the first 10k, then 30%.
  near(result.partnerBreakEven, 10000 + 8000 / 0.3);
});

test("batch totals partners and counts held payouts and bad rows", () => {
  const result = batch(flat({ threshold: 100 }), [
    { partner: "A", gross: 1000 },
    { partner: "B", gross: 200 },
    { partner: "C", gross: NaN },
    { partner: "D", gross: 2e12 },
  ]);
  assert.equal(result.rows.length, 2);
  assert.equal(result.skipped, 2);
  near(result.totals.gross, 1200);
  near(result.totals.payout, 360);
  near(result.totals.payable, 300);
  near(result.totals.held, 60);
  assert.equal(result.totals.heldPartners, 1);
});

test("validation accepts good deals and names what is wrong with bad ones", () => {
  assert.equal(validateDeal(flat()).ok, true);
  assert.equal(validateDeal(tiered()).ok, true);
  assert.ok(validateDeal(flat({ rate: 120 })).errors.rate);
  assert.ok(validateDeal(flat({ rate: NaN })).errors.rate);
  assert.ok(validateDeal(flat({ deductions: -1 })).errors.deductions);
  assert.ok(validateDeal(flat({ guarantee: 500, cap: 100 })).errors.cap);
  assert.ok(validateDeal(flat({ guarantee: 1e13 })).errors.guarantee);
  assert.ok(validateDeal(tiered({ tiers: [] })).errors.tiers);
  assert.ok(validateDeal(tiered({ tiers: [{ upTo: 100, rate: 10 }, { upTo: 50, rate: 20 }, { upTo: null, rate: 30 }] })).errors.tiers);
  assert.ok(validateDeal(tiered({ tiers: [{ upTo: 100, rate: 10 }] })).errors.tiers);
  assert.ok(validateDeal(tiered({ tiers: Array(9).fill({ upTo: null, rate: 1 }) })).errors.tiers);
  assert.ok(validateDeal(tiered({ tierMode: "other" })).errors.tierMode);
  assert.ok(validateDeal(flat({ model: "other" })).errors.model);
});

test("amounts are read the way people type them", () => {
  assert.equal(parseAmount("$12,500.50"), 12500.5);
  assert.equal(parseAmount(" 1200 "), 1200);
  assert.equal(parseAmount("(300)"), -300);
  assert.equal(parseAmount("-45.5"), -45.5);
  assert.equal(parseAmount(".5"), 0.5);
  assert.equal(parseAmount("€ 1,000,000"), 1000000);
  for (const bad of ["", "abc", "1e5", "12,5", "1.2.3", "=1+1", null, undefined]) {
    assert.ok(Number.isNaN(parseAmount(bad)), `${bad} should not parse`);
  }
});

test("a row with no terms of its own uses the page deal as it is", () => {
  const page = tiered();
  for (const terms of [undefined, {}, { rate: "", cap: "  ", guarantee: null }]) {
    const own = rowDeal(page, terms);
    assert.equal(own.deal, page);
    assert.deepEqual(own.fromFile, []);
    assert.deepEqual(own.errors, []);
  }
});

test("terms in a row replace the page deal one by one", () => {
  const page = flat({ deductions: 5, threshold: 50 });
  const own = rowDeal(page, { rate: "40%", deductions: "", guarantee: "$1,000", cap: "20000", threshold: "" });
  assert.deepEqual(own.fromFile, ["rate", "guarantee", "cap"]);
  assert.equal(own.deal.rate, 40);
  assert.equal(own.deal.deductions, 5);
  assert.equal(own.deal.guarantee, 1000);
  assert.equal(own.deal.cap, 20000);
  assert.equal(own.deal.threshold, 50);
  assert.equal(page.rate, 30, "the page deal is not changed");
  assert.equal(validateDeal(own.deal).ok, true);
});

test("a row with its own rate is paid that flat rate, not the page's tiers", () => {
  const own = rowDeal(tiered(), { rate: "25" });
  assert.equal(own.deal.model, "flat");
  near(calculate(own.deal, 60000).payout, 15000);
  const kept = rowDeal(tiered(), { cap: "5000" });
  assert.equal(kept.deal.model, "tiered");
  near(calculate(kept.deal, 60000).payout, 5000);
});

test("bad terms in a row are named and no deal is built", () => {
  const reasons = (terms) => rowDeal(flat(), terms).errors;
  assert.deepEqual(reasons({ rate: "abc" }), ["the share rate is not a number"]);
  assert.deepEqual(reasons({ rate: "140%" }), ["the share rate is over 100%"]);
  assert.deepEqual(reasons({ deductions: "-5" }), ["the deductions rate is negative"]);
  assert.deepEqual(reasons({ guarantee: "(100)" }), ["the minimum guarantee is negative"]);
  assert.deepEqual(reasons({ cap: "=1+1" }), ["the cap is not a number"]);
  assert.deepEqual(reasons({ threshold: "1e13" }), ["the payout threshold is not a number"]);
  assert.deepEqual(reasons({ threshold: "99999999999999" }), ["the payout threshold is too large"]);
  assert.deepEqual(reasons({ guarantee: "500", cap: "100" }), ["the cap is lower than the minimum guarantee"]);
  assert.deepEqual(rowDeal(flat({ guarantee: 500 }), { cap: "100" }).errors, ["the cap is lower than the minimum guarantee"]);
  assert.equal(reasons({ rate: "x", cap: "y" }).length, 2);
  assert.equal(rowDeal(flat(), { rate: "x" }).deal, null);
});

test("batch applies each row's own terms and reports the rows it skips", () => {
  const result = batch(flat(), [
    { partner: "A", gross: 1000 },
    { partner: "B", gross: 1000, terms: { rate: "50" } },
    { partner: "C", gross: 1000, terms: { rate: "150" } },
    { partner: "D", gross: NaN, terms: { cap: "-1" } },
    { partner: "E", gross: 1000, terms: { cap: "100" } },
  ]);
  assert.deepEqual(result.rows.map((row) => row.partner), ["A", "B", "E"]);
  assert.deepEqual(result.rows.map((row) => row.result.payout), [300, 500, 100]);
  assert.deepEqual(result.rows.map((row) => row.fromFile), [[], ["rate"], ["cap"]]);
  assert.equal(result.rows[1].deal.rate, 50);
  assert.equal(result.skipped, 2);
  assert.deepEqual(result.problems, [
    { index: 2, partner: "C", reason: "the share rate is over 100%" },
    { index: 3, partner: "D", reason: "the revenue is not a usable amount, the cap is negative" },
  ]);
  near(result.totals.payout, 900);
});

test("a held balance is added to this month's payout and paid once the total reaches the threshold", () => {
  assert.deepEqual(settle(30, 50, 0), { total: 30, payable: 0, held: 30, carry: 30 });
  assert.deepEqual(settle(30, 50, 15), { total: 45, payable: 0, held: 30, carry: 45 });
  assert.deepEqual(settle(30, 50, 20), { total: 50, payable: 50, held: 0, carry: 0 });
  assert.deepEqual(settle(30, 50, 45), { total: 75, payable: 75, held: 0, carry: 0 });
  assert.deepEqual(settle(0, 50, 20), { total: 20, payable: 0, held: 0, carry: 20 });
  assert.deepEqual(settle(0, 50, 0), { total: 0, payable: 0, held: 0, carry: 0 });
  assert.deepEqual(settle(30, 0, 20), { total: 50, payable: 50, held: 0, carry: 0 });
});

test("three months under the threshold build up and then pay out in full", () => {
  const deal = flat({ threshold: 50 });
  const first = calculate(deal, 60);
  near(first.payout, 18);
  near(first.payable, 0);
  near(first.carry, 18);
  const second = calculate(deal, 60, first.carry);
  near(second.payable, 0);
  near(second.carry, 36);
  const third = calculate(deal, 60, second.carry);
  near(third.balance, 36);
  near(third.payout, 18);
  near(third.payable, 54);
  near(third.held, 0);
  near(third.carry, 0);
});

test("the guarantee and the cap apply to this month's payout before the balance is added", () => {
  const capped = calculate(flat({ cap: 100 }), 1000, 40);
  near(capped.payout, 100);
  near(capped.payable, 140);
  const lifted = calculate(flat({ guarantee: 100, threshold: 200 }), 100, 60);
  near(lifted.payout, 100);
  near(lifted.payable, 0);
  near(lifted.carry, 160);
  near(lifted.keep, 0);
});

test("a balance does not change the payout, what you keep, or the effective rate", () => {
  const without = calculate(flat({ threshold: 100 }), 200);
  const withBalance = calculate(flat({ threshold: 100 }), 200, 500);
  assert.equal(withBalance.payout, without.payout);
  assert.equal(withBalance.keep, without.keep);
  assert.equal(withBalance.effectiveRate, without.effectiveRate);
  near(withBalance.payable, 560);
});

test("batch reads a held balance from each row and totals what is carried forward", () => {
  const result = batch(flat({ threshold: 100 }), [
    { partner: "A", gross: 100, terms: { balance: "$50.00" } },
    { partner: "B", gross: 100, terms: { balance: "70" } },
    { partner: "C", gross: 100, terms: { balance: "" } },
    { partner: "D", gross: 0, terms: { balance: "20" } },
    { partner: "E", gross: 100, terms: { balance: "9000000000000" } },
    { partner: "F", gross: 100, terms: { balance: "soon" } },
  ]);
  assert.deepEqual(result.rows.map((row) => row.result.carry), [80, 0, 30, 20]);
  assert.deepEqual(result.rows.map((row) => row.result.payable), [0, 100, 0, 0]);
  assert.deepEqual(result.rows.map((row) => row.fromFile), [[], [], [], []]);
  near(result.totals.balance, 140);
  near(result.totals.payout, 90);
  near(result.totals.payable, 100);
  near(result.totals.held, 60);
  near(result.totals.carry, 130);
  assert.equal(result.totals.heldPartners, 3);
  assert.deepEqual(result.problems.map((problem) => problem.reason), ["the held balance is too large", "the held balance is not a number"]);
  // What came in plus what was earned equals what was paid plus what is carried.
  near(result.totals.balance + result.totals.payout, result.totals.payable + result.totals.carry);
});

const kinds = (series) => series.marks.map((mark) => mark.kind);
const markAt = (series, kind) => series.marks.find((mark) => mark.kind === kind);

test("the sensitivity series runs from zero to twice the entered revenue", () => {
  const series = sensitivity(flat({ deductions: 5 }), 40000);
  assert.equal(series.max, 80000);
  assert.equal(series.points[0].gross, 0);
  assert.equal(series.points[series.points.length - 1].gross, 80000);
  assert.ok(series.points.length >= 101);
  for (let i = 1; i < series.points.length; i++) assert.ok(series.points[i].gross > series.points[i - 1].gross);
  assert.deepEqual(kinds(series), ["entered"]);
  near(series.marks[0].payout, 11400);
  near(series.marks[0].keep, 26600);
  assert.deepEqual(series.samples.map((point) => point.gross), [0, 20000, 40000, 60000, 80000]);
  near(series.samples[4].payout, 22800);
  near(series.samples[4].keep, 53200);
});

test("the series still has a range when the entered revenue is zero", () => {
  const series = sensitivity(flat(), 0);
  assert.equal(series.max, 10000);
  near(series.samples[4].payout, 3000);
  assert.equal(sensitivity(flat(), 400, { max: 2000, steps: 10 }).points.length, 11);
});

test("tier boundaries are marked in gross revenue, inside the range only", () => {
  const series = sensitivity(tiered({ deductions: 5 }), 40000);
  assert.deepEqual(kinds(series), ["tier", "entered", "tier"]);
  near(series.marks[0].gross, 10000 / 0.95);
  near(series.marks[0].payout, 2000);
  near(series.marks[2].gross, 50000 / 0.95);
  near(series.marks[2].payout, 14000);
  assert.deepEqual(kinds(sensitivity(tiered(), 12000)), ["tier", "entered"]);
  assert.ok(series.points.some((point) => Math.abs(point.gross - 10000 / 0.95) < 1e-6));
});

test("whole tiers put a jump in the series right after each boundary", () => {
  const series = sensitivity(tiered({ tierMode: "whole" }), 10000);
  const at = series.points.findIndex((point) => point.gross === 10000);
  near(series.points[at].payout, 2000);
  assert.ok(series.points[at + 1].gross - 10000 < 0.05);
  near(series.points[at + 1].payout, 3000);
});

test("the points where the guarantee stops and the cap starts are marked", () => {
  const series = sensitivity(flat({ guarantee: 1000, cap: 5000 }), 10000);
  assert.deepEqual(kinds(series), ["guarantee-end", "entered", "cap-start"]);
  near(markAt(series, "guarantee-end").gross, 1000 / 0.3);
  near(markAt(series, "guarantee-end").payout, 1000);
  near(markAt(series, "cap-start").gross, 5000 / 0.3);
  near(markAt(series, "cap-start").payout, 5000);
  near(markAt(series, "cap-start").keep, 5000 / 0.3 - 5000);
  // The bend is in the line too, so the chart turns at the right place.
  assert.ok(series.points.some((point) => Math.abs(point.gross - 1000 / 0.3) < 0.01));
  assert.equal(series.points[0].payout, 1000);
  assert.equal(series.points[0].keep, -1000);
});

test("a guarantee or cap that never changes inside the range gets no mark", () => {
  assert.deepEqual(kinds(sensitivity(flat({ guarantee: 50000 }), 10000)), ["entered"]);
  assert.deepEqual(kinds(sensitivity(flat({ cap: 50000 }), 10000)), ["entered"]);
});

test("a rate written as a fraction is skipped with a reason, not paid as under 1%", () => {
  const page = { model: "flat", rate: 30, deductions: 0, guarantee: 0, cap: null, threshold: 0 };
  const out = batch(page, [
    { partner: "A", gross: 1000, terms: { rate: "0.35" } },
    { partner: "B", gross: 1000, terms: { rate: "0.35%" } },
    { partner: "C", gross: 1000, terms: { rate: "35" } },
  ]);
  assert.equal(out.skipped, 1);
  assert.match(out.problems[0].reason, /could be a fraction/);
  assert.equal(out.rows[0].result.payout, 3.5);
  assert.equal(out.rows[1].result.payout, 350);
});

test("tiers written as text in a cell are read, marginal unless the cell says whole", () => {
  const three = [
    { upTo: 10000, rate: 20 },
    { upTo: 50000, rate: 30 },
    { upTo: null, rate: 40 },
  ];
  assert.deepEqual(parseTiers("20% to 10000; 30% to 50000; 40% above"), { tiers: three, tierMode: "marginal" });
  assert.deepEqual(parseTiers(' 20 to $10,000 ;30% TO 50000;40% Above  (Whole) '), { tiers: three, tierMode: "whole" });
  assert.deepEqual(parseTiers("20% to 10000; 30% to 50000; 40% above (marginal)"), { tiers: three, tierMode: "marginal" });
  assert.deepEqual(parseTiers("30% above"), { tiers: [{ upTo: null, rate: 30 }], tierMode: "marginal" });
  assert.deepEqual(parseTiers("0.5% to 100; 0% above"), { tiers: [{ upTo: 100, rate: 0.5 }, { upTo: null, rate: 0 }], tierMode: "marginal" });
  assert.deepEqual(parseTiers(""), { blank: true });
  assert.deepEqual(parseTiers("   "), { blank: true });
  assert.deepEqual(parseTiers(undefined), { blank: true });
});

test("a bad tiers cell is refused and the reason names the part that is wrong", () => {
  const reason = (text) => parseTiers(text).error;
  assert.equal(reason("20% to 10000; 30% to 5000; 40% above"), "the amount in tier 2 of the tiers is not higher than the tier before it");
  assert.equal(reason("20% to 0; 40% above"), "the amount in tier 1 of the tiers is not higher than zero");
  assert.equal(reason("20% to 10000; 130% above"), "the rate in tier 2 of the tiers is over 100%");
  assert.equal(reason("-5% to 10000; 30% above"), "the rate in tier 1 of the tiers is negative");
  assert.equal(reason("twenty to 10000; 30% above"), "the rate in tier 1 of the tiers is not a number");
  assert.equal(reason("20% to lots; 30% above"), "the amount in tier 1 of the tiers is not a number");
  assert.equal(reason("20% to 99999999999999; 30% above"), "the amount in tier 1 of the tiers is too large");
  assert.equal(reason("20% to 10000;; 30% above"), "tier 2 of the tiers is blank");
  assert.equal(reason("20% to 10000; 30% above;"), "tier 3 of the tiers is blank");
  assert.match(reason("20% to 10000; 30% to 50000"), /^tier 2 of the tiers, the last one, is not written as a rate and the word above/);
  assert.match(reason("20% to 10000; 30% above 10000"), /^tier 2 of the tiers, the last one, is not written as a rate and the word above/);
  assert.match(reason("20% 10000; 30% above"), /^tier 1 of the tiers is not written as a rate, the word to, and an amount/);
  assert.match(reason("20% above; 30% above"), /^tier 1 of the tiers is not written as a rate, the word to, and an amount/);
  assert.match(reason("gold"), /^tier 1 of the tiers, the last one/);
  assert.match(reason("20% to 10000; 30% above (sliding)"), /^tier 2 of the tiers, the last one/);
  // 0.2 could mean 20% or 0.2%, the same rule as a flat rate.
  assert.match(reason("0.2 to 10000; 0.3 above"), /^the rate in tier 1 of the tiers is 0\.2, which could be a fraction/);
  assert.match(reason("20% to 10000; 0.3 above"), /^the rate in tier 2 of the tiers is 0\.3, which could be a fraction/);
  const nine = "1% to 1; 2% to 2; 3% to 3; 4% to 4; 5% to 5; 6% to 6; 7% to 7; 8% to 8; 9% above";
  assert.equal(reason(nine), "the tiers list more than 8 tiers");
  assert.equal(parseTiers(nine.replace("8% to 8; 9%", "8%")).tiers.length, 8);
  assert.equal(reason("1% to 1; ".repeat(100) + "2% above"), "the tiers text is too long");
});

test("every tiers cell that is read makes a deal the page would accept", () => {
  for (const text of ["30% above", "20% to 10000; 30% to 50000; 40% above (whole)", "0% to 0.01; 100% above", "1% to 1; 2% to 2; 3% to 3; 4% to 4; 5% to 5; 6% to 6; 7% to 7; 8% above"]) {
    const read = parseTiers(text);
    assert.equal(validateDeal(tiered({ tiers: read.tiers, tierMode: read.tierMode })).ok, true, text);
  }
});

test("a row with its own tiers is paid those tiers, not the page's rate or tiers", () => {
  const own = rowDeal(flat({ deductions: 5, threshold: 50 }), { tiers: "20% to 10000; 30% to 50000; 40% above" });
  assert.deepEqual(own.errors, []);
  assert.deepEqual(own.fromFile, ["tiers"]);
  assert.equal(own.deal.model, "tiered");
  assert.equal(own.deal.tierMode, "marginal");
  // The terms the row left blank still come from the page.
  assert.equal(own.deal.deductions, 5);
  assert.equal(own.deal.threshold, 50);
  near(calculate(own.deal, 40000).payout, 10400);

  const whole = rowDeal(tiered({ tiers: [{ upTo: null, rate: 10 }] }), { tiers: "20% to 10000; 30% to 50000; 40% above (whole)", cap: "20000" });
  assert.deepEqual(whole.fromFile, ["cap", "tiers"]);
  assert.equal(whole.deal.tierMode, "whole");
  near(calculate(whole.deal, 38000).payout, 11400);
  near(calculate(whole.deal, 80000).payout, 20000);
});

test("a row with both a rate and tiers is skipped, and so is a row with bad tiers", () => {
  const both = rowDeal(flat(), { rate: "35%", tiers: "20% to 10000; 40% above" });
  assert.equal(both.deal, null);
  assert.deepEqual(both.errors, ["there is both a share rate and tiers. Use one or the other"]);
  // A rate that cannot be read still counts as a rate that was given.
  assert.deepEqual(rowDeal(flat(), { rate: "abc", tiers: "20% to 10000; 40% above" }).errors, [
    "the share rate is not a number",
    "there is both a share rate and tiers. Use one or the other",
  ]);
  const out = batch(flat(), [
    { partner: "A", gross: 20000, terms: { tiers: "20% to 10000; 40% above" } },
    { partner: "B", gross: 20000, terms: { tiers: "20% to 10000; 40%" } },
    { partner: "C", gross: 20000, terms: { rate: "25", tiers: "20% to 10000; 40% above" } },
    { partner: "D", gross: 20000, terms: { rate: "25", tiers: "" } },
  ]);
  assert.deepEqual(out.rows.map((row) => row.partner), ["A", "D"]);
  assert.deepEqual(out.rows.map((row) => row.result.payout), [6000, 5000]);
  assert.deepEqual(out.rows.map((row) => row.fromFile), [["tiers"], ["rate"]]);
  assert.deepEqual(out.problems.map((problem) => problem.index), [1, 2]);
  assert.match(out.problems[0].reason, /^tier 2 of the tiers, the last one/);
  assert.equal(out.problems[1].reason, "there is both a share rate and tiers. Use one or the other");
});

test("tiers written to the download read back as the same tiers and the same payout", () => {
  const deals = [
    tiered(),
    tiered({ tierMode: "whole" }),
    tiered({ tiers: [{ upTo: null, rate: 12.5 }] }),
    tiered({ tiers: [{ upTo: 2500.75, rate: 0.5 }, { upTo: 1e12, rate: 33.333 }, { upTo: null, rate: 100 }] }),
    tiered({ tiers: [{ upTo: 0.0000001, rate: 0.0000001 }, { upTo: null, rate: 0 }] }),
  ];
  for (const deal of deals) {
    const text = formatTiers(deal.tiers, deal.tierMode);
    assert.doesNotMatch(text, /e[+-]?\d/i);
    // Through the CSV writer and reader, as a real download and upload would go.
    const file = csv.parse(csv.serialize([["Partner", "Tiers"], ["A", text]]));
    assert.equal(file.rows[0][1], text);
    const back = rowDeal(flat(), { tiers: file.rows[0][1] });
    assert.deepEqual(back.errors, []);
    assert.deepEqual(back.deal.tiers, deal.tiers);
    assert.equal(back.deal.tierMode, deal.tierMode);
    for (const gross of [0, 9999, 10000, 10001, 60000]) assert.equal(calculate(back.deal, gross).payout, calculate(deal, gross).payout);
    // Writing it again gives the same text.
    assert.equal(formatTiers(back.deal.tiers, back.deal.tierMode), text);
  }
  assert.equal(formatTiers(tiered().tiers, "marginal"), "20% to 10000; 30% to 50000; 40% above (marginal)");
});

test("rows for the same partner are added up, ignoring letter case and outer spaces", () => {
  const groups = groupRows([
    { partner: "Acme Row", gross: 100 },
    { partner: "Other", gross: 5 },
    { partner: "  acme row ", gross: 250.5 },
    { partner: "ACME ROW", gross: 0 },
    { partner: "Acme  Row", gross: 7 },
  ]);
  assert.deepEqual(groups.map((group) => [group.partner, group.gross, group.index, group.count]), [
    ["Acme Row", 350.5, 0, 3],
    ["Other", 5, 1, 1],
    // Spaces inside a name are part of the name.
    ["Acme  Row", 7, 4, 1],
  ]);
  for (const group of groups) assert.deepEqual(group.reasons, []);
});

test("rows with no partner name are never joined together", () => {
  const out = batch(flat(), [{ partner: "", gross: 100 }, { partner: "  ", gross: 200 }, { partner: undefined, gross: 300 }], { combine: true });
  assert.deepEqual(out.rows.map((row) => row.result.gross), [100, 200, 300]);
  assert.deepEqual(out.combined, { rows: 3, partners: 3 });
  assert.equal(out.repeated, 0);
});

test("when rows are added up the guarantee, cap, threshold, and balance apply once per partner", () => {
  const rows = [
    { partner: "A", gross: 1000, terms: { guarantee: "500", balance: "20" } },
    { partner: "a", gross: 1000, terms: { guarantee: "$500.00", balance: "20" } },
    { partner: "B", gross: 100, terms: { threshold: "50" } },
    { partner: "B", gross: 100, terms: {} },
    { partner: "C", gross: 40000, terms: { cap: "10000" } },
    { partner: "C", gross: 40000 },
  ];
  const each = batch(flat(), rows);
  // On their own, each row of A gets the guarantee and the balance, each row
  // of B is held, and only the first row of C is capped.
  assert.deepEqual(each.rows.map((row) => row.result.payable), [520, 520, 0, 30, 10000, 12000]);
  assert.equal(each.combined, null);
  assert.equal(each.repeated, 3);

  const added = batch(flat(), rows, { combine: true });
  assert.deepEqual(added.rows.map((row) => row.partner), ["A", "B", "C"]);
  assert.deepEqual(added.rows.map((row) => row.result.gross), [2000, 200, 80000]);
  assert.deepEqual(added.rows.map((row) => row.result.payout), [600, 60, 10000]);
  assert.deepEqual(added.rows.map((row) => row.result.balance), [20, 0, 0]);
  assert.deepEqual(added.rows.map((row) => row.result.payable), [620, 60, 10000]);
  assert.deepEqual(added.rows.map((row) => row.count), [2, 2, 2]);
  assert.deepEqual(added.rows.map((row) => row.index), [0, 2, 4]);
  assert.deepEqual(added.rows.map((row) => row.fromFile), [["guarantee"], ["threshold"], ["cap"]]);
  assert.deepEqual(added.combined, { rows: 6, partners: 3 });
  assert.equal(added.repeated, 3);
  assert.equal(added.totals.partners, 3);
  assert.equal(added.totals.gross, each.totals.gross);
});

test("a partner whose rows carry different terms is skipped with the reason, never resolved", () => {
  const out = batch(
    flat(),
    [
      { partner: "A", gross: 100, terms: { rate: "35%" } },
      { partner: "A", gross: 100, terms: { rate: "40%" } },
      { partner: "B", gross: 100, terms: { rate: "35%", cap: "1,000" } },
      { partner: "B", gross: 100, terms: { rate: "35", cap: "$1000.00" } },
      { partner: "B", gross: 100, terms: { rate: "", cap: "" } },
      { partner: "C", gross: 100, terms: { tiers: "20% to 100; 40% above", balance: "5", guarantee: "1" } },
      { partner: "C", gross: 100, terms: { tiers: "20% to 100; 40% above (whole)", balance: "6", guarantee: "1" } },
      { partner: "D", gross: 100, terms: { tiers: "20 to $100; 40 above" } },
      { partner: "D", gross: 100, terms: { tiers: "20% to 100;40% above (marginal)" } },
      { partner: "E", gross: 100, terms: { rate: "35" } },
      { partner: "E", gross: 100, terms: { tiers: "20% to 100; 40% above" } },
      { partner: "F", gross: 100, terms: { deductions: "5", threshold: "10" } },
      { partner: "F", gross: 100, terms: { deductions: "6", threshold: "20" } },
    ],
    { combine: true },
  );
  assert.deepEqual(out.rows.map((row) => row.partner), ["B", "D"]);
  near(out.rows[0].result.payout, 105);
  assert.deepEqual(out.rows[0].fromFile, ["rate", "cap"]);
  near(out.rows[1].result.payout, 60);
  assert.deepEqual(out.problems, [
    { index: 0, partner: "A", reason: "its rows have different share rates", count: 2 },
    { index: 5, partner: "C", reason: "its rows have different tiers, its rows have different held balances", count: 2 },
    { index: 9, partner: "E", reason: "there is both a share rate and tiers. Use one or the other", count: 2 },
    { index: 11, partner: "F", reason: "its rows have different deductions rates, its rows have different payout thresholds", count: 2 },
  ]);
  assert.equal(out.skipped, 4);
  assert.equal(out.skippedRows, 8);
  assert.deepEqual(out.combined, { rows: 13, partners: 6 });
});

test("a partner with a row that cannot be read is skipped whole when rows are added up", () => {
  const out = batch(
    flat(),
    [
      { partner: "A", gross: 100 },
      { partner: "A", gross: NaN },
      { partner: "A", gross: Infinity },
      { partner: "B", gross: NaN },
      { partner: "C", gross: 100, terms: { rate: "abc" } },
      { partner: "C", gross: 100, terms: { rate: "abc" } },
      { partner: "C", gross: 100, terms: { rate: "0.4", tiers: "20% to 100" } },
      { partner: "D", gross: 6e11 },
      { partner: "D", gross: 6e11 },
      { partner: "E", gross: 100, terms: { guarantee: "500" } },
      { partner: "E", gross: 100, terms: { cap: "100" } },
      { partner: "G", gross: 10 },
    ],
    { combine: true },
  );
  assert.deepEqual(out.rows.map((row) => row.partner), ["G"]);
  assert.deepEqual(out.problems.map((problem) => [problem.index, problem.partner, problem.count]), [
    [0, "A", 3],
    [3, "B", 1],
    [4, "C", 3],
    [7, "D", 2],
    [9, "E", 2],
  ]);
  const reasons = out.problems.map((problem) => problem.reason);
  assert.equal(reasons[0], "the revenue is not a usable amount in 2 of its 3 rows");
  assert.equal(reasons[1], "the revenue is not a usable amount");
  // The same reason on two rows is listed once.
  assert.match(reasons[2], /^the share rate is not a number, the share rate is 0\.4, which could be a fraction\. .*, tier 1 of the tiers, the last one/);
  assert.equal(reasons[3], "the revenue added up is too large");
  assert.equal(reasons[4], "the cap is lower than the minimum guarantee");
  assert.equal(out.skippedRows, 11);
});

test("without adding up, every row is still its own payout and repeated names are counted", () => {
  const rows = [
    { partner: "A", gross: 100 },
    { partner: " a", gross: 200 },
    { partner: "B", gross: 300 },
    { partner: "", gross: 1 },
    { partner: "", gross: 2 },
  ];
  const out = batch(flat(), rows);
  assert.deepEqual(out.rows.map((row) => row.result.payout), [30, 60, 90, 0.3, 0.6]);
  assert.deepEqual(out.rows.map((row) => row.count), [1, 1, 1, 1, 1]);
  assert.deepEqual(out.rows.map((row) => row.index), [0, 1, 2, 3, 4]);
  assert.equal(out.repeated, 1);
  assert.equal(out.combined, null);
  assert.deepEqual(batch(flat(), rows, { combine: false }).rows, out.rows);
  // A file with one row per partner gives the same payouts either way.
  const single = [{ partner: "A", gross: 100, terms: { rate: "40", balance: "3" } }, { partner: "B", gross: 300 }, { partner: "C", gross: NaN }];
  const one = batch(flat({ threshold: 50 }), single);
  const two = batch(flat({ threshold: 50 }), single, { combine: true });
  assert.deepEqual(two.rows, one.rows);
  assert.deepEqual(two.totals, one.totals);
  assert.deepEqual(two.problems.map((problem) => problem.reason), one.problems.map((problem) => problem.reason));
});

test("50,000 rows are added up quickly, whether they are many partners or one", () => {
  const many = [];
  for (let i = 0; i < 50000; i++) many.push({ partner: "Partner " + (i % 20000), gross: 10, terms: { rate: "30", tiers: "", cap: "500", balance: "" } });
  const one = many.map((row) => ({ partner: "Only One", gross: row.gross, terms: { tiers: "20% to 10000; 30% to 50000; 40% above" } }));
  const started = Date.now();
  const first = batch(flat(), many, { combine: true });
  const second = batch(flat(), one, { combine: true });
  assert.ok(Date.now() - started < 2000);
  assert.deepEqual(first.combined, { rows: 50000, partners: 20000 });
  assert.equal(first.totals.gross, 500000);
  assert.deepEqual(second.combined, { rows: 50000, partners: 1 });
  assert.equal(second.rows[0].count, 50000);
});

test("a statement lists the steps from gross revenue to what is paid, and they add up", () => {
  const out = batch(
    flat({ deductions: 5, threshold: 50 }),
    [
      { partner: "Tiers", gross: 58600, terms: { tiers: "20% to 10000; 30% to 50000; 40% above" } },
      { partner: "Capped", gross: 84200, terms: { rate: "35%", cap: "25000" } },
      { partner: "Lifted", gross: 22480, terms: { rate: "40", guarantee: "10000" } },
      { partner: "Held", gross: 60, terms: { balance: "12" } },
      { partner: "Held", gross: 60, terms: {} },
      { partner: "Paid", gross: 215, terms: { balance: "18.50" } },
      { partner: "Zero", gross: 0, terms: { deductions: "0", balance: "0" } },
    ],
    { combine: true },
  );
  const by = (name) => statement(out.rows.find((row) => row.partner === name));
  const kinds = (parts) => parts.lines.map((line) => line.kind);
  const amount = (parts, kind) => parts.lines.find((line) => line.kind === kind).amount;

  const tiers = by("Tiers");
  assert.deepEqual(kinds(tiers), ["gross", "deductions", "net", "band", "band", "band", "share", "payout", "balance", "payable", "carry"]);
  assert.deepEqual(tiers.lines.map((line) => Math.round(line.amount * 100) / 100), [58600, -2930, 55670, 2000, 12000, 2268, 16268, 16268, 0, 16268, 0]);
  assert.deepEqual(tiers.lines[4], { kind: "band", amount: 12000, from: 10000, upTo: 50000, rate: 30, revenue: 40000, flat: false });
  assert.equal(tiers.lines[6].tierMode, "marginal");
  assert.deepEqual(tiers.terms[0], { name: "tiers", tiers: out.rows[0].deal.tiers, tierMode: "marginal", fromFile: true });
  assert.deepEqual(tiers.terms.map((term) => term.name), ["tiers", "deductions", "guarantee", "cap", "threshold", "balance"]);
  assert.deepEqual(tiers.terms.map((term) => term.fromFile), [true, false, false, false, false, false]);

  const capped = by("Capped");
  assert.deepEqual(kinds(capped), ["gross", "deductions", "net", "band", "cap", "payout", "balance", "payable", "carry"]);
  near(amount(capped, "band") + amount(capped, "cap"), 25000);
  near(amount(capped, "cap"), -2996.5);
  assert.equal(capped.lines[3].flat, true);
  assert.deepEqual(capped.terms.map((term) => [term.name, term.value, term.fromFile]), [
    ["rate", 35, true],
    ["deductions", 5, false],
    ["guarantee", 0, false],
    ["cap", 25000, true],
    ["threshold", 50, false],
    ["balance", 0, false],
  ]);

  const lifted = by("Lifted");
  assert.deepEqual(kinds(lifted), ["gross", "deductions", "net", "band", "guarantee", "payout", "balance", "payable", "carry"]);
  near(amount(lifted, "guarantee"), 10000 - 8542.4);
  near(lifted.lines[4].before, 8542.4);
  assert.equal(lifted.lines[4].after, 10000);

  // 34.20 this period and 12 held is 46.20, under the threshold of 50.
  const held = by("Held");
  assert.equal(held.lines[0].count, 2);
  near(amount(held, "payout"), 34.2);
  assert.equal(amount(held, "balance"), 12);
  assert.equal(amount(held, "payable"), 0);
  near(amount(held, "carry"), 46.2);
  const payable = held.lines.find((line) => line.kind === "payable");
  assert.equal(payable.isHeld, true);
  near(payable.total, 46.2);
  assert.equal(payable.threshold, 50);
  assert.equal(held.terms[5].fromFile, true);

  const paid = by("Paid");
  near(amount(paid, "payable"), 61.2825 + 18.5);
  assert.equal(amount(paid, "carry"), 0);
  assert.equal(paid.lines.find((line) => line.kind === "payable").isHeld, false);

  // No deductions is a plain zero, and a balance of zero in the file still came from the file.
  const zero = by("Zero");
  assert.ok(Object.is(amount(zero, "deductions"), 0));
  assert.deepEqual(zero.terms[5], { name: "balance", value: 0, fromFile: true });
  assert.equal(zero.terms[1].fromFile, true);

  // In every statement the steps add up.
  for (const row of out.rows) {
    const parts = statement(row);
    near(amount(parts, "gross") + amount(parts, "deductions"), amount(parts, "net"));
    const bands = parts.lines.filter((line) => line.kind === "band").reduce((sum, line) => sum + line.amount, 0);
    const change = parts.lines.filter((line) => line.kind === "guarantee" || line.kind === "cap").reduce((sum, line) => sum + line.amount, 0);
    near(bands + change, amount(parts, "payout"));
    near(amount(parts, "payout") + amount(parts, "balance"), amount(parts, "payable") + amount(parts, "carry"));
  }
});

test("a statement for whole tiers puts all the revenue in the reached tier", () => {
  const out = batch(flat(), [{ partner: "W", gross: 38000, terms: { tiers: "20% to 10000; 30% to 50000; 40% above (whole)" } }]);
  const parts = statement(out.rows[0]);
  assert.deepEqual(parts.lines.filter((line) => line.kind === "band").map((line) => [line.revenue, line.amount]), [[0, 0], [38000, 11400], [0, 0]]);
  assert.equal(parts.lines.find((line) => line.kind === "share").tierMode, "whole");
  assert.equal(out.rows[0].count, 1);
  assert.equal(parts.lines[0].count, 1);
});
