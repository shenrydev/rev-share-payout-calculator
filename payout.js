// Revenue share math. No dependencies. Works in the browser and in Node.
//
// A deal turns a partner's gross revenue into a payout in these steps:
//   1. Take deductions off the gross to get net revenue. Refunds, which are
//      negative revenue, are part of the gross.
//   2. Apply the share: one flat rate, or tiers.
//   3. Raise the share to the minimum guarantee, if there is one. The
//      guarantee looks at the share on revenue before refunds, so a clawback
//      from refunds always comes off in full.
//   4. Add the adjustment, if there is one. A negative one is a clawback.
//   5. Lower the result to the cap, if there is one.
//   6. Take what an advance recoups off the payout, if the partner has an
//      advance that is not recouped yet. The payout itself does not change:
//      it is what the partner earned. Recoupment decides how much of it is
//      paid now.
//   7. Add any balance from earlier periods, held or negative. Pay the total
//      if it reaches the payout threshold. Hold it if it is under the
//      threshold. Pay nothing and carry it as a negative balance if it is
//      below zero.
//   8. A partner marked on hold in the file is not paid. What would have been
//      paid is carried forward.
//   9. Withholding, if there is a rate, is a percent of what is paid now. It
//      is held back from the payment. This is arithmetic only.
//
// An estimate of the next period is these same steps run once more, on
// revenue changed by what the user expects. See forecast.
//
// Money is never rounded on the way. Every step works on the full number and
// the page rounds once, when it shows or writes an amount.

(function (root) {
  "use strict";

  var MAX_MONEY = 1e12;
  var MAX_TIERS = 8;
  var MAX_RATE = 1e6;
  // Half a cent. A total closer to zero than this is zero, so a balance that
  // a payout clears exactly is never left open by a rounding error.
  var ZERO = 0.005;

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
  //   withholding: optional. Percent of what is paid now that is held back.
  //                Left out means none.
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
    if (deal.withholding !== undefined) percent("withholding", "Withholding");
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
  // Net revenue below zero, when refunds are larger than revenue, gets a
  // negative share at the flat rate, or at the first tier's rate.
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
    deal.tiers.forEach(function (tier, index) {
      var top = tier.upTo === null ? Infinity : tier.upTo;
      var revenue;
      if (net < 0) {
        revenue = index === 0 ? net : 0;
      } else if (deal.tierMode === "whole") {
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

  // The share of one period's net revenue when tiers are cumulative across
  // the periods of a run. position is the net revenue the partner had in the
  // periods before this one.
  //   Marginal tiers: this period's revenue fills the tiers from the
  //   position on. The share is what the tiers give on the total so far,
  //   less what they gave on the position.
  //   Whole tiers: all of this period's revenue is paid at the rate of the
  //   tier the total so far reaches. Earlier periods are not paid again at
  //   the new rate.
  // A flat rate has no tiers, and a position of zero is one period on its
  // own, so both are shareOf.
  // Returns { share, bands }, as shareOf does. Each band's revenue is the
  // part of this period's revenue that fell in that tier.
  function shareAt(deal, net, position) {
    if (deal.model === "flat" || !isNumber(position) || position === 0) return shareOf(deal, net);
    var end = position + net;
    var after = shareOf(deal, end).bands;
    if (deal.tierMode === "whole") {
      var reached = 0;
      after.forEach(function (band, index) {
        if (end > 0 && end > band.from && (band.upTo === null || end <= band.upTo)) reached = index;
      });
      var whole = after.map(function (band, index) {
        var revenue = index === reached ? net : 0;
        return { from: band.from, upTo: band.upTo, rate: band.rate, revenue: revenue, share: (revenue * band.rate) / 100 };
      });
      return { share: whole[reached].share, bands: whole };
    }
    var before = shareOf(deal, position).bands;
    var total = 0;
    var bands = after.map(function (band, index) {
      var revenue = band.revenue - before[index].revenue;
      var share = (revenue * band.rate) / 100;
      total += share;
      return { from: band.from, upTo: band.upTo, rate: band.rate, revenue: revenue, share: share };
    });
    return { share: total, bands: bands };
  }

  // Decides what is paid now and what is carried forward.
  // payout: this period's payout, after the guarantee, any clawback, and the
  //         cap. It is below zero when clawbacks are larger than the earnings.
  // balance: what came in from earlier periods. Above zero is a held balance,
  //          owed to the partner. Below zero is a negative balance, left by a
  //          clawback that was larger than a payout.
  // The two are added.
  //   Total at or over the threshold: all of it is paid, nothing is carried.
  //   Total above zero and under the threshold: nothing is paid, the total
  //   is carried as a held balance.
  //   Total below zero: nothing is paid, the total is carried as a negative
  //   balance. The threshold plays no part.
  //   Total within half a cent of zero: nothing is paid or carried.
  // The guarantee and the cap never see the balance. They apply to this
  // period's payout only.
  // Returns { total, payable, held, carry }. held is the part of this
  // period's payout that is held under the threshold.
  function settle(payout, threshold, balance) {
    var total = balance + payout;
    if (Math.abs(total) < ZERO) return { total: total, payable: 0, held: 0, carry: 0 };
    if (total < 0) return { total: total, payable: 0, held: 0, carry: total };
    var isHeld = total < threshold;
    return {
      total: total,
      payable: isHeld ? 0 : total,
      held: isHeld ? Math.max(0, Math.min(payout, total)) : 0,
      carry: isHeld ? total : 0,
    };
  }

  // Works out one period's payout for one partner. The deal must be valid.
  // gross is the revenue with refunds already taken off. It can be negative.
  // balance is what came in from earlier periods: above zero for a held
  // balance, below zero for a negative one. Leave it out for none.
  // extra is optional:
  //   refunds: the part of gross that is refunds, zero or negative. Left out,
  //            a negative gross is all refunds and a positive one has none.
  //   adjust: an amount added to the payout after the guarantee and before
  //           the cap. A negative one is a clawback.
  //   hold: true when the partner's payment is on hold. Nothing is paid, and
  //         what would have been paid is carried forward as a held balance.
  //   advance: what is left to recoup of an advance paid to the partner
  //            earlier. Zero or left out for none.
  //   recoup: the percent of this period's payout that goes to recouping the
  //           advance. Left out, it is 100.
  //   position: only a run with cumulative tiers sets it. The net revenue the
  //             partner had in the periods before this one. See shareAt.
  // The order, and how a clawback meets each rule:
  //   The share is worked out on net revenue after refunds.
  //   The guarantee looks at the share on revenue before refunds. What
  //   refunds took off the share, the clawback, still comes off after the
  //   guarantee, and so does a negative adjustment. A guarantee never
  //   swallows a clawback.
  //   The cap comes last and only ever lowers a payout.
  //   An advance is recouped from this period's payout, after the cap and
  //   before any balance: the recoupment percent of the payout, and never
  //   more than is left of the advance. Nothing is recouped from a payout
  //   that is not above zero. The payout, what you keep, and the effective
  //   rate do not change. What is settled is the payout less what was
  //   recouped. The guarantee does not shield a payout from recoupment.
  //   A hold and withholding come after everything else. A hold stops a
  //   payment that would have been made. Withholding is deal.withholding
  //   percent of what is paid now. A balance that is held is carried whole
  //   and meets withholding in the period it is paid.
  // Returns:
  //   gross, deducted, net: the revenue before and after deductions
  //   sales, refunds: gross split into revenue before refunds and refunds
  //   share: what the rate or tiers give on net revenue after refunds
  //   shareBefore: what they would give with no refunds
  //   clawback: share minus shareBefore. Zero or negative.
  //   raised: what the guarantee added. Zero or more.
  //   adjust: the adjustment that came in
  //   capped: what the cap took off. Zero or negative.
  //   payout: share plus raised plus adjust plus capped. Can be negative.
  //   balance: the balance that came in
  //   payable: what is paid now. 0 when payout plus balance is under the
  //            threshold or below zero.
  //   held: the part of this period's payout that is held under the threshold
  //   carry: the balance to carry into the next period. Negative when the
  //          partner ends the period below zero.
  //   keep: what is left for you, net revenue minus payout. Can be negative
  //         when a guarantee is larger than the net revenue.
  //   effectiveRate: payout as a percent of gross. 0 when gross is not above
  //                  zero.
  //   adjustment: "guarantee", "cap", or "" for which rule changed the
  //               payout. "cap" when both did.
  //   bands: the tier breakdown
  //   onHold: true when a hold stopped a payment
  //   withholdingRate: the withholding percent used. 0 for none.
  //   withheld: what withholding holds back from payable. Zero or more.
  //   paid: payable minus withheld, what reaches the partner now
  //   advance: the unrecouped advance that came in. 0 for none.
  //   recoupRate: the recoupment percent used
  //   recouped: what this period's payout recouped. Zero or more.
  //   advanceLeft: advance minus recouped, the unrecouped balance going out
  //   position: the cumulative net revenue before this period, or null when
  //             tiers are not cumulative
  function calculate(deal, gross, balance, extra) {
    var refunds = extra && isNumber(extra.refunds) ? Math.min(0, extra.refunds) : Math.min(0, gross);
    var adjust = extra && isNumber(extra.adjust) ? extra.adjust : 0;
    var sales = gross - refunds;
    var deducted = (gross * deal.deductions) / 100;
    var net = gross - deducted;
    var position = extra && isNumber(extra.position) ? extra.position : null;
    var shared = shareAt(deal, net, position);
    var shareBefore = refunds === 0 ? shared.share : shareAt(deal, sales - (sales * deal.deductions) / 100, position).share;
    var clawback = refunds === 0 ? 0 : shared.share - shareBefore;
    var earned = shareBefore;
    var adjustment = "";
    if (earned < deal.guarantee) {
      earned = deal.guarantee;
      adjustment = "guarantee";
    }
    var raised = earned - shareBefore;
    var payout = earned + clawback + adjust;
    var capped = 0;
    if (deal.cap !== null && payout > deal.cap) {
      capped = deal.cap - payout;
      payout = deal.cap;
      adjustment = "cap";
    }
    var advance = extra && isNumber(extra.advance) && extra.advance > 0 ? extra.advance : 0;
    var recoupRate = extra && isNumber(extra.recoup) ? extra.recoup : 100;
    var recouped = advance > 0 && payout > 0 ? Math.min(advance, (payout * recoupRate) / 100) : 0;
    var before = isNumber(balance) ? balance : 0;
    var settled = settle(payout - recouped, deal.threshold, before);
    var onHold = Boolean(extra && extra.hold) && settled.payable > 0;
    if (onHold) settled = { payable: 0, held: Math.max(0, Math.min(payout - recouped, settled.total)), carry: settled.total };
    var withholdingRate = isNumber(deal.withholding) ? deal.withholding : 0;
    var withheld = (settled.payable * withholdingRate) / 100;
    return {
      gross: gross,
      deducted: deducted,
      net: net,
      sales: sales,
      refunds: refunds,
      share: shared.share,
      shareBefore: shareBefore,
      clawback: clawback,
      raised: raised,
      adjust: adjust,
      capped: capped,
      payout: payout,
      balance: before,
      payable: settled.payable,
      held: settled.held,
      carry: settled.carry,
      keep: net - payout,
      effectiveRate: gross > 0 ? (payout / gross) * 100 : 0,
      adjustment: adjustment,
      bands: shared.bands,
      onHold: onHold,
      withholdingRate: withholdingRate,
      withheld: withheld,
      paid: settled.payable - withheld,
      advance: advance,
      recoupRate: recoupRate,
      recouped: recouped,
      advanceLeft: advance - recouped,
      position: position,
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

  // Reads an amount as people type it: "$12,500.50", " 1200 ", "(300)",
  // "-$300", "$-300". Brackets and a leading minus both mean negative.
  // Returns NaN for anything that is not a plain amount.
  function parseAmount(value) {
    var text = value === null || value === undefined ? "" : String(value).trim();
    if (text === "") return NaN;
    text = text.replace(/[$€£\s]/g, "");
    var negative = /^\(.*\)$/.test(text) || /^-/.test(text);
    text = text.replace(/^[(-]|\)$/g, "").replace(/,(?=\d{3}(\D|$))/g, "");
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
    { name: "withholding", label: "withholding rate", plural: "withholding rates", percent: true },
  ];

  // Reads one cell of terms. Returns { blank, value, error }.
  function readTerm(cell, term) {
    var text = cell === null || cell === undefined ? "" : String(cell).trim();
    if (text === "") return { blank: true };
    var hasSign = /%$/.test(text);
    var value = parseAmount(term.percent ? text.replace(/\s*%$/, "") : text);
    if (isNaN(value)) return { error: "the " + term.label + " is not a number" };
    if (value < 0 && !term.signed) return { error: "the " + term.label + " is negative" };
    // 0.35 could mean 35% or 0.35%. Paying the wrong one is costly, so ask.
    if (term.percent && !hasSign && value > 0 && value < 1) {
      return { error: "the " + term.label + " is " + text + ", which could be a fraction. Write 35 for 35%, or " + text + "% if you mean under 1%" };
    }
    if (term.percent && value > 100) return { error: "the " + term.label + " is over 100%" };
    if (Math.abs(value) > MAX_MONEY) return { error: "the " + term.label + " is too large" };
    return { value: value };
  }

  // The balance may be below zero: a negative balance carried from a clawback.
  var ROW_BALANCE = { name: "balance", label: "held balance", plural: "held balances", percent: false, signed: true };
  // An advance is what is left to recoup of money paid to the partner ahead
  // of its earnings. The recoupment rate is the percent of each payout that
  // goes to recouping it. Neither is part of the deal.
  var ROW_ADVANCE = { name: "advance", label: "advance", plural: "advances", percent: false };
  var ROW_RECOUP = { name: "recoup", label: "recoupment rate", plural: "recoupment rates", percent: true };
  var MAX_TIERS_TEXT = 400;

  // A hold mark says a partner's payment is on hold this period.
  var ROW_HOLD = { name: "hold", plural: "hold marks" };
  var HOLD_YES = ["yes", "y", "true", "1", "hold", "on hold"];
  var HOLD_NO = ["no", "n", "false", "0"];

  // Reads a hold cell. Returns { blank }, { value } as true or false, or
  // { error }. The error never repeats what the cell held.
  function readHold(cell) {
    var text = cell === null || cell === undefined ? "" : String(cell).trim().toLowerCase();
    if (text === "") return { blank: true };
    if (HOLD_YES.indexOf(text) !== -1) return { value: true };
    if (HOLD_NO.indexOf(text) !== -1) return { value: false };
    return { error: "the hold mark is not yes or no" };
  }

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

  // An amount on its way to being written with `places` decimals. One that
  // rounds to zero is given back as plain zero, so minus zero, or a sliver
  // under zero, is never written as "-$0". Revenue of -200 changed by minus
  // 100% is minus zero. Anything else comes back as it was.
  function tidyZero(value, places) {
    var scale = Math.pow(10, isNumber(places) && places >= 0 ? places : 2);
    return typeof value === "number" && Math.round(value * scale) === 0 ? 0 : value;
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
  // terms: { rate, tiers, deductions, guarantee, cap, threshold, withholding,
  // balance, hold } as text from the file. A blank or missing term uses the page deal. A row with
  // its own rate is paid that flat rate, not the page's tiers. A row with its
  // own tiers is paid those tiers, not the page's rate or tiers. A row with
  // both is refused. balance is the partner's balance from earlier periods,
  // held or negative. Blank means none. hold is yes or no, and blank means
  // no. See readHold. advance is the partner's unrecouped advance, zero or
  // more, and recoup the percent of each payout that recoups it. A blank
  // advance means none and a blank recoup means 100.
  // Returns { deal, balance, balanceFromFile, hold, fromFile, errors, advance,
  // advanceFromFile, recoup, recoupFromFile }. fromFile names the terms that
  // came from the file. balanceFromFile says whether the balance did. deal is
  // null when errors is not empty.
  function rowDeal(page, terms) {
    var fromFile = [];
    var errors = [];
    var deal = page;
    var balance = 0;
    var balanceFromFile = false;
    var hold = false;
    var advance = 0;
    var advanceFromFile = false;
    var recoup = 100;
    var recoupFromFile = false;
    if (terms) {
      var lent = readTerm(terms.advance, ROW_ADVANCE);
      if (lent.error) errors.push(lent.error);
      else if (!lent.blank) {
        advance = lent.value;
        advanceFromFile = true;
      }
      var pace = readTerm(terms.recoup, ROW_RECOUP);
      if (pace.error) errors.push(pace.error);
      else if (!pace.blank) {
        recoup = pace.value;
        recoupFromFile = true;
      }
      var mark = readHold(terms.hold);
      if (mark.error) errors.push(mark.error);
      else if (mark.value) hold = true;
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
    return {
      deal: errors.length ? null : deal,
      balance: balance,
      balanceFromFile: balanceFromFile,
      hold: hold,
      fromFile: fromFile,
      errors: errors,
      advance: advance,
      advanceFromFile: advanceFromFile,
      recoup: recoup,
      recoupFromFile: recoupFromFile,
    };
  }

  // Revenue below zero is a refund, so it is usable.
  function usableGross(gross) {
    return isNumber(gross) && Math.abs(gross) <= MAX_MONEY;
  }

  // Reads a currency cell. Returns { blank }, { code } in capitals, or
  // { error }. The error never repeats what the cell held.
  function readCurrency(cell) {
    var text = cell === null || cell === undefined ? "" : String(cell).trim();
    if (text === "") return { blank: true };
    if (!/^[A-Za-z]{3}$/.test(text)) return { error: "the currency is not a three-letter code" };
    return { code: text.toUpperCase() };
  }

  function reportingCode(options) {
    var read = readCurrency(options && options.reporting);
    return read.code || "";
  }

  // The currency codes in the rows that need a rate, in A to Z order. A blank
  // cell and the reporting currency need none. A cell that is not a code is
  // left out here and reported by batch.
  function currencyCodes(rows, reporting) {
    var own = reportingCode({ reporting: reporting });
    var seen = new Set();
    rows.forEach(function (row) {
      var read = readCurrency(row.currency);
      if (read.code && read.code !== own) seen.add(read.code);
    });
    return Array.from(seen).sort();
  }

  // Turns one row's revenue and adjustment into the reporting currency.
  // options.rates maps a code to what one unit of it is worth in the
  // reporting currency. A rate is never looked up or assumed: a row whose
  // currency has no usable rate gets a fault and is skipped by batch.
  // Returns { partner, gross, adjust, terms, faults, money }. money is null
  // for the reporting currency, or { code, rate, gross, adjust } with the
  // amounts as the file gave them.
  // A row may come in with faults of its own, as the rows forecast builds do.
  // They are kept.
  function convertRow(row, options) {
    var out = { partner: row.partner, gross: row.gross, adjust: row.adjust === undefined ? 0 : row.adjust, terms: row.terms, faults: (row.faults || []).slice(), money: null };
    if (row.id !== undefined) out.id = row.id;
    var read = readCurrency(row.currency);
    if (read.error) out.faults.push(read.error);
    if (!read.code || read.code === reportingCode(options)) return out;
    var rates = options && options.rates;
    var rate = rates && Object.prototype.hasOwnProperty.call(rates, read.code) ? rates[read.code] : NaN;
    if (!isNumber(rate) || rate <= 0 || rate > MAX_RATE) {
      out.faults.push("no rate was entered for " + read.code);
      return out;
    }
    out.money = { code: read.code, rate: rate, gross: row.gross, adjust: out.adjust };
    if (isNumber(row.gross)) out.gross = row.gross * rate;
    if (isNumber(out.adjust)) out.adjust = out.adjust * rate;
    return out;
  }

  function usableAdjust(adjust) {
    return adjust === undefined || (isNumber(adjust) && Math.abs(adjust) <= MAX_MONEY);
  }

  // Adds one row's amounts to the list of what a partner had in each
  // currency. list holds { code, rate, gross, adjust, converted,
  // convertedAdjust }. code is "" for the reporting currency.
  function addMoney(list, row) {
    var code = row.money ? row.money.code : "";
    var entry = null;
    for (var i = 0; i < list.length; i++) if (list[i].code === code) entry = list[i];
    if (!entry) {
      entry = { code: code, rate: row.money ? row.money.rate : 1, gross: 0, adjust: 0, converted: 0, convertedAdjust: 0 };
      list.push(entry);
    }
    var adjust = row.adjust === undefined ? 0 : row.adjust;
    entry.gross += row.money ? row.money.gross : row.gross;
    entry.adjust += row.money ? row.money.adjust : adjust;
    entry.converted += row.gross;
    entry.convertedAdjust += adjust;
  }

  function partnerKey(partner) {
    return partner === null || partner === undefined ? "" : String(partner).trim().toLowerCase();
  }

  // A partner ID cell as one line of text. Blank means the row has none.
  // IDs match exactly, letter case included, once spaces at either end are
  // taken off: two IDs that differ only in case can be two partners.
  function partnerId(id) {
    var text = id === null || id === undefined ? "" : String(id);
    return text.replace(/[\u0000-\u001f\u007f\u0085\u2028\u2029]+/g, " ").trim();
  }

  // What two rows must share to be the same partner. A row with a partner ID
  // is matched by the ID and by nothing else, so a partner that was renamed
  // stays one partner. A row with no ID is matched by its name, as before.
  // The two kinds never match each other. "" means the row has neither.
  function matchKey(item) {
    var id = partnerId(item && item.id);
    if (id !== "") return "i:" + id;
    var name = partnerKey(item && item.partner);
    return name === "" ? "" : "n:" + name;
  }

  // The most earlier names of one partner that are kept.
  var MAX_NAMES = 20;

  // The names one partner ID has carried, in the order they were seen.
  // add takes each name in turn. latest is the last name seen, null when
  // every name was blank. earlier lists the other names, first seen first,
  // MAX_NAMES at most. Names that differ only in letter case or outer
  // spaces are one name.
  function nameTrail() {
    var order = [];
    var seen = new Map();
    var last = null;
    return {
      add: function (name) {
        var text = partnerName(name);
        var key = partnerKey(name);
        if (key === "") return;
        if (!seen.has(key)) order.push(key);
        seen.set(key, text);
        last = key;
      },
      latest: function () {
        return last === null ? null : seen.get(last);
      },
      earlier: function () {
        return order
          .filter(function (key) {
            return key !== last;
          })
          .slice(0, MAX_NAMES)
          .map(function (key) {
            return seen.get(key);
          });
      },
    };
  }

  // Everything a row can say about a partner's terms, in the order the
  // reasons are listed when rows disagree.
  var GROUP_TERMS = [ROW_TERMS[0], { name: "tiers", plural: "tiers" }].concat(ROW_TERMS.slice(1), [ROW_BALANCE, ROW_HOLD, ROW_ADVANCE, ROW_RECOUP]);

  // Reads one cell for groupRows, whatever kind of term it is.
  function readGroupTerm(cell, term) {
    if (term.name === "tiers") return parseTiers(cell);
    if (term.name === "hold") return readHold(cell);
    return readTerm(cell, term);
  }

  // Adds up the rows of each partner, for files with one row per product or
  // per invoice. Rows belong to the same partner when their names match,
  // ignoring letter case and spaces at either end. A row with no name is
  // never joined to another row. A row with a partner ID is joined by the
  // ID and not by the name. See matchKey.
  // Revenue is summed, refunds included, and so are adjustments. Rows may be
  // in different currencies once convertRow has turned them into one.
  // Each term may be blank on some rows and set on others,
  // as long as every row that sets it means the same thing: 35 and 35% agree,
  // 35 and 40 do not. A partner whose rows disagree is not resolved here. It
  // gets a reason, and so does one with a row that cannot be read.
  // Returns [{ partner, gross, refunds, adjust, currencies, terms, index,
  // count, reasons }] in the order the partners first appear. partner and
  // index are those of the first row. count is how many rows went in.
  // refunds is the negative part of gross. currencies is what addMoney
  // builds. terms holds each term as text, taken from the first row that
  // sets it.
  function groupRows(rows) {
    var groups = [];
    var byKey = new Map();
    rows.forEach(function (row, index) {
      var key = matchKey(row);
      var group = key === "" ? undefined : byKey.get(key);
      if (!group) {
        group = { partner: row.partner, id: row.id, gross: 0, refunds: 0, adjust: 0, currencies: [], terms: {}, index: index, count: 0, reasons: [], bad: 0, read: {}, errors: [], differ: {} };
        groups.push(group);
        if (key !== "") byKey.set(key, group);
      }
      group.count++;
      var usable = usableGross(row.gross);
      if (usable) {
        group.gross += row.gross;
        if (row.gross < 0) group.refunds += row.gross;
      } else group.bad++;
      var faults = (row.faults || []).slice();
      if (usableAdjust(row.adjust)) group.adjust += row.adjust === undefined ? 0 : row.adjust;
      else faults.push("the adjustment is not a usable amount");
      faults.forEach(function (fault) {
        if (group.errors.indexOf(fault) === -1) group.errors.push(fault);
      });
      if (usable && faults.length === 0) addMoney(group.currencies, row);
      if (!row.terms) return;
      GROUP_TERMS.forEach(function (term) {
        var cell = row.terms[term.name];
        var read = readGroupTerm(cell, term);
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
      var out = {
        partner: group.partner,
        gross: group.gross,
        refunds: group.refunds,
        adjust: group.adjust,
        currencies: group.currencies,
        terms: group.terms,
        index: group.index,
        count: group.count,
        reasons: reasons,
      };
      if (partnerId(group.id) !== "") out.id = group.id;
      return out;
    });
  }

  // Works out payouts for many partners.
  // rows: [{ partner, gross, adjust, currency, terms }]. gross below zero is
  // a refund. adjust is optional: an amount added to the payout, negative for
  // a clawback. currency is optional: the cell of a currency column. terms is
  // optional and holds that partner's own terms and balance as text from the
  // file. See rowDeal.
  // options.combine: leave it out and each row is its own payout. Set it and
  // the rows of each partner are added up first, so the guarantee, the cap,
  // the threshold, and the balance apply once per partner. See groupRows.
  // options.rates and options.reporting: see convertRow. Revenue and
  // adjustments are converted before anything is added up. Terms and
  // balances are always in the reporting currency.
  // options.carried: only forecast sets it. A Map from a row's index to the
  // balance that partner brings in. It takes the place of the balance in the
  // file, and no hold is applied.
  // options.balances: only periodRun sets it. A Map from a partner's name, as
  // partnerKey writes it, to the balance that partner brings in. It takes
  // the place of the balance in the file for the partners it names.
  // options.changes: a list of what-if changes, each applied in turn to the
  // terms a partner ended up with. See changeDeal. A partner whose terms
  // cannot take a change is skipped and listed.
  // options.advances and options.positions: only periodRun sets them. Maps
  // from a partner's key, as matchKey writes it, to the unrecouped advance
  // it brings in and to the net revenue it had in earlier periods.
  // options.carriedAdvances: only forecast sets it, with options.carried. A
  // Map from a row's index to the unrecouped advance that partner brings in.
  // A row may carry id, the cell of a partner ID column. Rows with the same
  // ID are one partner whatever their names say. The latest name is the one
  // shown, and the earlier ones are listed. See matchKey and nameTrail.
  // A row whose gross is not a usable number, whose currency has no rate, or
  // whose terms are not usable, is skipped, counted, and listed in problems
  // with the reason. When rows are added up, a partner is skipped whole, and
  // so is one whose rows carry different terms.
  // Returns { rows, skipped, skippedRows, problems, totals, payment,
  // repeated, combined, advance }.
  // rows: [{ partner, result, deal, fromFile, balanceFromFile, hold, index,
  //   count, currencies }]. hold is true when the file marks the partner on
  //   hold. index is the partner's first row, counted from 0. count
  //   is how many rows were added up, 1 when rows are not added up.
  //   currencies is what the partner had in each currency. See addMoney.
  //   A row with a partner ID also has id and names, the earlier names of
  //   that ID. A row whose file set an advance or a recoupment rate has
  //   advanceFromFile or recoupFromFile set to true.
  //   advanceOut is the unrecouped advance the partner of the row takes to
  //   the next period, and recoupOut the recoupment percent that goes with
  //   it, or null for a partner with no advance. When rows are added up
  //   they are the row's own result. When each row is its own payout they
  //   are the same on every row of a partner: what its last row left.
  // When each row is its own payout, rows of one partner, by its ID or else
  // its name, share one advance: the first row that is paid brings in the
  // advance its cells state, and each later row brings in what the rows
  // before it left. So what is recouped never adds up to more than the
  // advance, and the advance is counted once below. A blank recoupment
  // percent on a later row uses the percent the partner last stated.
  // advance: { partners, brought, recouped, recoupedPartners, left }.
  //   partners counts the partners that bring in an unrecouped advance and
  //   brought adds those up. recouped is what this period's payouts
  //   recouped, from recoupedPartners partners. left is what is still
  //   unrecouped after this period.
  // problems: [{ index, partner, reason }], with count as well when rows are
  //   added up. skipped counts problems. skippedRows counts the rows in them.
  // repeated: how many partner names are on more than one row.
  // combined: null, or { rows, partners } when rows are added up: how many
  //   rows were read and how many partners they made, skipped ones included.
  // In totals:
  //   balance is the held balance that came in, owedIn the negative balance
  //   that came in. carry is the held balance going to the next period and
  //   heldPartners counts the partners with one. owed is the negative
  //   balance going to the next period, as a negative amount, and
  //   owedPartners counts the partners with one.
  //   clawbacks is what refunds and negative adjustments took off payouts, as
  //   a negative amount. clawbackPartners counts the partners with any.
  // payment adds up the last two steps:
  //   onHold is what holds stopped from being paid and holdPartners counts
  //   the partners. It is part of totals.carry.
  //   withheld is what withholding holds back and withheldPartners counts
  //   the partners. paid is totals.payable minus withheld. rated counts the
  //   partners with a withholding rate above zero, paid or not.
  function batch(deal, rows, options) {
    var combine = Boolean(options && options.combine);
    var carried = options && options.carried instanceof Map ? options.carried : null;
    var balances = options && options.balances instanceof Map ? options.balances : null;
    var changes = options && Array.isArray(options.changes) ? options.changes : [];
    var advances = options && options.advances instanceof Map ? options.advances : null;
    var positions = options && options.positions instanceof Map ? options.positions : null;
    var carriedAdvances = options && options.carriedAdvances instanceof Map ? options.carriedAdvances : null;
    // The recoupment percent each partner last stated, by its key. It comes
    // along with the advance: a row or a period with a blank percent uses it,
    // and one that states a percent replaces it. periodRun hands in one Map
    // for the whole run.
    var recoups = options && options.recoups instanceof Map ? options.recoups : new Map();
    // When each row is its own payout, what is left of each partner's
    // advance after the rows so far, by its key. Rows of one partner draw
    // one advance down in the order of the file.
    var drawn = new Map();
    // The recoupment percent that goes with it: the one the partner's last
    // such row used.
    var paces = new Map();
    // The key of each row of out, for the balances set at the end.
    var outKeys = [];
    var lent = { partners: 0, brought: 0, recouped: 0, recoupedPartners: 0, left: 0 };
    // The names each partner ID carries, in the order of the file.
    var trails = new Map();
    rows.forEach(function (row) {
      var id = partnerId(row.id);
      if (id === "") return;
      if (!trails.has(id)) trails.set(id, nameTrail());
      trails.get(id).add(row.partner);
    });
    var totals = {
      gross: 0,
      net: 0,
      payout: 0,
      balance: 0,
      payable: 0,
      held: 0,
      carry: 0,
      keep: 0,
      partners: 0,
      heldPartners: 0,
      clawbacks: 0,
      clawbackPartners: 0,
      owedIn: 0,
      owed: 0,
      owedPartners: 0,
    };
    var payment = { onHold: 0, holdPartners: 0, withheld: 0, withheldPartners: 0, paid: 0, rated: 0 };
    var out = [];
    var problems = [];
    var skippedRows = 0;
    var repeated = 0;
    var converted = rows.map(function (row) {
      return convertRow(row, options);
    });
    var items = converted;
    if (combine) {
      items = groupRows(converted);
      items.forEach(function (group) {
        if (group.count > 1) repeated++;
      });
    } else {
      var seen = new Map();
      rows.forEach(function (row) {
        var key = matchKey(row);
        if (key === "") return;
        var times = (seen.get(key) || 0) + 1;
        seen.set(key, times);
        if (times === 2) repeated++;
      });
    }
    items.forEach(function (row, place) {
      var index = combine ? row.index : place;
      var count = combine ? row.count : 1;
      var reasons = combine ? row.reasons : [];
      var own = null;
      var key = matchKey(row);
      var id = partnerId(row.id);
      var shown = row.partner;
      var names = [];
      if (id !== "") {
        var trail = trails.get(id);
        if (trail.latest() !== null) shown = trail.latest();
        names = trail.earlier();
      }
      if (!combine) {
        if (!usableGross(row.gross)) reasons.push("the revenue is not a usable amount");
        reasons = reasons.concat(row.faults);
        if (!usableAdjust(row.adjust)) reasons.push("the adjustment is not a usable amount");
      }
      // A partner whose rows do not agree has no one set of terms to check.
      if (!combine || reasons.length === 0) {
        own = rowDeal(deal, row.terms);
        reasons = reasons.concat(own.errors);
      }
      // For an estimate of the next period, the balance is what this period
      // carried, not what the file says, and this period's hold is over.
      if (own && carried) {
        own.balance = carried.has(index) ? carried.get(index) : 0;
        own.hold = false;
        if (carriedAdvances) {
          own.advance = carriedAdvances.has(index) ? carriedAdvances.get(index) : 0;
          own.advanceFromFile = false;
        }
      }
      // In a run of several periods, a partner seen in an earlier period
      // brings in what that period carried, not what the file says. The
      // same goes for what is left of its advance.
      if (own && balances && balances.has(key)) {
        own.balance = balances.get(key);
        own.balanceFromFile = false;
      }
      if (own && advances && advances.has(key)) {
        own.advance = advances.get(key);
        own.advanceFromFile = false;
      }
      // Each row its own payout: a later row of a partner brings in what
      // the rows before it left, not the advance in the file again.
      var later = Boolean(own) && !combine && key !== "" && drawn.has(key);
      if (later) {
        own.advance = drawn.get(key);
        own.advanceFromFile = false;
      }
      if (own && key !== "" && !own.recoupFromFile && recoups.has(key)) own.recoup = recoups.get(key);
      // A what-if changes the terms each partner ended up with.
      if (own && own.deal) {
        changes.forEach(function (change) {
          if (!own.deal) return;
          var changed = changeDeal(own.deal, change);
          own.deal = changed.deal;
          reasons = reasons.concat(changed.errors);
        });
      }
      if (reasons.length) {
        var problem = { index: index, partner: shown, reason: reasons.join(", ") };
        if (combine) problem.count = count;
        problems.push(problem);
        skippedRows += count;
        return;
      }
      var currencies = row.currencies;
      if (!combine) {
        currencies = [];
        addMoney(currencies, row);
      }
      var extra = { refunds: combine ? row.refunds : Math.min(0, row.gross), adjust: row.adjust, hold: own.hold, advance: own.advance, recoup: own.recoup };
      if (positions) extra.position = positions.has(key) ? positions.get(key) : 0;
      var result = calculate(own.deal, row.gross, own.balance, extra);
      var item = {
        partner: shown,
        result: result,
        deal: own.deal,
        fromFile: own.fromFile,
        balanceFromFile: own.balanceFromFile,
        hold: own.hold,
        index: index,
        count: count,
        currencies: currencies,
      };
      if (id !== "") {
        item.id = id;
        item.names = names;
      }
      if (own.advanceFromFile) item.advanceFromFile = true;
      if (own.recoupFromFile) item.recoupFromFile = true;
      out.push(item);
      outKeys.push(combine ? "" : key);
      if (key !== "" && own.recoupFromFile) recoups.set(key, own.recoup);
      if (later) {
        // The advance was counted on the partner's first row. Only what is
        // left of it moves.
        lent.left += result.advanceLeft - result.advance;
      } else if (result.advance > 0) {
        lent.partners++;
        lent.brought += result.advance;
        lent.left += result.advanceLeft;
      }
      if (!combine && key !== "" && (later || result.advance > 0)) {
        drawn.set(key, result.advanceLeft);
        paces.set(key, result.recoupRate);
      }
      if (result.recouped > 0) {
        lent.recouped += result.recouped;
        lent.recoupedPartners++;
      }
      var taken = result.clawback + Math.min(0, result.adjust);
      totals.gross += result.gross;
      totals.net += result.net;
      totals.payout += result.payout;
      if (result.balance > 0) totals.balance += result.balance;
      else totals.owedIn += result.balance;
      totals.payable += result.payable;
      totals.held += result.held;
      totals.keep += result.keep;
      totals.partners++;
      if (result.carry > 0) {
        totals.carry += result.carry;
        totals.heldPartners++;
      } else if (result.carry < 0) {
        totals.owed += result.carry;
        totals.owedPartners++;
      }
      if (taken < 0) {
        totals.clawbacks += taken;
        totals.clawbackPartners++;
      }
      if (result.onHold) {
        payment.onHold += result.carry;
        payment.holdPartners++;
      }
      if (result.withholdingRate > 0) payment.rated++;
      if (result.withheld > 0) {
        payment.withheld += result.withheld;
        payment.withheldPartners++;
      }
      payment.paid += result.paid;
    });
    // What goes to the next period. When each row is its own payout, every
    // row of a partner carries what the partner's last row left, and the
    // percent that row used, also a row from before the advance came in.
    out.forEach(function (item, place) {
      var key = outKeys[place];
      var together = key !== "" && drawn.has(key);
      item.advanceOut = together ? drawn.get(key) : item.result.advanceLeft;
      item.recoupOut = together ? paces.get(key) : item.result.advance > 0 ? item.result.recoupRate : null;
    });
    return {
      rows: out,
      skipped: problems.length,
      skippedRows: skippedRows,
      problems: problems,
      totals: totals,
      payment: payment,
      repeated: repeated,
      combined: combine ? { rows: rows.length, partners: items.length } : null,
      advance: lent,
    };
  }

  // The four advance cells of one row of the payouts download, as numbers.
  // item: a row of batch. rate is null for a partner with no advance.
  // brought and recouped are the row's own. left and rate are the partner's:
  // what it has left after all of its rows, and the recoupment percent that
  // goes with it. So a file that is read back brings in the balance once,
  // whichever row is read first, and rows of one partner agree when they
  // are added up.
  function advanceCells(item) {
    var result = item.result;
    var number = function (value) {
      return isNumber(value) ? value : 0;
    };
    var own = number(result.advance) > 0 && isNumber(result.recoupRate) ? result.recoupRate : null;
    return {
      brought: number(result.advance),
      rate: item.recoupOut === undefined ? own : item.recoupOut,
      recouped: number(result.recouped),
      left: isNumber(item.advanceOut) ? item.advanceOut : number(result.advanceLeft),
    };
  }

  // The longest note of an adjustments file line that is kept.
  var MAX_NOTE = 80;

  // A note as one line of plain text, cut to MAX_NOTE.
  function cleanNote(note) {
    var text = note === null || note === undefined ? "" : String(note);
    text = text.replace(/[\u0000-\u001f\u007f\u0085\u2028\u2029]+/g, " ").trim();
    if (text.length <= MAX_NOTE) return text;
    var kept = text.slice(0, MAX_NOTE);
    var last = kept.charCodeAt(kept.length - 1);
    if (last >= 0xd800 && last <= 0xdbff) kept = kept.slice(0, -1);
    return kept + "...";
  }

  // Adds the lines of an adjustments file to the rows of a partner file,
  // before batch runs. The math does not change: each amount is added to
  // the adjustment of the first row that carries the partner's name, as if
  // it had been in the adjustment column of that row. So it is in that
  // row's currency, it is applied after the guarantee and before the cap,
  // and a payout that ends below zero is not paid and is carried forward as
  // a negative balance.
  // rows: what batch takes. They are not changed. A copy is returned.
  // entries: [{ partner, amount, note }]. amount is a number, negative for a
  // clawback. note is optional text.
  // Names match as they do when rows are added up: letter case and spaces at
  // either end are ignored.
  // An entry may carry id, the cell of a partner ID column. An entry with
  // an ID goes to the partner with that ID, whatever the names say. An
  // entry with no ID is matched by name, against every name in the file, so
  // an earlier name of a renamed partner still finds it. Either way the
  // amount is added to the first row of that partner. A name that is on
  // rows with two or more different partner IDs does not say which partner
  // is meant, so an entry with that name and no ID is not applied. A row
  // with that name and no ID is one more partner, so the same goes for a
  // name that a partner with an ID and a partner without one both carry.
  // Returns { rows, lines }. lines has one item per entry, in order:
  //   { index, partner, amount, note, target, reason }
  // target is the row the amount was added to, or -1 when it was not added.
  // reason is "" or why not. A reason never repeats what a cell held.
  var NO_SUCH_NAME = "no partner in the partner file has this name";
  var NO_SUCH_ID = "no partner in the partner file has this ID";
  var SEVERAL_IDS = "the name matches more than one partner ID, so give the line a partner ID";
  var ID_AND_NONE = "the name matches a partner with an ID and a partner without one, so give that partner an ID too and the line a partner ID";
  function applyLedger(rows, entries) {
    var first = new Map();
    var byName = new Map();
    // The partner IDs each name is on. A name on two IDs is two partners.
    var idsOf = new Map();
    // The names that a row with no ID carries. That is one more partner.
    var noId = new Set();
    rows.forEach(function (row, index) {
      var key = matchKey(row);
      if (key !== "" && !first.has(key)) first.set(key, index);
      var name = partnerKey(row.partner);
      if (name !== "" && !byName.has(name)) byName.set(name, index);
      var rowId = partnerId(row.id);
      if (name !== "" && rowId !== "") {
        if (!idsOf.has(name)) idsOf.set(name, new Set());
        idsOf.get(name).add(rowId);
      }
      if (name !== "" && rowId === "") noId.add(name);
    });
    var out = rows.map(function (row) {
      return Object.assign({}, row);
    });
    var lines = (entries || []).map(function (entry, index) {
      var line = { index: index, partner: entry.partner, amount: entry.amount, note: cleanNote(entry.note), target: -1, reason: "" };
      var id = partnerId(entry.id);
      var key = partnerKey(entry.partner);
      if (id !== "") line.id = id;
      if (key === "" && id === "") line.reason = "the line has no partner name";
      else if (!isNumber(entry.amount)) line.reason = "the amount is not a number";
      else if (Math.abs(entry.amount) > MAX_MONEY) line.reason = "the amount is too large";
      else if (id !== "" && !first.has("i:" + id)) line.reason = NO_SUCH_ID;
      else if (id === "" && !byName.has(key)) line.reason = NO_SUCH_NAME;
      else if (id === "" && idsOf.has(key) && idsOf.get(key).size > 1) line.reason = SEVERAL_IDS;
      else if (id === "" && idsOf.has(key) && noId.has(key)) line.reason = ID_AND_NONE;
      if (line.reason !== "") {
        if (!isNumber(line.amount) || Math.abs(line.amount) > MAX_MONEY) line.amount = 0;
        return line;
      }
      // The first row of the partner the name or the ID belongs to.
      line.target = id !== "" ? first.get("i:" + id) : first.get(matchKey(rows[byName.get(key)]));
      var row = out[line.target];
      row.adjust = (row.adjust === undefined ? 0 : row.adjust) + entry.amount;
      return line;
    });
    return { rows: out, lines: lines };
  }

  // What the adjustments file did, once batch has run on the rows that
  // applyLedger returned. It also gives each paid partner its own lines:
  // every item of result.rows that got any carries
  //   ledger: [{ amount, code, converted, note }]
  // where amount is as the file gave it, code is the currency of the row it
  // was added to ("" for the reporting currency), and converted is the
  // amount in the reporting currency.
  // ledger: what applyLedger returned. result: what batch returned.
  // options: the same options batch was given.
  // Returns { lines, applied, partners, added, taken, net, unmatched,
  //   unmatchedTotal, skipped, bad, problems }.
  // applied counts the lines that reached a payout and partners the
  // payouts they reached. added and taken are the positive and the negative
  // amounts in the reporting currency, and net is the two together.
  // unmatched counts the lines that name no partner in the file and
  // unmatchedTotal adds them up as written. skipped counts the lines whose
  // partner was skipped by batch. bad counts the lines that could not be
  // read. problems lists every line that was not applied as
  // { index, partner, amount, reason }.
  function ledgerReport(ledger, result, options) {
    var byIndex = new Map();
    result.rows.forEach(function (item) {
      byIndex.set(item.index, item);
    });
    var own = reportingCode(options);
    var report = { lines: ledger.lines.length, applied: 0, partners: 0, added: 0, taken: 0, net: 0, unmatched: 0, unmatchedTotal: 0, ambiguous: 0, ambiguousTotal: 0, mixed: 0, mixedTotal: 0, skipped: 0, bad: 0, problems: [] };
    ledger.lines.forEach(function (line) {
      if (line.target === -1) {
        if (line.reason === NO_SUCH_NAME || line.reason === NO_SUCH_ID) {
          report.unmatched++;
          report.unmatchedTotal += line.amount;
        } else if (line.reason === SEVERAL_IDS) {
          report.ambiguous++;
          report.ambiguousTotal += line.amount;
        } else if (line.reason === ID_AND_NONE) {
          report.mixed++;
          report.mixedTotal += line.amount;
        } else report.bad++;
        report.problems.push({ index: line.index, partner: line.partner, amount: line.amount, reason: line.reason });
        return;
      }
      // When rows are added up, the first row of a partner stands for it.
      // When they are not, the row itself is the payout.
      var item = byIndex.get(line.target);
      if (!item) {
        report.skipped++;
        report.problems.push({ index: line.index, partner: line.partner, amount: line.amount, reason: "the partner was skipped in the partner file" });
        return;
      }
      var read = readCurrency(ledger.rows[line.target].currency);
      var code = read.code && read.code !== own ? read.code : "";
      var rate = 1;
      (item.currencies || []).forEach(function (entry) {
        if (entry.code === code) rate = entry.rate;
      });
      var converted = line.amount * rate;
      if (!item.ledger) {
        item.ledger = [];
        report.partners++;
      }
      item.ledger.push({ amount: line.amount, code: code, converted: converted, note: line.note });
      report.applied++;
      if (converted > 0) report.added += converted;
      else report.taken += converted;
      report.net += converted;
    });
    return report;
  }

  // How much of the total payout goes to the few largest partners.
  // rows: batch().rows. Payouts of the same partner name, or of the same
  // partner ID when rows have one, are added first, so a partner on several
  // rows counts once. Only payouts above zero
  // count: a payout of zero or below is not part of the total here.
  // Returns { partners, total, largest, top, half }.
  // partners counts the partners with a payout above zero and total adds
  // those payouts up. largest is { partner, payout, share } with share as a
  // percent of total, or null when there is none. top holds
  // { count, payout, share } for the largest 1, 3, and 5 partners, leaving
  // out a count the file does not reach. half is how many of the largest
  // partners it takes to reach half of total.
  var TOP_COUNTS = [1, 3, 5];
  function concentration(rows) {
    var groups = [];
    var byKey = new Map();
    rows.forEach(function (row) {
      var key = matchKey(row);
      var group = key === "" ? undefined : byKey.get(key);
      if (!group) {
        group = { partner: row.partner, payout: 0, index: groups.length };
        groups.push(group);
        if (key !== "") byKey.set(key, group);
      }
      group.payout += row.result.payout;
    });
    var paid = groups
      .filter(function (group) {
        return group.payout >= ZERO;
      })
      .sort(function (a, b) {
        return b.payout - a.payout || a.index - b.index;
      });
    var total = 0;
    paid.forEach(function (group) {
      total += group.payout;
    });
    var top = [];
    var running = 0;
    var half = 0;
    paid.forEach(function (group, position) {
      running += group.payout;
      if (half === 0 && running >= total / 2) half = position + 1;
      if (TOP_COUNTS.indexOf(position + 1) !== -1) top.push({ count: position + 1, payout: running, share: (running / total) * 100 });
    });
    return {
      partners: paid.length,
      total: total,
      largest: paid.length ? { partner: paid[0].partner, payout: paid[0].payout, share: (paid[0].payout / total) * 100 } : null,
      top: top,
      half: half,
    };
  }

  // The lines of one partner's statement, as numbers. The page puts the
  // words around them.
  // row: one entry of batch().rows.
  // Returns { lines, terms }.
  // lines, in order, each with a kind and an amount:
  //   "original": only there when some revenue came in another currency. One
  //           per currency. code is the currency, "" for the reporting one.
  //           original is the amount in that currency, rate what one unit is
  //           worth, and amount the converted revenue.
  //   "sales" and "refunds": only there when there are refunds. Revenue
  //           before refunds, and the refunds as a negative amount.
  //   "gross": gross revenue, after refunds. count is how many rows were
  //           added up.
  //   "deductions": what came off, as a negative amount. rate is the percent.
  //   "net": net revenue.
  //   "band": the share from one tier, or from the flat rate. Carries from,
  //           upTo, rate, and revenue. flat is true for a flat rate.
  //   "share": the bands added up. Only there for tiers. Carries tierMode.
  //   "guarantee": only there when it raised the payout. amount is what it
  //           added. before is the share on revenue before refunds, after
  //           the guarantee, and clawback what refunds took off the share,
  //           which still comes off.
  //   "adjust": only there when there is an adjustment. parts lists what
  //           came in another currency as { code, rate, original }. ledger
  //           lists what an adjustments file added. See ledgerReport.
  //   "cap": only there when it lowered the payout. amount is the change.
  //           Carries before and after.
  //   "payout": this period's payout. The share, the guarantee, the
  //           adjustment, and the cap lines add up to it.
  //   "recoup": only there when the partner brings in an unrecouped advance.
  //           What this period's payout recouped, as a negative amount.
  //           Carries advance, what came in, rate, the recoupment percent,
  //           and after, the payout less what was recouped.
  //   "balance": the balance brought in. Negative for a negative balance.
  //   "payable": what is paid now. Carries total, threshold, isHeld, and
  //           isOwed, which is true when the total is below zero. onHold is
  //           true when a hold stopped the payment.
  //   "withholding" and "paid": only there when there is a withholding rate.
  //           What is held back from the amount paid now, as a negative
  //           amount with its rate, and what is left after it.
  //   "carry": the balance carried forward. Negative for a negative balance.
  //   "advance": only there with "recoup". The unrecouped advance balance
  //           after this period. Carries before, what came in.
  // terms: [{ name, value, fromFile }] for the share ("rate", or "tiers" with
  //   tiers and tierMode in place of value), "deductions", "guarantee", "cap"
  //   (value null for none), "threshold", and "balance". Then "withholding",
  //   only when there is a rate or the file set one, and "hold", only when
  //   the file marks the partner on hold. Then "advance" and "recoup", only
  //   when the partner brings in an advance or the file set one.
  function statement(row) {
    var result = row.result;
    var deal = row.deal;
    var flat = deal.model === "flat";
    function fromFile(name) {
      return row.fromFile.indexOf(name) !== -1;
    }

    var lines = [];
    var currencies = row.currencies || [];
    var foreign = currencies.filter(function (entry) {
      return entry.code !== "";
    });
    if (foreign.length > 0) {
      currencies.forEach(function (entry) {
        lines.push({ kind: "original", amount: entry.converted, code: entry.code, rate: entry.rate, original: entry.gross });
      });
    }
    if (result.refunds !== 0) {
      lines.push({ kind: "sales", amount: result.sales });
      lines.push({ kind: "refunds", amount: result.refunds });
    }
    lines.push({ kind: "gross", amount: result.gross, count: row.count || 1 });
    lines.push({ kind: "deductions", amount: result.deducted === 0 ? 0 : -result.deducted, rate: deal.deductions });
    lines.push({ kind: "net", amount: result.net });
    result.bands.forEach(function (band) {
      lines.push({ kind: "band", amount: band.share, from: band.from, upTo: band.upTo, rate: band.rate, revenue: band.revenue, flat: flat });
    });
    if (!flat) lines.push({ kind: "share", amount: result.share, tierMode: deal.tierMode });
    if (result.raised > 0) {
      lines.push({ kind: "guarantee", amount: result.raised, before: result.shareBefore, after: deal.guarantee, clawback: result.clawback });
    }
    var ledger = row.ledger || [];
    if (result.adjust !== 0 || ledger.length > 0) {
      lines.push({
        kind: "adjust",
        amount: result.adjust,
        ledger: ledger,
        parts: foreign
          .filter(function (entry) {
            return entry.adjust !== 0;
          })
          .map(function (entry) {
            return { code: entry.code, rate: entry.rate, original: entry.adjust };
          }),
      });
    }
    if (result.capped < 0) {
      lines.push({ kind: "cap", amount: result.capped, before: result.payout - result.capped, after: result.payout });
    }
    lines.push({ kind: "payout", amount: result.payout });
    var recouped = isNumber(result.recouped) ? result.recouped : 0;
    var lent = isNumber(result.advance) ? result.advance : 0;
    if (lent > 0) {
      lines.push({ kind: "recoup", amount: recouped === 0 ? 0 : -recouped, advance: lent, rate: result.recoupRate, after: result.payout - recouped });
    }
    lines.push({ kind: "balance", amount: result.balance });
    lines.push({
      kind: "payable",
      amount: result.payable,
      total: result.balance + result.payout - recouped,
      threshold: deal.threshold,
      isHeld: result.carry > 0,
      isOwed: result.carry < 0,
      onHold: Boolean(result.onHold),
    });
    if (result.withholdingRate > 0) {
      lines.push({ kind: "withholding", amount: result.withheld === 0 ? 0 : -result.withheld, rate: result.withholdingRate });
      lines.push({ kind: "paid", amount: afterWithholding(result.payable, result.withheld) });
    }
    lines.push({ kind: "carry", amount: result.carry });
    // The balance is the partner's, after all of its rows. When a later row
    // of the partner recouped more, own is what this row left.
    if (lent > 0) {
      var last = { kind: "advance", amount: isNumber(row.advanceOut) ? row.advanceOut : result.advanceLeft, before: lent };
      if (last.amount !== result.advanceLeft) last.own = result.advanceLeft;
      lines.push(last);
    }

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
    if (result.withholdingRate > 0 || fromFile("withholding")) {
      terms.push({ name: "withholding", value: result.withholdingRate, fromFile: fromFile("withholding") });
    }
    if (row.hold) terms.push({ name: "hold", value: true, fromFile: true });
    if (lent > 0 || row.advanceFromFile) {
      terms.push({ name: "advance", value: lent, fromFile: Boolean(row.advanceFromFile) });
      terms.push({ name: "recoup", value: result.recoupRate, fromFile: Boolean(row.recoupFromFile) });
    }
    return { lines: lines, terms: terms };
  }

  function partnerName(partner) {
    return partner === null || partner === undefined ? "" : String(partner).trim();
  }

  // The change from one amount to the next as a percent of the first. null
  // when the first is not above zero, where a percent would mean nothing.
  function percentChange(previous, now) {
    return previous > 0 ? ((now - previous) / previous) * 100 : null;
  }

  // Sets this period's payouts next to last period's, partner by partner.
  // current and previous: [{ partner, gross, payout }]. Several entries with
  // the same partner name are added up first. Names match the way they do
  // when rows are added up: letter case and spaces at either end are ignored.
  // An entry with no name cannot be matched, so it is left out and counted.
  // An entry may carry id, the cell of a partner ID column. Entries with the
  // same ID are one partner whatever their names say, on each side and from
  // one side to the other, so a renamed partner is "both" and not one that
  // dropped out and one that is new. When only one of the two sides has an
  // ID for a partner, as with an older file that has no ID column, the two
  // are matched by name. Two different IDs never match.
  // Returns { rows, totals, counts, unnamed }.
  // rows: [{ partner, status, previousGross, gross, grossChange, grossPercent,
  //   previousPayout, payout, payoutChange, payoutPercent }]. This period's
  //   partners come first, in their order, then the ones that dropped out.
  //   status is "both", "new", or "dropped". A new partner has previous
  //   amounts of null, a dropped one has current amounts of null, and the
  //   change counts the missing side as zero, so a dropped partner with
  //   revenue last period is down 100 percent. A percent is null when the
  //   previous amount is not above zero. A partner with an ID also has id
  //   and names, the earlier names of that partner. partner is then the
  //   latest name: this period's when it has one.
  // totals: the same amounts added up over every row.
  // counts: { both, added, dropped }.
  // unnamed: { current, previous }, how many entries had neither a name nor
  //   an ID.
  function comparePeriods(current, previous) {
    function gather(list) {
      var map = new Map();
      var unnamed = 0;
      list.forEach(function (item) {
        var key = matchKey(item);
        if (key === "") {
          unnamed++;
          return;
        }
        var entry = map.get(key);
        if (!entry) {
          entry = { partner: partnerName(item.partner), id: partnerId(item.id), trail: nameTrail(), gross: 0, payout: 0 };
          map.set(key, entry);
        }
        entry.trail.add(item.partner);
        // Names an earlier step already found for this ID are kept.
        (Array.isArray(item.names) ? item.names : []).forEach(function (name) {
          if (entry.extra === undefined) entry.extra = [];
          entry.extra.push(name);
        });
        if (entry.id !== "" && entry.trail.latest() !== null) entry.partner = entry.trail.latest();
        entry.gross += item.gross;
        entry.payout += item.payout;
      });
      return { map: map, unnamed: unnamed };
    }
    var now = gather(current);
    var then = gather(previous);
    // Same ID, or the same name with no ID on either side.
    var pairs = new Map();
    var taken = new Set();
    now.map.forEach(function (entry, key) {
      if (then.map.has(key)) {
        pairs.set(key, key);
        taken.add(key);
      }
    });
    // What is left is matched by name when one of the two has no ID.
    var open = new Map();
    then.map.forEach(function (entry, key) {
      var name = partnerKey(entry.partner);
      if (taken.has(key) || name === "" || open.has(name)) return;
      open.set(name, key);
    });
    now.map.forEach(function (entry, key) {
      if (pairs.has(key)) return;
      var name = partnerKey(entry.partner);
      var other = name === "" ? undefined : open.get(name);
      if (other === undefined || taken.has(other)) return;
      if (entry.id !== "" && then.map.get(other).id !== "") return;
      pairs.set(key, other);
      taken.add(other);
    });
    var rows = [];
    var totals = { previousGross: 0, gross: 0, previousPayout: 0, payout: 0 };
    var counts = { both: 0, added: 0, dropped: 0 };
    function add(before, after) {
      var status = before && after ? "both" : after ? "new" : "dropped";
      var was = before || { gross: 0, payout: 0 };
      var is = after || { gross: 0, payout: 0 };
      var row = {
        partner: (after || before).partner,
        status: status,
        previousGross: before ? was.gross : null,
        gross: after ? is.gross : null,
        grossChange: is.gross - was.gross,
        grossPercent: percentChange(was.gross, is.gross),
        previousPayout: before ? was.payout : null,
        payout: after ? is.payout : null,
        payoutChange: is.payout - was.payout,
        payoutPercent: percentChange(was.payout, is.payout),
      };
      var id = (after && after.id) || (before && before.id) || "";
      if (id !== "") {
        // Oldest first: last period's names, then this period's.
        var trail = nameTrail();
        [before, after].forEach(function (side) {
          if (!side) return;
          (side.extra || []).forEach(trail.add);
          side.trail.earlier().forEach(trail.add);
          trail.add(side.partner);
        });
        row.id = id;
        row.names = trail.earlier();
        if (trail.latest() !== null) row.partner = trail.latest();
      }
      rows.push(row);
      counts[status === "new" ? "added" : status]++;
      totals.previousGross += was.gross;
      totals.gross += is.gross;
      totals.previousPayout += was.payout;
      totals.payout += is.payout;
    }
    now.map.forEach(function (entry, key) {
      add(pairs.has(key) ? then.map.get(pairs.get(key)) : null, entry);
    });
    then.map.forEach(function (entry, key) {
      if (!taken.has(key)) add(entry, null);
    });
    totals.grossChange = totals.gross - totals.previousGross;
    totals.grossPercent = percentChange(totals.previousGross, totals.gross);
    totals.payoutChange = totals.payout - totals.previousPayout;
    totals.payoutPercent = percentChange(totals.previousPayout, totals.payout);
    return { rows: rows, totals: totals, counts: counts, unnamed: { current: now.unnamed, previous: then.unnamed } };
  }

  // The largest growth a next period estimate takes, in percent.
  var MAX_GROWTH = 1000;

  // Reads an expected change in revenue, in percent: "10", "10%", "+10%", "-5%".
  // It runs from minus 100, where revenue stops, to MAX_GROWTH. A value
  // between 0 and 1 with no percent sign could be a fraction, so it is
  // refused, as it is for a rate.
  // Returns { blank }, { value }, or { error }. The error is fixed text and
  // never repeats what the cell held.
  function readGrowth(cell) {
    var text = cell === null || cell === undefined ? "" : String(cell).trim();
    if (text === "") return { blank: true };
    var hasSign = /%$/.test(text);
    // One plus right before the number is taken, since the page writes a
    // change as +10%. Anything else after a plus is not a number.
    var value = parseAmount(text.replace(/\s*%$/, "").replace(/^\+(?=[\d.])/, ""));
    if (isNaN(value)) return { error: "the expected change is not a number" };
    if (!hasSign && value !== 0 && Math.abs(value) < 1) {
      return { error: "the expected change could be a fraction. Write 5 for 5%, or add a percent sign if you mean under 1%" };
    }
    if (value < -100) return { error: "the expected change is below minus 100%" };
    if (value > MAX_GROWTH) return { error: "the expected change is over " + MAX_GROWTH + "%" };
    return { value: value };
  }

  // Estimates the next period's payouts from this period's rows and an
  // expected change in revenue that the user gives. It is this period's math
  // run once more on changed revenue, and nothing else: no trend is worked
  // out and nothing is predicted.
  // deal, rows, options: what batch was given for this period. A row may
  //   also carry, as text from the file:
  //     next: the revenue expected next period, in the row's own currency.
  //     growth: the expected change in that row's revenue, in percent.
  // current: what batch returned for this period.
  // plan: { growth }. The change in percent for every row that has neither
  //   of the two cells. Left out, it is 0, which means the same revenue.
  // For each row, a next cell wins, then a growth cell, then plan.growth.
  // The rules of the next period are the rules of this one: the same terms,
  // tiers, guarantee, cap, threshold, withholding rate, currency rates, and
  // the same choice for rows of the same partner. Three things move on:
  //   The balance a partner brings in is what this period carried forward,
  //   held or negative. A balance in the file is not used twice.
  //   A hold is for one period, so no payment is on hold.
  //   What is left of an advance after this period is the advance the
  //   partner brings in. An advance in the file is not used twice.
  //   Adjustments, from the file or from an adjustments file, are one-off
  //   and are not repeated. Refunds are part of revenue and change with it.
  // Returns { rows, totals, problems, left }.
  // rows: one per partner paid this period that can be estimated:
  //   { partner, index, basis, current, next }. current and next are results
  //   of calculate. basis is { kind, percent }: kind is "typed" for a next
  //   cell, "file" for a growth cell, "page" for plan.growth, and "mixed"
  //   when the rows of one partner do not share one.
  // totals: { partners, current, next }, where each side is { gross, payout,
  //   payable, carry, withheld } added up over rows, so the two sides cover
  //   the same partners.
  // problems: [{ index, partner, reason }] for partners paid this period
  //   that have no estimate. left counts them.
  function forecast(deal, rows, options, current, plan) {
    var combine = Boolean(options && options.combine);
    var overall = plan && isNumber(plan.growth) ? plan.growth : 0;
    var first = new Map();
    var bases = new Map();
    var nextRows = rows.map(function (row, index) {
      var faults = [];
      var gross = row.gross;
      var basis = { kind: "page", percent: overall };
      var typed = row.next === null || row.next === undefined ? "" : String(row.next).trim();
      if (typed !== "") {
        var amount = parseAmount(typed);
        if (usableGross(amount)) {
          gross = amount;
          basis = { kind: "typed", percent: null };
        } else faults.push("the next period revenue is not a usable amount");
      } else {
        var read = readGrowth(row.growth);
        if (read.error) faults.push(read.error);
        else {
          if (!read.blank) basis = { kind: "file", percent: read.value };
          if (isNumber(gross)) gross = gross * (1 + basis.percent / 100);
        }
      }
      // A row that was skipped for its adjustment stays skipped.
      if (!usableAdjust(row.adjust)) faults.push("the adjustment is not a usable amount");
      var key = combine ? matchKey(row) : "";
      var owner = index;
      if (key !== "") {
        if (!first.has(key)) first.set(key, index);
        owner = first.get(key);
      }
      var known = bases.get(owner);
      if (!known) bases.set(owner, basis);
      else if (known.kind !== basis.kind || known.percent !== basis.percent) bases.set(owner, { kind: "mixed", percent: null });
      var next = { partner: row.partner, gross: gross, currency: row.currency, terms: row.terms, faults: faults };
      if (row.id !== undefined) next.id = row.id;
      return next;
    });
    var carried = new Map();
    var carriedAdvances = new Map();
    // When each row is its own payout, rows of one partner draw one advance
    // down, so what the partner has left is what its last row left. Every
    // row of the partner carries that, and batch brings it in once.
    var leftOver = new Map();
    current.rows.forEach(function (item) {
      var key = combine ? "" : matchKey(item);
      if (key !== "") leftOver.set(key, isNumber(item.result.advanceLeft) ? item.result.advanceLeft : 0);
    });
    current.rows.forEach(function (item) {
      var key = combine ? "" : matchKey(item);
      carried.set(item.index, item.result.carry);
      carriedAdvances.set(item.index, key !== "" ? leftOver.get(key) : isNumber(item.result.advanceLeft) ? item.result.advanceLeft : 0);
    });
    var later = batch(deal, nextRows, Object.assign({}, options, { carried: carried, carriedAdvances: carriedAdvances }));
    var byIndex = new Map();
    later.rows.forEach(function (item) {
      byIndex.set(item.index, item);
    });
    var reasons = new Map();
    later.problems.forEach(function (problem) {
      reasons.set(problem.index, problem.reason);
    });
    function side() {
      return { gross: 0, payout: 0, payable: 0, carry: 0, withheld: 0 };
    }
    function add(total, result) {
      total.gross += result.gross;
      total.payout += result.payout;
      total.payable += result.payable;
      total.carry += result.carry;
      total.withheld += result.withheld;
    }
    var totals = { partners: 0, current: side(), next: side() };
    var out = [];
    var problems = [];
    current.rows.forEach(function (item) {
      var next = byIndex.get(item.index);
      if (!next) {
        problems.push({ index: item.index, partner: item.partner, reason: reasons.get(item.index) || "the next period could not be worked out" });
        return;
      }
      out.push({ partner: item.partner, index: item.index, basis: bases.get(item.index), current: item.result, next: next.result });
      totals.partners++;
      add(totals.current, item.result);
      add(totals.next, next.result);
    });
    return { rows: out, totals: totals, problems: problems, left: problems.length };
  }

  // A what-if: the terms changed by a few plain knobs, to set next to the
  // payouts as they are.
  // change: { points, boundary, cap }, each optional.
  //   points: added to the share rate, in percentage points. For tiers it is
  //           added to the rate of every tier. Minus 2 turns 30% into 28%.
  //   boundary: moves every tier boundary by this percent. Plus 10 turns
  //             "to 10000" into "to 11000". A flat rate has none to move.
  //   cap: a cap in place of the one the deal has, or of none.
  // Everything else in the deal stays as it is.
  // Returns { deal, errors }. deal is null when the change cannot be used
  // for this deal: a rate that would leave 0 to 100, or a cap under the
  // guarantee. A change is never trimmed to fit.
  function changeDeal(deal, change) {
    var errors = [];
    var out = Object.assign({}, deal);
    var points = change && isNumber(change.points) ? change.points : 0;
    var boundary = change && isNumber(change.boundary) ? change.boundary : 0;
    if (points !== 0) {
      var moved = function (rate) {
        // Rates are written to at most a few decimals. This keeps 30 + 0.1
        // from turning into 30.099999999999998.
        return Math.round((rate + points) * 1e9) / 1e9;
      };
      var rates = deal.model === "flat" ? [moved(deal.rate)] : deal.tiers.map(function (tier) {
        return moved(tier.rate);
      });
      if (rates.some(function (rate) { return rate > 100; })) errors.push("the share rate with the what-if change is over 100%");
      else if (rates.some(function (rate) { return rate < 0; })) errors.push("the share rate with the what-if change is below 0%");
      else if (deal.model === "flat") out.rate = rates[0];
      else {
        out.tiers = deal.tiers.map(function (tier, index) {
          return { upTo: tier.upTo, rate: rates[index] };
        });
      }
    }
    if (boundary !== 0 && deal.model === "tiered") {
      var factor = 1 + boundary / 100;
      var tiers = (out.tiers || deal.tiers).map(function (tier) {
        return { upTo: tier.upTo === null ? null : Math.round(tier.upTo * factor * 100) / 100, rate: tier.rate };
      });
      var rising = tiers.every(function (tier, index) {
        return tier.upTo === null || (tier.upTo > 0 && tier.upTo <= MAX_MONEY && (index === 0 || tier.upTo > tiers[index - 1].upTo));
      });
      if (factor <= 0 || !rising) errors.push("the tiers cannot be moved by the what-if change");
      else out.tiers = tiers;
    }
    if (change && isNumber(change.cap)) {
      if (change.cap < 0 || change.cap > MAX_MONEY) errors.push("the what-if cap is not a usable amount");
      else if (change.cap < deal.guarantee) errors.push("the what-if cap is lower than the minimum guarantee");
      else out.cap = change.cap;
    }
    return { deal: errors.length ? null : out, errors: errors };
  }

  // The most a what-if moves a share rate, in points, either way.
  var MAX_POINTS = 100;

  // Reads the three what-if fields as typed. Each is text and may be blank.
  //   points: "2", "+2", "-1.5". From minus MAX_POINTS to MAX_POINTS.
  //   boundary: a percent, read the way an expected change is. See
  //             readGrowth. It must be above minus 100.
  //   cap: an amount of zero or more.
  // Returns { change, errors, blank }. change is null when any field cannot
  // be used or all three are blank. errors maps a field name to fixed text
  // that never repeats what was typed. A zero is the same as a blank.
  function readChange(fields) {
    var errors = {};
    var change = {};
    function text(value) {
      return value === null || value === undefined ? "" : String(value).trim();
    }
    var points = text(fields && fields.points);
    if (points !== "") {
      var value = parseAmount(points.replace(/^\+(?=[\d.])/, ""));
      if (isNaN(value)) errors.points = "the change in the share rate is not a number";
      else if (Math.abs(value) > MAX_POINTS) errors.points = "the change in the share rate is more than " + MAX_POINTS + " points";
      else if (value !== 0) change.points = value;
    }
    var boundary = readGrowth(fields && fields.boundary);
    if (boundary.error) errors.boundary = "the change in the tier boundaries is not a usable percent";
    else if (!boundary.blank && boundary.value <= -100) errors.boundary = "the change in the tier boundaries must be above minus 100%";
    else if (!boundary.blank && boundary.value !== 0) change.boundary = boundary.value;
    var cap = text(fields && fields.cap);
    if (cap !== "") {
      var amount = parseAmount(cap);
      if (isNaN(amount) || amount < 0) errors.cap = "the what-if cap is not an amount of zero or more";
      else if (amount > MAX_MONEY) errors.cap = "the what-if cap is too large";
      else change.cap = amount;
    }
    var bad = Object.keys(errors).length > 0;
    var blank = !bad && Object.keys(change).length === 0;
    return { change: bad || blank ? null : change, errors: errors, blank: blank };
  }

  // Sets the payouts as they are next to the payouts under a what-if change
  // to the terms. Nothing else moves: the same revenue, refunds,
  // adjustments, balances, holds, withholding rates, and currency rates.
  // deal, rows, options: what batch was given. current: what it returned.
  // change: see changeDeal. It is applied after any change already in
  // options.changes.
  // Returns { rows, totals, problems, left, moved }.
  // rows: one per partner paid now that the change can be used for:
  //   { partner, index, current, next, deal, nextDeal }. current and next
  //   are results of calculate, deal and nextDeal the terms on each side.
  // totals: { partners, current, next }, each side { payout, keep, payable,
  //   carry } added up over rows, so both sides cover the same partners.
  // problems: [{ index, partner, reason }] for partners with no what-if.
  //   left counts them. moved counts the partners whose payout changes by
  //   half a cent or more.
  function whatIf(deal, rows, options, current, change) {
    var before = options && Array.isArray(options.changes) ? options.changes : [];
    var later = batch(deal, rows, Object.assign({}, options, { changes: before.concat([change]) }));
    var byIndex = new Map();
    later.rows.forEach(function (item) {
      byIndex.set(item.index, item);
    });
    var reasons = new Map();
    later.problems.forEach(function (problem) {
      reasons.set(problem.index, problem.reason);
    });
    function side() {
      return { payout: 0, keep: 0, payable: 0, carry: 0 };
    }
    function add(total, result) {
      total.payout += result.payout;
      total.keep += result.keep;
      total.payable += result.payable;
      total.carry += result.carry;
    }
    var totals = { partners: 0, current: side(), next: side() };
    var out = [];
    var problems = [];
    var moved = 0;
    current.rows.forEach(function (item) {
      var next = byIndex.get(item.index);
      if (!next) {
        problems.push({ index: item.index, partner: item.partner, reason: reasons.get(item.index) || "the what-if could not be worked out" });
        return;
      }
      out.push({ partner: item.partner, index: item.index, current: item.result, next: next.result, deal: item.deal, nextDeal: next.deal });
      totals.partners++;
      add(totals.current, item.result);
      add(totals.next, next.result);
      if (Math.abs(next.result.payout - item.result.payout) >= ZERO) moved++;
    });
    return { rows: out, totals: totals, problems: problems, left: problems.length, moved: moved };
  }

  // The most periods one run works out, and the longest period name kept.
  var MAX_PERIODS = 24;
  var MAX_PERIOD_NAME = 40;

  // A period cell as one short line of text.
  function periodName(cell) {
    var text = cell === null || cell === undefined ? "" : String(cell);
    text = text.replace(/[\u0000-\u001f\u007f\u0085\u2028\u2029]+/g, " ").trim();
    return text.length > MAX_PERIOD_NAME ? text.slice(0, MAX_PERIOD_NAME).trim() : text;
  }

  // Works out several periods in one run, with each partner's balance
  // flowing from one period into the next.
  // deal, options: as for batch. rows: as for batch, each with period as
  // well, the text of a period cell.
  // Periods: two cells name the same period when they match after ignoring
  // letter case and spaces at either end. When every name is a year, a year
  // and month, a date, a year and quarter, or a year and week, written
  // 2026, 2026-03, 2026-03-31, 2026-Q1, or 2026-W09, the periods run in that
  // order. So do names that are all whole numbers. Any other names run in
  // the order they first appear in the file. At most MAX_PERIODS periods.
  // Each period is worked out by batch with the rows of each partner added
  // up, since a balance belongs to a partner and not to a row.
  // Balances follow the rules of one period, carried on:
  //   What a partner carries out of a period, held or negative, is the
  //   balance it brings into the next period it has a row in.
  //   A balance in the file is used only in the first period a partner is
  //   paid in. After that the carried balance takes its place, so it is
  //   never counted twice.
  //   A partner with no row in a period, or one skipped there, keeps its
  //   balance for a later period.
  // A row with no period or no partner name cannot be placed and is listed.
  // A row may carry id, the cell of a partner ID column. Rows with the same
  // ID are one partner in every period, whatever their names say, so a
  // renamed partner keeps its balance, its advance, and its running totals.
  // The name shown is the one in its latest row. See matchKey.
  // An advance follows the same rule as a balance: what is left of it after
  // a period is the advance the partner brings into its next one, and an
  // advance in the file is used only in the first period it is paid in.
  // options.cumulative: leave it out and every period's tiers start again
  // at zero, as one period on its own does. Set it and a partner's tier
  // position is cumulative across the periods of the run: each period's
  // net revenue is paid at the rates its position reaches. See shareAt. The
  // position starts at zero in the first period of the run and counts the
  // periods the partner was paid in. The guarantee, the cap, and the
  // threshold stay per period.
  // Returns { error } when there are more than MAX_PERIODS periods, with
  // count as well. Otherwise { periods, partners, lines, problems, totals,
  // order, cumulative, advance }.
  // periods: [{ name, partners, gross, payout, payable, carry, owed,
  //   skipped, runningPayout, runningPaid }] in order. carry is the held
  //   balance every partner has once that period is done, and owed the
  //   negative balance, the partners with no row in it included. The
  //   running totals add up the periods so far.
  // partners: [{ partner, periods, gross, payout, payable, carry }] in the
  //   order they first appear. periods counts the periods the partner was
  //   paid in, and carry is the balance it holds after its last one.
  // lines: one per partner per period it was paid in, partner by partner:
  //   { partner, period, periodIndex, result, count, tiered, runningPayout,
  //   runningPaid }. result is what calculate returned. tiered is true when
  //   the partner was paid by tiers in that period.
  // problems: [{ index, partner, period, reason }]. index is the row in the
  //   file, counted from 0.
  // totals: { partners, gross, payout, payable, carry, owed }. carry and
  //   owed add up what every partner holds at the end of the run.
  // order: "sorted" or "file".
  // cumulative: true when tiers were cumulative across the run. Each line's
  //   result.position is then the net revenue before that period.
  // advance: { partners, brought, recouped, left, periods }. partners counts
  //   the partners that brought an advance into the run and brought adds
  //   those up. recouped is what the run recouped and left what is still
  //   unrecouped after it. periods has one { recouped, left } per period:
  //   what that period recouped and what every partner still has unrecouped
  //   once it is done.
  // A partner or a line with a partner ID also has id, and a partner has
  //   names, its earlier names. A partner has recouped and advanceLeft too.
  function periodRun(deal, rows, options) {
    var problems = [];
    var names = [];
    var byName = new Map();
    rows.forEach(function (row, index) {
      var name = periodName(row.period);
      if (name === "") {
        problems.push({ index: index, partner: row.partner, period: "", reason: "the row has no period" });
        return;
      }
      if (matchKey(row) === "") {
        problems.push({ index: index, partner: row.partner, period: name, reason: "the row has no partner name, so no balance can be carried for it" });
        return;
      }
      var key = name.toLowerCase();
      var period = byName.get(key);
      if (!period) {
        period = { name: name, rows: [], indexes: [] };
        byName.set(key, period);
        names.push(period);
      }
      period.rows.push(row);
      period.indexes.push(index);
    });
    if (names.length > MAX_PERIODS) return { error: "too many periods", count: names.length };
    var dated = names.every(function (period) {
      return /^\d{4}(-(\d{2}(-\d{2})?|Q[1-4]|W\d{2}))?$/i.test(period.name);
    });
    var numbered = names.every(function (period) {
      return /^\d{1,9}$/.test(period.name);
    });
    if (numbered && !dated) {
      names.sort(function (a, b) {
        return Number(a.name) - Number(b.name);
      });
    } else if (dated) {
      names.sort(function (a, b) {
        var left = a.name.toUpperCase();
        var right = b.name.toUpperCase();
        return left < right ? -1 : left > right ? 1 : 0;
      });
    }
    var cumulative = Boolean(options && options.cumulative);
    var balances = new Map();
    var advances = new Map();
    // The recoupment percent each partner last stated. batch reads it for a
    // period with a blank percent and writes it when a period states one.
    var recoups = new Map();
    var positions = new Map();
    var lent = { partners: 0, brought: 0, recouped: 0, left: 0, periods: [] };
    var partners = [];
    var byKey = new Map();
    var cells = [];
    var periods = [];
    var runningPayout = 0;
    var runningPaid = 0;
    names.forEach(function (period, periodIndex) {
      var result = batch(
        deal,
        period.rows,
        Object.assign({}, options, { combine: true, balances: balances, advances: advances, recoups: recoups, positions: cumulative ? positions : null, carried: null, carriedAdvances: null }),
      );
      result.problems.forEach(function (problem) {
        var entry = { index: period.indexes[problem.index], partner: problem.partner, period: period.name, reason: problem.reason };
        if (problem.count > 1) entry.count = problem.count;
        problems.push(entry);
      });
      var held = 0;
      var owed = 0;
      result.rows.forEach(function (item) {
        var key = matchKey(item);
        var partner = byKey.get(key);
        if (!partner) {
          partner = { partner: partnerName(item.partner), periods: 0, gross: 0, payout: 0, payable: 0, carry: 0, recouped: 0, advanceLeft: 0, order: partners.length };
          if (item.id !== undefined) {
            partner.id = item.id;
            partner.trail = nameTrail();
          }
          byKey.set(key, partner);
          partners.push(partner);
          if (item.result.advance > 0) {
            lent.partners++;
            lent.brought += item.result.advance;
          }
        }
        if (partner.trail) {
          item.names.forEach(partner.trail.add);
          partner.trail.add(item.partner);
        }
        partner.periods++;
        partner.gross += item.result.gross;
        partner.payout += item.result.payout;
        partner.payable += item.result.payable;
        partner.carry = item.result.carry;
        partner.recouped += item.result.recouped;
        partner.advanceLeft = item.result.advanceLeft;
        balances.set(key, item.result.carry);
        advances.set(key, item.result.advanceLeft);
        if (cumulative) positions.set(key, (positions.get(key) || 0) + item.result.net);
        cells.push({
          owner: partner,
          partner: partner.partner,
          order: partner.order,
          period: period.name,
          periodIndex: periodIndex,
          result: item.result,
          count: item.count,
          tiered: item.deal.model === "tiered",
          runningPayout: partner.payout,
          runningPaid: partner.payable,
        });
      });
      // What every partner holds once this period is done, the ones with no
      // row in it included.
      balances.forEach(function (balance) {
        if (balance > 0) held += balance;
        else owed += balance;
      });
      var unrecouped = 0;
      advances.forEach(function (amount) {
        unrecouped += amount;
      });
      lent.periods.push({ recouped: result.advance.recouped, left: unrecouped });
      lent.recouped += result.advance.recouped;
      lent.left = unrecouped;
      runningPayout += result.totals.payout;
      runningPaid += result.totals.payable;
      periods.push({
        name: period.name,
        partners: result.totals.partners,
        gross: result.totals.gross,
        payout: result.totals.payout,
        payable: result.totals.payable,
        carry: held,
        owed: owed,
        skipped: result.skipped,
        runningPayout: runningPayout,
        runningPaid: runningPaid,
      });
    });
    // Partner by partner, each one's periods in order.
    cells.sort(function (a, b) {
      return a.order - b.order || a.periodIndex - b.periodIndex;
    });
    var totals = { partners: partners.length, gross: 0, payout: 0, payable: 0, carry: 0, owed: 0 };
    partners.forEach(function (partner) {
      totals.gross += partner.gross;
      totals.payout += partner.payout;
      totals.payable += partner.payable;
      if (partner.carry > 0) totals.carry += partner.carry;
      else totals.owed += partner.carry;
      delete partner.order;
      // A partner with an ID is shown under its latest name.
      if (partner.trail) {
        if (partner.trail.latest() !== null) partner.partner = partner.trail.latest();
        partner.names = partner.trail.earlier();
        delete partner.trail;
      }
    });
    cells.forEach(function (cell) {
      cell.partner = cell.owner.partner;
      if (cell.owner.id !== undefined) cell.id = cell.owner.id;
      delete cell.owner;
      delete cell.order;
    });
    problems.sort(function (a, b) {
      return a.index - b.index;
    });
    return { periods: periods, partners: partners, lines: cells, problems: problems, totals: totals, order: dated || numbered ? "sorted" : "file", cumulative: cumulative, advance: lent };
  }

  // What is paid after withholding, as shown: the amount due to the cent less
  // the amount withheld to the cent. Shown amounts are each rounded, so the
  // paid figure is taken from the other two, and the three always agree.
  function afterWithholding(payable, withheld) {
    var cents = function (value) {
      return value < 0 ? -Math.round(-value * 100) : Math.round(value * 100);
    };
    return (cents(payable) - cents(withheld)) / 100;
  }

  var api = {
    afterWithholding: afterWithholding,
    validateDeal: validateDeal,
    settle: settle,
    calculate: calculate,
    compare: compare,
    sensitivity: sensitivity,
    rowDeal: rowDeal,
    parseTiers: parseTiers,
    readHold: readHold,
    formatTiers: formatTiers,
    batch: batch,
    groupRows: groupRows,
    statement: statement,
    readCurrency: readCurrency,
    currencyCodes: currencyCodes,
    comparePeriods: comparePeriods,
    shareAt: shareAt,
    partnerId: partnerId,
    matchKey: matchKey,
    MAX_NAMES: MAX_NAMES,
    applyLedger: applyLedger,
    ledgerReport: ledgerReport,
    advanceCells: advanceCells,
    concentration: concentration,
    percentChange: percentChange,
    readGrowth: readGrowth,
    tidyZero: tidyZero,
    forecast: forecast,
    changeDeal: changeDeal,
    readChange: readChange,
    whatIf: whatIf,
    periodRun: periodRun,
    MAX_POINTS: MAX_POINTS,
    MAX_PERIODS: MAX_PERIODS,
    MAX_PERIOD_NAME: MAX_PERIOD_NAME,
    MAX_GROWTH: MAX_GROWTH,
    MAX_NOTE: MAX_NOTE,
    parseAmount: parseAmount,
    MAX_RATE: MAX_RATE,
    MAX_MONEY: MAX_MONEY,
    MAX_TIERS: MAX_TIERS,
  };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.RevShare = api;
})(typeof globalThis !== "undefined" ? globalThis : this);
