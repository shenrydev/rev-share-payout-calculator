// Made-up partners for the "Try it with sample data" button. None of these
// companies exist and the amounts are invented. The file holds no
// rates between currencies. Those are typed on the page.
(function (root) {
  "use strict";

  root.RevShareSample = {
    name: "sample-partners.csv",
    text: [
      "Partner ID,Partner,Channel,Gross Revenue,Share Rate %,Deductions %,Minimum Guarantee,Payout Cap,Payout Threshold,Held Balance,Tiers,Currency,Adjustment,Withholding %,Hold",
      'P-101,Harbor Pine Media,Publisher,"$84,200.00",35%,,,"$25,000",,,',
      'P-102,Northgate Deals,Affiliate,"$61,750.50",,,,,,,',
      'P-103,Brightwell Reviews,Publisher,"$48,300.00",,,,,,,',
      'P-104,Copperline Creators,Creator,"$22,480.00",40%,,"$10,000",,,,',
      'P-105,Quill and Ledger Blog,Publisher,"$18,925.75",,,,,,,',
      'P-106,Summit Row Coupons,Affiliate,"$12,040.00",,,,,,,,,,10%,',
      'P-107,Tidewater Newsletter,Newsletter,"$9,310.00",,2%,,,,,',
      'P-108,Lanternfish Video,Creator,"$6,875.25",,,,,,,',
      'P-109,Old Mill Weekly,Newsletter,"$3,150.00",,,,,"$1,000",,',
      "P-110,Redfern Home Guides,Publisher,$940.00,,,,,,,,,,,yes",
      "P-111,Vireo Wellness Notes,Creator,$215.00,,,,,,$18.50,",
      "P-112,Halcyon Freight Digest,Newsletter,$0.00,,,,,,,",
      "P-113,Pikes Ridge Outdoors,Affiliate,pending,,,,,,,",
      "P-114,Marlowe Street Picks,Affiliate,$120.00,,,,,,$12.00,",
      'P-115,Juniper Lane Finds,Affiliate,"$4,400.00",140%,,,,,,',
      'P-116,Sable Creek Studio,Creator,"$58,600.00",,,,,,,20% to 10000; 30% to 50000; 40% above',
      "P-117,Fennel Yard Guides,Affiliate,$90.00,,,,,,,",
      "P-117,Fennel Yard Guides,Affiliate,$110.00,,,,,,,",
      'P-118,Wren Hollow Journal,Newsletter,"5,200.00",,,,,,,,EUR,',
      'P-119,Dapple Court Reviews,Publisher,"3,000.00",,,,,,,,GBP,',
      "P-120,Bramble Quay Deals,Affiliate,$640.00,,,$500,,,,,,-$700.00",
    ].join("\n"),
    // An adjustments file for the same made-up partners. One line names a
    // partner that is not in the partner file, one names a partner whose row
    // is skipped, and one has an amount that is not a number.
    adjustments: {
      name: "sample-adjustments.csv",
      text: [
        "Partner,Amount,Reason",
        '"Northgate Deals","-$1,250.00",Chargebacks from the spring promotion',
        "Northgate Deals,300.00,Bonus for a featured placement",
        "Lanternfish Video,-85.50,Duplicate order reversed",
        "wren hollow journal,150.00,Content fee in the partner's own currency",
        "Osprey Lane Digest,-40.00,Returned order from last period",
        "Pikes Ridge Outdoors,-20.00,Late refund",
        "Vireo Wellness Notes,to be confirmed,Disputed order",
      ].join("\n"),
    },
    // Three made-up periods in one file, for "Several periods in one run".
    // One partner is held under its threshold for two periods and paid in
    // the third, one brings in a held balance, one starts with a clawback,
    // one has two rows in a period, one has a row that is skipped, and one
    // joins in the second period.
    periods: {
      name: "sample-three-periods.csv",
      text: [
        "Partner,Period,Gross Revenue,Share Rate %,Minimum Guarantee,Payout Cap,Payout Threshold,Held Balance,Adjustment",
        'Harbor Pine Media,2026-01,"$84,200.00",35%,,"$25,000",,,',
        'Northgate Deals,2026-01,"$61,750.50",,,,,,',
        'Old Mill Weekly,2026-01,"$1,200.00",,,,"$1,000",,',
        "Vireo Wellness Notes,2026-01,$60.00,,,,,$18.50,",
        "Bramble Quay Deals,2026-01,$640.00,,$500,,,,-$700.00",
        "Fennel Yard Guides,2026-01,$90.00,,,,,,",
        "Fennel Yard Guides,2026-01,$110.00,,,,,,",
        "Pikes Ridge Outdoors,2026-01,$100.00,,,,,,",
        'Harbor Pine Media,2026-02,"$79,600.00",35%,,"$25,000",,,',
        'Northgate Deals,2026-02,"$66,300.00",,,,,,',
        'Old Mill Weekly,2026-02,"$1,500.00",,,,"$1,000",,',
        "Vireo Wellness Notes,2026-02,$70.00,,,,,,",
        "Bramble Quay Deals,2026-02,$640.00,,$500,,,,",
        "Pikes Ridge Outdoors,2026-02,pending,,,,,,",
        'Osprey Lane Digest,2026-02,"$2,750.00",,,,,,',
        'Harbor Pine Media,2026-03,"$88,000.00",35%,,"$25,000",,,',
        'Northgate Deals,2026-03,"$58,900.00",,,,,,',
        'Old Mill Weekly,2026-03,"$1,400.00",,,,"$1,000",,',
        "Vireo Wellness Notes,2026-03,$90.00,,,,,,",
        'Bramble Quay Deals,2026-03,"$1,900.00",,$500,,,,',
        "Pikes Ridge Outdoors,2026-03,$120.00,,,,,,",
        'Osprey Lane Digest,2026-03,"$3,100.00",,,,,,',
        "Fennel Yard Guides,2026-03,$40.00,,,,,,",
      ].join("\n"),
    },
    // Three made-up periods for year-to-date tiers, an advance, and a partner
    // ID. One partner has marginal tiers, one has whole tiers, and one
    // brings in an advance recouped at half of each payout and changes its
    // name in the third period while keeping its ID.
    periodTerms: {
      name: "sample-tiers-and-advance.csv",
      text: [
        "Partner ID,Partner,Period,Gross Revenue,Tiers,Advance,Recoupment %",
        'P-201,Kestrel Row Studio,2026-01,"$9,000.00",20% to 10000; 30% to 50000; 40% above,,',
        'P-202,Marrow Lane Books,2026-01,"$6,000.00",,"$5,000",50%',
        'P-203,Tansy Field Audio,2026-01,"$6,000.00",20% to 10000; 30% above (whole),,',
        'P-201,Kestrel Row Studio,2026-02,"$12,000.00",20% to 10000; 30% to 50000; 40% above,,',
        'P-202,Marrow Lane Books,2026-02,"$8,000.00",,"$5,000",50%',
        'P-203,Tansy Field Audio,2026-02,"$7,000.00",20% to 10000; 30% above (whole),,',
        'P-201,Kestrel Row Studio,2026-03,"$15,000.00",20% to 10000; 30% to 50000; 40% above,,',
        'P-202,Marrow Lane Press,2026-03,"$9,000.00",,"$5,000",50%',
        'P-203,Tansy Field Audio,2026-03,"$8,000.00",20% to 10000; 30% above (whole),,',
      ].join("\n"),
    },
    // A payouts file as this page writes it, for the same made-up partners one
    // period earlier. It was made by running the page on invented revenue.
    previous: {
      name: "sample-last-period-payouts.csv",
      text: [
        "Partner,Gross revenue,Deductions,Net revenue,Payout,Held balance in,Paid now,Held,Balance to carry forward,Effective rate %,Status,Share type,Share rate %,Tiers,Deductions %,Minimum guarantee,Cap,Payout threshold,Terms from the file,Refunds,Clawback from refunds,Adjustment applied,Original currency,Original gross revenue,Rate used",
        'Harbor Pine Media,79600,3980,75620,25000,0,25000,0,0,31.41,"Pay, at the cap",Flat,35,,5,0,25000,50,"Share rate, cap",0,0,0,,,',
        "Northgate Deals,66300,3315,62985,18895.5,0,18895.5,0,0,28.5,Pay,Flat,30,,5,0,,50,None,0,0,0,,,",
        "Brightwell Reviews,41850,2092.5,39757.5,11927.25,0,11927.25,0,0,28.5,Pay,Flat,30,,5,0,,50,None,0,0,0,,,",
        'Copperline Creators,27900,1395,26505,10602,0,10602,0,0,38,Pay,Flat,40,,5,10000,,50,"Share rate, guarantee",0,0,0,,,',
        "Quill and Ledger Blog,17240.5,862.03,16378.48,4913.54,0,4913.54,0,0,28.5,Pay,Flat,30,,5,0,,50,None,0,0,0,,,",
        "Summit Row Coupons,13100,655,12445,3733.5,0,3733.5,0,0,28.5,Pay,Flat,30,,5,0,,50,None,0,0,0,,,",
        "Tidewater Newsletter,8450,169,8281,2484.3,0,2484.3,0,0,29.4,Pay,Flat,30,,2,0,,50,Deductions,0,0,0,,,",
        "Lanternfish Video,7020,351,6669,2000.7,0,2000.7,0,0,28.5,Pay,Flat,30,,5,0,,50,None,0,0,0,,,",
        "Old Mill Weekly,3600,180,3420,1026,0,1026,0,0,28.5,Pay,Flat,30,,5,0,,1000,Threshold,0,0,0,,,",
        "Redfern Home Guides,1180,59,1121,336.3,0,336.3,0,0,28.5,Pay,Flat,30,,5,0,,50,None,0,0,0,,,",
        'Vireo Wellness Notes,40,2,38,11.4,7.1,0,11.4,18.5,28.5,"Held, under threshold",Flat,30,,5,0,,50,None,0,0,0,,,',
        "Halcyon Freight Digest,310,15.5,294.5,88.35,0,88.35,0,0,28.5,Pay,Flat,30,,5,0,,50,None,0,0,0,,,",
        'Marlowe Street Picks,20,1,19,5.7,6.3,0,5.7,12,28.5,"Held, under threshold",Flat,30,,5,0,,50,None,0,0,0,,,',
        "Sable Creek Studio,52400,2620,49780,13934,0,13934,0,0,26.59,Pay,Tiers,,20% to 10000; 30% to 50000; 40% above (marginal),5,0,,50,Tiers,0,0,0,,,",
        "Osprey Lane Digest,2750,137.5,2612.5,783.75,0,783.75,0,0,28.5,Pay,Flat,30,,5,0,,50,None,0,0,0,,,",
      ].join("\r\n"),
    },
  };
})(typeof globalThis !== "undefined" ? globalThis : this);
