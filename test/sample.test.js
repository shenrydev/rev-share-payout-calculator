// Pins what the page shows for a partner file, so a later change cannot
// quietly move a payout. The page deal here is the one the page opens with.
const test = require("node:test");
const assert = require("node:assert/strict");
const { parse } = require("../csv.js");
const { batch, statement, comparePeriods, currencyCodes, parseAmount } = require("../payout.js");
require("../sample.js");
const sample = globalThis.RevShareSample.text;
const lastPeriod = globalThis.RevShareSample.previous.text;
// Made-up rates, typed on the page for the example in the README. The page
// and the sample file hold no rates of their own.
const typed = { rates: { EUR: 1.1, GBP: 1.25 }, reporting: "USD" };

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

// The two columns for holds and withholding, which the page also picks.
const paymentColumns = { withholding: "Withholding %", hold: "Hold" };

// Reads a file the way the page does once its columns are picked. Without
// extra, the hold and withholding columns are left as "Not in the file".
function rowsOf(text, extra) {
  const file = parse(text);
  const at = (name) => file.headers.indexOf(name);
  const picked = Object.assign({}, columns, extra);
  return file.rows.map((row) => {
    const terms = {};
    for (const name of Object.keys(picked)) if (at(picked[name]) !== -1) terms[name] = row[at(picked[name])];
    const item = { partner: row[at("Partner")], gross: parseAmount(row[at("Gross Revenue")]), terms };
    if (at("Currency") !== -1) item.currency = row[at("Currency")];
    if (at("Adjustment") !== -1) item.adjust = row[at("Adjustment")].trim() === "" ? 0 : parseAmount(row[at("Adjustment")]);
    return item;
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
    clawbacks: 0,
    clawbackPartners: 0,
    owedIn: 0,
    owed: 0,
    owedPartners: 0,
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
  assert.deepEqual(added.combined, { rows: 21, partners: 20 });
});

// The sample file with its hold and withholding columns set to "Not in the
// file" gives the totals it gave before those columns were added.
test("the sample file gives its earlier totals when the hold and withholding columns are not picked", () => {
  const each = batch(pageDeal, rowsOf(sample), typed);
  assert.deepEqual(rounded(each.totals), {
    gross: 337216.5,
    net: 320634.97,
    payout: 99971.29,
    balance: 30.5,
    payable: 99200.84,
    held: 988.95,
    carry: 1000.95,
    keep: 220663.68,
    partners: 19,
    heldPartners: 4,
    clawbacks: -700,
    clawbackPartners: 1,
    owedIn: 0,
    owed: -200,
    owedPartners: 1,
  });
  assert.equal(each.skipped, 2);
  const added = batch(pageDeal, rowsOf(sample), Object.assign({ combine: true }, typed));
  assert.deepEqual(rounded(added.totals), {
    gross: 337216.5,
    net: 320634.97,
    payout: 99971.29,
    balance: 30.5,
    payable: 99257.84,
    held: 931.95,
    carry: 943.95,
    keep: 220663.68,
    partners: 18,
    heldPartners: 2,
    clawbacks: -700,
    clawbackPartners: 1,
    owedIn: 0,
    owed: -200,
    owedPartners: 1,
  });
  assert.equal(added.skipped, 2);
  assert.equal(added.skippedRows, 2);
  assert.deepEqual(added.combined, { rows: 21, partners: 20 });
  assert.deepEqual(rounded(each.payment), { onHold: 0, holdPartners: 0, withheld: 0, withheldPartners: 0, paid: 99200.84, rated: 0 });
});

// The numbers the README gives for the sample file, with the example rates
// typed in and every column picked the way the page picks it.
test("the sample file gives the totals the README states", () => {
  const rows = rowsOf(sample, paymentColumns);
  const each = batch(pageDeal, rows, typed);
  assert.deepEqual(rounded(each.totals), {
    gross: 337216.5,
    net: 320634.97,
    payout: 99971.29,
    balance: 30.5,
    payable: 98932.94,
    held: 1256.85,
    carry: 1268.85,
    keep: 220663.68,
    partners: 19,
    heldPartners: 5,
    clawbacks: -700,
    clawbackPartners: 1,
    owedIn: 0,
    owed: -200,
    owedPartners: 1,
  });
  assert.deepEqual(rounded(each.payment), { onHold: 267.9, holdPartners: 1, withheld: 343.14, withheldPartners: 1, paid: 98589.8, rated: 1 });
  assert.equal(each.skipped, 2);
  const added = batch(pageDeal, rows, Object.assign({ combine: true }, typed));
  assert.equal(cents(added.totals.payable), 98989.94);
  assert.equal(cents(added.totals.carry), 1211.85);
  assert.equal(added.totals.heldPartners, 3);
  assert.equal(added.totals.partners, 18);
  assert.deepEqual(rounded(added.payment), { onHold: 267.9, holdPartners: 1, withheld: 343.14, withheldPartners: 1, paid: 98646.8, rated: 1 });
  assert.deepEqual(added.combined, { rows: 21, partners: 20 });
  // Before any rate is typed.
  const none = batch(pageDeal, rows, { rates: {}, reporting: "USD" });
  assert.equal(cents(none.totals.payable), 96233.99);
  // No payout moves. Only what is paid now, held, and carried does.
  const old = batch(pageDeal, rowsOf(sample), typed);
  assert.deepEqual(each.rows.map((row) => row.result.payout), old.rows.map((row) => row.result.payout));
  assert.equal(cents(old.totals.payable - each.totals.payable), 267.9);
});

test("the sample file has a partner on hold and a partner with withholding", () => {
  const now = batch(pageDeal, rowsOf(sample, paymentColumns), typed);
  const redfern = now.rows.find((item) => item.partner === "Redfern Home Guides");
  assert.equal(redfern.hold, true);
  assert.deepEqual([redfern.result.onHold, cents(redfern.result.payout), redfern.result.payable, cents(redfern.result.carry)], [true, 267.9, 0, 267.9]);
  const summit = now.rows.find((item) => item.partner === "Summit Row Coupons");
  assert.deepEqual(summit.fromFile, ["withholding"]);
  assert.deepEqual([cents(summit.result.payable), summit.result.withholdingRate, cents(summit.result.withheld), cents(summit.result.paid)], [3431.4, 10, 343.14, 3088.26]);
  assert.deepEqual(
    statement(summit).lines.slice(-4).map((line) => [line.kind, cents(line.amount)]),
    [["payable", 3431.4], ["withholding", -343.14], ["paid", 3088.26], ["carry", 0]],
  );
  // The example in the README with a default of 10% typed on the page.
  const typedDefault = batch(Object.assign({}, pageDeal, { withholding: 10 }), rowsOf(sample, paymentColumns), typed);
  assert.deepEqual(rounded(typedDefault.payment), { onHold: 267.9, holdPartners: 1, withheld: 9893.29, withheldPartners: 12, paid: 89039.65, rated: 19 });
});

test("until a rate is typed, the sample's two partners in other currencies are skipped and say why", () => {
  assert.deepEqual(currencyCodes(rowsOf(sample), "USD"), ["EUR", "GBP"]);
  const none = batch(pageDeal, rowsOf(sample), { rates: {}, reporting: "USD" });
  assert.equal(none.skipped, 4);
  assert.deepEqual(none.problems.slice(2), [
    { index: 18, partner: "Wren Hollow Journal", reason: "no rate was entered for EUR" },
    { index: 19, partner: "Dapple Court Reviews", reason: "no rate was entered for GBP" },
  ]);
  assert.equal(cents(none.totals.gross), 327746.5);
  assert.equal(cents(none.totals.payout), 97272.34);
  assert.equal(cents(none.totals.payable), 96501.89);
  assert.equal(none.totals.partners, 17);
  // One rate typed pays that partner and still skips the other.
  const one = batch(pageDeal, rowsOf(sample), { rates: { EUR: 1.1 }, reporting: "USD" });
  assert.deepEqual(one.problems.slice(2).map((problem) => problem.partner), ["Dapple Court Reviews"]);
});

test("the sample file has two partners paid from another currency", () => {
  const now = batch(pageDeal, rowsOf(sample), typed);
  const wren = now.rows.find((item) => item.partner === "Wren Hollow Journal");
  assert.deepEqual(wren.currencies.map((entry) => [entry.code, entry.rate, entry.gross]), [["EUR", 1.1, 5200]]);
  assert.equal(cents(wren.result.gross), 5720);
  assert.equal(cents(wren.result.net), 5434);
  assert.equal(cents(wren.result.payout), 1630.2);
  const dapple = now.rows.find((item) => item.partner === "Dapple Court Reviews");
  assert.deepEqual(dapple.currencies.map((entry) => [entry.code, entry.rate, entry.gross]), [["GBP", 1.25, 3000]]);
  assert.equal(cents(dapple.result.gross), 3750);
  assert.equal(cents(dapple.result.payout), 1068.75);
});

test("the sample file has a clawback that a guarantee does not hide and that leaves a negative balance", () => {
  const now = batch(pageDeal, rowsOf(sample), typed);
  const row = now.rows.find((item) => item.partner === "Bramble Quay Deals");
  assert.deepEqual(row.fromFile, ["guarantee"]);
  assert.deepEqual(
    statement(row).lines.map((line) => [line.kind, cents(line.amount)]),
    [
      ["gross", 640],
      ["deductions", -32],
      ["net", 608],
      ["band", 182.4],
      ["guarantee", 317.6],
      ["adjust", -700],
      ["payout", -200],
      ["balance", 0],
      ["payable", 0],
      ["carry", -200],
    ],
  );
});

// The sample for last period is a payouts file as the page writes it.
test("the sample last period compares with the sample file as the README states", () => {
  const file = parse(lastPeriod);
  const at = (name) => file.headers.indexOf(name);
  assert.deepEqual(file.headers.slice(0, 5), ["Partner", "Gross revenue", "Deductions", "Net revenue", "Payout"]);
  const previous = file.rows.map((row) => ({ partner: row[at("Partner")], gross: parseAmount(row[at("Gross revenue")]), payout: parseAmount(row[at("Payout")]) }));
  const now = batch(pageDeal, rowsOf(sample), typed);
  const current = now.rows.map((item) => ({ partner: item.partner, gross: item.result.gross, payout: item.result.payout }));
  const result = comparePeriods(current, previous);
  assert.deepEqual(result.counts, { both: 14, added: 4, dropped: 1 });
  assert.deepEqual(result.unnamed, { current: 0, previous: 0 });
  assert.deepEqual(rounded(result.totals), {
    previousGross: 321760.5,
    gross: 337216.5,
    previousPayout: 95742.29,
    payout: 99971.29,
    grossChange: 15456,
    grossPercent: 4.8,
    payoutChange: 4229,
    payoutPercent: 4.42,
  });
  const row = (name) => result.rows.find((item) => item.partner === name);
  const brightwell = row("Brightwell Reviews");
  assert.deepEqual(
    [brightwell.status, brightwell.previousGross, brightwell.gross, cents(brightwell.grossChange), cents(brightwell.grossPercent)],
    ["both", 41850, 48300, 6450, 15.41],
  );
  assert.deepEqual([brightwell.previousPayout, cents(brightwell.payout), cents(brightwell.payoutChange), cents(brightwell.payoutPercent)], [11927.25, 13765.5, 1838.25, 15.41]);
  // A partner at its guarantee: revenue fell 19.43% and the payout only 5.68%.
  const copperline = row("Copperline Creators");
  assert.deepEqual([cents(copperline.grossPercent), cents(copperline.payoutChange), cents(copperline.payoutPercent)], [-19.43, -602, -5.68]);
  assert.deepEqual(result.rows.filter((item) => item.status === "new").map((item) => item.partner), ["Fennel Yard Guides", "Wren Hollow Journal", "Dapple Court Reviews", "Bramble Quay Deals"]);
  assert.deepEqual(result.rows.filter((item) => item.status === "dropped").map((item) => [item.partner, item.previousGross, item.previousPayout]), [["Osprey Lane Digest", 2750, 783.75]]);
});

test("the sample last period carries the held balances the sample file brings in", () => {
  const file = parse(lastPeriod);
  const at = (name) => file.headers.indexOf(name);
  const carried = Object.fromEntries(file.rows.map((row) => [row[at("Partner")], Number(row[at("Balance to carry forward")])]).filter((pair) => pair[1] !== 0));
  assert.deepEqual(carried, { "Vireo Wellness Notes": 18.5, "Marlowe Street Picks": 12 });
});
