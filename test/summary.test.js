// The Markdown summaries: what they write, that the figures agree with the
// math to the cent, and that nothing a partner file holds can add Markdown,
// HTML, a table cell, or a live link.
const test = require("node:test");
const assert = require("node:assert/strict");
const { parse } = require("../csv.js");
const { batch, calculate, afterWithholding, parseAmount } = require("../payout.js");
const { escapeMarkdown, batchMarkdown, dealMarkdown, MAX_VALUE, MAX_PARTNERS } = require("../summary.js");
require("../sample.js");
const sample = globalThis.RevShareSample;

// Formatters that show every amount to the cent, so a test can read it back.
const format = {
  money: (value) => (value < 0 ? "-$" : "$") + Math.abs(value).toFixed(2),
  percent: (value) => String(Math.round(value * 10) / 10) + "%",
  count: (number) => String(number),
  terms: (deal) => deal.rate + "% share" + (deal.withholding > 0 ? ", " + deal.withholding + "% withholding" : ""),
  status: (result) => (result.onHold ? "Held, payment on hold" : result.payable > 0 ? "Pay" : "Nothing to pay"),
};

const pageDeal = { model: "flat", rate: 30, tierMode: "marginal", tiers: [{ upTo: null, rate: 30 }], deductions: 5, guarantee: 0, cap: null, threshold: 50 };

// The cells of one table row, split on the pipes that are not escaped.
function cells(line) {
  return line.replace(/\\[\s\S]/g, "xx").split("|").slice(1, -1).map((cell) => cell.trim());
}

function sampleBatch(rate) {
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
  const rows = file.rows.map((row) => {
    const terms = {};
    for (const name of Object.keys(picked)) terms[name] = row[at(picked[name])];
    const item = { partner: row[at("Partner")], gross: parseAmount(row[at("Gross Revenue")]), terms, currency: row[at("Currency")] };
    item.adjust = row[at("Adjustment")].trim() === "" ? 0 : parseAmount(row[at("Adjustment")]);
    return item;
  });
  const deal = rate > 0 ? Object.assign({}, pageDeal, { withholding: rate }) : pageDeal;
  return { deal, batch: batch(deal, rows, { rates: { EUR: 1.1, GBP: 1.25 }, reporting: "USD" }) };
}

test("plain values pass through unchanged", () => {
  assert.equal(escapeMarkdown("Harbor Pine Media"), "Harbor Pine Media");
  assert.equal(escapeMarkdown("$84,200.00"), "$84,200.00");
  assert.equal(escapeMarkdown("-$700"), "-$700");
  assert.equal(escapeMarkdown(12), "12");
  assert.equal(escapeMarkdown(null), "");
});

test("a backslash is escaped first, so later escapes are not doubled", () => {
  assert.equal(escapeMarkdown("a\\b"), "a\\\\b");
  assert.equal(escapeMarkdown("a\\|b"), "a\\\\\\|b");
});

test("HTML is turned into entities and Markdown marks get a backslash", () => {
  assert.equal(escapeMarkdown('<img src=x onerror="alert(1)">'), '&lt;img src=x onerror="alert(1)"&gt;');
  assert.equal(escapeMarkdown("R&D &lt;"), "R&amp;D &amp;lt;");
  assert.equal(escapeMarkdown("a|b"), "a\\|b");
  assert.equal(escapeMarkdown("`code`"), "\\`code\\`");
  assert.equal(escapeMarkdown("**bold** _it_ ~~no~~"), "\\*\\*bold\\*\\* \\_it\\_ \\~\\~no\\~\\~");
  assert.equal(escapeMarkdown("[text](javascript:alert(1))"), "\\[text\\](javascript:alert(1))");
  assert.equal(escapeMarkdown("# Heading"), "\\# Heading");
});

test("line breaks and control characters become one space", () => {
  assert.equal(escapeMarkdown("one\r\ntwo\n\n# three\tfour"), "one two \\# three four");
  assert.doesNotMatch(escapeMarkdown("x\r\n| y |\r\n|---|"), /[\r\n]/);
});

test("a bare web address and a formula cell do not become a link", () => {
  assert.equal(escapeMarkdown("http://evil.example/a"), "http\\://evil.example/a");
  assert.equal(escapeMarkdown("HTTPS://evil.example"), "HTTPS\\://evil.example");
  assert.equal(escapeMarkdown("ftp://evil.example"), "ftp\\://evil.example");
  assert.equal(escapeMarkdown("mailto:someone@evil.example"), "mailto\\:someone@<!-- -->evil.example");
  assert.equal(escapeMarkdown("www.evil.example"), "www\\.evil.example");
  assert.equal(escapeMarkdown('=HYPERLINK("http://evil.example","Click")'), '=HYPERLINK("http\\://evil.example","Click")');
});

test("a bare email address or an at sign before a name does not become a link or a mention", () => {
  // A backslash or an entity is not enough: a renderer joins the text again
  // before it looks for an address. The empty comment splits the text.
  assert.equal(escapeMarkdown("bob@evil.example"), "bob@<!-- -->evil.example");
  assert.equal(escapeMarkdown("Pay @someone now"), "Pay @<!-- -->someone now");
  assert.equal(escapeMarkdown("a@b@c.example"), "a@<!-- -->b@<!-- -->c.example");
  // An at sign with nothing after it that could be an address is left alone.
  assert.equal(escapeMarkdown("5 @ $2"), "5 @ $2");
  assert.equal(escapeMarkdown("ends with @"), "ends with @");
  for (const name of ["bob@evil.example", "mailto:bob@evil.example", "<bob@evil.example>", "x\\@evil.example", "@team"]) {
    assert.doesNotMatch(escapeMarkdown(name), /@[A-Za-z0-9]/, name);
  }
  // In the summary of a partner file, the name and the file name both go through it.
  const { deal, batch: result } = sampleBatch(0);
  result.rows[0].partner = "payouts@evil.example";
  const text = batchMarkdown({ deal, batch: result, fileName: "from-bob@evil.example.csv" }, format);
  assert.match(text, /payouts@<!-- -->evil\.example/);
  assert.doesNotMatch(text, /@[A-Za-z0-9]/);
});

test("a 5,000 character name is cut to the limit", () => {
  assert.equal(MAX_VALUE, 80);
  assert.equal(escapeMarkdown("N".repeat(5000)), "N".repeat(80) + "...");
  // Cut first, then escaped, so an escape is never split.
  assert.equal(escapeMarkdown("|".repeat(5000)), "\\|".repeat(80) + "...");
  assert.doesNotMatch(escapeMarkdown("\u{1F600}".repeat(100)), /[\ud800-\udbff](?![\udc00-\udfff])/);
});

test("the sample summary has the totals, the hold, and withholding that agrees to the cent", () => {
  const { deal, batch: result } = sampleBatch(10);
  const text = batchMarkdown({ deal, batch: result, fileName: sample.name }, format);
  const lines = text.split("\n");
  assert.equal(lines[0], "## Rev share payout summary");
  assert.ok(lines.includes("- **Terms on the page:** 30% share, 10% withholding"));
  assert.ok(lines.includes("- **File:** sample-partners.csv"));
  assert.ok(lines.includes("- **Partners:** " + result.totals.partners));
  assert.ok(lines.includes("- **Gross revenue:** " + format.money(result.totals.gross)));
  assert.ok(lines.includes("- **Total payout:** " + format.money(result.totals.payout)));
  assert.ok(lines.includes("- **Paid now:** " + format.money(result.totals.payable)));
  assert.ok(lines.includes("- **Balance to carry forward:** " + format.money(result.totals.carry)));
  assert.ok(lines.includes("- **On hold:** 1 partner, " + format.money(result.payment.onHold) + " carried forward"));
  assert.ok(lines.includes("- **Withheld:** " + format.money(result.payment.withheld) + " from " + result.payment.withheldPartners + " partners"));
  assert.ok(lines.includes("- **Paid after withholding:** " + format.money(afterWithholding(result.totals.payable, result.payment.withheld))));
  assert.ok(lines.includes("Withholding is arithmetic only, not tax advice."));
  assert.equal(lines[lines.length - 2], "An estimate from the Rev Share and Payout Calculator. Not accounting or tax advice.");

  // The table: largest payout first, and each row's three amounts agree to the cent.
  const head = lines.indexOf("| Partner | Gross revenue | Payout | Status | Paid now | Withheld | Paid after withholding |");
  assert.ok(head > 0);
  const table = [];
  for (let i = head + 2; lines[i].startsWith("| "); i++) table.push(cells(lines[i]));
  assert.equal(table.length, Math.min(MAX_PARTNERS, result.rows.length));
  const amount = (cell) => Math.round(Number(cell.replace(/[$,]/g, "")) * 100);
  let last = Infinity;
  for (const row of table) {
    assert.equal(row.length, 7);
    assert.equal(amount(row[4]) - amount(row[5]), amount(row[6]), row.join(" / "));
    assert.ok(amount(row[2]) <= last);
    last = amount(row[2]);
  }
  assert.equal(table[0][0], "Harbor Pine Media");
  const held = table.find((row) => row[0] === "Redfern Home Guides");
  assert.deepEqual([held[3], held[4]], ["Held, payment on hold", "$0.00"]);
});

test("with no withholding the summary has no withholding lines and no tax note", () => {
  const file = parse(sample.text);
  const rows = file.rows.map((row) => ({ partner: row[1], gross: parseAmount(row[3]), terms: {} }));
  const result = batch(pageDeal, rows);
  const text = batchMarkdown({ deal: pageDeal, batch: result, fileName: "partners.csv" }, format);
  assert.doesNotMatch(text, /[Ww]ithh|tax advice\.\n\nAn estimate/);
  assert.match(text, /\| Partner \| Gross revenue \| Payout \| Status \| Paid now \|\n/);
  assert.doesNotMatch(text, /On hold/);
});

test("the table stops at 20 partners and counts the rest in one line", () => {
  const rows = [];
  for (let i = 1; i <= 57; i++) rows.push({ partner: "Partner " + i, gross: i * 1000, terms: {} });
  const result = batch(pageDeal, rows);
  const text = batchMarkdown({ deal: pageDeal, batch: result, fileName: "many.csv" }, format);
  const table = text.split("\n").filter((line) => line.startsWith("| Partner "));
  assert.equal(table.length, 21);
  assert.equal(cells(table[1])[0], "Partner 57");
  assert.equal(cells(table[20])[0], "Partner 38");
  assert.match(text, /\n37 more partners are not in this table\.\n/);
  assert.ok(text.includes("- **Partners:** 57"));
  const one = batchMarkdown({ deal: pageDeal, batch: batch(pageDeal, rows.slice(0, 21)), fileName: "" }, format);
  assert.match(one, /\n1 more partner is not in this table\.\n/);
  assert.doesNotMatch(one, /\*\*File:\*\*/);
});

test("hostile partner names and a hostile file name cannot break the table or add a link", () => {
  const hostile = [
    "a|b|c|d",
    "x\n| injected | row |\n## Heading",
    "`code` **bold** ~~gone~~",
    '<img src=x onerror="alert(1)">',
    "<script>alert(2)</script>",
    '=HYPERLINK("http://evil.example","Pay here")',
    "https://evil.example www.evil.example",
    "[click](https://evil.example)",
    "N".repeat(5000),
    "\\|",
    "",
  ];
  const rows = hostile.map((name, index) => ({ partner: name, gross: 1000 * (index + 1), terms: {} }));
  const result = batch(Object.assign({}, pageDeal, { withholding: 10 }), rows);
  const text = batchMarkdown(
    { deal: pageDeal, batch: result, fileName: 'evil|`x`<b>.csv\n# http://evil.example ' + "F".repeat(5000) },
    Object.assign({}, format, { terms: () => "30% share | <b>`x`</b>", status: () => "Pay | <i>" }),
  );
  const lines = text.split("\n");
  const table = lines.filter((line) => line.startsWith("| "));
  assert.equal(table.length, hostile.length + 2);
  for (const line of table) assert.equal(cells(line).length, 7, line);
  assert.deepEqual(lines.filter((line) => /^#/.test(line)), ["## Rev share payout summary", "### Deal terms", "### Totals", "### Top partners by payout"]);
  assert.doesNotMatch(text, /[<>]/);
  assert.doesNotMatch(text, /https?:\/\/|(^|[^\\])www\./m);
  // With the escaped characters taken out, no backtick, bracket, or tilde is left.
  assert.doesNotMatch(text.replace(/\\[\s\S]/g, ""), /`|\[|\]|~/);
  assert.ok(text.includes("| a\\|b\\|c\\|d |"));
  assert.ok(text.includes('| =HYPERLINK("http\\://evil.example","Pay here") |'));
  assert.ok(text.includes("| " + "N".repeat(MAX_VALUE) + "... |"));
  assert.ok(!text.includes("N".repeat(MAX_VALUE + 1)));
  assert.ok(!text.includes("F".repeat(MAX_VALUE + 1)));
  for (const line of lines) assert.ok(line.length < 400, `a line is ${line.length} characters long`);
});

test("the one deal summary has the terms and the result, and a proposed deal when there is one", () => {
  const result = calculate(pageDeal, 50000, 0);
  const text = dealMarkdown({ deal: pageDeal, result }, format);
  assert.equal(
    text,
    [
      "## Rev share deal summary",
      "",
      "### Deal terms",
      "",
      "- **Terms:** 30% share",
      "",
      "### Result, per month",
      "",
      "- **Gross revenue:** $50000.00",
      "- **Deductions:** 5% ($2500.00)",
      "- **Net revenue:** $47500.00",
      "- **Partner payout:** $14250.00 (28.5% of gross)",
      "- **Paid now:** $14250.00",
      "- **You keep:** $33250.00",
      "",
      "An estimate from the Rev Share and Payout Calculator. Not accounting or tax advice.",
      "",
    ].join("\n"),
  );
  const proposed = Object.assign({}, pageDeal, { rate: 35 });
  const next = calculate(proposed, 50000, 0);
  const both = dealMarkdown(
    { deal: pageDeal, result, proposed, comparison: { proposed: next, payoutChange: next.payout - result.payout, keepChange: next.keep - result.keep } },
    format,
  );
  assert.match(both, /### Proposed deal at the same revenue\n\n- \*\*Terms:\*\* 35% share\n- \*\*Partner payout:\*\* \$16625\.00 \(\+\$2375\.00\)\n- \*\*You keep:\*\* \$30875\.00 \(-\$2375\.00\)\n/);
});

test("an @ before a letter or a digit of any script, not only an unaccented one, cannot become a mention in the Markdown", () => {
  assert.equal(escapeMarkdown("ask @\u00e9mile about it"), "ask @<!-- -->\u00e9mile about it");
  assert.equal(escapeMarkdown("@\u03a9mega and odette@\u00e9cole.example"), "@<!-- -->\u03a9mega and odette@<!-- -->\u00e9cole.example");
  assert.equal(escapeMarkdown("cc @\u043e\u043b\u044c\u0433\u0430 and @\u0663abc"), "cc @<!-- -->\u043e\u043b\u044c\u0433\u0430 and @<!-- -->\u0663abc");
  // An @ before a space or a mark is still left as it is.
  assert.equal(escapeMarkdown("5 @ 10, @"), "5 @ 10, @");
});
