# Rev Share and Payout Calculator

Model a revenue share deal with a partner, affiliate, creator, or publisher. See what they earn and what you keep, test a new deal against the current one, and work out payouts for every partner from a CSV.

Everything runs in your browser. Your deal terms and partner revenue are never uploaded. No signup, no API keys, no tracking.

**[Try the live demo](https://shenrydev.github.io/rev-share-payout-calculator/)**

[![The calculator showing a tiered revenue share deal, the partner payout, and a tier breakdown](docs/screenshot.png)](https://shenrydev.github.io/rev-share-payout-calculator/)

## What it does

- **Models the deal you actually have:** one flat rate, or up to 8 tiers by revenue.
- **Handles both kinds of tier:** each rate applies only to the revenue inside its tier, or the reached tier's rate applies to all revenue. These pay very different amounts, and contracts are often vague about which one is meant.
- **Covers the fine print:** deductions before the split, a minimum guarantee, a payout cap, and a payout threshold.
- **Carries held balances forward:** enter what a partner is owed from earlier months. It is added to this month's payout and paid once the total reaches the threshold.
- **Shows both sides:** the partner's payout, what you keep, and the effective rate on gross revenue.
- **Explains the number:** a tier breakdown shows how much revenue fell in each tier and what it paid.
- **Compares two deals:** put a proposed deal next to the current one. See the change per month and per year.
- **Finds the break-even:** how much revenue the new deal needs before you, and the partner, are no worse off than today.
- **Charts the deal across revenue:** see the payout and what you keep from zero to twice the revenue you entered, with tier boundaries and the points where the guarantee and the cap take over marked.
- **Runs the whole partner list:** upload a CSV of partners and revenue. Get each payout, who is held under the threshold, and the totals.
- **Reads each partner's own terms:** the CSV can carry a share rate or tiers, deductions, guarantee, cap, threshold, and held balance per partner. Blank cells use the deal on the page.
- **Reads tiers per partner:** one cell such as `20% to 10000; 30% to 50000; 40% above` gives that partner its own tiers.
- **Adds up rows for the same partner:** for files with one row per product or per invoice. The guarantee, cap, threshold, and held balance then apply once per partner.
- **Reports bad rows:** a row with a value it cannot use is skipped and listed with its row number and the reason. So is a partner whose rows carry different terms.
- **Exports the payout sheet:** download a CSV with payout, amount paid now, amount held, the balance to carry forward, the terms used, and status for every partner.
- **Makes a statement per partner:** a plain view of how one partner's payout was worked out, to print or save as a PDF from the print dialog. One more download holds every partner's statement.
- **Copies a summary:** one click gives you plain text for an email or a deal note.

Press **Try it with sample data** on the page to see the partner list work on made-up partners first. The sample has partners with their own terms, one with its own tiers, one split over two rows, and two rows that are skipped. [What the sample shows](#what-the-sample-shows) has the numbers.

## Use it

**Option 1: use the [live demo](https://shenrydev.github.io/rev-share-payout-calculator/).** Nothing to install.

**Option 2: download and open.**

1. Click the green **Code** button on GitHub, then **Download ZIP**.
2. Unzip it.
3. Double-click `index.html`.

**Option 3: run it from a terminal.**

```bash
git clone https://github.com/shenrydev/rev-share-payout-calculator.git
```

```bash
cd rev-share-payout-calculator && python3 -m http.server 8000
```

Then open `http://localhost:8000`.

## How the math works

The payout is worked out in six steps, in this order.

| Step | What happens | Example |
|---|---|---|
| 1. Deductions | A percentage is taken off gross revenue for fees, refunds, and chargebacks. What is left is net revenue. | $40,000 gross, 5% deductions, $38,000 net |
| 2. Share | The flat rate or the tiers are applied to net revenue. | 30% of $38,000 is $11,400 |
| 3. Minimum guarantee | If the share is under the guarantee, the partner gets the guarantee. | Share $800, guarantee $1,000, payout $1,000 |
| 4. Cap | If the payout is over the cap, the partner gets the cap. | Share $11,400, cap $10,000, payout $10,000 |
| 5. Held balance | Any balance held from earlier months is added to the payout. | Payout $28.50, held balance $30, total $58.50 |
| 6. Threshold | A total under the threshold is held, not paid. A total at or over it is paid in full. | Total $58.50, threshold $50, paid |

**You keep** is net revenue minus the payout. It can be negative when a guarantee is larger than the net revenue the partner brought in. The page says so when that happens.

**Effective rate** is the payout divided by gross revenue. It is the one number that lets you compare deals with different shapes.

### The two kinds of tier

Take tiers of 20% up to $10,000, 30% up to $50,000, and 40% above that, with $38,000 of net revenue.

| How tiers apply | Working | Payout |
|---|---|---|
| Each rate applies only to revenue inside its tier | 20% of the first $10,000, plus 30% of the next $28,000 | $10,400 |
| The reached tier's rate applies to all revenue | $38,000 is in the 30% tier, so 30% of all of it | $11,400 |

With the second kind, crossing a tier line gives the partner a jump in pay. One more dollar of revenue can cost you hundreds. The calculator lets you see that before you sign.

### Held balances

A payout under the threshold is not lost. It is owed and waits. Enter it next month as **Balance held from earlier months**.

- This month's payout and the held balance are added.
- If the total reaches the threshold, the whole total is paid and the balance goes back to zero.
- If not, nothing is paid and the total is the new balance to carry forward.
- The guarantee and the cap apply to this month's payout before the held balance is added. A cap never cuts into money already owed, and a held balance never counts toward a guarantee.
- **You keep** and the effective rate are about this month's revenue and payout. A held balance does not change them.

Example with a 30% share, 5% deductions, and a $50 threshold: $100 of gross revenue gives a $28.50 payout. With no balance it is held, and $28.50 is carried forward. With $15 held it is still held, and $43.50 is carried forward. With $30 held the total is $58.50, so $58.50 is paid and nothing is carried.

The page shows three amounts: **Paid now**, **Held now** (the part of this month's payout that is not paid), and **Balance to carry forward**.

### The revenue chart

Section 3 of the page draws the partner payout and what you keep for gross revenue from zero to twice the amount you entered. If the amount is zero, it runs to $10,000.

- A vertical line marks the revenue you entered.
- Dotted lines mark tier boundaries. Tiers are set on net revenue, so the chart shows where they fall in gross revenue.
- Points mark where the guarantee stops setting the payout and where the cap starts.
- When the comparison is on, the proposed deal is drawn with its own line patterns.
- Under the chart, a numbered list gives each marked point, and a table gives the same numbers at five revenue points.

A held balance is not part of the chart.

### Break-even

When you compare two deals, the calculator searches for the lowest gross revenue at which the proposed deal leaves you keeping at least what you keep today. It does the same for what the partner earns. It looks up to 100 times today's revenue and tells you if there is no such point. It assumes nothing changes except the partner's revenue.

### Payouts for every partner

The CSV needs a partner name column and a revenue column. The page guesses both and you can change them. Comma, semicolon, tab, and pipe separated files all work, up to 20 MB and 50,000 rows.

- Amounts such as `$84,200.00` and `84200` are both read.
- Each row is its own payout unless you choose to add up rows for the same partner. See [Several rows for one partner](#several-rows-for-one-partner).
- If you turn on the comparison, each partner also gets the proposed payout and the change. The proposed deal is applied to every partner as it is on the page.

#### Terms per partner

The file can carry any of these optional columns. The page guesses them from the headers and you can change each one, or set it to **Not in the file**.

| Column picker | What the cell holds | Example |
|---|---|---|
| Share rate column (%) | A flat share of net revenue, 0 to 100 | `35%` or `35` |
| Tiers column | This partner's own tiers, written as text | `20% to 10000; 30% to 50000; 40% above` |
| Deductions column (%) | Percent taken off gross revenue, 0 to 100 | `2%` |
| Minimum guarantee column ($) | The least this partner is paid | `$10,000` |
| Cap column ($) | The most this partner is paid | `25000` |
| Payout threshold column ($) | Totals under this are held | `$1,000` |
| Held balance column ($) | What this partner is owed from earlier months | `$18.50` |

- A blank cell uses the deal on the page for that term.
- Write rates as percents: `35` or `35%`. A rate between 0 and 1 with no percent sign, such as `0.35`, could be a fraction, so that row is skipped and listed with the reason. Write `0.35%` if you mean under 1%.
- A partner with its own share rate is paid that flat rate, not the page's tiers.
- A partner with its own tiers is paid those tiers, not the page's rate or tiers.
- A row with both a share rate and tiers is skipped and listed. The page does not pick one.
- A blank held balance means none.
- The tiers column is picked for you only when its header is `Tiers`, `Share tiers`, `Rate tiers`, or `Payout tiers`. Pick it yourself for any other header.
- The results table and the download show the terms each partner got and which of them came from the file.

#### Tiers per partner

A tiers cell lists the tiers in rising order, with a semicolon between them.

| Part | How to write it | Example |
|---|---|---|
| Every tier but the last | A rate, the word `to`, and the net revenue the tier runs up to | `20% to 10000` |
| The last tier | A rate and the word `above` | `40% above` |
| One tier only | A rate and the word `above` | `30% above` |
| How the tiers apply, optional | `(marginal)` or `(whole)` after the last tier | `20% to 10000; 40% above (whole)` |

- `(marginal)` means each rate applies only to the revenue inside its tier. It is used when the cell says neither.
- `(whole)` means the reached tier's rate applies to all revenue.
- Amounts can be written `10000`, `10,000`, or `$10,000`. Tiers are set on net revenue, as they are on the page.
- The limits are the page's: 8 tiers at most, each amount higher than the one before, rates from 0 to 100, and a last tier with no upper amount.
- The rule for fractions is the same as for a flat rate. `0.2 to 10000` is refused. Write `20% to 10000`, or `0.2% to 10000` if you mean under 1%.
- A cell that breaks a rule skips the row. The reason names the tier and the part that is wrong, such as "the amount in tier 2 of the tiers is not higher than the tier before it".

Example from the sample file: Sable Creek Studio has `20% to 10000; 30% to 50000; 40% above` and $58,600 of gross revenue. The page's 5% deductions leave $55,670 of net revenue. The tiers pay 20% of the first $10,000 ($2,000), 30% of the next $40,000 ($12,000), and 40% of the last $5,670 ($2,268). The payout is $16,268.

#### Several rows for one partner

Above the terms, **Rows for the same partner** has two choices.

- **Each row is its own payout.** This is the default. Every row gets its own guarantee, cap, and threshold check.
- **Add up rows for the same partner.** Rows are grouped by partner name, revenue is summed, and the guarantee, cap, threshold, and held balance apply once to the sum.

How adding up works:

- Two names are the same partner when they match after ignoring letter case and spaces at either end. `Harbor Pine`, `harbor pine`, and ` HARBOR PINE ` are one partner. `Harbor  Pine` with two spaces inside is another.
- A row with no partner name is never joined to another row.
- A term can be blank on some of a partner's rows and set on others. `35` and `35%` are the same rate, and `$1,000` and `1000` are the same amount.
- If two rows of one partner set a term to different values, the whole partner is skipped and listed with the reason, such as "its rows have different share rates". The page never picks one. This goes for the held balance too. Put it on one row, or put the same amount on each.
- If one row of a partner has revenue or a term that cannot be read, the whole partner is skipped and listed. Paying on part of the revenue would be a quiet underpayment.
- The note under the totals says how many rows were added up into how many partners. The table and the download get a **Rows added up** column.
- When rows are not added up, the note says how many partner names are on more than one row.

Example from the sample file: Fennel Yard Guides has two rows, $90 and $110. On their own they pay $25.65 and $31.35. Both are under the $50 threshold, so both are held. Added up, $200 pays $57, which is over the threshold and is paid.

#### Rows that are skipped

A row is skipped, not guessed at, when its revenue or one of its terms cannot be used: not a number, negative, a rate over 100%, a cap lower than the guarantee, a tiers cell that breaks a rule, or both a share rate and tiers. The page lists each skipped row with its row number in the file and the reason. Skipped rows are not in the totals or the downloads.

When rows are added up, a partner is skipped whole. The list gives the partner's first row number and how many more rows it has.

#### Partner statements

Each row of the partner table has a **Statement** button. It opens a plain statement for that one partner in place of the rest of the page.

| Line | When it is there |
|---|---|
| Gross revenue, deductions, net revenue | Always. Says how many rows were added up, if more than one. |
| Share | One line for a flat rate. One line per tier, plus a total, for tiers. |
| Minimum guarantee or cap | Only when it changed the payout. The amount is the change. |
| Payout for this period | Always |
| Held balance brought in, paid now, balance carried forward | Always |
| Terms used | Each term, its value, and whether it came from the file or the page |

- **Print** opens the browser's print dialog. Only the statement prints, dark on white, with no buttons. Choose "Save as PDF" there if you want a file.
- **Back to all partners**, or the Escape key, returns to the table at the row you came from.
- The statement has no logo, no addresses, and no payment details. It says it is an estimate worked out from the terms entered, not an invoice.
- Amounts are shown the way the rest of the page shows them: to the cent under $1,000, to the dollar above.
- **Download statements as CSV** saves `partner-statements.csv` with the statements of every partner in the table: one line of the file per line of the statement, with the columns Partner, Section, Line, Detail, and Amount. Amounts there are to the cent.

#### The download

`partner-payouts.csv` has one row per partner with these columns: Partner, Gross revenue, Deductions, Net revenue, Payout, Held balance in, Paid now, Held, Balance to carry forward, Effective rate %, Status, Share type, Share rate %, Tiers, Deductions %, Minimum guarantee, Cap, Payout threshold, Terms from the file. When rows are added up it also has Rows added up. With the comparison on it also has Proposed payout and Change.

Tiers are written in the form the page reads, such as `20% to 10000; 30% to 50000; 40% above (marginal)`, so the file reads back the same way.

To build next month's file, keep **Balance to carry forward** next to each partner and put in the new revenue. The page picks that column as the held balance. If you upload the download as it is, the page also reads its terms columns as each partner's own terms. Set those pickers to **Not in the file** if you want the deal on the page to apply.

#### What the sample shows

These are example numbers. They come from running the page on the made-up sample file with the deal the page opens with: a 30% flat share, 5% deductions, and a $50 threshold. A test checks them.

| | Each row is its own payout | Rows added up |
|---|---|---|
| Rows in the file | 18 | 18 |
| Payouts worked out | 16 | 15 partners |
| Rows skipped | 2 | 2 |
| Gross revenue | $327,106.50 | $327,106.50 |
| Total payout | $97,472.34 | $97,472.34 |
| Paid now | $96,501.89 | $96,558.89 |
| Balance to carry forward | $1,000.95, for 4 payouts | $943.95, for 2 partners |

- The page shows large amounts to the dollar, so it reads $327,107 and $97,472.
- Added up, the 18 rows make 17 partners. Two are skipped, one for revenue that is not a number and one for a share rate over 100%.
- The $57 difference in what is paid now is Fennel Yard Guides, held as two rows and paid as one.

## What it does not do

- **Pay anyone.** It has no connection to any billing, payment, or partner system.
- **Match partner names that are spelled differently.** Adding up rows matches names by letter case and outer spaces only. `Harbor Pine Media` and `Harbor Pine Media Inc` are two partners. It does not match on a partner ID column.
- **Resolve rows that disagree.** A partner whose rows carry different terms is skipped, not paid on a guess. Fix the file and load it again.
- **Apply terms row by row and then add up.** When rows are added up, the tiers, the guarantee, and the cap apply to the partner's total, not to each row. Use the default choice if each row is its own deal.
- **Issue invoices.** A statement is an estimate from the terms entered. It has no invoice number, dates, tax lines, or payment details, and nothing is sent to the partner.
- **Keep statement files small.** The statements download has 15 or more lines per partner. For tens of thousands of partners it is a large file and takes a moment to build.
- **Remove a cap or guarantee for one partner.** A blank cell means "use the page". If the page has a cap, a file cannot say "no cap" for one partner.
- **Proposed tiers per partner.** The proposed deal in the comparison is applied to every partner as it is on the page.
- **Remember balances for you.** Nothing is saved. You bring each partner's held balance in, by typing it or in a CSV column, and take the new balance out in the download.
- **Negative balances.** It does not model clawbacks or amounts a partner owes you.
- **Currencies other than US dollars.** The math works for any currency. The page shows a dollar sign.
- **Tax, withholding, or accounting treatment.** This is a planning tool. Check it against your contract before you pay anyone.

## Security

Your numbers never leave your browser, and the browser enforces that. The export is protected against spreadsheet formula injection. Details and how to verify it are in [SECURITY.md](SECURITY.md).

## Run the tests

Needs Node 20 or newer. No install step.

```bash
node --test
```

## Files

| File | What it is |
|---|---|
| `index.html` | The page |
| `payout.js` | The revenue share math: tiers, guarantee, cap, threshold, held balances, terms and tiers per partner, adding up rows, statement lines, comparison, break-even, and the chart series |
| `csv.js` | Reads and writes CSV, with no dependencies |
| `app.js` | Connects the page to the math |
| `sample.js` | Made-up partners for the sample button |
| `guard.js` | Keeps the page hidden if another site tries to embed it |
| `style.css` | Styles, light and dark |
| `test/` | Tests for the math, the CSV reader, the sample file's numbers, and the security promises |

## Want payouts that run themselves?

A calculator answers "what if". Running payouts every month takes clean revenue data, deal terms stored where a system can read them, and checks before money moves.

- **Guidebook:** a step-by-step guide to partner deal design and payout operations is in progress.
- **Build it with me:** [start a conversation](https://seankhenry.com/?intent=project#contact).

More tools in this series: [Speed-to-Lead Calculator](https://github.com/shenrydev/speed-to-lead-calculator) and [CRM Dedupe Auditor](https://github.com/shenrydev/crm-dedupe-auditor).

## License

MIT. See [LICENSE](LICENSE).
