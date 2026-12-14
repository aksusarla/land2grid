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
