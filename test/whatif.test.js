// The what-if: the terms changed by a few plain knobs and set next to the
// payouts as they are. These tests pin what each knob does, that a change is
// never trimmed to fit, that working one out moves nothing, and that only
// applying it changes the payouts.
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { parse, serialize } = require("../csv.js");
const { batch, whatIf, changeDeal, readChange, calculate, parseAmount, formatTiers, MAX_POINTS } = require("../payout.js");
const { batchMarkdown, WHAT_IF_NOTE } = require("../summary.js");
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
const pageDeal = Object.assign({}, tiered, { model: "flat", rate: 30, deductions: 5, threshold: 50 });
const typed = { rates: { EUR: 1.1, GBP: 1.25 }, reporting: "USD" };

// The sample file as the page reads it once its columns are picked.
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

function compare(deal, rows, change, options) {
  const current = batch(deal, rows, options);
  return { current, next: whatIf(deal, rows, options, current, change) };
}

test("points are added to a flat rate and to the rate of every tier", () => {
  assert.equal(changeDeal(flat, { points: 2 }).deal.rate, 32);
  assert.equal(changeDeal(flat, { points: -1.5 }).deal.rate, 28.5);
  // 30 plus 0.1 is not written as 30.099999999999998.
  assert.equal(changeDeal(flat, { points: 0.1 }).deal.rate, 30.1);
  const moved = changeDeal(tiered, { points: 5 }).deal;
  assert.deepEqual(moved.tiers, [{ upTo: 10000, rate: 25 }, { upTo: 50000, rate: 35 }, { upTo: null, rate: 45 }]);
  // The deal that came in is never changed in place.
  assert.equal(flat.rate, 30);
  assert.deepEqual(tiered.tiers.map((tier) => tier.rate), [20, 30, 40]);
  // A tiered deal keeps its unused flat rate, and a flat deal its unused tiers.
  assert.equal(moved.rate, tiered.rate);
});

test("a boundary change moves every tier boundary and leaves a flat rate alone", () => {
  const moved = changeDeal(tiered, { boundary: 10 }).deal;
  assert.equal(formatTiers(moved.tiers, moved.tierMode), "20% to 11000; 30% to 55000; 40% above (marginal)");
  const down = changeDeal(tiered, { boundary: -20 }).deal;
  assert.deepEqual(down.tiers.map((tier) => tier.upTo), [8000, 40000, null]);
  assert.deepEqual(changeDeal(flat, { boundary: 10 }).deal, flat);
  // 38,000 of net revenue: 20% of 11,000 plus 30% of 27,000.
  assert.equal(calculate(moved, 38000).payout, 2200 + 8100);
});

test("a cap takes the place of the cap a deal has, or of none", () => {
  assert.equal(changeDeal(flat, { cap: 5000 }).deal.cap, 5000);
  assert.equal(changeDeal(Object.assign({}, flat, { cap: 25000 }), { cap: 20000 }).deal.cap, 20000);
  // A what-if cap can also be higher than the one in place.
  assert.equal(changeDeal(Object.assign({}, flat, { cap: 100 }), { cap: 900 }).deal.cap, 900);
  assert.equal(changeDeal(flat, { cap: 0 }).deal.cap, 0);
  assert.equal(calculate(changeDeal(flat, { cap: 5000 }).deal, 40000).payout, 5000);
});

test("a change a deal cannot take is refused with fixed words, never trimmed to fit", () => {
  assert.deepEqual(changeDeal(flat, { points: 71 }), { deal: null, errors: ["the share rate with the what-if change is over 100%"] });
  assert.deepEqual(changeDeal(flat, { points: -31 }), { deal: null, errors: ["the share rate with the what-if change is below 0%"] });
  // One tier out of range refuses the whole deal.
  assert.equal(changeDeal(tiered, { points: 61 }).deal, null);
  assert.equal(changeDeal(tiered, { points: -21 }).deal, null);
  assert.equal(changeDeal(tiered, { points: 60 }).deal.tiers[2].rate, 100);
  assert.deepEqual(changeDeal(Object.assign({}, flat, { guarantee: 500 }), { cap: 400 }).errors, ["the what-if cap is lower than the minimum guarantee"]);
  assert.deepEqual(changeDeal(tiered, { boundary: -100 }).errors, ["the tiers cannot be moved by the what-if change"]);
  // Boundaries one cent apart that a change would fold into one are refused.
  const close = Object.assign({}, tiered, { tiers: [{ upTo: 0.01, rate: 10 }, { upTo: 0.02, rate: 20 }, { upTo: null, rate: 30 }] });
  assert.equal(changeDeal(close, { boundary: -60 }).deal, null);
  assert.equal(changeDeal(Object.assign({}, tiered, { tiers: [{ upTo: 9e11, rate: 10 }, { upTo: null, rate: 30 }] }), { boundary: 900 }).deal, null);
  for (const cap of [-1, 1e13]) assert.equal(changeDeal(flat, { cap }).deal, null);
  // Values that are not numbers are no change at all.
  assert.deepEqual(changeDeal(flat, { points: NaN, boundary: Infinity, cap: "5" }).deal, flat);
  assert.deepEqual(changeDeal(flat, null).deal, flat);
});

test("the three fields are read strictly, and a blank or a zero is no change", () => {
  assert.deepEqual(readChange({ points: "", boundary: "", cap: "" }), { change: null, errors: {}, blank: true });
  assert.deepEqual(readChange({ points: "0", boundary: "0%" }), { change: null, errors: {}, blank: true });
  assert.deepEqual(readChange(undefined), { change: null, errors: {}, blank: true });
  assert.deepEqual(readChange({ points: " +2 ", boundary: "-20%", cap: "$20,000" }).change, { points: 2, boundary: -20, cap: 20000 });
  assert.deepEqual(readChange({ points: "-1.5" }).change, { points: -1.5 });
  assert.deepEqual(readChange({ points: "0.5" }).change, { points: 0.5 });
  // A cap of zero is a real cap, not a blank.
  assert.deepEqual(readChange({ cap: "0" }).change, { cap: 0 });
  assert.equal(readChange({ points: String(MAX_POINTS) }).change.points, MAX_POINTS);
  assert.ok(readChange({ points: String(MAX_POINTS + 1) }).errors.points);
  assert.ok(readChange({ boundary: "-100" }).errors.boundary);
  assert.ok(readChange({ boundary: "0.1" }).errors.boundary);
  assert.ok(readChange({ boundary: "1001" }).errors.boundary);
  assert.ok(readChange({ cap: "-5" }).errors.cap);
  assert.ok(readChange({ cap: "1e13" }).errors.cap);
  assert.ok(readChange({ cap: "9999999999999" }).errors.cap);
  // One bad field means no what-if at all, even when the others are fine.
  const mixed = readChange({ points: "2", cap: "lots" });
  assert.equal(mixed.change, null);
  assert.equal(mixed.blank, false);
  assert.deepEqual(Object.keys(mixed.errors), ["cap"]);
});

test("hostile text in a what-if field is never used or repeated", () => {
  const hostile = ['=HYPERLINK("x")', "+1+1", "-2+3", "@SUM(A1)", "<script>alert(1)</script>", "2<b>", "2\n=1+1", "__proto__", "constructor", "2; =1+1", "1e5", "0x10", "++2", "2 pts"];
  for (const cell of hostile) {
    for (const name of ["points", "boundary", "cap"]) {
      const out = readChange({ [name]: cell });
      assert.equal(out.change, null, name + " took " + JSON.stringify(cell));
      assert.deepEqual(Object.keys(out.errors), [name]);
      assert.doesNotMatch(out.errors[name], /[=+@<>()_;]|script|HYPERLINK|SUM|proto|constructor/);
    }
  }
});

test("each partner's own terms are changed, the ones from the file included", () => {
  const rows = [
    { partner: "Page deal", gross: 10000 },
    { partner: "Own rate", gross: 10000, terms: { rate: "40%" } },
    { partner: "Own tiers", gross: 60000, terms: { tiers: "20% to 10000; 30% to 50000; 40% above", deductions: "0" } },
    { partner: "Own cap", gross: 100000, terms: { cap: "$20,000" } },
  ];
  const { next } = compare(flat, rows, { points: 2, boundary: 10, cap: 15000 });
  const by = (name) => next.rows.find((row) => row.partner === name);
  assert.equal(by("Page deal").nextDeal.rate, 32);
  assert.equal(cents(by("Page deal").next.payout), 3040);
  assert.equal(by("Own rate").nextDeal.rate, 42);
  assert.equal(cents(by("Own rate").next.payout), 3990);
  // 22% of 11,000, 32% of 44,000, 42% of 5,000 is 18,600: over the cap.
  assert.equal(formatTiers(by("Own tiers").nextDeal.tiers, "marginal"), "22% to 11000; 32% to 55000; 42% above (marginal)");
  assert.equal(by("Own tiers").next.payout, 15000);
  assert.equal(by("Own cap").current.payout, 20000);
  assert.equal(by("Own cap").next.payout, 15000);
  assert.equal(next.moved, 4);
  // The terms on the current side are the ones the payouts used.
  assert.equal(by("Own rate").deal.rate, 40);
  assert.equal(by("Own cap").deal.cap, 20000);
});

test("nothing but the terms moves: revenue, refunds, adjustments, balances, holds, and withholding stay", () => {
  const rows = [
    { partner: "Held", gross: 100, terms: { balance: "15" } },
    { partner: "Clawback", gross: 1000, adjust: -100 },
    { partner: "Refund", gross: -200 },
    { partner: "On hold", gross: 1000, terms: { hold: "yes" } },
    { partner: "Withheld", gross: 1000, terms: { withholding: "10%" } },
    { partner: "Owes", gross: 1000, terms: { balance: "-200" } },
  ];
  const { next } = compare(flat, rows, { points: 10 });
  const by = (name) => next.rows.find((row) => row.partner === name);
  for (const row of next.rows) {
    assert.equal(row.next.gross, row.current.gross);
    assert.equal(row.next.balance, row.current.balance);
    assert.equal(row.next.adjust, row.current.adjust);
    assert.equal(row.next.withholdingRate, row.current.withholdingRate);
  }
  // 28.50 plus 15 was held under 50. 38 plus 15 is paid.
  assert.equal(by("Held").current.payable, 0);
  assert.equal(cents(by("Held").next.payable), 53);
  assert.equal(cents(by("Clawback").next.payout), 280);
  // A refund is clawed back at the changed rate too.
  assert.equal(cents(by("Refund").next.payout), -76);
  assert.equal(by("On hold").next.onHold, true);
  assert.equal(by("On hold").next.payable, 0);
  assert.equal(cents(by("On hold").next.carry), 380);
  assert.equal(cents(by("Withheld").next.withheld), 38);
  assert.equal(cents(by("Owes").next.payable), 180);
});

test("a partner whose terms cannot take the change has no what-if and is left out of both sides", () => {
  const rows = [
    { partner: "Fine", gross: 1000 },
    { partner: "High rate", gross: 1000, terms: { rate: "95%" } },
    { partner: "Guaranteed", gross: 1000, terms: { guarantee: "500" } },
    { partner: "Skipped already", gross: NaN },
  ];
  const { current, next } = compare(flat, rows, { points: 10, cap: 400 });
  assert.equal(current.rows.length, 3);
  assert.equal(next.totals.partners, 1);
  assert.equal(next.left, 2);
  assert.deepEqual(next.problems, [
    { index: 1, partner: "High rate", reason: "the share rate with the what-if change is over 100%" },
    { index: 2, partner: "Guaranteed", reason: "the what-if cap is lower than the minimum guarantee" },
  ]);
  // Both sides add up the one partner that could be compared.
  assert.deepEqual(rounded(next.totals.current), { payout: 285, keep: 665, payable: 285, carry: 0 });
  assert.deepEqual(rounded(next.totals.next), { payout: 380, keep: 570, payable: 380, carry: 0 });
});

test("when rows are added up the change is made once per partner", () => {
  const rows = [
    { partner: "Fennel Yard", gross: 90 },
    { partner: "fennel yard ", gross: 110 },
    { partner: "Other", gross: 1000 },
  ];
  const { next } = compare(flat, rows, { points: 5 }, { combine: true });
  assert.equal(next.totals.partners, 2);
  assert.equal(cents(next.rows[0].current.payout), 57);
  assert.equal(cents(next.rows[0].next.payout), 66.5);
});

test("working out a what-if changes nothing about the payouts", () => {
  const rows = sampleRows();
  const before = JSON.stringify(batch(pageDeal, rows, typed));
  const frozen = JSON.stringify(rows);
  const current = batch(pageDeal, rows, typed);
  whatIf(pageDeal, rows, typed, current, { points: 2, boundary: 10, cap: 20000 });
  assert.equal(JSON.stringify(current), before);
  assert.equal(JSON.stringify(rows), frozen);
  assert.equal(JSON.stringify(batch(pageDeal, rows, typed)), before);
  // No changes, or an empty list of them, is the batch as it always was.
  assert.equal(JSON.stringify(batch(pageDeal, rows, Object.assign({ changes: [] }, typed))), before);
});

test("applying a what-if gives the payouts the what-if showed, and a second one goes on top", () => {
  const rows = sampleRows();
  const change = { points: 2, cap: 20000 };
  const { current, next } = compare(pageDeal, rows, change, typed);
  const applied = batch(pageDeal, rows, Object.assign({ changes: [change] }, typed));
  assert.equal(applied.rows.length, current.rows.length);
  assert.equal(cents(applied.totals.payout), cents(next.totals.next.payout));
  assert.equal(cents(applied.totals.payable), cents(next.totals.next.payable));
  applied.rows.forEach((row, index) => assert.equal(row.result.payout, next.rows[index].next.payout));
  // The terms a statement or a download shows are the changed ones.
  assert.equal(applied.rows.find((row) => row.partner === "Northgate Deals").deal.rate, 32);
  assert.equal(applied.rows.find((row) => row.partner === "Harbor Pine Media").deal.cap, 20000);
  // A second what-if is worked out on top of the applied one.
  const options = Object.assign({ changes: [change] }, typed);
  const second = whatIf(pageDeal, rows, options, applied, { points: -2 });
  assert.equal(second.rows.find((row) => row.partner === "Northgate Deals").nextDeal.rate, 30);
  assert.equal(second.rows.find((row) => row.partner === "Harbor Pine Media").nextDeal.cap, 20000);
  // A partner that cannot take an applied change is skipped and says why.
  const skipped = batch(pageDeal, rows, Object.assign({ changes: [{ points: 61 }] }, typed));
  assert.deepEqual(
    skipped.problems.filter((problem) => /what-if/.test(problem.reason)).map((problem) => problem.partner),
    ["Copperline Creators", "Sable Creek Studio"],
  );
});

test("the sample file gives the what-if the README states", () => {
  const { next } = compare(pageDeal, sampleRows(), { points: 2, cap: 20000 }, typed);
  assert.equal(next.totals.partners, 19);
  assert.equal(next.moved, 16);
  assert.equal(next.left, 0);
  assert.deepEqual(rounded(next.totals.current), { payout: 99971.29, keep: 220663.68, payable: 98932.94, carry: 1068.85 });
  assert.deepEqual(rounded(next.totals.next), { payout: 99344.91, keep: 221290.06, payable: 98222.77, carry: 1152.64 });
  assert.equal(cents(next.totals.next.payout - next.totals.current.payout), -626.38);
  const by = (name) => next.rows.find((row) => row.partner === name);
  assert.equal(by("Harbor Pine Media").next.payout, 20000);
  assert.equal(cents(by("Northgate Deals").next.payout - by("Northgate Deals").current.payout), 1173.26);
  // At its guarantee on both sides.
  assert.equal(by("Copperline Creators").next.payout, 10000);
  assert.equal(cents(by("Sable Creek Studio").next.payout), 17381.4);
  // Each knob on its own.
  assert.equal(cents(compare(pageDeal, sampleRows(), { points: 2 }, typed).next.totals.next.payout), 104344.91);
  assert.equal(cents(compare(pageDeal, sampleRows(), { cap: 20000 }, typed).next.totals.next.payout), 94971.29);
  const moved = compare(pageDeal, sampleRows(), { boundary: 10 }, typed).next;
  assert.equal(moved.moved, 1);
  assert.equal(cents(moved.totals.next.payout), 99371.29);
  assert.equal(cents(moved.rows.find((row) => row.partner === "Sable Creek Studio").next.payout), 15668);
});

// Formatters that show every amount to the cent, so a test can read it back.
const format = {
  money: (value) => (value < 0 ? "-$" : "$") + Math.abs(value).toFixed(2),
  percent: (value) => String(Math.round(value * 10) / 10) + "%",
  count: (number) => String(number),
  terms: (deal) => deal.rate + "% share",
  status: (result) => (result.payable > 0 ? "Pay" : "Nothing to pay"),
};

test("the Markdown summary sets the what-if next to the totals and says it is not applied", () => {
  const rows = sampleRows();
  const current = batch(pageDeal, rows, typed);
  const result = whatIf(pageDeal, rows, typed, current, { points: 2, cap: 20000 });
  const text = batchMarkdown({ deal: pageDeal, batch: current, fileName: sample.name, whatIf: { result, words: "every share rate +2 points, a $20,000 cap for every partner" } }, format);
  assert.ok(text.includes("### What-if\n\n" + WHAT_IF_NOTE + "\n"));
  assert.match(WHAT_IF_NOTE, /^A what-if\. It is not applied/);
  assert.ok(text.includes("- **Change:** every share rate +2 points, a $20,000 cap for every partner"));
  assert.ok(text.includes("- **Partners compared:** 19, 16 with another payout"));
  assert.ok(text.includes("|  | As it is | What-if | Difference |"));
  assert.ok(text.includes("| Total payout | $99971.29 | $99344.91 | -$626.38 |"));
  assert.ok(text.includes("| You keep | $220663.68 | $221290.06 | +$626.38 |"));
  assert.ok(text.includes("| Paid now | $98932.94 | $98222.77 | -$710.17 |"));
  assert.ok(text.includes("| Partner | Gross revenue | Payout | Status | Paid now | Withheld | Paid after withholding | Payout, what-if | Difference, what-if |"));
  assert.ok(text.includes("| Harbor Pine Media | $84200.00 | $25000.00 | Pay | $25000.00 | $0.00 | $25000.00 | $20000.00 | -$5000.00 |"));
  // The totals above the what-if are still the payouts as they are.
  assert.ok(text.includes("- **Total payout:** $99971.29"));
  assert.doesNotMatch(text, /What-if applied/);
});

test("with no what-if the Markdown summary is what it was before the what-if existed", () => {
  const rows = sampleRows();
  const current = batch(pageDeal, rows, typed);
  const plain = batchMarkdown({ deal: pageDeal, batch: current, fileName: sample.name }, format);
  assert.equal(batchMarkdown({ deal: pageDeal, batch: current, fileName: sample.name, whatIf: null, applied: "", run: null }, format), plain);
  assert.doesNotMatch(plain, /[Ww]hat-if|Several periods/);
});

test("the Markdown summary names an applied what-if with the terms and a partner with none in the table", () => {
  const rows = sampleRows();
  const change = { points: 61 };
  const current = batch(pageDeal, rows, typed);
  const result = whatIf(pageDeal, rows, typed, current, change);
  const text = batchMarkdown({ deal: pageDeal, batch: current, whatIf: { result, words: "every share rate +61 points" } }, format);
  assert.ok(text.includes("- **Partners with no what-if:** 2, left out of both columns"));
  assert.match(text, /\| Sable Creek Studio \|.*\| No what-if \|  \|/);
  const applied = batch(pageDeal, rows, Object.assign({ changes: [{ points: 2 }] }, typed));
  const after = batchMarkdown({ deal: pageDeal, batch: applied, applied: "every share rate +2 points" }, format);
  assert.ok(after.includes("- **What-if applied to every partner's terms:** every share rate +2 points"));
  assert.ok(after.includes("- **Total payout:** $104344.91"));
  // The words for a change are escaped like any other value.
  const hostile = batchMarkdown({ deal: pageDeal, batch: current, applied: "x | y <b> [l](http://evil.example)", whatIf: { result, words: "a | b\n# c" } }, format);
  assert.ok(hostile.includes("x \\| y &lt;b&gt; \\[l\\](http\\://evil.example)"));
  assert.ok(hostile.includes("- **Change:** a \\| b \\# c"));
});

test("the page works the what-if out next to the payouts and only Apply moves it into them", () => {
  const app = read("app.js");
  const html = read("index.html");
  // The what-if block is hidden until a change is typed, and says it is not applied.
  assert.match(html, /<div id="whatif" hidden>\s*<p id="whatif-label" class="estimate-label">\s*A what-if\. It is not applied/);
  assert.match(html, /<div id="whatif-applied" hidden>/);
  for (const id of ["whatif-points", "whatif-boundary", "whatif-cap"]) {
    assert.match(html, new RegExp('<label for="' + id + '">'));
    assert.match(html, new RegExp('<input id="' + id + '" type="text" inputmode="decimal" autocomplete="off" />'));
    assert.match(html, new RegExp('<p class="error" id="' + id + '-error" role="alert" hidden>'));
  }
  // The fields are read by the strict reader, never by Number or parseFloat.
  const block = app.slice(app.indexOf("function readWhatIf"), app.indexOf("function exportWhatIf"));
  assert.match(block, /RevShare\.readChange\(/);
  assert.doesNotMatch(block, /Number\(byId|parseFloat/);
  // The applied list is changed in three places only: a new file empties it,
  // Apply adds to it, and the remove button empties it.
  assert.equal([...app.matchAll(/state\.applied = /g)].length, 3);
  assert.match(app, /function applyWhatIf\(\) \{\s*if \(!state\.whatIf \|\| state\.applied\.length >= MAX_APPLIED\) return;\s*state\.applied = state\.applied\.concat\(\[state\.whatIf\.change\]\);/);
  assert.match(app, /function undoWhatIf\(\) \{\s*state\.applied = \[\];/);
  assert.match(app, /byId\("whatif-apply"\)\.addEventListener\("click", applyWhatIf\);/);
  // Typing in a field only works the what-if out again.
  assert.match(app, /\["whatif-points", "whatif-boundary", "whatif-cap"\]\.forEach\(function \(id\) \{\s*byId\(id\)\.addEventListener\("input", renderBatch\);/);
  // The payouts are worked out from the applied list, never from the fields.
  assert.match(app, /var options = \{ combine: combine, rates: rates, reporting: reporting, changes: state\.applied \};/);
  assert.match(app, /var batch = RevShare\.batch\(pageDeal, rows, options\);/);
});

test("the what-if download writes numbers and fixed words, through the safe writer", () => {
  const app = read("app.js");
  const block = app.slice(app.indexOf("function exportWhatIf"), app.indexOf("function renderRun"));
  assert.match(block, /\["Partner", "Payout", "What-if payout", "Difference", "Difference %", "Paid now", "What-if paid now", "Balance to carry forward", "What-if balance to carry forward", "Terms", "What-if terms"\]/);
  assert.match(block, /"No what-if"/);
  assert.match(block, /saveCsv\(rows, "what-if\.csv"\);/);
  // A hostile partner name is guarded on its way out, and a negative
  // difference stays a plain number.
  const out = serialize([["=HYPERLINK(\"x\")", 25000, 20000, -5000, -20, "30% share", "No what-if"]]);
  assert.equal(out.trim(), "\"'=HYPERLINK(\"\"x\"\")\",25000,20000,-5000,-20,30% share,No what-if");
});

test("a what-if for a 50,000 row file is worked out quickly", () => {
  const rows = [];
  for (let i = 0; i < 50000; i++) rows.push({ partner: "=P" + i, gross: 1000 + i, terms: i % 3 === 0 ? { tiers: "20% to 10000; 30% to 50000; 40% above" } : undefined });
  const started = Date.now();
  const current = batch(flat, rows);
  const next = whatIf(flat, rows, undefined, current, { points: 2, boundary: 10, cap: 5000 });
  assert.equal(next.totals.partners, 50000);
  assert.ok(Date.now() - started < 5000);
});
