# Service page hero banners

Each of the three service pages (`services/land-management.html`,
`services/grid-connectivity.html`, `services/customer-acquisition.html`)
has a full-bleed photo hero under its header, in the same visual language
as the homepage's video hero (dark gradient, heading over it) but a
single static photo instead of a looping video, to keep subpages lighter.

1. Land management, "Capture of wavy sand dunes with a bright blue sky in
   La Oliva, Spain", Pexels. No free, commercially licensed photo of
   Rajasthan specifically was found; this is a generic barren/desert
   landscape used as the closest available stand-in. Swap for a real
   photo of a land2grid site if one becomes available.
   Page: https://www.pexels.com/photo/8065430
   File: https://images.pexels.com/photos/8065430/pexels-photo-8065430.jpeg

2. Grid connectivity, "High-voltage electrical substation with steel
   structures and power lines at dawn", Pexels.
   Page: https://www.pexels.com/photo/18468536
   File: https://images.pexels.com/photos/18468536/pexels-photo-18468536/free-photo-of-power-distribution-substation.jpeg

3. Customer acquisition, "Industrial plant with road and trucks in
   Iași, Romania, reflecting in water on a sunny day", Pexels.
   Page: https://www.pexels.com/photo/2183113
   File: https://images.pexels.com/photos/2183113/pexels-photo-2183113.jpeg

License: Pexels License, free for commercial and non-commercial use, no
attribution required, may be modified. Cannot be sold unaltered or
redistributed as standalone stock imagery, and cannot be used to imply
endorsement by any identifiable person (none of the three has a person
in it, so not a concern here).

Each image is referenced directly from Pexels' own CDN rather than
vendored into this repo, the same approach used for the homepage hero
videos (see `VIDEO-CREDITS.md`). A visitor's browser fetches it straight
from Pexels when the page loads.

# Integrated RE Platform offering pages

Hero photos on the seven offering pages under `services/`, all from
Pexels (Pexels License, as above), loaded from Pexels' CDN:

- Ready SPVs (`ready-to-build-spv.html`): "Aerial View of Renewable Energy Solar Farm at Sunrise", https://www.pexels.com/photo/35105456
- SPV Development (`spv-development.html`): "Expansive Solar Farm in Rural Landscape", https://www.pexels.com/photo/35105440
- Customer Acquisition (`ci-customer-acquisition.html`): industrial plant photo, https://www.pexels.com/photo/2183113 (same as above)
- Land Acquisition (`land-acquisition.html`): barren land photo, https://www.pexels.com/photo/8065430 (same as above)
- Power Trading (`power-trading.html`): "Electricity Pylons against the Sky at Dusk", https://www.pexels.com/photo/16719781
- BESS Integration (`bess-integration.html`): "Industrial Worker Inspecting Batteries in Warehouse", https://www.pexels.com/photo/36594160
- Solar + BESS EPC (`solar-bess-epc.html`): "Workers Installing Solar on the Roof", https://www.pexels.com/photo/11644973

None of these show a land2grid site. Swap in real project photos when available.
The line icons on these pages and in the header menu are drawn inline as SVG for this site.

## Offering page banner videos

The banners on the offering pages and the What We Do page are looping Pexels
videos (Pexels License), with the photo above kept as the poster image:

- Ready SPVs: https://www.pexels.com/video/12858696
- SPV Development: https://www.pexels.com/video/18438145
- Customer Acquisition: https://www.pexels.com/video/2406491
- Land Acquisition: https://www.pexels.com/video/3827839
- Power Trading: https://www.pexels.com/video/4849151
- BESS Integration: https://www.pexels.com/video/36167827
- Solar + BESS EPC: https://www.pexels.com/video/8853483
- Regulatory Advocacy: https://www.pexels.com/video/37939612 (the For Businesses "Why Land2Grid" clip, reused), with the Customer Acquisition photo (https://unsplash.com/photos/1694327671725-e2a81cda3436 via the Unsplash CDN) as poster, What We Do card and home tile. No new image sources were added.
- What We Do: video removed Dec 2026 (it showed a desert solar tower). The hero is now the still farmland photo, Mandave, Maharashtra, Pankaj Kadam, Unsplash: https://unsplash.com/photos/IYLBjfGbvMk

## Home page and What We Do cards (December 2026 redesign)

The home page offering tiles, audience photo, closing call-to-action band
(`assets/brand.css`, `.contact`) and the What We Do offering cards reuse the
same Pexels photos listed above, cropped through Pexels' CDN parameters. The
"Latest from the field" card for the CERC article reuses the substation photo
(https://www.pexels.com/photo/18468536). No new image sources were added.

## Photo swaps (review round 2, December 2026)

Three photos were replaced site-wide because they sent the wrong message
(a coal plant, a desert dune, a cluttered battery workshop):

- Customer Acquisition (was Pexels 2183113): "Several rows of solar panels on a roof",
  Michael Pointner, Unsplash. https://unsplash.com/photos/t-rzp15L7qg
- Land Acquisition (was Pexels 8065430): aerial view of farmland and a road in
  Mandave, Maharashtra, Pankaj Kadam, Unsplash. https://unsplash.com/photos/IYLBjfGbvMk
- BESS Integration (was Pexels 36594160): the Pexels substation photo above
  (https://www.pexels.com/photo/18468536). No free, commercially licensed photo of a
  containerised BESS unit was found on Pexels or Unsplash (the only ones are Unsplash+,
  which is paid); swap in a licensed or own photo when available.
- Home "Open access or group captive" insight card: "Solar panels on a roof",
  Soren H, Unsplash. https://unsplash.com/photos/omfN1pW-n2Y
- Closing call-to-action band: now the Ready SPVs solar farm photo (Pexels 35105456)
  instead of the pylons photo.

Unsplash License: free for commercial and non-commercial use, no attribution
required, cannot be sold unaltered or used to build a competing service.

## For Businesses page (`for-businesses.html`, December 2026)

All from Unsplash (Unsplash License, free, no attribution required), loaded
from Unsplash's CDN. None show a land2grid client or site.

- Hero: "several rows of solar panels on a roof", Michael Pointner, https://unsplash.com/photos/t-rzp15L7qg
- Factories: "People in blue uniforms working at an assembly line in a large factory", Remy Gieling, https://unsplash.com/photos/people-working-at-factory-assembly-line-KP6XQIEjjPA
- Cement: "Industrial silos and conveyor belt against a blue sky", Sergej, https://unsplash.com/photos/industrial-silos-and-conveyor-belt-against-blue-sky-nw_76CnfyQQ
- Steel: "a factory with a lot of steel being made", Morteza Mohammadi, https://unsplash.com/photos/a-factory-with-a-lot-of-steel-being-made-P8jEvckndSE
- Textiles: "Close-up of threads on a large industrial loom", Bergstrand Consultancy, https://unsplash.com/photos/close-up-of-threads-on-a-large-industrial-loom-SH5YIbACAuk
- Data centres: "server room aisle with metal equipment racks", İsmail Enes Ayhan, https://unsplash.com/photos/server-room-aisle-with-metal-equipment-racks-lVZjvw-u9V8
- Hospitals: "Modern hospital building with trees in foreground", LEDC, https://unsplash.com/photos/modern-hospital-building-with-trees-in-foreground-aYvI1HC7wM0
- Malls: "Modern shopping mall interior with escalators and shops", Andy Wang, https://unsplash.com/photos/interior-of-a-modern-shopping-mall-with-escalators-and-shops-brqQcWhP7UI
- Offices: "tall skyscrapers reach toward the sky", Surya Teja, https://unsplash.com/photos/tall-skyscrapers-reach-toward-the-sky-XPLHtM9iIA8
- "Why Land2Grid" band: the Pexels substation photo above (https://www.pexels.com/photo/18468536)
- Videos (Pexels License), with the photos above kept as posters:
  - Hero: "Aerial view of a modern solar-powered factory", Toàn BDS, https://www.pexels.com/video/aerial-view-of-a-modern-solar-powered-factory-30899663/
  - "Why Land2Grid" band: "Aerial view of modern factory with solar panels", Thilak S, https://www.pexels.com/video/aerial-view-of-modern-factory-with-solar-panels-37939612/

## Indian photo refresh (December 2026)

Every photo on the offering pages, the home page, What We Do and the login
panel was replaced with a photo taken in India, and each photo now appears in
one place only. The exception is an offering's own photo, which is shared by
its page banner (as the video poster), its home page tile and its What We Do
card, so the three always match.

Retired: the two "solar farm" photos used most across the site (Pexels 35105456
and 35105440) turned out to be from Ninh Thuan, Vietnam; the pylons photo
(Pexels 16719781) and the rooftop crew photo were repeated on almost every
page. Pexels 18468536 (substation) now stays only on the For Businesses
"Why land2grid" band, and Unsplash photo-1694327671725 only on the For
Businesses hero poster.

Locations are as stated on each photo's own page. Pexels License and Unsplash
License as above (free, commercial use, no attribution required).

Offering photos (banner poster, home tile, What We Do card)

- Ready SPVs: solar panels, Dehradun, Uttarakhand. Pexels 38804913 (~ Khantwal)
- SPV Development: wind turbines across farmland, Western Ghats. Pexels 35254051 (venkat krishna)
- Land Acquisition: farmland, Mandave, Maharashtra. Unsplash IYLBjfGbvMk (Pankaj Kadam), unchanged
- Customer Acquisition: rooftop solar on a school, Navi Mumbai. Unsplash K5Mw_ZUoRPc (Zoshua Colah)
- Power Trading: transmission towers by the road, Kanakapura, Karnataka. Unsplash mEj1l6qpuGE (ved prakash singh)
- BESS Integration: substation and transmission towers, Koldam, Himachal Pradesh. Unsplash mR9LiAlRMNE (Rahul Karyal) (replaced Dec 2026, see "BESS container render" below)
- Solar + BESS EPC: crew installing rooftop solar. Pexels 11644973 (Trinh Trần), unchanged; no free Indian rooftop-install photo found
- Regulatory advocacy: Vidhana Soudha, Bengaluru. Pexels 739987 (Vivek Chugh)

Step cards, in step order

- Ready SPVs: Pexels 4308091 (Indian colleagues at a laptop) · Unsplash z8fjl0aHkY8 (solar panels, Uttarakhand) · Unsplash Tlyteh1470o (crew in hard hats, Bengaluru) · Unsplash cW4lLTavU80 (meeting, Bengaluru) · Pexels 4308105 (colleagues talking) · Unsplash sWvDK3EO3eo (solar panels, Ralegan-Siddhi, Maharashtra)
- SPV Development: Pexels 4308094 (colleagues with documents) · Unsplash JJyrAO26Hmo (pond and fields from above) · Pexels 29277514 (Punjab fields from above) · Unsplash 6oDV5usTD3o (pylon, Tehri, Uttarakhand) · Unsplash 0YkNVev5y08 (factory beyond a field) · Unsplash PhCh5JDmUQA (solar mounting structures, Visavadar, Gujarat)
- Land Acquisition: Unsplash _EJ1t3_4fzo (village and fields, Jamui, Bihar) · Unsplash olnbWq2kgOs (fields from above, Kusur, Maharashtra) · Pexels 36666146 (Punjab fields from above) · Pexels 35894297 (farmer in a rice field) · Pexels 13061059 (farmer, Sundargarh, Odisha) · Pexels 35894304 (farmer in a field)
- Customer Acquisition: Pexels 35254052 (wind farm from above) · Unsplash 5HF_v4W4s6g (industrial sheds, Hathkhoj, Chhattisgarh) · Unsplash 5sB0pQYqFuQ (rural road under wind turbines, Madgyal, Maharashtra) · Unsplash J5DO_DiE3IY (factory floor, Rajkot, Gujarat) · Pexels 32399705 (textile factory) · Pexels 35254047 (wind turbine and farmland)
- Power Trading: Unsplash 6QzjlyY9XOM (crew at a machine, Bhubaneswar) · Pexels 35254049 (fields and wind turbines) · Pexels 34583683 (power lines, Anand, Gujarat) · Unsplash WhCb7ONt6Dg (wind turbines, Nagercoil, Tamil Nadu) · Pexels 29063598 (power lines, Delhi) · Unsplash RSvAM0JqQyo (wind turbines, Nagercoil)
- BESS Integration: Unsplash X4Ui1ibMEEM (factory beyond crops, Surat) · Unsplash mR-M2XlO18U (industrial buildings, Hathkhoj) · Unsplash 8W6z3Ow1JX4 (construction site from above, Mumbai) · Unsplash HNLlzPGbTBM (factory floor, Puducherry) · Unsplash TPWEROGxvGQ (wind turbines, Penukonda, Andhra Pradesh) · Unsplash 61ZpsjspkVA (wind turbine, Satara, Maharashtra)
- Solar + BESS EPC: Pexels 30592246 (site helmet, Delhi) · Pexels 38804917 (solar panels, Dehradun) · Pexels 20591230 (crew pouring concrete, Mumbai) · Unsplash 4FG_Ae2MWX8 (construction workers, Bhubaneswar) · Unsplash Opa5m3FTw5E (fields and channels, Palakkad, Kerala) · Pexels 38804912 (solar panels, Dehradun)
- Regulatory advocacy: Pexels 4308104 (colleagues at a laptop) · Unsplash SPO0ST4nVbY (men writing at a table, Chengannur, Kerala) · Pexels 4307856 (businessman at a laptop) · Unsplash VZXWRgKvwX8 (lineman, Cuttack, Odisha) · Unsplash COn5o1bX8fo (power lines, Noida)

Other places

- Home hero still: Pexels 29277511 (Punjab fields from above, dp singh Bhullar)
- Home "Who we work with": Pexels 8536689 (wind turbines over fields, Rajapur, Madhya Pradesh, Samar Mourya)
- Home news, CERC connectivity: Unsplash rxm67xMXw_o (transmission towers, Dharamshala)
- Home news, load flow study: Unsplash Xx-SNybR990 (high-voltage line, Ghaziabad)
- Closing call-to-action band: Unsplash GaN2pFwGUEA (wind turbines, Tirumala, Andhra Pradesh, Usha Kiran)
- What We Do hero: Unsplash Hc3qLCyayUU (rice fields and power lines, Kurali, Punjab)
- Login and sign-up panel: Pexels 11769072 (farmland from above, Srinagar)
- For Businesses, Textiles: Pexels 32399719 (Indian textile workers at a loom, EqualStock IN)

The offering banner videos and the home hero clips are unchanged; several are
not Indian footage (see VIDEO-CREDITS.md) and are the next thing to replace.

## BESS container render (December 2026)

The BESS Integration photo (home page tile 06, What We Do card 06 and the
poster behind the BESS page banner video) is now a cutaway render of a
containerised battery energy storage system, supplied by land2grid. It is
self-hosted at `assets/img/bess-container.jpg` (916 × 466, flattened onto
white from the supplied PNG) instead of loaded from a stock CDN. It replaces
the Koldam substation photo (Unsplash mR9LiAlRMNE), which showed a hillside
rather than storage. Because it is a product render on a light background,
the tile and card use the `is-render` class in `assets/brand.css` to show it
whole instead of cropping it under the dark fade.

Source and licence: supplied by land2grid for use on this site. Record the
original source here if it came from a vendor or stock library.


## Home news cards (25 December 2026)

The home page now shows the three newest articles. The ALMM List-II card uses
the photo from the retired "Open access or group captive" card (Unsplash
photo-1658298775754-5839ffd434cc) and the group captive card uses the one from
the retired load flow study card (Unsplash Xx-SNybR990). CERC is unchanged.
