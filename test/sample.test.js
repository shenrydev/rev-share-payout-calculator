// Pins what the page shows for a partner file, so a later change cannot
// quietly move a payout. The page deal here is the one the page opens with.
const test = require("node:test");
const assert = require("node:assert/strict");
const { parse } = require("../csv.js");
const { batch, parseAmount } = require("../payout.js");
require("../sample.js");
const sample = globalThis.RevShareSample.text;

const pageDeal = {
  model: "flat",
  rate: 30,
  tierMode: "marginal",
  tiers: [
    { upTo: 10000, rate: 20 },
    { upTo: 50000, rate: 30 },
    { upTo: null, rate: 40 },
  ],
  deductions: 5,
  guarantee: 0,
  cap: null,
  threshold: 50,
};
const columns = {
  rate: "Share Rate %",
  tiers: "Tiers",
  deductions: "Deductions %",
  guarantee: "Minimum Guarantee",
  cap: "Payout Cap",
  threshold: "Payout Threshold",
  balance: "Held Balance",
};

// Reads a file the way the page does once its columns are picked.
function rowsOf(text) {
  const file = parse(text);
  const at = (name) => file.headers.indexOf(name);
  return file.rows.map((row) => {
    const terms = {};
    for (const name of Object.keys(columns)) if (at(columns[name]) !== -1) terms[name] = row[at(columns[name])];
    return { partner: row[at("Partner")], gross: parseAmount(row[at("Gross Revenue")]), terms };
  });
}
const cents = (value) => Math.round(value * 100) / 100;
const rounded = (totals) => Object.fromEntries(Object.entries(totals).map(([name, value]) => [name, cents(value)]));

// The sample file as it was before tiers per partner and added-up rows.
const before = [
  "Partner ID,Partner,Channel,Gross Revenue,Share Rate %,Deductions %,Minimum Guarantee,Payout Cap,Payout Threshold,Held Balance",
  'P-101,Harbor Pine Media,Publisher,"$84,200.00",35%,,,"$25,000",,',
  'P-102,Northgate Deals,Affiliate,"$61,750.50",,,,,,',
  'P-103,Brightwell Reviews,Publisher,"$48,300.00",,,,,,',
  'P-104,Copperline Creators,Creator,"$22,480.00",40%,,"$10,000",,,',
  'P-105,Quill and Ledger Blog,Publisher,"$18,925.75",,,,,,',
  'P-106,Summit Row Coupons,Affiliate,"$12,040.00",,,,,,',
  'P-107,Tidewater Newsletter,Newsletter,"$9,310.00",,2%,,,,',
  'P-108,Lanternfish Video,Creator,"$6,875.25",,,,,,',
  'P-109,Old Mill Weekly,Newsletter,"$3,150.00",,,,,"$1,000",',
  "P-110,Redfern Home Guides,Publisher,$940.00,,,,,,",
  "P-111,Vireo Wellness Notes,Creator,$215.00,,,,,,$18.50",
  "P-112,Halcyon Freight Digest,Newsletter,$0.00,,,,,,",
  "P-113,Pikes Ridge Outdoors,Affiliate,pending,,,,,,",
  "P-114,Marlowe Street Picks,Affiliate,$120.00,,,,,,$12.00",
  'P-115,Juniper Lane Finds,Affiliate,"$4,400.00",140%,,,,,',
].join("\n");

test("a file with no tiers column and one row per partner still gives the same payouts", () => {
  const result = batch(pageDeal, rowsOf(before));
  assert.deepEqual(rounded(result.totals), {
    gross: 268306.5,
    net: 255170.47,
    payout: 81147.34,
    balance: 30.5,
    payable: 80233.89,
    held: 931.95,
    carry: 943.95,
    keep: 174023.13,
    partners: 13,
    heldPartners: 2,
  });
  assert.deepEqual(
    result.rows.map((row) => cents(row.result.payout)),
    [25000, 17598.89, 13765.5, 10000, 5393.84, 3431.4, 2737.14, 1959.45, 897.75, 267.9, 61.28, 0, 34.2],
  );
  assert.deepEqual(result.problems, [
    { index: 12, partner: "Pikes Ridge Outdoors", reason: "the revenue is not a usable amount" },
    { index: 14, partner: "Juniper Lane Finds", reason: "the share rate is over 100%" },
  ]);
});

test("the sample file still pays every partner it had before the same amount", () => {
  const old = batch(pageDeal, rowsOf(before));
  const now = batch(pageDeal, rowsOf(sample));
  for (const row of old.rows) {
    const same = now.rows.find((item) => item.partner === row.partner);
    assert.deepEqual(same.result, row.result, row.partner);
  }
  for (const problem of old.problems) assert.deepEqual(now.problems.find((item) => item.partner === problem.partner), problem);
});

test("the sample file has a partner paid by its own tiers", () => {
  const now = batch(pageDeal, rowsOf(sample));
  const row = now.rows.find((item) => item.partner === "Sable Creek Studio");
  assert.deepEqual(row.fromFile, ["tiers"]);
  assert.equal(cents(row.result.net), 55670);
  assert.deepEqual(row.result.bands.map((band) => cents(band.share)), [2000, 12000, 2268]);
  assert.equal(cents(row.result.payout), 16268);
});

test("the sample file has a partner split over two rows that is only paid once they are added up", () => {
  const each = batch(pageDeal, rowsOf(sample));
  const split = each.rows.filter((item) => item.partner === "Fennel Yard Guides");
  assert.deepEqual(split.map((row) => cents(row.result.payout)), [25.65, 31.35]);
  assert.deepEqual(split.map((row) => cents(row.result.payable)), [0, 0]);
  assert.equal(each.repeated, 1);

  const added = batch(pageDeal, rowsOf(sample), { combine: true });
  const whole = added.rows.find((item) => item.partner === "Fennel Yard Guides");
  assert.equal(whole.count, 2);
  assert.equal(cents(whole.result.payout), 57);
  assert.equal(cents(whole.result.payable), 57);
  assert.deepEqual(added.combined, { rows: 18, partners: 17 });
});

// The numbers the README gives for the sample file.
test("the sample file gives the totals the README states", () => {
  const each = batch(pageDeal, rowsOf(sample));
  assert.deepEqual(rounded(each.totals), {
    gross: 327106.5,
    net: 311030.47,
    payout: 97472.34,
    balance: 30.5,
    payable: 96501.89,
    held: 988.95,
    carry: 1000.95,
    keep: 213558.13,
    partners: 16,
    heldPartners: 4,
  });
  assert.equal(each.skipped, 2);
  const added = batch(pageDeal, rowsOf(sample), { combine: true });
  assert.deepEqual(rounded(added.totals), {
    gross: 327106.5,
    net: 311030.47,
    payout: 97472.34,
    balance: 30.5,
    payable: 96558.89,
    held: 931.95,
    carry: 943.95,
    keep: 213558.13,
    partners: 15,
    heldPartners: 2,
  });
  assert.equal(added.skipped, 2);
  assert.equal(added.skippedRows, 2);
});
