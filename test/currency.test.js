// A currency per partner: rates are typed by the user, amounts are converted
// before anything is added up, and a row with no rate is skipped.
const test = require("node:test");
const assert = require("node:assert/strict");
const { batch, statement, readCurrency, currencyCodes, MAX_RATE } = require("../payout.js");

const flat = (extra) => Object.assign({ model: "flat", rate: 30, deductions: 5, guarantee: 0, cap: null, threshold: 50 }, extra);
const cents = (value) => Math.round(value * 100) / 100;
const near = (actual, expected) => assert.ok(Math.abs(actual - expected) < 1e-6, `${actual} is not ${expected}`);

test("a currency cell is a three-letter code, in any letter case, or blank", () => {
  assert.deepEqual(readCurrency("EUR"), { code: "EUR" });
  assert.deepEqual(readCurrency(" eur "), { code: "EUR" });
  assert.deepEqual(readCurrency(""), { blank: true });
  assert.deepEqual(readCurrency("   "), { blank: true });
  assert.deepEqual(readCurrency(undefined), { blank: true });
  for (const cell of ["EURO", "EU", "E1R", "€", "US$", "U S D", "EUR,GBP", "=EU", "ÉUR"]) {
    assert.deepEqual(readCurrency(cell), { error: "the currency is not a three-letter code" }, cell);
  }
});

test("the codes that need a rate are listed once, in order, without the reporting currency", () => {
  const rows = [{ currency: "gbp" }, { currency: "EUR" }, { currency: "" }, { currency: "USD" }, { currency: "Eur" }, { currency: "nonsense" }, {}];
  assert.deepEqual(currencyCodes(rows, "USD"), ["EUR", "GBP"]);
  assert.deepEqual(currencyCodes(rows, "usd"), ["EUR", "GBP"]);
  assert.deepEqual(currencyCodes(rows, "EUR"), ["GBP", "USD"]);
  // With no usable reporting code, every code needs a rate.
  assert.deepEqual(currencyCodes(rows, ""), ["EUR", "GBP", "USD"]);
  assert.deepEqual(currencyCodes(rows, "dollars"), ["EUR", "GBP", "USD"]);
});

test("revenue is converted at the typed rate before the share, and blank means the reporting currency", () => {
  const result = batch(
    flat(),
    [
      { partner: "Kelp Shore Test", gross: 1000, currency: "EUR" },
      { partner: "Larch Field Test", gross: 1000, currency: "" },
      { partner: "Moss Quay Test", gross: 1000, currency: "usd" },
      { partner: "Nettle Row Test", gross: 1000 },
    ],
    { rates: { EUR: 1.1 }, reporting: "USD" },
  );
  assert.equal(result.skipped, 0);
  assert.deepEqual(result.rows.map((row) => cents(row.result.gross)), [1100, 1000, 1000, 1000]);
  assert.deepEqual(result.rows.map((row) => cents(row.result.payout)), [313.5, 285, 285, 285]);
  near(result.totals.gross, 4100);
  near(result.totals.payout, 1168.5);
  const [kelp, larch] = result.rows;
  assert.deepEqual(kelp.currencies.map((entry) => [entry.code, entry.rate, entry.gross]), [["EUR", 1.1, 1000]]);
  near(kelp.currencies[0].converted, 1100);
  assert.deepEqual(larch.currencies, [{ code: "", rate: 1, gross: 1000, adjust: 0, converted: 1000, convertedAdjust: 0 }]);
});

test("a row whose currency has no rate is skipped with the reason and never guessed", () => {
  const rows = [
    { partner: "Oak Dene Test", gross: 1000, currency: "EUR" },
    { partner: "Pine Moor Test", gross: 1000, currency: "GBP" },
    { partner: "Quince Yard Test", gross: 1000, currency: "JPY" },
    { partner: "Rowan Edge Test", gross: 1000, currency: "CHF" },
    { partner: "Sedge Fen Test", gross: 1000, currency: "CAD" },
    { partner: "Teasel Way Test", gross: 1000, currency: "AUD" },
    { partner: "Umber Hill Test", gross: 1000, currency: "euros" },
    { partner: "Vetch Lane Test", gross: 1000 },
  ];
  // Rates that are missing, zero, negative, not a number, or absurd are all "no rate".
  const result = batch(flat(), rows, { rates: { GBP: 0, JPY: -1, CHF: NaN, CAD: "1.4", AUD: MAX_RATE * 2 }, reporting: "USD" });
  assert.deepEqual(result.rows.map((row) => row.partner), ["Vetch Lane Test"]);
  assert.deepEqual(
    result.problems.map((problem) => problem.reason),
    [
      "no rate was entered for EUR",
      "no rate was entered for GBP",
      "no rate was entered for JPY",
      "no rate was entered for CHF",
      "no rate was entered for CAD",
      "no rate was entered for AUD",
      "the currency is not a three-letter code",
    ],
  );
  near(result.totals.gross, 1000);
  // With no rates at all, nothing in another currency is paid.
  const none = batch(flat(), rows);
  assert.deepEqual(none.rows.map((row) => row.partner), ["Vetch Lane Test"]);
  // With no reporting code, even a USD row needs a rate.
  const strict = batch(flat(), [{ partner: "Wold Gate Test", gross: 10, currency: "USD" }], { rates: {} });
  assert.equal(strict.problems[0].reason, "no rate was entered for USD");
  // A rate is only ever read from the rates given, not from anything inherited.
  const inherited = batch(flat(), [{ partner: "Yarrow End Test", gross: 10, currency: "EUR" }], { rates: Object.create({ EUR: 2 }) });
  assert.equal(inherited.problems[0].reason, "no rate was entered for EUR");
});

test("the adjustment is in the row's currency and is converted with the revenue", () => {
  const [row] = batch(flat({ threshold: 0 }), [{ partner: "Alder Row Test", gross: 1000, adjust: -100, currency: "GBP" }], { rates: { GBP: 1.25 }, reporting: "USD" }).rows;
  near(row.result.gross, 1250);
  near(row.result.adjust, -125);
  near(row.result.payout, 1250 * 0.95 * 0.3 - 125);
  const adjust = statement(row).lines.find((line) => line.kind === "adjust");
  assert.deepEqual(adjust.parts, [{ code: "GBP", rate: 1.25, original: -100 }]);
});

test("terms and balances in the file stay in the reporting currency", () => {
  const [row] = batch(
    flat(),
    [{ partner: "Birch Lane Test", gross: 100, currency: "EUR", terms: { guarantee: "500", cap: "600", threshold: "1000", balance: "20" } }],
    { rates: { EUR: 2 }, reporting: "USD" },
  ).rows;
  assert.equal(row.deal.guarantee, 500);
  assert.equal(row.deal.cap, 600);
  assert.equal(row.deal.threshold, 1000);
  assert.equal(row.result.balance, 20);
  assert.equal(row.result.payout, 500);
  assert.equal(row.result.carry, 520);
});

test("rows in different currencies are converted one by one before they are added up", () => {
  const rows = [
    { partner: "Cedar Gate Test", gross: 100, currency: "EUR" },
    { partner: "Cedar Gate Test", gross: 200, currency: "GBP" },
    { partner: "cedar gate test", gross: 50 },
    { partner: "Cedar Gate Test", gross: -40, currency: "EUR", adjust: -10 },
    { partner: "Dune Path Test", gross: 100, currency: "EUR" },
    { partner: "Dune Path Test", gross: 100, currency: "SEK" },
  ];
  const result = batch(flat({ threshold: 0 }), rows, { combine: true, rates: { EUR: 1.1, GBP: 1.25 }, reporting: "USD" });
  const [cedar] = result.rows;
  // 100 x 1.1 + 200 x 1.25 + 50 - 40 x 1.1
  near(cedar.result.gross, 366);
  near(cedar.result.refunds, -44);
  near(cedar.result.adjust, -11);
  assert.deepEqual(
    cedar.currencies.map((entry) => [entry.code, entry.rate, entry.gross, cents(entry.converted), entry.adjust]),
    [
      ["EUR", 1.1, 60, 66, -10],
      ["GBP", 1.25, 200, 250, 0],
      ["", 1, 50, 50, 0],
    ],
  );
  // One row with no rate skips the whole partner. Paying on part of the revenue would underpay.
  assert.deepEqual(result.problems, [{ index: 4, partner: "Dune Path Test", reason: "no rate was entered for SEK", count: 2 }]);
  const lines = statement(cedar).lines;
  assert.deepEqual(
    lines.filter((line) => line.kind === "original").map((line) => [line.code, line.original, cents(line.amount)]),
    [
      ["EUR", 60, 66],
      ["GBP", 200, 250],
      ["", 50, 50],
    ],
  );
  // The lines for each currency add up to the gross revenue.
  near(lines.filter((line) => line.kind === "original").reduce((total, line) => total + line.amount, 0), cedar.result.gross);
});

test("the statement shows the amount in its own currency and the converted one", () => {
  const result = batch(flat(), [{ partner: "Elm Court Test", gross: 5200, currency: "EUR" }, { partner: "Fir Hill Test", gross: 5200 }], { rates: { EUR: 1.1 }, reporting: "USD" });
  const [first] = statement(result.rows[0]).lines;
  assert.equal(first.kind, "original");
  assert.equal(first.code, "EUR");
  assert.equal(first.original, 5200);
  assert.equal(first.rate, 1.1);
  assert.equal(cents(first.amount), 5720);
  // A partner in the reporting currency has no such line.
  assert.equal(statement(result.rows[1]).lines[0].kind, "gross");
});

// The conversion is one multiplication on the full number. Nothing is rounded
// until an amount is shown or written.
test("rounding: converted amounts are exact to the cent at each step and rounded once at the end", () => {
  const deal = flat({ rate: 12.5, deductions: 3, threshold: 0 });
  const [row] = batch(deal, [{ partner: "Gorse Bank Test", gross: 1234.57, adjust: -9.99, currency: "EUR" }], { rates: { EUR: 1.0837 }, reporting: "USD" }).rows;
  const result = row.result;
  assert.equal(result.gross, 1234.57 * 1.0837);
  assert.equal(cents(result.gross), 1337.9);
  assert.equal(cents(result.deducted), 40.14);
  assert.equal(cents(result.net), 1297.77);
  assert.equal(cents(result.share), 162.22);
  assert.equal(cents(result.adjust), -10.83);
  assert.equal(cents(result.payout), 151.39);
  // Three rows of 0.335 at a rate of 1.5 are 1.5075 together, which rounds to
  // 1.51. Rounding each converted row to the cent first would give 1.50.
  const rows = [1, 2, 3].map(() => ({ partner: "Heath End Test", gross: 0.335, currency: "EUR" }));
  const [added] = batch(flat({ rate: 100, deductions: 0, threshold: 0 }), rows, { combine: true, rates: { EUR: 1.5 }, reporting: "USD" }).rows;
  assert.equal(cents(added.result.gross), 1.51);
  assert.equal(cents(cents(0.335 * 1.5) * 3), 1.5);
  // Totals are sums of the full numbers as well.
  const each = batch(flat({ rate: 100, deductions: 0, threshold: 0 }), rows, { rates: { EUR: 1.5 }, reporting: "USD" });
  assert.equal(cents(each.totals.gross), 1.51);
});

test("a converted amount that is too large is skipped", () => {
  const result = batch(flat(), [{ partner: "Ivy Yard Test", gross: 9e11, currency: "EUR" }], { rates: { EUR: 10 }, reporting: "USD" });
  assert.deepEqual(result.problems.map((problem) => problem.reason), ["the revenue is not a usable amount"]);
});
