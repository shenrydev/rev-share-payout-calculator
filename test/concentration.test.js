// Payout concentration: how much of the payouts the largest partners get.
const test = require("node:test");
const assert = require("node:assert/strict");
const { parse } = require("../csv.js");
const { batch, concentration, parseAmount } = require("../payout.js");
const { batchMarkdown } = require("../summary.js");
require("../sample.js");
const sample = globalThis.RevShareSample;

const pageDeal = { model: "flat", rate: 30, tierMode: "marginal", tiers: [{ upTo: null, rate: 30 }], deductions: 5, guarantee: 0, cap: null, threshold: 50 };
const flat = { model: "flat", rate: 10, tierMode: "marginal", tiers: [{ upTo: null, rate: 10 }], deductions: 0, guarantee: 0, cap: null, threshold: 0 };
const typed = { rates: { EUR: 1.1, GBP: 1.25 }, reporting: "USD" };
const tenth = (value) => Math.round(value * 10) / 10;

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

function payouts(amounts) {
  return batch(
    flat,
    amounts.map((amount, index) => ({ partner: "Partner " + (index + 1), gross: amount * 10 })),
  ).rows;
}

test("shares are a percent of the payouts above zero, largest first", () => {
  const result = concentration(payouts([10, 50, 20, 5, 10, 5]));
  assert.equal(result.partners, 6);
  assert.equal(result.total, 100);
  assert.deepEqual(result.largest, { partner: "Partner 2", payout: 50, share: 50 });
  assert.deepEqual(result.top, [
    { count: 1, payout: 50, share: 50 },
    { count: 3, payout: 80, share: 80 },
    { count: 5, payout: 95, share: 95 },
  ]);
  assert.equal(result.half, 1);
});

test("half counts the fewest of the largest partners that reach half of the payouts", () => {
  assert.equal(concentration(payouts([30, 30, 20, 20])).half, 2);
  assert.equal(concentration(payouts([25, 25, 25, 25])).half, 2);
  assert.equal(concentration(payouts([40, 30, 30])).half, 2);
  assert.equal(concentration(payouts([10, 10, 10, 10, 10, 10, 10])).half, 4);
});

test("a count the file does not reach is left out", () => {
  const result = concentration(payouts([60, 40]));
  assert.deepEqual(
    result.top.map((entry) => entry.count),
    [1],
  );
  const none = concentration([]);
  assert.deepEqual(none, { partners: 0, total: 0, largest: null, top: [], half: 0 });
});

test("rows with the same partner name count as one partner, and rows with no name do not", () => {
  const rows = batch(flat, [
    { partner: "Kestrel Row", gross: 300 },
    { partner: " kestrel row", gross: 300 },
    { partner: "Larch End", gross: 400 },
    { partner: "", gross: 100 },
    { partner: "", gross: 100 },
  ]).rows;
  const result = concentration(rows);
  assert.equal(result.partners, 4);
  assert.equal(result.largest.partner, "Kestrel Row");
  assert.equal(result.largest.payout, 60);
  assert.equal(result.largest.share, 50);
});

test("a payout of zero or below is left out of the total and the count", () => {
  const rows = batch(flat, [
    { partner: "Maple Wynd", gross: 1000 },
    { partner: "Nettle Bank", gross: 0 },
    { partner: "Oak Stile", gross: 500, adjust: -200 },
    { partner: "Pine Ford", gross: 1000 },
  ]).rows;
  const result = concentration(rows);
  assert.equal(result.partners, 2);
  assert.equal(result.total, 200);
  assert.equal(result.largest.partner, "Maple Wynd");
  assert.equal(result.largest.share, 50);
});

test("partners with the same payout keep the order of the file", () => {
  const result = concentration(payouts([10, 10, 10]));
  assert.equal(result.largest.partner, "Partner 1");
});

test("the sample file gives the concentration the README states", () => {
  for (const combine of [false, true]) {
    const result = concentration(batch(pageDeal, sampleRows(), Object.assign({ combine }, typed)).rows);
    assert.equal(result.partners, 16);
    assert.equal(Math.round(result.total * 100) / 100, 100171.29);
    assert.equal(result.largest.partner, "Harbor Pine Media");
    assert.equal(result.largest.payout, 25000);
    assert.deepEqual(
      result.top.map((entry) => [entry.count, tenth(entry.share)]),
      [[1, 25], [3, 58.8], [5, 82.5]],
    );
    assert.equal(result.half, 3);
  }
});

test("the Markdown summary has one concentration line, and none for a single partner", () => {
  const format = {
    money: (value) => "$" + value.toFixed(2),
    percent: (value) => String(tenth(value)) + "%",
    count: (number) => String(number),
    terms: () => "30% share",
    status: () => "Pay",
  };
  const result = batch(pageDeal, sampleRows(), typed);
  const lines = batchMarkdown({ deal: pageDeal, batch: result, fileName: sample.name }, format).split("\n");
  assert.ok(lines.includes("- **Payout concentration:** the largest partner gets 25%, the largest 3 get 58.8%, the largest 5 get 82.5% of the payouts above zero"));
  const one = batchMarkdown({ deal: pageDeal, batch: batch(pageDeal, [{ partner: "Quince Lane", gross: 100 }]), fileName: "x.csv" }, format);
  assert.doesNotMatch(one, /Payout concentration/);
  // Two partners: only the largest one is named, since 3 and 5 are the whole file.
  const two = batchMarkdown({ deal: pageDeal, batch: batch(pageDeal, [{ partner: "A", gross: 300 }, { partner: "B", gross: 100 }]), fileName: "x.csv" }, format);
  assert.ok(two.split("\n").includes("- **Payout concentration:** the largest partner gets 75% of the payouts above zero"));
});
