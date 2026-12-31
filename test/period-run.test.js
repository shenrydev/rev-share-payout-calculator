// Several periods in one run: each period worked out in turn, with what a
// partner carries out of one period coming into its next. These tests pin
// the order of the periods, how a balance flows, the running totals, and
// what happens to a row that cannot be placed.
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { parse, serialize } = require("../csv.js");
const { batch, periodRun, calculate, parseAmount, MAX_PERIODS, MAX_PERIOD_NAME } = require("../payout.js");
const { batchMarkdown } = require("../summary.js");
require("../sample.js");
const sample = globalThis.RevShareSample;

const root = path.join(__dirname, "..");
const read = (name) => fs.readFileSync(path.join(root, name), "utf8");
const cents = (value) => Math.round(value * 100) / 100;
const rounded = (totals) => Object.fromEntries(Object.entries(totals).map(([name, value]) => [name, typeof value === "number" ? cents(value) : value]));

const flat = { model: "flat", rate: 30, deductions: 5, guarantee: 0, cap: null, threshold: 50 };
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

// The sample periods file as the page reads it: partner, period, and
// revenue chosen, the rest picked by their headers.
function sampleRows() {
  const file = parse(sample.periods.text);
  const at = (name) => file.headers.indexOf(name);
  const picked = { rate: "Share Rate %", guarantee: "Minimum Guarantee", cap: "Payout Cap", threshold: "Payout Threshold", balance: "Held Balance" };
  return file.rows.map((row) => {
    const terms = {};
    for (const name of Object.keys(picked)) terms[name] = row[at(picked[name])];
    const item = { partner: row[at("Partner")], period: row[at("Period")], gross: parseAmount(row[at("Gross Revenue")]), terms };
    item.adjust = row[at("Adjustment")].trim() === "" ? 0 : parseAmount(row[at("Adjustment")]);
    return item;
  });
}

const line = (run, partner, period) => run.lines.find((item) => item.partner === partner && item.period === period);

test("a payout held under the threshold flows into the next period and is paid once the total clears it", () => {
  const rows = [
    { partner: "Old Mill", period: "2026-01", gross: 100 },
    { partner: "Old Mill", period: "2026-02", gross: 50 },
    { partner: "Old Mill", period: "2026-03", gross: 40 },
  ];
  const run = periodRun(flat, rows);
  // 28.50 is held. 14.25 more makes 42.75, still held. 11.40 more makes 54.15, paid.
  assert.deepEqual(run.lines.map((item) => cents(item.result.balance)), [0, 28.5, 42.75]);
  assert.deepEqual(run.lines.map((item) => cents(item.result.payable)), [0, 0, 54.15]);
  assert.deepEqual(run.lines.map((item) => cents(item.result.carry)), [28.5, 42.75, 0]);
  assert.deepEqual(run.lines.map((item) => cents(item.runningPayout)), [28.5, 42.75, 54.15]);
  assert.deepEqual(run.lines.map((item) => cents(item.runningPaid)), [0, 0, 54.15]);
  assert.deepEqual(rounded(run.totals), { partners: 1, gross: 190, payout: 54.15, payable: 54.15, carry: 0, owed: 0 });
});

test("each period is the one-period math with the carried balance brought in", () => {
  const rows = [
    { partner: "A", period: "1", gross: 100 },
    { partner: "A", period: "2", gross: 120 },
  ];
  const run = periodRun(flat, rows);
  const first = calculate(flat, 100, 0);
  const second = calculate(flat, 120, first.carry);
  assert.equal(run.lines[0].result.payout, first.payout);
  assert.equal(run.lines[1].result.balance, first.carry);
  assert.equal(run.lines[1].result.payable, second.payable);
  assert.equal(run.lines[1].result.carry, second.carry);
});

test("a negative balance left by a clawback comes off the next period first", () => {
  const rows = [
    { partner: "Bramble", period: "2026-01", gross: 640, adjust: -700, terms: { guarantee: "500" } },
    { partner: "Bramble", period: "2026-02", gross: 640, terms: { guarantee: "500" } },
  ];
  const run = periodRun(flat, rows);
  assert.equal(cents(run.lines[0].result.carry), -200);
  assert.equal(cents(run.periods[0].owed), -200);
  assert.equal(cents(run.lines[1].result.balance), -200);
  assert.equal(cents(run.lines[1].result.payable), 300);
  assert.equal(run.totals.owed, 0);
});

test("a balance in the file is used in the first period a partner is paid in and never again", () => {
  const rows = [
    { partner: "Vireo", period: "2026-01", gross: 60, terms: { balance: "18.50" } },
    { partner: "Vireo", period: "2026-02", gross: 10, terms: { balance: "18.50" } },
    { partner: "Vireo", period: "2026-03", gross: 10, terms: { balance: "999" } },
  ];
  const run = periodRun(flat, rows);
  assert.deepEqual(run.lines.map((item) => cents(item.result.balance)), [18.5, 35.6, 38.45]);
  // 17.10, 2.85, and 2.85 of payout, plus the 18.50 that came in once.
  assert.equal(cents(run.totals.payout + 18.5), cents(run.totals.payable + run.totals.carry));
  // A partner that carried nothing brings in nothing, whatever the file says later.
  const paid = periodRun(flat, [
    { partner: "P", period: "1", gross: 1000 },
    { partner: "P", period: "2", gross: 1000, terms: { balance: "500" } },
  ]);
  assert.equal(paid.lines[1].result.balance, 0);
});

test("a partner with no row in a period, or skipped in it, keeps its balance for a later one", () => {
  const rows = [
    { partner: "Pikes", period: "2026-01", gross: 100 },
    { partner: "Other", period: "2026-01", gross: 1000 },
    { partner: "Pikes", period: "2026-02", gross: NaN },
    { partner: "Other", period: "2026-02", gross: 1000 },
    { partner: "Other", period: "2026-03", gross: 1000 },
    { partner: "Pikes", period: "2026-04", gross: 120 },
  ];
  const run = periodRun(flat, rows);
  assert.deepEqual(run.problems, [{ index: 2, partner: "Pikes", period: "2026-02", reason: "the revenue is not a usable amount" }]);
  assert.equal(line(run, "Pikes", "2026-02"), undefined);
  assert.equal(line(run, "Pikes", "2026-03"), undefined);
  assert.equal(cents(line(run, "Pikes", "2026-04").result.balance), 28.5);
  assert.equal(cents(line(run, "Pikes", "2026-04").result.payable), 62.7);
  // The held balance of a period counts every partner, the absent ones too.
  assert.deepEqual(run.periods.map((period) => cents(period.carry)), [28.5, 28.5, 28.5, 0]);
  assert.deepEqual(run.periods.map((period) => period.skipped), [0, 1, 0, 0]);
  assert.equal(run.partners.find((partner) => partner.partner === "Pikes").periods, 2);
});

test("rows of the same partner in one period are added up, whatever the page's choice for rows", () => {
  const rows = [
    { partner: "Fennel Yard", period: "2026-01", gross: 90 },
    { partner: " fennel yard", period: "2026-01", gross: 110 },
  ];
  for (const options of [undefined, { combine: false }, { combine: true }]) {
    const run = periodRun(flat, rows, options);
    assert.equal(run.lines.length, 1);
    assert.equal(run.lines[0].count, 2);
    assert.equal(cents(run.lines[0].result.payable), 57);
  }
  // Rows of one partner that disagree skip the partner for that period only.
  const run = periodRun(flat, [
    { partner: "P", period: "1", gross: 1000, terms: { rate: "30" } },
    { partner: "P", period: "1", gross: 1000, terms: { rate: "40" } },
    { partner: "P", period: "2", gross: 1000, terms: { rate: "40" } },
  ]);
  assert.deepEqual(run.problems, [{ index: 0, partner: "P", period: "1", reason: "its rows have different share rates", count: 2 }]);
  assert.equal(cents(run.lines[0].result.payout), 380);
});

test("periods named as dates or whole numbers run in order, and other names in the order of the file", () => {
  const order = (names) => {
    const run = periodRun(flat, names.map((name) => ({ partner: "P", period: name, gross: 100 })));
    return [run.order, run.periods.map((period) => period.name)];
  };
  assert.deepEqual(order(["2026-03", "2026-01", "2026-02"]), ["sorted", ["2026-01", "2026-02", "2026-03"]]);
  assert.deepEqual(order(["2026-Q2", "2025-Q4", "2026-q1"]), ["sorted", ["2025-Q4", "2026-q1", "2026-Q2"]]);
  assert.deepEqual(order(["2026-W10", "2026-W09"]), ["sorted", ["2026-W09", "2026-W10"]]);
  assert.deepEqual(order(["2026-02-28", "2026-01-31"]), ["sorted", ["2026-01-31", "2026-02-28"]]);
  assert.deepEqual(order(["2027", "2025", "2026"]), ["sorted", ["2025", "2026", "2027"]]);
  assert.deepEqual(order(["10", "9", "1"]), ["sorted", ["1", "9", "10"]]);
  // Month names, or a mix, are not guessed at. They keep the file's order.
  assert.deepEqual(order(["March", "January", "February"]), ["file", ["March", "January", "February"]]);
  assert.deepEqual(order(["2026-02", "Jan 2026"]), ["file", ["2026-02", "Jan 2026"]]);
  assert.deepEqual(order(["2", "1b", "1"]), ["file", ["2", "1b", "1"]]);
  // The order decides where a balance flows: 28.50 from January reaches March.
  const run = periodRun(flat, [
    { partner: "P", period: "2026-03", gross: 100 },
    { partner: "P", period: "2026-01", gross: 100 },
  ]);
  assert.deepEqual(run.lines.map((item) => [item.period, cents(item.result.balance), cents(item.result.payable)]), [["2026-01", 0, 0], ["2026-03", 28.5, 57]]);
});

test("period names match whatever the letter case and outer spaces, and a long or broken name is tidied", () => {
  const run = periodRun(flat, [
    { partner: "P", period: " Jan ", gross: 100 },
    { partner: "Q", period: "JAN", gross: 100 },
    { partner: "R", period: "jan\r\n", gross: 100 },
  ]);
  assert.equal(run.periods.length, 1);
  assert.equal(run.periods[0].name, "Jan");
  assert.equal(run.periods[0].partners, 3);
  const long = periodRun(flat, [{ partner: "P", period: "x".repeat(5000) + "\n=1+1", gross: 100 }]);
  assert.equal(long.periods[0].name.length, MAX_PERIOD_NAME);
  const broken = periodRun(flat, [{ partner: "P", period: "a\nb\tc", gross: 100 }]);
  assert.equal(broken.periods[0].name, "a b c");
});

test("a row with no period or no partner name is left out and says why", () => {
  const run = periodRun(flat, [
    { partner: "P", period: "", gross: 100 },
    { partner: "P", period: null, gross: 100 },
    { partner: "  ", period: "2026-01", gross: 100 },
    { partner: undefined, period: "2026-01", gross: 100 },
    { partner: "P", period: "2026-01", gross: 1000 },
  ]);
  assert.deepEqual(
    run.problems.map((problem) => [problem.index, problem.reason]),
    [
      [0, "the row has no period"],
      [1, "the row has no period"],
      [2, "the row has no partner name, so no balance can be carried for it"],
      [3, "the row has no partner name, so no balance can be carried for it"],
    ],
  );
  assert.equal(run.totals.partners, 1);
  assert.equal(run.periods.length, 1);
});

test("more periods than the limit are refused, not cut short", () => {
  const rows = (count) => Array.from({ length: count }, (unused, index) => ({ partner: "P", period: "P" + index, gross: 100 }));
  assert.equal(MAX_PERIODS, 24);
  assert.equal(periodRun(flat, rows(MAX_PERIODS)).periods.length, MAX_PERIODS);
  assert.deepEqual(periodRun(flat, rows(MAX_PERIODS + 1)), { error: "too many periods", count: MAX_PERIODS + 1 });
  // An empty file is an empty run.
  const empty = periodRun(flat, []);
  assert.deepEqual([empty.periods, empty.lines, empty.partners, empty.problems], [[], [], [], []]);
});

test("the running totals add up, and what came in plus the payouts is what was paid plus what is held", () => {
  const run = periodRun(pageDeal, sampleRows());
  let payout = 0;
  let paid = 0;
  for (const period of run.periods) {
    payout += period.payout;
    paid += period.payable;
    assert.equal(cents(period.runningPayout), cents(payout));
    assert.equal(cents(period.runningPaid), cents(paid));
  }
  for (const partner of run.partners) {
    const own = run.lines.filter((item) => item.partner === partner.partner);
    assert.equal(own.length, partner.periods);
    assert.equal(cents(own[own.length - 1].runningPayout), cents(partner.payout));
    assert.equal(cents(own[own.length - 1].runningPaid), cents(partner.payable));
    assert.equal(own[own.length - 1].result.carry, partner.carry);
    // Each line brings in what the line before it carried.
    own.slice(1).forEach((item, index) => assert.equal(item.result.balance, own[index].result.carry));
    assert.deepEqual(own.map((item) => item.periodIndex), own.map((item) => item.periodIndex).sort((a, b) => a - b));
  }
  // The one balance the file brings in is Vireo Wellness Notes' 18.50.
  assert.equal(cents(run.totals.payout + 18.5), cents(run.totals.payable + run.totals.carry + run.totals.owed));
});

test("the sample periods give the numbers the README states", () => {
  const run = periodRun(pageDeal, sampleRows());
  assert.equal(run.order, "sorted");
  assert.deepEqual(
    run.periods.map((period) => rounded(period)),
    [
      { name: "2026-01", partners: 7, gross: 148150.5, payout: 42843.49, payable: 42655.89, carry: 406.1, owed: -200, skipped: 0, runningPayout: 42843.49, runningPaid: 42655.89 },
      { name: "2026-02", partners: 6, gross: 150860, payout: 45626.7, payable: 45034.8, carry: 798, owed: 0, skipped: 1, runningPayout: 88470.19, runningPaid: 87690.69 },
      { name: "2026-03", partners: 8, gross: 153550, payout: 43681.75, payable: 44442.7, carry: 37.05, owed: 0, skipped: 0, runningPayout: 132151.94, runningPaid: 132133.39 },
    ],
  );
  assert.deepEqual(rounded(run.totals), { partners: 8, gross: 452560.5, payout: 132151.94, payable: 132133.39, carry: 37.05, owed: 0 });
  assert.equal(run.lines.length, 21);
  assert.deepEqual(run.problems, [{ index: 13, partner: "Pikes Ridge Outdoors", period: "2026-02", reason: "the revenue is not a usable amount" }]);
  const amounts = (partner) => run.lines.filter((item) => item.partner === partner).map((item) => [item.period, cents(item.result.payout), cents(item.result.balance), cents(item.result.payable), cents(item.result.carry), cents(item.runningPayout), cents(item.runningPaid)]);
  // Held under its $1,000 threshold twice, then paid.
  assert.deepEqual(amounts("Old Mill Weekly"), [
    ["2026-01", 342, 0, 0, 342, 342, 0],
    ["2026-02", 427.5, 342, 0, 769.5, 769.5, 0],
    ["2026-03", 399, 769.5, 1168.5, 0, 1168.5, 1168.5],
  ]);
  // Brings in 18.50 from the file, paid in the second period, held again in the third.
  assert.deepEqual(amounts("Vireo Wellness Notes"), [
    ["2026-01", 17.1, 18.5, 0, 35.6, 17.1, 0],
    ["2026-02", 19.95, 35.6, 55.55, 0, 37.05, 55.55],
    ["2026-03", 25.65, 0, 0, 25.65, 62.7, 55.55],
  ]);
  // A clawback leaves -200, which comes off the next payout.
  assert.deepEqual(amounts("Bramble Quay Deals"), [
    ["2026-01", -200, 0, 0, -200, -200, 0],
    ["2026-02", 500, -200, 300, 0, 300, 300],
    ["2026-03", 541.5, 0, 541.5, 0, 841.5, 841.5],
  ]);
  // Skipped in the second period, so its 28.50 waits for the third.
  assert.deepEqual(amounts("Pikes Ridge Outdoors"), [
    ["2026-01", 28.5, 0, 0, 28.5, 28.5, 0],
    ["2026-03", 34.2, 28.5, 62.7, 0, 62.7, 62.7],
  ]);
  assert.deepEqual(amounts("Harbor Pine Media").map((item) => item[5]), [25000, 50000, 75000]);
  assert.deepEqual(amounts("Fennel Yard Guides"), [
    ["2026-01", 57, 0, 57, 0, 57, 57],
    ["2026-03", 11.4, 0, 0, 11.4, 68.4, 57],
  ]);
  assert.deepEqual(run.partners.map((partner) => [partner.partner, partner.periods, cents(partner.payout)]), [
    ["Harbor Pine Media", 3, 75000],
    ["Northgate Deals", 3, 53280.89],
    ["Old Mill Weekly", 3, 1168.5],
    ["Vireo Wellness Notes", 3, 62.7],
    ["Bramble Quay Deals", 3, 841.5],
    ["Fennel Yard Guides", 2, 68.4],
    ["Pikes Ridge Outdoors", 2, 62.7],
    ["Osprey Lane Digest", 2, 1667.25],
  ]);
});

test("a run uses the same rates, default withholding, and applied what-if as the page", () => {
  const rows = [
    { partner: "Wren", period: "1", gross: 1000, currency: "EUR" },
    { partner: "Wren", period: "2", gross: 1000, currency: "EUR" },
  ];
  const noRate = periodRun(flat, rows, { reporting: "USD", rates: {} });
  assert.equal(noRate.lines.length, 0);
  assert.deepEqual(noRate.problems.map((problem) => problem.reason), ["no rate was entered for EUR", "no rate was entered for EUR"]);
  const run = periodRun(Object.assign({}, flat, { withholding: 10 }), rows, { reporting: "USD", rates: { EUR: 1.1 }, changes: [{ points: 10 }] });
  // 1,100 less 5% is 1,045, and 40% of that is 418.
  assert.equal(cents(run.lines[0].result.payout), 418);
  assert.equal(cents(run.lines[0].result.withheld), 41.8);
  assert.equal(cents(run.totals.payout), 836);
});

test("a hold in the periods file stops that period's payment and the amount flows on", () => {
  const run = periodRun(flat, [
    { partner: "Redfern", period: "1", gross: 1000, terms: { hold: "yes" } },
    { partner: "Redfern", period: "2", gross: 1000, terms: { hold: "" } },
  ]);
  assert.equal(run.lines[0].result.onHold, true);
  assert.equal(run.lines[0].result.payable, 0);
  assert.equal(cents(run.lines[1].result.balance), 285);
  assert.equal(cents(run.lines[1].result.payable), 570);
});

test("hostile partner names, period names, and cells stay text and never become a number or a reason", () => {
  const hostile = ['=HYPERLINK("x")', "+1+1", "-2+3", "@SUM(A1)", "\t=1+1", "<script>alert(1)</script>", "__proto__", "constructor"];
  const rows = [];
  hostile.forEach((name) => hostile.forEach((period) => rows.push({ partner: name, period, gross: 1000 })));
  const run = periodRun(flat, rows);
  // "\t=1+1" loses its tab when a period name is tidied, so it is its own name: 8 names.
  assert.equal(run.periods.length, 8);
  assert.equal(run.order, "file");
  assert.equal(run.totals.partners, hostile.length);
  assert.equal(run.lines.length, 64);
  for (const item of run.lines) assert.equal(item.result.payout, 285);
  // A name that is also a property of every object is still just a partner.
  assert.equal(run.partners.filter((partner) => partner.partner === "__proto__" || partner.partner === "constructor").length, 2);
  // In the download every one of them is guarded.
  const out = serialize(run.lines.map((item) => [item.partner, item.period, item.result.payout]));
  const back = parse("Partner,Period,Payout\n" + out);
  for (const cells of back.rows) {
    assert.doesNotMatch(cells[0], /^[=+\-@\t\r]/);
    assert.doesNotMatch(cells[1], /^[=+\-@\t\r]/);
  }
  // A hostile revenue or terms cell skips the partner for that period, and
  // the reason never repeats the cell.
  const bad = periodRun(flat, hostile.map((cell, index) => ({ partner: "P" + index, period: "1", gross: parseAmount(cell), terms: { rate: cell } })));
  assert.equal(bad.lines.length, 0);
  for (const problem of bad.problems) assert.doesNotMatch(problem.reason, /[=+@<>()_]|script|HYPERLINK|SUM|proto|constructor/);
});

const format = {
  money: (value) => (value < 0 ? "-$" : "$") + Math.abs(value).toFixed(2),
  percent: (value) => String(Math.round(value * 10) / 10) + "%",
  count: (number) => String(number),
  terms: (deal) => deal.rate + "% share",
  status: (result) => (result.payable > 0 ? "Pay" : "Nothing to pay"),
};
const cells = (text) => text.replace(/\\[\s\S]/g, "xx").split("|").slice(1, -1).map((cell) => cell.trim());

test("the Markdown summary has the periods, the running total, and the partners of the run", () => {
  const current = batch(pageDeal, [{ partner: "Only", gross: 1000 }]);
  const result = periodRun(pageDeal, sampleRows());
  const text = batchMarkdown({ deal: pageDeal, batch: current, fileName: "main.csv", run: { result, fileName: sample.periods.name } }, format);
  assert.ok(text.includes("### Several periods in one run\n\n- **File:** sample-three-periods.csv\n- **Periods:** 3, in the order of their names\n- **Partners:** 8\n"));
  assert.ok(text.includes("- **Total payout, all periods:** $132151.94"));
  assert.ok(text.includes("- **Paid, all periods:** $132133.39"));
  assert.ok(text.includes("- **Held balance after the last period:** $37.05"));
  assert.ok(text.includes("- **Rows or partners left out:** 1"));
  assert.doesNotMatch(text, /Negative balance after the last period/);
  assert.ok(text.includes("| Period | Partners | Gross revenue | Total payout | Paid now | Held balance carried forward | Running total payout |"));
  assert.ok(text.includes("| 2026-02 | 6 | $150860.00 | $45626.70 | $45034.80 | $798.00 | $88470.19 |"));
  assert.ok(text.includes("| Harbor Pine Media | 3 | $75000.00 | $75000.00 | $0.00 |"));
  assert.ok(text.includes("| Vireo Wellness Notes | 3 | $62.70 | $55.55 | $25.65 |"));
  // Largest total payout first.
  const table = text.slice(text.indexOf("Partners by total payout over the run:"));
  const names = table.split("\n").filter((row) => /^\| /.test(row)).slice(2).map((row) => cells(row)[0]);
  assert.deepEqual(names.slice(0, 3), ["Harbor Pine Media", "Northgate Deals", "Osprey Lane Digest"]);
  assert.equal(names.length, 8);
});

test("hostile period and partner names cannot break the Markdown tables or add a link", () => {
  const current = batch(pageDeal, [{ partner: "Only", gross: 1000 }]);
  const names = ["a | b", "[x](https://evil.example)", "<img src=x onerror=alert(1)>", "# heading\n| new | row |", "bob@evil.example", "`code` **bold**"];
  const rows = [];
  names.forEach((name) => names.forEach((period) => rows.push({ partner: name, period, gross: 1000 })));
  const result = periodRun(pageDeal, rows);
  const text = batchMarkdown({ deal: pageDeal, batch: current, run: { result, fileName: "a|b\n[x](http://evil.example).csv" } }, format);
  const section = text.slice(text.indexOf("### Several periods in one run"));
  const tableRows = section.split("\n").filter((row) => /^\| /.test(row));
  // 2 heading lines, 6 periods, 2 heading lines, 6 partners.
  assert.equal(tableRows.length, 16);
  for (const row of tableRows.slice(0, 8)) assert.equal(cells(row).length, 7, row);
  for (const row of tableRows.slice(8)) assert.equal(cells(row).length, 5, row);
  assert.doesNotMatch(section, /<img|<script|https?:\/\/|@[A-Za-z0-9]/);
  assert.doesNotMatch(section, /^#+ heading/m);
  assert.doesNotMatch(section, /(^|[^\\])\]\(/);
});

test("the page reads the periods file through the same reader and limits, and its sample holds no contact details", () => {
  const app = read("app.js");
  const html = read("index.html");
  assert.match(app, /function loadRun\(text, fileName\) \{\s*var file = readText\(text, fileName, byId\("run-error"\), byId\("run-status"\)\);/);
  assert.match(app, /loadFile\(event\.target\.files\[0\], loadRun, byId\("run-error"\), byId\("run-status"\)\);/);
  assert.match(app, /loadRun\(window\.RevShareSample\.periods\.text, window\.RevShareSample\.periods\.name\);/);
  // The period column is never guessed when no header names one.
  assert.match(app, /fillSelect\("run-period", file\.headers, guess\(file\.headers, PERIOD_PATTERNS\), "Choose the period column"\);/);
  assert.match(html, /<input id="run-file" class="offscreen" type="file" accept="\.csv,\.tsv,\.txt,text\/csv,text\/plain" \/>/);
  assert.match(html, /<div id="run" hidden>/);
  assert.match(html, /Up to 24 periods\./);
  // The download writes numbers and the page's fixed status words.
  const block = app.slice(app.indexOf("function exportRun"), app.indexOf("// The next period estimate."));
  assert.match(block, /\["Partner", "Period", "Gross revenue", "Payout", "Balance brought in", "Paid now", "Balance to carry forward", "Running total payout", "Running total paid", "Status", "Rows added up"\]/);
  assert.match(block, /saveCsv\(rows, "period-run\.csv"\);/);
  const text = sample.periods.text;
  assert.doesNotMatch(text, /@|https?:|www\.|\.(com|net|org|io)\b/i);
  const file = parse(text);
  for (const row of [file.headers].concat(file.rows)) {
    for (const cell of row) assert.doesNotMatch(cell, /\d{3}\D{0,2}\d{3}\D\d{4}/);
  }
  assert.equal(file.rows.length, 23);
});

test("the main file and its payouts are the same with or without a periods file", () => {
  // periodRun is given its own rows and never changes the deal or the options.
  const options = { rates: { EUR: 1.1 }, reporting: "USD" };
  const frozen = JSON.stringify([pageDeal, options]);
  const rows = sampleRows();
  const before = JSON.stringify(rows);
  periodRun(pageDeal, rows, options);
  assert.equal(JSON.stringify([pageDeal, options]), frozen);
  assert.equal(JSON.stringify(rows), before);
  // A batch with no balances map reads the balance from the file as before.
  const plain = batch(flat, [{ partner: "P", gross: 100, terms: { balance: "30" } }]);
  assert.equal(plain.rows[0].result.balance, 30);
  assert.equal(plain.rows[0].balanceFromFile, true);
});

test("24 periods of 2,000 partners are worked out quickly", () => {
  const rows = [];
  for (let period = 1; period <= 24; period++) for (let i = 0; i < 2000; i++) rows.push({ partner: "Partner " + i, period: "2026-" + String(period).padStart(2, "0"), gross: 100 + i });
  const started = Date.now();
  const run = periodRun(flat, rows);
  assert.equal(run.lines.length, 48000);
  assert.equal(run.totals.partners, 2000);
  assert.ok(Date.now() - started < 5000);
});
