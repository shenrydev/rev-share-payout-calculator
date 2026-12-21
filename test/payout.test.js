const test = require("node:test");
const assert = require("node:assert/strict");
const { validateDeal, calculate, compare, batch, rowDeal, parseAmount } = require("../payout.js");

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
    { partner: "D", gross: -5 },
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
