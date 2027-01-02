# Security

Deal terms and partner revenue are confidential. This tool is built so that neither ever leaves your device.

## What this tool does with your numbers

- Everything you type is worked out by your browser, on your device.
- A partner file is read by your browser. It is never uploaded.
- There is no server, no database, no login, no cookies, and no analytics.
- The page has no third-party scripts, fonts, or images.
- A content security policy in `index.html` sets `default-src 'none'`. The browser itself refuses any network request the page tries to make, including to this project's author.
- Nothing is saved, on a server or in your browser. Reload the page and your deal and file are gone from it.
- All five downloads are built in your browser and saved straight to your device.
- A second file, loaded to compare with last period, is read by your browser the same way. It is never uploaded.
- A file of adjustments is read by your browser the same way. It is never uploaded, and it adds no download.
- A next period estimate is arithmetic on the numbers already in the page and a change you give. Nothing is looked up, no trend is fitted, and it adds no download.
- A file with several periods is read by your browser the same way. It is never uploaded. The run is worked out in the page and nothing about it is kept.
- Year-to-date tiers are arithmetic on the periods file already in the page. No position is kept between runs: it starts at zero each time and is gone when you reload.
- A partner ID is read from a column of your file and is used only to match rows to each other. It is never looked up anywhere, and the page keeps no list of partners, IDs, or names.
- An advance and its recoupment rate are read from the file. What is left of an advance is worked out in the page and written only to the downloads you ask for.
- A what-if is arithmetic on the numbers already in the page and a change you type. It changes no payout until you press Apply. An applied what-if is held in the page only: it is gone when you remove it, load a new partner file, or reload.
- No exchange rate is fetched or built in. The only rates are the ones you type, and they are gone when you reload the page.
- A partner statement is shown in the same page. It opens no new window and is not stored. Printing it uses your browser's own print dialog.
- Printing every statement at once works the same way. The statements are laid out in the same page and the stylesheet puts each partner on its own page. No new window, no file, no library.
- A withholding rate is read from the file or typed by you. None is built in or looked up. It is arithmetic only, not tax advice.
- "Copy summary as Markdown" puts text on your clipboard when you press it, or shows it in a read-only box when the clipboard is not available. The page never reads your clipboard. The summary of a partner file holds the file name and up to 20 partner names. With a periods file loaded it also holds that file's name, its period names, and up to 20 more partner names.
- The tool has no connection to your billing, payment, or partner systems. It cannot pay anyone or change anything.

## How to check this yourself

1. Open the page, then open your browser's developer tools and select the Network tab.
2. Change the deal and load a file. No requests appear.
3. Read the source. It is seven small files: `index.html`, `guard.js`, `csv.js`, `payout.js`, `sample.js`, `summary.js`, `app.js`.

You can also download the repo, turn off your internet connection, and open `index.html`. It works the same.

## What it defends against

| Attack | Defense |
|---|---|
| Your deal terms or partner revenue being sent somewhere | The content security policy blocks every outbound request. There is no code that makes one. |
| A CSV cell that contains script or HTML | The page never builds HTML from text. Cells are shown as plain text. Trusted Types is enforced, so browsers that support it refuse to let any script do otherwise. |
| A CSV cell that contains a spreadsheet formula | In the download, any cell that starts with `=`, `+`, `-`, `@`, tab, or return gets a leading `'`, so a spreadsheet shows it as text and does not run it. Amounts the tool worked out are written as plain numbers. |
| A typed value that is not a number | Every field is checked. Anything that is not a sensible amount or rate shows an error and is not used. |
| A terms cell in a partner file that is not a number | The row is skipped and listed with a reason. The reason never repeats what the cell held. |
| A tiers cell in a partner file that holds script, markup, or a formula | The cell is read by a strict parser that accepts only rates, amounts, and the words `to`, `above`, `whole`, and `marginal`. Anything else skips the row. The reason names the tier and never repeats the text. The page and the download write tiers again from the numbers that were read, not from the cell. |
| A partner name that holds script, markup, or a formula | It is shown as plain text in the table, the skipped list, the statement, the comparison, and the button label. In every download it goes through the same formula guard, on every line. |
| A partner name or file name that holds Markdown, markup, a link, or a formula, copied in the Markdown summary | Every value goes through one escape function. `\` is escaped first, then `&`, `<`, and `>` become entities, then `` \| ` * _ [ ] ~ # `` get a backslash. Line breaks become spaces, so a name cannot start a new table row or a heading. A backslash is put into `http:`, `https:`, `ftp:`, `mailto:`, and `www.` so a bare address is not turned into a link. An empty HTML comment is put after an `@` that a letter or digit follows, so an email address is not turned into a link and a name is not turned into a mention. A value over 80 characters is cut. |
| A currency cell that holds script, markup, or a formula | A currency is used only when the cell is exactly three letters. Anything else skips the row, and the reason never repeats the text. A rate is read only from the fields on the page, never from the file. |
| An adjustment or a refund that holds a formula | It is read by the same strict amount reader as revenue. Anything that is not a plain amount skips the row. A negative amount is written to a download as a number, not as text a spreadsheet could run. |
| A partner ID cell that holds script, markup, or a formula | An ID is never read as a number or as code. It is one line of text, compared with other IDs for an exact match and nothing else. It is shown as plain text in the table, the statement, and the comparison, and in every download it goes through the same formula guard as a partner name. IDs are matched through a map, so an ID such as `__proto__` is only a key like any other. A partner keeps at most 20 earlier names, and each is shown and written the same guarded way. The Markdown summary holds no ID and no earlier name. |
| An advance or recoupment cell that holds script, markup, or a formula | The advance is read by the same strict amount reader as every other amount, and the recoupment rate by the same strict reader as every other rate. Anything else, a negative advance, or a rate over 100% skips the row, and the reason is fixed text that never repeats the cell. The page and the downloads write both back as numbers. |
| A hold or withholding cell that holds script, markup, or a formula | A hold is used only when the cell is one of a few fixed words for yes or no. A withholding rate is read by the same strict reader as every other rate. Anything else skips the row, and the reason never repeats the text. The download writes the hold as `Yes` or `No` and the rest as numbers. |
| An adjustments file with hostile content | It goes through the same reader, the same 20 MB and 50,000 row limits, and the same plain-text display. An amount is read by the same strict amount reader as revenue, and a line whose amount is not a plain amount is not applied. A line with no ID whose name is on more than one partner, two partner IDs or a partner with an ID and one without, is not applied either, so an amount is never put on a partner the line did not single out. The reason for a line that is not applied is fixed text and never repeats a cell. A reason from the file is kept as one line of at most 80 characters, shown as plain text, and goes through the formula guard in the statements download. A statement spells out at most 10 lines. |
| A cell for the next period estimate, an expected change or next period revenue, that holds script, markup, or a formula | The percent is read by a strict reader that accepts a plain number from -100 to 1,000 and refuses a bare fraction. The amount is read by the same strict amount reader as revenue. Anything else gives that partner no estimate, and the reason is fixed text that never repeats the cell. This period's payouts never read these cells. The download writes the assumption as fixed words and numbers, and the estimate as numbers. |
| A what-if field that holds script, markup, or a formula | The three fields are read by strict readers that accept a plain number in a fixed range. Anything else shows an error, and no what-if is worked out. The error is fixed text. The words that describe a change, on the page, in the download, and in the Markdown, are written from the numbers that were read. A change that a partner's terms cannot take is refused with a fixed reason, never trimmed to fit. |
| A periods file with hostile content | It goes through the same reader, the same 20 MB and 50,000 row limits, and the same plain-text display. A period name is kept as one line of at most 40 characters, shown as plain text, escaped in the Markdown summary, and put through the formula guard in the download. A column with more than 24 period names is refused. A row with no period, or with neither a partner name nor an ID, is left out, and the reason is fixed text. The year-to-date tiers option is a checkbox, and the words that say which way tiers were applied, and how a share was worked out, are written from fixed text and the numbers that were read. |
| A rate that is zero, negative, not a number, or absurdly large | It is not used. The field shows an error and rows in that currency are skipped and listed. |
| A second file with hostile content | Last period's file goes through the same reader, the same 20 MB and 50,000 row limits, and the same plain-text display as the first. |
| A partner statement built from your numbers | It is built node by node in a section of the same page. No new window, no markup strings, no storage, no images. Printing hides the rest of the page with the stylesheet. |
| A chart built from your numbers | The chart is drawn node by node as SVG. It uses no markup strings, no inline styles, and no outside library. |
| Running text as code | The policy blocks `eval` and similar. Inline scripts and inline styles are blocked too. |
| Another site embedding the tool to trick you (clickjacking) | The page stays hidden unless it is the top-level page. |
| A huge or broken file freezing the page | Files over 20 MB are refused. Only the first 50,000 rows are read. A deal can have at most 8 tiers, on the page and in a tiers cell. A tiers cell over 400 characters is refused. Adding up rows is one pass over the file, and so is the comparison with last period. The tables show 100 partners at a time. Printing every statement lays out at most 500 partners. At most 30 currency codes get a rate field. One run works out at most 24 periods, and at most 10 what-if changes can be applied on top of each other. Files that are not text are refused. |
| A compromised dependency | There are none. |
| Tracking or data left behind | No cookies, no local storage, no analytics, and nothing written to the address bar. |

Tests in `test/security.test.js` check these on every change, so a later edit cannot quietly remove one.

## Limits you should know

- This is a static page hosted on GitHub Pages. Whoever controls this repository controls what the demo serves. If that matters to you, or your company's rules say deal terms cannot go into web tools, download the files, read them, and run your own copy offline.
- The frame protection relies on script, because GitHub Pages cannot send the response header that does this job natively. It fails closed: if scripts are disabled, the page stays hidden.
- Browser extensions you have installed can read any page you visit. No web page can prevent that.
- A rate you type is used as it is. The page cannot check it against any source, so a mistyped rate gives a wrong payout.
- The downloaded files, a printed or saved statement, and the copied summary contain your numbers. Treat them like the original data.
- Withholding is a percent of a payment and nothing more. The page cannot tell you whether a rate is right or required.
- A statement is an estimate, not an invoice. It carries no payment details, and the tool cannot send it to anyone.
- The statements download for tens of thousands of partners is a large file. The browser builds it in memory.
- The leading `'` added to formula-like partner names is visible in some spreadsheet apps.
- IDs are matched exactly. The page cannot tell that two IDs are one partner, or that one ID was given to two partners by mistake. Rows with the same ID are treated as one partner, so a wrong ID in a file adds one partner's revenue to another's.
- The downloads carry the partner ID and earlier names when an ID column is picked. Treat them like the rest of the file.
- An advance is used as the file gives it. The page cannot check that the amount is still unrecouped. Rows of one partner never recoup one advance twice: when each row is its own payout they draw it down in the order of the file, and in a several periods run the recoupment percent last stated comes along with what is left.
- A next period estimate is only as good as the change you type. The page cannot check it, and it is labelled as an estimate wherever it is shown or written.
- This is a planning tool. Check its output against your contract before you pay anyone.

## Supply chain

- Zero runtime dependencies and zero build step. What is in the repo is what runs.
- The test workflow pins its one GitHub Action to a commit and has read-only permissions.

## Reporting a problem

Open a private report from the repository's Security tab, under "Report a vulnerability". Please do not open a public issue for security problems.
