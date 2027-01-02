// Connects the page to the math in payout.js. Nothing here sends data anywhere.
(function () {
  "use strict";

  var RevShare = window.RevShare;
  var Csv = window.RevShareCsv;
  var MAX_BYTES = 20 * 1024 * 1024;
  var MAX_ROWS = 50000;
  var PAGE = 100;
  var MAX_PROBLEMS = 20;
  // Printing every statement lays out this many partners at most.
  var MAX_PRINT = 500;
  // The optional columns that give one partner its own terms.
  var TERM_COLUMNS = [
    { name: "rate", id: "col-rate", label: "share rate", patterns: [/^(rev(enue)?\s*)?(share|commission)(\s*rate)?\s*(%|\(%\)|percent|pct)?$/i, /share\s*rate|rev(enue)?\s*share|commission/i] },
    { name: "tiers", id: "col-tiers", label: "tiers", patterns: [/^(share\s*|rate\s*|payout\s*)?tiers$/i] },
    { name: "deductions", id: "col-deductions", label: "deductions", patterns: [/deductions?\s*(%|\(%\)|percent|pct|rate)/i, /^(deductions?|fees?)$/i] },
    { name: "guarantee", id: "col-guarantee", label: "guarantee", patterns: [/guarantee/i] },
    { name: "cap", id: "col-cap", label: "cap", patterns: [/\bcap\b/i, /^max(imum)?(\s*payout)?$/i] },
    { name: "threshold", id: "col-threshold", label: "threshold", patterns: [/threshold/i, /^min(imum)?\s*payout$/i] },
    { name: "withholding", id: "col-withholding", label: "withholding", patterns: [/^withholding(\s*rate)?\s*(%|\(%\)|percent|pct)?$/i] },
  ];
  // The optional column with each partner's held balance. It is not a term.
  // A column about an advance is never taken for the held balance.
  var BALANCE_COLUMN = { name: "balance", id: "col-balance", patterns: [/carry/i, /balance/i], skip: [/advance|recoup/i] };
  var FILE_COLUMNS = TERM_COLUMNS.concat([BALANCE_COLUMN]);
  // The optional column that marks a partner's payment as on hold. It is
  // picked for you only when the header is plainly that. The payouts file
  // from this page names its own column another way, so a hold is not read
  // back and repeated by accident.
  var HOLD_COLUMN = { name: "hold", id: "col-hold", patterns: [/^(on\s*)?hold$/i, /^hold\s*(payment|payout)$/i, /^(payment|payout)\s*hold$/i] };
  // The optional columns for an adjustment and a currency. Each is picked for
  // you only when the header is plainly that, so a payouts file from this page
  // does not have its own columns read back as new adjustments.
  var ADJUST_COLUMN = { id: "col-adjustment", patterns: [/^(adjustments?|clawbacks?)$/i] };
  var CURRENCY_COLUMN = { id: "col-currency", patterns: [/^currency(\s*code)?$/i] };
  // The optional columns for an estimate of the next period: an expected
  // change in revenue, in percent, and the revenue expected next period.
  // Each is picked for you only when the header is plainly that. The payouts
  // file from this page names its estimate columns another way, so an
  // estimate is never read back as an assumption. Its Change column, the
  // change under a proposed deal, is not picked either.
  var GROWTH_COLUMN = { id: "col-growth", patterns: [/^((expected\s*|next\s*period\s*)?growth|expected\s*(revenue\s*)?change)\s*(%|\(%\)|percent|pct)?$/i] };
  var NEXT_COLUMN = { id: "col-next", patterns: [/^(next|expected|forecast)(\s*period)?\s*(gross\s*)?revenue$/i] };
  // The optional column with each partner's ID. It is picked for you only
  // when the header plainly says it is the partner's ID. A bare "ID" column
  // could number the rows, so it is left for you to pick.
  var ID_COLUMN = { id: "col-id", patterns: [/^(partner|publisher|affiliate|creator)[\s_-]*id$/i] };
  // The optional columns for an advance: what is still unrecouped, and the
  // percent of each payout that recoups it. The payouts file from this page
  // names what came in and what was recouped another way, so only the
  // unrecouped balance and the rate are read back.
  var ADVANCE_COLUMN = { name: "advance", id: "col-advance", patterns: [/^(unrecouped\s*|outstanding\s*)?advance(\s*balance)?$/i] };
  var RECOUP_COLUMN = { name: "recoup", id: "col-recoup", patterns: [/^recoup(ment)?(\s*rate)?\s*(%|\(%\)|percent|pct)?$/i] };
  // A partner ID column, or the earlier names this page writes, is never
  // taken for the partner name.
  var PARTNER_SKIP = ID_COLUMN.patterns.concat([/^earlier names$/i]);
  // The most earlier names of a partner one table cell spells out.
  var MAX_NAMES_SHOWN = 5;
  // Every optional column picker of the partner file that is not a term.
  var EXTRA_COLUMNS = [HOLD_COLUMN, ADJUST_COLUMN, CURRENCY_COLUMN, GROWTH_COLUMN, NEXT_COLUMN, ID_COLUMN, ADVANCE_COLUMN, RECOUP_COLUMN];
  var PARTNER_PATTERNS = [/^(partner|publisher|affiliate|creator)(\s*name)?$/i, /partner|publisher|affiliate|creator/i, /name|account/i];
  var REVENUE_PATTERNS = [/^(gross\s*)?revenue$/i, /gross/i, /revenue|sales|gmv/i, /amount|total/i];
  // Rate fields are made for this many currency codes at most.
  var MAX_CODES = 30;
  // The columns of an adjustments file.
  var LEDGER_AMOUNT_PATTERNS = [/^(amount|adjustments?|clawbacks?)$/i, /amount|adjust|clawback|credit|debit/i];
  var LEDGER_NOTE_PATTERNS = [/^(reason|notes?|memo|description)$/i, /reason|note|memo|description/i];
  // The period column of a file with several periods.
  var PERIOD_PATTERNS = [/^((pay(out|ment)?|statement|billing)\s*)?(period|month|quarter)$/i, /period/i, /month|quarter/i];
  // The most what-if changes that can be applied on top of each other.
  var MAX_APPLIED = 10;
  // The most lines of an adjustments file one statement line spells out.
  var MAX_LEDGER_DETAIL = 10;

  var whole = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 0 });
  var cents = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", minimumFractionDigits: 2 });
  var count = new Intl.NumberFormat("en-US");
  var plain = new Intl.NumberFormat("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  var compact = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", notation: "compact", maximumFractionDigits: 1 });
  var SVG = "http://www.w3.org/2000/svg";

  function byId(id) {
    return document.getElementById(id);
  }

  function make(tag, className, text) {
    var node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
  }

  // Builds one SVG node. Attributes are set one by one, never from markup.
  function svg(tag, attributes, text) {
    var node = document.createElementNS(SVG, tag);
    Object.keys(attributes || {}).forEach(function (name) {
      node.setAttribute(name, String(attributes[name]));
    });
    if (text !== undefined) node.textContent = text;
    return node;
  }

  // A whole amount is written without cents. Any other amount shows its
  // cents, whatever its size, so amounts that add up still add up on screen.
  // An amount that rounds to zero cents is written as zero, never as "-$0".
  function money(value) {
    value = RevShare.tidyZero(value, 2);
    return Math.round(value * 100) % 100 !== 0 ? cents.format(value) : whole.format(value);
  }

  function signedMoney(value) {
    return (value > 0 ? "+" : "") + money(value);
  }

  // An amount in a currency other than the reporting one, such as EUR 5,200.00.
  function codeMoney(code, value) {
    return code + " " + plain.format(RevShare.tidyZero(value, 2));
  }

  // What one unit of a currency is worth, as short text for a statement.
  function rateText(code, rate) {
    return "1 " + code + " = " + rate;
  }

  function signedPercent(value) {
    return (value > 0 ? "+" : "") + percent(value);
  }

  function percent(value) {
    return String(Math.round(value * 10) / 10) + "%";
  }

  function plural(number, word) {
    return count.format(number) + " " + word + (number === 1 ? "" : "s");
  }

  function showError(node, message) {
    node.textContent = message || "";
    node.hidden = !message;
  }

  // Reads a field as a number. Blank gives the fallback.
  function readNumber(input, fallback) {
    var text = input.value.trim().replace(/%$/, "");
    if (text === "") return fallback;
    return RevShare.parseAmount(text);
  }

  // Builds one deal form inside the container and returns a reader for it.
  // prefix keeps the field ids of the two forms apart.
  function dealForm(container, prefix, title, defaults, onChange) {
    var tiers = defaults.tiers.map(function (tier) {
      return { upTo: tier.upTo === null ? "" : String(tier.upTo), rate: String(tier.rate) };
    });
    var fields = {};

    function field(parent, name, label, value, help) {
      var wrap = make("div", "field");
      var id = prefix + "-" + name;
      var labelNode = make("label", "", label);
      labelNode.htmlFor = id;
      var input = make("input");
      input.id = id;
      input.type = "text";
      input.inputMode = "decimal";
      input.autocomplete = "off";
      input.value = value;
      input.addEventListener("input", onChange);
      var error = make("p", "error");
      error.setAttribute("role", "alert");
      error.hidden = true;
      wrap.appendChild(labelNode);
      wrap.appendChild(input);
      if (help) wrap.appendChild(make("p", "help", help));
      wrap.appendChild(error);
      parent.appendChild(wrap);
      fields[name] = { input: input, error: error };
      return wrap;
    }

    function select(parent, name, label, options, value) {
      var wrap = make("div", "field");
      var id = prefix + "-" + name;
      var labelNode = make("label", "", label);
      labelNode.htmlFor = id;
      var node = make("select");
      node.id = id;
      options.forEach(function (option) {
        var item = make("option", "", option[1]);
        item.value = option[0];
        node.appendChild(item);
      });
      node.value = value;
      wrap.appendChild(labelNode);
      wrap.appendChild(node);
      parent.appendChild(wrap);
      fields[name] = { input: node };
      return node;
    }

    var set = make("fieldset");
    set.appendChild(make("legend", "", title));
    var model = select(
      set,
      "model",
      "How the share works",
      [
        ["flat", "One flat rate"],
        ["tiered", "Tiers by revenue"],
      ],
      defaults.model,
    );

    var flatBox = make("div");
    field(flatBox, "rate", "Partner's share of net revenue (%)", String(defaults.rate));
    set.appendChild(flatBox);

    var tierBox = make("div");
    var tierList = make("div", "tiers");
    var tierError = make("p", "error");
    tierError.setAttribute("role", "alert");
    tierError.hidden = true;
    var addTier = make("button", "button", "Add a tier");
    addTier.type = "button";
    tierBox.appendChild(make("p", "tier-title", "Tiers, by net revenue per month"));
    tierBox.appendChild(tierList);
    tierBox.appendChild(tierError);
    tierBox.appendChild(addTier);
    var tierMode = select(
      tierBox,
      "tierMode",
      "How tiers apply",
      [
        ["marginal", "Each rate applies only to revenue inside its tier"],
        ["whole", "The reached tier's rate applies to all revenue"],
      ],
      defaults.tierMode,
    );
    set.appendChild(tierBox);

    function tierInput(index, key, label) {
      var input = make("input");
      input.type = "text";
      input.inputMode = "decimal";
      input.autocomplete = "off";
      input.value = tiers[index][key];
      input.setAttribute("aria-label", label);
      input.addEventListener("input", function () {
        tiers[index][key] = input.value;
        onChange();
      });
      return input;
    }

    // Rows are rebuilt only when a tier is added or removed, so typing keeps focus.
    function drawTiers() {
      tierList.textContent = "";
      tiers.forEach(function (tier, index) {
        var last = index === tiers.length - 1;
        var row = make("div", "tier");
        if (last) {
          row.appendChild(make("span", "tier-label", tiers.length === 1 ? "All revenue" : "Above that"));
        } else {
          row.appendChild(make("span", "tier-label", "Up to $"));
          row.appendChild(tierInput(index, "upTo", "Tier " + (index + 1) + " upper limit in dollars"));
        }
        row.appendChild(make("span", "tier-label", "pays"));
        row.appendChild(tierInput(index, "rate", "Tier " + (index + 1) + " rate in percent"));
        row.appendChild(make("span", "tier-label", "%"));
        if (!last) {
          var remove = make("button", "button button-small", "Remove");
          remove.type = "button";
          remove.setAttribute("aria-label", "Remove tier " + (index + 1));
          remove.addEventListener("click", function () {
            tiers.splice(index, 1);
            drawTiers();
            onChange();
          });
          row.appendChild(remove);
        }
        tierList.appendChild(row);
      });
      addTier.hidden = tiers.length >= RevShare.MAX_TIERS;
    }

    addTier.addEventListener("click", function () {
      var before = tiers.length > 1 ? RevShare.parseAmount(tiers[tiers.length - 2].upTo) : 0;
      var limit = isNaN(before) || before <= 0 ? 10000 : before * 2;
      tiers.splice(tiers.length - 1, 0, { upTo: String(limit), rate: tiers[tiers.length - 1].rate });
      drawTiers();
      onChange();
    });

    field(set, "deductions", "Deductions before the split (%)", String(defaults.deductions), "Fees, refunds, and chargebacks taken off gross revenue first.");
    field(set, "guarantee", "Minimum guarantee per month ($)", defaults.guarantee ? String(defaults.guarantee) : "", "The least the partner is paid. Leave blank for none.");
    field(set, "cap", "Payout cap per month ($)", defaults.cap === null ? "" : String(defaults.cap), "The most the partner is paid. Leave blank for none.");
    field(set, "threshold", "Payout threshold ($)", defaults.threshold ? String(defaults.threshold) : "", "Payouts under this amount are held for a later month. Leave blank for none.");
    container.appendChild(set);

    function showModel() {
      flatBox.hidden = model.value !== "flat";
      tierBox.hidden = model.value !== "tiered";
    }
    model.addEventListener("change", function () {
      showModel();
      onChange();
    });
    tierMode.addEventListener("change", onChange);
    showModel();
    drawTiers();

    // Returns the deal if every field is valid, or null. Shows what is wrong.
    return function read() {
      var deal = {
        model: model.value,
        rate: readNumber(fields.rate.input, NaN),
        tierMode: tierMode.value,
        tiers: tiers.map(function (tier, index) {
          return {
            upTo: index === tiers.length - 1 ? null : RevShare.parseAmount(tier.upTo),
            rate: RevShare.parseAmount(tier.rate.trim().replace(/%$/, "")),
          };
        }),
        deductions: readNumber(fields.deductions.input, 0),
        guarantee: readNumber(fields.guarantee.input, 0),
        cap: readNumber(fields.cap.input, null),
        threshold: readNumber(fields.threshold.input, 0),
      };
      var check = RevShare.validateDeal(deal);
      ["rate", "deductions", "guarantee", "cap", "threshold"].forEach(function (name) {
        var hidden = name === "rate" && deal.model !== "flat";
        var message = hidden ? "" : check.errors[name];
        showError(fields[name].error, message);
        fields[name].input.setAttribute("aria-invalid", message ? "true" : "false");
      });
      showError(tierError, deal.model === "tiered" ? check.errors.tiers : "");
      return check.ok ? deal : null;
    };
  }

  var state = {
    current: null,
    proposed: null,
    gross: NaN,
    balance: 0,
    result: null,
    comparison: null,
    series: null,
    chartWidth: 0,
    file: null,
    previous: null,
    ledger: null,
    periods: null,
    run: null,
    runResult: null,
    runView: null,
    whatIf: null,
    applied: [],
    rateText: {},
    rateKey: null,
    batch: null,
    forecast: null,
    shown: PAGE,
    opener: null,
    withholding: 0,
  };

  var readCurrent = dealForm(
    byId("deal-current"),
    "current",
    "The deal",
    {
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
    },
    update,
  );
  var readProposed = dealForm(
    byId("deal-proposed"),
    "proposed",
    "The proposed deal",
    {
      model: "tiered",
      rate: 35,
      tierMode: "marginal",
      tiers: [
        { upTo: 25000, rate: 25 },
        { upTo: 75000, rate: 35 },
        { upTo: null, rate: 45 },
      ],
      deductions: 5,
      guarantee: 0,
      cap: null,
      threshold: 50,
    },
    update,
  );

  function tierName(band) {
    if (band.upTo === null) return band.from === 0 ? "All revenue" : "Above " + money(band.from);
    return money(band.from) + " to " + money(band.upTo);
  }

  function renderResult() {
    var result = state.result;
    byId("payout").textContent = money(result.payout);
    byId("net").textContent = money(result.net);
    byId("keep").textContent = money(result.keep);
    byId("effective").textContent = percent(result.effectiveRate);
    byId("paid").textContent = money(result.payable);
    byId("held").textContent = money(result.held);
    byId("carry").textContent = money(result.carry);

    var owed = result.balance + result.payout;
    var balanceNote = "";
    if (result.carry > 0) {
      balanceNote = money(owed) + " is under the " + money(state.current.threshold) + " payout threshold, so nothing is paid now.";
      if (result.balance > 0) {
        balanceNote = "This month's " + money(result.payout) + " plus " + money(result.balance) + " held from earlier months is " + money(owed) + ". That is under the " + money(state.current.threshold) + " payout threshold, so nothing is paid now.";
      }
    } else if (result.balance > 0) {
      balanceNote = "Paid now is this month's " + money(result.payout) + " plus " + money(result.balance) + " held from earlier months.";
    }
    byId("balance-note").textContent = balanceNote;
    byId("balance-note").hidden = balanceNote === "";

    var note = "";
    if (result.adjustment === "guarantee") {
      note = "The minimum guarantee raised this from " + money(result.share) + ".";
    } else if (result.adjustment === "cap") {
      note = "The cap lowered this from " + money(result.share) + ".";
    }
    if (result.keep < 0) note += (note ? " " : "") + "You pay out more than the net revenue this partner brought in.";
    byId("adjustment").textContent = note;
    byId("adjustment").hidden = note === "";

    var tiered = state.current.model === "tiered";
    byId("bands").hidden = !tiered;
    var body = byId("band-rows");
    body.textContent = "";
    if (tiered) {
      result.bands.forEach(function (band) {
        var row = make("tr");
        row.appendChild(make("td", "", tierName(band)));
        row.appendChild(make("td", "", percent(band.rate)));
        row.appendChild(make("td", "", money(band.revenue)));
        row.appendChild(make("td", "", money(band.share)));
        body.appendChild(row);
      });
    }
  }

  function breakEvenText(who, target, value) {
    if (value === null) {
      return who + ": no amount of revenue up to 100 times today's gets back to " + money(target) + " under the proposed deal.";
    }
    if (value <= state.gross) {
      return who + ": already at or above today's " + money(target) + " at current revenue.";
    }
    var growth = state.gross === 0 ? "" : " (" + percent((value / state.gross - 1) * 100) + " growth)";
    return who + ": gross revenue needs to reach " + money(value) + " a month" + growth + " to match today's " + money(target) + ".";
  }

  function renderComparison() {
    var comparison = state.comparison;
    var rows = [
      ["Partner payout", comparison.current.payout, comparison.proposed.payout, money, signedMoney],
      ["You keep", comparison.current.keep, comparison.proposed.keep, money, signedMoney],
      [
        "Effective rate on gross",
        comparison.current.effectiveRate,
        comparison.proposed.effectiveRate,
        percent,
        function (value) {
          return (value > 0 ? "+" : "") + (Math.round(value * 10) / 10) + " pts";
        },
      ],
    ];
    var body = byId("compare-rows");
    body.textContent = "";
    rows.forEach(function (item) {
      var row = make("tr");
      row.appendChild(make("td", "", item[0]));
      row.appendChild(make("td", "", item[3](item[1])));
      row.appendChild(make("td", "", item[3](item[2])));
      row.appendChild(make("td", "", item[4](item[2] - item[1])));
      body.appendChild(row);
    });
    var yearRow = make("tr");
    yearRow.appendChild(make("td", "", "You keep, per year"));
    yearRow.appendChild(make("td", "", money(comparison.current.keep * 12)));
    yearRow.appendChild(make("td", "", money(comparison.proposed.keep * 12)));
    yearRow.appendChild(make("td", "", signedMoney(comparison.keepChange * 12)));
    body.appendChild(yearRow);

    byId("break-you").textContent = breakEvenText("For you to keep the same", comparison.current.keep, comparison.youBreakEven);
    byId("break-partner").textContent = breakEvenText(
      "For the partner to earn the same",
      comparison.current.payout,
      comparison.partnerBreakEven,
    );
  }

  function comparing() {
    return byId("compare-on").checked;
  }

  // Section 3: the chart of payout and what you keep across revenue.
  var MARK_NAMES = {
    entered: ["Entered", "Revenue you entered"],
    tier: ["Tier", "Tier boundary"],
    "guarantee-end": ["Guarantee ends", "The guarantee stops setting the payout"],
    "guarantee-start": ["Guarantee starts", "The guarantee starts setting the payout"],
    "cap-start": ["Cap starts", "The cap starts setting the payout"],
    "cap-end": ["Cap ends", "The cap stops setting the payout"],
  };
  var LINES = [
    { key: "payout", proposed: false, className: "chart-line chart-payout", label: "Partner payout" },
    { key: "keep", proposed: false, className: "chart-line chart-keep", label: "You keep" },
    { key: "payout", proposed: true, className: "chart-line chart-payout chart-proposed", label: "Partner payout, proposed deal" },
    { key: "keep", proposed: true, className: "chart-line chart-keep chart-proposed", label: "You keep, proposed deal" },
  ];

  // A round step that cuts the span into about the wanted number of parts.
  function roundStep(span, parts) {
    var raw = span / parts;
    var power = Math.pow(10, Math.floor(Math.log(raw) / Math.LN10));
    var unit = raw / power;
    return (unit <= 1 ? 1 : unit <= 2 ? 2 : unit <= 5 ? 5 : 10) * power;
  }

  // Every marked point of both deals, in rising order of revenue.
  function chartMarks() {
    var marks = state.series.current.marks.map(function (mark) {
      return { mark: mark, proposed: false };
    });
    if (state.series.proposed) {
      state.series.proposed.marks.forEach(function (mark) {
        if (mark.kind !== "entered") marks.push({ mark: mark, proposed: true });
      });
    }
    marks.sort(function (a, b) {
      return a.mark.gross - b.mark.gross;
    });
    return marks;
  }

  function drawChart() {
    var box = byId("chart");
    var series = state.series;
    if (!series) return;
    var width = Math.max(220, Math.floor(box.clientWidth) || 640);
    state.chartWidth = width;
    var wide = width >= 600;
    var height = wide ? 340 : 260;
    var shown = LINES.filter(function (line) {
      return !line.proposed || series.proposed;
    });
    var marks = chartMarks();

    // Mark labels sit in rows above the plot. A label moves down a row when
    // it would run into the one before it. Narrow charts show numbers only.
    // The numbers match the list of marked points under the chart.
    var left = 52;
    var right = 14;
    var plotWidth = width - left - right;
    var max = series.current.max;
    function x(value) {
      return left + (value / max) * plotWidth;
    }
    var rowEnds = [];
    var labels = marks.map(function (item, index) {
      var name = MARK_NAMES[item.mark.kind][0];
      if (item.proposed) name = "Proposed " + name.toLowerCase();
      var text = wide ? index + 1 + ". " + name : String(index + 1);
      var half = (text.length * 6.2) / 2 + 4;
      var center = Math.min(width - right - half, Math.max(left + half, x(item.mark.gross)));
      var row = 0;
      while (rowEnds[row] !== undefined && rowEnds[row] > center - half) row++;
      rowEnds[row] = center + half;
      return { text: text, center: center, row: row };
    });
    var top = 12 + Math.max(1, rowEnds.length) * 14;
    var bottom = height - 28;

    var low = 0;
    var high = 0;
    shown.forEach(function (line) {
      (line.proposed ? series.proposed : series.current).points.forEach(function (point) {
        low = Math.min(low, point[line.key]);
        high = Math.max(high, point[line.key]);
      });
    });
    if (high === low) high = low + 1;
    var step = roundStep(high - low, wide ? 5 : 4);
    low = Math.floor(low / step) * step;
    high = Math.ceil(high / step) * step;
    function y(value) {
      return bottom - ((value - low) / (high - low)) * (bottom - top);
    }
    function place(value) {
      return Math.round(value * 10) / 10;
    }

    var entered = series.current.marks.filter(function (mark) {
      return mark.kind === "entered";
    })[0];
    var chart = svg("svg", { width: width, height: height, viewBox: "0 0 " + width + " " + height, role: "img", "aria-labelledby": "chart-name chart-text" });
    var name = svg("title", { id: "chart-name" }, "Partner payout and what you keep, by gross revenue per month");
    var text = "Gross revenue runs from " + money(0) + " to " + money(max) + ".";
    if (entered) {
      text += " At " + money(entered.gross) + " the partner payout is " + money(entered.payout) + " and you keep " + money(entered.keep) + ".";
    }
    text += " The marked points and a table of the same numbers follow the chart.";
    chart.appendChild(name);
    chart.appendChild(svg("desc", { id: "chart-text" }, text));

    for (var tick = low; tick <= high + step / 2; tick += step) {
      chart.appendChild(svg("line", { class: tick === 0 ? "chart-zero" : "chart-grid", x1: left, x2: width - right, y1: place(y(tick)), y2: place(y(tick)) }));
      chart.appendChild(svg("text", { class: "chart-tick", x: left - 6, y: place(y(tick) + 4), "text-anchor": "end" }, compact.format(RevShare.tidyZero(tick, 2))));
    }
    var parts = wide ? 4 : 2;
    for (var part = 0; part <= parts; part++) {
      var at = (max * part) / parts;
      var anchor = part === 0 ? "start" : part === parts ? "end" : "middle";
      chart.appendChild(svg("text", { class: "chart-tick", x: place(x(at)), y: height - 8, "text-anchor": anchor }, compact.format(at)));
    }

    marks.forEach(function (item, index) {
      var label = labels[index];
      var markX = place(x(item.mark.gross));
      var labelY = 12 + label.row * 14;
      chart.appendChild(svg("line", { class: item.mark.kind === "entered" ? "chart-mark chart-mark-entered" : "chart-mark", x1: markX, x2: markX, y1: top - 4, y2: bottom }));
      chart.appendChild(svg("text", { class: "chart-label", x: place(label.center), y: labelY, "text-anchor": "middle" }, label.text));
    });

    shown.forEach(function (line) {
      var points = (line.proposed ? series.proposed : series.current).points;
      var path = points
        .map(function (point, index) {
          return (index === 0 ? "M" : "L") + place(x(point.gross)) + " " + place(y(point[line.key]));
        })
        .join(" ");
      chart.appendChild(svg("path", { class: line.className, d: path }));
    });

    // A dot on the payout line at each marked point, and on both lines at the
    // revenue entered.
    marks.forEach(function (item) {
      chart.appendChild(svg("circle", { class: "chart-point", cx: place(x(item.mark.gross)), cy: place(y(item.mark.payout)), r: 3.5 }));
      if (item.mark.kind === "entered") {
        chart.appendChild(svg("circle", { class: "chart-point", cx: place(x(item.mark.gross)), cy: place(y(item.mark.keep)), r: 3.5 }));
      }
    });

    box.textContent = "";
    box.appendChild(chart);
  }

  function renderChart() {
    var series = state.series;
    var shown = LINES.filter(function (line) {
      return !line.proposed || series.proposed;
    });
    drawChart();

    var legend = byId("chart-legend");
    legend.textContent = "";
    shown.forEach(function (line) {
      var item = make("li");
      var sample = svg("svg", { width: 44, height: 10, viewBox: "0 0 44 10", "aria-hidden": "true" });
      sample.appendChild(svg("path", { class: line.className, d: "M2 5 L42 5" }));
      item.appendChild(sample);
      item.appendChild(make("span", "", line.label));
      legend.appendChild(item);
    });

    var list = byId("chart-marks");
    list.textContent = "";
    chartMarks().forEach(function (item) {
      var mark = item.mark;
      var text = MARK_NAMES[mark.kind][1] + (item.proposed ? ", proposed deal" : "") + ": " + money(mark.gross) + " gross revenue.";
      text += " Payout " + money(mark.payout) + ", you keep " + money(mark.keep) + (item.proposed ? " under the proposed deal." : ".");
      list.appendChild(make("li", "", text));
    });

    var head = byId("chart-head");
    head.textContent = "";
    var titles = ["Gross revenue", "Partner payout", "You keep"];
    if (series.proposed) titles.push("Proposed payout", "Proposed, you keep");
    titles.forEach(function (title) {
      head.appendChild(make("th", "", title));
    });
    var body = byId("chart-rows");
    body.textContent = "";
    series.current.samples.forEach(function (sample, index) {
      var row = make("tr");
      row.appendChild(make("td", "", money(sample.gross)));
      row.appendChild(make("td", "", money(sample.payout)));
      row.appendChild(make("td", "", money(sample.keep)));
      if (series.proposed) {
        row.appendChild(make("td", "", money(series.proposed.samples[index].payout)));
        row.appendChild(make("td", "", money(series.proposed.samples[index].keep)));
      }
      body.appendChild(row);
    });
  }

  // Recalculates everything from the form. Results that no longer match the
  // form are dimmed until the inputs are valid again.
  function update() {
    var gross = RevShare.parseAmount(byId("gross").value);
    var grossError = "";
    if (isNaN(gross)) grossError = "Enter the partner's gross revenue as a number.";
    else if (gross < 0) grossError = "Gross revenue cannot be negative.";
    else if (gross > RevShare.MAX_MONEY) grossError = "Gross revenue is too large.";
    showError(byId("gross-error"), grossError);
    byId("gross").setAttribute("aria-invalid", grossError ? "true" : "false");

    var balance = readNumber(byId("balance"), 0);
    var balanceError = "";
    if (isNaN(balance)) balanceError = "Enter the held balance as a number.";
    else if (balance < 0) balanceError = "The held balance cannot be negative.";
    else if (balance > RevShare.MAX_MONEY) balanceError = "The held balance is too large.";
    showError(byId("balance-error"), balanceError);
    byId("balance").setAttribute("aria-invalid", balanceError ? "true" : "false");

    state.gross = gross;
    state.balance = balance;
    state.current = readCurrent();
    var valid = !grossError && !balanceError && state.current !== null;
    byId("results").classList.toggle("stale", !valid);
    byId("copy").disabled = !valid;
    byId("copy-markdown").disabled = !valid;
    state.result = valid ? RevShare.calculate(state.current, gross, balance) : null;
    if (valid) renderResult();

    byId("compare").hidden = !comparing();
    state.proposed = comparing() ? readProposed() : null;
    var canCompare = valid && state.proposed !== null;
    byId("compare-results").classList.toggle("stale", comparing() && !canCompare);
    state.comparison = canCompare ? RevShare.compare(state.current, state.proposed, gross) : null;
    if (canCompare) renderComparison();

    byId("sensitivity").classList.toggle("stale", !valid);
    if (valid) {
      state.series = {
        current: RevShare.sensitivity(state.current, gross),
        proposed: canCompare ? RevShare.sensitivity(state.proposed, gross) : null,
      };
      renderChart();
    }

    renderBatch();
  }

  function summary() {
    var result = state.result;
    var deal = state.current;
    var lines = ["Rev share deal, per month"];
    lines.push("Gross revenue: " + money(result.gross));
    if (deal.deductions > 0) lines.push("Deductions: " + percent(deal.deductions) + " (" + money(result.deducted) + ")");
    lines.push("Net revenue: " + money(result.net));
    if (deal.model === "flat") {
      lines.push("Share: " + percent(deal.rate) + " of net revenue");
    } else {
      lines.push(
        "Share: tiers, " + (deal.tierMode === "marginal" ? "each rate on the revenue inside its tier" : "reached tier's rate on all revenue"),
      );
      result.bands.forEach(function (band) {
        lines.push("  " + tierName(band) + " at " + percent(band.rate));
      });
    }
    if (deal.guarantee > 0) lines.push("Minimum guarantee: " + money(deal.guarantee));
    if (deal.cap !== null) lines.push("Cap: " + money(deal.cap));
    if (deal.threshold > 0) lines.push("Payout threshold: " + money(deal.threshold));
    lines.push("Partner payout: " + money(result.payout) + " (" + percent(result.effectiveRate) + " of gross)");
    if (result.balance > 0) lines.push("Balance held from earlier months: " + money(result.balance));
    lines.push("Paid now: " + money(result.payable));
    if (result.carry > 0) lines.push("Held, under the threshold. Balance to carry forward: " + money(result.carry));
    lines.push("You keep: " + money(result.keep));
    if (state.comparison) {
      var comparison = state.comparison;
      lines.push("");
      lines.push("Proposed deal at the same revenue");
      lines.push("Partner payout: " + money(comparison.proposed.payout) + " (" + signedMoney(comparison.payoutChange) + ")");
      lines.push("You keep: " + money(comparison.proposed.keep) + " (" + signedMoney(comparison.keepChange) + ")");
      lines.push(byId("break-you").textContent);
      lines.push(byId("break-partner").textContent);
    }
    lines.push("");
    lines.push("An estimate from the Rev Share and Payout Calculator. Not accounting or tax advice.");
    return lines.join("\n");
  }

  byId("copy").addEventListener("click", function () {
    if (!state.result) return;
    var status = byId("copy-status");
    var done = function (message) {
      status.textContent = message;
      setTimeout(function () {
        status.textContent = "";
      }, 3000);
    };
    if (!navigator.clipboard) return done("Copying is not available in this browser.");
    navigator.clipboard.writeText(summary()).then(
      function () {
        done("Copied.");
      },
      function () {
        done("Copy was blocked by the browser.");
      },
    );
  });

  // Section 4: payouts for every partner in a file.
  // skip, when given, lists patterns for headers that must not be picked.
  function guess(headers, patterns, skip) {
    for (var p = 0; p < patterns.length; p++) {
      for (var i = 0; i < headers.length; i++) {
        var header = headers[i].trim();
        var skipped = (skip || []).some(function (pattern) {
          return pattern.test(header);
        });
        if (!skipped && patterns[p].test(header)) return i;
      }
    }
    return -1;
  }

  // Reads CSV text into a file the page can use, or shows what is wrong.
  function readText(text, fileName, errorNode, statusNode) {
    var parsed = Csv.parse(text, { maxRows: MAX_ROWS });
    if (!parsed.ok) {
      showError(errorNode, parsed.message);
      statusNode.textContent = "";
      return null;
    }
    showError(errorNode, "");
    statusNode.textContent = fileName + ": " + count.format(parsed.rows.length) + " rows.";
    return { name: fileName, headers: parsed.headers, rows: parsed.rows, truncated: parsed.truncated };
  }

  // Fills a column picker. firstLabel, when given, is a first choice that
  // stands for no column.
  function fillSelect(id, headers, value, firstLabel) {
    var node = byId(id);
    node.textContent = "";
    if (firstLabel) {
      var none = make("option", "", firstLabel);
      none.value = "-1";
      node.appendChild(none);
    }
    headers.forEach(function (header, index) {
      var option = make("option", "", header);
      option.value = String(index);
      node.appendChild(option);
    });
    node.value = String(value);
  }

  function loadText(text, fileName) {
    var file = readText(text, fileName, byId("file-error"), byId("file-status"));
    if (!file) {
      byId("batch").hidden = true;
      state.file = null;
      return;
    }
    state.file = file;
    // A new file starts from its own terms. Nothing applied before is kept.
    state.applied = [];
    var partnerGuess = guess(file.headers, PARTNER_PATTERNS, PARTNER_SKIP);
    // Next period's revenue is never taken for this period's.
    var revenueGuess = guess(file.headers, REVENUE_PATTERNS, NEXT_COLUMN.patterns);
    fillSelect("col-partner", file.headers, partnerGuess === -1 ? 0 : partnerGuess);
    fillSelect("col-revenue", file.headers, revenueGuess === -1 ? file.headers.length - 1 : revenueGuess);
    FILE_COLUMNS.concat(EXTRA_COLUMNS).forEach(function (column) {
      fillSelect(column.id, file.headers, guess(file.headers, column.patterns, column.skip), "Not in the file");
    });
    byId("row-mode").value = "each";
    state.shown = PAGE;
    byId("batch").hidden = false;
    renderBatch();
  }

  // Last period's file, for the comparison. Its partner, revenue, and payout
  // columns can be changed. Its other columns are picked by their headers.
  function loadPrevious(text, fileName) {
    var file = readText(text, fileName, byId("previous-error"), byId("previous-status"));
    if (!file) return;
    var partnerGuess = guess(file.headers, PARTNER_PATTERNS, PARTNER_SKIP);
    var revenueGuess = guess(file.headers, REVENUE_PATTERNS);
    fillSelect("prev-partner", file.headers, partnerGuess === -1 ? 0 : partnerGuess);
    fillSelect("prev-revenue", file.headers, revenueGuess === -1 ? file.headers.length - 1 : revenueGuess);
    fillSelect("prev-payout", file.headers, guess(file.headers, [/^payout$/i]), "Work it out with the deal on the page");
    fillSelect("prev-id", file.headers, guess(file.headers, ID_COLUMN.patterns), "Not in the file");
    file.adjust = guess(file.headers, ADJUST_COLUMN.patterns);
    file.currency = guess(file.headers, CURRENCY_COLUMN.patterns);
    file.terms = FILE_COLUMNS.map(function (column) {
      return { name: column.name, index: guess(file.headers, column.patterns, column.skip) };
    }).filter(function (column) {
      return column.index !== -1;
    });
    state.previous = file;
    renderBatch();
  }

  // A file with several periods. Its partner, period, and revenue columns can
  // be changed. Its other columns are picked by their headers.
  function loadRun(text, fileName) {
    var file = readText(text, fileName, byId("run-error"), byId("run-status"));
    if (!file) return;
    var partnerGuess = guess(file.headers, PARTNER_PATTERNS, PARTNER_SKIP);
    var revenueGuess = guess(file.headers, REVENUE_PATTERNS, NEXT_COLUMN.patterns);
    fillSelect("run-partner", file.headers, partnerGuess === -1 ? 0 : partnerGuess);
    fillSelect("run-period", file.headers, guess(file.headers, PERIOD_PATTERNS), "Choose the period column");
    fillSelect("run-revenue", file.headers, revenueGuess === -1 ? file.headers.length - 1 : revenueGuess);
    fillSelect("run-id", file.headers, guess(file.headers, ID_COLUMN.patterns), "Not in the file");
    file.adjust = guess(file.headers, ADJUST_COLUMN.patterns);
    file.currency = guess(file.headers, CURRENCY_COLUMN.patterns);
    file.terms = FILE_COLUMNS.concat([HOLD_COLUMN, ADVANCE_COLUMN, RECOUP_COLUMN])
      .map(function (column) {
        return { name: column.name, index: guess(file.headers, column.patterns, column.skip) };
      })
      .filter(function (column) {
        return column.index !== -1;
      });
    state.run = file;
    renderBatch();
  }

  function clearRun() {
    state.run = null;
    showError(byId("run-error"), "");
    byId("run-status").textContent = "";
    renderBatch();
    byId("run-sample").focus();
  }

  // The rows of the periods file as the math wants them, or null when no
  // period column is chosen yet.
  function runRows(file) {
    var period = Number(byId("run-period").value);
    if (period === -1) return null;
    var rows = fileRows(file, {
      partner: Number(byId("run-partner").value),
      revenue: Number(byId("run-revenue").value),
      id: Number(byId("run-id").value),
      adjust: file.adjust,
      currency: file.currency,
      terms: file.terms,
    });
    rows.forEach(function (item, index) {
      item.period = file.rows[index][period];
    });
    return rows;
  }

  // An adjustments file: a partner, an amount, and a reason on each line.
  function loadLedger(text, fileName) {
    var file = readText(text, fileName, byId("ledger-error"), byId("ledger-status"));
    if (!file) return;
    var partnerGuess = guess(file.headers, PARTNER_PATTERNS, PARTNER_SKIP);
    var amountGuess = guess(file.headers, LEDGER_AMOUNT_PATTERNS);
    fillSelect("ledger-id", file.headers, guess(file.headers, ID_COLUMN.patterns), "Not in the file");
    fillSelect("ledger-partner", file.headers, partnerGuess === -1 ? 0 : partnerGuess);
    fillSelect("ledger-amount", file.headers, amountGuess === -1 ? file.headers.length - 1 : amountGuess);
    fillSelect("ledger-note", file.headers, guess(file.headers, LEDGER_NOTE_PATTERNS), "Not in the file");
    state.ledger = file;
    state.shown = PAGE;
    renderBatch();
  }

  function clearLedger() {
    state.ledger = null;
    showError(byId("ledger-error"), "");
    byId("ledger-status").textContent = "";
    renderBatch();
    byId("ledger-sample").focus();
  }

  // The lines of the adjustments file as the math wants them.
  function ledgerEntries(file) {
    var partner = Number(byId("ledger-partner").value);
    var amount = Number(byId("ledger-amount").value);
    var note = Number(byId("ledger-note").value);
    var id = Number(byId("ledger-id").value);
    return file.rows.map(function (row) {
      var entry = { partner: row[partner], amount: RevShare.parseAmount(row[amount]), note: note === -1 ? "" : row[note] };
      if (id !== -1) entry.id = row[id];
      return entry;
    });
  }

  // Shows what the adjustments file did. report is null when there is none.
  function renderLedger(report) {
    byId("ledger").hidden = !report;
    byId("ledger-clear").hidden = !state.ledger;
    if (!report) return;
    var left = report.problems.length;
    byId("ledger-applied").textContent = count.format(report.applied);
    byId("ledger-added").textContent = money(report.added);
    byId("ledger-taken").textContent = money(report.taken);
    byId("ledger-left").textContent = count.format(left);
    var notes = [plural(report.applied, "line") + " of " + count.format(report.lines) + (report.applied === 1 ? " was" : " were") + " applied to " + plural(report.partners, "payout") + ", a net " + signedMoney(report.net) + "."];
    if (report.unmatched > 0) {
      notes.push(plural(report.unmatched, "line") + ", " + signedMoney(report.unmatchedTotal) + " in all, " + (report.unmatched === 1 ? "names" : "name") + " a partner that is not in the partner file.");
    }
    if (report.ambiguous > 0) {
      notes.push(plural(report.ambiguous, "line") + ", " + signedMoney(report.ambiguousTotal) + " in all, " + (report.ambiguous === 1 ? "has" : "have") + " no partner ID and a name that more than one partner ID has. Give " + (report.ambiguous === 1 ? "it" : "each") + " a partner ID.");
    }
    if (report.mixed > 0) {
      notes.push(plural(report.mixed, "line") + ", " + signedMoney(report.mixedTotal) + " in all, " + (report.mixed === 1 ? "has" : "have") + " no partner ID and a name that a partner with an ID and a partner without one both have. Give that partner an ID too, and " + (report.mixed === 1 ? "the line" : "each line") + " a partner ID.");
    }
    if (report.skipped > 0) notes.push(plural(report.skipped, "line") + (report.skipped === 1 ? " names" : " name") + " a partner that was skipped in the partner file.");
    if (report.bad > 0) notes.push(plural(report.bad, "line") + " could not be read.");
    if (left > 0) notes.push("None of these changed a payout.");
    if (state.ledger.truncated) notes.push("Only the first " + count.format(MAX_ROWS) + " lines were read.");
    byId("ledger-note-text").textContent = notes.join(" ");
    var list = byId("ledger-problem-rows");
    list.textContent = "";
    report.problems.slice(0, MAX_PROBLEMS).forEach(function (problem) {
      var text = "Line " + count.format(problem.index + 2) + ", " + (String(problem.partner || "").trim() || "no name");
      if (problem.reason === "no partner in the partner file has this ID") text += ", with an ID";
      if (problem.amount !== 0) text += ", " + signedMoney(problem.amount);
      list.appendChild(make("li", "", text + ": " + problem.reason + "."));
    });
    byId("ledger-problems").hidden = left === 0;
    byId("ledger-problem-more").hidden = left <= MAX_PROBLEMS;
    byId("ledger-problem-more").textContent = "And " + plural(left - MAX_PROBLEMS, "more line") + ".";
  }

  // Shows how much of the total payout the largest partners get.
  function renderConcentration(rows) {
    var result = RevShare.concentration(rows);
    var box = byId("concentration");
    box.hidden = result.partners < 2;
    if (result.partners < 2) return;
    function share(number) {
      var found = null;
      result.top.forEach(function (entry) {
        if (entry.count === number) found = entry;
      });
      return found;
    }
    byId("concentration-1").textContent = percent(result.largest.share);
    [3, 5].forEach(function (number) {
      var entry = share(number);
      byId("concentration-" + number + "-box").hidden = !entry || result.partners <= number;
      if (entry) byId("concentration-" + number).textContent = percent(entry.share);
    });
    byId("concentration-half").textContent = count.format(result.half) + " of " + count.format(result.partners);
    byId("concentration-note").textContent =
      (String(result.largest.partner || "").trim() || "A partner with no name") +
      " gets " + money(result.largest.payout) + ", " + percent(result.largest.share) + " of the " + money(result.total) + " in payouts above zero. " +
      "The largest " + plural(result.half, "partner") + (result.half === 1 ? " gets" : " get") + " at least half of it. " +
      "Rows with the same partner name, or the same partner ID when the file has one, count as one partner. A payout of zero or below is left out.";
  }

  function clearPrevious() {
    state.previous = null;
    showError(byId("previous-error"), "");
    byId("previous-status").textContent = "";
    renderBatch();
    byId("previous-sample").focus();
  }

  // Reads a chosen file as text and hands it to load. Both file pickers come
  // through here, so both get the same size limit.
  function loadFile(file, load, errorNode, statusNode) {
    if (!file) return;
    if (file.size > MAX_BYTES) {
      showError(errorNode, "That file is over 20 MB. Export fewer columns or split it, then try again.");
      return;
    }
    statusNode.textContent = "Reading " + file.name + "...";
    var reader = new FileReader();
    reader.onload = function () {
      load(String(reader.result), file.name);
    };
    reader.onerror = function () {
      showError(errorNode, "That file could not be read.");
      statusNode.textContent = "";
    };
    reader.readAsText(file);
  }

  // The rows of a file as the math wants them. columns holds the index of
  // each column, -1 for one that is not in the file.
  function fileRows(file, columns) {
    return file.rows.map(function (row) {
      var item = { partner: row[columns.partner], gross: RevShare.parseAmount(row[columns.revenue]) };
      if (columns.id >= 0) item.id = row[columns.id];
      if (columns.adjust !== -1) {
        var cell = String(row[columns.adjust]).trim();
        item.adjust = cell === "" ? 0 : RevShare.parseAmount(cell);
      }
      if (columns.currency !== -1) item.currency = row[columns.currency];
      if (columns.growth >= 0) item.growth = row[columns.growth];
      if (columns.next >= 0) item.next = row[columns.next];
      if (columns.terms.length > 0) {
        item.terms = {};
        columns.terms.forEach(function (column) {
          item.terms[column.name] = row[column.index];
        });
      }
      return item;
    });
  }

  // The reporting currency code as typed, or "" when it is not usable.
  function reportingCode() {
    var read = RevShare.readCurrency(byId("reporting").value);
    showError(byId("reporting-error"), read.error ? "Enter a three-letter code, or leave this blank if every currency needs a rate." : "");
    byId("reporting").setAttribute("aria-invalid", read.error ? "true" : "false");
    return read.code || "";
  }

  // Shows one rate field per currency code and returns the usable rates as
  // { code: rate }. The fields are rebuilt only when the codes change, so
  // typing keeps focus. A rate comes from what is typed here and nowhere else.
  function readRates(codes) {
    var shown = codes.slice(0, MAX_CODES);
    var box = byId("rate-rows");
    var key = shown.join(",");
    if (key !== state.rateKey) {
      state.rateKey = key;
      box.textContent = "";
      shown.forEach(function (code) {
        var wrap = make("div", "field");
        var label = make("label", "", "What 1 " + code + " is worth in the reporting currency");
        label.htmlFor = "rate-" + code;
        var input = make("input");
        input.id = "rate-" + code;
        input.type = "text";
        input.inputMode = "decimal";
        input.autocomplete = "off";
        input.value = state.rateText[code] || "";
        input.addEventListener("input", function () {
          state.rateText[code] = input.value;
          state.shown = PAGE;
          renderBatch();
        });
        var error = make("p", "error");
        error.id = "rate-" + code + "-error";
        error.setAttribute("role", "alert");
        error.hidden = true;
        wrap.appendChild(label);
        wrap.appendChild(input);
        wrap.appendChild(error);
        box.appendChild(wrap);
      });
    }
    var rates = {};
    var missing = 0;
    shown.forEach(function (code) {
      var text = (state.rateText[code] || "").trim();
      var rate = RevShare.parseAmount(text);
      var message = "";
      if (text === "") missing++;
      else if (isNaN(rate) || rate <= 0) message = "Enter a rate above zero, such as 1.08.";
      else if (rate > RevShare.MAX_RATE) message = "That rate is too large.";
      else rates[code] = rate;
      showError(byId("rate-" + code + "-error"), message);
      byId("rate-" + code).setAttribute("aria-invalid", message ? "true" : "false");
    });
    var notes = [];
    if (codes.length === 0) notes.push("No row needs a rate.");
    if (missing === 1) notes.push("1 currency has no rate yet. Rows in it are skipped until you type one.");
    if (missing > 1) notes.push(count.format(missing) + " currencies have no rate yet. Rows in them are skipped until you type one.");
    if (codes.length > MAX_CODES) notes.push("The file has " + count.format(codes.length) + " currency codes. Only the first " + MAX_CODES + " get a rate field.");
    byId("rates-note").textContent = notes.join(" ");
    byId("rates-note").hidden = notes.length === 0;
    return rates;
  }

  // The Markdown summaries. summary.js builds the text and escapes every
  // value. The page's own formatters are passed in, so the figures read the
  // same as on the page.
  function markdownFormat() {
    return {
      money: money,
      percent: percent,
      count: function (number) {
        return count.format(number);
      },
      terms: termsText,
      status: status,
      basis: basisText,
      names: namesText,
    };
  }

  // Puts the Markdown on the clipboard. When the browser has no clipboard, or
  // refuses, the text is shown in a read-only box, selected, to copy by hand.
  function copyMarkdown(text, statusId, boxId) {
    var note = byId(statusId);
    var box = byId(boxId);
    var area = byId(boxId + "-text");
    box.hidden = true;
    area.value = "";
    function done() {
      note.textContent = "Copied. The Markdown summary is on the clipboard.";
    }
    function fallback() {
      area.value = text;
      box.hidden = false;
      note.textContent = "Not copied. The clipboard is not available, so the summary is in the box below.";
      try {
        area.focus();
        area.select();
      } catch (error) {}
    }
    if (navigator.clipboard && navigator.clipboard.writeText) {
      try {
        navigator.clipboard.writeText(text).then(done, fallback);
      } catch (error) {
        fallback();
      }
    } else fallback();
  }

  byId("copy-markdown").addEventListener("click", function () {
    if (!state.result) return;
    var text = window.RevShareSummary.dealMarkdown(
      { deal: state.current, result: state.result, proposed: state.comparison ? state.proposed : null, comparison: state.comparison },
      markdownFormat(),
    );
    copyMarkdown(text, "copy-markdown-status", "copy-markdown-box");
  });

  byId("batch-markdown").addEventListener("click", function () {
    if (!state.batch || !state.file) return;
    var rate = state.withholding;
    var text = window.RevShareSummary.batchMarkdown(
      {
        deal: rate > 0 ? Object.assign({}, state.current, { withholding: rate }) : state.current,
        batch: state.batch.current,
        fileName: state.file.name,
        ledger: state.batch.ledger,
        forecast: state.forecast,
        applied: state.applied.length > 0 ? appliedWords() : "",
        whatIf: state.whatIf ? { result: state.whatIf.result, words: state.whatIf.words } : null,
        run: state.runResult ? { result: state.runResult, fileName: state.run.name } : null,
        ownId: state.batch.ownId,
        showAdvance: state.batch.showAdvance,
      },
      markdownFormat(),
    );
    copyMarkdown(text, "batch-markdown-status", "batch-markdown-box");
  });

  function status(result) {
    if (result.carry < 0) return "Not paid, negative balance carried";
    if (result.onHold) return "Held, payment on hold";
    if (result.carry > 0) return "Held, under threshold";
    if (result.payable === 0) return result.recouped > 0 ? "Nothing to pay, recouped against the advance" : "Nothing to pay";
    var text = "Pay";
    if (result.adjustment === "guarantee") text = "Pay, at the guarantee";
    if (result.adjustment === "cap") text = "Pay, at the cap";
    if (result.balance > 0) text += ", with the held balance";
    if (result.balance < 0) text += ", less the negative balance";
    if (result.clawback < 0 || result.adjust < 0) text += ", after a clawback";
    if (result.recouped > 0) text += ", less advance recoupment";
    if (result.withheld > 0) text += ", less withholding";
    return text;
  }

  // What a partner's revenue was in the currency it came in, as short text.
  function originalText(item) {
    var foreign = item.currencies.filter(function (entry) {
      return entry.code !== "";
    });
    if (foreign.length === 0) return "";
    if (item.currencies.length > 1) return "Mixed";
    return codeMoney(foreign[0].code, foreign[0].gross);
  }

  // Tiers as short text, in the order a partner file writes them.
  function tiersText(deal) {
    var parts = deal.tiers.map(function (tier) {
      return percent(tier.rate) + (tier.upTo === null ? " above" : " to " + money(tier.upTo));
    });
    return "Tiers " + parts.join("; ") + " (" + deal.tierMode + ")";
  }

  // The terms one partner got, as short text.
  function termsText(deal) {
    var parts = [deal.model === "flat" ? percent(deal.rate) + " share" : tiersText(deal)];
    if (deal.deductions > 0) parts.push(percent(deal.deductions) + " deductions");
    if (deal.guarantee > 0) parts.push(money(deal.guarantee) + " guarantee");
    if (deal.cap !== null) parts.push(money(deal.cap) + " cap");
    if (deal.threshold > 0) parts.push(money(deal.threshold) + " threshold");
    if (deal.withholding > 0) parts.push(percent(deal.withholding) + " withholding");
    return parts.join(", ");
  }

  // Which of a partner's terms came from the file, as short text.
  function fromFileText(names) {
    if (names.length === 0) return "None";
    var text = TERM_COLUMNS.filter(function (column) {
      return names.indexOf(column.name) !== -1;
    })
      .map(function (column) {
        return column.label;
      })
      .join(", ");
    return text.charAt(0).toUpperCase() + text.slice(1);
  }

  // The default withholding rate typed on the page, or NaN when it is not
  // usable. Blank means none.
  function readWithholding() {
    var rate = readNumber(byId("withholding"), 0);
    var message = "";
    if (isNaN(rate) || rate < 0 || rate > 100) message = "Enter a withholding rate between 0 and 100, or leave this blank for none.";
    showError(byId("withholding-error"), message);
    byId("withholding").setAttribute("aria-invalid", message ? "true" : "false");
    return message ? NaN : rate;
  }

  // The earlier names of a partner as one line of text.
  function namesText(names) {
    var list = names || [];
    var text = list.slice(0, MAX_NAMES_SHOWN).join("; ");
    if (list.length > MAX_NAMES_SHOWN) text += "; and " + plural(list.length - MAX_NAMES_SHOWN, "more name");
    return text;
  }

  // How one period's share was worked out, tier by tier, such as
  // "20% of $1,450 + 30% of $9,950 = $3,275". amount writes an amount.
  function shareWork(result, amount) {
    var used = result.bands.filter(function (band) {
      return band.revenue !== 0;
    });
    if (used.length === 0) used = [result.bands[0]];
    return (
      used
        .map(function (band) {
          return percent(band.rate) + " of " + amount(band.revenue);
        })
        .join(" + ") +
      " = " + amount(result.share)
    );
  }

  function renderBatch() {
    var file = state.file;
    state.batch = null;
    state.forecast = null;
    state.whatIf = null;
    state.runResult = null;
    if (!file) return;
    var withholding = readWithholding();
    var stale = state.current === null || isNaN(withholding);
    byId("batch").classList.toggle("stale", stale);
    byId("export").disabled = stale;
    byId("export-statements").disabled = stale;
    byId("export-periods").disabled = stale;
    byId("print-all").disabled = stale;
    byId("batch-markdown").disabled = stale;
    byId("export-whatif").disabled = stale;
    byId("whatif-apply").disabled = stale;
    byId("export-run").disabled = stale;
    if (stale) return;

    var fileColumns = FILE_COLUMNS.map(function (column) {
      return { name: column.name, index: Number(byId(column.id).value) };
    }).filter(function (column) {
      return column.index !== -1;
    });
    var ownTermCount = fileColumns.length;
    var holdColumn = Number(byId(HOLD_COLUMN.id).value);
    if (holdColumn !== -1) fileColumns = fileColumns.concat([{ name: HOLD_COLUMN.name, index: holdColumn }]);
    var ownAdvance = false;
    [ADVANCE_COLUMN, RECOUP_COLUMN].forEach(function (column) {
      var picked = Number(byId(column.id).value);
      if (picked === -1) return;
      fileColumns = fileColumns.concat([{ name: column.name, index: picked }]);
      ownAdvance = true;
    });
    // The page's deal with the default withholding rate. A rate in the file
    // takes its place for that partner.
    var pageDeal = withholding > 0 ? Object.assign({}, state.current, { withholding: withholding }) : state.current;
    state.withholding = withholding;
    var columns = {
      partner: Number(byId("col-partner").value),
      revenue: Number(byId("col-revenue").value),
      id: Number(byId(ID_COLUMN.id).value),
      adjust: Number(byId(ADJUST_COLUMN.id).value),
      currency: Number(byId(CURRENCY_COLUMN.id).value),
      growth: Number(byId(GROWTH_COLUMN.id).value),
      next: Number(byId(NEXT_COLUMN.id).value),
      terms: fileColumns,
    };
    var ownBalance = Number(byId(BALANCE_COLUMN.id).value) !== -1;
    var ownTerms = ownTermCount > (ownBalance ? 1 : 0);
    var ownCurrency = columns.currency !== -1;
    var rows = fileRows(file, columns);
    var combine = byId("row-mode").value === "combine";
    // The adjustments file adds its amounts to the rows before the math runs.
    var ledger = state.ledger ? RevShare.applyLedger(rows, ledgerEntries(state.ledger)) : null;
    if (ledger) rows = ledger.rows;

    // Last period's file, when its payouts are worked out here, goes through
    // the same math with the same rates.
    var previous = state.previous;
    var previousRows = null;
    if (previous && Number(byId("prev-payout").value) === -1) {
      previousRows = fileRows(previous, {
        partner: Number(byId("prev-partner").value),
        revenue: Number(byId("prev-revenue").value),
        id: Number(byId("prev-id").value),
        adjust: previous.adjust,
        currency: previous.currency,
        terms: previous.terms,
      });
    }
    // The file with several periods goes through the same math and rates too.
    var periodRows = state.run ? runRows(state.run) : null;
    var hasCurrency = ownCurrency || Boolean(previousRows && previous.currency !== -1) || Boolean(periodRows && state.run.currency !== -1);
    byId("rates").hidden = !hasCurrency;
    var reporting = hasCurrency ? reportingCode() : "";
    var rates = readRates(hasCurrency ? RevShare.currencyCodes(rows.concat(previousRows || [], periodRows || []), reporting) : []);
    // A what-if that was applied changes the terms of every payout the page
    // works out from here on.
    var options = { combine: combine, rates: rates, reporting: reporting, changes: state.applied };

    var batch = RevShare.batch(pageDeal, rows, options);
    // The proposed deal is applied to every partner as it is on the page.
    var proposed = null;
    if (state.proposed) {
      proposed = { rows: [], payout: 0 };
      batch.rows.forEach(function (item) {
        var next = RevShare.calculate(state.proposed, item.result.gross, 0, { refunds: item.result.refunds, adjust: item.result.adjust });
        proposed.rows.push(next);
        proposed.payout += next.payout;
      });
    }
    var ledgerReport = ledger ? RevShare.ledgerReport(ledger, batch, options) : null;
    var ownId = columns.id !== -1;
    var lent = batch.advance;
    var showAdvance = ownAdvance || lent.partners > 0;
    state.batch = { current: batch, proposed: proposed, ledger: ledgerReport, ownId: ownId, showAdvance: showAdvance };
    renderLedger(ledgerReport);
    renderConcentration(batch.rows);

    var totals = batch.totals;
    byId("batch-partners").textContent = count.format(totals.partners);
    byId("batch-gross").textContent = money(totals.gross);
    byId("batch-payout").textContent = money(totals.payout);
    byId("batch-keep").textContent = money(totals.keep);
    byId("batch-paid").textContent = money(totals.payable);
    byId("batch-carry").textContent = money(totals.carry);
    var payment = batch.payment;
    var showWithholding = payment.rated > 0;
    byId("batch-withheld").textContent = money(payment.withheld);
    byId("batch-net").textContent = money(RevShare.afterWithholding(totals.payable, payment.withheld));
    byId("batch-withheld-box").hidden = !showWithholding;
    byId("batch-net-box").hidden = !showWithholding;
    byId("batch-recouped").textContent = money(lent.recouped);
    byId("batch-advance").textContent = money(lent.left);
    byId("batch-recouped-box").hidden = !showAdvance;
    byId("batch-advance-box").hidden = !showAdvance;

    var notes = [];
    if (ownId) {
      var withId = batch.rows.filter(function (item) {
        return item.id !== undefined;
      });
      var renamed = withId.filter(function (item) {
        return item.names.length > 0;
      }).length;
      notes.push(
        "Partners are matched by the ID in the " + file.headers[columns.id] + " column, not by name. A row with a blank ID is matched by name." +
          (renamed > 0 ? " " + plural(renamed, "payout") + (renamed === 1 ? " is" : " are") + " for a partner with more than one name. The latest name is shown and the earlier ones are listed." : ""),
      );
    }
    if (batch.combined) {
      notes.push(plural(batch.combined.rows, "row") + (batch.combined.rows === 1 ? " was" : " were") + " added up into " + plural(batch.combined.partners, "partner") + ".");
    } else if (batch.repeated > 0) {
      notes.push(plural(batch.repeated, "partner name") + (batch.repeated === 1 ? " is" : " are") + " on more than one row. Each row is paid on its own unless you choose to add up rows for the same partner.");
    }
    if (ownTerms) {
      var withOwn = batch.rows.filter(function (item) {
        return item.fromFile.length > 0;
      }).length;
      notes.push(plural(withOwn, "partner") + (withOwn === 1 ? " has" : " have") + " terms from the file. The rest use the deal on the page.");
    }
    if (totals.balance > 0) {
      notes.push(money(totals.balance) + " of held balance came in from earlier months.");
    }
    if (totals.owedIn < 0) {
      notes.push(money(totals.owedIn) + " of negative balance came in from earlier months.");
    }
    var underThreshold = totals.heldPartners - payment.holdPartners;
    if (underThreshold > 0) {
      notes.push(money(totals.carry - payment.onHold) + " is carried forward for " + plural(underThreshold, "partner") + " under the payout threshold, so " + money(totals.payable) + " is paid now.");
    }
    if (payment.holdPartners > 0) {
      notes.push(plural(payment.holdPartners, "partner") + (payment.holdPartners === 1 ? " is" : " are") + " on hold in the file. Nothing is paid there, and " + money(payment.onHold) + " is carried forward.");
    }
    if (showWithholding) {
      notes.push("Withholding holds back " + money(payment.withheld) + " from " + plural(payment.withheldPartners, "partner") + ", so " + money(RevShare.afterWithholding(totals.payable, payment.withheld)) + " is paid after withholding. This is arithmetic only, not tax advice.");
    }
    if (showAdvance) {
      notes.push(
        plural(lent.partners, "partner") + (lent.partners === 1 ? " brings" : " bring") + " in " + money(lent.brought) + " of unrecouped advance. " +
          money(lent.recouped) + " is recouped from " + plural(lent.recoupedPartners, "payout") + " this period and is not paid again, and " + money(lent.left) + " is still unrecouped. Payouts and what you keep are before recoupment.",
      );
    }
    if (totals.clawbackPartners > 0) {
      notes.push("Refunds and clawbacks took " + money(-totals.clawbacks) + " off the payout of " + plural(totals.clawbackPartners, "partner") + ".");
    }
    if (totals.owedPartners > 0) {
      notes.push(plural(totals.owedPartners, "partner") + (totals.owedPartners === 1 ? " ends" : " end") + " below zero. Nothing is paid there, and " + money(totals.owed) + " is carried forward as a negative balance.");
    }
    if (ownCurrency) {
      var convertedCount = batch.rows.filter(function (item) {
        return originalText(item) !== "";
      }).length;
      if (convertedCount > 0) notes.push(plural(convertedCount, "payout") + (convertedCount === 1 ? " has" : " have") + " revenue converted from another currency.");
    }
    if (proposed) {
      notes.push("Under the proposed deal the total payout is " + money(proposed.payout) + " (" + signedMoney(proposed.payout - totals.payout) + ").");
    }
    if (batch.skipped > 0) {
      var skippedText = batch.combined ? plural(batch.skipped, "partner") + " (" + plural(batch.skippedRows, "row") + ")" : plural(batch.skipped, "row");
      notes.push(skippedText + (batch.skipped === 1 ? " was" : " were") + " skipped. The reasons are listed below.");
    }
    if (file.truncated) notes.push("Only the first " + count.format(MAX_ROWS) + " rows were read.");
    byId("batch-note").textContent = notes.join(" ");

    // Row numbers match the file in a spreadsheet, where the header is row 1.
    var problems = byId("problem-rows");
    problems.textContent = "";
    batch.problems.slice(0, MAX_PROBLEMS).forEach(function (problem) {
      var where = "Row " + count.format(problem.index + 2);
      if (problem.count > 1) where += " and " + plural(problem.count - 1, "more row");
      problems.appendChild(make("li", "", where + ", " + (problem.partner || "no name") + ": " + problem.reason + "."));
    });
    byId("problems-title").textContent = batch.combined ? "Skipped partners" : "Skipped rows";
    byId("batch-problems").hidden = batch.skipped === 0;
    byId("problem-more").hidden = batch.skipped <= MAX_PROBLEMS;
    byId("problem-more").textContent = "And " + plural(batch.skipped - MAX_PROBLEMS, batch.combined ? "more partner" : "more row") + ".";

    var head = byId("batch-head");
    head.textContent = "";
    var titles = ["Partner", "Gross revenue", "Payout", "Effective rate", "Status"];
    var showClawbacks = columns.adjust !== -1 || totals.clawbackPartners > 0 || Boolean(ledgerReport && ledgerReport.applied > 0);
    var showBalance = ownBalance || totals.owedPartners > 0 || payment.holdPartners > 0;
    if (ownCurrency) titles.splice(1, 0, "Revenue as it came in");
    if (combine) titles.splice(1, 0, "Rows added up");
    // Earlier names get a column only when some partner has one.
    var showNames = batch.rows.some(function (item) {
      return item.names !== undefined && item.names.length > 0;
    });
    if (ownId) titles.splice(1, 0, "Partner ID");
    if (ownId && showNames) titles.splice(2, 0, "Earlier names");
    if (showClawbacks) titles.push("Clawbacks and adjustments");
    if (showAdvance) titles.push("Advance recouped this period", "Unrecouped advance balance");
    if (showBalance || showAdvance) titles.push("Held balance in", "Paid now", "Carry forward");
    if (showWithholding) titles.push("Withheld", "Paid after withholding");
    if (ownTerms) titles.push("Terms", "Terms from the file");
    if (proposed) titles.push("Proposed payout", "Change");
    titles.push("Statement");
    titles.forEach(function (title) {
      head.appendChild(make("th", "", title));
    });

    var body = byId("batch-rows");
    body.textContent = "";
    batch.rows.slice(0, state.shown).forEach(function (item, index) {
      var row = make("tr");
      row.appendChild(make("td", "", item.partner));
      if (ownId) row.appendChild(make("td", "", item.id || ""));
      if (ownId && showNames) row.appendChild(make("td", "", namesText(item.names)));
      if (combine) row.appendChild(make("td", "", count.format(item.count)));
      if (ownCurrency) row.appendChild(make("td", "", originalText(item)));
      row.appendChild(make("td", "", money(item.result.gross)));
      row.appendChild(make("td", "", money(item.result.payout)));
      row.appendChild(make("td", "", percent(item.result.effectiveRate)));
      row.appendChild(make("td", "", status(item.result)));
      if (showClawbacks) row.appendChild(make("td", "", money(item.result.clawback + item.result.adjust)));
      if (showAdvance) {
        row.appendChild(make("td", "", money(item.result.recouped)));
        row.appendChild(make("td", "", money(item.result.advanceLeft)));
      }
      if (showBalance || showAdvance) {
        row.appendChild(make("td", "", money(item.result.balance)));
        row.appendChild(make("td", "", money(item.result.payable)));
        row.appendChild(make("td", "", money(item.result.carry)));
      }
      if (showWithholding) {
        row.appendChild(make("td", "", money(item.result.withheld)));
        row.appendChild(make("td", "", money(RevShare.afterWithholding(item.result.payable, item.result.withheld))));
      }
      if (ownTerms) {
        row.appendChild(make("td", "terms", termsText(item.deal)));
        row.appendChild(make("td", "", fromFileText(item.fromFile)));
      }
      if (proposed) {
        var next = proposed.rows[index];
        row.appendChild(make("td", "", money(next.payout)));
        row.appendChild(make("td", "", signedMoney(next.payout - item.result.payout)));
      }
      var open = make("button", "button button-small", "Statement");
      open.type = "button";
      open.setAttribute("aria-label", "Statement for " + (String(item.partner || "").trim() || "the partner in row " + count.format(item.index + 2)));
      open.addEventListener("click", function () {
        openStatement(item, open);
      });
      var cell = make("td");
      cell.appendChild(open);
      row.appendChild(cell);
      body.appendChild(row);
    });

    var left = batch.rows.length - state.shown;
    byId("more").hidden = left <= 0;
    byId("more").textContent = "Show " + Math.min(PAGE, left) + " more partners (" + count.format(left) + " left)";

    renderWhatIf(pageDeal, rows, options, batch);
    renderForecast(pageDeal, rows, options, batch, columns);
    renderPeriods(batch, previousRows, options, pageDeal);
    renderRun(pageDeal, periodRows, options);
  }

  // The what-if. It is worked out next to the payouts and changes none of
  // them. Only the Apply button moves it into the payouts.

  // One what-if change in fixed words and numbers.
  function changeWords(change) {
    var words = [];
    if (change.points !== undefined) {
      var points = Math.round(change.points * 100) / 100;
      words.push("every share rate " + (points > 0 ? "+" : "") + points + (Math.abs(points) === 1 ? " point" : " points"));
    }
    if (change.boundary !== undefined) words.push("every tier boundary " + growthText(change.boundary));
    if (change.cap !== undefined) words.push("a " + money(change.cap) + " cap for every partner");
    return words.join(", ");
  }

  // Every change that was applied, in the order it was applied.
  function appliedWords() {
    return state.applied.map(changeWords).join("; then ");
  }

  function readWhatIf() {
    var read = RevShare.readChange({ points: byId("whatif-points").value, boundary: byId("whatif-boundary").value, cap: byId("whatif-cap").value });
    var messages = {
      points: "Enter a change in points from -" + RevShare.MAX_POINTS + " to " + RevShare.MAX_POINTS + ", such as 2 or -1.5, or leave this blank.",
      boundary: "Enter a percent above -100 and up to " + count.format(RevShare.MAX_GROWTH) + ", such as 10 or -20, or leave this blank.",
      cap: "Enter a cap of zero or more, or leave this blank.",
    };
    ["points", "boundary", "cap"].forEach(function (name) {
      var message = read.errors[name] ? messages[name] : "";
      showError(byId("whatif-" + name + "-error"), message);
      byId("whatif-" + name).setAttribute("aria-invalid", message ? "true" : "false");
    });
    return read.change;
  }

  function renderWhatIf(pageDeal, rows, options, batch) {
    var applied = state.applied.length > 0;
    byId("whatif-applied").hidden = !applied;
    if (applied) {
      byId("whatif-applied-note").textContent =
        "A what-if is applied: " + appliedWords() + ". The payouts, statements, downloads, the estimate, and the several periods on this page use the changed terms. " +
        "A partner whose terms cannot take a change is skipped and listed above. A new what-if is worked out on top of this.";
    }
    var change = readWhatIf();
    byId("whatif").hidden = !change;
    if (!change) return;
    var result = RevShare.whatIf(pageDeal, rows, options, batch, change);
    state.whatIf = { result: result, change: change, words: changeWords(change) };
    var now = result.totals.current;
    var next = result.totals.next;
    byId("whatif-partners").textContent = count.format(result.totals.partners);
    byId("whatif-payout-now").textContent = money(now.payout);
    byId("whatif-payout-next").textContent = money(next.payout);
    byId("whatif-payout-change").textContent = changeText(next.payout - now.payout, RevShare.percentChange(now.payout, next.payout));
    byId("whatif-keep-next").textContent = money(next.keep);
    byId("whatif-paid-next").textContent = money(next.payable);
    var full = state.applied.length >= MAX_APPLIED;
    byId("whatif-apply").disabled = full;

    var notes = ["The what-if is " + state.whatIf.words + "."];
    notes.push("It changes " + count.format(result.moved) + " of the " + plural(result.totals.partners, "payout") + " compared.");
    notes.push("You keep goes from " + money(now.keep) + " to " + money(next.keep) + ", and paid now from " + money(now.payable) + " to " + money(next.payable) + ".");
    notes.push("Revenue, refunds, adjustments, balances, holds, and withholding rates are the same on both sides. Paid now is before withholding.");
    if (result.left > 0) {
      notes.push(plural(result.left, "partner") + (result.left === 1 ? " has" : " have") + " no what-if and " + (result.left === 1 ? "is" : "are") + " left out of both sides. The reasons are listed below. If you apply the what-if, " + (result.left === 1 ? "that partner is" : "those partners are") + " skipped, not paid on other terms.");
    }
    if (full) notes.push("At most " + MAX_APPLIED + " changes can be applied on top of each other. Remove the applied changes to apply another.");
    byId("whatif-note").textContent = notes.join(" ");

    var problems = byId("whatif-problem-rows");
    problems.textContent = "";
    result.problems.slice(0, MAX_PROBLEMS).forEach(function (problem) {
      problems.appendChild(make("li", "", "Row " + count.format(problem.index + 2) + ", " + (String(problem.partner || "").trim() || "no name") + ": " + problem.reason + "."));
    });
    byId("whatif-problems").hidden = result.left === 0;
    byId("whatif-problem-more").hidden = result.left <= MAX_PROBLEMS;
    byId("whatif-problem-more").textContent = "And " + plural(result.left - MAX_PROBLEMS, "more partner") + ".";

    var body = byId("whatif-rows");
    body.textContent = "";
    function line(className, cells) {
      var row = make("tr", className);
      cells.forEach(function (cell, index) {
        row.appendChild(make("td", index === 1 || index === 2 ? "terms" : "", cell));
      });
      body.appendChild(row);
    }
    result.rows.slice(0, PAGE).forEach(function (item) {
      line("", [
        item.partner,
        termsText(item.deal),
        termsText(item.nextDeal),
        money(item.current.payout),
        money(item.next.payout),
        changeText(item.next.payout - item.current.payout, RevShare.percentChange(item.current.payout, item.next.payout)),
        money(item.current.payable),
        money(item.next.payable),
      ]);
    });
    if (result.rows.length > 0) {
      line("total", ["Total", "", "", money(now.payout), money(next.payout), changeText(next.payout - now.payout, RevShare.percentChange(now.payout, next.payout)), money(now.payable), money(next.payable)]);
    }
    var left = result.rows.length - PAGE;
    byId("whatif-more").hidden = left <= 0;
    byId("whatif-more").textContent = "The table shows the first " + PAGE + " partners. The what-if download has all " + count.format(result.rows.length) + ".";
  }

  // Moves the what-if into the payouts. The fields are emptied, so the page
  // does not show the same change a second time on top of itself.
  function applyWhatIf() {
    if (!state.whatIf || state.applied.length >= MAX_APPLIED) return;
    state.applied = state.applied.concat([state.whatIf.change]);
    ["whatif-points", "whatif-boundary", "whatif-cap"].forEach(function (id) {
      byId(id).value = "";
    });
    state.shown = PAGE;
    renderBatch();
    byId("whatif-undo").focus();
  }

  function undoWhatIf() {
    state.applied = [];
    state.shown = PAGE;
    renderBatch();
    byId("whatif-points").focus();
  }

  // The what-if, one row per partner and a total over the partners compared.
  function exportWhatIf() {
    if (!state.whatIf || !state.batch) return;
    var result = state.whatIf.result;
    var compared = new Map();
    result.rows.forEach(function (item) {
      compared.set(item.index, item);
    });
    var rows = [
      ["Partner", "Payout", "What-if payout", "Difference", "Difference %", "Paid now", "What-if paid now", "Balance to carry forward", "What-if balance to carry forward", "Terms", "What-if terms"],
    ];
    function percentOf(before, after) {
      var value = RevShare.percentChange(before, after);
      return value === null ? "" : cents2(value);
    }
    state.batch.current.rows.forEach(function (row) {
      var item = compared.get(row.index);
      var now = row.result;
      if (!item) {
        rows.push([row.partner, cents2(now.payout), "", "", "", cents2(now.payable), "", cents2(now.carry), "", termsText(row.deal), "No what-if"]);
        return;
      }
      var next = item.next;
      rows.push([
        row.partner,
        cents2(now.payout),
        cents2(next.payout),
        cents2(next.payout - now.payout),
        percentOf(now.payout, next.payout),
        cents2(now.payable),
        cents2(next.payable),
        cents2(now.carry),
        cents2(next.carry),
        termsText(item.deal),
        termsText(item.nextDeal),
      ]);
    });
    var before = result.totals.current;
    var after = result.totals.next;
    rows.push([
      "Total, partners compared",
      cents2(before.payout),
      cents2(after.payout),
      cents2(after.payout - before.payout),
      percentOf(before.payout, after.payout),
      cents2(before.payable),
      cents2(after.payable),
      cents2(before.carry),
      cents2(after.carry),
      "",
      state.whatIf.words,
    ]);
    saveCsv(rows, "what-if.csv");
  }

  // Several periods in one run. rows is the periods file as rows to work
  // out, or null when no period column is chosen.
  function renderRun(pageDeal, rows, options) {
    var file = state.run;
    byId("run").hidden = !file;
    byId("run-clear").hidden = !file;
    if (!file) return;
    var cumulative = byId("run-cumulative").checked;
    var run = rows ? RevShare.periodRun(pageDeal, rows, Object.assign({}, options, { cumulative: cumulative })) : null;
    var message = "";
    if (run && run.error) message = "That column holds " + count.format(run.count) + " periods. At most " + RevShare.MAX_PERIODS + " are worked out in one run. Pick another column, or split the file.";
    showError(byId("run-error"), message);
    var ready = Boolean(run) && !run.error;
    byId("run-results").hidden = !ready;
    byId("run-mode").hidden = !ready;
    if (!ready) {
      byId("run-note").textContent = rows ? "" : "Choose the column that holds the period of each row.";
      return;
    }
    state.runResult = run;
    var totals = run.totals;
    var tiered = run.lines.filter(function (line) {
      return line.tiered;
    }).length;
    var lent = run.advance;
    var showAdvance = lent.partners > 0;
    var ownId = Number(byId("run-id").value) !== -1;
    state.runView = { showAdvance: showAdvance, ownId: ownId };
    byId("run-mode").textContent = runModeText(run) + (tiered === 0 ? " No partner in this run is paid by tiers, so the two ways give the same payouts here." : "");
    byId("run-recouped").textContent = money(lent.recouped);
    byId("run-advance").textContent = money(lent.left);
    byId("run-recouped-box").hidden = !showAdvance;
    byId("run-advance-box").hidden = !showAdvance;
    byId("run-periods").textContent = count.format(run.periods.length);
    byId("run-partners").textContent = count.format(totals.partners);
    byId("run-payout").textContent = money(totals.payout);
    byId("run-paid").textContent = money(totals.payable);
    byId("run-carry").textContent = money(totals.carry);
    byId("run-owed").textContent = money(totals.owed);
    byId("run-owed-box").hidden = totals.owed === 0;

    var notes = [];
    notes.push(run.order === "sorted" ? "The periods run in the order of their names." : "The periods run in the order they first appear in the file.");
    notes.push("Rows of the same partner in one period are added up. What a partner carries out of a period, held or negative, is the balance it brings into its next one. A balance in the file is used only in the first period a partner is paid in.");
    notes.push("Each period is worked out with the deal on the page and the rates above.");
    if (ownId) {
      var renamed = run.partners.filter(function (partner) {
        return partner.names && partner.names.length > 0;
      }).length;
      notes.push(
        "Partners are matched by the ID in the " + file.headers[Number(byId("run-id").value)] + " column, not by name. A row with a blank ID is matched by name." +
          (renamed > 0 ? " " + plural(renamed, "partner") + (renamed === 1 ? " has" : " have") + " more than one name over the run and " + (renamed === 1 ? "keeps" : "keep") + " one history. The latest name is shown." : ""),
      );
    }
    if (showAdvance) {
      notes.push(
        plural(lent.partners, "partner") + (lent.partners === 1 ? " brings" : " bring") + " " + money(lent.brought) + " of unrecouped advance into the run. " +
          money(lent.recouped) + " is recouped over the run and " + money(lent.left) + " is still unrecouped after the last period. What is left after a period is the advance the partner brings into its next one, and an advance in the file is used only in the first period a partner is paid in.",
      );
    }
    var used = file.terms.map(function (term) {
      return file.headers[term.index];
    });
    if (file.adjust !== -1) used.push(file.headers[file.adjust]);
    if (file.currency !== -1) used.push(file.headers[file.currency]);
    if (used.length > 0) notes.push("These columns of that file are read as well, picked by their headers: " + used.join(", ") + ".");
    if (state.applied.length > 0) notes.push("The applied what-if changes are used here too.");
    if (state.ledger) notes.push("The adjustments file names no period, so it is not used here.");
    notes.push("Paid is before withholding.");
    if (run.problems.length > 0) notes.push(count.format(run.problems.length) + (run.problems.length === 1 ? " row or partner could not be used and is" : " rows or partners could not be used and are") + " left out. The reasons are listed below. A partner left out of a period keeps its balance for a later one.");
    if (file.truncated) notes.push("Only the first " + count.format(MAX_ROWS) + " rows were read.");
    byId("run-note").textContent = notes.join(" ");

    var problems = byId("run-problem-rows");
    problems.textContent = "";
    run.problems.slice(0, MAX_PROBLEMS).forEach(function (problem) {
      var where = "Row " + count.format(problem.index + 2);
      if (problem.count > 1) where += " and " + plural(problem.count - 1, "more row");
      where += ", " + (String(problem.partner || "").trim() || "no name");
      if (problem.period) where += ", period " + problem.period;
      problems.appendChild(make("li", "", where + ": " + problem.reason + "."));
    });
    byId("run-problems").hidden = run.problems.length === 0;
    byId("run-problem-more").hidden = run.problems.length <= MAX_PROBLEMS;
    byId("run-problem-more").textContent = "And " + plural(run.problems.length - MAX_PROBLEMS, "more row") + ".";

    function fill(id, lines) {
      var body = byId(id);
      body.textContent = "";
      lines.forEach(function (cells) {
        var row = make("tr");
        cells.forEach(function (cell) {
          row.appendChild(make("td", "", cell));
        });
        body.appendChild(row);
      });
    }
    // Columns for year-to-date tiers, advances, and partner IDs are added
    // only when the run has them.
    function head(id, titles) {
      var row = byId(id);
      row.textContent = "";
      titles.forEach(function (title) {
        var cell = make("th", "", title);
        cell.scope = "col";
        row.appendChild(cell);
      });
    }
    var periodTitles = ["Period", "Partners", "Gross revenue", "Total payout", "Paid now", "Held balance carried forward", "Negative balance carried forward", "Running total payout", "Running total paid"];
    if (showAdvance) periodTitles.push("Advance recouped this period", "Unrecouped advance balance");
    head("run-period-head", periodTitles);
    fill(
      "run-period-rows",
      run.periods.map(function (period, index) {
        var cells = [
          period.name,
          count.format(period.partners),
          money(period.gross),
          money(period.payout),
          money(period.payable),
          money(period.carry),
          money(period.owed),
          money(period.runningPayout),
          money(period.runningPaid),
        ];
        if (showAdvance) cells.push(money(lent.periods[index].recouped), money(lent.periods[index].left));
        return cells;
      }),
    );
    var lineTitles = ["Partner", "Period", "Gross revenue", "Payout", "Balance brought in", "Paid now", "Balance carried forward", "Running total payout", "Running total paid", "Status"];
    if (ownId) lineTitles.splice(1, 0, "Partner ID");
    if (run.cumulative) lineTitles.push("Net revenue, year to date, before and after", "Share worked out");
    if (showAdvance) lineTitles.push("Recoupment %", "Advance recouped this period", "Unrecouped advance balance");
    head("run-head", lineTitles);
    fill(
      "run-rows",
      run.lines.slice(0, PAGE).map(function (line) {
        var result = line.result;
        var cells = [
          line.partner,
          line.period,
          money(result.gross),
          money(result.payout),
          money(result.balance),
          money(result.payable),
          money(result.carry),
          money(line.runningPayout),
          money(line.runningPaid),
          status(result),
        ];
        if (ownId) cells.splice(1, 0, line.id || "");
        if (run.cumulative) cells.push(line.tiered ? money(result.position) + " to " + money(result.position + result.net) : "Flat rate", shareWork(result, money));
        if (showAdvance) cells.push(result.advance > 0 ? percent(result.recoupRate) : "", money(result.recouped), money(result.advanceLeft));
        return cells;
      }),
    );
    var left = run.lines.length - PAGE;
    byId("run-more").hidden = left <= 0;
    byId("run-more").textContent = "The table shows the first " + PAGE + " lines. The download has all " + count.format(run.lines.length) + ".";
  }

  // Which way tiers were applied in a run, in fixed words.
  function runModeText(run) {
    if (!run.cumulative) return "Tiers: each period on its own. Every period's tiers start again at zero.";
    return "Tiers: year to date. A partner's tier position is cumulative across the " + plural(run.periods.length, "period") + " of this run, starting from zero in the first one. Each period's net revenue is paid at the rates its position reaches.";
  }

  // Every partner's periods, one line per partner per period.
  function exportRun() {
    if (!state.runResult) return;
    var run = state.runResult;
    var view = state.runView || {};
    var names = new Map();
    run.partners.forEach(function (partner) {
      if (partner.id !== undefined) names.set(partner.id, (partner.names || []).join("; "));
    });
    var exact = function (value) {
      return plain.format(RevShare.tidyZero(value, 2));
    };
    var rows = [["Partner", "Period", "Gross revenue", "Payout", "Balance brought in", "Paid now", "Balance to carry forward", "Running total payout", "Running total paid", "Status", "Rows added up"]];
    // Newer columns go last, and only when the run has what they hold, so a
    // run with none of it is written as it always was.
    if (run.cumulative) rows[0].push("Tier basis", "Net revenue before this period, year to date", "Net revenue after this period, year to date", "Share worked out");
    if (view.showAdvance) rows[0].push("Advance brought in", "Recoupment %", "Advance recouped this period", "Unrecouped advance balance");
    if (view.ownId) rows[0].push("Partner ID", "Earlier names");
    run.lines.forEach(function (line) {
      var result = line.result;
      var extra = [];
      if (run.cumulative) extra.push("Year to date, cumulative across the run", line.tiered ? cents2(result.position) : "", line.tiered ? cents2(result.position + result.net) : "", shareWork(result, exact));
      if (view.showAdvance) extra.push(cents2(result.advance), result.advance > 0 ? percentCell(result.recoupRate) : "", cents2(result.recouped), cents2(result.advanceLeft));
      if (view.ownId) extra.push(line.id || "", line.id === undefined ? "" : names.get(line.id));
      rows.push([
        line.partner,
        line.period,
        cents2(result.gross),
        cents2(result.payout),
        cents2(result.balance),
        cents2(result.payable),
        cents2(result.carry),
        cents2(line.runningPayout),
        cents2(line.runningPaid),
        status(result),
        line.count,
      ].concat(extra));
    });
    saveCsv(rows, "period-run.csv");
  }

  // The next period estimate. Every amount here comes from the user's own
  // assumption about revenue. The page says so above the numbers, in every
  // column title, in the download's column names, and in the Markdown.

  // A change in percent as short text, such as +10% or -2.5%.
  function growthText(value) {
    return (value > 0 ? "+" : "") + String(Math.round(value * 100) / 100) + "%";
  }

  // What a partner's estimate is based on, in fixed words and numbers.
  function basisText(basis) {
    if (basis.kind === "typed") return "Revenue from the file";
    if (basis.kind === "file") return "Change of " + growthText(basis.percent) + ", from the file";
    if (basis.kind === "mixed") return "Differs by row";
    return basis.percent === 0 ? "Same revenue as this period" : "Change of " + growthText(basis.percent) + ", typed on the page";
  }

  // The expected change typed on the page. Returns { blank, value }, with
  // value NaN when the field cannot be used.
  function readGrowthField() {
    var read = RevShare.readGrowth(byId("growth").value);
    var message = read.error ? "Enter a percent from -100 to " + count.format(RevShare.MAX_GROWTH) + ", such as 10 or -5, or leave this blank." : "";
    showError(byId("growth-error"), message);
    byId("growth").setAttribute("aria-invalid", message ? "true" : "false");
    return { blank: Boolean(read.blank), value: read.error ? NaN : read.blank ? 0 : read.value };
  }

  // Works out and shows the estimate. It is off until an assumption is
  // given: a percent typed on the page, or one of the two columns.
  function renderForecast(pageDeal, rows, options, batch, columns) {
    var typed = readGrowthField();
    var on = (!typed.blank || columns.growth !== -1 || columns.next !== -1) && !isNaN(typed.value);
    byId("forecast").hidden = !on;
    if (!on) return;
    var forecast = RevShare.forecast(pageDeal, rows, options, batch, { growth: typed.value });
    state.forecast = forecast;
    var now = forecast.totals.current;
    var next = forecast.totals.next;
    byId("forecast-partners").textContent = count.format(forecast.totals.partners);
    byId("forecast-payout-now").textContent = money(now.payout);
    byId("forecast-payout-next").textContent = money(next.payout);
    byId("forecast-payout-change").textContent = changeText(next.payout - now.payout, RevShare.percentChange(now.payout, next.payout));
    byId("forecast-paid-now").textContent = money(now.payable);
    byId("forecast-paid-next").textContent = money(next.payable);

    var notes = [];
    if (columns.next !== -1) notes.push("A row with next period revenue in the file uses that amount, in the row's own currency.");
    if (columns.growth !== -1) notes.push("A row with an expected change in the file uses that percent.");
    notes.push(
      (columns.next !== -1 || columns.growth !== -1 ? "Every other row" : "Every row") +
        (typed.value === 0 ? " keeps this period's revenue." : " has its revenue changed by " + growthText(typed.value) + ", the percent typed here."),
    );
    notes.push("Gross revenue goes from " + money(now.gross) + " to " + money(next.gross) + ".");
    notes.push("Each partner keeps its terms, and the balance it carries out of this period comes in. Holds are taken as released, and this period's adjustments are not repeated.");
    if (next.withheld > 0 || now.withheld > 0) notes.push("Paid now is before withholding, which would hold back " + money(next.withheld) + " next period.");
    if (forecast.left > 0) notes.push(plural(forecast.left, "partner") + (forecast.left === 1 ? " has" : " have") + " no estimate and " + (forecast.left === 1 ? "is" : "are") + " left out of both sides. The reasons are listed below.");
    byId("forecast-note").textContent = notes.join(" ");

    var problems = byId("forecast-problem-rows");
    problems.textContent = "";
    forecast.problems.slice(0, MAX_PROBLEMS).forEach(function (problem) {
      problems.appendChild(make("li", "", "Row " + count.format(problem.index + 2) + ", " + (String(problem.partner || "").trim() || "no name") + ": " + problem.reason + "."));
    });
    byId("forecast-problems").hidden = forecast.left === 0;
    byId("forecast-problem-more").hidden = forecast.left <= MAX_PROBLEMS;
    byId("forecast-problem-more").textContent = "And " + plural(forecast.left - MAX_PROBLEMS, "more partner") + ".";

    var body = byId("forecast-rows");
    body.textContent = "";
    function line(className, cells) {
      var row = make("tr", className);
      cells.forEach(function (cell) {
        row.appendChild(make("td", "", cell));
      });
      body.appendChild(row);
    }
    forecast.rows.slice(0, PAGE).forEach(function (item) {
      line("", [
        item.partner,
        basisText(item.basis),
        money(item.current.gross),
        money(item.next.gross),
        money(item.current.payout),
        money(item.next.payout),
        changeText(item.next.payout - item.current.payout, RevShare.percentChange(item.current.payout, item.next.payout)),
        money(item.current.payable),
        money(item.next.payable),
        status(item.next),
      ]);
    });
    if (forecast.rows.length > 0) {
      line("total", [
        "Total",
        "",
        money(now.gross),
        money(next.gross),
        money(now.payout),
        money(next.payout),
        changeText(next.payout - now.payout, RevShare.percentChange(now.payout, next.payout)),
        money(now.payable),
        money(next.payable),
        "",
      ]);
    }
    var left = forecast.rows.length - PAGE;
    byId("forecast-more").hidden = left <= 0;
    byId("forecast-more").textContent = "The table shows the first " + PAGE + " partners. The payouts download has the estimate for all " + count.format(forecast.rows.length) + ".";
  }

  var PERIOD_STATUS = { both: "In both", new: "New", dropped: "Dropped out" };

  // A change as an amount and, when there is one, a percent.
  function changeText(amount, percentValue) {
    return signedMoney(amount) + (percentValue === null ? "" : " (" + signedPercent(percentValue) + ")");
  }

  // The comparison with last period. previousRows is last period's file as
  // rows to work out, or null when its payout column is used as it is.
  function renderPeriods(batch, previousRows, options, pageDeal) {
    var previous = state.previous;
    state.periods = null;
    byId("previous").hidden = !previous;
    byId("previous-clear").hidden = !previous;
    if (!previous) return;

    var entries = [];
    var skipped = 0;
    var notes = [];
    if (previousRows) {
      var worked = RevShare.batch(pageDeal, previousRows, options);
      entries = worked.rows.map(function (item) {
        return { partner: item.partner, id: item.id, names: item.names, gross: item.result.gross, payout: item.result.payout };
      });
      skipped = worked.skippedRows;
      notes.push("Last period's payouts are worked out with the deal on the page, the same choice for rows of the same partner, and the rates above.");
      var used = FILE_COLUMNS.filter(function (column) {
        return previous.terms.some(function (term) {
          return term.name === column.name;
        });
      }).map(function (column) {
        return previous.headers[
          previous.terms.filter(function (term) {
            return term.name === column.name;
          })[0].index
        ];
      });
      if (previous.adjust !== -1) used.push(previous.headers[previous.adjust]);
      if (previous.currency !== -1) used.push(previous.headers[previous.currency]);
      if (used.length > 0) notes.push("These columns of that file are read as well, picked by their headers: " + used.join(", ") + ".");
    } else {
      var partnerColumn = Number(byId("prev-partner").value);
      var revenueColumn = Number(byId("prev-revenue").value);
      var payoutColumn = Number(byId("prev-payout").value);
      var idColumn = Number(byId("prev-id").value);
      previous.rows.forEach(function (row) {
        var gross = RevShare.parseAmount(row[revenueColumn]);
        var payout = RevShare.parseAmount(row[payoutColumn]);
        if (isNaN(gross) || isNaN(payout)) skipped++;
        else entries.push({ partner: row[partnerColumn], id: idColumn === -1 ? undefined : row[idColumn], gross: gross, payout: payout });
      });
      notes.push("Last period's revenue and payout are read from the file as they are, in the reporting currency.");
    }
    var current = batch.rows.map(function (item) {
      return { partner: item.partner, id: item.id, names: item.names, gross: item.result.gross, payout: item.result.payout };
    });
    var periods = RevShare.comparePeriods(current, entries);
    state.periods = periods;
    var withId = periods.rows.some(function (item) {
      return item.id !== undefined;
    });
    periods.withId = withId;
    if (withId) notes.push("A partner with an ID in both files is matched by the ID, so a renamed partner is in both periods under its latest name. A partner with an ID in only one of the files is matched by name.");

    if (skipped > 0) notes.push(plural(skipped, "row") + " of last period's file could not be used and " + (skipped === 1 ? "is" : "are") + " left out.");
    if (batch.skipped > 0) notes.push("Rows skipped this period are left out too, so a partner skipped above can show as dropped out.");
    var unnamed = periods.unnamed.current + periods.unnamed.previous;
    if (unnamed > 0) notes.push(plural(unnamed, "row") + " with no partner name" + (withId ? " and no ID" : "") + " cannot be matched and " + (unnamed === 1 ? "is" : "are") + " left out.");
    if (previous.truncated) notes.push("Only the first " + count.format(MAX_ROWS) + " rows of last period's file were read.");
    notes.push("A percent is shown only when last period's amount is above zero.");
    byId("previous-note").textContent = notes.join(" ");

    byId("period-both").textContent = count.format(periods.counts.both);
    byId("period-new").textContent = count.format(periods.counts.added);
    byId("period-dropped").textContent = count.format(periods.counts.dropped);
    byId("period-gross").textContent = changeText(periods.totals.grossChange, periods.totals.grossPercent);
    byId("period-payout").textContent = changeText(periods.totals.payoutChange, periods.totals.payoutPercent);

    var titles = ["Partner", "Status", "Gross revenue, last period", "Gross revenue, this period", "Gross revenue change", "Payout, last period", "Payout, this period", "Payout change"];
    var withNames = periods.rows.some(function (item) {
      return item.names !== undefined && item.names.length > 0;
    });
    if (withId) titles.splice(1, 0, "Partner ID");
    if (withNames) titles.splice(2, 0, "Earlier names");
    var headLine = byId("period-head");
    headLine.textContent = "";
    titles.forEach(function (title) {
      var cell = make("th", "", title);
      cell.scope = "col";
      headLine.appendChild(cell);
    });
    var body = byId("period-rows");
    body.textContent = "";
    function amount(value) {
      return value === null ? "" : money(value);
    }
    periods.rows.slice(0, PAGE).forEach(function (item) {
      var row = make("tr");
      row.appendChild(make("td", "", item.partner));
      if (withId) row.appendChild(make("td", "", item.id || ""));
      if (withNames) row.appendChild(make("td", "", namesText(item.names)));
      row.appendChild(make("td", "", PERIOD_STATUS[item.status]));
      row.appendChild(make("td", "", amount(item.previousGross)));
      row.appendChild(make("td", "", amount(item.gross)));
      row.appendChild(make("td", "", changeText(item.grossChange, item.grossPercent)));
      row.appendChild(make("td", "", amount(item.previousPayout)));
      row.appendChild(make("td", "", amount(item.payout)));
      row.appendChild(make("td", "", changeText(item.payoutChange, item.payoutPercent)));
      body.appendChild(row);
    });
    if (periods.rows.length > 0) {
      var total = make("tr", "total");
      var totals = periods.totals;
      total.appendChild(make("td", "", "Total"));
      if (withId) total.appendChild(make("td", "", ""));
      if (withNames) total.appendChild(make("td", "", ""));
      total.appendChild(make("td", "", ""));
      total.appendChild(make("td", "", money(totals.previousGross)));
      total.appendChild(make("td", "", money(totals.gross)));
      total.appendChild(make("td", "", changeText(totals.grossChange, totals.grossPercent)));
      total.appendChild(make("td", "", money(totals.previousPayout)));
      total.appendChild(make("td", "", money(totals.payout)));
      total.appendChild(make("td", "", changeText(totals.payoutChange, totals.payoutPercent)));
      body.appendChild(total);
    }
    var left = periods.rows.length - PAGE;
    byId("period-more").hidden = left <= 0;
    byId("period-more").textContent = "The table shows the first " + PAGE + " partners. The download has all " + count.format(periods.rows.length) + ".";
  }

  // The comparison with last period, one row per partner and a total.
  function exportPeriods() {
    if (!state.periods) return;
    function cell(value) {
      return value === null ? "" : cents2(value);
    }
    var rows = [
      [
        "Partner",
        "Status",
        "Gross revenue last period",
        "Gross revenue this period",
        "Gross revenue change",
        "Gross revenue change %",
        "Payout last period",
        "Payout this period",
        "Payout change",
        "Payout change %",
      ],
    ];
    // Partner IDs come last, and only when a file has them.
    var withId = Boolean(state.periods.withId);
    if (withId) rows[0].push("Partner ID", "Earlier names");
    state.periods.rows.forEach(function (item) {
      rows.push([
        item.partner,
        PERIOD_STATUS[item.status],
        cell(item.previousGross),
        cell(item.gross),
        cell(item.grossChange),
        cell(item.grossPercent),
        cell(item.previousPayout),
        cell(item.payout),
        cell(item.payoutChange),
        cell(item.payoutPercent),
      ].concat(withId ? [item.id || "", (item.names || []).join("; ")] : []));
    });
    var totals = state.periods.totals;
    rows.push([
      "Total",
      "",
      cell(totals.previousGross),
      cell(totals.gross),
      cell(totals.grossChange),
      cell(totals.grossPercent),
      cell(totals.previousPayout),
      cell(totals.payout),
      cell(totals.payoutChange),
      cell(totals.payoutPercent),
    ].concat(withId ? ["", ""] : []));
    saveCsv(rows, "period-comparison.csv");
  }

  // A rate under 1% is written with its sign, so the file reads back the same way.
  function percentCell(value) {
    return value > 0 && value < 1 ? value + "%" : value;
  }

  // Rounds to the cent, the one place an amount is rounded on its way to a
  // file. A negative amount rounds the way the same positive amount does.
  function cents2(value) {
    return value < 0 ? -(Math.round(-value * 100) / 100) : Math.round(value * 100) / 100;
  }

  // The payout sheet, one row per partner.
  function exportBatch() {
    if (!state.batch) return;
    var proposed = state.batch.proposed;
    var header = ["Partner", "Gross revenue", "Deductions", "Net revenue", "Payout", "Held balance in", "Paid now", "Held", "Balance to carry forward", "Effective rate %", "Status"];
    header.push("Share type", "Share rate %", "Tiers", "Deductions %", "Minimum guarantee", "Cap", "Payout threshold", "Terms from the file");
    var combined = state.batch.current.combined !== null;
    if (combined) header.push("Rows added up");
    if (proposed) header.push("Proposed payout", "Change");
    // Newer columns go last, so the ones before them stay where they were.
    header.push("Refunds", "Clawback from refunds", "Adjustment applied", "Original currency", "Original gross revenue", "Rate used");
    header.push("Payment on hold", "Withholding %", "Withheld", "Paid after withholding");
    // The next period estimate, when there is one, comes after everything
    // else. Each of its columns says it is an estimate.
    var forecast = state.forecast;
    if (forecast) header.push("Next period assumption", "Estimated next period gross revenue", "Estimated next period payout", "Estimated next period paid now", "Estimated next period balance to carry forward");
    // Advances, then partner IDs, come after that, and only when the file
    // has them, so a file with neither is written as it always was.
    var showAdvance = state.batch.showAdvance;
    var ownId = state.batch.ownId;
    if (showAdvance) header.push("Advance brought in", "Recoupment %", "Advance recouped this period", "Unrecouped advance balance");
    if (ownId) header.push("Partner ID", "Earlier names");
    var estimates = new Map();
    (forecast ? forecast.rows : []).forEach(function (entry) {
      estimates.set(entry.index, entry);
    });
    var rows = [header];
    state.batch.current.rows.forEach(function (item, index) {
      var result = item.result;
      var deal = item.deal;
      var line = [
        item.partner,
        cents2(result.gross),
        cents2(result.deducted),
        cents2(result.net),
        cents2(result.payout),
        cents2(result.balance),
        cents2(result.payable),
        cents2(result.held),
        cents2(result.carry),
        cents2(result.effectiveRate),
        status(result),
        deal.model === "flat" ? "Flat" : "Tiers",
        deal.model === "flat" ? percentCell(deal.rate) : "",
        deal.model === "flat" ? "" : RevShare.formatTiers(deal.tiers, deal.tierMode),
        percentCell(deal.deductions),
        deal.guarantee,
        deal.cap === null ? "" : deal.cap,
        deal.threshold,
        fromFileText(item.fromFile),
      ];
      if (combined) line.push(item.count);
      if (proposed) {
        var next = proposed.rows[index];
        line.push(cents2(next.payout), cents2(next.payout - result.payout));
      }
      var original = originalText(item);
      var single = original !== "" && original !== "Mixed" ? item.currencies[0] : null;
      line.push(
        cents2(result.refunds),
        cents2(result.clawback),
        cents2(result.adjust),
        single ? single.code : original,
        single ? cents2(single.gross) : "",
        single ? single.rate : "",
      );
      line.push(result.onHold ? "Yes" : "No", percentCell(result.withholdingRate), cents2(result.withheld), cents2(RevShare.afterWithholding(result.payable, result.withheld)));
      if (forecast) {
        var estimate = estimates.get(item.index);
        if (estimate) line.push(basisText(estimate.basis), cents2(estimate.next.gross), cents2(estimate.next.payout), cents2(estimate.next.payable), cents2(estimate.next.carry));
        else line.push("No estimate", "", "", "", "");
      }
      if (showAdvance) {
        // The balance and its percent are the partner's, after all of its
        // rows, so the file reads back with what is left, once.
        var lent = RevShare.advanceCells(item);
        line.push(cents2(lent.brought), lent.rate === null ? "" : percentCell(lent.rate), cents2(lent.recouped), cents2(lent.left));
      }
      if (ownId) line.push(item.id || "", (item.names || []).join("; "));
      rows.push(line);
    });
    saveCsv(rows, "partner-payouts.csv");
  }

  // Section 4, one partner: a plain statement that can be printed.
  var STATEMENT_NOTE = "This is an estimate worked out from the terms entered. It is not an invoice.";
  var TERM_NAMES = {
    rate: "Share rate",
    tiers: "Tiers",
    deductions: "Deductions",
    guarantee: "Minimum guarantee",
    cap: "Cap",
    threshold: "Payout threshold",
    balance: "Held balance brought in",
    withholding: "Withholding",
    hold: "Payment hold",
    advance: "Unrecouped advance brought in",
    recoup: "Recoupment rate",
  };

  // One statement as rows of words and numbers, for the page and the download.
  // Returns { lines: [{ label, detail, amount }], terms: [{ label, value, source }] }.
  function statementText(item) {
    var parts = RevShare.statement(item);
    var lines = parts.lines.map(function (line) {
      var label = "";
      var detail = "";
      if (line.kind === "original") {
        label = line.code ? "Revenue in " + line.code : "Revenue in the reporting currency";
        detail = line.code ? codeMoney(line.code, line.original) + " at " + rateText(line.code, line.rate) : "Not converted";
      } else if (line.kind === "sales") {
        label = "Gross revenue before refunds";
      } else if (line.kind === "refunds") {
        label = "Refunds";
        detail = "Revenue below zero in the file";
      } else if (line.kind === "gross") {
        label = "Gross revenue";
        if (line.count > 1) detail = "Added up from " + plural(line.count, "row");
        else if (item.result.refunds !== 0) detail = "After refunds";
      } else if (line.kind === "deductions") {
        label = "Deductions";
        detail = percent(line.rate) + " of gross revenue";
      } else if (line.kind === "net") {
        label = "Net revenue";
      } else if (line.kind === "band" && line.flat) {
        label = "Share";
        detail = percent(line.rate) + " of net revenue";
      } else if (line.kind === "band") {
        var tier = tierName(line);
        label = "Share, " + tier.charAt(0).toLowerCase() + tier.slice(1);
        detail = percent(line.rate) + " of " + money(line.revenue);
      } else if (line.kind === "share") {
        label = "Share, all tiers";
        detail = line.tierMode === "marginal" ? "Each rate applies only to revenue inside its tier" : "The reached tier's rate applies to all revenue";
      } else if (line.kind === "guarantee") {
        label = "Minimum guarantee";
        detail = "Raises the payout from " + money(line.before) + " to " + money(line.after);
        if (line.clawback < 0) {
          detail = "Raises the share on revenue before refunds from " + money(line.before) + " to " + money(line.after) + ". The " + money(-line.clawback) + " that refunds took off the share still comes off";
        }
      } else if (line.kind === "adjust") {
        label = "Adjustment";
        detail = line.amount < 0 ? "A clawback, taken off after the minimum guarantee" : "Added after the minimum guarantee and before the cap";
        if (line.amount === 0) detail = "The lines add up to zero";
        line.parts.forEach(function (part) {
          detail += ". " + codeMoney(part.code, part.original) + " at " + rateText(part.code, part.rate);
        });
        line.ledger.slice(0, MAX_LEDGER_DETAIL).forEach(function (entry) {
          detail += ". From the adjustments file: " + (entry.code ? codeMoney(entry.code, entry.amount) : signedMoney(entry.amount)) + (entry.note ? ", " + entry.note : "");
        });
        if (line.ledger.length > MAX_LEDGER_DETAIL) detail += ". And " + plural(line.ledger.length - MAX_LEDGER_DETAIL, "more line") + " from the adjustments file";
      } else if (line.kind === "cap") {
        label = "Cap";
        detail = "Lowers the payout from " + money(line.before) + " to " + money(line.after);
      } else if (line.kind === "payout") {
        label = "Payout for this period";
      } else if (line.kind === "recoup") {
        label = "Advance recouped this period";
        detail = percent(line.rate) + " of the payout, and no more than the " + money(line.advance) + " of advance still unrecouped. It is not paid again, so " + money(line.after) + " of the payout is left";
        if (line.amount === 0) detail = "Nothing is recouped from a payout that is not above zero, or at a rate of 0%. " + money(line.advance) + " of advance is still unrecouped";
      } else if (line.kind === "advance") {
        label = "Unrecouped advance balance";
        detail = line.amount > 0 ? "What is left of the " + money(line.before) + " brought in. It is recouped from later payouts" : "The " + money(line.before) + " brought in is recouped in full";
        if (line.own !== undefined) detail = "What is left after every row of this partner in the file. This row left " + money(line.own);
      } else if (line.kind === "balance") {
        label = line.amount < 0 ? "Negative balance brought in" : "Held balance brought in";
        if (line.amount > 0) detail = "Owed from earlier periods";
        if (line.amount < 0) detail = "Left by a clawback in an earlier period";
      } else if (line.kind === "payable") {
        label = item.result.withholdingRate > 0 ? "Due now, before withholding" : "Paid now";
        if (line.onHold) detail = "The payment is on hold in the file, so " + money(line.total) + " is carried forward";
        else if (line.isOwed) detail = "The total of " + money(line.total) + " is below zero, so nothing is paid";
        else if (line.isHeld) detail = money(line.total) + " is under the " + money(line.threshold) + " payout threshold, so it is held";
        else if (item.result.balance > 0) detail = item.result.recouped > 0 ? "The payout less the recoupment, plus the held balance" : "The payout plus the held balance";
        else if (item.result.balance < 0) detail = item.result.recouped > 0 ? "The payout less the recoupment and the negative balance" : "The payout less the negative balance";
        else if (item.result.recouped > 0) detail = "The payout less what the advance recouped";
      } else if (line.kind === "withholding") {
        label = "Withholding";
        detail = percent(line.rate) + " of the amount due now, held back. Arithmetic only, not tax advice";
      } else if (line.kind === "paid") {
        label = "Paid now, after withholding";
      } else if (line.kind === "carry") {
        label = "Balance carried forward";
        if (line.amount < 0) detail = "A negative balance. It comes off later payouts";
      }
      return { label: label, detail: detail, amount: line.amount };
    });
    var terms = parts.terms.map(function (term) {
      var value;
      if (term.name === "tiers") value = tiersText(term).replace(/^Tiers /, "");
      else if (term.name === "rate" || term.name === "deductions" || term.name === "withholding" || term.name === "recoup") value = percent(term.value);
      else if (term.name === "hold") value = "On hold";
      else if (term.value !== null && term.value < 0) value = "Negative balance of " + money(-term.value);
      else value = term.value === null || term.value === 0 ? "None" : money(term.value);
      var source = term.fromFile ? "From the file" : "From the page";
      if (term.name === "balance" && !term.fromFile) source = "Not in the file";
      if (term.name === "advance" && !term.fromFile) source = "Carried from the period before";
      if (term.name === "recoup" && !term.fromFile) source = "Not in the file, so all of the payout";
      return { label: TERM_NAMES[term.name], value: value, source: source };
    });
    return { lines: lines, terms: terms };
  }

  // What a statement says about who the partner is, when the file has a
  // partner ID: the ID, and the names it had before the one shown.
  function partnerLines(item) {
    var lines = [];
    if (item.id === undefined) return lines;
    lines.push(["Partner ID", item.id]);
    if (item.names.length > 0) lines.push(["Earlier names", item.names.join("; ")]);
    return lines;
  }

  function headRow(titles) {
    var head = make("thead");
    var row = make("tr");
    titles.forEach(function (title) {
      var cell = make("th", "", title);
      cell.scope = "col";
      row.appendChild(cell);
    });
    head.appendChild(row);
    return head;
  }

  function wrapTable(table) {
    var wrap = make("div", "table-wrap");
    wrap.appendChild(table);
    return wrap;
  }

  // One partner's statement as nodes: the name, the note, the lines, and the
  // terms. Built node by node, like everything else on the page.
  function statementSheet(item) {
    var text = statementText(item);
    var sheet = make("div", "statement-sheet");
    sheet.appendChild(make("p", "statement-name", String(item.partner || "").trim() || "No name"));
    partnerLines(item).forEach(function (line) {
      sheet.appendChild(make("p", "statement-note", line[0] + ": " + line[1]));
    });
    sheet.appendChild(make("p", "statement-note", STATEMENT_NOTE));

    var lines = make("table");
    lines.appendChild(make("caption", "", "Payout for this period"));
    lines.appendChild(headRow(["Line", "Detail", "Amount"]));
    lines.querySelector("th:last-child").className = "amount";
    var lineRows = make("tbody");
    text.lines.forEach(function (line) {
      var row = make("tr");
      var name = make("th", "", line.label);
      name.scope = "row";
      row.appendChild(name);
      row.appendChild(make("td", "", line.detail));
      row.appendChild(make("td", "amount", money(line.amount)));
      lineRows.appendChild(row);
    });
    lines.appendChild(lineRows);
    sheet.appendChild(wrapTable(lines));

    var terms = make("table");
    terms.appendChild(make("caption", "", "Terms used"));
    terms.appendChild(headRow(["Term", "Value", "Source"]));
    var termRows = make("tbody");
    text.terms.forEach(function (term) {
      var row = make("tr");
      var name = make("th", "", term.label);
      name.scope = "row";
      row.appendChild(name);
      row.appendChild(make("td", "", term.value));
      row.appendChild(make("td", "", term.source));
      termRows.appendChild(row);
    });
    terms.appendChild(termRows);
    sheet.appendChild(wrapTable(terms));
    return sheet;
  }

  // Shows statements in place of the rest of the page. items holds one
  // partner, or every partner for printing them all. opener is the button
  // that asked, so focus can go back there.
  function showStatements(items, title, note, opener) {
    var body = byId("statement-body");
    body.textContent = "";
    items.forEach(function (item) {
      body.appendChild(statementSheet(item));
    });
    byId("statement-title").textContent = title;
    byId("statement-count").textContent = note;
    byId("statement-count").hidden = note === "";
    state.opener = opener;
    document.body.classList.add("statement-open");
    byId("statement").hidden = false;
    byId("statement-title").focus();
    window.scrollTo(0, 0);
  }

  function openStatement(item, opener) {
    if (!state.batch) return;
    showStatements([item], "Partner statement", "", opener);
  }

  // Lays out every partner's statement, one after the other, and opens the
  // print dialog. The stylesheet starts each partner on a new page. Nothing
  // leaves the page: no new window and no file.
  function printAll() {
    if (!state.batch) return;
    var all = state.batch.current.rows;
    if (all.length === 0) return;
    var items = all.slice(0, MAX_PRINT);
    var note = plural(items.length, "statement") + ", each on its own page when printed.";
    if (all.length > items.length) {
      note = "The first " + count.format(items.length) + " of " + count.format(all.length) + " statements are laid out, each on its own page when printed. The statements download has them all.";
    }
    showStatements(items, "All partner statements", note, byId("print-all"));
    window.print();
  }

  function closeStatement() {
    if (byId("statement").hidden) return;
    byId("statement").hidden = true;
    document.body.classList.remove("statement-open");
    byId("statement-body").textContent = "";
    var opener = state.opener;
    state.opener = null;
    if (opener && document.body.contains(opener)) opener.focus();
    else byId("batch-title").focus();
  }

  // One file with every partner's statement, a line of the file per line of
  // the statement.
  function exportStatements() {
    if (!state.batch) return;
    var rows = [["Partner", "Section", "Line", "Detail", "Amount"]];
    state.batch.current.rows.forEach(function (item) {
      var text = statementText(item);
      partnerLines(item).forEach(function (line) {
        rows.push([item.partner, "Partner", line[0], line[1], ""]);
      });
      text.lines.forEach(function (line) {
        rows.push([item.partner, "Statement", line.label, line.detail, cents2(line.amount)]);
      });
      text.terms.forEach(function (term) {
        rows.push([item.partner, "Terms used", term.label, term.value + " (" + term.source.toLowerCase() + ")", ""]);
      });
      rows.push([item.partner, "Note", STATEMENT_NOTE, "", ""]);
    });
    saveCsv(rows, "partner-statements.csv");
  }

  // Every download is built in the browser, written by the safe CSV writer,
  // and saved straight to the device.
  function saveCsv(rows, fileName) {
    var blob = new Blob(["\ufeff" + Csv.serialize(rows)], { type: "text/csv;charset=utf-8" });
    var url = URL.createObjectURL(blob);
    var link = make("a");
    link.href = url;
    link.download = fileName;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    setTimeout(function () {
      URL.revokeObjectURL(url);
    }, 1000);
  }

  byId("gross").addEventListener("input", update);
  byId("balance").addEventListener("input", update);
  byId("compare-on").addEventListener("change", update);
  byId("file").addEventListener("change", function (event) {
    loadFile(event.target.files[0], loadText, byId("file-error"), byId("file-status"));
    event.target.value = "";
  });
  byId("previous-file").addEventListener("change", function (event) {
    loadFile(event.target.files[0], loadPrevious, byId("previous-error"), byId("previous-status"));
    event.target.value = "";
  });
  byId("previous-sample").addEventListener("click", function () {
    loadPrevious(window.RevShareSample.previous.text, window.RevShareSample.previous.name);
  });
  byId("previous-clear").addEventListener("click", clearPrevious);
  byId("ledger-file").addEventListener("change", function (event) {
    loadFile(event.target.files[0], loadLedger, byId("ledger-error"), byId("ledger-status"));
    event.target.value = "";
  });
  byId("ledger-sample").addEventListener("click", function () {
    loadLedger(window.RevShareSample.adjustments.text, window.RevShareSample.adjustments.name);
  });
  byId("ledger-clear").addEventListener("click", clearLedger);
  byId("reporting").addEventListener("input", function () {
    state.shown = PAGE;
    renderBatch();
  });
  byId("export-periods").addEventListener("click", exportPeriods);
  byId("run-file").addEventListener("change", function (event) {
    loadFile(event.target.files[0], loadRun, byId("run-error"), byId("run-status"));
    event.target.value = "";
  });
  byId("run-sample").addEventListener("click", function () {
    loadRun(window.RevShareSample.periods.text, window.RevShareSample.periods.name);
  });
  byId("run-sample-terms").addEventListener("click", function () {
    loadRun(window.RevShareSample.periodTerms.text, window.RevShareSample.periodTerms.name);
  });
  byId("run-clear").addEventListener("click", clearRun);
  byId("export-run").addEventListener("click", exportRun);
  ["whatif-points", "whatif-boundary", "whatif-cap"].forEach(function (id) {
    byId(id).addEventListener("input", renderBatch);
  });
  byId("whatif-apply").addEventListener("click", applyWhatIf);
  byId("whatif-undo").addEventListener("click", undoWhatIf);
  byId("export-whatif").addEventListener("click", exportWhatIf);
  var drop = byId("drop");
  ["dragenter", "dragover"].forEach(function (name) {
    drop.addEventListener(name, function (event) {
      event.preventDefault();
      drop.classList.add("drop-over");
    });
  });
  ["dragleave", "drop"].forEach(function (name) {
    drop.addEventListener(name, function (event) {
      event.preventDefault();
      drop.classList.remove("drop-over");
    });
  });
  drop.addEventListener("drop", function (event) {
    loadFile(event.dataTransfer && event.dataTransfer.files[0], loadText, byId("file-error"), byId("file-status"));
  });
  // A file dropped outside the box would otherwise make the browser open it.
  ["dragover", "drop"].forEach(function (name) {
    window.addEventListener(name, function (event) {
      event.preventDefault();
    });
  });
  byId("sample").addEventListener("click", function () {
    loadText(window.RevShareSample.text, window.RevShareSample.name);
  });
  ["col-partner", "col-revenue", "row-mode", "prev-partner", "prev-revenue", "prev-payout", "prev-id", "ledger-partner", "ledger-amount", "ledger-note", "ledger-id", "run-partner", "run-period", "run-revenue", "run-id", "run-cumulative"]
    .concat(
      FILE_COLUMNS.concat(EXTRA_COLUMNS).map(function (column) {
        return column.id;
      }),
    )
    .forEach(function (id) {
      byId(id).addEventListener("change", function () {
        state.shown = PAGE;
        renderBatch();
      });
    });
  byId("more").addEventListener("click", function () {
    state.shown += PAGE;
    renderBatch();
  });
  byId("export").addEventListener("click", exportBatch);
  byId("export-statements").addEventListener("click", exportStatements);
  byId("print-all").addEventListener("click", printAll);
  byId("withholding").addEventListener("input", function () {
    state.shown = PAGE;
    renderBatch();
  });
  byId("growth").addEventListener("input", renderBatch);
  byId("statement-back").addEventListener("click", closeStatement);
  byId("statement-print").addEventListener("click", function () {
    window.print();
  });
  byId("statement").addEventListener("keydown", function (event) {
    if (event.key === "Escape") closeStatement();
  });
  ["inputs", "proposed-inputs"].forEach(function (id) {
    byId(id).addEventListener("submit", function (event) {
      event.preventDefault();
    });
  });

  // The chart is drawn at the width of its box, so it is redrawn when that changes.
  if (window.ResizeObserver) {
    new ResizeObserver(function () {
      if (Math.max(220, Math.floor(byId("chart").clientWidth)) !== state.chartWidth) drawChart();
    }).observe(byId("chart"));
  } else {
    window.addEventListener("resize", drawChart);
  }

  update();
})();
