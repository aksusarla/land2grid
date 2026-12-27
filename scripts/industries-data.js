/**
 * Content for the eight industry pages in industries/.
 * scripts/industries.js turns this file into static HTML.
 *
 * Rules for editing:
 *  - Every number needs a source: put it in SOURCES and cite it as [key].
 *  - Never write a savings figure, a tariff or a client name here.
 *  - Say what a figure covers and its year. Say so when it is not Indian.
 *  - Checked on: change CHECKED when the figures and rules are re-read.
 */
'use strict';

const CHECKED = '27 December 2026';

const SOURCES = {
  pat: { t: 'Bureau of Energy Efficiency, evaluation of PAT cycle 1 (large plants, 2014-15 data)', u: 'https://www.beeindia.gov.in/sites/default/files/Consolidated%20Report%282%29.pdf' },
  tericem: { t: 'TERI, Decarbonisation Roadmap for the Indian Cement Sector (2020-21 data)', u: 'https://teriin.org/files/Decarbonisation-Roadmap-for-the-Indian-Cement-Sector.pdf' },
  rco: { t: 'Ministry of Power, notification S.O. 4421(E), 27 September 2025 (Renewable Consumption Obligation)', u: 'https://beeindia.gov.in/sites/default/files/RCO_amendment_notification_dt_27th_Sept_2025.pdf' },
  ccts: { t: 'Press Information Bureau, emission intensity targets for 208 more industries, 22 January 2026', u: 'https://www.pib.gov.in/PressReleasePage.aspx?PRID=2217239' },
  icap: { t: 'International Carbon Action Partnership, India notifies emission intensity targets', u: 'https://icapcarbonaction.com/en/news/india-notifies-emission-intensity-targets-nine-sectors-under-carbon-credit-trading-scheme' },
  steelccts: { t: 'Down To Earth, iron and steel under the carbon credit trading scheme, 14 July 2026', u: 'https://www.downtoearth.org.in/economy/indias-iron-and-steel-sector-moves-closer-to-ccts-compliance-will-larger-decarbonisation-follow' },
  cbam: { t: 'European Commission, CBAM questions and answers', u: 'https://taxation-customs.ec.europa.eu/document/download/013fa763-5dce-4726-a204-69fec04d5ce2_en?filename=CBAM_Questions+and+Answers.pdf' },
  tod: { t: 'Press Information Bureau, time-of-day tariff and smart metering rules, June 2023', u: 'https://pib.gov.in/PressReleasePage.aspx?PRID=1934673' },
  geoa: { t: 'Press Information Bureau, Green Energy Open Access Rules, 2022', u: 'https://pib.gov.in/PressReleasePage.aspx?PRID=1842737' },
  captive: { t: 'Press Information Bureau, Electricity (Amendment) Rules, 2026, 14 March 2026', u: 'https://pib.gov.in/PressReleasePage.aspx?PRID=2240205' },
  brsr: { t: 'SEBI circular, 12 July 2023 (BRSR Core glide path)', u: 'https://nsearchives.nseindia.com/web/sites/default/files/inline-files/SEBI_Circular_12072023.pdf' },
  vea: { t: 'VEA and P. H. Tiemann, 5,359 industrial load profiles, Germany, 2016 (CC BY 4.0)', u: 'https://zenodo.org/records/13910298' },
  uci: { t: 'Steel Industry Energy Consumption, UCI Machine Learning Repository, South Korea, 2018 (CC BY 4.0)', u: 'https://archive.ics.uci.edu/dataset/851/steel+industry+energy+consumption' },
  epi: { t: 'Bureau of Energy Efficiency, energy benchmarks for commercial buildings (1,160 buildings)', u: 'https://www.beeindia.gov.in/sites/default/files/Flyer_22nd%20Jan.pdf' },
  mallstar: { t: 'Bureau of Energy Efficiency, star rating scheme for shopping malls', u: 'https://beeindia.gov.in/sites/default/files/BEE%20Star%20Rating%20-%20Shopping%20Mall.pdf' },
  hospstar: { t: 'Bureau of Energy Efficiency, star rating scheme for hospital buildings', u: 'https://beeindia.gov.in/sites/default/files/Scheme%20for%20Hospital%20Building%20Star%20Rating.pdf' },
  hospguide: { t: 'Bureau of Energy Efficiency, Energy Efficiency in Hospitals: Best Practice Guide, 2009', u: 'https://www.beeindia.gov.in/sites/default/files/HospitalEnergyEfficiencyBestPracticesGuide.pdf' },
  hospsurvey: { t: 'National Centre for Disease Control, National Hospital Energy Consumption Survey', u: 'https://ncdc.mohfw.gov.in/wp-content/uploads/2024/06/Towards-Climate-Smart-Hospitals_National-Hospital-Energy-Consumption-Survey.pdf' },
  scenario: { t: 'Bureau of Energy Efficiency, India Energy Scenario 2024-25', u: 'https://beeindia.gov.in/sites/default/files/India_Energy_Scenario_Report_2024-25.pdf' },
  motors: { t: 'Power Line, government initiatives to improve motor efficiency, 21 April 2026', u: 'https://powerline.net.in/2026/04/21/setting-standards-key-government-initiatives-to-improve-motor-efficiency/' },
  teri_eaf: { t: 'TERI, Energy Efficiency Options in Electric Arc Furnaces (2017 field audits)', u: 'https://teriin.org/files/Energy-Efficiency-options-in-Electric-Arc-Furnaces-Best-Practices-and-Technologies.pdf' },
  undp: { t: 'UNDP, technology compendium for electric induction furnaces (Indian energy audits, 2014)', u: 'https://files.acquia.undp.org/public/migration/in/EIF-tech-Compendium.pdf' },
  foundry: { t: 'Bureau of Energy Efficiency, foundry sector report', u: 'https://images.assettype.com/downtoearth/2026-06-29/nqyb8n6q/BEE_REPORT_.pdf' },
  textile: { t: 'Bureau of Energy Efficiency and ICF, energy mapping of MSME clusters: textiles (2022 data)', u: 'https://beeindia.gov.in/sites/default/files/Sectoral_Report_BEE_Textile_updated.pdf' },
  dcpib: { t: 'Press Information Bureau, data centres and clean energy, 12 August 2026', u: 'https://www.pib.gov.in/PressReleasePage.aspx?PRID=2298108' },
  dcceew: { t: 'CEEW, water-based cooling and AI data centres (citing S&P Global)', u: 'https://www.ceew.in/blogs/why-is-water-based-cooling-a-big-issue-for-ai-data-centres-in-india' },
  dctele: { t: 'tele.net.in, efficiency and sustainability in data centre expansion, 4 August 2026', u: 'https://tele.net.in/telefocus/building-smarter-efficiency-and-sustainability-emerge-as-key-pillars-of-data-centre-expansion-12226383' },
  dcteri: { t: 'TERI and Grundfos, white paper on data centre cooling', u: 'https://www.teriin.org/sites/default/files/2026-12/Grundfos_Whitepaper_Updated.pdf' },
  p_mahindra: { t: 'PSU Connect, Mahindra & Mahindra and Neon Hybren, 9 April 2026', u: 'https://www.psuconnect.in/auto-news/mahindra-mahindra-to-acquire-26-stake-in-neon-hybren-for-captive-solar-power-project' },
  p_auro: { t: 'Energetica India, Aurobindo Pharma and Swarnaakshu Solar', u: 'https://www.energetica-india.net/news/aurobindo-pharma-to-procure-30-mw-ac-solar-power-from-swarnaaskshu' },
  p_cement: { t: 'Business Standard, cement makers step up green energy, 6 October 2026', u: 'https://www.business-standard.com/industry/news/cement-makers-step-up-green-energy-investments-to-cut-costs-emissions-126100600581_1.html' },
  p_ultra: { t: 'CARE Ratings, UltraTech Cement, June 2026', u: 'https://www.careratings.com/upload/CompanyFiles/PR/202606130625_UltraTech_Cement_Limited.pdf' },
  p_amba: { t: 'Amba Shakti Steels press release (sponsored), 11 December 2026', u: 'https://www.business-standard.com/amp/content/press-releases-ani/amba-shakti-steels-hybrid-re-power-plant-to-commission-soon-in-karnataka-to-enhance-share-of-green-energy-in-steelmaking-126121101043_1.html' },
  p_vardhman: { t: 'Vardhman Textiles, stock exchange filing, 5 October 2026', u: 'https://nsearchives.nseindia.com/corporate/VTL_05102026103833_VTXL_intimation_sd.pdf' },
  p_qcil: { t: 'BioSpectrum India, QCIL solar agreements, 6 April 2026', u: 'https://biospectrumindia.com/news/101/27615/qcil-signs-solar-power-pacts-with-ampin-and-radiance-for-multi-state-hospital-network.html' },
  p_phoenix: { t: 'TipRanks, Phoenix Mills captive renewable stake, 19 August 2026', u: 'https://www.tipranks.com/news/company-announcements/phoenix-mills-lifts-stake-in-captive-renewable-energy-venture-to-45' },
  p_mindspace: { t: 'Mindspace Business Parks REIT, annual report 2025-26', u: 'https://www.mindspacereit.com/wp-content/uploads/2026/06/Mindspace-Business-Parks-REIT-Annual-Report-2025-26.pdf' },
  p_embassy: { t: 'Embassy Office Parks REIT, earnings materials, November 2026', u: 'https://www.embassyofficeparks.com/wp-content/uploads/2026/11/Embassy-REIT-Press-release-and-earnings-presentation.pdf' },
};

/* Weekday load by hour, highest hour = 1. Working out: shared benchmark file
   behind the bill analyser, built from the sources cited with each chart. */
const CURVES = {
  day: [0.1698, 0.1696, 0.1725, 0.1906, 0.2915, 0.5912, 0.8706, 0.9851, 0.9607, 0.9743, 0.9892, 0.916, 0.8901, 0.853, 0.7273, 0.569, 0.4534, 0.397, 0.3518, 0.3217, 0.2799, 0.2367, 0.2026, 0.1866],
  two: [0.3935, 0.3761, 0.3745, 0.4009, 0.4928, 0.7223, 0.9235, 0.9771, 0.9652, 0.9718, 0.9901, 0.9688, 0.9514, 0.9272, 0.8968, 0.8593, 0.8092, 0.7621, 0.7377, 0.7157, 0.6673, 0.5613, 0.4714, 0.426],
  round: [0.8784, 0.8679, 0.8675, 0.873, 0.8751, 0.9108, 0.9528, 0.9722, 0.9714, 0.9743, 0.9811, 0.9835, 0.9794, 0.9712, 0.9728, 0.9707, 0.9623, 0.9495, 0.9448, 0.9456, 0.9328, 0.9217, 0.9188, 0.9173],
  coil: [0.1127, 0.0735, 0.0628, 0.0614, 0.0603, 0.061, 0.0614, 0.0762, 0.8811, 1.0, 0.9598, 0.9726, 0.1138, 0.8901, 0.9629, 0.951, 0.9639, 0.7042, 0.6859, 0.7231, 0.6351, 0.1766, 0.1394, 0.1333],
  health: [0.4311, 0.4279, 0.4256, 0.4333, 0.4906, 0.6224, 0.7836, 0.902, 0.9711, 0.9879, 0.9837, 0.9545, 0.9283, 0.8844, 0.832, 0.7779, 0.7213, 0.682, 0.6418, 0.5764, 0.5313, 0.488, 0.4602, 0.4398],
  trade: [0.3476, 0.3404, 0.3539, 0.4019, 0.5079, 0.7197, 0.8796, 0.9417, 0.9538, 0.9642, 0.9815, 0.9761, 0.9692, 0.9566, 0.9424, 0.9259, 0.9004, 0.8482, 0.7531, 0.6566, 0.5696, 0.4989, 0.4396, 0.4019],
  office: [0.321, 0.3253, 0.3448, 0.3575, 0.445, 0.6043, 0.7867, 0.9021, 0.9527, 0.9715, 0.9827, 0.9965, 0.9833, 0.9497, 0.9105, 0.85, 0.7597, 0.6665, 0.5451, 0.4531, 0.4017, 0.3751, 0.3556, 0.3275],
};

/* ---------- rules that repeat across pages ---------- */
const RULES = {
  rco: { d: 'In force', h: 'Renewable Consumption Obligation', p: 'If you buy through open access or run a captive plant, a set share of that power must be renewable: 35.95% in 2026-27, rising to 43.33% in 2029-30. You can meet it with renewable power, certificates or a buyout price. [rco]' },
  tod: { d: 'Since April 2024', h: 'Time-of-day tariffs', p: 'Commercial and industrial consumers with a maximum demand of 10 kW and above pay by the hour. Solar hours are 10 to 20% below the normal rate and peak hours 10 to 20% above it. Your state regulator sets the hours. [tod]' },
  captive: { d: 'Since April 2026', h: 'Group captive test', p: 'Captive users together hold at least 26% of the plant and use at least 51% of its power. From 1 April 2026, use above your proportionate share is not counted as your own captive use, unless you hold 26% or more. [captive]' },
  geoa: { d: 'In force', h: 'Green open access from 100 kW', p: 'A contract demand or sanctioned load of 100 kW is enough to buy renewable power through open access. State charges and banking rules still decide what it costs at your meter. [geoa]' },
  brsr: { d: 'From 2026-27', h: 'Checked sustainability data', p: 'SEBI\'s BRSR Core checks widen to the top 1,000 listed companies for 2026-27. If you are listed, or supply someone who is, expect to show where your power comes from. [brsr]' },
};

const LOADNOTE = 'Median site, weekday, as a share of its own busiest hour. Germany is cooler than India, so expect more afternoon cooling load here. Use it for the shape, not the size.';

const INDUSTRIES = [
  /* ------------------------------------------------------------ */
  {
    slug: 'manufacturing', name: 'Factories and manufacturing', short: 'Factories', form: 'Manufacturing',
    img: 'https://images.unsplash.com/photo-1589793463357-5fb813435467?auto=format&fit=crop',
    title: 'Renewable power for factories and manufacturing',
    desc: 'How factories in India use power, how much solar can cover by shift pattern, which renewable model fits, and the rules that apply. Sourced data and a load check for your plant.',
    h1: 'Your shifts decide your power deal',
    lead: 'Two factories with the same bill can need very different deals. A day-shift plant can lean on solar. A round-the-clock plant needs wind, storage or the grid at night. We start with your load.',
    for: ['Plant heads', 'CFOs', 'Energy managers'],
    facts: [
      ['About 40%', 'of India\'s electricity goes to industry, 2024-25 [scenario]'],
      ['Up to 69%', 'of industrial energy use is put down to motors and what they drive [motors]'],
      ['100 kW', 'contract demand is enough for green open access [geoa]'],
      ['35.95%', 'renewable share asked of open access and captive power, 2026-27 [rco]'],
    ],
    sections: [
      {
        eye: 'How factories use power', h: 'Three shift patterns, three different days',
        body: ['The number of shifts matters more than the industry. In a study of German factories, plants on one shift used half of their weekday power between 9 am and 5 pm. Plants running round the clock used about a third of theirs then.', 'That daytime share is a rough ceiling on what solar alone can cover without banking or a battery.'],
        chart: { type: 'curve', title: 'Factory load through a weekday', series: [['Round the clock', 'round'], ['Two shifts', 'two'], ['Day shift', 'day']], src: 'vea', note: '629 round-the-clock, 472 two-shift and 317 day-shift factories. ' + LOADNOTE },
      },
      {
        eye: 'What solar can reach', h: 'How much of your power falls in daylight',
        body: ['Read this against your own shift pattern. Even a day-shift plant uses half its units outside these hours, so a solar-only offer leaves a lot on your discom bill, whatever the tariff says.'],
        chart: { type: 'bars', title: 'Share of weekday units used from 9 am to 5 pm', unit: '%', max: 100, rows: [['Day shift', '@day'], ['Two shifts', '@two'], ['Round the clock', '@round']], src: 'vea', note: 'Worked out by land2grid from the load curves above.' },
      },
    ],
    calc: { kind: 'lf' },
    fit: [
      ['Rooftop or on-site solar', 'Day-shift plants with roof or land', 'Sundays and holidays. Units you don\'t use need net metering or a buyer.'],
      ['Group captive solar', 'Steady daytime load above 100 kW, no spare roof', 'Your share of the equity must match your real use, month by month.'],
      ['Wind-solar hybrid', 'Two shifts and round-the-clock plants', 'Wind is seasonal. Ask for the month-wise generation, not the yearly average.'],
      ['Solar with a battery', 'Plants with an evening peak or demand penalties', 'Size it on your 15-minute meter data, not on the monthly bill.'],
    ],
    rules: ['geoa', 'captive', 'tod', 'rco'],
    peers: [
      ['Mahindra & Mahindra', 'Agreed to take 26% of a company building a 30 MW captive solar plant in Punjab. [p_mahindra]'],
      ['Aurobindo Pharma', 'Agreed to take up to 26% in a 30 MW (AC) solar plant in Telangana for its own use. [p_auro]'],
    ],
    bill: ['Contract demand against the highest demand you recorded', 'Units by time-of-day slot', 'Power factor charge or rebate', 'Fixed and demand charges, which green power does not remove', 'Weekly offs and shutdown months'],
    faq: [
      ['We run three shifts. Is solar still worth it?', 'Often, for the daytime part of your load. The rest needs wind, a battery, banking or the grid. We size each piece on your meter data and show what is left on your discom bill.'],
      ['We have several small units. Can they be combined?', 'Each connection is assessed on its own rules, and state policy decides whether units under one company can share a plant. Send us all the bills and we will map them together.'],
      ['Do we have to invest?', 'In rooftop or open access under a power purchase agreement, usually not. Group captive needs an equity share, because the law requires captive users to own part of the plant.'],
    ],
  },
  /* ------------------------------------------------------------ */
  {
    slug: 'cement', name: 'Cement', short: 'Cement', form: 'Cement',
    img: 'https://images.unsplash.com/photo-1777793919120-d225e868bbd4?auto=format&fit=crop',
    title: 'Renewable power for cement plants',
    desc: 'Electricity use per tonne of cement in India, where it goes from raw mill to packing, how solar, wind and waste heat recovery fit, and the carbon and renewable rules that apply.',
    h1: 'Every tonne carries its power bill',
    lead: 'Grinding is where the electricity goes, and grinding can move. That makes cement one of the few round-the-clock industries that can lean towards cheaper hours. We match green power to the way your mills run.',
    for: ['Unit heads', 'Power plant heads', 'CFOs'],
    facts: [
      ['73 kWh', 'of electricity a tonne of cement, 2020-21 industry average [tericem]'],
      ['64 kWh', 'the best plant in India in the 2014-15 government review [pat]'],
      ['3%', 'of cement\'s electricity was renewable when TERI looked in 2022 [tericem]'],
      ['1,100 MW', 'of waste heat recovery potential, about half of it built by 2021 [tericem]'],
    ],
    sections: [
      {
        eye: 'Where the units go', h: 'The mills use more than the kiln',
        body: ['Raw grinding and cement grinding together take more electricity than anything else in the plant. Mill type matters: vertical roller mills sit at the low end of each range and ball mills at the high end.', 'Grinding can pause and restart in a way a kiln can\'t. With enough clinker and cement storage, more of it can run in solar hours.'],
        chart: { type: 'ranges', title: 'Electricity by section of the plant', unit: 'kWh a tonne', max: 45, rows: [['Raw mill', 13, 25], ['Kiln section', 16, 32], ['Cement mill', 21, 40], ['Packing', 0.65, 1.9]], src: 'pat', note: 'Raw mill is per tonne of material, kiln section per tonne of clinker, and cement mill per tonne of cement, so the bars do not add up. From an industry manual, quoted in the 2018 government review.' },
      },
      {
        eye: 'Where the power came from', h: 'Coal at the plant was still the main source',
        body: ['Coal-based captive plants supplied more than half of cement\'s electricity when TERI studied the sector. Large producers have moved since, as the examples further down show.', 'If you run a captive coal plant, the question is not only the green tariff. It is how low your own plant can turn down when the sun is up.'],
        chart: { type: 'bars', title: 'Source of electricity in Indian cement', unit: '%', max: 100, rows: [['Own coal plants', 56], ['Grid', 30], ['Waste heat recovery', 11], ['Renewables', 3]], src: 'tericem', note: 'TERI analysis of industry data, 2022.' },
      },
    ],
    calc: { kind: 'tonne', what: 'cement', unit: 'tonnes', marks: [['Average, 2020-21', 73], ['Best in the 2014-15 review', 64]], src: ['tericem', 'pat'], ph: ['e.g. 70,00,000', 'e.g. 90,000'], perKg: false },
    fit: [
      ['Waste heat recovery', 'Integrated plants with a kiln', 'It follows the kiln, so it stops in a shutdown. Count it first, then size solar and wind.'],
      ['Captive or group captive wind-solar hybrid', 'Integrated plants running all day', 'Check the shutdown months. Banking rules decide what happens to power you can\'t use.'],
      ['On-site solar on spare or mined-out land', 'Plants with their own land near the load', 'Land use permission, dust and cleaning. Dust losses are real next to a kiln.'],
      ['Solar with a battery', 'Grinding units facing an evening peak rate', 'Compare it with simply moving mill hours, which may cost less.'],
    ],
    rules: [
      { d: 'Final, October 2025', h: 'Emission intensity targets', p: 'Cement is in the first group with final targets under India\'s carbon credit trading scheme. [ccts] Emissions from the electricity you buy count, so cleaner power helps you meet them. [icap]' },
      'rco', 'captive',
      { d: 'Since January 2026', h: 'EU carbon border charge', p: 'If you sell cement into the EU, importers must declare both direct emissions and those from electricity. [cbam]' },
    ],
    peers: [
      ['UltraTech Cement', '414 MW of waste heat recovery and 1.39 GW of renewables at 31 March 2026. [p_ultra]'],
      ['JK Cement', 'Reported 53.5% green energy in April to June 2026, aiming for about 75% by 2029-30. [p_cement]'],
      ['Ambuja Cements', 'Reported 34% in the same quarter, aiming for 60% by 2027-28. [p_cement]'],
    ],
    bill: ['Units and demand for the kiln line and the grinding line separately, if metered', 'Captive plant generation and its lowest stable load', 'Waste heat recovery output by month', 'Planned kiln shutdowns', 'Time-of-day slots and what share of grinding falls in each'],
    faq: [
      ['Can a kiln run on solar?', 'Not on solar alone, because it runs day and night. Solar can carry part of the daytime load, and wind, waste heat and the grid carry the rest.'],
      ['Our captive coal plant is paid for. Why change?', 'Your own coal power still has a fuel cost, a renewable obligation and an emissions count. We compare those with the landed cost of green power and tell you if staying put is better.'],
      ['Does a standalone grinding unit get the same options?', 'Yes, and it has more freedom on timing because there is no kiln. It has no waste heat to recover, so solar, hybrid and time shifting matter more.'],
    ],
  },
  /* ------------------------------------------------------------ */
  {
    slug: 'steel-and-metals', name: 'Steel and metals', short: 'Steel and metals', form: 'Steel and metals',
    img: 'https://images.unsplash.com/photo-1697281679290-ad7be1b10682?auto=format&fit=crop',
    title: 'Renewable power for steel and metals',
    desc: 'Electricity use per tonne in Indian arc furnaces, induction furnaces and foundries, how melting schedules decide the right renewable model, and the carbon rules for steel.',
    h1: 'Power is a raw material here',
    lead: 'In an induction or arc furnace, electricity sits next to scrap in the cost sheet. A few units saved per tonne, or a lower landed cost per unit, goes straight to the margin. We work on the second one.',
    for: ['Furnace owners', 'Rolling mills', 'Foundries', 'CFOs'],
    facts: [
      ['415 to 675', 'kWh a tonne in Indian arc furnaces audited in 2017 [teri_eaf]'],
      ['580 to 850', 'kWh a tonne to melt in Indian induction furnace foundries [foundry]'],
      ['255 units', 'in the draft emission targets for iron and steel, June 2026 [steelccts]'],
      ['35.95%', 'renewable share asked of open access and captive power, 2026-27 [rco]'],
    ],
    sections: [
      {
        eye: 'What a tonne takes', h: 'The spread between plants is wide',
        body: ['The gap between a good furnace and a poor one can be more than 200 units a tonne. Charge mix, lining, holding time and how full each heat is all move it.', 'It matters for the power deal too. If you plan to fix the furnace, contract for the load you will have afterwards, not the one on last year\'s bills.'],
        chart: { type: 'ranges', title: 'Electricity to melt a tonne', unit: 'kWh a tonne', max: 1000, rows: [['Arc furnace, audited range', 415, 675], ['Arc furnace, good practice', 400, 500], ['Induction furnace, foundries', 580, 850], ['Induction, scrap (one unit)', 638, 638], ['Induction, sponge iron (one unit)', 769, 769]], src: ['teri_eaf', 'foundry', 'undp'], note: 'Arc furnace audits are from 2017. The two single units come from Indian energy audits published in 2014.' },
      },
      {
        eye: 'When the load runs', h: 'Finishing lines follow the clock, furnaces need not',
        body: ['This is one year of meter data from a small plant making coils and plates. It works days, stops for lunch and is almost silent at night, so solar suits it well.', 'A melting shop often does the reverse and chases cheaper night rates. As solar hours become the cheaper ones, it is worth pricing that habit again.'],
        chart: { type: 'curve', title: 'Load of a small coil and plate plant', series: [['Weekday', 'coil']], src: 'uci', note: 'One plant in South Korea, 2018, not a melting shop. Shown as a share of its own busiest hour.' },
      },
    ],
    calc: { kind: 'tonne', what: 'metal melted', unit: 'tonnes', pick: 'Furnace', marks: { 'Induction furnace': [['High end of Indian foundries', 850], ['Low end of Indian foundries', 580]], 'Arc furnace': [['High end of Indian audits', 675], ['Good practice, upper limit', 500], ['Low end of Indian audits', 415]] }, src: ['teri_eaf', 'foundry'], ph: ['e.g. 32,00,000', 'e.g. 4,800'], note: 'Use furnace units only if they are metered separately. Rolling and other loads push the figure up.' },
    fit: [
      ['Group captive wind-solar hybrid', 'Furnaces running most of the day', 'Batch melting swings hard. Check deviation and standby charges before the tariff.'],
      ['Group captive or open access solar', 'Rolling, finishing and day-shift fabrication', 'How many melts you can move into solar hours decides the size.'],
      ['Exchange power through open access', 'Plants that can shift melts to low-price hours', 'Prices move every 15 minutes. It is a complement, not a base supply.'],
      ['Battery for demand control', 'Sites paying for short, sharp peaks', 'A furnace can be too big for a small battery. Meter data settles it.'],
    ],
    rules: [
      { d: 'Draft, June 2026', h: 'Emission intensity targets for steel', p: 'Draft targets cover 255 iron and steel units, with cuts of 2.1% to 9.3% and 2026-27 as the first year. We had not found a final notification when we checked. [steelccts]' },
      { d: 'Final, October 2025 and January 2026', h: 'Targets for aluminium', p: 'Primary aluminium was in the first group and secondary aluminium joined on 13 January 2026. [ccts] Emissions from bought electricity count. [icap]' },
      { d: 'Since January 2026', h: 'EU carbon border charge', p: 'For iron, steel and aluminium the EU charge covers direct emissions only. Green electricity alone will not lower it, whatever a sales deck says. [cbam]' },
      'rco', 'captive',
    ],
    peers: [
      ['Amba Shakti Steels', 'Says renewables reached about 45% of its electricity in April to June 2026, from none in 2023-24, using a 60 MW group captive solar plant and 4 MW of rooftop. [p_amba]'],
    ],
    bill: ['Contract demand and highest demand, month by month', 'Units by time-of-day slot, to see when you melt', 'Power factor and harmonics charges', 'Supply voltage: 33 kV and above usually changes the charges', 'Heats a day and planned changes to the furnace'],
    faq: [
      ['Our load swings with every heat. Does open access still work?', 'It can, but the schedule matters. Open access is settled in 15-minute blocks, so we look at how your load moves inside the hour before we recommend a size.'],
      ['Will green power help us export to Europe?', 'It helps with customers who ask for the source of your power. It does not cut the EU border charge on steel today, because that counts direct emissions only.'],
      ['We are a foundry, not a steel mill. Is this for us?', 'Yes. Foundries with 100 kW or more of contract demand can use green open access, and group captive plants are often shared by several smaller users.'],
    ],
  },
  /* ------------------------------------------------------------ */
  {
    slug: 'textiles', name: 'Textiles', short: 'Textiles', form: 'Textiles',
    img: 'https://images.pexels.com/photos/32399719/pexels-photo-32399719.jpeg?auto=compress&fit=crop&dpr=1',
    title: 'Renewable power for textile mills',
    desc: 'Electricity per kg of yarn and fabric in India, how much of each textile cluster\'s energy is electricity, which renewable model fits spinning, weaving and processing.',
    h1: 'Spinning and dyeing need different deals',
    lead: 'A spinning mill runs on electricity day and night. A dyeing house runs mostly on steam. Selling both the same solar plant makes no sense. We start with what your unit does.',
    for: ['Spinning mills', 'Weaving and knitting', 'Processing houses'],
    facts: [
      ['5.4 kWh', 'a kg of yarn, average of large Indian mills, 2014-15 [pat]'],
      ['3.4 kWh', 'a kg of yarn at the most efficient mill in the same review [pat]'],
      ['34% · 23% · 38%', 'of textile energy goes to spinning, weaving and wet processing [textile]'],
      ['13 January 2026', 'final emission targets notified for textiles [ccts]'],
    ],
    sections: [
      {
        eye: 'How electric are you', h: 'In some clusters power is 5% of energy, in others all of it',
        body: ['Bhiwandi\'s looms run entirely on electricity. In Surat\'s processing units, nearly all the energy is heat from fuel.', 'So green electricity can change almost everything for a weaving shed and very little for a dyeing house. If you are in processing, look at your boiler fuel as well as your power bill.'],
        chart: { type: 'bars', title: 'Electricity as a share of all energy used, by cluster', unit: '%', max: 100, rows: [['Bhiwandi', 100], ['Solapur', 19], ['Tirupur', 12], ['Pali', 8], ['Ludhiana', 7], ['Surat', 5]], src: 'textile', note: 'Smaller units in each cluster, 2022 data. Pali is worked out from its 92% share of heat.' },
      },
      {
        eye: 'What a kg takes', h: 'The average mill uses far more than the best',
        body: ['Count and blend move these numbers, so compare like with like. The yarn figures are for 40s count up to winding, and the fabric figures for 60 picks an inch.'],
        chart: { type: 'bars', title: 'Electricity a kg, large mills', unit: 'kWh', max: 6, dec: 1, rows: [['Yarn, average', 5.375], ['Yarn, lowest', 3.385], ['Fabric, average', 3.429], ['Fabric, lowest', 1.313]], src: 'pat', note: 'Government review of large mills, 2014-15.' },
      },
    ],
    calc: { kind: 'tonne', what: 'yarn', unit: 'kg', marks: [['Average, 40s count', 5.375], ['Lowest, 40s count', 3.385]], src: ['pat'], ph: ['e.g. 15,00,000', 'e.g. 2,80,000'], note: 'For spinning mills. Coarser counts use less a kg and finer counts more.' },
    fit: [
      ['Group captive wind-solar hybrid', 'Spinning mills running three shifts', 'Match the wind months to your busy season. Ask for the generation by month.'],
      ['Rooftop solar', 'Weaving, knitting and garment units on day shifts', 'Older shed roofs may need strengthening first.'],
      ['Group captive solar', 'Garment and processing units without roof space', 'A small user must size its equity to its real units.'],
      ['Open access through a hybrid supply', 'Export units with buyer targets', 'Get the certificates or usage statement your buyer accepts written into the contract.'],
    ],
    rules: [
      { d: 'Final, January 2026', h: 'Emission intensity targets', p: 'Textiles joined the carbon credit trading scheme on 13 January 2026. It names specific plants, so check whether yours is listed. [ccts] Emissions from bought electricity count. [icap]' },
      'rco', 'captive', 'tod',
    ],
    peers: [
      ['Vardhman Textiles', 'Agreed in October 2026 to take at least 26% in a captive project that will send 27 MW of wind-solar power to its Himachal Pradesh units. [p_vardhman]'],
    ],
    bill: ['Units by time-of-day slot across all three shifts', 'Monthly units over two years, to see the season', 'Any state textile policy concession on your tariff, which you could lose by switching', 'Humidification and compressor load, if metered', 'Boiler fuel use, for processing houses'],
    faq: [
      ['Can a spinning mill go fully renewable?', 'It is possible on paper with wind, solar, banking and storage, but each step costs more than the last. We show you the landed cost at each level so you can stop where it makes sense.'],
      ['We get a state subsidy on power. Will we lose it?', 'You might. Some concessions apply only to units bought from the discom. We check this before anything else, because it can change the answer.'],
      ['Our buyers want proof of green power. What counts?', 'It depends on the buyer. Some accept a captive or open access usage statement and others want certificates. Ask for their rule in writing and we will build the contract around it.'],
    ],
  },
  /* ------------------------------------------------------------ */
  {
    slug: 'data-centres', name: 'Data centres', short: 'Data centres', form: 'Data centre',
    img: 'https://images.unsplash.com/photo-1584169417032-d34e8d805e8b?auto=format&fit=crop',
    title: 'Renewable power for data centres',
    desc: 'India\'s data centre load, PUE benchmarks and what they mean in units, how round-the-clock renewable supply is built, and what operators have already contracted.',
    h1: 'Green power for a load that never sleeps',
    lead: 'Your load is flat, your customers have climate targets and your next hall is already sold. You need supply that grows with you and holds up when someone audits it. We line up the land, grid and developer behind it.',
    for: ['Colocation operators', 'Captive data centres', 'Energy and sustainability heads'],
    facts: [
      ['About 1,575 MW', 'installed in India by August 2026, from 375 MW in 2020 [dcpib]'],
      ['About 17 GW', 'of data centre power demand expected by 2031-32 [dcpib]'],
      ['1.45 to 1.55', 'typical PUE of Indian data centres [dctele]'],
      ['30 to 40%', 'of a facility\'s energy typically goes to cooling [dcteri]'],
    ],
    sections: [
      {
        eye: 'What is coming', h: 'Four times the electricity in six years',
        body: ['S&P Global expects data centres to go from 0.8% of India\'s electricity demand to 2.6% by 2030.', 'Clean power and grid connections near Mumbai, Chennai, Hyderabad and Noida will be in demand. We expect operators who book early to have more choice.'],
        chart: { type: 'bars', title: 'Electricity used by data centres in India', unit: 'TWh', max: 60, rows: [['2024', 13], ['2030, projected', 57]], src: 'dcceew', note: 'S&P Global figures, quoted by CEEW. Other forecasts differ widely.' },
      },
      {
        eye: 'What each rack really costs', h: 'PUE sets how much power you have to buy',
        body: ['PUE is the power the whole site draws divided by the power the servers use. At 1.5, every unit of computing needs another half unit for cooling and losses.', 'Lowering it shrinks the renewable contract you need, so settle your PUE target before you size the supply.'],
        chart: { type: 'ranges', title: 'PUE, lower is better', unit: '', max: 2, min: 1, rows: [['Older Indian buildings', 1.5, 1.6], ['Typical in India', 1.45, 1.55], ['Global average, 2025', 1.54, 1.54], ['New hyperscale sites, aim below', 1.3, 1.3]], src: 'dctele', note: 'Trade press figures. Few Indian operators publish a measured PUE.' },
      },
    ],
    calc: { kind: 'pue' },
    fit: [
      ['Wind-solar hybrid with storage', 'Large halls with a flat load', 'Ask what share is matched hour by hour, not only over the year.'],
      ['Group captive across several sites', 'Operators with a few campuses in one state', 'Plan the equity for the load you will have in year three.'],
      ['Open access solar as a first step', 'Sites filling up slowly', 'Solar covers daytime only. Leave room to add wind and storage later.'],
      ['Exchange green power', 'Topping up in months when supply falls short', 'Prices move, so keep it as the balancing piece.'],
    ],
    rules: [
      'rco', 'captive', 'geoa',
      { d: 'State by state', h: 'Data centre policies', p: 'Many states offer data centres their own terms on power, duty and open access, and they do change. Check that a concession survives if you move supply away from the discom.' },
    ],
    peers: [
      ['Nxtra by Airtel', 'Reports 49% renewable energy across its core sites and targets 70% by 2027. [dctele]'],
      ['STT GDC India', 'Reports about 70% renewable after passing 130 MW of solar partnerships in Tamil Nadu and Maharashtra. [dctele]'],
      ['Sify Technologies', 'Has signed for more than 230 MW, with its Mumbai campus close to 70% renewable. [dctele]'],
    ],
    bill: ['Contract demand today and the ramp you expect by quarter', 'IT load and total load, so PUE is measured and not assumed', 'Supply voltage and number of feeders', 'Diesel units used in outages', 'What your customers\' contracts promise on green power'],
    faq: [
      ['Can we be 100% renewable round the clock?', 'Over a year, yes, by buying as many green units as you use. Hour by hour is much harder and needs wind, storage and more capacity than your load. Decide which claim your customers want before you sign.'],
      ['Our load is still ramping. How do we size a contract?', 'In phases. We look for contracts where volume steps up with your halls, and where unused power in the early months does not become a penalty.'],
      ['Does open access affect reliability?', 'Your physical supply still comes through the grid connection you have, with the same feeders and backup. Open access changes who you buy from and how it is billed.'],
    ],
  },
  /* ------------------------------------------------------------ */
  {
    slug: 'hospitals', name: 'Hospitals', short: 'Hospitals', form: 'Hospital',
    img: 'https://images.unsplash.com/photo-1764885449332-7eb941d53b7e?auto=format&fit=crop',
    title: 'Renewable power for hospitals',
    desc: 'Electricity use per square metre in Indian hospitals by climate, where the units go, how solar and storage fit beside backup power, and what hospital groups are doing.',
    h1: 'Lower bills, with nothing at risk',
    lead: 'A hospital can\'t trade reliability for a cheaper unit. It doesn\'t have to. Green power can come through the connection you already have, while your backup stays exactly as it is.',
    for: ['Hospital groups', 'Facility heads', 'CFOs and trustees'],
    facts: [
      ['247 to 275', 'units a sq m a year, benchmark for Indian hospitals by climate [epi]'],
      ['30 to 65%', 'of electricity went to cooling and ventilation in five hospitals studied, 2009 [hospguide]'],
      ['17%', 'of private hospitals surveyed had solar on site, 2019-20 [hospsurvey]'],
      ['100 kW', 'contract demand is enough for green open access [geoa]'],
    ],
    sections: [
      {
        eye: 'How you compare', h: 'Climate changes the number less than you would think',
        body: ['Hospitals run cooling and ventilation all year for infection control, so even mild cities use a lot.', 'Smaller hospitals without central cooling can sit far below these figures. Treat them as a guide for large, air-conditioned buildings.'],
        chart: { type: 'bars', title: 'Hospital electricity a square metre a year', unit: 'kWh', max: 300, rows: [['Warm and humid', 275], ['Composite', 264], ['Hot and dry', 261], ['Moderate', 247]], src: 'epi', note: 'From a study of 1,160 commercial buildings of all types. The Bureau of Energy Efficiency calls the figures indicative.' },
      },
      {
        eye: 'When you use it', h: 'Busy by day, never off at night',
        body: ['Outpatients, theatres and labs lift the load from early morning. At night it settles a little above 40% of the peak and stays there.', 'The daytime hump suits solar. The night floor is what wind, storage or the grid has to carry.'],
        chart: { type: 'curve', title: 'Load of health and care sites through a weekday', series: [['Weekday', 'health']], src: 'vea', note: '245 German health and social care sites, including care homes. ' + LOADNOTE },
      },
    ],
    calc: { kind: 'area', marks: { 'Warm and humid': [['Hospital benchmark', 275]], Composite: [['Hospital benchmark', 264]], 'Hot and dry': [['Hospital benchmark', 261]], Moderate: [['Hospital benchmark', 247]] }, src: ['epi'], ph: ['e.g. 4,50,000', 'e.g. 2,20,000'] },
    fit: [
      ['Rooftop and car park solar', 'Single hospitals with free roof', 'Keep clear of helipads, chillers and fire access. Roofs are often busier than they look.'],
      ['Group captive solar', 'Groups with several hospitals in one state', 'Each hospital\'s share has to match its real use.'],
      ['Open access solar or hybrid', 'Large hospitals above 100 kW with no roof', 'Compare the landed cost, not the tariff.'],
      ['Solar with a battery', 'Sites burning a lot of diesel or paying evening peak rates', 'A battery can cut diesel use. It does not replace the backup your accreditation requires.'],
    ],
    rules: [
      'geoa', 'captive', 'tod',
      { d: 'Voluntary', h: 'Star rating for hospital buildings', p: 'Hospitals with a connected load of 100 kW and above can apply for a Bureau of Energy Efficiency star rating. On-site solar is left out of the electricity it counts, which helps your score. [hospstar]' },
    ],
    peers: [
      ['QCIL (CARE Hospitals and KIMS Health)', 'Signed group captive solar for five hospitals in Odisha, Chhattisgarh and Maharashtra. It plans about 30 MW across 19 hospitals and a long-term goal of nearly 80% renewable. [p_qcil]'],
    ],
    bill: ['Tariff category: some states bill hospitals below commercial rates', 'Highest demand in summer against contract demand', 'Units by time-of-day slot', 'Diesel units and litres a month', 'New blocks or equipment due in the next two years'],
    faq: [
      ['Does green power make our supply less reliable?', 'No. With open access or group captive the power reaches you through the same feeder as today, and your generators and UPS stay as they are. Only the seller and the bill change.'],
      ['We are one hospital, not a chain. Is it worth it?', 'If your contract demand is 100 kW or more, you can use green open access. Rooftop has no such limit. A first read of your bill will tell you quickly.'],
      ['We are on a hospital tariff already. Will we still gain?', 'Not always. If your state gives hospitals a low rate, open access can cost more once charges are added. We will say so if that is the case.'],
    ],
  },
  /* ------------------------------------------------------------ */
  {
    slug: 'malls-and-retail', name: 'Malls and retail', short: 'Malls and retail', form: 'Mall or retail',
    img: 'https://images.unsplash.com/photo-1772760224872-db7c8f49404a?auto=format&fit=crop',
    title: 'Renewable power for malls and retail',
    desc: 'Electricity use per square metre in Indian shopping malls by climate, BEE star bands, how solar and storage fit long trading hours, and how tenants share the benefit.',
    h1: 'Cool, lit and open till ten',
    lead: 'A mall trades from late morning to late evening. Solar covers the first half, and the evening peak rate hits the second. We build the mix around your trading hours, and around who pays the bill: you or your tenants.',
    for: ['Mall owners', 'Retail chains', 'Asset managers'],
    facts: [
      ['428 units', 'a sq m a year, mall benchmark in warm and humid cities [epi]'],
      ['257 units', 'the same benchmark in moderate cities [epi]'],
      ['Below 250', 'units a sq m earns five stars in a warm and humid city [mallstar]'],
      ['10 to 20%', 'above the normal rate in peak hours, under time-of-day rules [tod]'],
    ],
    sections: [
      {
        eye: 'How you compare', h: 'A Chennai mall and a Bengaluru mall are not alike',
        body: ['In warm and humid cities a typical mall uses two-thirds more electricity a square metre than in a moderate one. Cooling is the likely reason.', 'Compare your mall with its own climate before anyone tells you it is inefficient.'],
        chart: { type: 'bars', title: 'Mall electricity a square metre a year', unit: 'kWh', max: 450, rows: [['Warm and humid', 428], ['Composite', 327], ['Hot and dry', 273], ['Moderate', 257]], src: 'epi', note: 'From a study of 1,160 commercial buildings of all types. The Bureau of Energy Efficiency calls the figures indicative.' },
      },
      {
        eye: 'When shops use power', h: 'Solar covers the day, not the evening',
        body: ['Retail and trade sites hold a high, flat load through the day. The sites in this study close early. An Indian mall that trades till 10 pm carries that load well into the evening peak.', 'That is the case for a battery or some wind next to the solar.'],
        chart: { type: 'curve', title: 'Load of retail and trade sites through a weekday', series: [['Weekday', 'trade']], src: 'vea', note: '218 German retail, wholesale and vehicle trade sites, including warehouses. ' + LOADNOTE },
      },
    ],
    calc: { kind: 'area', marks: { 'Warm and humid': [['Mall benchmark', 428], ['Five-star limit', 250]], Composite: [['Mall benchmark', 327], ['Five-star limit', 150]], 'Hot and dry': [['Mall benchmark', 273], ['Five-star limit', 100]], Moderate: [['Mall benchmark', 257], ['Five-star limit', 175]] }, src: ['epi', 'mallstar'], ph: ['e.g. 9,00,000', 'e.g. 5,00,000'], note: 'Leave out basements and parking, as the star rating scheme does. Include tenant units if you buy power for the whole building.' },
    fit: [
      ['Rooftop solar', 'Stand-alone stores and malls with open roof', 'Skylights, chillers and signage take more roof than you expect.'],
      ['Group captive solar or hybrid', 'Mall owners with a single connection', 'Tenants change. Your use must still hold up at 51% of the plant with others.'],
      ['Open access for a chain', 'Retailers with large stores in one state', 'Small stores under 100 kW may not qualify on their own.'],
      ['Battery for the evening peak', 'Malls trading till late', 'Works only if the gap between solar-hour and peak rates is wide enough.'],
    ],
    rules: ['tod', 'geoa', 'captive', 'brsr'],
    peers: [
      ['Phoenix Mills', 'With its subsidiary, raised its stake to 45% in a company set up to supply captive renewable power to its malls and commercial buildings. [p_phoenix]'],
    ],
    bill: ['Units after 6 pm, when peak rates usually start', 'Common area and tenant units shown separately', 'What your leases let you recover from tenants', 'Highest demand in summer against contract demand', 'Vacancy, and the units it hides'],
    faq: [
      ['Who gets the benefit, us or the tenants?', 'It depends on your leases. If you buy power for the building and bill tenants, you decide how to pass it on, within your state\'s resale rules. We look at the lease wording early.'],
      ['Can rooftop solar run a mall?', 'Only a small part of it. A mall has a lot of floor for each square metre of roof. Off-site solar or hybrid does the bigger job.'],
      ['We run 40 small stores. What can we do?', 'Stores below 100 kW usually can\'t use open access alone. Larger stores can, and some states offer a green tariff from the discom for the rest. We sort your list by size and state first.'],
    ],
  },
  /* ------------------------------------------------------------ */
  {
    slug: 'offices-and-it-parks', name: 'Offices and IT parks', short: 'Offices and IT parks', form: 'Office or IT park',
    img: 'https://images.unsplash.com/photo-1743875782707-da2729b01e32?auto=format&fit=crop',
    title: 'Renewable power for offices and IT parks',
    desc: 'Electricity use per square metre in Indian offices and BPOs by climate, how office hours match solar, what tenants and SEBI reporting ask for, and what large parks have done.',
    h1: 'Office hours are solar hours',
    lead: 'Most offices do their work while the sun is up, which makes them one of the easiest loads to match with solar. The harder part is proof: tenants, investors and auditors want to see where the power came from.',
    for: ['Park owners', 'Occupiers', 'ESG and facility heads'],
    facts: [
      ['173 to 182', 'units a sq m a year for mostly air-conditioned offices [epi]'],
      ['433 to 452', 'units a sq m a year for BPOs, which run through the night [epi]'],
      ['Top 1,000', 'listed companies fall under BRSR Core checks from 2026-27 [brsr]'],
      ['50.4%', 'renewable energy at Mindspace REIT\'s parks in 2025-26 [p_mindspace]'],
    ],
    sections: [
      {
        eye: 'How you compare', h: 'Working hours matter more than weather',
        body: ['A BPO running shifts uses about two and a half times the electricity of a daytime office with the same floor area. Climate barely moves either number.', 'In a mixed park, a few night-shift tenants can change the whole load. Find out who they are before sizing anything.'],
        chart: { type: 'bars', title: 'Office electricity a square metre a year, warm and humid cities', unit: 'kWh', max: 500, rows: [['BPO', 452], ['Office, over half air-conditioned', 182], ['Office, under half air-conditioned', 101]], src: 'epi', note: 'From a study of 1,160 commercial buildings of all types. The Bureau of Energy Efficiency calls the figures indicative.' },
      },
      {
        eye: 'When offices use power', h: 'Close to half of weekday units fall in solar hours',
        body: ['The load climbs from 6 am, peaks before noon and falls away after 5 pm. It is a good match for solar on weekdays.', 'Weekends are the catch. A plant sized for Tuesday makes too much on Sunday, so banking rules and the size of the contract matter.'],
        chart: { type: 'curve', title: 'Load of offices through a weekday', series: [['Weekday', 'office']], src: 'vea', note: '75 German bank and insurance offices. ' + LOADNOTE },
      },
    ],
    calc: { kind: 'area', marks: { 'Warm and humid': [['Air-conditioned office', 182], ['BPO', 452]], Composite: [['Air-conditioned office', 179], ['BPO', 437]], 'Hot and dry': [['Air-conditioned office', 173]], Moderate: [['Air-conditioned office', 179], ['BPO', 433]] }, src: ['epi'], ph: ['e.g. 6,00,000', 'e.g. 4,00,000'] },
    fit: [
      ['Group captive solar', 'Parks and campuses with one connection', 'Size for weekends as well as weekdays.'],
      ['Rooftop and car park solar', 'Low-rise campuses', 'A tower has too little roof to matter. It is still useful for common areas.'],
      ['Open access wind-solar hybrid', 'Parks with BPO or global support tenants', 'Night load needs wind. Check the monthly pattern.'],
      ['Green tariff from the discom', 'Occupiers without their own connection', 'Quick to start, usually at a premium. Good for a reporting deadline.'],
    ],
    rules: ['brsr', 'geoa', 'captive', 'tod'],
    peers: [
      ['Mindspace Business Parks REIT', 'Reports 50.4% renewable energy for 2025-26, with 2.23 MW of solar on its rooftops. [p_mindspace]'],
      ['Embassy Office Parks REIT', 'Supplies tenants from its own 100 MW solar park in Ballari, Karnataka. [p_embassy]'],
    ],
    bill: ['Who holds the connection: owner, tenant or both', 'Weekday and weekend units', 'Night load, and which tenants cause it', 'Highest demand against contract demand after hybrid working', 'The green power wording in your leases'],
    faq: [
      ['We rent our office. Can we still buy green power?', 'If you have your own meter and 100 kW or more of contract demand, yes. If the landlord holds the connection, they have to buy it, and a group of tenants asking together is hard to ignore.'],
      ['What proof do auditors accept for BRSR?', 'They need records that tie renewable units to your use: discom statements, open access or captive bills, and certificates where you bought them. We ask developers for these in the contract.'],
      ['Is a green tariff enough?', 'It is the quickest route and fine for a deadline. Over several years, group captive or open access can work out better. We compare both on your bill.'],
    ],
  },
];

module.exports = { CHECKED, SOURCES, CURVES, RULES, INDUSTRIES };
