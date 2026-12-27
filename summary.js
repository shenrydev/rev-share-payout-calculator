// Builds the Markdown summaries that the "Copy summary as Markdown" buttons
// put on the clipboard. Pure text in, pure text out: no DOM and no network.
// Every value is escaped, so text from a partner file cannot add Markdown or
// HTML, cannot break a table, and a bare web address does not become a link.
(function (root) {
  "use strict";

  var RevShare = typeof module !== "undefined" && module.exports ? require("./payout.js") : root.RevShare;

  // The longest any one value may be in the summary.
  var MAX_VALUE = 80;
  // The most partners the table lists. The rest are counted in one line.
  var MAX_PARTNERS = 20;

  // Cuts text to a limit without splitting a character in two.
  function cut(text, limit) {
    if (text.length <= limit) return text;
    var kept = text.slice(0, limit);
    var last = kept.charCodeAt(kept.length - 1);
    if (last >= 0xd800 && last <= 0xdbff) kept = kept.slice(0, -1);
    return kept + "...";
  }

  // Makes one value safe to place in Markdown. Backslash goes first so the
  // escapes added after it are not escaped again.
  function escapeMarkdown(value, limit) {
    var text = String(value === undefined || value === null ? "" : value);
    // Line breaks, tabs, and other control characters become one space.
    text = text.replace(/[\u0000-\u001f\u007f\u0085\u2028\u2029]+/g, " ").trim();
    text = cut(text, limit > 0 ? limit : MAX_VALUE);
    return text
      .replace(/\\/g, "\\\\")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/[|`*_\[\]~#]/g, "\\$&")
      .replace(/\b(https?|ftp|mailto):/gi, "$1\\:")
      .replace(/\bwww\./gi, function (match) {
        return match.slice(0, 3) + "\\.";
      });
  }

  function item(label, value) {
    return "- **" + escapeMarkdown(label) + ":** " + escapeMarkdown(value, 240);
  }

  function tableLine(cells) {
    return "| " + cells.map(function (cell) {
      return escapeMarkdown(cell);
    }).join(" | ") + " |";
  }

  function people(format, number) {
    return format.count(number) + (number === 1 ? " partner" : " partners");
  }

  var CLOSING = "An estimate from the Rev Share and Payout Calculator. Not accounting or tax advice.";

  // One deal at one revenue figure, as section 1 of the page shows it.
  // `format` holds the page's own formatters, so the figures read the same:
  //   { money, percent, count, terms(deal), status(result) }
  function dealMarkdown(input, format) {
    var deal = input.deal;
    var result = input.result;
    var lines = ["## Rev share deal summary", "", "### Deal terms", "", item("Terms", format.terms(deal)), "", "### Result, per month", ""];
    lines.push(item("Gross revenue", format.money(result.gross)));
    if (deal.deductions > 0) lines.push(item("Deductions", format.percent(deal.deductions) + " (" + format.money(result.deducted) + ")"));
    lines.push(item("Net revenue", format.money(result.net)));
    lines.push(item("Partner payout", format.money(result.payout) + " (" + format.percent(result.effectiveRate) + " of gross)"));
    if (result.balance > 0) lines.push(item("Balance held from earlier months", format.money(result.balance)));
    lines.push(item("Paid now", format.money(result.payable)));
    if (result.carry > 0) lines.push(item("Balance to carry forward", format.money(result.carry)));
    lines.push(item("You keep", format.money(result.keep)));
    if (input.comparison) {
      var comparison = input.comparison;
      var signed = function (value) {
        return (value > 0 ? "+" : "") + format.money(value);
      };
      lines.push("", "### Proposed deal at the same revenue", "");
      if (input.proposed) lines.push(item("Terms", format.terms(input.proposed)));
      lines.push(item("Partner payout", format.money(comparison.proposed.payout) + " (" + signed(comparison.payoutChange) + ")"));
      lines.push(item("You keep", format.money(comparison.proposed.keep) + " (" + signed(comparison.keepChange) + ")"));
    }
    lines.push("", CLOSING);
    return lines.join("\n") + "\n";
  }

  // Every partner in a file: the terms in use, the totals the page shows, and
  // the partners with the largest payouts. `input` is
  //   { deal, batch, fileName }
  // where deal is the page's deal with the default withholding rate and batch
  // is what RevShare.batch returned.
  function batchMarkdown(input, format) {
    var batch = input.batch;
    var totals = batch.totals;
    var payment = batch.payment;
    var withholding = payment.rated > 0;
    var paidAfter = RevShare.afterWithholding(totals.payable, payment.withheld);
    var lines = ["## Rev share payout summary", "", "### Deal terms", ""];
    lines.push(item("Terms on the page", format.terms(input.deal)));
    if (input.fileName) lines.push("- **File:** " + escapeMarkdown(input.fileName));
    var own = batch.rows.filter(function (row) {
      return row.fromFile && row.fromFile.length > 0;
    }).length;
    if (own > 0) lines.push(item("Partners with terms from the file", format.count(own)));

    lines.push("", "### Totals", "");
    lines.push(item("Partners", format.count(totals.partners)));
    lines.push(item("Gross revenue", format.money(totals.gross)));
    lines.push(item("Total payout", format.money(totals.payout)));
    lines.push(item("You keep", format.money(totals.keep)));
    lines.push(item("Paid now", format.money(totals.payable)));
    lines.push(item("Balance to carry forward", format.money(totals.carry)));
    if (payment.holdPartners > 0)
      lines.push(item("On hold", people(format, payment.holdPartners) + ", " + format.money(payment.onHold) + " carried forward"));
    if (withholding) {
      lines.push(item("Withheld", format.money(payment.withheld) + " from " + people(format, payment.withheldPartners)));
      lines.push(item("Paid after withholding", format.money(paidAfter)));
    }
    if (batch.skipped > 0) lines.push(item(batch.combined ? "Partners skipped" : "Rows skipped", format.count(batch.skipped)));
    // What an adjustments file did, when one is loaded. See RevShare.ledgerReport.
    var ledger = input.ledger;
    if (ledger) {
      var left = ledger.problems.length;
      var applied = format.count(ledger.applied) + (ledger.applied === 1 ? " line" : " lines") + " applied to " + format.count(ledger.partners) + (ledger.partners === 1 ? " payout" : " payouts");
      applied += ", " + format.money(ledger.added) + " added and " + format.money(ledger.taken) + " taken off";
      if (left > 0) applied += ", " + format.count(left) + (left === 1 ? " line" : " lines") + " not applied";
      lines.push(item("Adjustments file", applied));
    }
    // How much of the payouts the largest partners get.
    var spread = RevShare.concentration(batch.rows);
    if (spread.partners >= 2) {
      var shares = spread.top
        .filter(function (entry) {
          return entry.count < spread.partners;
        })
        .map(function (entry) {
          return (entry.count === 1 ? "the largest partner gets " : "the largest " + entry.count + " get ") + format.percent(entry.share);
        });
      lines.push(item("Payout concentration", shares.join(", ") + " of the payouts above zero"));
    }

    // Largest payout first. Partners with the same payout keep the file's order.
    var ranked = batch.rows
      .map(function (row, index) {
        return { row: row, index: index };
      })
      .sort(function (a, b) {
        return b.row.result.payout - a.row.result.payout || a.index - b.index;
      });
    var top = ranked.slice(0, MAX_PARTNERS);
    if (top.length > 0) {
      var titles = ["Partner", "Gross revenue", "Payout", "Status", "Paid now"];
      if (withholding) titles.push("Withheld", "Paid after withholding");
      lines.push("", "### Top partners by payout", "", tableLine(titles));
      lines.push(
        "| " + titles.map(function () {
          return "---";
        }).join(" | ") + " |",
      );
      top.forEach(function (entry) {
        var result = entry.row.result;
        var cells = [entry.row.partner, format.money(result.gross), format.money(result.payout), format.status(result), format.money(result.payable)];
        if (withholding) cells.push(format.money(result.withheld), format.money(RevShare.afterWithholding(result.payable, result.withheld)));
        lines.push(tableLine(cells));
      });
      var rest = ranked.length - top.length;
      if (rest > 0) lines.push("", format.count(rest) + " more " + (rest === 1 ? "partner" : "partners") + " " + (rest === 1 ? "is" : "are") + " not in this table.");
    }
    lines.push("");
    if (withholding) lines.push("Withholding is arithmetic only, not tax advice.", "");
    lines.push(CLOSING);
    return lines.join("\n") + "\n";
  }

  var api = {
    MAX_VALUE: MAX_VALUE,
    MAX_PARTNERS: MAX_PARTNERS,
    escapeMarkdown: escapeMarkdown,
    dealMarkdown: dealMarkdown,
    batchMarkdown: batchMarkdown,
  };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.RevShareSummary = api;
})(typeof globalThis !== "undefined" ? globalThis : this);
