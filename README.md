# Rev Share and Payout Calculator

Model a revenue share deal with a partner, affiliate, creator, or publisher. See what they earn and what you keep, test a new deal against the current one, and work out payouts for every partner from a CSV.

Everything runs in your browser. Your deal terms and partner revenue are never uploaded. No signup, no API keys, no tracking.

**[Try the live demo](https://shenrydev.github.io/rev-share-payout-calculator/)**

[![The payouts for the made-up sample partners with a 10% default withholding: 17 partners, $96,234 paid now, $9,623 withheld, $86,611 paid after withholding, payout concentration, the Copy summary as Markdown button, and the payout table with its Partner ID column](docs/screenshot.png)](https://shenrydev.github.io/rev-share-payout-calculator/)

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
- **Compares two periods:** load last period's file next to this one. See each partner's change in gross revenue and payout, as an amount and a percent, plus new partners and partners that dropped out.
- **Converts a currency per partner:** the CSV can carry a three-letter currency code per row. You type the rate for each code. No rate is looked up or built in.
- **Handles refunds and clawbacks:** revenue below zero and an adjustment column lower a payout. A payout that ends below zero is not paid and is carried forward as a negative balance.
- **Takes adjustments from a second file:** load a small CSV of partner, amount, and reason. Each line is added to that partner's payout, listed on the statement with its reason, and a line that names no partner in the file is reported, not applied.
- **Shows payout concentration:** the share of the payouts that goes to the largest partner, the largest 3, and the largest 5, and how many partners get half.
- **Estimates the next period:** type the change in revenue you expect, as one percent for every partner, a percent per partner in the file, or next period's revenue in the file. Each partner's estimated next payout is worked out under the same rules and shown next to this period's. It is your assumption run through the math, labelled as an estimate everywhere it appears.
- **Runs several periods at once:** load one CSV with a period on every row, up to 24 periods. Each partner gets its payout per period and a running total, and what it carries out of one period, held or negative, comes into its next one.
- **Applies tiers year to date across a run:** one checkbox makes each partner's tier position cumulative across the periods of the run, so a period's revenue is paid at the rates its running total reaches. It is off unless you turn it on, the page always says which way tiers were applied, and the arithmetic is shown per period.
- **Matches partners by an ID column:** pick a partner ID column and partners are matched by the ID, not the name, in the partner file, the adjustments file, last period's file, and the periods run. A renamed partner keeps one history. The latest name is shown and the earlier names are listed. With no ID column everything works by name as before.
- **Recoups an advance:** the CSV can carry an advance per partner and a recoupment percent. The advance is recouped from the partner's payout until none is left, with an "Advance recouped this period" and an "Unrecouped advance balance" line on the results, the statement, the downloads, and the Markdown summary. In a periods run what is left flows from period to period.
- **Tries a what-if on every partner's terms:** move every share rate by a few points, move the tier boundaries, or set a cap, and see each payout as it is next to the what-if, with the difference. Nothing changes until you press Apply.
- **Holds a payment back:** mark a partner on hold in the CSV. Nothing is paid to that partner this period, and the amount is carried forward and shown as "Held, payment on hold".
- **Works out withholding:** a percent held back from what is paid now, per partner from a CSV column or as a default typed on the page. It gets its own line on the statement and its own columns in the download. This is arithmetic only. It is not tax advice.
- **Reports bad rows:** a row with a value it cannot use is skipped and listed with its row number and the reason. So is a partner whose rows carry different terms.
- **Exports the payout sheet:** download a CSV with payout, amount paid now, amount held, the balance to carry forward, the terms used, and status for every partner. More downloads hold the comparison with last period, a what-if, and the several periods run.
- **Makes a statement per partner:** a plain view of how one partner's payout was worked out, to print or save as a PDF from the print dialog. One more download holds every partner's statement.
- **Prints every statement at once:** one button lays out all the statements, one partner to a page, and opens the print dialog.
- **Copies a summary:** one click gives you plain text for an email or a deal note.
- **Copies a summary as Markdown:** one button puts the deal, or the whole partner file, on the clipboard as Markdown for a ticket, a doc, or a chat: the terms, the totals, holds, withholding, and a table of the top 20 partners by payout.

Press **Try it with sample data** on the page to see the partner list work on made-up partners first. The sample has partners with their own terms, one with its own tiers, one split over two rows, two paid in other currencies, one with a clawback, one on hold, one with withholding, and two rows that are skipped. **Try it with sample adjustments** loads a made-up adjustments file on top of it. **Try it with a sample last period** then loads a made-up payouts file to compare with. **Try it with three sample periods** loads a made-up file with three periods. **Try it with sample tiers, an advance, and a renamed partner** loads a second made-up periods file for [year-to-date tiers](#year-to-date-tiers), [advances](#advances), and [a partner ID column](#a-partner-id-column). [What the sample shows](#what-the-sample-shows) has the numbers.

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

## Copy a summary as Markdown

There are two **Copy summary as Markdown** buttons.

- Under **Results**, the button copies the one deal on the page: its terms, gross and net revenue, the payout, what is paid now, and what you keep. With a proposed deal on, that deal and the change are added.
- Under the partner file's totals, the button copies the whole file: the terms on the page, the file name, partners, gross revenue, total payout, what you keep, paid now, and the balance carried forward. Partners on hold and the amount carried for them get a line. When withholding is used, so do the amount withheld and the amount paid after withholding, with the note that it is arithmetic only, not tax advice. A table lists the 20 partners with the largest payouts, and one line counts the rest.

With a [next period estimate](#estimate-the-next-period) on, the file's summary gets a **Next period estimate** section: the line that says it is an estimate from your own assumption, what the assumption is, and gross revenue, total payout, and paid now for this period and the next side by side. The partner table gets two more columns, **Assumption** and **Payout, next period (estimate)**.

With a [what-if](#what-if-change-the-terms-and-compare) typed and not applied, the file's summary gets a **What-if** section: the line that says it is not applied, the change in words, and the total payout, what you keep, and paid now as they are and under the what-if. The partner table gets two more columns, **Payout, what-if** and **Difference, what-if**. An applied what-if is named on one line with the terms.

With a [periods file](#several-periods-in-one-run) loaded, the summary gets a **Several periods in one run** section: the totals of the run, one table row per period with a running total, and the 20 partners with the largest total payout. A **Tiers** line always says which way tiers were applied: each period on its own, or year to date.

When a [partner ID column](#a-partner-id-column) is picked, a **Partners matched by** line says so and counts the payouts that are for a partner with more than one name. When the file has an [advance](#advances), the summary gets an **Advance recouped this period** line and an **Unrecouped advance balance** line, the run section gets the same two for all periods, and the period table gets two more columns at its end.

The figures are the ones on the page, written the same way. The page shows "Copied." when the text is on the clipboard. If the browser has no clipboard or refuses, the text appears in a read-only box, already selected, so you can copy it by hand.

Partner names and the file name are made safe before they go into the Markdown. Characters that Markdown or HTML would act on are escaped, line breaks become spaces, a web address or an email address is broken so it does not turn into a link, and a name longer than 80 characters is cut. An email address is broken with an empty HTML comment, `@<!-- -->`, which shows nothing where Markdown is rendered. The summary is text on your clipboard. Nothing is sent anywhere.

From the made-up sample with a 10% default withholding:

```
- **Paid now:** $96,234
- **On hold:** 1 partner, $267.90 carried forward
- **Withheld:** $9,623 from 10 partners
- **Paid after withholding:** $86,611
```

## How the math works

The payout is worked out in these steps, in this order.

| Step | What happens | Example |
|---|---|---|
| 1. Deductions | A percentage is taken off gross revenue for fees, refunds, and chargebacks. What is left is net revenue. | $40,000 gross, 5% deductions, $38,000 net |
| 2. Share | The flat rate or the tiers are applied to net revenue. | 30% of $38,000 is $11,400 |
| 3. Minimum guarantee | If the share is under the guarantee, the partner gets the guarantee. | Share $800, guarantee $1,000, payout $1,000 |
| 4. Cap | If the payout is over the cap, the partner gets the cap. | Share $11,400, cap $10,000, payout $10,000 |
| 5. Held balance | Any balance held from earlier months is added to the payout. | Payout $28.50, held balance $30, total $58.50 |
| 6. Threshold | A total under the threshold is held, not paid. A total at or over it is paid in full. | Total $58.50, threshold $50, paid |

A partner file can add refunds, an adjustment, and a negative balance to these steps. [Refunds, clawbacks, and negative balances](#refunds-clawbacks-and-negative-balances) says where each one goes. A hold and withholding come after step 6. See [Payment holds](#payment-holds) and [Withholding](#withholding).

No amount is rounded between steps. Every step works on the full number, and an amount is rounded once, when the page shows it or writes it to a file. On the page an amount is rounded to the cent: a whole amount is written without cents and any other amount with them, at any size, so amounts that add up in the math add up on screen. The Markdown summary uses the same format. The downloads are to the cent.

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

- Amounts such as `$84,200.00` and `84200` are both read. An amount below zero, written `-400` or `(400.00)`, is a refund.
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
| Held balance column ($) | What this partner is owed from earlier months. Below zero for a negative balance. | `$18.50` or `-200` |

- A blank cell uses the deal on the page for that term.
- Write rates as percents: `35` or `35%`. A rate between 0 and 1 with no percent sign, such as `0.35`, could be a fraction, so that row is skipped and listed with the reason. Write `0.35%` if you mean under 1%.
- A partner with its own share rate is paid that flat rate, not the page's tiers.
- A partner with its own tiers is paid those tiers, not the page's rate or tiers.
- A row with both a share rate and tiers is skipped and listed. The page does not pick one.
- A blank held balance means none. A balance below zero is a negative balance left by a clawback. See [Refunds, clawbacks, and negative balances](#refunds-clawbacks-and-negative-balances).
- The tiers column is picked for you only when its header is `Tiers`, `Share tiers`, `Rate tiers`, or `Payout tiers`. Pick it yourself for any other header.
- The results table and the download show the terms each partner got and which of them came from the file.
- Two more optional columns, a payment hold and a withholding rate, have their own sections: [Payment holds](#payment-holds) and [Withholding](#withholding). So do a partner ID column and the two advance columns: [A partner ID column](#a-partner-id-column) and [Advances](#advances).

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

- Two names are the same partner when they match after ignoring letter case and spaces at either end. `Harbor Pine`, `harbor pine`, and ` HARBOR PINE ` are one partner. `Harbor  Pine` with two spaces inside is another. With a [partner ID column](#a-partner-id-column) picked, rows with the same ID are one partner whatever their names.
- A row with no partner name is never joined to another row, unless it has a partner ID.
- A term can be blank on some of a partner's rows and set on others. `35` and `35%` are the same rate, and `$1,000` and `1000` are the same amount.
- If two rows of one partner set a term to different values, the whole partner is skipped and listed with the reason, such as "its rows have different share rates". The page never picks one. This goes for the held balance too. Put it on one row, or put the same amount on each.
- If one row of a partner has revenue or a term that cannot be read, the whole partner is skipped and listed. Paying on part of the revenue would be a quiet underpayment.
- The note under the totals says how many rows were added up into how many partners. The table and the download get a **Rows added up** column.
- When rows are not added up, the note says how many partner names are on more than one row.

Example from the sample file: Fennel Yard Guides has two rows, $90 and $110. On their own they pay $25.65 and $31.35. Both are under the $50 threshold, so both are held. Added up, $200 pays $57, which is over the threshold and is paid.

#### A currency per partner

**Currency column** is optional. Each cell holds a three-letter code such as `EUR`, in any letter case.

- A blank cell means the reporting currency. So does a cell with the code in **Reporting currency code**, which starts as `USD`.
- Under the column pickers, the page lists one field for every other code it finds in the file. Type what one unit of that currency is worth in the reporting currency. For example, if 1 EUR is worth 1.10 in your reporting currency, type `1.1`.
- No rate is fetched, built in, or filled in for you. The fields start empty.
- A row whose currency has no rate is skipped and listed with the reason, such as "no rate was entered for EUR". It is never paid on a guess. So is a row whose currency cell is not a three-letter code.
- Revenue and the adjustment are converted, row by row, before anything is added up. One partner can have rows in different currencies.
- Terms and balances in the file are always in the reporting currency: the guarantee, the cap, the threshold, tier amounts, and the held balance. They are not converted.
- When rows are added up and one row of a partner has no rate, the whole partner is skipped.
- The results table gets a **Revenue as it came in** column. The statement shows the amount in its own currency, the rate, and the converted amount.
- The page shows reporting amounts with a dollar sign whatever the reporting code is.
- A converted amount is not rounded when it is converted. It is rounded once, when it is shown or written.

Example from the sample file, with a made-up rate of 1.1 typed for EUR: Wren Hollow Journal has EUR 5,200.00 of gross revenue. That is $5,720.00. The page's 5% deductions leave $5,434.00, and the 30% share pays $1,630.20.

#### Refunds, clawbacks, and negative balances

A partner file can lower a payout in two ways.

- **A refund** is a revenue amount below zero, written `-400`, `-$400.00`, or `(400.00)`. It is revenue that came back.
- **An adjustment** is an amount in the optional **Adjustment column**. It is added to the payout. Write a clawback as a negative amount. A positive amount adds to the payout. A blank cell means none.

These are the rules, in the order they apply.

| Rule | What happens | Example, with a 30% share and 5% deductions |
|---|---|---|
| 1. Refunds lower revenue | Refunds are part of gross revenue. Deductions and the share are worked out on what is left. With tiers, a refund comes off the top tier first. | $1,000 of revenue and a $400 refund is $600 of gross revenue and a $171 share |
| 2. Revenue below zero | When refunds are larger than revenue, the share is negative, at the flat rate or at the first tier's rate. | A $200 refund alone is a share of -$57 |
| 3. The guarantee does not cover a clawback | The guarantee looks at the share on revenue before refunds. What refunds took off the share still comes off after the guarantee. So does a negative adjustment. | Guarantee $1,000: the share before refunds is $285, so the guarantee adds $715. The refund took $114 off the share. The payout is $886, not $1,000 |
| 4. The adjustment | It is added after the guarantee and before the cap. | Share $182.40, guarantee $500, adjustment -$700: the payout is -$200 |
| 5. The cap comes last | The cap applies after refunds and adjustments, and it only ever lowers a payout. A clawback comes off the uncapped amount first. | Share $28,500, cap $25,000, adjustment -$2,000: $26,500 is still over the cap, so the payout is $25,000 |
| 6. Below zero is not paid | The payout and the balance brought in are added. A total below zero is not paid and not held. It is carried forward as a negative balance. The threshold plays no part. | Payout -$200, no balance: nothing is paid and -$200 is carried forward |
| 7. A negative balance comes off first | A balance below zero in the held balance column comes off this period's payout before the threshold is checked. | Payout $300, balance -$200, threshold $50: $100 is paid |
| 8. The guarantee and the cap never see the balance | They apply to this period's payout only, as they do for a held balance. A guarantee does not wipe out a negative balance and a cap does not grow to make room for one. | Guarantee $1,000, balance -$200: $800 is paid |

More on these rules:

- When no guarantee is in play, a refund is simply less revenue.
- When each row is its own payout, a refund row is its own payout too. Its share is negative and it is carried forward as a negative balance. Choose **Add up rows for the same partner** to set a refund against that partner's revenue.
- A total within half a cent of zero counts as zero. Nothing is paid or carried, so a payout that clears a negative balance exactly closes it.
- **You keep** is net revenue minus the payout. A negative payout adds to it.
- The effective rate is shown as 0% when gross revenue is not above zero.
- The note under the totals says how much refunds and clawbacks took off, and how many partners end below zero. The table gets a **Clawbacks and adjustments** column.
- In the download, **Balance to carry forward** is negative for these partners. Next period the page reads it back from that column, the same way it reads a held balance.
- The statement shows each step on its own line: revenue before refunds, refunds, the share, what the guarantee added, the adjustment, and what the cap took off. Those lines add up to the payout.
- The form at the top of the page, for one deal, does not take refunds or a negative balance. They are read from a partner file.
- These rules are one reasonable reading. Contracts differ on how a clawback meets a guarantee or a cap, so check yours.

Example from the sample file: Bramble Quay Deals has $640 of gross revenue, a $500 guarantee, and a -$700 adjustment. The share is $182.40. The guarantee adds $317.60 to make $500. The adjustment takes $700 off. The payout is -$200, so nothing is paid and -$200 is carried forward.

#### Payment holds

**Payment hold column** is optional. It marks a partner whose payment should wait, for any reason you have. The page does not ask why.

- A cell that says `yes`, `y`, `true`, `1`, `hold`, or `on hold`, in any letter case, puts the partner on hold. `no`, `n`, `false`, `0`, or a blank cell does not.
- Any other text skips the row and lists it with the reason "the hold mark is not yes or no". The page does not guess.
- A partner on hold is not paid this period. What would have been paid, the payout plus any balance brought in, is carried forward as a held balance.
- The status is **Held, payment on hold**. The statement says the payment is on hold and gives the amount carried forward.
- The payout, what you keep, and the effective rate do not change. Only what is paid now and what is carried do.
- A hold does nothing to a partner who would not be paid anyway: one under the threshold, or one that ends below zero. Those keep their own status.
- When rows are added up, one `yes` on any row of a partner holds the whole partner. A partner with `yes` on one row and `no` on another is skipped and listed with "its rows have different hold marks".
- The column is picked for you only when its header is `Hold`, `On hold`, `Hold payment`, `Hold payout`, `Payment hold`, or `Payout hold`.
- The download's own column is named **Payment on hold**, which the page does not pick. A hold is for one period. To keep a partner on hold next period, mark it again.
- The note under the totals says how many partners are on hold and how much is carried forward for them.

Example from the sample file: Redfern Home Guides has $940 of gross revenue and a $267.90 payout, and its Hold cell says `yes`. Nothing is paid, and $267.90 is carried forward.

#### Withholding

Withholding is a percent held back from a payment. **This is arithmetic only. It is not tax advice.** The page does not know whether any withholding applies to a partner, at what rate, or what you must do with the amount. Ask someone qualified.

- **Default withholding (%)** is typed on the page. It applies to every partner in the file. Blank means none.
- **Withholding column (%)** is optional. A cell there sets the rate for that partner and takes the place of the default. A blank cell uses the default. `0` means none for that partner.
- Rates are written like every other rate in a file: `10` or `10%`. A rate between 0 and 1 with no percent sign, such as `0.1`, skips the row. So does a rate below 0 or over 100.
- The rate is applied to what is paid now, after every other step: the guarantee, the cap, any balance brought in, and the threshold.
- Nothing is withheld from an amount that is not paid. A payout held under the threshold or on hold is carried forward whole, and withholding applies in the period it is paid.
- A held balance paid out this period is part of what is paid now, so it is withheld on as well.
- **Paid now** stays the amount before withholding, on the page and in the download. **Withheld** and **Paid after withholding** are shown next to it. Paid after withholding is Paid now to the cent, less Withheld to the cent, so the three amounts shown always agree.
- The payout, the total payout, what you keep, and the effective rate are all before withholding. The withheld amount is not counted as yours.
- The withheld amount is not rounded when it is worked out. It is rounded once, when it is shown or written.
- When rows are added up, a partner whose rows give different rates is skipped and listed with "its rows have different withholding rates".
- The column is picked for you only when its header is `Withholding`, `Withholding rate`, or one of those with `%`, `percent`, or `pct` after it.
- The comparison with last period is on the payout, so withholding does not change it.

Example from the sample file: Summit Row Coupons has a $3,431.40 payout and `10%` in the Withholding % column. $343.14 is withheld and $3,088.26 is paid after withholding.

#### A partner ID column

Names change. An ID does not. Under **Columns**, **Partner ID column** is optional. When it is picked, partners are matched by the ID and not by the name.

- **What is matched by ID:** adding up rows of the same partner, the count of partners on more than one row, the adjustments file, last period's file, the several periods run, payout concentration, and the next period estimate.
- **A renamed partner keeps one history.** Rows with one ID are one partner under every name they carry. The name shown is the latest one: the last one in the file, or the one in the last period of a run. The names it had before are listed as **Earlier names**, up to 20 of them.
- **IDs are matched exactly.** Spaces at either end are ignored and nothing else is. `P-101` and `p-101` are two partners.
- **A row with a blank ID is matched by name**, as it is with no ID column. A row with an ID and a row without one are never the same partner inside one file, even when the names agree.
- **Two IDs with one name are two partners.** Both are shown under that name, each with its own ID.
- Each of the four files has its own ID picker: the partner file, the adjustments file, last period's file, and the periods file. Each can be set to **Not in the file**.
- **The adjustments file.** A line with an ID goes to the partner with that ID. A line whose ID is not in the partner file is not applied and is listed with the reason "no partner in the partner file has this ID". It is never matched by its name as a second try. A line with no ID is matched by name, against every name the partner has in the partner file. When that name is on two or more different partner IDs, the line is not applied and is listed with the reason "the name matches more than one partner ID, so give the line a partner ID". A row with that name and no ID is one more partner. So when the name is on one partner ID and also on a row with no ID, the line is not applied either, and is listed with the reason "the name matches a partner with an ID and a partner without one, so give that partner an ID too and the line a partner ID".
- **Last period's file.** A partner with an ID in both files is matched by the ID, so a renamed partner is **In both** under its latest name, with last period's name as an earlier name. A partner with an ID in only one of the files is matched by name, so a file from before you had IDs still lines up. Two different IDs never match.
- **The several periods run.** A partner's held balance, negative balance, advance, tier position, and running totals follow its ID from period to period.
- The column is picked for you only when its header is `Partner ID`, `Publisher ID`, `Affiliate ID`, or `Creator ID`, with a space, an underscore, a hyphen, or nothing between the two words. A header that is only `ID` is not picked, since it may number the rows. Pick it yourself for any other header.
- The page says partners are matched by ID in the note under the totals. The partner table gets a **Partner ID** column, and an **Earlier names** column when some partner has one. The statement names the ID and the earlier names under the partner's name.
- The downloads get **Partner ID** and **Earlier names** as their last two columns. Earlier names are separated by `; `. See [The download](#the-download).
- With no ID column picked, every figure, table, and download is what it was before this option existed.

Example, with the deal the page opens with and rows added up: a made-up file has `P-1, Osprey Lane Digest, $3,000` and `P-1, Osprey Lane Weekly, $2,000`. They are one partner, Osprey Lane Weekly, with $5,000 of gross revenue and a $1,425 payout, and Osprey Lane Digest is listed as an earlier name. With the ID column set to **Not in the file** they are two partners.

#### Advances

An advance is money a partner was paid ahead of its earnings. It is recouped from the partner's payouts until none is left. Under **Columns**, **Advances, if the file has them** has two optional pickers.

| Column picker | What the cell holds | Example |
|---|---|---|
| Advance column ($) | The advance this partner still has to earn back, coming into this period. Zero or more, in the reporting currency. | `$5,000` |
| Recoupment column (%) | The percent of each payout that goes to recouping the advance, 0 to 100. Blank means 100. | `50%` |

How it is worked out:

1. The payout for the period is worked out as always: share, guarantee, adjustment, cap.
2. **Advance recouped this period** is the recoupment percent of the payout, and never more than what is left of the advance. Nothing is recouped from a payout of zero or less.
3. **Unrecouped advance balance** is the advance brought in minus what was recouped.
4. What is left of the payout then meets the balance brought in and the threshold, as the whole payout did before. A hold and withholding come after that.

- **The payout, what you keep, and the effective rate are before recoupment.** The payout is what the partner earned. The recouped part is not paid again, because it was paid as the advance. **Paid now** is after recoupment.
- A minimum guarantee does not shield a payout from recoupment. The guarantee sets the payout, and the advance is recouped from it.
- A held balance brought in is not earnings, so none of it is recouped.
- A blank advance means none. A negative advance, an advance that is not a number, and a recoupment rate over 100% are skipped and listed, like any other term. A recoupment rate between 0 and 1 with no percent sign is skipped and asked about, like every rate.
- When rows are added up, a partner's advance applies once. Put it on one row, or put the same amount on each. Rows that give different advances or different recoupment rates skip the partner.
- When each row is its own payout, rows of the same partner share one advance. The same partner means the same ID when a partner ID column is picked, and else the same name. The first of those rows that is paid brings in the advance in its cell. Each later row brings in what the rows before it left, in the order of the file, whatever its own advance cell says. So two payouts of $400 against a $500 advance recoup $400 and then $100, never $800, and the totals count the $500 once. A blank recoupment cell on a later row uses the percent the partner last stated. A row with neither a name nor an ID stands on its own.
- The status of a payout that had an advance recouped says so: "Pay, less advance recoupment", or "Nothing to pay, recouped against the advance" when the recoupment took all of it.
- The totals get two boxes, **Advance recouped this period** and **Unrecouped advance balance**, and the partner table gets a column for each. They are shown only when an advance column is picked or a partner has an advance.
- The statement gets an **Advance recouped this period** line under the payout and an **Unrecouped advance balance** line at the end, and the advance and the recoupment rate are listed under **Terms used**.
- The payouts download gets four columns: Advance brought in, Recoupment %, Advance recouped this period, and Unrecouped advance balance. See [The download](#the-download).
- **The balance in the download and on the statement is the partner's**, after all of its rows. When each row is its own payout and a partner is on several rows, every one of those rows has the same **Unrecouped advance balance** in the download, what the partner's last row left, and the same **Recoupment %**, the percent that row used. The statement of each of those rows ends with that balance too, and says what the row itself left when that is another amount. **Advance brought in** and **Advance recouped this period** stay the row's own. In the partner table the column is the running balance after each row, and the total box is what is left. Example: a $2,000 advance at 50% and payouts of $1,140 and $855 recoup $570 and $427.50. The table shows $1,430 and $1,002.50, and both rows of the download say 1002.5.
- **In a several periods run** what is left of an advance flows into the partner's next period, like a balance. The advance in the file is used only in the first period a partner is paid in. After that the carried amount takes its place, so an advance is never started again.
- The recoupment percent flows with it. A period with a blank recoupment cell uses the percent the partner last stated in an earlier period, not 100. A later period that states a percent replaces it from there on. A partner that never states one is recouped at 100%. The line table of the run and `period-run.csv` have a **Recoupment %** column with the percent each period used.
- The [next period estimate](#estimate-the-next-period) brings in what is left after this period, not the advance in the file again.
- The header is picked for you when it is `Advance`, `Advance balance`, `Unrecouped advance`, `Unrecouped advance balance`, or `Outstanding advance`, and the recoupment column when its header starts with `Recoup`. **Unrecouped advance balance** in last period's download is picked as this period's advance, and it brings in exactly what the partner had left, once: the first row of the partner when each row is its own payout, and the one amount its rows agree on when rows are added up. **Advance brought in** and **Advance recouped this period** are never picked, so an advance is not counted twice. An advance column is never picked as the held balance.

Example from the second sample periods file, with the deal the page opens with: Marrow Lane Books has a $5,000 advance recouped at 50%.

| Period | Payout | Advance recouped this period | Paid now | Unrecouped advance balance |
|---|---|---|---|---|
| 2026-01 | $1,710.00 | $855.00 | $855.00 | $4,145.00 |
| 2026-02 | $2,280.00 | $1,140.00 | $1,140.00 | $3,005.00 |
| 2026-03 | $2,565.00 | $1,282.50 | $1,282.50 | $1,722.50 |

Over the three periods $3,277.50 of the $5,000 is recouped and $1,722.50 is still unrecouped.

The page writes a whole amount without cents and every other amount with them, so this table reads `$1,710`, `$855` and `$4,145` on its first line and `$2,565`, `$1,282.50`, `$1,282.50` and `$1,722.50` on its last. What was recouped plus what was paid is the payout on every line.

#### Adjustments from a second file

Clawbacks and bonuses often live in their own list, not in the revenue file. Under **Adjustments from a second file**, choose a CSV with one adjustment per line.

| Column | What it holds |
|---|---|
| Partner name | Matched to the partner file by name, ignoring letter case and spaces at either end. |
| Partner ID | Optional. A line with an ID is matched by the ID and not the name. See [A partner ID column](#a-partner-id-column). |
| Amount | Negative for a clawback, positive for an addition. Read by the same strict amount reader as revenue. |
| Reason | Optional. Kept as one line of up to 80 characters. |

The page guesses the columns from the headers and you can change each one.

- Each amount is added to the partner's adjustment, exactly as if it had been in the **Adjustment column** of the partner file. The math is the same: after the guarantee, before the cap, and a payout that ends below zero is not paid and is carried forward as a negative balance.
- A partner can have several lines. They are added up, and an amount in the adjustment column is added to them too.
- The amount is in the currency of the partner's first row in the partner file. It is converted at the rate you typed for that currency.
- When each row is its own payout, the amount goes to the first row with that partner name, once.
- A line with no ID whose name is on rows with two or more different partner IDs is not applied, because the name does not say which partner is meant. It is listed with the reason "the name matches more than one partner ID, so give the line a partner ID", and the note adds up those amounts. Give the line a partner ID and it goes to that partner.
- The same goes for a line with no ID whose name is on a partner with an ID and also on a row with no ID: those are two partners. It is listed with the reason "the name matches a partner with an ID and a partner without one, so give that partner an ID too and the line a partner ID", and the note adds up those amounts as well.
- A line is not applied, and changes no payout, when it names no partner in the partner file, has an ID that is not in the partner file, has a name that more than one partner has (two partner IDs, or a partner with an ID and one without) and no ID of its own, has no partner name, has an amount that is not a number, or names a partner that was skipped. Each of these is listed with its line number and the reason. The line for a partner that is not in the file also shows the amount, so you can see what is left to collect or pay.
- The page shows how many lines were applied, what they added, what they took off, and how many were not applied.
- The statement's **Adjustment** line spells out up to 10 lines from the adjustments file, each with its amount and reason. The statements download carries the same text.
- In the payouts download the amounts are part of **Adjustment applied**. No column is added.
- The Markdown summary gets one line for the adjustments file.
- **Remove adjustments** takes the file away again, and the payouts go back to what the partner file gives on its own.

Example from the sample files, with the rates above typed in: 7 lines, 4 applied to 3 payouts. They add $465.00 and take off $1,335.50, so the total payout goes from $99,971.29 to $99,100.79. Northgate Deals has two lines, -$1,250.00 and +$300.00, and its payout goes from $17,598.89 to $16,648.89. Wren Hollow Journal gets EUR 150.00, which is $165.00 at 1.1. Three lines are not applied: one for a partner that is not in the file (-$40.00), one for a partner whose row is skipped, and one with an amount that is not a number.

#### Payout concentration

Under the totals, **Payout concentration** shows how much of the payouts goes to a few partners.

- **Largest partner**, **Largest 3 partners**, and **Largest 5 partners** are each a percent of the payouts above zero.
- **Partners that get half** is the fewest of the largest partners whose payouts reach half of that total.
- Rows with the same partner name count as one partner, whichever way rows are handled. A row with no name counts on its own.
- A payout of zero or below is left out of the total and of the count. The payout is this period's payout, before any balance, hold, or withholding.
- The block shows when at least two partners have a payout above zero. A count the file does not reach is not shown.
- The Markdown summary gets one line with the same shares.

Example from the sample file, with the rates above typed in: 16 partners have a payout above zero, $100,171.29 in all. Harbor Pine Media gets $25,000.00, which is 25%. The largest 3 get 58.8%, the largest 5 get 82.5%, and 3 partners get half.

#### Estimate the next period

Under the partner table, **Estimate the next period** works out what each partner would be paid next period if revenue changes the way you expect. It is your own assumption run through the same math. The page does not look at any trend and predicts nothing.

There are three ways to give the assumption. You can use more than one.

| Where | What it holds | Example |
|---|---|---|
| **Expected change in revenue (%)**, typed on the page | One percent for every partner. `0` keeps this period's revenue. Blank means none. A leading plus sign is fine. | `10`, `+10%` or `-5` |
| **Expected change column (%)** | A percent for that row. A blank cell uses the percent typed on the page. | `12.5%` |
| **Next period revenue column** | The revenue you expect from that row, in the row's own currency. It is used in place of a percent. | `$52,000` |

- The estimate is off until you give an assumption: a percent typed on the page, or one of the two columns picked.
- For each row, next period revenue in the file wins, then a percent in the file, then the percent on the page. With nothing typed on the page, a row with neither cell keeps this period's revenue.
- A percent runs from -100 to 1,000. A value between 0 and 1 with no percent sign, such as `0.1`, could be a fraction, so it is refused. Write `10` for 10%, or `0.1%` if you mean under 1%.
- The rules are this period's: the same share rate or tiers, deductions, guarantee, cap, threshold, and withholding rate for each partner, the same rates between currencies, and the same choice for rows of the same partner.
- The balance each partner carries out of this period comes in, held or negative. A balance held under the threshold is paid next period if the total clears it. A negative balance left by a clawback comes off first. A balance in the file is not used a second time.
- A hold is for one period, so the estimate takes it as released and pays what it carried.
- Adjustments are one-off. An amount in the adjustment column or in an adjustments file is not repeated. Refunds are part of revenue and change with it.
- The page shows the total payout and paid now for this period and the next, and a table with one row per partner: the assumption, gross revenue, payout, and paid now on both sides, the change in payout, and the status next period. Every next period heading ends in "(estimate)", and a line above the numbers says it is an estimate from your own assumption.
- Paid now is before withholding, on both sides.
- A partner with a cell that cannot be used, such as text in the expected change column, has no estimate. It is listed with the reason and left out of both sides of the totals, so the two sides always cover the same partners. This period's payouts do not change.
- A row skipped this period has no estimate either.
- The columns are picked for you only when the header is plainly one of them: `Growth`, `Expected growth`, or `Expected change`, with or without `%`, for the percent, and `Next period revenue`, `Next revenue`, `Expected revenue`, or `Forecast revenue` for the amount. A column picked as next period revenue is never guessed to be this period's revenue.
- The payouts download gets five more columns at the end while the estimate is on. See [The download](#the-download).

Example from the sample file, with the rates above typed in and `10` typed as the expected change: the 19 payouts go from $337,216.50 to $370,938.15 of gross revenue. The total payout goes from $99,971.29 to an estimated $107,788.42, up $7,817.13 (7.8%), and paid now goes from $98,932.94 to an estimated $108,857.27.

- Harbor Pine Media is at its $25,000 cap and Copperline Creators is at its $10,000 guarantee. Both are estimated at the same payout.
- Sable Creek Studio has its own tiers. Its payout goes from $16,268.00 to an estimated $18,494.80, up 13.7% on 10% more revenue, because the added revenue is all in its 40% tier.
- Old Mill Weekly is held under its $1,000 threshold this period. Next period its estimated $987.53 payout and the $897.75 it carries make $1,885.28, which is paid.
- Bramble Quay Deals ends this period at -$200.00 after a clawback. The clawback is not repeated, so its estimated payout is its $500 guarantee, and $300.00 is paid after the negative balance.
- With `0` typed, the estimated total payout is $100,671.29, which is $700.00 more than this period because that clawback is not repeated. With `-20` typed it is $84,380.63.

#### What-if: change the terms and compare

Under the partner table, **What-if: change the terms and compare** sets every partner's payout as it is next to its payout under a change to the terms. There are three fields. You can use more than one.

| Field | What it does | Example |
|---|---|---|
| **Change every share rate by (points)** | Added to each partner's share rate. For tiers, added to the rate of every tier. | `2` turns 30% into 32%. `-1.5` turns it into 28.5% |
| **Move every tier boundary by (%)** | Every tier boundary moves by this percent. A flat rate has no boundary to move. | `10` turns `20% to 10000` into `20% to 11000` |
| **Cap for every partner ($)** | Takes the place of each partner's cap, and caps the partners that have none. | `20000` |

- The change is made to each partner's own terms, the ones from the file included. This is what sets it apart from the proposed deal in section 2, which is one deal applied to every partner as it is on the page.
- Nothing else moves: the same revenue, refunds, adjustments, balances, holds, withholding rates, and rates between currencies.
- The page shows the total payout as it is and under the what-if, the difference, what you keep, paid now, and a table with one row per partner: the terms on both sides, the payout on both sides, the difference as an amount and a percent, and paid now on both sides.
- **It is not applied.** The totals, the partner table, the statements, and the downloads above keep using the terms as they are, and the block says so.
- **Apply the what-if to the payouts** moves it into the payouts. From then on the totals, the table, the statements, every download, the next period estimate, last period worked out with the deal on the page, and the several periods run use the changed terms. A line under the fields names what is applied. The fields are emptied, and a new what-if is worked out on top of the applied one. Up to 10 changes can be applied on top of each other.
- **Remove the applied changes** takes every applied change away again. Loading a new partner file does the same. Nothing is saved, so a reload does too.
- A change is never trimmed to fit. A partner whose share rate would leave 0% to 100%, whose tiers cannot be moved, or whose guarantee is higher than the what-if cap has no what-if. It is listed with the reason and left out of both sides of the totals. If you apply the what-if anyway, that partner is skipped and listed, not paid on other terms.
- Points run from -100 to 100. The boundary percent is above -100 and up to 1,000, and a value between 0 and 1 with no percent sign is refused, as it is for an expected change. A cap is zero or more.
- **Download what-if as CSV** saves `what-if.csv` with every partner, a row for the total over the partners compared, and these columns: Partner, Payout, What-if payout, Difference, Difference %, Paid now, What-if paid now, Balance to carry forward, What-if balance to carry forward, Terms, What-if terms. A partner with no what-if says `No what-if`.
- Paid now is before withholding, on both sides.

Example from the sample file, with the rates above typed in, `2` typed as the points and `20000` as the cap: the total payout goes from $99,971.29 to $99,344.91, down $626.38, and 16 of the 19 payouts change. What you keep goes from $220,663.68 to $221,290.06, and paid now from $98,932.94 to $98,222.77.

- Harbor Pine Media is at its $25,000 cap. Under the what-if it is at the $20,000 cap, down $5,000.
- Northgate Deals goes from 30% to 32%, and its payout from $17,598.89 to $18,772.15, up $1,173.26.
- Copperline Creators is at its $10,000 guarantee on both sides.
- With only `2` typed, the total payout is $104,344.91. With only the `20000` cap it is $94,971.29.
- With only `10` typed for the tier boundaries, one payout changes. Sable Creek Studio's tiers become `20% to 11000; 30% to 55000; 40% above`, and its payout goes from $16,268.00 to $15,668.00.

#### Several periods in one run

Under the comparison, **Several periods in one run** takes one CSV that holds several periods, with the period on every row. Each period is worked out in turn, and what a partner carries out of one period comes into its next one.

| Column | What it holds |
|---|---|
| Partner name | Matched from period to period by name, ignoring letter case and spaces at either end. |
| Partner ID | Optional. When picked, partners are matched from period to period by the ID. See [A partner ID column](#a-partner-id-column). |
| Period | The name of the period the row belongs to, such as `2026-03`. |
| Gross revenue | Read by the same strict amount reader as the partner file. Below zero is a refund. |

The page guesses the columns from the headers and you can change each one. When no header names a period, you choose the column yourself. The file's terms, held balance, payment hold, advance, recoupment, currency, and adjustment columns are picked by their headers, as they are for last period's file, and the note names the ones it used.

- **Up to 24 periods.** A column with more is refused. It is not cut short.
- **The order of the periods.** Names written as a year, a year and month, a date, a year and quarter, or a year and week (`2026`, `2026-03`, `2026-03-31`, `2026-Q1`, `2026-W09`) run in that order, wherever they are in the file. So do names that are all whole numbers. Any other names, such as `March`, run in the order they first appear in the file. The page says which order it used.
- Two cells name the same period when they match after ignoring letter case and spaces at either end. A name is kept as one line of up to 40 characters.
- **Balances flow by the rules of one period.** What a partner carries out of a period, a held balance or a negative one, is the balance it brings into the next period it has a row in. A balance under the threshold is paid once the total clears it. A negative balance comes off first.
- A balance in the file is used only in the first period a partner is paid in. After that the carried balance takes its place, so nothing is counted twice.
- A partner with no row in a period keeps its balance for a later one. So does a partner that is skipped in a period.
- Rows of the same partner in one period are always added up, whatever the choice for the main file. A balance belongs to a partner, not to a row.
- Each period uses the deal on the page, the default withholding, the rates you typed, and any applied what-if. The adjustments file names no period, so it is not used. An adjustment column in the periods file is.
- A hold in the file stops that period's payment, and the amount flows into the next period.
- **Tiers start again at zero each period** unless you turn on [year-to-date tiers](#year-to-date-tiers). The line under the checkbox always says which of the two is in use.
- What is left of an [advance](#advances) flows the same way a balance does.
- A row with no period, or with neither a partner name nor a partner ID, cannot be placed. It is listed with its row number and the reason, and so is a partner that is skipped in one period.
- The page shows the totals of the run, one row per period with running totals, and one line per partner per period: gross revenue, payout, balance brought in, paid now, balance carried forward, the partner's running total payout and running total paid, and the status. The page shows the first 100 lines.
- **Download the periods as CSV** saves `period-run.csv` with every line and these columns: Partner, Period, Gross revenue, Payout, Balance brought in, Paid now, Balance to carry forward, Running total payout, Running total paid, Status, Rows added up. More columns follow only when they are in use. With year-to-date tiers on: Tier basis, Net revenue before this period, year to date, Net revenue after this period, year to date, and Share worked out. With an advance in the run: Advance brought in, Recoupment %, Advance recouped this period, and Unrecouped advance balance. With a partner ID column picked: Partner ID and Earlier names. A run with none of these has the eleven columns it always had.
- Paid is before withholding.
- The periods file is separate from the partner file. Loading it changes nothing about the payouts above.

Example from the sample periods file, with the deal the page opens with: 23 rows make 3 periods and 8 partners.

| Period | Partners paid or held | Gross revenue | Total payout | Paid now | Held balance carried forward | Running total payout |
|---|---|---|---|---|---|---|
| 2026-01 | 7 | $148,150.50 | $42,843.49 | $42,655.89 | $406.10 | $42,843.49 |
| 2026-02 | 6 | $150,860.00 | $45,626.70 | $45,034.80 | $798.00 | $88,470.19 |
| 2026-03 | 8 | $153,550.00 | $43,681.75 | $44,442.70 | $37.05 | $132,151.94 |

- Over the run $132,151.94 of payout is worked out, $132,133.39 is paid, and $37.05 is still held after the last period.
- Old Mill Weekly has a $1,000 threshold. Its $342.00 is held in the first period, $427.50 more makes $769.50 held in the second, and $399.00 more makes $1,168.50, which is paid in the third.
- Vireo Wellness Notes brings in $18.50 from the file. $17.10 makes $35.60, held. $19.95 more makes $55.55, paid in the second period. Its $25.65 in the third is held again.
- Bramble Quay Deals ends the first period at -$200.00 after a clawback. In the second its $500 guarantee pays $300.00 after the negative balance.
- Pikes Ridge Outdoors has $28.50 held in the first period and a row that cannot be read in the second, so it is left out there. In the third its $34.20 and the $28.50 make $62.70, which is paid.
- Harbor Pine Media is at its $25,000 cap each period. Its running total is $25,000, $50,000, then $75,000.

##### Year-to-date tiers

Many tiered deals count revenue over a year, not over one period. Under the periods file, **Year-to-date tiers** is a checkbox. It is off unless you turn it on.

- **Off: each period on its own.** Every period's tiers start again at zero. This is how the run has always worked.
- **On: year to date.** A partner's tier position is cumulative across the periods of the run. It starts at zero in the first period and never starts again inside the run.
- The position is the partner's net revenue, after deductions, added up over the periods it was paid in before this one. A period it was skipped in or has no row in adds nothing.
- **Each rate applies only inside its tier:** this period's net revenue fills the tiers from the position on. Over the run the partner is paid what one period with all the revenue would pay.
- **Reached tier's rate applies to all revenue:** all of this period's net revenue is paid at the rate of the tier the cumulative total reaches. Earlier periods are not paid again at the higher rate. There is no true-up.
- A flat rate is not changed. Neither is a partner whose own terms in the file give it a flat rate.
- The guarantee, the cap, and the threshold stay per period. So do refunds: a period with revenue below zero comes off the top tier first.
- The line under the checkbox says which way tiers were applied, and so do the Markdown summary and, when the option is on, the **Tier basis** column of the download. With the option on, each line of the run shows the net revenue year to date before and after the period and how the share was worked out, such as `20% of $1,450 + 30% of $9,950 = $3,275`.
- Start the file at the first period of the year. The page does not know a position from before the file, and it does not start a new year part way through a run.

Example from the second sample periods file, with the deal the page opens with (5% deductions). Kestrel Row Studio has the tiers `20% to 10000; 30% to 50000; 40% above`, each rate inside its tier, and $9,000, $12,000, and $15,000 of gross revenue.

| Period | Net revenue | Each period on its own | Year to date, before and after | Year to date, share worked out |
|---|---|---|---|---|
| 2026-01 | $8,550 | $1,710 | $0 to $8,550 | 20% of $8,550 = $1,710 |
| 2026-02 | $11,400 | $2,420 | $8,550 to $19,950 | 20% of $1,450 + 30% of $9,950 = $3,275 |
| 2026-03 | $14,250 | $3,275 | $19,950 to $34,200 | 30% of $14,250 = $4,275 |

- Kestrel Row Studio is paid $7,405 with each period on its own and $9,260 year to date.
- Tansy Field Audio has `20% to 10000; 30% above (whole)` and $6,000, $7,000, and $8,000 of gross revenue. Each period on its own pays $1,140, $1,330, and $1,520. Year to date, the second period's total of $12,350 is in the 30% tier, so it pays $1,140, then 30% of $6,650 = $1,995, then 30% of $7,600 = $2,280.
- The total payout of the run is $17,950 with each period on its own and $21,230 year to date.
- In the same file Marrow Lane Books becomes Marrow Lane Press in the third period. Its rows share the ID `P-202`, so the run has 3 partners and its advance carries on under the new name. With the ID column set to **Not in the file** the run has 4 partners.

#### Compare with last period

Under the partner table, **Compare with last period** takes a second CSV. It can be either of these.

- **The payouts file this page made last period.** The page picks its Partner, Gross revenue, and Payout columns and uses the amounts as they are.
- **Last period's partner file.** Set **Last period, payout column** to **Work it out with the deal on the page**. The page then works out last period's payouts with the deal on the page, the same choice for rows of the same partner, and the rates you typed. Its terms, currency, and adjustment columns are picked by their headers, and the note names the ones it used.

What you get:

| Column | What it holds |
|---|---|
| Status | In both, New, or Dropped out |
| Gross revenue, last period and this period | Blank on the side a partner is missing from |
| Gross revenue change | The amount, and the percent of last period's amount |
| Payout, last period and this period | This period's payout before any balance, the same amount as the Payout column of the payouts file |
| Payout change | The amount, and the percent of last period's amount |

- Partners are matched by name, ignoring letter case and spaces at either end. Rows of the same partner are added up on each side first. With a [partner ID column](#a-partner-id-column) picked in both files, a partner is matched by its ID, and a renamed partner is in both periods.
- Rows with neither a partner name nor an ID cannot be matched. They are left out and counted in the note.
- A new partner's change is its whole amount. A dropped partner's change is minus last period's amount.
- A percent is given only when last period's amount is above zero. From zero, or from a negative payout, there is no percent.
- Rows skipped this period are not in the comparison, so a skipped partner can show as dropped out.
- The page shows the first 100 partners and a total. **Download comparison as CSV** saves `period-comparison.csv` with every partner, a Total row, and these columns: Partner, Status, Gross revenue last period, Gross revenue this period, Gross revenue change, Gross revenue change %, Payout last period, Payout this period, Payout change, Payout change %. When a partner in the comparison has an ID, Partner ID and Earlier names follow as the last two columns.
- A payouts file holds amounts in the reporting currency. Nothing in it is converted again.

Example from the two sample files, with the example rates typed: Brightwell Reviews went from $41,850.00 to $48,300.00 of gross revenue, up $6,450.00 (15.41%). Its payout went from $11,927.25 to $13,765.50, up $1,838.25 (15.41%).

#### Rows that are skipped

A row is skipped, not guessed at, when its revenue or one of its terms cannot be used: not a number, a negative term, a rate over 100%, a cap lower than the guarantee, a tiers cell that breaks a rule, both a share rate and tiers, a currency with no rate, or an adjustment that is not a number. Revenue below zero is a refund, not a bad row. The page lists each skipped row with its row number in the file and the reason. Skipped rows are not in the totals or the downloads.

When rows are added up, a partner is skipped whole. The list gives the partner's first row number and how many more rows it has.

#### Partner statements

Each row of the partner table has a **Statement** button. It opens a plain statement for that one partner in place of the rest of the page.

| Line | When it is there |
|---|---|
| Revenue in each currency | Only when some revenue came in another currency. The amount in that currency, the rate, and the converted amount. |
| Gross revenue before refunds, refunds | Only when there are refunds |
| Gross revenue, deductions, net revenue | Always. Says how many rows were added up, if more than one. |
| Share | One line for a flat rate. One line per tier, plus a total, for tiers. |
| Minimum guarantee | Only when it raised the payout. The amount is what it added. |
| Adjustment | Only when there is one. Says what it was in its own currency, if not the reporting one. |
| Cap | Only when it lowered the payout. The amount is the change. |
| Payout for this period | Always. Negative when clawbacks are larger than the earnings. |
| Advance recouped this period | Only when the partner has an advance. The amount is what came off the payout. |
| Balance brought in, paid now, balance carried forward | Always. A negative balance is named as one. A payment on hold says so on the paid now line. |
| Withholding, paid now after withholding | Only when the partner has a withholding rate above zero. They come between paid now, which is then named "Due now, before withholding", and the balance carried forward. |
| Unrecouped advance balance | Only when the partner has an advance. What is left of it after this period, after every row of the partner in the file. |
| Terms used | Each term, its value, and whether it came from the file or the page. A withholding rate, a payment hold, an advance, and a recoupment rate are listed when the partner has one. |

- **Print** opens the browser's print dialog. Only the statement prints, dark on white, with no buttons. Choose "Save as PDF" there if you want a file.
- **Print all statements**, above the partner table, lays out the statement of every partner in the table in place of the rest of the page and opens the print dialog. Each partner starts on a new page. Close the dialog and the statements stay on screen to read. **Print** opens the dialog again.
- Printing all of them uses the same page and the browser's own print dialog. No new window or tab is opened and no file is made.
- At most 500 statements are laid out at once. For a longer list the page says so, lays out the first 500, and the statements download has them all.
- **Back to all partners**, or the Escape key, returns to the table at the row you came from.
- With a partner ID column picked, the statement names the partner's ID, and its earlier names when it has any, under its name.
- The statement has no logo, no addresses, and no payment details. It says it is an estimate worked out from the terms entered, not an invoice.
- Amounts are shown the way the rest of the page shows them: a whole amount without cents, such as `$1,710`, and any other amount to the cent, such as `$1,282.50`, whatever its size.
- A partner paid from another currency, or with a clawback, has those steps on the statement too.
- **Download statements as CSV** saves `partner-statements.csv` with the statements of every partner in the table: one line of the file per line of the statement, with the columns Partner, Section, Line, Detail, and Amount. Amounts there are to the cent. A partner with an ID gets a `Partner` section with its ID and its earlier names. The file's columns are the same five.

#### The download

`partner-payouts.csv` has one row per partner with these columns: Partner, Gross revenue, Deductions, Net revenue, Payout, Held balance in, Paid now, Held, Balance to carry forward, Effective rate %, Status, Share type, Share rate %, Tiers, Deductions %, Minimum guarantee, Cap, Payout threshold, Terms from the file. When rows are added up it also has Rows added up. With the comparison on it also has Proposed payout and Change. Six columns always follow: Refunds, Clawback from refunds, Adjustment applied, Original currency, Original gross revenue, and Rate used. Four more follow: Payment on hold, Withholding %, Withheld, and Paid after withholding. While a next period estimate is on, five more come last: Next period assumption, Estimated next period gross revenue, Estimated next period payout, Estimated next period paid now, and Estimated next period balance to carry forward. When an advance column is picked or a partner has an advance, four more follow: Advance brought in, Recoupment %, Advance recouped this period, and Unrecouped advance balance. When a partner ID column is picked, two more come last: Partner ID and Earlier names. New columns are only ever added at the end, and a file that uses neither advances nor IDs has the columns it always had.

- Every amount is in the reporting currency except **Original gross revenue**, which is what the file gave in **Original currency**. A partner with rows in more than one currency says `Mixed` there.
- **Gross revenue** is after refunds. **Refunds** is the part that was refunds. **Clawback from refunds** is what they took off the share.
- **Balance to carry forward** is above zero for a held balance and below zero for a negative balance. It includes what a hold stopped.
- **Payment on hold** is `Yes` or `No`. **Paid now** is before withholding, and **Paid after withholding** is Paid now minus **Withheld**.
- **Paid now** is after advance recoupment. **Payout** is before it. **Recoupment %** is blank for a partner with no advance. **Unrecouped advance balance** and **Recoupment %** are the partner's after all of its rows, the same on each of them, so the file reads back with what is left.
- **Next period assumption** says what the estimate is based on, such as `Change of +10%, typed on the page`, `Change of -5%, from the file`, or `Revenue from the file`. A partner with no estimate says `No estimate` and its four estimate columns are blank.

Tiers are written in the form the page reads, such as `20% to 10000; 30% to 50000; 40% above (marginal)`, so the file reads back the same way.

To build next month's file, keep **Balance to carry forward** next to each partner and put in the new revenue. The page picks that column as the held balance. If you upload the download as it is, the page also reads its terms columns as each partner's own terms. Set those pickers to **Not in the file** if you want the deal on the page to apply. The page does not pick the download's Adjustment applied or Original currency columns, so last period's clawback is not taken twice and nothing is converted twice. It does not pick Payment on hold either. It does pick Withholding %, as it picks the other terms columns. It never picks the estimate columns, or the Change column, as an assumption or as revenue, so an estimate is not read back as a fact. It picks Unrecouped advance balance as the advance and Recoupment % as the recoupment rate, so what is left of an advance comes into the next period, and it never picks Advance brought in or Advance recouped this period. It picks Partner ID as the ID, and never as the partner name.

#### What the sample shows

These are example numbers. They come from running the page on the made-up sample file with the deal the page opens with: a 30% flat share, 5% deductions, and a $50 threshold. Two partners in the sample are in other currencies, so the numbers below have two made-up rates typed in: `1.1` for EUR and `1.25` for GBP. They are for the example only. The default withholding is left blank. A test checks every number here.

| | Each row is its own payout | Rows added up |
|---|---|---|
| Rows in the file | 21 | 21 |
| Payouts worked out | 19 | 18 partners |
| Rows skipped | 2 | 2 |
| Gross revenue | $337,216.50 | $337,216.50 |
| Total payout | $99,971.29 | $99,971.29 |
| Paid now | $98,932.94 | $98,989.94 |
| Balance to carry forward | $1,268.85, for 5 payouts | $1,211.85, for 3 partners |
| Of that, on hold | $267.90, for 1 partner | $267.90, for 1 partner |
| Negative balance carried forward | -$200.00, for 1 partner | -$200.00, for 1 partner |
| Withheld | $343.14, from 1 partner | $343.14, from 1 partner |
| Paid after withholding | $98,589.80 | $98,646.80 |

- The page shows large amounts to the dollar, so it reads $337,217 and $99,971.
- Added up, the 21 rows make 20 partners. Two are skipped, one for revenue that is not a number and one for a share rate over 100%.
- The $57 difference in what is paid now is Fennel Yard Guides, held as two rows and paid as one.
- The total payout counts the -$200 payout of Bramble Quay Deals. Nothing is paid to that partner.
- Before any rate is typed, the two partners in other currencies are skipped as well: 4 rows skipped, 17 payouts, $327,746.50 of gross revenue, a total payout of $97,272.34, and $96,233.99 paid now.
- Redfern Home Guides is on hold: its $267.90 payout is carried forward, not paid. Summit Row Coupons has 10% withholding: $343.14 of its $3,431.40 is withheld.
- With the hold and withholding columns set to **Not in the file**, paid now is $99,200.84 and $99,257.84, and $1,000.95 and $943.95 are carried forward, as they were before the sample had those columns.
- With `10` typed as the default withholding and each row its own payout, $9,893.29 is withheld from 12 payouts and $89,039.65 is paid after withholding.
- With every statement laid out for printing, the sample gives 19 statements. In a test in Chromium on Letter paper they printed on 19 pages.
- The sample file has a Partner ID column, and the page picks it. Its IDs agree with its names, so every number here is the same with the picker set to **Not in the file**. The partner table and the payouts download then have no Partner ID column.
- Wren Hollow Journal: EUR 5,200.00 at 1.1 is $5,720.00 and pays $1,630.20. Dapple Court Reviews: GBP 3,000.00 at 1.25 is $3,750.00 and pays $1,068.75.

Compared with the sample last period, each row its own payout:

| | Last period | This period | Change |
|---|---|---|---|
| Gross revenue | $321,760.50 | $337,216.50 | +$15,456.00 (4.80%) |
| Total payout | $95,742.29 | $99,971.29 | +$4,229.00 (4.42%) |

- 14 partners are in both periods, 4 are new, and 1 dropped out.
- Copperline Creators is at its $10,000 guarantee: its gross revenue fell 19.43% and its payout fell $602.00 (5.68%).
- Osprey Lane Digest dropped out. It had $2,750.00 of gross revenue and a $783.75 payout last period.

## What it does not do

- **Pay anyone.** It has no connection to any billing, payment, or partner system.
- **Match partner names that are spelled differently.** Adding up rows matches names by letter case and outer spaces only. `Harbor Pine Media` and `Harbor Pine Media Inc` are two partners. To keep one partner under two spellings, give its rows the same ID in a [partner ID column](#a-partner-id-column).
- **Resolve rows that disagree.** A partner whose rows carry different terms is skipped, not paid on a guess. Fix the file and load it again.
- **Apply terms row by row and then add up.** When rows are added up, the tiers, the guarantee, and the cap apply to the partner's total, not to each row. Use the default choice if each row is its own deal.
- **Issue invoices.** A statement is an estimate from the terms entered. It has no invoice number, dates, tax lines, or payment details, and nothing is sent to the partner.
- **Keep statement files small.** The statements download has 15 or more lines per partner. For tens of thousands of partners it is a large file and takes a moment to build.
- **Remove a cap or guarantee for one partner.** A blank cell means "use the page". If the page has a cap, a file cannot say "no cap" for one partner.
- **Proposed tiers per partner.** The proposed deal in the comparison is applied to every partner as it is on the page.
- **Remember balances for you.** Nothing is saved. You bring each partner's balance in, held or negative, by typing it or in a CSV column, and take the new balance out in the download.
- **Find exchange rates.** You type every rate. The page cannot look one up, and it does not know what date a rate is for.
- **Convert terms or balances.** Only revenue and adjustments are converted. Guarantees, caps, thresholds, tier amounts, and balances in the file are read as reporting currency amounts.
- **Show another currency sign.** Reporting amounts carry a dollar sign whatever the reporting currency code is.
- **Collect a negative balance.** A negative balance is carried forward and comes off later payouts. The page does not bill a partner or say how to recover the amount.
- **Tie a refund to the sale it reverses.** A refund lowers this period's revenue. The page does not know which earlier period the sale was in or what rate it was paid at.
- **Refunds or a negative balance in the one-deal form.** The form at the top takes revenue and a held balance of zero or more. Refunds, adjustments, and negative balances are read from a partner file.
- **Predict revenue.** The next period estimate is your own assumption run through the payout rules. The page fits no trend, knows no seasonality, and gives no range or confidence.
- **Estimate more than one period ahead.** The estimate is the next period only. The several periods run works out periods you have revenue for. It does not estimate any.
- **Keep an applied what-if.** It lasts until you remove it, load a new partner file, or reload the page. Nothing is saved.
- **A what-if per partner.** The three what-if fields apply to every partner. To change one partner's terms, change its row in the file.
- **A what-if on deductions, the guarantee, or the threshold.** The what-if moves share rates, tier boundaries, and the cap. For the rest, change the deal on the page or the file.
- **Sort period names it cannot read as dates or numbers.** Names such as `March` or `Jan 2026` run in the order they first appear in the file.
- **Statements for the several periods run.** Statements, the estimate, and the comparison with last period are for the partner file.
- **Estimate in the one-deal form.** The estimate is for a partner file. For one deal, the chart shows the payout across revenue.
- **Estimate under the proposed deal.** The estimate uses each partner's current terms.
- **Guess at next period's adjustments or holds.** The estimate has no clawbacks or bonuses and takes every hold as released.
- **Compare more than two periods side by side.** The comparison is this period against one other file. The several periods run lists each period, with no change columns.
- **Match renamed partners without an ID.** With no partner ID column, a partner whose name changed shows as one that dropped out and one that is new.
- **Match IDs loosely.** IDs are matched exactly, letter case included. `P-101` and `p-101` are two partners. The page does not check that an ID is unique to one partner or tell you when two IDs share a name.
- **True up whole tiers year to date.** With the reached tier's rate on all revenue, a period is paid at the rate its cumulative total reaches. Earlier periods are not paid again at the higher rate.
- **Start a new tier year inside a run, or start from a position.** Year-to-date tiers count from zero in the first period of the file to its last. Use one file per year.
- **Year-to-date guarantees, caps, or thresholds.** Only the tier position is cumulative. The rest stay per period.
- **Year-to-date tiers for the partner file.** A partner file is one period. The option is for the several periods run.
- **Pay out or schedule an advance.** The page recoups an advance you say exists. It does not record paying one, add a new advance part way through a run, charge interest, or write off what is never earned back.
- **An advance in the one-deal form, or in another currency.** Advances are read from a partner file or a periods file, as reporting currency amounts.
- **Recoup from a held balance, or shield a guarantee.** Only the period's payout is recouped, and a guaranteed payout is recouped like any other.
- **Tax or accounting treatment.** This is a planning tool. Withholding here is a percent you type, taken off a payment. It is not tax advice. The page does not know whether any withholding applies, at what rate, or how to report or pay over what was withheld. Check the output against your contract before you pay anyone.
- **Say why a payment is on hold, or release it.** A hold is a yes in the file for one period. The page keeps no reason and no history.
- **Withholding in the one-deal form.** Holds and withholding are for a partner file. The form at the top does not take them.
- **Print more than 500 statements at once.** Use the statements download for a longer list, or split the file.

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
| `payout.js` | The revenue share math: tiers, guarantee, cap, threshold, held and negative balances, refunds and clawbacks, payment holds, withholding, currency conversion, terms and tiers per partner, adding up rows, an adjustments file, payout concentration, the next period estimate, the what-if, the several periods run with year-to-date tiers, matching by partner ID, advance recoupment, statement lines, the comparison of two deals and of two periods, break-even, and the chart series |
| `csv.js` | Reads and writes CSV, with no dependencies |
| `app.js` | Connects the page to the math |
| `summary.js` | Builds the Markdown summaries and escapes every value in them |
| `sample.js` | Made-up partners for the sample buttons: this period's partner file, an adjustments file, last period's payouts file, a file with three periods, and a second periods file with tiers, an advance, and a renamed partner |
| `guard.js` | Keeps the page hidden if another site tries to embed it |
| `style.css` | Styles, light and dark |
| `test/` | Tests for the math, the clawback rules, holds and withholding, currency conversion, the period comparison, the adjustments file, payout concentration, the next period estimate, the what-if, the several periods run, year-to-date tiers, the partner ID column, advances, the CSV reader, the sample files' numbers, the Markdown summaries, and the security promises |

## Want payouts that run themselves?

A calculator answers "what if". Running payouts every month takes clean revenue data, deal terms stored where a system can read them, and checks before money moves.

- **Guidebook:** a step-by-step guide to partner deal design and payout operations is in progress.
- **Build it with me:** [start a conversation](https://seankhenry.com/?intent=project#contact).

## More free GTM tools

This is one of a series of open source tools. Each one is free, has no signup, and keeps your data on your machine. Three of them can optionally send text you pick to a model provider, with your own key, and only when you turn that on.

| Tool | What it does | Code |
|---|---|---|
| [Speed-to-Lead Calculator](https://seankhenry.com/tools/speed-to-lead-calculator) | How fast your team answers new leads, and what the delay costs. Runs in the browser. | [Source](https://github.com/shenrydev/speed-to-lead-calculator) |
| [CRM Dedupe Auditor](https://seankhenry.com/tools/crm-dedupe-auditor) | Finds likely duplicate records in a CRM export and says why each pair matched. Runs in the browser. | [Source](https://github.com/shenrydev/crm-dedupe-auditor) |
| [Dedupe CLI](https://seankhenry.com/tools/dedupe-cli) | The duplicate finder as a terminal command, with merge plans and cleaned files. | [Source](https://github.com/shenrydev/Dedupe-CLI) |
| [GTM Agent Skills](https://seankhenry.com/tools/gtm-agent-skills) | Skills that teach a coding agent common RevOps jobs. | [Source](https://github.com/shenrydev/gtm-agent-skills) |
| [GTM MCP Server](https://seankhenry.com/tools/gtm-mcp-server) | A read-only local MCP server with tools for CRM exports. | [Source](https://github.com/shenrydev/GTMMCPserver) |
| [RevOps Plugin for Claude Code](https://seankhenry.com/tools/revops-plugin) | The skills, an analyst agent and the server in one install. | [Source](https://github.com/shenrydev/RevOpspluginforClaudeCode) |
| [Awesome GTM Engineering](https://seankhenry.com/tools/awesome-gtm-engineering) | A curated list of open source GTM tools, with the license on every entry. | [Source](https://github.com/shenrydev/awesome-gtm-engineering) |
| [Agent Guardrail Starter](https://seankhenry.com/tools/agent-guardrail-starter) | A plan, limits, approval, a receipt and an undo between an automated agent and changes to your CRM records. | [Source](https://github.com/shenrydev/agent-guardrail-starter) |
| [GTM Systems Scorecard](https://seankhenry.com/tools/gtm-systems-scorecard) | Grades your go-to-market systems across six areas and ranks your own gaps. Runs in the browser. | [Source](https://github.com/shenrydev/GTM-Systems-Scorecard) |
| [ICP Account Scorer](https://seankhenry.com/tools/icp-account-scorer) | Scores every account in a CSV from 0 to 100 against your ideal customer profile, with a tier and the reasons. Runs in the browser. | [Source](https://github.com/shenrydev/ICP-account-scorer) |
| [Reverse Funnel Calculator](https://seankhenry.com/tools/reverse-funnel-calculator) | Works backwards from a revenue target to the deals, meetings and leads it takes, and the latest date each must exist. Runs in the browser. | [Source](https://github.com/shenrydev/reverse-funnel-calculator) |
| [Pipeline Coverage Calculator](https://seankhenry.com/tools/pipeline-coverage-calculator) | Says whether you have enough pipeline to hit the number, and how much more you need if not. Runs in the browser. | [Source](https://github.com/shenrydev/pipeline-coverage-calculator) |
| [Account Research Brief](https://seankhenry.com/tools/account-research-brief) | Paste what you already have about one account and get a one-page brief with fixed sections, every signal quoted from your own text. Runs in the browser. | [Source](https://github.com/shenrydev/account-research-brief) |
| [Call Transcript to CRM Notes](https://seankhenry.com/tools/call-transcript-to-crm-notes) | Paste one sales call transcript and get CRM-ready notes with fixed sections, every next step quoted from the transcript. Runs in the browser. | [Source](https://github.com/shenrydev/call-transcript-to-crm-notes) |
| [Sales Capacity Planner](https://seankhenry.com/tools/sales-capacity-planner) | How many reps you need, hired by when, to hit the number, from your own quota, ramp, attrition and hiring plan. Runs in the browser. | [Source](https://github.com/shenrydev/sales-capacity-planner) |
| [CAC Payback and LTV Calculator](https://seankhenry.com/tools/cac-payback-ltv-calculator) | What a customer costs to win, how long it takes to earn that back, and what a customer is worth, with the definition used shown. Runs in the browser. | [Source](https://github.com/shenrydev/cac-payback-ltv-calculator) |
| [Sales Commission Calculator](https://seankhenry.com/tools/sales-commission-calculator) | What each rep is paid on a set of closed deals under a tiered plan, with quota, tiers, a cap and a draw, and the working shown line by line. Runs in the browser. | [Source](https://github.com/shenrydev/sales-commission-calculator) |
| [Discount Impact Calculator](https://seankhenry.com/tools/discount-impact-calculator) | What a discount does to margin per deal and how many more deals it takes to make the same total margin, with the working shown line by line. Runs in the browser. | [Source](https://github.com/shenrydev/discount-impact-calculator) |
| [Outbound Math Calculator](https://seankhenry.com/tools/outbound-math-calculator) | How many accounts, contacts, replies and touches it takes to hold the meetings you need, from your own rates, with a check against the team's time. Runs in the browser. | [Source](https://github.com/shenrydev/outbound-math-calculator) |

Want to help? See [CONTRIBUTING.md](CONTRIBUTING.md).

## License

MIT. See [LICENSE](LICENSE).
