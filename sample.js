// Made-up partners for the "Try it with sample data" button. None of these
// companies exist and the amounts are invented.
(function (root) {
  "use strict";

  root.RevShareSample = {
    name: "sample-partners.csv",
    text: [
      "Partner ID,Partner,Channel,Gross Revenue",
      'P-101,Harbor Pine Media,Publisher,"$84,200.00"',
      'P-102,Northgate Deals,Affiliate,"$61,750.50"',
      'P-103,Brightwell Reviews,Publisher,"$48,300.00"',
      'P-104,Copperline Creators,Creator,"$22,480.00"',
      'P-105,Quill and Ledger Blog,Publisher,"$18,925.75"',
      'P-106,Summit Row Coupons,Affiliate,"$12,040.00"',
      'P-107,Tidewater Newsletter,Newsletter,"$9,310.00"',
      'P-108,Lanternfish Video,Creator,"$6,875.25"',
      'P-109,Old Mill Weekly,Newsletter,"$3,150.00"',
      "P-110,Redfern Home Guides,Publisher,$940.00",
      "P-111,Vireo Wellness Notes,Creator,$215.00",
      "P-112,Halcyon Freight Digest,Newsletter,$0.00",
      "P-113,Pikes Ridge Outdoors,Affiliate,pending",
    ].join("\n"),
  };
})(typeof globalThis !== "undefined" ? globalThis : this);
