// State presets for the power bill analyser. Every number is a starting
// value: the client's own bill overrides it on the page.
// src: 'order'  = read in the regulator's or discom's own document
//      'report' = a published summary of the order; check before quoting
//      'est'    = land2grid planning estimate; replace before quoting
// Rates are Rs per unit. Voltage keys are the client's supply voltage (kV).
(function (root) {
  var S = {};
  var evening = [[6, 10], [18, 22]];

  S.AP = {
    name: 'Andhra Pradesh', kvah: true, yield: 1500, lat: 16.5,
    industry: { '11': 6.30, '33': 5.85, '132': 5.40 }, commercial: { '11': 7.65, '33': 6.95, '132': 6.70 },
    overEnergy: { all: false, steps: [[1.2, 1.5], [2, 2]] },
    intensive: { energy: { '11': 5.80, '33': 5.35, '132': 4.95 }, css: { '11': 1.58, '33': 0.36, '132': 0.31 }, tod: [], who: 'Ferro alloy, aluminium, polysilicon, PV ingot or cell plant' },
    demand: { industry: 475, commercial: 475 }, minDemand: 0.8, excess: 2,
    tod: {
      industry: [
        { months: [2, 3, 4, 5, 9, 10], hours: evening, add: 1.5 },
        { months: [1, 6, 7, 8, 11, 12], hours: evening, add: 1.0 },
        { hours: [[10, 15], [0, 6]], add: -0.75 }],
      commercial: [{ hours: [[18, 22]], add: 1.0 }]
    },
    todText: { industry: 'Peak 6 to 10 am and 6 to 10 pm: ₹1.00 to ₹1.50 more. 10 am to 3 pm and midnight to 6 am: ₹0.75 less.', commercial: '6 to 10 pm: ₹1.00 more.' },
    other: 0.46, tax: 0, onsiteFixed: 15, netMeterCap: 500, green: [0.75, 'order'],
    oa: { wheeling: { '11': 1.00, '33': 0.47, '132': 0 }, lossLocal: { '11': 0.0629, '33': 0.0297, '132': 0 }, lossGrid: { '11': 0.0867, '33': 0.058, '132': 0.0292 },
      txKw: 201.8, css: { industry: { '11': 1.89, '33': 1.54, '132': 1.37 }, commercial: { '11': 2.09, '33': 2.28, '132': 1.69 } }, as: 0, bank: 0.08, bankCap: 0.3 },
    src: { tariff: 'order', charges: 'order', other: 'est', bank: 'report' },
    notes: 'Tariff, billing rules, wheeling, transmission and surcharge are from the APERC order for FY2026-27 (surcharge is the APSPDCL figure). "Other charges" assumes the ₹0.40 fuel adjustment and ₹0.06 duty; use the bill. Net metering is capped at 500 kW.',
    links: [['APERC tariff order FY2026-27 (466 pages, APCPDCL)', 'https://www.apcpdcl.in/pdf/RST-Order-for-FY-2026-27.pdf'],
      ['APERC wheeling order, 2024-25 to 2028-29', 'https://aperc.gov.in/admin/upload/PressNoteonMultiYearOrderontheDeterminationofWheelingTariffsofDISCOMSsnetworkforthe5thControlperiodFY202425toFY202829.pdf']]
  };

  S.TG = {
    name: 'Telangana', kvah: true, yield: 1500, lat: 17.4,
    industry: { '11': 7.65, '33': 7.15, '132': 6.65 }, commercial: { '11': 8.80, '33': 8.00, '132': 7.80 },
    demand: { industry: 500, commercial: 500 }, minDemand: 0.8, excess: 2, overEnergy: { all: true, steps: [[1.2, 1.15], [2, 1.2]] },
    tod: { all: [{ hours: evening, add: 1.5 }, { hours: [[10, 18]], add: -0.5 }] },
    todText: { all: '6 to 10 am and 6 to 10 pm: ₹1.50 more. 10 am to 6 pm: ₹0.50 less.' },
    other: 0.06, tax: 0, onsiteFixed: 19.77, netMeterCap: 500,
    oa: { wheeling: null, lossLocal: null, lossGrid: null, txKw: null,
      css: { industry: { '11': 1.98, '33': 1.73, '132': 1.62 }, commercial: { '11': 2.33, '33': 2.04, '132': 2.34 } }, as: 0.82, bank: 0.08, bankCap: 0.3 },
    src: { tariff: 'order', charges: 'missing', other: 'est', bank: 'est' },
    notes: 'Tariff and surcharge are from the TGERC order for FY2026-27 (TGSPDCL). Wheeling, transmission and losses for this year could not be confirmed, so off-site solar stays blank until you enter them. The 80% billing demand floor is an estimate.',
    links: [['TGSPDCL website, for the FY2026-27 tariff schedule', 'https://tgsouthernpower.org/'],
      ['Additional surcharge, November 2026 to March 2027', 'https://solarquarter.com/2026/11/03/telangana-approves-inr-0-82-kwh-additional-surcharge-on-open-access-consumers-for-november-2026-march-2027/']]
  };

  S.KA = {
    name: 'Karnataka', kvah: false, yield: 1550, lat: 13.5,
    industry: { '11': 6.70, '33': 6.68, '132': 6.67 }, commercial: { '11': 6.90, '33': 6.88, '132': 6.87 },
    demand: { industry: 365, commercial: 390 }, minDemand: 0.9, excess: 2,
    tod: { all: [{ months: [12, 1, 2, 3, 4, 5, 6], hours: [[6, 9], [18, 22]], add: 1 }, { months: [12, 1, 2, 3, 4, 5, 6], hours: [[22, 24], [0, 6]], add: -1 }] },
    todText: { all: 'December to June: ₹1.00 more from 6 to 9 am and 6 to 10 pm, ₹1.00 less from 10 pm to 6 am.' },
    other: 0.35, tax: 0.09, onsiteFixed: 0, netMeterCap: null,
    oa: { wheeling: { '11': 0.29, '33': 0.29, '132': 0 }, lossLocal: { '11': 0.0276, '33': 0.0276, '132': 0 }, lossGrid: { '11': 0.055, '33': 0.055, '132': 0.0282 },
      txKw: 238.585, css: { industry: { '11': 1.86, '33': 1.86, '132': 1.86 }, commercial: { '11': 1.89, '33': 1.89, '132': 1.89 } }, as: 0.40, bank: 0.08, bankCap: 1 },
    src: { tariff: 'report', charges: 'report', other: 'report', bank: 'report' },
    notes: 'Rates are from press reports of the KERC review order of 3 March 2026, reported as applying from April 2026. The 2025 order had set ₹6.60 for industry and ₹5.70 for commercial, so check which rate the bill shows. BESCOM also adds a true-up charge of 56 paise a unit from May 2026 to April 2027, which is left out here because it is temporary. Wheeling and losses are for BESCOM.',
    links: [['KERC March 2026 review, ETV Bharat', 'https://www.etvbharat.com/en/state/kerc-hikes-commercial-industrial-power-tariffs-from-april-prahlad-joshi-says-anti-industry-govt-enn26030403888'], ['BESCOM true-up charge, Daijiworld', 'https://daijiworld.com/news/newsDisplay?newsID=1312204'], ['KERC 2025 order rates FY2026-27 and FY2027-28', 'https://hrecs.co.in/app/documents/TariffRates2026-27-28.pdf'], ['ClimeQuant open access tracker', 'https://climequant.com/tracker']]
  };

  S.TN = {
    name: 'Tamil Nadu', kvah: false, yield: 1550, lat: 11.5,
    industry: { '11': 7.50, '33': 7.50, '132': 7.50 }, commercial: { '11': 9.40, '33': 9.40, '132': 9.40 },
    demand: { industry: 608, commercial: 608 }, minDemand: 0.9, excess: 2,
    tod: { all: [{ hours: evening, mul: 0.25 }, { hours: [[22, 24], [0, 5]], mul: -0.05 }] },
    todText: { all: '6 to 10 am and 6 to 10 pm: 25% more. 10 pm to 5 am: 5% less.' },
    other: 0, tax: 0.05, onsiteFixed: 0, netMeterCap: null,
    oa: { wheeling: { '11': 1.04, '33': 1.04, '132': 0 }, lossLocal: { '11': 0.05, '33': 0.04, '132': 0 }, lossGrid: { '11': 0.08, '33': 0.07, '132': 0.03 },
      txUnit: 1.22, css: { industry: { '11': 1.99, '33': 1.99, '132': 1.99 }, commercial: { '11': 2.57, '33': 2.57, '132': 2.57 } }, as: 0.63, bank: 0.08, bankCap: 0.3 },
    src: { tariff: 'report', charges: 'report', other: 'est', bank: 'report' },
    notes: 'TNERC kept tariffs unchanged for FY2026-27. Losses are planning estimates. On-site solar on HT supply can attract a network charge that is not included here; confirm with TNPDCL.',
    links: [['Tamil Nadu tariff decoded', 'https://pwrnxt.in/blog/tamil-nadu-ci-tariff-decoded'], ['TNERC keeps tariffs unchanged for FY2026-27', 'https://solarquarter.com/2026/12/08/tnerc-keeps-electricity-tariffs-unchanged-for-fy-2026-27-despite-3-48-cpi-hike-in-tamil-nadu/'], ['Tamil Nadu open access charges FY2026-27', 'https://www.sunwavetech.com/blog/tamil-nadu-open-access-solar-charges-fy2026-27']]
  };

  S.MH = {
    name: 'Maharashtra (MSEDCL)', kvah: true, yield: 1500, lat: 19.0,
    industry: { '11': 9.25, '33': 9.25, '132': 8.44 }, commercial: { '11': 14.53, '33': 14.53, '132': 13.72 },
    demand: { industry: 650, commercial: 650 }, minDemand: 0.75, excess: 1.5, todBase: { industry: 8.44, commercial: 13.72 },
    tod: { all: [{ hours: [[17, 24]], mul: 0.25 }, { months: [10, 11, 12, 1, 2, 3], hours: [[9, 17]], mul: -0.25 }, { months: [4, 5, 6, 7, 8, 9], hours: [[9, 17]], mul: -0.15 }] },
    todText: { all: '5 pm to midnight: 25% more. 9 am to 5 pm: 25% less from October to March, 15% less from April to September.' },
    other: 0, tax: 0.075, onsiteFixed: 0, netMeterCap: 1000,
    oa: { wheeling: { '11': 0.81, '33': 0.81, '132': 0 }, lossLocal: { '11': 0.075, '33': 0.075, '132': 0 }, lossGrid: { '11': 0.105, '33': 0.105, '132': 0.0326 },
      txUnit: 1.04, css: { industry: { '11': 2.11, '33': 2.11, '132': 2.11 }, commercial: null }, as: 0, bank: 0.08, bankCap: 0.3 },
    src: { tariff: 'report', charges: 'report', other: 'est', bank: 'report' },
    alert: ['Maharashtra notified new renewable rules in December 2026. New solar above 100 kW must come with storage, and banking is matched in shorter time slots. The storage size is not confirmed here, so its cost is not in these figures.', 'SolarQuarter, 25 December 2026', 'https://solarquarter.com/2026/12/25/merc-notifies-seven-renewable-energy-regulations-2026-to-strengthen-maharashtras-clean-energy-and-storage-framework/'],
    notes: 'Energy rate includes the ₹0.81 wheeling charge that appears on HT bills. Duty is a planning estimate; use the bill. The third-party surcharge for commercial users was not found, so that option stays blank for them.',
    links: [['Maharashtra HT tariff FY2026-27', 'https://konduktor.in/maharashtra-electricity-tariff'], ['MERC order, Case 75 of 2025', 'https://www.mahadiscom.in/wp-content/uploads/2026/07/Tariff-Order_Case-No.-75-of-2025-dated-25th-March-2026.pdf'], ['Maharashtra open access charges FY2026-27', 'https://www.sunwavetech.com/blog/maharashtra-open-access-solar-charges-fy2026-27']]
  };

  S.GJ = {
    name: 'Gujarat', kvah: false, yield: 1600, lat: 22.5,
    industry: { '11': 4.25, '33': 4.23, '132': 4.21 }, commercial: { '11': 4.25, '33': 4.23, '132': 4.21 },
    bands: [{ upTo: 500, rate: 4.00, peakAdd: 0.45 }, { upTo: 2500, rate: 4.20, peakAdd: 0.85 }, { upTo: Infinity, rate: 4.30, peakAdd: 0.85 }], voltageFactor: { '11': 0.99, '33': 0.985, '132': 0.98 },
    demandSlabs: [[500, 150], [1000, 260], [Infinity, 475]], demand: { industry: 475, commercial: 475 }, minDemand: 0.85, excess: 1.17,
    tod: { all: [{ hours: [[7, 11], [18, 22]], add: 0.85 }, { hours: [[11, 17]], add: -0.60 }] },
    todText: { all: '7 to 11 am and 6 to 10 pm: ₹0.85 more, or ₹0.45 up to 500 kVA. 11 am to 5 pm: ₹0.60 less.' },
    other: 2.30, tax: 0.15, onsiteFixed: 0, netMeterCap: null,
    oa: { wheeling: { '11': 0.2352, '33': 0.2352, '132': 0 }, lossLocal: { '11': 0.065, '33': 0.065, '132': 0 }, lossGrid: { '11': 0.10, '33': 0.10, '132': 0.037 },
      txKw: 117.4, css: { industry: { '11': 1.33, '33': 1.33, '132': 1.33 }, commercial: { '11': 1.33, '33': 1.33, '132': 1.33 } }, as: 0.99, bank: 0.08, bankCap: 0.3, bankFee: 1.0 },
    src: { tariff: 'order', charges: 'report', other: 'est', bank: 'report' },
    notes: 'HTP-I rates from the GERC schedule effective 1 April 2026. The energy rate depends on billing demand: ₹4.00 up to 500 kVA, ₹4.20 up to 2,500 and ₹4.30 above, less a voltage rebate. The fuel adjustment (₹2.30) and duty (15%) are planning estimates and are a large part of a Gujarat bill, so always take them from the bill.',
    links: [['GERC tariff schedule from 1 April 2026', 'https://gercin.org/wp-content/uploads/2026/03/Tariff-Schedule-of-DGVCL-MGVCL-PGVCL-UGVCL-w.e.f.-01.04.2026.pdf'], ['ClimeQuant open access tracker', 'https://climequant.com/tracker']]
  };

  S.AS = {
    name: 'Assam', kvah: false, yield: 1300, lat: 26.2,
    industry: { '11': 8.09, '33': 7.97, '132': 7.85 }, commercial: { '11': 9.04, '33': 8.90, '132': 8.77 },
    demand: { industry: 280, commercial: 210 }, minDemand: 1, excess: 3,
    tod: { all: [{ hours: [[17, 22]], mul: 0.2 }, { hours: [[9, 17]], mul: -0.2 }] },
    todText: { all: '5 to 10 pm: 20% more. 9 am to 5 pm: 20% less.' },
    other: 0, tax: 0.05, green: [1.00, 'report'], onsiteFixed: 0, netMeterCap: null,
    oa: { wheeling: { '11': null, '33': 0.27, '132': 0 }, lossLocal: { '11': 0.11, '33': 0.05, '132': 0 }, lossGrid: { '11': 0.14, '33': 0.083, '132': 0.033 },
      txKw: null, css: { industry: { '11': 1.81, '33': 1.81, '132': 1.81 }, commercial: { '11': 1.81, '33': 1.81, '132': 1.81 } }, as: 0, bank: 0.08, bankCap: 0.3 },
    src: { tariff: 'order', charges: 'order', other: 'est', bank: 'est' },
    notes: 'HT Industries-II, option 1. The daytime rate is 20% lower, which cuts what solar saves compared with the flat ₹8.09 rate. Consumers may opt out of time-of-day rates. The 11 kV wheeling charge and transmission charge were not found.',
    links: [['APDCL tariff notice FY2026-27', 'https://www.apdcl.org/website/docs/acts_and_rules/TariffnoticeforFY2026-27.pdf'], ['Green tariff premium, Ember', 'https://ember-energy.org/latest-insights/indian-states-electricity-transition-set-2026/dimension-3-market-enablers/']]
  };

  S.XX = {
    name: 'Another state', kvah: false, yield: 1450, lat: 20,
    industry: { '11': 7.5, '33': 7.3, '132': 7.1 }, commercial: { '11': 8.5, '33': 8.3, '132': 8.1 },
    demand: { industry: 400, commercial: 400 }, minDemand: 0.8, excess: 2,
    tod: { all: [{ hours: [[18, 22]], add: 0 }, { hours: [[9, 17]], add: 0 }] }, todText: { all: 'None set. Enter the peak and solar-hour differences from the bill.' },
    other: 0, tax: 0, onsiteFixed: 0, netMeterCap: null,
    oa: { wheeling: null, lossLocal: null, lossGrid: null, txKw: null, css: null, as: null, bank: 0.08, bankCap: 0.3 },
    src: { tariff: 'missing', charges: 'missing', other: 'missing', bank: 'est' },
    notes: 'No preset for this state. Enter the rates from the bill; add open access charges to see off-site solar.', links: []
  };

  root.L2G_STATES = S;
})(typeof window !== 'undefined' ? window : globalThis);
