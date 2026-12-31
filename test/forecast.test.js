// The next period estimate: this period's math run once more on revenue
// changed by what the user expects. These tests pin the rules it follows,
// that a cell it cannot use never becomes a number, and that a file or a
// summary made before the estimate existed reads the same as it did.
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { parse, serialize } = require("../csv.js");
const { batch, forecast, readGrowth, calculate, parseAmount, tidyZero, MAX_GROWTH } = require("../payout.js");
const { batchMarkdown, ESTIMATE_NOTE } = require("../summary.js");
require("../sample.js");
const sample = globalThis.RevShareSample;

const root = path.join(__dirname, "..");
const read = (name) => fs.readFileSync(path.join(root, name), "utf8");
const cents = (value) => Math.round(value * 100) / 100;
const rounded = (totals) => Object.fromEntries(Object.entries(totals).map(([name, value]) => [name, cents(value)]));

const flat = { model: "flat", rate: 30, deductions: 5, guarantee: 0, cap: null, threshold: 50 };
const tiered = {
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
};

// Runs this period and the estimate the way the page does.
function estimate(deal, rows, plan, options) {
  const current = batch(deal, rows, options);
  return { current, next: forecast(deal, rows, options, current, plan) };
}

test("an expected change is read as a percent, and blank means none was given", () => {
  assert.deepEqual(readGrowth(""), { blank: true });
  assert.deepEqual(readGrowth("   "), { blank: true });
  assert.deepEqual(readGrowth(undefined), { blank: true });
  assert.deepEqual(readGrowth(null), { blank: true });
  assert.deepEqual(readGrowth("10"), { value: 10 });
  assert.deepEqual(readGrowth(" 10% "), { value: 10 });
  assert.deepEqual(readGrowth("12.5 %"), { value: 12.5 });
  assert.deepEqual(readGrowth("-5%"), { value: -5 });
  assert.deepEqual(readGrowth("(5)"), { value: -5 });
  assert.deepEqual(readGrowth("0"), { value: 0 });
  assert.deepEqual(readGrowth("0.5%"), { value: 0.5 });
  assert.deepEqual(readGrowth("-100"), { value: -100 });
  assert.deepEqual(readGrowth(String(MAX_GROWTH)), { value: MAX_GROWTH });
  assert.equal(MAX_GROWTH, 1000);
});

test("an expected change that could be a fraction, or is out of range, is refused in fixed words", () => {
  const fixed = [
    "the expected change is not a number",
    "the expected change could be a fraction. Write 5 for 5%, or add a percent sign if you mean under 1%",
    "the expected change is below minus 100%",
    "the expected change is over 1000%",
  ];
  assert.equal(readGrowth("0.1").error, fixed[1]);
  assert.equal(readGrowth("-0.5").error, fixed[1]);
  assert.equal(readGrowth("-101").error, fixed[2]);
  assert.equal(readGrowth("-100.01%").error, fixed[2]);
  assert.equal(readGrowth("1000.5").error, fixed[3]);
  assert.equal(readGrowth("1e3").error, fixed[0]);
  const hostile = ['=HYPERLINK("x")', "+1+1", "+=10", "++10", "@SUM(A1)", "<script>alert(1)</script>", "10%; =1+1", "10\n=1+1", "__proto__", "constructor", "ten", "10%%", "Infinity", "NaN", "0x10", "--5"];
  for (const cell of hostile) {
    const out = readGrowth(cell);
    assert.ok(fixed.includes(out.error), cell);
    assert.equal(out.value, undefined);
  }
});

test("a flat share grows with revenue, and no change gives the same payout", () => {
  const rows = [{ partner: "Alder Row", gross: 10000 }];
  const up = estimate(flat, rows, { growth: 10 }).next;
  assert.equal(up.rows.length, 1);
  assert.equal(cents(up.rows[0].current.payout), 2850);
  assert.equal(cents(up.rows[0].next.gross), 11000);
  assert.equal(cents(up.rows[0].next.payout), 3135);
  assert.deepEqual(up.rows[0].basis, { kind: "page", percent: 10 });
  const same = estimate(flat, rows, { growth: 0 }).next;
  assert.equal(same.rows[0].next.payout, same.rows[0].current.payout);
  // Leaving the plan out is the same as no change.
  assert.equal(estimate(flat, rows).next.rows[0].next.payout, 2850);
  const down = estimate(flat, rows, { growth: -100 }).next;
  assert.equal(down.rows[0].next.gross, 0);
  assert.equal(down.rows[0].next.payout, 0);
});

test("growth that crosses a tier line is paid at the tiers, in both kinds of tier", () => {
  // 9,000 at 20% is 1,800. Twenty percent more is 10,800: 2,000 plus 30% of 800.
  const marginal = estimate(tiered, [{ partner: "Birch Lane", gross: 9000 }], { growth: 20 }).next.rows[0];
  assert.equal(cents(marginal.current.payout), 1800);
  assert.equal(cents(marginal.next.payout), 2240);
  const whole = estimate(Object.assign({}, tiered, { tierMode: "whole" }), [{ partner: "Birch Lane", gross: 9000 }], { growth: 20 }).next.rows[0];
  assert.equal(cents(whole.next.payout), 3240);
  // A partner's own tiers in the file are used for the estimate too.
  const own = estimate(flat, [{ partner: "Cedar Mews", gross: 1000, terms: { tiers: "10% to 950; 50% above" } }], { growth: 100 }).next.rows[0];
  assert.equal(cents(own.current.payout), 95);
  assert.equal(cents(own.next.payout), 95 + 475);
});

test("the guarantee and the cap hold the estimate as they hold this period", () => {
  const deal = Object.assign({}, flat, { guarantee: 1000, cap: 5000 });
  const out = estimate(
    deal,
    [
      { partner: "Low", gross: 1000 },
      { partner: "High", gross: 20000 },
      { partner: "Own cap", gross: 20000, terms: { cap: "6000", guarantee: "" } },
    ],
    { growth: 50 },
  ).next;
  assert.deepEqual(out.rows.map((row) => cents(row.next.payout)), [1000, 5000, 6000]);
  assert.deepEqual(out.rows.map((row) => row.next.adjustment), ["guarantee", "cap", "cap"]);
});

test("a balance held this period comes in next period and is paid once the total clears the threshold", () => {
  const out = estimate(flat, [{ partner: "Dune Court", gross: 100 }], { growth: 10 }).next.rows[0];
  // 28.50 is under the 50 threshold and is held. Next period 31.35 joins it.
  assert.equal(cents(out.current.carry), 28.5);
  assert.equal(cents(out.next.balance), 28.5);
  assert.equal(cents(out.next.payout), 31.35);
  assert.equal(cents(out.next.payable), 59.85);
  assert.equal(out.next.carry, 0);
  // Still under the threshold: carried again, as it would be.
  const small = estimate(flat, [{ partner: "Dune Court", gross: 50 }], { growth: 0 }).next.rows[0];
  assert.equal(small.next.payable, 0);
  assert.equal(cents(small.next.carry), 28.5);
});

test("a balance in the file is not counted twice: the estimate brings in what this period carried", () => {
  const paid = estimate(flat, [{ partner: "Elm Yard", gross: 1000, terms: { balance: "40" } }], { growth: 0 }).next.rows[0];
  // This period pays 285 plus the 40. Nothing is carried, so nothing comes in.
  assert.equal(cents(paid.current.payable), 325);
  assert.equal(paid.next.balance, 0);
  assert.equal(cents(paid.next.payable), 285);
  const held = estimate(flat, [{ partner: "Elm Yard", gross: 10, terms: { balance: "20" } }], { growth: 0 }).next.rows[0];
  assert.equal(cents(held.current.carry), 22.85);
  assert.equal(cents(held.next.balance), 22.85);
});

test("a clawback is not repeated, and the negative balance it left comes off the estimate", () => {
  const out = estimate(flat, [{ partner: "Fir Row", gross: 1000, adjust: -500 }], { growth: 10 }).next.rows[0];
  assert.equal(cents(out.current.payout), -215);
  assert.equal(cents(out.current.carry), -215);
  assert.equal(out.next.adjust, 0);
  assert.equal(cents(out.next.payout), 313.5);
  assert.equal(cents(out.next.balance), -215);
  assert.equal(cents(out.next.payable), 98.5);
  // A bonus this period is not expected again either.
  const bonus = estimate(flat, [{ partner: "Fir Row", gross: 1000, adjust: 200 }], { growth: 0 }).next.rows[0];
  assert.equal(cents(bonus.current.payout), 485);
  assert.equal(cents(bonus.next.payout), 285);
});

test("refunds are part of revenue and change with it", () => {
  const rows = [
    { partner: "Gorse Lane", gross: 1000 },
    { partner: "Gorse Lane", gross: -400 },
  ];
  const out = estimate(flat, rows, { growth: 50 }, { combine: true }).next.rows[0];
  assert.equal(cents(out.current.gross), 600);
  assert.equal(cents(out.next.gross), 900);
  assert.equal(cents(out.next.refunds), -600);
  assert.equal(cents(out.next.payout), 256.5);
});

test("a hold is for one period, so the estimate pays what the hold carried", () => {
  const out = estimate(flat, [{ partner: "Hazel Quay", gross: 1000, terms: { hold: "yes" } }], { growth: 0 }).next.rows[0];
  assert.equal(out.current.onHold, true);
  assert.equal(out.current.payable, 0);
  assert.equal(cents(out.current.carry), 285);
  assert.equal(out.next.onHold, false);
  assert.equal(cents(out.next.payable), 570);
});

test("withholding applies to the estimate at the same rate, from the page or from the file", () => {
  const deal = Object.assign({}, flat, { withholding: 10 });
  const out = estimate(
    deal,
    [
      { partner: "Page rate", gross: 1000 },
      { partner: "File rate", gross: 1000, terms: { withholding: "25%" } },
    ],
    { growth: 100 },
  ).next;
  assert.deepEqual(out.rows.map((row) => cents(row.next.withheld)), [57, 142.5]);
  assert.deepEqual(out.rows.map((row) => cents(row.next.paid)), [513, 427.5]);
  assert.equal(cents(out.totals.next.withheld), 199.5);
});

test("revenue in another currency is changed in that currency and converted at the same typed rate", () => {
  const options = { rates: { EUR: 1.1 }, reporting: "USD" };
  const rows = [
    { partner: "Iris Mews", gross: 1000, currency: "EUR" },
    { partner: "Juniper Row", gross: 1000, currency: "EUR", next: "2,000.00" },
  ];
  const out = estimate(flat, rows, { growth: 10 }, options).next;
  assert.equal(cents(out.rows[0].next.gross), 1210);
  assert.equal(cents(out.rows[0].next.payout), 344.85);
  // Next period revenue in the file is in the row's own currency.
  assert.equal(cents(out.rows[1].next.gross), 2200);
  assert.deepEqual(out.rows[1].basis, { kind: "typed", percent: null });
  // With no rate there is no payout this period, so there is no estimate.
  const none = estimate(flat, rows, { growth: 10 }, { reporting: "USD" });
  assert.equal(none.current.rows.length, 0);
  assert.equal(none.next.rows.length, 0);
  assert.equal(none.next.left, 0);
});

test("next period revenue in the file wins, then a percent in the file, then the percent on the page", () => {
  const rows = [
    { partner: "Both", gross: 1000, next: "3000", growth: "50%" },
    { partner: "Percent", gross: 1000, next: "", growth: "50%" },
    { partner: "Neither", gross: 1000, next: " ", growth: "" },
    { partner: "Zero", gross: 1000, growth: "0" },
    { partner: "Down", gross: 1000, growth: "-25%" },
  ];
  const out = estimate(flat, rows, { growth: 10 }).next;
  assert.deepEqual(out.rows.map((row) => cents(row.next.gross)), [3000, 1500, 1100, 1000, 750]);
  assert.deepEqual(out.rows.map((row) => row.basis.kind), ["typed", "file", "page", "file", "file"]);
  assert.deepEqual(out.rows.map((row) => row.basis.percent), [null, 50, 10, 0, -25]);
  // The amount typed in the file can be a refund, as revenue can.
  const refund = estimate(flat, [{ partner: "Refund", gross: 1000, next: "(200.00)" }], {}).next.rows[0];
  assert.equal(refund.next.gross, -200);
  assert.equal(cents(refund.next.payout), -57);
});

test("rows added up are changed row by row and then added, and the partner brings in one balance", () => {
  const rows = [
    { partner: "Kestrel Yard", gross: 90 },
    { partner: " kestrel yard ", gross: 110, growth: "100%" },
    { partner: "Larch Court", gross: 100 },
    { partner: "Larch Court", gross: 100 },
  ];
  const each = estimate(flat, rows, { growth: 0 });
  assert.equal(each.next.rows.length, 4);
  const added = estimate(flat, rows, { growth: 0 }, { combine: true });
  assert.equal(added.next.rows.length, 2);
  const first = added.next.rows[0];
  // 90 stays, 110 doubles: 310 of revenue, on top of nothing carried.
  assert.equal(cents(first.current.payable), 57);
  assert.equal(cents(first.next.gross), 310);
  assert.equal(cents(first.next.payout), 88.35);
  assert.deepEqual(first.basis, { kind: "mixed", percent: null });
  assert.deepEqual(added.next.rows[1].basis, { kind: "page", percent: 0 });
  assert.equal(added.next.totals.partners, 2);
});

test("a cell the estimate cannot use leaves that partner out of both sides and says why", () => {
  const hostile = ['=HYPERLINK("x")', "+1+1", "@SUM(A1)", "<script>alert(1)</script>", "__proto__", "0.3", "5000", "1e9"];
  const rows = [{ partner: "Good", gross: 1000 }]
    .concat(hostile.map((cell) => ({ partner: cell, gross: 1000, growth: cell })))
    .concat(hostile.slice(0, 5).map((cell) => ({ partner: cell, gross: 1000, next: cell })));
  const out = estimate(flat, rows, { growth: 10 });
  // This period is untouched: every row is paid.
  assert.equal(out.current.rows.length, rows.length);
  assert.equal(out.next.rows.length, 1);
  assert.equal(out.next.left, rows.length - 1);
  assert.equal(out.next.totals.partners, 1);
  assert.deepEqual(rounded(out.next.totals.current), { gross: 1000, payout: 285, payable: 285, carry: 0, withheld: 0 });
  assert.deepEqual(rounded(out.next.totals.next), { gross: 1100, payout: 313.5, payable: 313.5, carry: 0, withheld: 0 });
  for (const problem of out.next.problems) {
    // The reason never repeats what the cell held.
    assert.doesNotMatch(problem.reason, /[=+@<>()_;]|script|HYPERLINK|SUM|proto|5000|1e9|0\.3/);
    assert.match(problem.reason, /^the (expected change|next period revenue) /);
  }
  // A name that looks like a formula gets the guard in a download, on the estimate's columns too.
  const lines = serialize(out.next.problems.map((problem) => [problem.partner, problem.reason])).trim().split(/\r?\n/);
  for (const line of lines.slice(0, 3)) assert.match(line, /^"?'/);
});

test("when rows are added up, one bad cell leaves the whole partner with no estimate", () => {
  const rows = [
    { partner: "Maple Row", gross: 500 },
    { partner: "Maple Row", gross: 500, growth: "soon" },
    { partner: "Nettle Lane", gross: 1000 },
  ];
  const out = estimate(flat, rows, { growth: 10 }, { combine: true }).next;
  assert.deepEqual(out.rows.map((row) => row.partner), ["Nettle Lane"]);
  assert.deepEqual(out.problems, [{ index: 0, partner: "Maple Row", reason: "the expected change is not a number" }]);
});

test("a row skipped this period has no estimate and is not listed twice", () => {
  const rows = [
    { partner: "Bad revenue", gross: NaN, next: "5000" },
    { partner: "Bad terms", gross: 1000, terms: { rate: "140%" } },
    { partner: "Bad adjustment", gross: 1000, adjust: NaN },
    { partner: "Fine", gross: 1000 },
  ];
  const out = estimate(flat, rows, { growth: 10 });
  assert.equal(out.current.skipped, 3);
  assert.deepEqual(out.next.rows.map((row) => row.partner), ["Fine"]);
  // The page already lists those three as skipped. The estimate adds nothing.
  assert.deepEqual(out.next.problems, []);
  assert.equal(out.next.left, 0);
});

test("growth that takes revenue past the largest amount the page reads gives no estimate", () => {
  const out = estimate(flat, [{ partner: "Oak Quay", gross: 9e11 }], { growth: 1000 }).next;
  assert.equal(out.rows.length, 0);
  assert.deepEqual(out.problems.map((problem) => problem.reason), ["the revenue is not a usable amount"]);
});

test("working out the estimate changes nothing about this period", () => {
  const rows = [
    { partner: "Pine Mews", gross: 1000, adjust: -50, terms: { hold: "yes", balance: "10" }, growth: "20%", next: "" },
    { partner: "Quince Row", gross: 100, currency: "EUR" },
  ];
  const options = { rates: { EUR: 1.1 }, reporting: "USD" };
  const copy = JSON.parse(JSON.stringify(rows));
  const first = batch(flat, rows, options);
  const snapshot = JSON.stringify(first);
  forecast(flat, rows, options, first, { growth: 10 });
  assert.equal(JSON.stringify(first), snapshot);
  assert.deepEqual(rows, copy);
  assert.equal(Object.prototype.hasOwnProperty.call(options, "carried"), false);
  // The growth and next cells are not read by the payout math at all.
  const bare = batch(flat, rows.map((row) => ({ partner: row.partner, gross: row.gross, adjust: row.adjust, currency: row.currency, terms: row.terms })), options);
  assert.equal(JSON.stringify(bare), snapshot);
});

test("each side of the totals adds up the partners in the table, and each estimate is one more run of the same math", () => {
  const deal = Object.assign({}, flat, { guarantee: 100, cap: 4000, withholding: 5 });
  const rows = [];
  for (let i = 0; i < 40; i++) rows.push({ partner: "Partner " + i, gross: i * 400 - 800, adjust: i % 7 === 0 ? -300 : 0, growth: i % 3 === 0 ? String(i - 10) + "%" : "" });
  const out = estimate(deal, rows, { growth: 15 });
  assert.equal(out.next.rows.length, 40);
  for (const name of ["gross", "payout", "payable", "carry", "withheld"]) {
    assert.equal(cents(out.next.totals.current[name]), cents(out.next.rows.reduce((sum, row) => sum + row.current[name], 0)));
    assert.equal(cents(out.next.totals.next[name]), cents(out.next.rows.reduce((sum, row) => sum + row.next[name], 0)));
  }
  out.next.rows.forEach((row, i) => {
    const percent = i % 3 === 0 ? i - 10 : 15;
    const again = calculate(deal, rows[i].gross * (1 + percent / 100), row.current.carry);
    assert.equal(row.next.payout, again.payout);
    assert.equal(row.next.payable, again.payable);
    assert.equal(row.next.carry, again.carry);
  });
});

// The sample file as the page reads it, with every column it picks.
function sampleRows() {
  const file = parse(sample.text);
  const at = (name) => file.headers.indexOf(name);
  const picked = { rate: "Share Rate %", tiers: "Tiers", deductions: "Deductions %", guarantee: "Minimum Guarantee", cap: "Payout Cap", threshold: "Payout Threshold", balance: "Held Balance", withholding: "Withholding %", hold: "Hold" };
  return file.rows.map((row) => {
    const terms = {};
    for (const name of Object.keys(picked)) terms[name] = row[at(picked[name])];
    return { partner: row[at("Partner")], gross: parseAmount(row[at("Gross Revenue")]), terms, currency: row[at("Currency")], adjust: row[at("Adjustment")].trim() === "" ? 0 : parseAmount(row[at("Adjustment")]) };
  });
}
const pageDeal = Object.assign({}, tiered, { model: "flat", rate: 30, deductions: 5, threshold: 50 });
const typed = { rates: { EUR: 1.1, GBP: 1.25 }, reporting: "USD" };

test("the sample file gives the estimate the README states", () => {
  const each = estimate(pageDeal, sampleRows(), { growth: 10 }, typed).next;
  assert.equal(each.totals.partners, 19);
  assert.equal(each.left, 0);
  assert.deepEqual(rounded(each.totals.current), { gross: 337216.5, payout: 99971.29, payable: 98932.94, carry: 1068.85, withheld: 343.14 });
  assert.deepEqual(rounded(each.totals.next), { gross: 370938.15, payout: 107788.42, payable: 108857.27, carry: 0, withheld: 377.45 });
  const by = (name) => each.rows.find((row) => row.partner === name);
  // At its cap and at its guarantee: more revenue, the same payout.
  assert.equal(cents(by("Harbor Pine Media").next.payout), 25000);
  assert.equal(cents(by("Copperline Creators").next.payout), 10000);
  // Its own tiers: 10% more revenue is 13.69% more payout.
  assert.equal(cents(by("Sable Creek Studio").current.payout), 16268);
  assert.equal(cents(by("Sable Creek Studio").next.payout), 18494.8);
  // Held under its own threshold this period, paid with the balance next.
  assert.equal(cents(by("Old Mill Weekly").next.payout), 987.53);
  assert.equal(cents(by("Old Mill Weekly").next.payable), 1885.28);
  // On hold this period, taken as released.
  assert.equal(cents(by("Redfern Home Guides").next.payable), 562.59);
  // The clawback is not repeated: the guarantee pays 500, less the 200 owed.
  assert.equal(cents(by("Bramble Quay Deals").next.payout), 500);
  assert.equal(cents(by("Bramble Quay Deals").next.payable), 300);
  // Paid in another currency, at the rate typed.
  assert.equal(cents(by("Wren Hollow Journal").next.gross), 6292);
  assert.equal(cents(by("Wren Hollow Journal").next.payout), 1793.22);

  const added = estimate(pageDeal, sampleRows(), { growth: 10 }, Object.assign({ combine: true }, typed)).next;
  assert.equal(added.totals.partners, 18);
  assert.equal(cents(added.totals.current.payable), 98989.94);
  assert.equal(cents(added.totals.next.payout), 107788.42);
  assert.equal(cents(added.totals.next.payable), 108800.27);

  const same = estimate(pageDeal, sampleRows(), { growth: 0 }, typed).next;
  assert.equal(cents(same.totals.next.payout), 100671.29);
  assert.equal(cents(same.totals.next.payable), 101740.14);
  const down = estimate(pageDeal, sampleRows(), { growth: -20 }, typed).next;
  assert.equal(cents(down.totals.next.payout), 84380.63);
  assert.equal(cents(down.totals.next.payable), 85354.29);
});

// Formatters that show every amount to the cent, so a test can read it back.
const format = {
  money: (value) => (value < 0 ? "-$" : "$") + Math.abs(value).toFixed(2),
  percent: (value) => String(Math.round(value * 10) / 10) + "%",
  count: (number) => String(number),
  terms: (deal) => deal.rate + "% share",
  status: (result) => (result.payable > 0 ? "Pay" : "Nothing to pay"),
  basis: (basis) => (basis.kind === "page" ? "Change of " + basis.percent + "%, typed on the page" : basis.kind === "file" ? "Change of " + basis.percent + "%, from the file" : basis.kind === "typed" ? "Revenue from the file" : "Differs by row"),
};

test("the Markdown summary sets the estimate next to this period and says it is an estimate", () => {
  const rows = sampleRows();
  const current = batch(pageDeal, rows, typed);
  const next = forecast(pageDeal, rows, typed, current, { growth: 10 });
  const text = batchMarkdown({ deal: pageDeal, batch: current, fileName: sample.name, forecast: next }, format);
  assert.ok(text.includes("### Next period estimate\n\n" + ESTIMATE_NOTE + "\n"));
  assert.match(ESTIMATE_NOTE, /^An estimate from your own assumption about revenue\. It is not a prediction/);
  assert.ok(text.includes("- **Assumption:** 19 partners: change of 10%, typed on the page"));
  assert.ok(text.includes("|  | This period | Next period (estimate) | Change (estimate) |"));
  assert.ok(text.includes("| Gross revenue | $337216.50 | $370938.15 | +$33721.65 |"));
  assert.ok(text.includes("| Total payout | $99971.29 | $107788.42 | +$7817.13 |"));
  assert.ok(text.includes("| Paid now | $98932.94 | $108857.27 | +$9924.33 |"));
  // Each partner's estimate sits on its own row of the partner table.
  const head = text.split("\n").find((line) => line.startsWith("| Partner |"));
  assert.ok(head.endsWith("| Assumption | Payout, next period (estimate) |"));
  const sable = text.split("\n").find((line) => line.startsWith("| Sable Creek Studio |"));
  assert.ok(sable.endsWith("| Change of 10%, typed on the page | $18494.80 |"));
  assert.ok(text.includes("Next period figures are estimates from your own assumption."));
  // Every place the word estimate could be dropped from a heading still has it.
  for (const line of text.split("\n")) if (/next period/i.test(line) && line.startsWith("|")) assert.match(line, /estimate/i);
});

test("with no assumption the Markdown summary is what it was before the estimate existed", () => {
  const rows = sampleRows();
  const current = batch(pageDeal, rows, typed);
  const plain = batchMarkdown({ deal: pageDeal, batch: current, fileName: sample.name }, format);
  assert.doesNotMatch(plain, /next period|estimate from your own|Assumption/i);
  assert.equal(batchMarkdown({ deal: pageDeal, batch: current, fileName: sample.name, forecast: null }, format), plain);
  // The old formatters, with no basis function, still work when there is no estimate.
  const old = Object.assign({}, format);
  delete old.basis;
  assert.equal(batchMarkdown({ deal: pageDeal, batch: current, fileName: sample.name }, old), plain);
});

test("the Markdown estimate counts each kind of assumption and the partners with none", () => {
  const rows = [
    { partner: "Typed", gross: 1000, next: "1500" },
    { partner: "From file", gross: 1000, growth: "5%" },
    { partner: "From page", gross: 1000 },
    { partner: "Bad | `cell`", gross: 1000, growth: "<b>" },
  ];
  const current = batch(flat, rows);
  const next = forecast(flat, rows, undefined, current, { growth: -10 });
  const text = batchMarkdown({ deal: flat, batch: current, fileName: "a.csv", forecast: next }, format);
  assert.ok(text.includes("- **Assumption:** 1 partner: change of -10%, typed on the page; 1 partner: a change in percent from the file; 1 partner: next period revenue from the file"));
  assert.ok(text.includes("- **Partners with no estimate:** 1, left out of both columns"));
  const bad = text.split("\n").find((line) => line.startsWith("| Bad"));
  assert.ok(bad.endsWith("| No estimate |  |"));
  assert.doesNotMatch(bad, /<b>/);
});

test("the page labels the estimate, turns it on only when an assumption is given, and picks its columns by plain headers", () => {
  const app = read("app.js");
  const html = read("index.html");
  // The label sits above the numbers and the table points at it.
  assert.match(html, /<p id="forecast-label" class="estimate-label">\s*An estimate from your own assumption about revenue\. It is not a prediction, and\s+nothing here is paid or promised\.\s*<\/p>/);
  assert.match(html, /<table aria-describedby="forecast-label">/);
  const block = html.slice(html.indexOf('<div id="forecast" hidden>'), html.indexOf('id="periods-title"'));
  // Every heading and figure for the next period says it is an estimate.
  const titles = [...block.matchAll(/<(?:th scope="col"|dt)>([^<]*)</g)].map((m) => m[1]);
  assert.equal(titles.length, 16);
  for (const title of titles) if (/next period|change/i.test(title)) assert.match(title, /\(estimate\)$/);
  assert.equal(titles.filter((title) => /\(estimate\)$/.test(title)).length, 8);
  // Off until the user gives an assumption.
  assert.match(app, /var on = \(!typed\.blank \|\| columns\.growth !== -1 \|\| columns\.next !== -1\) && !isNaN\(typed\.value\);/);
  assert.match(app, /byId\("forecast"\)\.hidden = !on;\n\s+if \(!on\) return;/);
  // The percent on the page and both cells go through the strict readers in payout.js.
  assert.match(app, /var read = RevShare\.readGrowth\(byId\("growth"\)\.value\);/);
  assert.doesNotMatch(app.slice(app.indexOf("function readGrowthField"), app.indexOf("function renderPeriods")), /Number\(byId|parseFloat|parseInt/);
  const patterns = (name) => app.match(new RegExp("var " + name + " = \\{[^\\n]*patterns: \\[([^\\n]*)\\] \\};"))[1].split(", /").map((text) => new RegExp(text.replace(/^\//, "").replace(/\/i$/, ""), "i"));
  const growth = patterns("GROWTH_COLUMN");
  const next = patterns("NEXT_COLUMN");
  for (const header of ["Growth", "growth %", "Expected growth", "Expected change %", "Next period growth pct", "Expected revenue change"]) assert.ok(growth.some((pattern) => pattern.test(header)), header);
  for (const header of ["Next period revenue", "Next revenue", "Expected revenue", "Forecast gross revenue"]) assert.ok(next.some((pattern) => pattern.test(header)), header);
  // The page never picks its own estimate columns, or any other column of its downloads, as an assumption.
  const own = ["Next period assumption", "Estimated next period gross revenue", "Estimated next period payout", "Estimated next period paid now", "Estimated next period balance to carry forward", "Gross revenue", "Change", "Payout change", "Gross revenue change %", "Proposed payout"];
  for (const header of own) assert.ok(!growth.some((pattern) => pattern.test(header)), header);
  for (const header of own) assert.ok(!next.some((pattern) => pattern.test(header)), header);
  // Next period's revenue is never guessed to be this period's.
  assert.match(app, /var revenueGuess = guess\(file\.headers, REVENUE_PATTERNS, NEXT_COLUMN\.patterns\);/);
});

test("the payouts download carries the estimate in its last columns, only when there is one", () => {
  const app = read("app.js");
  const body = app.slice(app.indexOf("function exportBatch"), app.indexOf("// Section 4, one partner"));
  assert.match(body, /if \(forecast\) header\.push\("Next period assumption", "Estimated next period gross revenue", "Estimated next period payout", "Estimated next period paid now", "Estimated next period balance to carry forward"\);/);
  // The columns come after every older column, and the row is filled in the same order.
  assert.ok(body.indexOf('if (forecast) header.push(') > body.indexOf('header.push("Payment on hold"'));
  assert.ok(body.indexOf("if (estimate) line.push(") > body.indexOf('line.push(result.onHold ? "Yes" : "No"'));
  assert.match(body, /if \(estimate\) line\.push\(basisText\(estimate\.basis\), cents2\(estimate\.next\.gross\), cents2\(estimate\.next\.payout\), cents2\(estimate\.next\.payable\), cents2\(estimate\.next\.carry\)\);\n\s+else line\.push\("No estimate", "", "", "", ""\);/);
  // The assumption is fixed words and numbers, and never starts like a formula.
  const basis = app.slice(app.indexOf("function basisText"), app.indexOf("function readGrowthField"));
  const words = [...basis.matchAll(/return (?:[^"\n]*\? )?"([^"]*)"/g)].map((m) => m[1]);
  assert.equal(words.length, 4);
  for (const word of words) assert.match(word, /^[A-Z]/);
  assert.equal(serialize([["Change of -5%, from the file", -200.5]]), '"Change of -5%, from the file",-200.5');
  // An old payouts file, with none of these columns, is still what the comparison reads.
  const old = parse(sample.previous.text);
  assert.equal(old.headers.length, 25);
  assert.ok(!old.headers.some((header) => /next period/i.test(header)));
});

test("the estimate for a 50,000 row file is worked out quickly", () => {
  const rows = [];
  for (let i = 0; i < 50000; i++) rows.push({ partner: "Partner " + (i % 30000), gross: 100 + (i % 7), growth: i % 5 === 0 ? "=cmd|x" : i % 2 ? "12%" : "", next: i % 11 === 0 ? "250" : "" });
  const started = Date.now();
  for (const combine of [false, true]) {
    const current = batch(flat, rows, { combine });
    const out = forecast(flat, rows, { combine }, current, { growth: 5 });
    assert.equal(out.rows.length + out.left, current.rows.length);
    assert.ok(out.left > 0);
  }
  assert.ok(Date.now() - started < 4000, "took " + (Date.now() - started) + " ms");
});

test("an amount that comes to minus zero is written as zero, on the page and in the Markdown", () => {
  // Revenue of -200 with an expected change of minus 100% is minus zero.
  const rows = [
    { partner: "Alder Row", gross: 10000 },
    { partner: "Birch Lane", gross: -200, growth: "-100" },
  ];
  const { current, next } = estimate(flat, rows, { growth: 0 });
  const birch = next.rows.find((item) => item.partner === "Birch Lane");
  assert.ok(birch, "the partner with a refund has an estimate");
  assert.ok(Object.is(birch.next.gross, -0), "the estimate itself holds minus zero");
  // The page's two money formats, fed the way the page feeds them.
  const whole = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 0 });
  const withCents = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", minimumFractionDigits: 2 });
  const money = (value) => {
    value = tidyZero(value, 2);
    return Math.round(value * 100) % 100 !== 0 ? withCents.format(value) : whole.format(value);
  };
  assert.equal(whole.format(-0), "-$0", "the plain format is why this is needed");
  assert.equal(money(-0), "$0");
  assert.equal(money(birch.next.gross), "$0");
  assert.equal(money(-200 * (1 + -100 / 100)), "$0");
  assert.equal(money(-0.004), "$0");
  assert.equal(money(0.004), "$0");
  // Amounts that do not round to zero are written as before.
  assert.equal(money(-0.006), "-$0.01");
  assert.equal(money(-0.4), "-$0.40");
  assert.equal(money(-200), "-$200");
  assert.equal(money(12.5), "$12.50");
  // Cents show whenever there are any, at any size, so the parts of an amount add up on screen.
  assert.equal(money(1234.4), "$1,234.40");
  assert.equal(money(1282.5), "$1,282.50");
  assert.equal(money(3277.5), "$3,277.50");
  assert.equal(money(1722.5), "$1,722.50");
  assert.equal(money(-14672.5), "-$14,672.50");
  // A whole amount is written as it always was, at any size.
  assert.equal(money(1234), "$1,234");
  assert.equal(money(17950), "$17,950");
  assert.equal(money(999.999), "$1,000");
  assert.equal(money(1234.004), "$1,234");
  assert.equal(money(1234.996), "$1,235");
  assert.equal(money(-5000), "-$5,000");
  assert.ok(Object.is(tidyZero(-0), 0));
  assert.ok(Object.is(tidyZero(-0.4, 0), 0));
  assert.equal(tidyZero(-0.6, 0), -0.6);
  assert.ok(Number.isNaN(tidyZero(NaN)));
  assert.equal(tidyZero("x"), "x");
  assert.equal(tidyZero(null), null);
  // The page's formatters go through it, and the Markdown uses the page's money formatter.
  const app = read("app.js");
  assert.match(app, /function money\(value\) \{\n\s+value = RevShare\.tidyZero\(value, 2\);/);
  assert.match(app, /value = RevShare\.tidyZero\(value, 2\);\n\s+return Math\.round\(value \* 100\) % 100 !== 0 \? cents\.format\(value\) : whole\.format\(value\);/);
  assert.match(app, /plain\.format\(RevShare\.tidyZero\(value, 2\)\)/);
  assert.match(app, /money: money,/);
  const format = {
    money,
    percent: (value) => String(Math.round(value * 10) / 10) + "%",
    count: (number) => String(number),
    terms: () => "terms",
    status: () => "Pay",
    basis: () => "basis",
  };
  const input = { deal: flat, batch: current, fileName: "partners.csv", forecast: next };
  assert.doesNotMatch(batchMarkdown(input, format), /-\$0(?![.\d])/);
});

test("an expected change takes one leading plus sign, the way the page writes a change", () => {
  assert.deepEqual(readGrowth("+10"), { value: 10 });
  assert.deepEqual(readGrowth("+10%"), { value: 10 });
  assert.deepEqual(readGrowth(" +12.5 % "), { value: 12.5 });
  assert.deepEqual(readGrowth("+0"), { value: 0 });
  assert.deepEqual(readGrowth("+0.5%"), { value: 0.5 });
  assert.deepEqual(readGrowth("+1,000"), { value: 1000 });
  // The same limits hold with a plus.
  assert.equal(readGrowth("+0.5").error, "the expected change could be a fraction. Write 5 for 5%, or add a percent sign if you mean under 1%");
  assert.equal(readGrowth("+1000.5").error, "the expected change is over 1000%");
  // One plus, right before the number, and nothing else.
  for (const cell of ["++10", "+-10", "-+10", "+(10)", "+ 10", "+", "+%", "+1+1", "10+", "+ten", "+=10", "+$10", "+1e3"]) {
    assert.equal(readGrowth(cell).error, "the expected change is not a number", cell);
    assert.equal(readGrowth(cell).value, undefined);
  }
  // A row with a plus in its cell is estimated like one without.
  const plus = estimate(flat, [{ partner: "Alder Row", gross: 10000, growth: "+10%" }], { growth: 0 }).next;
  assert.equal(cents(plus.rows[0].next.gross), 11000);
  assert.deepEqual(plus.rows[0].basis, { kind: "file", percent: 10 });
  assert.equal(plus.problems.length, 0);
});
