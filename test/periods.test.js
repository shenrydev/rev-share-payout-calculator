// Comparing this period with last period, partner by partner.
const test = require("node:test");
const assert = require("node:assert/strict");
const { comparePeriods } = require("../payout.js");

const cents = (value) => (value === null ? null : Math.round(value * 100) / 100);

test("each partner gets the change in revenue and payout, as an amount and a percent", () => {
  const result = comparePeriods(
    [
      { partner: "Alder Row Test", gross: 1200, payout: 360 },
      { partner: "Birch Lane Test", gross: 800, payout: 200 },
    ],
    [
      { partner: "Alder Row Test", gross: 1000, payout: 300 },
      { partner: "Birch Lane Test", gross: 1000, payout: 320 },
    ],
  );
  assert.deepEqual(result.rows, [
    { partner: "Alder Row Test", status: "both", previousGross: 1000, gross: 1200, grossChange: 200, grossPercent: 20, previousPayout: 300, payout: 360, payoutChange: 60, payoutPercent: 20 },
    { partner: "Birch Lane Test", status: "both", previousGross: 1000, gross: 800, grossChange: -200, grossPercent: -20, previousPayout: 320, payout: 200, payoutChange: -120, payoutPercent: -37.5 },
  ]);
  assert.deepEqual(result.counts, { both: 2, added: 0, dropped: 0 });
  assert.deepEqual(result.totals, {
    previousGross: 2000,
    gross: 2000,
    previousPayout: 620,
    payout: 560,
    grossChange: 0,
    grossPercent: 0,
    payoutChange: -60,
    payoutPercent: (-60 / 620) * 100,
  });
});

test("new partners and partners that dropped out are named, in a steady order", () => {
  const result = comparePeriods(
    [
      { partner: "Cedar Gate Test", gross: 500, payout: 150 },
      { partner: "Alder Row Test", gross: 1200, payout: 360 },
    ],
    [
      { partner: "Dune Path Test", gross: 400, payout: 120 },
      { partner: "Alder Row Test", gross: 1000, payout: 300 },
      { partner: "Elm Court Test", gross: 0, payout: 50 },
    ],
  );
  assert.deepEqual(result.rows.map((row) => [row.partner, row.status]), [
    ["Cedar Gate Test", "new"],
    ["Alder Row Test", "both"],
    ["Dune Path Test", "dropped"],
    ["Elm Court Test", "dropped"],
  ]);
  const [added, , dropped, zero] = result.rows;
  // A new partner has no last period, and no percent.
  assert.deepEqual([added.previousGross, added.gross, added.grossChange, added.grossPercent], [null, 500, 500, null]);
  assert.deepEqual([added.previousPayout, added.payout, added.payoutChange, added.payoutPercent], [null, 150, 150, null]);
  // A dropped partner has no this period. Its revenue is down by all of it.
  assert.deepEqual([dropped.previousGross, dropped.gross, dropped.grossChange, dropped.grossPercent], [400, null, -400, -100]);
  assert.deepEqual([dropped.previousPayout, dropped.payout, dropped.payoutChange, dropped.payoutPercent], [120, null, -120, -100]);
  assert.deepEqual([zero.grossChange, zero.grossPercent, zero.payoutPercent], [0, null, -100]);
  assert.deepEqual(result.counts, { both: 1, added: 1, dropped: 2 });
  assert.equal(result.totals.grossChange, 300);
  assert.equal(result.totals.payoutChange, 40);
});

test("a percent is only given when last period's amount is above zero", () => {
  const result = comparePeriods(
    [
      { partner: "A", gross: 100, payout: 30 },
      { partner: "B", gross: 100, payout: 30 },
      { partner: "C", gross: 0, payout: 0 },
    ],
    [
      { partner: "A", gross: 0, payout: 0 },
      { partner: "B", gross: -50, payout: -15 },
      { partner: "C", gross: 0, payout: 0 },
    ],
  );
  assert.deepEqual(result.rows.map((row) => [row.grossPercent, row.payoutPercent]), [[null, null], [null, null], [null, null]]);
  assert.deepEqual(result.rows.map((row) => row.payoutChange), [30, 45, 0]);
  // Never a division by zero, so never Infinity or NaN.
  for (const row of result.rows) for (const value of Object.values(row)) assert.ok(value === null || typeof value === "string" || Number.isFinite(value));
  const empty = comparePeriods([], []);
  assert.deepEqual(empty.rows, []);
  assert.equal(empty.totals.grossPercent, null);
});

test("a payout that went from paid to a negative balance shows as a fall", () => {
  const [row] = comparePeriods([{ partner: "A", gross: 640, payout: -200 }], [{ partner: "A", gross: 800, payout: 500 }]).rows;
  assert.equal(row.payoutChange, -700);
  assert.equal(row.payoutPercent, -140);
});

test("names match without letter case or outer spaces, and rows of one partner are added up", () => {
  const result = comparePeriods(
    [
      { partner: "Harbor Test", gross: 100, payout: 30 },
      { partner: " harbor test ", gross: 50, payout: 15 },
      { partner: "Harbor  Test", gross: 1, payout: 1 },
    ],
    [{ partner: "HARBOR TEST", gross: 100, payout: 30 }],
  );
  assert.deepEqual(result.rows.map((row) => [row.partner, row.status, row.gross, row.payout]), [
    ["Harbor Test", "both", 150, 45],
    ["Harbor  Test", "new", 1, 1],
  ]);
  assert.equal(result.rows[0].grossPercent, 50);
});

test("rows with no partner name cannot be matched, so they are left out and counted", () => {
  const result = comparePeriods(
    [
      { partner: "", gross: 100, payout: 30 },
      { partner: "   ", gross: 100, payout: 30 },
      { partner: "A", gross: 100, payout: 30 },
    ],
    [
      { partner: null, gross: 70, payout: 20 },
      { partner: "A", gross: 100, payout: 30 },
    ],
  );
  assert.equal(result.rows.length, 1);
  assert.deepEqual(result.unnamed, { current: 2, previous: 1 });
  assert.equal(result.totals.gross, 100);
});

test("names that look like object keys are still just names", () => {
  const names = ["__proto__", "constructor", "toString", "hasOwnProperty"];
  const result = comparePeriods(
    names.map((partner) => ({ partner, gross: 10, payout: 3 })),
    names.map((partner) => ({ partner, gross: 5, payout: 1 })),
  );
  assert.deepEqual(result.rows.map((row) => [row.partner, row.status, row.grossChange]), names.map((name) => [name, "both", 5]));
});

test("rounding: changes are differences of the full numbers, rounded once when shown", () => {
  const [row] = comparePeriods([{ partner: "A", gross: 100.005, payout: 33.335 }], [{ partner: "A", gross: 99.994, payout: 33.324 }]).rows;
  // Rounded first, the payout change would be 33.34 - 33.32 = 0.02.
  assert.equal(cents(row.payoutChange), 0.01);
  assert.equal(cents(row.grossChange), 0.01);
  assert.equal(cents(row.grossPercent), 0.01);
});

test("50,000 partners on each side are compared quickly", () => {
  const now = [];
  const then = [];
  for (let i = 0; i < 50000; i++) {
    now.push({ partner: "Partner " + i, gross: i, payout: i / 3 });
    then.push({ partner: "partner " + (i + 100), gross: i, payout: i / 4 });
  }
  const started = Date.now();
  const result = comparePeriods(now, then);
  assert.ok(Date.now() - started < 2000);
  assert.deepEqual(result.counts, { both: 49900, added: 100, dropped: 100 });
});
