// Revenue share math. No dependencies. Works in the browser and in Node.
//
// A deal turns a partner's gross revenue into a payout in five steps:
//   1. Take deductions off the gross to get net revenue.
//   2. Apply the share: one flat rate, or tiers.
//   3. Raise the result to the minimum guarantee, if there is one.
//   4. Lower it to the cap, if there is one.
//   5. Add any balance held from earlier periods. Pay the total if it reaches
//      the payout threshold. If not, hold it and carry it forward.

(function (root) {
  "use strict";

  var MAX_MONEY = 1e12;
  var MAX_TIERS = 8;

  function isNumber(value) {
    return typeof value === "number" && isFinite(value);
  }

  // A deal:
  //   model: "flat" or "tiered"
  //   rate: percent of net revenue paid to the partner (flat model)
  //   tiers: [{ upTo, rate }] in rising order. upTo is a net revenue amount.
  //          The last tier has upTo null, meaning "everything above".
  //   tierMode: "marginal" pays each tier's rate only on the revenue inside
  //             that tier. "whole" pays the reached tier's rate on all revenue.
  //   deductions: percent taken off gross before the share (fees, refunds)
  //   guarantee: the least the partner is paid in a period. 0 for none.
  //   cap: the most the partner is paid in a period. null for none.
  //   threshold: payouts under this are held, not paid. 0 for none.
  //
  // Returns { ok, errors }. errors maps a field name to a message.
  function validateDeal(deal) {
    var errors = {};

    function percent(name, label) {
      var value = deal[name];
      if (!isNumber(value)) errors[name] = "Enter a number for " + label + ".";
      else if (value < 0 || value > 100) errors[name] = label + " must be between 0 and 100.";
    }
    function money(name, label) {
      var value = deal[name];
      if (!isNumber(value)) errors[name] = "Enter a number for " + label + ".";
      else if (value < 0) errors[name] = label + " cannot be negative.";
      else if (value > MAX_MONEY) errors[name] = label + " is too large.";
    }

    percent("deductions", "Deductions");
    money("guarantee", "The minimum guarantee");
    money("threshold", "The payout threshold");
    if (deal.cap !== null) {
      money("cap", "The cap");
      if (!errors.cap && !errors.guarantee && deal.cap < deal.guarantee) {
        errors.cap = "The cap cannot be lower than the minimum guarantee.";
      }
    }

    if (deal.model === "flat") {
      percent("rate", "The share rate");
    } else if (deal.model === "tiered") {
      var tiers = deal.tiers;
      if (!Array.isArray(tiers) || tiers.length === 0) {
        errors.tiers = "Add at least one tier.";
      } else if (tiers.length > MAX_TIERS) {
        errors.tiers = "Use " + MAX_TIERS + " tiers or fewer.";
      } else {
        var previous = 0;
        tiers.forEach(function (tier, index) {
          if (errors.tiers) return;
          var last = index === tiers.length - 1;
          var position = "Tier " + (index + 1);
          if (!isNumber(tier.rate) || tier.rate < 0 || tier.rate > 100) {
            errors.tiers = position + ": the rate must be between 0 and 100.";
          } else if (last) {
            if (tier.upTo !== null) errors.tiers = "The last tier must cover everything above the one before it.";
          } else if (!isNumber(tier.upTo) || tier.upTo <= previous) {
            errors.tiers = position + ": the amount must be higher than the tier before it.";
          } else if (tier.upTo > MAX_MONEY) {
            errors.tiers = position + ": the amount is too large.";
          } else {
            previous = tier.upTo;
          }
        });
      }
      if (deal.tierMode !== "marginal" && deal.tierMode !== "whole") errors.tierMode = "Choose how tiers apply.";
    } else {
      errors.model = "Choose a flat rate or tiers.";
    }

    return { ok: Object.keys(errors).length === 0, errors: errors };
  }

  // The share of net revenue before any guarantee, cap, or threshold.
  // Returns { share, bands }. bands lists what each tier contributed.
  function shareOf(deal, net) {
    if (deal.model === "flat") {
      return {
        share: (net * deal.rate) / 100,
        bands: [{ from: 0, upTo: null, rate: deal.rate, revenue: net, share: (net * deal.rate) / 100 }],
      };
    }

    var bands = [];
    var from = 0;
    var total = 0;
    deal.tiers.forEach(function (tier) {
      var top = tier.upTo === null ? Infinity : tier.upTo;
      var revenue;
      if (deal.tierMode === "whole") {
        // The tier that the revenue lands in sets the rate for all of it.
        var landsHere = net > from && net <= top;
        var emptyFirst = net === 0 && from === 0;
        revenue = landsHere || emptyFirst ? net : 0;
      } else {
        revenue = Math.max(0, Math.min(net, top) - from);
      }
      var share = (revenue * tier.rate) / 100;
      bands.push({ from: from, upTo: tier.upTo, rate: tier.rate, revenue: revenue, share: share });
      total += share;
      from = top;
    });
    return { share: total, bands: bands };
  }

  // Decides what is paid now and what is carried forward.
  // payout: this period's payout, after the guarantee and the cap.
  // balance: what is held from earlier periods and not yet paid.
  // The two are added. If the total reaches the threshold, all of it is paid
  // and nothing is carried. If not, nothing is paid and the total is carried.
  // The guarantee and the cap never see the balance. They apply to this
  // period's payout only.
  // Returns { total, payable, held, carry }. held is the part of this
  // period's payout that is not paid now.
  function settle(payout, threshold, balance) {
    var total = balance + payout;
    var isHeld = total > 0 && total < threshold;
    return {
      total: total,
      payable: isHeld ? 0 : total,
      held: isHeld ? payout : 0,
      carry: isHeld ? total : 0,
    };
  }

  // Works out one period's payout for one partner. The deal must be valid.
  // balance is what is held from earlier periods. Leave it out for none.
  // Returns:
  //   gross, deducted, net: the revenue before and after deductions
  //   share: what the rate or tiers give
  //   payout: after the guarantee and the cap
  //   balance: the held balance that came in
  //   payable: what is paid now, payout plus balance. 0 when that total is
  //            under the threshold.
  //   held: the part of this period's payout that is not paid now
  //   carry: the balance to carry into the next period
  //   keep: what is left for you, net revenue minus payout. Can be negative
  //         when a guarantee is larger than the net revenue.
  //   effectiveRate: payout as a percent of gross
  //   adjustment: "guarantee", "cap", or "" for which rule changed the share
  //   bands: the tier breakdown
  function calculate(deal, gross, balance) {
    var deducted = (gross * deal.deductions) / 100;
    var net = gross - deducted;
    var shared = shareOf(deal, net);
    var payout = shared.share;
    var adjustment = "";
    if (payout < deal.guarantee) {
      payout = deal.guarantee;
      adjustment = "guarantee";
    }
    if (deal.cap !== null && payout > deal.cap) {
      payout = deal.cap;
      adjustment = "cap";
    }
    var before = isNumber(balance) ? balance : 0;
    var settled = settle(payout, deal.threshold, before);
    return {
      gross: gross,
      deducted: deducted,
      net: net,
      share: shared.share,
      payout: payout,
      balance: before,
      payable: settled.payable,
      held: settled.held,
      carry: settled.carry,
      keep: net - payout,
      effectiveRate: gross === 0 ? 0 : (payout / gross) * 100,
      adjustment: adjustment,
      bands: shared.bands,
    };
  }

  // The lowest gross revenue at which measure(gross) reaches the target.
  // Looks up to 100 times the starting revenue. Returns null if it never does.
  function lowestReaching(measure, target, startingGross) {
    if (measure(0) >= target) return 0;
    var limit = Math.min(MAX_MONEY, Math.max(startingGross, 1) * 100);
    var steps = 4000;
    var low = 0;
    for (var i = 1; i <= steps; i++) {
      // Even steps near the start, where the answer usually is, then wider ones.
      var high = limit * Math.pow(i / steps, 3);
      if (measure(high) >= target) {
        for (var n = 0; n < 60; n++) {
          var middle = (low + high) / 2;
          if (measure(middle) >= target) high = middle;
          else low = middle;
        }
        return high;
      }
      low = high;
    }
    return null;
  }

  // Compares a current deal with a proposed one at the same gross revenue, and
  // finds how much revenue the proposed deal needs for each side to be no
  // worse off than under the current deal today.
  // Returns:
  //   current, proposed: the two results at this gross
  //   payoutChange, keepChange: proposed minus current
  //   youBreakEven: gross revenue at which you keep as much as you do now
  //   partnerBreakEven: gross revenue at which the partner earns as much as now
  //   Both are null when 100 times today's revenue is still not enough.
  function compare(current, proposed, gross) {
    var now = calculate(current, gross);
    var next = calculate(proposed, gross);
    return {
      current: now,
      proposed: next,
      payoutChange: next.payout - now.payout,
      keepChange: next.keep - now.keep,
      youBreakEven: lowestReaching(
        function (value) {
          return calculate(proposed, value).keep;
        },
        now.keep,
        gross,
      ),
      partnerBreakEven: lowestReaching(
        function (value) {
          return calculate(proposed, value).payout;
        },
        now.payout,
        gross,
      ),
    };
  }

  // Works out the payout and what you keep across a range of gross revenue,
  // for a chart. The deal must be valid.
  // gross: the revenue entered. The range runs from 0 to twice that, or to
  // 10,000 when it is 0. options.max sets another top. options.steps sets
  // how many even steps the range is cut into. The default is 100.
  // Returns:
  //   max: the top of the range
  //   points: [{ gross, payout, keep, adjustment }] in rising order of gross.
  //           Holds the even steps plus every point where the lines bend.
  //   marks: [{ kind, gross, payout, keep }] in rising order of gross. kind is
  //          "entered" for the revenue entered, "tier" for a tier boundary,
  //          and "guarantee-end", "guarantee-start", "cap-start", or "cap-end"
  //          for where the guarantee or the cap starts or stops setting the
  //          payout. Tier boundaries are turned from net into gross revenue.
  //   samples: five points, at 0, 25, 50, 75, and 100 percent of max
  function sensitivity(deal, gross, options) {
    var max = options && options.max ? options.max : Math.min(MAX_MONEY, gross > 0 ? gross * 2 : 10000);
    var steps = options && options.steps ? options.steps : 100;

    function point(value) {
      var result = calculate(deal, value);
      return { gross: value, payout: result.payout, keep: result.keep, adjustment: result.adjustment };
    }
    function mark(kind, value) {
      var at = point(value);
      return { kind: kind, gross: value, payout: at.payout, keep: at.keep };
    }

    var values = [];
    for (var i = 0; i <= steps; i++) values.push((max * i) / steps);
    var marks = [];
    if (gross <= max) {
      values.push(gross);
      marks.push(mark("entered", gross));
    }
    var left = 1 - deal.deductions / 100;
    if (deal.model === "tiered" && left > 0) {
      deal.tiers.forEach(function (tier) {
        if (tier.upTo === null || tier.upTo / left > max) return;
        var boundary = tier.upTo / left;
        values.push(boundary);
        // With whole tiers the payout jumps just past the boundary.
        if (deal.tierMode === "whole") values.push(Math.min(max, boundary + max / 1e6));
        marks.push(mark("tier", boundary));
      });
    }
    values.sort(function (a, b) {
      return a - b;
    });

    var points = [];
    values.forEach(function (value) {
      var next = point(value);
      var previous = points[points.length - 1];
      if (previous && previous.gross === value) return;
      if (previous && previous.adjustment !== next.adjustment) {
        // The guarantee or the cap starts or stops between these two points.
        var low = previous.gross;
        var high = value;
        for (var n = 0; n < 50; n++) {
          var middle = (low + high) / 2;
          if (point(middle).adjustment === previous.adjustment) low = middle;
          else high = middle;
        }
        var kind = "guarantee-start";
        if (next.adjustment === "cap") kind = "cap-start";
        else if (previous.adjustment === "guarantee") kind = "guarantee-end";
        else if (previous.adjustment === "cap") kind = "cap-end";
        marks.push(mark(kind, high));
        if (high > previous.gross && high < value) points.push(point(high));
      }
      points.push(next);
    });
    marks.sort(function (a, b) {
      return a.gross - b.gross;
    });

    return {
      max: max,
      points: points,
      marks: marks,
      samples: [0, 0.25, 0.5, 0.75, 1].map(function (part) {
        return point(max * part);
      }),
    };
  }

  // Reads an amount as people type it: "$12,500.50", " 1200 ", "(300)".
  // Returns NaN for anything that is not a plain amount.
  function parseAmount(value) {
    var text = value === null || value === undefined ? "" : String(value).trim();
    if (text === "") return NaN;
    var negative = /^\(.*\)$/.test(text) || /^-/.test(text);
    text = text.replace(/^[(-]|\)$/g, "").replace(/[$€£\s]/g, "").replace(/,(?=\d{3}(\D|$))/g, "");
    if (!/^\d+(\.\d+)?$|^\.\d+$/.test(text)) return NaN;
    var amount = Number(text);
    return negative ? -amount : amount;
  }

  // The flat terms a partner file can set for one partner. Tiers are read
  // on their own, by parseTiers.
  var ROW_TERMS = [
    { name: "rate", label: "share rate", plural: "share rates", percent: true },
    { name: "deductions", label: "deductions rate", plural: "deductions rates", percent: true },
    { name: "guarantee", label: "minimum guarantee", plural: "minimum guarantees", percent: false },
    { name: "cap", label: "cap", plural: "caps", percent: false },
    { name: "threshold", label: "payout threshold", plural: "payout thresholds", percent: false },
  ];

  // Reads one cell of terms. Returns { blank, value, error }.
  function readTerm(cell, term) {
    var text = cell === null || cell === undefined ? "" : String(cell).trim();
    if (text === "") return { blank: true };
    var hasSign = /%$/.test(text);
    var value = parseAmount(term.percent ? text.replace(/\s*%$/, "") : text);
    if (isNaN(value)) return { error: "the " + term.label + " is not a number" };
    if (value < 0) return { error: "the " + term.label + " is negative" };
    // 0.35 could mean 35% or 0.35%. Paying the wrong one is costly, so ask.
    if (term.percent && !hasSign && value > 0 && value < 1) {
      return { error: "the " + term.label + " is " + text + ", which could be a fraction. Write 35 for 35%, or " + text + "% if you mean under 1%" };
    }
    if (term.percent && value > 100) return { error: "the " + term.label + " is over 100%" };
    if (value > MAX_MONEY) return { error: "the " + term.label + " is too large" };
    return { value: value };
  }

  var ROW_BALANCE = { name: "balance", label: "held balance", plural: "held balances", percent: false };
  var MAX_TIERS_TEXT = 400;

  // Reads tiers written as text in one cell of a partner file:
  //   20% to 10000; 30% to 50000; 40% above
  // Each tier but the last is a rate, the word "to", and the net revenue the
  // tier runs up to. The last is a rate and the word "above". One tier alone
  // is written "30% above". "(whole)" or "(marginal)" may follow the last
  // tier. Marginal is used when neither is there.
  // The limits are the ones validateDeal sets: 8 tiers at most, rising
  // amounts, rates from 0 to 100. A rate between 0 and 1 with no percent sign
  // is refused, as it is for a flat rate.
  // Returns { blank }, { error }, or { tiers, tierMode }. The error names the
  // tier that is wrong and never repeats what the cell held, apart from a
  // number it has read.
  function parseTiers(cell) {
    var text = cell === null || cell === undefined ? "" : String(cell).trim();
    if (text === "") return { blank: true };
    if (text.length > MAX_TIERS_TEXT) return { error: "the tiers text is too long" };
    var tierMode = "marginal";
    var mode = /\(\s*(whole|marginal)\s*\)$/i.exec(text);
    if (mode) {
      tierMode = mode[1].toLowerCase();
      text = text.slice(0, mode.index).trim();
    }
    var parts = text.split(";");
    if (parts.length > MAX_TIERS) return { error: "the tiers list more than " + MAX_TIERS + " tiers" };
    for (var blank = 0; blank < parts.length; blank++) {
      if (parts[blank].trim() === "") return { error: "tier " + (blank + 1) + " of the tiers is blank" };
    }
    var tiers = [];
    var previous = 0;
    for (var i = 0; i < parts.length; i++) {
      var part = parts[i].trim();
      var where = "tier " + (i + 1) + " of the tiers";
      var last = i === parts.length - 1;
      var match = last ? /^(.*\S)\s+above$/i.exec(part) : /^(.*\S)\s+to\s+(\S.*)$/i.exec(part);
      if (!match) {
        if (last) return { error: where + ", the last one, is not written as a rate and the word above. Write it like 40% above" };
        return { error: where + " is not written as a rate, the word to, and an amount. Write it like 20% to 10000" };
      }
      var rate = readTerm(match[1], { label: "rate in " + where, percent: true });
      if (rate.error) return { error: rate.error };
      if (last) {
        tiers.push({ upTo: null, rate: rate.value });
        break;
      }
      var upTo = readTerm(match[2], { label: "amount in " + where, percent: false });
      if (upTo.error) return { error: upTo.error };
      if (upTo.value <= previous) {
        return { error: "the amount in " + where + " is not higher than " + (i === 0 ? "zero" : "the tier before it") };
      }
      tiers.push({ upTo: upTo.value, rate: rate.value });
      previous = upTo.value;
    }
    return { tiers: tiers, tierMode: tierMode };
  }

  // A number as plain digits, never in the 1e-7 form, so it reads back.
  function plainNumber(value) {
    var text = String(value);
    return /e/i.test(text) ? value.toFixed(12).replace(/\.?0+$/, "") : text;
  }

  // Writes tiers as the text parseTiers reads, so a download reads back the
  // same way. Every rate carries its percent sign and the mode is always named.
  function formatTiers(tiers, tierMode) {
    return (
      tiers
        .map(function (tier) {
          return plainNumber(tier.rate) + "%" + (tier.upTo === null ? " above" : " to " + plainNumber(tier.upTo));
        })
        .join("; ") +
      " (" + tierMode + ")"
    );
  }

  // Builds the deal for one partner from the deal on the page and the terms in
  // that partner's row of the file.
  // terms: { rate, tiers, deductions, guarantee, cap, threshold, balance } as
  // text from the file. A blank or missing term uses the page deal. A row with
  // its own rate is paid that flat rate, not the page's tiers. A row with its
  // own tiers is paid those tiers, not the page's rate or tiers. A row with
  // both is refused. balance is the partner's held balance from earlier
  // periods. Blank means none.
  // Returns { deal, balance, balanceFromFile, fromFile, errors }. fromFile
  // names the terms that came from the file. balanceFromFile says whether the
  // balance did. deal is null when errors is not empty.
  function rowDeal(page, terms) {
    var fromFile = [];
    var errors = [];
    var deal = page;
    var balance = 0;
    var balanceFromFile = false;
    if (terms) {
      var held = readTerm(terms.balance, ROW_BALANCE);
      if (held.error) errors.push(held.error);
      else if (!held.blank) {
        balance = held.value;
        balanceFromFile = true;
      }
      var hasRate = false;
      ROW_TERMS.forEach(function (term) {
        var read = readTerm(terms[term.name], term);
        if (read.blank) return;
        if (term.name === "rate") hasRate = true;
        if (read.error) {
          errors.push(read.error);
          return;
        }
        if (deal === page) deal = Object.assign({}, page);
        deal[term.name] = read.value;
        if (term.name === "rate") deal.model = "flat";
        fromFile.push(term.name);
      });
      var tiers = parseTiers(terms.tiers);
      if (tiers.error) errors.push(tiers.error);
      if (!tiers.blank && hasRate) {
        errors.push("there is both a share rate and tiers. Use one or the other");
      } else if (tiers.tiers) {
        if (deal === page) deal = Object.assign({}, page);
        deal.model = "tiered";
        deal.tiers = tiers.tiers;
        deal.tierMode = tiers.tierMode;
        fromFile.push("tiers");
      }
    }
    if (errors.length === 0 && deal.cap !== null && deal.cap < deal.guarantee) {
      errors.push("the cap is lower than the minimum guarantee");
    }
    return { deal: errors.length ? null : deal, balance: balance, balanceFromFile: balanceFromFile, fromFile: fromFile, errors: errors };
  }

  function usableGross(gross) {
    return isNumber(gross) && gross >= 0 && gross <= MAX_MONEY;
  }

  function partnerKey(partner) {
    return partner === null || partner === undefined ? "" : String(partner).trim().toLowerCase();
  }

  // Everything a row can say about a partner's terms, in the order the
  // reasons are listed when rows disagree.
  var GROUP_TERMS = [ROW_TERMS[0], { name: "tiers", plural: "tiers" }].concat(ROW_TERMS.slice(1), [ROW_BALANCE]);

  // Adds up the rows of each partner, for files with one row per product or
  // per invoice. Rows belong to the same partner when their names match,
  // ignoring letter case and spaces at either end. A row with no name is
  // never joined to another row.
  // Revenue is summed. Each term may be blank on some rows and set on others,
  // as long as every row that sets it means the same thing: 35 and 35% agree,
  // 35 and 40 do not. A partner whose rows disagree is not resolved here. It
  // gets a reason, and so does one with a row that cannot be read.
  // Returns [{ partner, gross, terms, index, count, reasons }] in the order
  // the partners first appear. partner and index are those of the first row.
  // count is how many rows went in. terms holds each term as text, taken from
  // the first row that sets it.
  function groupRows(rows) {
    var groups = [];
    var byKey = new Map();
    rows.forEach(function (row, index) {
      var key = partnerKey(row.partner);
      var group = key === "" ? undefined : byKey.get(key);
      if (!group) {
        group = { partner: row.partner, gross: 0, terms: {}, index: index, count: 0, reasons: [], bad: 0, read: {}, errors: [], differ: {} };
        groups.push(group);
        if (key !== "") byKey.set(key, group);
      }
      group.count++;
      if (usableGross(row.gross)) group.gross += row.gross;
      else group.bad++;
      if (!row.terms) return;
      GROUP_TERMS.forEach(function (term) {
        var cell = row.terms[term.name];
        var read = term.name === "tiers" ? parseTiers(cell) : readTerm(cell, term);
        if (read.blank) return;
        if (read.error) {
          if (group.errors.indexOf(read.error) === -1) group.errors.push(read.error);
          return;
        }
        var meaning = term.name === "tiers" ? formatTiers(read.tiers, read.tierMode) : read.value;
        if (!(term.name in group.read)) {
          group.read[term.name] = meaning;
          group.terms[term.name] = cell;
        } else if (group.read[term.name] !== meaning) {
          group.differ[term.name] = true;
        }
      });
    });
    return groups.map(function (group) {
      var reasons = [];
      if (group.bad > 0) {
        reasons.push("the revenue is not a usable amount" + (group.count > 1 ? " in " + group.bad + " of its " + group.count + " rows" : ""));
      } else if (group.gross > MAX_MONEY) {
        reasons.push("the revenue added up is too large");
      }
      reasons = reasons.concat(group.errors);
      GROUP_TERMS.forEach(function (term) {
        if (group.differ[term.name]) reasons.push("its rows have different " + term.plural);
      });
      return { partner: group.partner, gross: group.gross, terms: group.terms, index: group.index, count: group.count, reasons: reasons };
    });
  }

  // Works out payouts for many partners.
  // rows: [{ partner, gross, terms }]. terms is optional and holds that
  // partner's own terms and held balance as text from the file. See rowDeal.
  // options.combine: leave it out and each row is its own payout. Set it and
  // the rows of each partner are added up first, so the guarantee, the cap,
  // the threshold, and the held balance apply once per partner. See groupRows.
  // A row whose gross is not a usable number, or whose terms are not usable,
  // is skipped, counted, and listed in problems with the reason. When rows
  // are added up, a partner is skipped whole, and so is one whose rows carry
  // different terms.
  // Returns { rows, skipped, skippedRows, problems, totals, repeated,
  // combined }.
  // rows: [{ partner, result, deal, fromFile, balanceFromFile, index, count }].
  //   index is the partner's first row, counted from 0. count is how many
  //   rows were added up, 1 when rows are not added up.
  // problems: [{ index, partner, reason }], with count as well when rows are
  //   added up. skipped counts problems. skippedRows counts the rows in them.
  // repeated: how many partner names are on more than one row.
  // combined: null, or { rows, partners } when rows are added up: how many
  //   rows were read and how many partners they made, skipped ones included.
  // In totals, balance is what came in, carry is what goes to the next period,
  // and heldPartners counts the partners with something to carry.
  function batch(deal, rows, options) {
    var combine = Boolean(options && options.combine);
    var totals = { gross: 0, net: 0, payout: 0, balance: 0, payable: 0, held: 0, carry: 0, keep: 0, partners: 0, heldPartners: 0 };
    var out = [];
    var problems = [];
    var skippedRows = 0;
    var repeated = 0;
    var items = rows;
    if (combine) {
      items = groupRows(rows);
      items.forEach(function (group) {
        if (group.count > 1) repeated++;
      });
    } else {
      var seen = new Map();
      rows.forEach(function (row) {
        var key = partnerKey(row.partner);
        if (key === "") return;
        var times = (seen.get(key) || 0) + 1;
        seen.set(key, times);
        if (times === 2) repeated++;
      });
    }
    items.forEach(function (row, position) {
      var index = combine ? row.index : position;
      var count = combine ? row.count : 1;
      var reasons = combine ? row.reasons : [];
      var own = null;
      if (!combine && !usableGross(row.gross)) reasons.push("the revenue is not a usable amount");
      // A partner whose rows do not agree has no one set of terms to check.
      if (!combine || reasons.length === 0) {
        own = rowDeal(deal, row.terms);
        reasons = reasons.concat(own.errors);
      }
      if (reasons.length) {
        var problem = { index: index, partner: row.partner, reason: reasons.join(", ") };
        if (combine) problem.count = count;
        problems.push(problem);
        skippedRows += count;
        return;
      }
      var result = calculate(own.deal, row.gross, own.balance);
      out.push({ partner: row.partner, result: result, deal: own.deal, fromFile: own.fromFile, balanceFromFile: own.balanceFromFile, index: index, count: count });
      totals.gross += result.gross;
      totals.net += result.net;
      totals.payout += result.payout;
      totals.balance += result.balance;
      totals.payable += result.payable;
      totals.held += result.held;
      totals.carry += result.carry;
      totals.keep += result.keep;
      totals.partners++;
      if (result.carry > 0) totals.heldPartners++;
    });
    return {
      rows: out,
      skipped: problems.length,
      skippedRows: skippedRows,
      problems: problems,
      totals: totals,
      repeated: repeated,
      combined: combine ? { rows: rows.length, partners: items.length } : null,
    };
  }

  // The lines of one partner's statement, as numbers. The page puts the
  // words around them.
  // row: one entry of batch().rows.
  // Returns { lines, terms }.
  // lines, in order, each with a kind and an amount:
  //   "gross": gross revenue. count is how many rows were added up.
  //   "deductions": what came off, as a negative amount. rate is the percent.
  //   "net": net revenue.
  //   "band": the share from one tier, or from the flat rate. Carries from,
  //           upTo, rate, and revenue. flat is true for a flat rate.
  //   "share": the bands added up. Only there for tiers. Carries tierMode.
  //   "guarantee" or "cap": only there when it changed the payout. amount is
  //           the change, so share plus this is the payout. Carries before
  //           and after.
  //   "payout": this period's payout, after the guarantee and the cap.
  //   "balance": the held balance brought in.
  //   "payable": what is paid now. Carries total, threshold, and isHeld.
  //   "carry": the balance carried forward.
  // terms: [{ name, value, fromFile }] for the share ("rate", or "tiers" with
  //   tiers and tierMode in place of value), "deductions", "guarantee", "cap"
  //   (value null for none), "threshold", and "balance".
  function statement(row) {
    var result = row.result;
    var deal = row.deal;
    var flat = deal.model === "flat";
    function fromFile(name) {
      return row.fromFile.indexOf(name) !== -1;
    }

    var lines = [
      { kind: "gross", amount: result.gross, count: row.count || 1 },
      { kind: "deductions", amount: result.deducted === 0 ? 0 : -result.deducted, rate: deal.deductions },
      { kind: "net", amount: result.net },
    ];
    result.bands.forEach(function (band) {
      lines.push({ kind: "band", amount: band.share, from: band.from, upTo: band.upTo, rate: band.rate, revenue: band.revenue, flat: flat });
    });
    if (!flat) lines.push({ kind: "share", amount: result.share, tierMode: deal.tierMode });
    if (result.adjustment) {
      lines.push({ kind: result.adjustment, amount: result.payout - result.share, before: result.share, after: result.payout });
    }
    lines.push({ kind: "payout", amount: result.payout });
    lines.push({ kind: "balance", amount: result.balance });
    lines.push({ kind: "payable", amount: result.payable, total: result.balance + result.payout, threshold: deal.threshold, isHeld: result.carry > 0 });
    lines.push({ kind: "carry", amount: result.carry });

    var terms = [
      flat
        ? { name: "rate", value: deal.rate, fromFile: fromFile("rate") }
        : { name: "tiers", tiers: deal.tiers, tierMode: deal.tierMode, fromFile: fromFile("tiers") },
      { name: "deductions", value: deal.deductions, fromFile: fromFile("deductions") },
      { name: "guarantee", value: deal.guarantee, fromFile: fromFile("guarantee") },
      { name: "cap", value: deal.cap, fromFile: fromFile("cap") },
      { name: "threshold", value: deal.threshold, fromFile: fromFile("threshold") },
      { name: "balance", value: result.balance, fromFile: Boolean(row.balanceFromFile) },
    ];
    return { lines: lines, terms: terms };
  }

  var api = {
    validateDeal: validateDeal,
    settle: settle,
    calculate: calculate,
    compare: compare,
    sensitivity: sensitivity,
    rowDeal: rowDeal,
    parseTiers: parseTiers,
    formatTiers: formatTiers,
    batch: batch,
    groupRows: groupRows,
    statement: statement,
    parseAmount: parseAmount,
    MAX_MONEY: MAX_MONEY,
    MAX_TIERS: MAX_TIERS,
  };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.RevShare = api;
})(typeof globalThis !== "undefined" ? globalThis : this);
