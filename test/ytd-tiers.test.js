// Year-to-date tiers in a several periods run: an option that makes a
// partner's tier position cumulative across the periods of the run. These
// tests pin the arithmetic per period, that the option is off unless asked
// for, and that the page, the download, and the Markdown say which way
// tiers were applied.
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { parse } = require("../csv.js");
const { batch, calculate, periodRun, shareAt, parseAmount } = require("../payout.js");
const { batchMarkdown } = require("../summary.js");
require("../sample.js");
const sample = globalThis.RevShareSample;

const root = path.join(__dirname, "..");
const read = (name) => fs.readFileSync(path.join(root, name), "utf8");
const cents = (value) => Math.round(value * 100) / 100;

const tiers = [
  { upTo: 10000, rate: 20 },
  { upTo: 50000, rate: 30 },
  { upTo: null, rate: 40 },
];
const marginal = { model: "tiered", tierMode: "marginal", tiers, deductions: 0, guarantee: 0, cap: null, threshold: 0 };
const whole = Object.assign({}, marginal, { tierMode: "whole" });
const flat = { model: "flat", rate: 30, deductions: 5, guarantee: 0, cap: null, threshold: 50 };
const pageDeal = Object.assign({}, flat, { tierMode: "marginal", tiers });

// A periods file as the page reads it: partner, period, revenue, and ID
// chosen, the rest picked by their headers.
function rowsOf(text) {
  const file = parse(text);
  const at = (name) => file.headers.indexOf(name);
  const picked = { rate: "Share Rate %", tiers: "Tiers", guarantee: "Minimum Guarantee", cap: "Payout Cap", threshold: "Payout Threshold", balance: "Held Balance", advance: "Advance", recoup: "Recoupment %" };
  return file.rows.map((row) => {
    const terms = {};
    for (const name of Object.keys(picked)) if (at(picked[name]) !== -1) terms[name] = row[at(picked[name])];
    const item = { partner: row[at("Partner")], period: row[at("Period")], gross: parseAmount(row[at("Gross Revenue")]), terms };
    if (at("Partner ID") !== -1) item.id = row[at("Partner ID")];
    if (at("Adjustment") !== -1) item.adjust = row[at("Adjustment")].trim() === "" ? 0 : parseAmount(row[at("Adjustment")]);
    return item;
  });
}
const line = (run, partner, period) => run.lines.find((item) => item.partner === partner && item.period === period);
const bands = (result) => result.bands.map((band) => [band.rate, cents(band.revenue), cents(band.share)]);

test("with marginal tiers, each period's revenue fills the tiers from where the last period stopped", () => {
  // 8,000 then 12,000 then 40,000 of net revenue: 8,000, 20,000, 60,000 to date.
  const first = shareAt(marginal, 8000, 0);
  const second = shareAt(marginal, 12000, 8000);
  const third = shareAt(marginal, 40000, 20000);
  assert.equal(first.share, 1600);
  // 2,000 more at 20% fills the first tier, then 10,000 at 30%.
  assert.deepEqual(second.bands.map((band) => [band.rate, band.revenue, band.share]), [[20, 2000, 400], [30, 10000, 3000], [40, 0, 0]]);
  assert.equal(second.share, 3400);
  // 30,000 at 30% fills the second tier, then 10,000 at 40%.
  assert.deepEqual(third.bands.map((band) => [band.rate, band.revenue, band.share]), [[20, 0, 0], [30, 30000, 9000], [40, 10000, 4000]]);
  assert.equal(third.share, 13000);
  // The three periods pay what one period with all 60,000 would.
  assert.equal(first.share + second.share + third.share, calculate(marginal, 60000).share);
});

test("with whole tiers, a period's revenue is all paid at the rate its cumulative total reaches, and earlier periods are not paid again", () => {
  assert.equal(shareAt(whole, 8000, 0).share, 1600);
  // 20,000 to date is in the 30% tier: 30% of this period's 12,000.
  const second = shareAt(whole, 12000, 8000);
  assert.equal(second.share, 3600);
  assert.deepEqual(second.bands.map((band) => band.revenue), [0, 12000, 0]);
  // 60,000 to date is in the 40% tier: 40% of this period's 40,000.
  assert.equal(shareAt(whole, 40000, 20000).share, 16000);
  // A total that lands exactly on a boundary is still in the lower tier.
  assert.equal(shareAt(whole, 2000, 8000).share, 400);
  // No true-up: the sum is not what 60,000 in one period would pay.
  assert.notEqual(1600 + 3600 + 16000, calculate(whole, 60000).share);
});

test("a position of zero, no position, and a flat rate are all one period on its own", () => {
  for (const net of [0, 1, 9999.99, 10000, 38000, 250000, -400]) {
    for (const deal of [marginal, whole]) {
      assert.deepEqual(shareAt(deal, net, 0), shareAt(deal, net));
      assert.equal(calculate(deal, net, 0, { position: 0 }).payout, calculate(deal, net).payout);
    }
  }
  const flatDeal = { model: "flat", rate: 30, deductions: 0, guarantee: 0, cap: null, threshold: 0 };
  assert.equal(shareAt(flatDeal, 1000, 99999).share, 300);
  assert.equal(calculate(flatDeal, 1000, 0, { position: 99999 }).payout, 300);
  // A position that is not a number is ignored, never used as one.
  for (const bad of ["20000", NaN, Infinity, null, undefined, {}, "=1+1"]) {
    assert.equal(calculate(marginal, 12000, 0, { position: bad }).payout, calculate(marginal, 12000).payout);
  }
});

test("year-to-date tiers are off unless asked for, and a run without them is what it always was", () => {
  const rows = rowsOf(sample.periods.text);
  const plain = periodRun(pageDeal, rows);
  assert.equal(plain.cumulative, false);
  assert.deepEqual(periodRun(pageDeal, rows, {}), plain);
  assert.deepEqual(periodRun(pageDeal, rows, { cumulative: false }), plain);
  for (const item of plain.lines) assert.equal(item.result.position, null);
  // The first sample has no partner paid by tiers, so the option changes no amount in it.
  const on = periodRun(pageDeal, rows, { cumulative: true });
  assert.equal(on.cumulative, true);
  assert.deepEqual(on.totals, plain.totals);
  assert.deepEqual(on.periods, plain.periods);
  assert.deepEqual(on.lines.map((item) => item.result.payout), plain.lines.map((item) => item.result.payout));
  assert.equal(on.lines.some((item) => item.tiered), false);
  // A partner file is one period. It never has a position.
  for (const row of batch(pageDeal, rows).rows) assert.equal(row.result.position, null);
});

test("the tiers sample gives the numbers the README states, each period on its own and year to date", () => {
  const rows = rowsOf(sample.periodTerms.text);
  assert.equal(rows.length, 9);
  const off = periodRun(pageDeal, rows);
  const on = periodRun(pageDeal, rows, { cumulative: true });
  const amounts = (run, partner) => run.lines.filter((item) => item.partner === partner).map((item) => cents(item.result.payout));
  // Marginal tiers, 20% to 10000; 30% to 50000; 40% above, with 5% deductions.
  assert.deepEqual(amounts(off, "Kestrel Row Studio"), [1710, 2420, 3275]);
  assert.deepEqual(amounts(on, "Kestrel Row Studio"), [1710, 3275, 4275]);
  const second = line(on, "Kestrel Row Studio", "2026-02").result;
  assert.equal(cents(second.position), 8550);
  assert.equal(cents(second.net), 11400);
  assert.deepEqual(bands(second), [[20, 1450, 290], [30, 9950, 2985], [40, 0, 0]]);
  const third = line(on, "Kestrel Row Studio", "2026-03").result;
  assert.equal(cents(third.position), 19950);
  assert.deepEqual(bands(third), [[20, 0, 0], [30, 14250, 4275], [40, 0, 0]]);
  // Whole tiers, 20% to 10000; 30% above.
  assert.deepEqual(amounts(off, "Tansy Field Audio"), [1140, 1330, 1520]);
  assert.deepEqual(amounts(on, "Tansy Field Audio"), [1140, 1995, 2280]);
  // A flat rate is not changed.
  assert.deepEqual(amounts(on, "Marrow Lane Press"), amounts(off, "Marrow Lane Press"));
  assert.deepEqual(amounts(on, "Marrow Lane Press"), [1710, 2280, 2565]);
  assert.equal(cents(off.totals.payout), 17950);
  assert.equal(cents(on.totals.payout), 21230);
  assert.equal(cents(off.totals.payable), 14672.5);
  assert.equal(cents(on.totals.payable), 17952.5);
  assert.deepEqual(on.periods.map((period) => cents(period.payout)), [4560, 7550, 9120]);
  assert.deepEqual(off.periods.map((period) => cents(period.payout)), [4560, 6030, 7360]);
  assert.deepEqual(on.lines.map((item) => item.tiered), [true, true, true, false, false, false, true, true, true]);
});

test("the position counts net revenue, after deductions, in the periods a partner was paid in", () => {
  const deal = Object.assign({}, marginal, { deductions: 10 });
  const rows = [
    { partner: "A", period: "1", gross: 10000 },
    { partner: "A", period: "2", gross: "pending" },
    { partner: "A", period: "4", gross: 10000 },
    { partner: "B", period: "3", gross: 5000 },
  ];
  rows[1].gross = NaN;
  const run = periodRun(deal, rows, { cumulative: true });
  // Skipped in period 2 and absent from period 3: the position waits at 9,000.
  assert.deepEqual(run.lines.filter((item) => item.partner === "A").map((item) => [item.period, item.result.position, item.result.net]), [["1", 0, 9000], ["4", 9000, 9000]]);
  // 1,000 more at 20%, then 8,000 at 30%.
  assert.equal(line(run, "A", "4").result.payout, 200 + 2400);
  // Each partner has its own position.
  assert.equal(line(run, "B", "3").result.position, 0);
  assert.equal(run.problems.length, 1);
});

test("a period can cross several tiers, and a refund period comes off the top tier first", () => {
  const rows = [
    { partner: "A", period: "1", gross: 5000 },
    { partner: "A", period: "2", gross: 70000 },
    { partner: "A", period: "3", gross: -20000 },
    { partner: "A", period: "4", gross: -60000 },
  ];
  const run = periodRun(marginal, rows, { cumulative: true });
  const results = run.lines.map((item) => item.result);
  // 5,000 at 20%, 40,000 at 30%, 25,000 at 40%.
  assert.deepEqual(bands(results[1]), [[20, 5000, 1000], [30, 40000, 12000], [40, 25000, 10000]]);
  // 75,000 to date falls to 55,000: all 20,000 comes off the 40% tier.
  assert.deepEqual(bands(results[2]), [[20, 0, 0], [30, 0, 0], [40, -20000, -8000]]);
  assert.equal(results[2].payout, -8000);
  // 55,000 falls to -5,000: every tier is emptied and the rest is at the first rate.
  assert.deepEqual(bands(results[3]), [[20, -15000, -3000], [30, -40000, -12000], [40, -5000, -2000]]);
  // Over the run the shares add up to the share on what is left: -5,000 at 20%.
  assert.equal(results.reduce((sum, result) => sum + result.share, 0), -1000);
  // With whole tiers a refund period is paid back at the rate the total then reaches.
  const other = periodRun(whole, rows, { cumulative: true }).lines.map((item) => item.result.share);
  assert.deepEqual(other, [1000, 28000, -8000, -12000]);
});

test("the guarantee, the cap, and the threshold stay per period under year-to-date tiers", () => {
  const deal = Object.assign({}, marginal, { guarantee: 2500, cap: 5000, threshold: 3000 });
  const rows = [
    { partner: "A", period: "1", gross: 8000 },
    { partner: "A", period: "2", gross: 12000 },
    { partner: "A", period: "3", gross: 40000 },
  ];
  const run = periodRun(deal, rows, { cumulative: true });
  const results = run.lines.map((item) => item.result);
  // Share 1,600, raised to the 2,500 guarantee, held under the 3,000 threshold.
  assert.deepEqual([results[0].share, results[0].payout, results[0].payable, results[0].carry], [1600, 2500, 0, 2500]);
  // Share 3,400, no guarantee or cap, paid with the held 2,500.
  assert.deepEqual([results[1].share, results[1].payout, results[1].payable], [3400, 3400, 5900]);
  // Share 13,000, lowered to the 5,000 cap.
  assert.deepEqual([results[2].share, results[2].payout, results[2].adjustment], [13000, 5000, "cap"]);
  // The position counts revenue, not what the guarantee or the cap did.
  assert.deepEqual(results.map((result) => result.position), [0, 8000, 20000]);
});

test("refunds inside a period meet the guarantee under year-to-date tiers the way they do in one period", () => {
  const deal = Object.assign({}, marginal, { guarantee: 5000 });
  const rows = [
    { partner: "A", period: "1", gross: 20000 },
    { partner: "A", period: "2", gross: 10000 },
    { partner: "A", period: "2", gross: -4000 },
  ];
  const run = periodRun(deal, rows, { cumulative: true });
  const second = line(run, "A", "2").result;
  // Before refunds: 10,000 at 30% from a position of 20,000 is 3,000. After: 6,000 at 30% is 1,800.
  assert.equal(second.shareBefore, 3000);
  assert.equal(second.share, 1800);
  assert.equal(second.clawback, -1200);
  // The guarantee raises 3,000 to 5,000, and the 1,200 clawback still comes off.
  assert.equal(second.payout, 3800);
});

test("a partner's own tiers from the file are the ones its position runs through", () => {
  const rows = [
    { partner: "A", period: "1", gross: 6000, terms: { tiers: "10% to 5000; 50% above" } },
    { partner: "A", period: "2", gross: 6000, terms: { tiers: "10% to 5000; 50% above" } },
    { partner: "B", period: "1", gross: 6000 },
    { partner: "B", period: "2", gross: 6000 },
  ];
  const run = periodRun(marginal, rows, { cumulative: true });
  assert.deepEqual(run.lines.map((item) => item.result.payout), [500 + 500, 3000, 1200, 800 + 600]);
});

test("the page offers year-to-date tiers as an option that is off, and always says which way tiers were applied", () => {
  const html = read("index.html");
  const app = read("app.js");
  // A checkbox with a label, not checked in the markup.
  assert.match(html, /<input id="run-cumulative" type="checkbox" \/>\s*<label for="run-cumulative">Year-to-date tiers: /);
  assert.match(html, /<p id="run-mode" class="estimate-label" role="status"><\/p>/);
  assert.match(app, /var cumulative = byId\("run-cumulative"\)\.checked;/);
  assert.match(app, /RevShare\.periodRun\(pageDeal, rows, Object\.assign\(\{\}, options, \{ cumulative: cumulative \}\)\)/);
  assert.match(app, /"run-cumulative"\]/);
  // Both statements are fixed text.
  assert.match(app, /if \(!run\.cumulative\) return "Tiers: each period on its own\. Every period's tiers start again at zero\.";/);
  assert.match(app, /return "Tiers: year to date\. A partner's tier position is cumulative across the "/);
  assert.match(app, /byId\("run-mode"\)\.textContent = runModeText\(run\)/);
  // The arithmetic per period is a column of the page and of the download.
  assert.match(app, /if \(run\.cumulative\) lineTitles\.push\("Net revenue, year to date, before and after", "Share worked out"\);/);
  assert.match(app, /if \(run\.cumulative\) rows\[0\]\.push\("Tier basis", "Net revenue before this period, year to date", "Net revenue after this period, year to date", "Share worked out"\);/);
  assert.match(app, /extra\.push\("Year to date, cumulative across the run", /);
  // The first eleven columns of the download are where they have always been.
  assert.match(app, /var rows = \[\["Partner", "Period", "Gross revenue", "Payout", "Balance brought in", "Paid now", "Balance to carry forward", "Running total payout", "Running total paid", "Status", "Rows added up"\]\];/);
});

const format = {
  money: (value) => (value < 0 ? "-$" : "$") + Math.abs(value).toFixed(2),
  percent: (value) => String(Math.round(value * 10) / 10) + "%",
  count: (number) => String(number),
  terms: (deal) => deal.rate + "% share",
  status: (result) => (result.payable > 0 ? "Pay" : "Nothing to pay"),
};

test("the Markdown summary says which way tiers were applied, on and off", () => {
  const current = batch(pageDeal, [{ partner: "Only", gross: 1000 }]);
  const rows = rowsOf(sample.periodTerms.text);
  const off = batchMarkdown({ deal: pageDeal, batch: current, run: { result: periodRun(pageDeal, rows), fileName: sample.periodTerms.name } }, format);
  const on = batchMarkdown({ deal: pageDeal, batch: current, run: { result: periodRun(pageDeal, rows, { cumulative: true }), fileName: sample.periodTerms.name } }, format);
  assert.ok(off.includes("- **Tiers:** each period on its own. Every period's tiers start again at zero\n"));
  assert.ok(on.includes("- **Tiers:** year to date. A partner's tier position is cumulative across the periods of this run, starting from zero in the first one\n"));
  assert.ok(off.includes("- **Total payout, all periods:** $17950.00"));
  assert.ok(on.includes("- **Total payout, all periods:** $21230.00"));
  assert.doesNotMatch(off, /year to date/);
  assert.doesNotMatch(on + off, /[\u2013\u2014]/);
});

test("the tiers sample holds no contact details and no real figures", () => {
  const text = sample.periodTerms.text;
  assert.doesNotMatch(text, /@|https?:|www\.|\.(com|net|org|io)\b/i);
  const file = parse(text);
  for (const row of [file.headers].concat(file.rows)) {
    for (const cell of row) assert.doesNotMatch(cell, /\d{3}\D{0,2}\d{3}\D\d{4}/);
  }
  assert.deepEqual(file.headers, ["Partner ID", "Partner", "Period", "Gross Revenue", "Tiers", "Advance", "Recoupment %"]);
  assert.match(read("sample.js"), /Three made-up periods for year-to-date tiers/);
  assert.match(read("app.js"), /loadRun\(window\.RevShareSample\.periodTerms\.text, window\.RevShareSample\.periodTerms\.name\);/);
});

test("24 periods of 2,000 partners with year-to-date tiers are worked out quickly", () => {
  const rows = [];
  for (let period = 1; period <= 24; period++) {
    for (let partner = 0; partner < 2000; partner++) rows.push({ partner: "Partner " + partner, period: "2026-" + String(period).padStart(2, "0"), gross: 1000 + partner });
  }
  const started = Date.now();
  const run = periodRun(marginal, rows, { cumulative: true });
  assert.ok(Date.now() - started < 5000);
  assert.equal(run.lines.length, 48000);
  // Partner 0 has 24,000 over the run: 10,000 at 20% and 14,000 at 30%.
  assert.equal(cents(run.partners[0].payout), 2000 + 4200);
});
