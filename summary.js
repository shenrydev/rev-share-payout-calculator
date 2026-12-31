// Builds the Markdown summaries that the "Copy summary as Markdown" buttons
// put on the clipboard. Pure text in, pure text out: no DOM and no network.
// Every value is escaped, so text from a partner file cannot add Markdown or
// HTML, cannot break a table, and a bare web or email address does not
// become a link.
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
      })
      // A bare email address, or an at sign before a name, would become a
      // link or a mention. Renderers join the text around a backslash or an
      // entity again before they look for one, so neither stops it. An empty
      // HTML comment does: it shows nothing and splits the text in two.
      .replace(/@(?=[\p{L}\p{N}])/gu, "@<!-- -->");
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

  // Said wherever the next period estimate is written.
  var ESTIMATE_NOTE = "An estimate from your own assumption about revenue. It is not a prediction, and nothing here is paid or promised.";
  // Said wherever a what-if that is not applied is written.
  var WHAT_IF_NOTE = "A what-if. It is not applied: the totals and the payouts in this summary use the terms as they are.";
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
  //   { deal, batch, fileName, ledger, forecast, applied, whatIf, run,
  //     ownId, showAdvance }
  // where deal is the page's deal with the default withholding rate and batch
  // is what RevShare.batch returned. ledger and forecast are optional: what
  // RevShare.ledgerReport and RevShare.forecast returned. With a forecast,
  // format.basis(basis) gives the words for what an estimate is based on.
  // applied is the words for a what-if the user applied, or "". whatIf is
  // { result, words } for one that is not applied: what RevShare.whatIf
  // returned and the change in words. run is { result, fileName }: what
  // RevShare.periodRun returned for a file with several periods. ownId is
  // true when a partner ID column is picked, and showAdvance when an advance
  // column is. Lines about either are written only then.
  function batchMarkdown(input, format) {
    var batch = input.batch;
    var totals = batch.totals;
    var payment = batch.payment;
    var withholding = payment.rated > 0;
    var paidAfter = RevShare.afterWithholding(totals.payable, payment.withheld);
    var lines = ["## Rev share payout summary", "", "### Deal terms", ""];
    lines.push(item("Terms on the page", format.terms(input.deal)));
    // A what-if the user applied changes every payout below, so it is said
    // with the terms.
    if (input.applied) lines.push(item("What-if applied to every partner's terms", input.applied));
    if (input.fileName) lines.push("- **File:** " + escapeMarkdown(input.fileName));
    var own = batch.rows.filter(function (row) {
      return row.fromFile && row.fromFile.length > 0;
    }).length;
    if (own > 0) lines.push(item("Partners with terms from the file", format.count(own)));
    if (input.ownId) {
      var renamed = batch.rows.filter(function (row) {
        return row.names && row.names.length > 0;
      }).length;
      lines.push(item("Partners matched by", "partner ID, not by name" + (renamed > 0 ? ". " + format.count(renamed) + (renamed === 1 ? " payout is" : " payouts are") + " for a partner with more than one name, shown under the latest" : "")));
    }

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
    // Advances: what this period recouped, and what is still unrecouped.
    var lent = batch.advance;
    if (lent && (input.showAdvance || lent.partners > 0)) {
      lines.push(item("Advance recouped this period", format.money(lent.recouped) + " from " + format.count(lent.recoupedPartners) + (lent.recoupedPartners === 1 ? " payout" : " payouts") + ", not paid again"));
      lines.push(item("Unrecouped advance balance", format.money(lent.left) + " of the " + format.money(lent.brought) + " brought in by " + people(format, lent.partners)));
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
    // The next period estimate, when the user gave an assumption. Every
    // heading that holds one says it is an estimate.
    var forecast = input.forecast;
    var estimates = new Map();
    if (forecast) {
      forecast.rows.forEach(function (entry) {
        estimates.set(entry.index, entry);
      });
      var signedMoney = function (value) {
        return (value > 0 ? "+" : "") + format.money(value);
      };
      var now = forecast.totals.current;
      var next = forecast.totals.next;
      var kinds = { typed: 0, file: 0, page: 0, mixed: 0 };
      var pageBasis = null;
      forecast.rows.forEach(function (entry) {
        kinds[entry.basis.kind]++;
        if (entry.basis.kind === "page") pageBasis = entry.basis;
      });
      var basis = [];
      if (kinds.page > 0) basis.push(people(format, kinds.page) + ": " + format.basis(pageBasis).toLowerCase());
      if (kinds.file > 0) basis.push(people(format, kinds.file) + ": a change in percent from the file");
      if (kinds.typed > 0) basis.push(people(format, kinds.typed) + ": next period revenue from the file");
      if (kinds.mixed > 0) basis.push(people(format, kinds.mixed) + ": differs by row");
      lines.push("", "### Next period estimate", "", ESTIMATE_NOTE, "");
      lines.push(item("Assumption", basis.length > 0 ? basis.join("; ") : "none could be used"));
      lines.push(item("Rules", "the same terms and rates as this period. Balances carried out of this period come in, holds are taken as released, and adjustments are not repeated"));
      if (forecast.left > 0) lines.push(item("Partners with no estimate", format.count(forecast.left) + ", left out of both columns"));
      lines.push("", tableLine(["", "This period", "Next period (estimate)", "Change (estimate)"]), "| --- | --- | --- | --- |");
      [
        ["Gross revenue", "gross"],
        ["Total payout", "payout"],
        ["Paid now", "payable"],
      ].forEach(function (row) {
        lines.push(tableLine([row[0], format.money(now[row[1]]), format.money(next[row[1]]), signedMoney(next[row[1]] - now[row[1]])]));
      });
    }
    // A what-if that is on the page and not applied. It sits next to the
    // totals and never takes their place.
    var whatIf = input.whatIf;
    var compared = new Map();
    var signed = function (value) {
      return (value > 0 ? "+" : "") + format.money(value);
    };
    if (whatIf) {
      whatIf.result.rows.forEach(function (entry) {
        compared.set(entry.index, entry);
      });
      var before = whatIf.result.totals.current;
      var after = whatIf.result.totals.next;
      lines.push("", "### What-if", "", WHAT_IF_NOTE, "");
      lines.push(item("Change", whatIf.words));
      lines.push(item("Partners compared", format.count(whatIf.result.totals.partners) + ", " + format.count(whatIf.result.moved) + " with another payout"));
      if (whatIf.result.left > 0) lines.push(item("Partners with no what-if", format.count(whatIf.result.left) + ", left out of both columns"));
      lines.push("", tableLine(["", "As it is", "What-if", "Difference"]), "| --- | --- | --- | --- |");
      [
        ["Total payout", "payout"],
        ["You keep", "keep"],
        ["Paid now", "payable"],
      ].forEach(function (row) {
        lines.push(tableLine([row[0], format.money(before[row[1]]), format.money(after[row[1]]), signed(after[row[1]] - before[row[1]])]));
      });
    }
    if (top.length > 0) {
      var titles = ["Partner", "Gross revenue", "Payout", "Status", "Paid now"];
      if (withholding) titles.push("Withheld", "Paid after withholding");
      if (forecast) titles.push("Assumption", "Payout, next period (estimate)");
      if (whatIf) titles.push("Payout, what-if", "Difference, what-if");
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
        if (forecast) {
          var estimate = estimates.get(entry.row.index);
          cells.push(estimate ? format.basis(estimate.basis) : "No estimate", estimate ? format.money(estimate.next.payout) : "");
        }
        if (whatIf) {
          var other = compared.get(entry.row.index);
          cells.push(other ? format.money(other.next.payout) : "No what-if", other ? signed(other.next.payout - result.payout) : "");
        }
        lines.push(tableLine(cells));
      });
      var rest = ranked.length - top.length;
      if (rest > 0) lines.push("", format.count(rest) + " more " + (rest === 1 ? "partner" : "partners") + " " + (rest === 1 ? "is" : "are") + " not in this table.");
    }
    // Several periods worked out in one run, from their own file.
    var run = input.run;
    if (run) {
      var all = run.result.totals;
      lines.push("", "### Several periods in one run", "");
      if (run.fileName) lines.push("- **File:** " + escapeMarkdown(run.fileName));
      lines.push(item("Periods", format.count(run.result.periods.length) + (run.result.order === "sorted" ? ", in the order of their names" : ", in the order they first appear in the file")));
      lines.push(item("Partners", format.count(all.partners)));
      // Which way tiers were applied is always said.
      lines.push(item("Tiers", run.result.cumulative ? "year to date. A partner's tier position is cumulative across the periods of this run, starting from zero in the first one" : "each period on its own. Every period's tiers start again at zero"));
      lines.push(item("Total payout, all periods", format.money(all.payout)));
      lines.push(item("Paid, all periods", format.money(all.payable)));
      lines.push(item("Held balance after the last period", format.money(all.carry)));
      if (all.owed < 0) lines.push(item("Negative balance after the last period", format.money(all.owed)));
      var runLent = run.result.advance;
      var withAdvance = Boolean(runLent && runLent.partners > 0);
      if (withAdvance) {
        lines.push(item("Advance recouped, all periods", format.money(runLent.recouped) + " of the " + format.money(runLent.brought) + " brought in by " + people(format, runLent.partners)));
        lines.push(item("Unrecouped advance balance after the last period", format.money(runLent.left)));
      }
      var renamedInRun = run.result.partners.filter(function (partner) {
        return partner.names && partner.names.length > 0;
      }).length;
      if (renamedInRun > 0) lines.push(item("Partners matched by ID under more than one name", format.count(renamedInRun) + ", each with one history, shown under the latest name"));
      if (run.result.problems.length > 0) lines.push(item("Rows or partners left out", format.count(run.result.problems.length)));
      var periodTitles = ["Period", "Partners", "Gross revenue", "Total payout", "Paid now", "Held balance carried forward", "Running total payout"];
      if (withAdvance) periodTitles.push("Advance recouped this period", "Unrecouped advance balance");
      lines.push(
        "",
        tableLine(periodTitles),
        "| " + periodTitles.map(function () {
          return "---";
        }).join(" | ") + " |",
      );
      run.result.periods.forEach(function (period, index) {
        var cells = [period.name, format.count(period.partners), format.money(period.gross), format.money(period.payout), format.money(period.payable), format.money(period.carry), format.money(period.runningPayout)];
        if (withAdvance) cells.push(format.money(runLent.periods[index].recouped), format.money(runLent.periods[index].left));
        lines.push(tableLine(cells));
      });
      // Largest total payout first. Ties keep the file's order.
      var leaders = run.result.partners
        .map(function (partner, index) {
          return { partner: partner, index: index };
        })
        .sort(function (a, b) {
          return b.partner.payout - a.partner.payout || a.index - b.index;
        });
      if (leaders.length > 0) {
        lines.push("", "Partners by total payout over the run:", "", tableLine(["Partner", "Periods paid in", "Total payout", "Total paid", "Balance after its last period"]), "| --- | --- | --- | --- | --- |");
        leaders.slice(0, MAX_PARTNERS).forEach(function (entry) {
          var partner = entry.partner;
          lines.push(tableLine([partner.partner, format.count(partner.periods), format.money(partner.payout), format.money(partner.payable), format.money(partner.carry)]));
        });
        var more = leaders.length - MAX_PARTNERS;
        if (more > 0) lines.push("", format.count(more) + " more " + (more === 1 ? "partner" : "partners") + " " + (more === 1 ? "is" : "are") + " not in this table.");
      }
      lines.push("", "What a partner carries out of a period, held or negative, comes into its next one. Paid is before withholding.");
    }
    lines.push("");
    if (withholding) lines.push("Withholding is arithmetic only, not tax advice.", "");
    if (forecast) lines.push("Next period figures are estimates from your own assumption. Paid now is before withholding.", "");
    lines.push(CLOSING);
    return lines.join("\n") + "\n";
  }

  var api = {
    MAX_VALUE: MAX_VALUE,
    MAX_PARTNERS: MAX_PARTNERS,
    ESTIMATE_NOTE: ESTIMATE_NOTE,
    WHAT_IF_NOTE: WHAT_IF_NOTE,
    escapeMarkdown: escapeMarkdown,
    dealMarkdown: dealMarkdown,
    batchMarkdown: batchMarkdown,
  };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.RevShareSummary = api;
})(typeof globalThis !== "undefined" ? globalThis : this);
