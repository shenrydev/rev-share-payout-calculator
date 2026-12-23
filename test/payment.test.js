// Payment holds and withholding: the two steps after the threshold.
const test = require("node:test");
const assert = require("node:assert/strict");
const { calculate, validateDeal, rowDeal, readHold, groupRows, batch, statement } = require("../payout.js");

const deal = { model: "flat", rate: 30, deductions: 5, guarantee: 0, cap: null, threshold: 50 };
const cents = (value) => Math.round(value * 100) / 100;
const picked = (result) => [result.payout, result.payable, result.held, result.carry, result.withheld, result.paid].map(cents);

test("a hold stops a payment and carries the whole amount forward", () => {
  const free = calculate(deal, 1000, 0);
  assert.deepEqual(picked(free), [285, 285, 0, 0, 0, 285]);
  assert.equal(free.onHold, false);
  const held = calculate(deal, 1000, 0, { hold: true });
  assert.deepEqual(picked(held), [285, 0, 285, 285, 0, 0]);
  assert.equal(held.onHold, true);
  // The payout itself, what you keep, and the rate do not move.
  assert.equal(held.keep, free.keep);
  assert.equal(held.effectiveRate, free.effectiveRate);
});

test("a hold carries a balance that came in as well, and held is this period's part", () => {
  const result = calculate(deal, 1000, 20, { hold: true });
  assert.deepEqual(picked(result), [285, 0, 285, 305, 0, 0]);
  // A negative balance still comes off before the rest is carried.
  const less = calculate(deal, 1000, -85, { hold: true });
  assert.deepEqual(picked(less), [285, 0, 200, 200, 0, 0]);
});

test("a hold changes nothing when nothing would have been paid", () => {
  for (const [gross, balance, adjust] of [[100, 0, 0], [0, 0, 0], [1000, -500, 0], [1000, 0, -400]]) {
    const plain = calculate(deal, gross, balance, { adjust });
    const marked = calculate(deal, gross, balance, { adjust, hold: true });
    assert.equal(marked.onHold, false);
    assert.deepEqual(marked, plain);
  }
});

test("withholding is a percent of what is paid now", () => {
  const result = calculate(Object.assign({}, deal, { withholding: 10 }), 1000, 0);
  assert.deepEqual(picked(result), [285, 285, 0, 0, 28.5, 256.5]);
  assert.equal(result.withholdingRate, 10);
  // A balance paid out with this period's payout is withheld on too.
  const withBalance = calculate(Object.assign({}, deal, { withholding: 10 }), 1000, 15);
  assert.deepEqual(picked(withBalance), [285, 300, 0, 0, 30, 270]);
  // The payout, what you keep, and the effective rate are before withholding.
  const none = calculate(deal, 1000, 0);
  assert.equal(result.payout, none.payout);
  assert.equal(result.keep, none.keep);
  assert.equal(result.effectiveRate, none.effectiveRate);
});

test("nothing is withheld from an amount that is not paid", () => {
  const terms = Object.assign({}, deal, { withholding: 25 });
  // Under the threshold: carried whole, to meet withholding when it is paid.
  assert.deepEqual(picked(calculate(terms, 100, 0)), [28.5, 0, 28.5, 28.5, 0, 0]);
  // Below zero.
  assert.deepEqual(picked(calculate(terms, 1000, 0, { adjust: -400 })), [-115, 0, 0, -115, 0, 0]);
  // On hold.
  assert.deepEqual(picked(calculate(terms, 1000, 0, { hold: true })), [285, 0, 285, 285, 0, 0]);
  // Next period the carried 28.5 is paid with new revenue and withheld on then.
  assert.deepEqual(picked(calculate(terms, 100, 28.5)), [28.5, 57, 0, 0, 14.25, 42.75]);
});

test("withholding comes after the guarantee and the cap, and never changes them", () => {
  const capped = calculate(Object.assign({}, deal, { cap: 200, withholding: 30 }), 1000, 0);
  assert.deepEqual(picked(capped), [200, 200, 0, 0, 60, 140]);
  const raised = calculate(Object.assign({}, deal, { guarantee: 500, withholding: 30 }), 1000, 0);
  assert.deepEqual(picked(raised), [500, 500, 0, 0, 150, 350]);
  // 0% and 100% are both allowed.
  assert.deepEqual(picked(calculate(Object.assign({}, deal, { withholding: 0 }), 1000, 0)), [285, 285, 0, 0, 0, 285]);
  assert.deepEqual(picked(calculate(Object.assign({}, deal, { withholding: 100 }), 1000, 0)), [285, 285, 0, 0, 285, 0]);
});

test("the withheld amount and the paid amount always add up to what was due", () => {
  for (const rate of [0.5, 7.25, 15, 33.333, 99.9]) {
    for (const gross of [51.37, 1234.56, 98765.43]) {
      const result = calculate(Object.assign({}, deal, { withholding: rate }), gross, 3.33);
      assert.ok(Math.abs(result.withheld + result.paid - result.payable) < 1e-9);
      assert.ok(result.withheld >= 0 && result.paid >= 0);
    }
  }
});

test("a deal may leave withholding out, and a rate outside 0 to 100 is refused", () => {
  assert.equal(validateDeal(deal).ok, true);
  assert.equal(validateDeal(Object.assign({}, deal, { withholding: 0 })).ok, true);
  assert.equal(validateDeal(Object.assign({}, deal, { withholding: 100 })).ok, true);
  assert.deepEqual(validateDeal(Object.assign({}, deal, { withholding: 101 })).errors, { withholding: "Withholding must be between 0 and 100." });
  assert.deepEqual(validateDeal(Object.assign({}, deal, { withholding: -1 })).errors, { withholding: "Withholding must be between 0 and 100." });
  assert.deepEqual(validateDeal(Object.assign({}, deal, { withholding: NaN })).errors, { withholding: "Enter a number for Withholding." });
});

test("a hold cell is yes or no, in any letter case, and blank means no", () => {
  for (const cell of ["yes", "Yes", " YES ", "y", "true", "TRUE", "1", "hold", "On Hold"]) assert.deepEqual(readHold(cell), { value: true }, cell);
  for (const cell of ["no", "No", "n", "false", "0"]) assert.deepEqual(readHold(cell), { value: false }, cell);
  for (const cell of ["", "   ", null, undefined]) assert.deepEqual(readHold(cell), { blank: true });
  for (const cell of ["maybe", "yes please", "2", "-", "x", "held until March"]) assert.deepEqual(readHold(cell), { error: "the hold mark is not yes or no" }, cell);
});

test("a row reads its own withholding rate and hold mark, and blank uses the page", () => {
  const page = Object.assign({}, deal, { withholding: 10 });
  const blank = rowDeal(page, { withholding: "", hold: "" });
  assert.equal(blank.deal, page);
  assert.equal(blank.hold, false);
  const own = rowDeal(page, { withholding: "24%", hold: "yes" });
  assert.equal(own.deal.withholding, 24);
  assert.deepEqual(own.fromFile, ["withholding"]);
  assert.equal(own.hold, true);
  assert.equal(page.withholding, 10);
  // A file can say none for one partner when the page has a default.
  assert.equal(rowDeal(page, { withholding: "0" }).deal.withholding, 0);
  assert.equal(rowDeal(deal, { hold: "no" }).hold, false);
});

test("a withholding or hold cell that cannot be used skips the row and says why", () => {
  const reasons = (terms) => rowDeal(deal, terms).errors;
  assert.deepEqual(reasons({ withholding: "abc" }), ["the withholding rate is not a number"]);
  assert.deepEqual(reasons({ withholding: "-5" }), ["the withholding rate is negative"]);
  assert.deepEqual(reasons({ withholding: "140" }), ["the withholding rate is over 100%"]);
  assert.deepEqual(reasons({ withholding: "0.3" }), ["the withholding rate is 0.3, which could be a fraction. Write 35 for 35%, or 0.3% if you mean under 1%"]);
  assert.deepEqual(reasons({ hold: "soon" }), ["the hold mark is not yes or no"]);
  const result = batch(deal, [{ partner: "A", gross: 1000, terms: { hold: "soon" } }, { partner: "B", gross: 1000, terms: { withholding: "0.3%" } }]);
  assert.deepEqual(result.problems, [{ index: 0, partner: "A", reason: "the hold mark is not yes or no" }]);
  assert.equal(cents(result.rows[0].result.withheld), 0.86);
});

test("rows added up share one hold mark and one withholding rate, and rows that disagree are skipped", () => {
  const rows = [
    { partner: "A", gross: 600, terms: { withholding: "10", hold: "" } },
    { partner: "a ", gross: 400, terms: { withholding: "10%", hold: "yes" } },
    { partner: "B", gross: 600, terms: { withholding: "10" } },
    { partner: "B", gross: 400, terms: { withholding: "15" } },
    { partner: "C", gross: 600, terms: { hold: "yes" } },
    { partner: "C", gross: 400, terms: { hold: "no" } },
    { partner: "D", gross: 1000, terms: { withholding: "10" } },
  ];
  const groups = groupRows(rows);
  assert.deepEqual(groups.map((group) => group.reasons), [[], ["its rows have different withholding rates"], ["its rows have different hold marks"], []]);
  const result = batch(deal, rows, { combine: true });
  assert.deepEqual(result.rows.map((row) => [row.partner, row.hold, row.result.onHold, cents(row.result.carry), cents(row.result.withheld), cents(row.result.paid)]), [
    ["A", true, true, 285, 0, 0],
    ["D", false, false, 0, 28.5, 256.5],
  ]);
  assert.deepEqual(result.problems.map((problem) => problem.reason), ["its rows have different withholding rates", "its rows have different hold marks"]);
});

test("a batch adds up what holds stopped and what withholding held back, next to the old totals", () => {
  const page = Object.assign({}, deal, { withholding: 10 });
  const result = batch(page, [
    { partner: "Paid", gross: 1000 },
    { partner: "On hold", gross: 2000, terms: { hold: "yes" } },
    { partner: "Small", gross: 100 },
    { partner: "No rate", gross: 1000, terms: { withholding: "0%" } },
    { partner: "Below zero", gross: 1000, adjust: -400 },
  ]);
  assert.deepEqual(result.payment, { onHold: 570, holdPartners: 1, withheld: 28.5, withheldPartners: 1, paid: 541.5, rated: 4 });
  // The totals keep the names and meanings they had. A hold shows up in
  // carry and heldPartners, and payable is before withholding.
  assert.deepEqual(Object.keys(result.totals), ["gross", "net", "payout", "balance", "payable", "held", "carry", "keep", "partners", "heldPartners", "clawbacks", "clawbackPartners", "owedIn", "owed", "owedPartners"]);
  assert.equal(result.totals.payable, 570);
  assert.equal(cents(result.totals.carry), 598.5);
  assert.equal(result.totals.heldPartners, 2);
  assert.ok(Math.abs(result.payment.paid + result.payment.withheld - result.totals.payable) < 1e-9);
  // With no rate and no hold, the new totals are all zero apart from paid.
  const plain = batch(deal, [{ partner: "Paid", gross: 1000 }]);
  assert.deepEqual(plain.payment, { onHold: 0, holdPartners: 0, withheld: 0, withheldPartners: 0, paid: 285, rated: 0 });
});

test("a statement shows withholding as its own line, and only when there is a rate", () => {
  const kinds = (row) => statement(row).lines.map((line) => [line.kind, cents(line.amount)]);
  const plain = batch(deal, [{ partner: "A", gross: 1000 }]).rows[0];
  assert.deepEqual(kinds(plain), [["gross", 1000], ["deductions", -50], ["net", 950], ["band", 285], ["payout", 285], ["balance", 0], ["payable", 285], ["carry", 0]]);
  assert.deepEqual(statement(plain).terms.map((term) => term.name), ["rate", "deductions", "guarantee", "cap", "threshold", "balance"]);

  const rated = batch(deal, [{ partner: "A", gross: 1000, terms: { withholding: "10%" } }]).rows[0];
  assert.deepEqual(kinds(rated).slice(-4), [["payable", 285], ["withholding", -28.5], ["paid", 256.5], ["carry", 0]]);
  assert.equal(statement(rated).lines.find((line) => line.kind === "withholding").rate, 10);
  assert.deepEqual(statement(rated).terms.slice(-1), [{ name: "withholding", value: 10, fromFile: true }]);

  // Held under the threshold: the lines are there and both are zero.
  const small = batch(Object.assign({}, deal, { withholding: 10 }), [{ partner: "A", gross: 100 }]).rows[0];
  assert.deepEqual(kinds(small).slice(-4), [["payable", 0], ["withholding", 0], ["paid", 0], ["carry", 28.5]]);
  assert.deepEqual(statement(small).terms.slice(-1), [{ name: "withholding", value: 10, fromFile: false }]);
  // A file that says 0% for one partner names it in the terms and adds no lines.
  const zero = batch(Object.assign({}, deal, { withholding: 10 }), [{ partner: "A", gross: 1000, terms: { withholding: "0" } }]).rows[0];
  assert.deepEqual(kinds(zero).slice(-2), [["payable", 285], ["carry", 0]]);
  assert.deepEqual(statement(zero).terms.slice(-1), [{ name: "withholding", value: 0, fromFile: true }]);
});

test("a statement says when a hold stopped the payment", () => {
  const row = batch(deal, [{ partner: "A", gross: 1000, terms: { hold: "yes" } }]).rows[0];
  const lines = statement(row).lines;
  const payable = lines.find((line) => line.kind === "payable");
  assert.deepEqual([payable.amount, payable.onHold, payable.isHeld, payable.total], [0, true, true, 285]);
  assert.equal(lines[lines.length - 1].amount, 285);
  assert.deepEqual(statement(row).terms.slice(-1), [{ name: "hold", value: true, fromFile: true }]);
  // A hold on a partner already under the threshold is named in the terms,
  // and the line says the threshold held it.
  const small = batch(deal, [{ partner: "A", gross: 100, terms: { hold: "yes" } }]).rows[0];
  assert.equal(statement(small).lines.find((line) => line.kind === "payable").onHold, false);
  assert.deepEqual(statement(small).terms.slice(-1), [{ name: "hold", value: true, fromFile: true }]);
});

// ---- Fix from the code review ----

test("the amounts shown for withholding always add up to the cent", () => {
  const { afterWithholding } = require("../payout.js");
  const terms = { model: "flat", rate: 35, deductions: 0, guarantee: 0, cap: null, threshold: 0, withholding: 30 };
  const shown = (value) => Math.round(value * 100);
  let checked = 0;
  for (let pennies = 10000; pennies < 110000; pennies += 7) {
    const result = calculate(terms, pennies / 100, 0);
    assert.equal(shown(result.withheld) + shown(afterWithholding(result.payable, result.withheld)), shown(result.payable), String(pennies));
    checked++;
  }
  assert.ok(checked > 14000);
  // The case from the review: 285.76 at 35% with 30% withheld.
  const one = calculate(terms, 285.76, 0);
  assert.equal(shown(one.payable), 10002);
  assert.equal(shown(one.withheld), 3000);
  assert.equal(afterWithholding(one.payable, one.withheld), 70.02);
});
