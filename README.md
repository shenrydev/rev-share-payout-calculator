# Rev Share and Payout Calculator

Model a revenue share deal with a partner, affiliate, creator, or publisher. See what they earn and what you keep, test a new deal against the current one, and work out payouts for every partner from a CSV.

Everything runs in your browser. Your deal terms and partner revenue are never uploaded. No signup, no API keys, no tracking.

**[Try the live demo](https://shenrydev.github.io/rev-share-payout-calculator/)**

[![The calculator showing a tiered revenue share deal, the partner payout, and a tier breakdown](docs/screenshot.png)](https://shenrydev.github.io/rev-share-payout-calculator/)

## What it does

- **Models the deal you actually have:** one flat rate, or up to 8 tiers by revenue.
- **Handles both kinds of tier:** each rate applies only to the revenue inside its tier, or the reached tier's rate applies to all revenue. These pay very different amounts, and contracts are often vague about which one is meant.
- **Covers the fine print:** deductions before the split, a minimum guarantee, a payout cap, and a payout threshold.
- **Shows both sides:** the partner's payout, what you keep, and the effective rate on gross revenue.
- **Explains the number:** a tier breakdown shows how much revenue fell in each tier and what it paid.
- **Compares two deals:** put a proposed deal next to the current one. See the change per month and per year.
- **Finds the break-even:** how much revenue the new deal needs before you, and the partner, are no worse off than today.
- **Runs the whole partner list:** upload a CSV with one row per partner. Get each payout, who is held under the threshold, and the totals.
- **Exports the payout sheet:** download a CSV with payout, amount paid now, amount held, and status for every partner.
- **Copies a summary:** one click gives you plain text for an email or a deal note.

Press **Try it with sample data** on the page to see the partner list work on made-up partners first.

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

The payout is worked out in five steps, in this order.

| Step | What happens | Example |
|---|---|---|
| 1. Deductions | A percentage is taken off gross revenue for fees, refunds, and chargebacks. What is left is net revenue. | $40,000 gross, 5% deductions, $38,000 net |
| 2. Share | The flat rate or the tiers are applied to net revenue. | 30% of $38,000 is $11,400 |
| 3. Minimum guarantee | If the share is under the guarantee, the partner gets the guarantee. | Share $800, guarantee $1,000, payout $1,000 |
| 4. Cap | If the payout is over the cap, the partner gets the cap. | Share $11,400, cap $10,000, payout $10,000 |
| 5. Threshold | A payout under the threshold is held, not paid. | Payout $28.50, threshold $50, held |

**You keep** is net revenue minus the payout. It can be negative when a guarantee is larger than the net revenue the partner brought in. The page says so when that happens.

**Effective rate** is the payout divided by gross revenue. It is the one number that lets you compare deals with different shapes.

### The two kinds of tier

Take tiers of 20% up to $10,000, 30% up to $50,000, and 40% above that, with $38,000 of net revenue.

| How tiers apply | Working | Payout |
|---|---|---|
| Each rate applies only to revenue inside its tier | 20% of the first $10,000, plus 30% of the next $28,000 | $10,400 |
| The reached tier's rate applies to all revenue | $38,000 is in the 30% tier, so 30% of all of it | $11,400 |

With the second kind, crossing a tier line gives the partner a jump in pay. One more dollar of revenue can cost you hundreds. The calculator lets you see that before you sign.

### Break-even

When you compare two deals, the calculator searches for the lowest gross revenue at which the proposed deal leaves you keeping at least what you keep today. It does the same for what the partner earns. It looks up to 100 times today's revenue and tells you if there is no such point. It assumes nothing changes except the partner's revenue.

### Payouts for every partner

The CSV needs one row per partner, a name column, and a revenue column. The page guesses both and you can change them. Comma, semicolon, tab, and pipe separated files all work, up to 20 MB and 50,000 rows.

- Amounts such as `$84,200.00` and `84200` are both read.
- A row whose revenue is blank, text, or negative is skipped, and the page tells you how many were skipped.
- The same deal is applied to every partner. If you turn on the comparison, each partner also gets the proposed payout and the change.

## What it does not do

- **Pay anyone.** It has no connection to any billing, payment, or partner system.
- **Different deals per partner in one file.** One deal is applied to the whole list.
- **Carry balances forward.** A held payout is shown as held. The tool does not remember it next month.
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
| `payout.js` | The revenue share math: tiers, guarantee, cap, threshold, comparison, break-even |
| `csv.js` | Reads and writes CSV, with no dependencies |
| `app.js` | Connects the page to the math |
| `sample.js` | Made-up partners for the sample button |
| `guard.js` | Keeps the page hidden if another site tries to embed it |
| `style.css` | Styles, light and dark |
| `test/` | Tests for the math, the CSV reader, and the security promises |

## Want payouts that run themselves?

A calculator answers "what if". Running payouts every month takes clean revenue data, deal terms stored where a system can read them, and checks before money moves.

- **Guidebook:** a step-by-step guide to partner deal design and payout operations is in progress.
- **Build it with me:** [start a conversation](https://seankhenry.com/?intent=project#contact).

More tools in this series: [Speed-to-Lead Calculator](https://github.com/shenrydev/speed-to-lead-calculator) and [CRM Dedupe Auditor](https://github.com/shenrydev/crm-dedupe-auditor).

## License

MIT. See [LICENSE](LICENSE).
