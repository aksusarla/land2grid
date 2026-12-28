# land2grid brand rules (website)

One page of rules for anything that appears on land2grid.com: pages,
dialogs, emails, admin screens. When something new doesn't fit a rule,
change the rule here first, then build it.

The CSS for these rules is `assets/brand.css` (loaded last on every page).
The icon set is `assets/icons.js`.

## 1. Colour

| Token | Hex | Use |
|---|---|---|
| Ink | `#0f2219` | Headings and body text |
| Ink 2 | `#4a5a52` | Secondary text |
| Ink 3 | `#76847d` | Captions, fine print, inactive icons |
| White | `#ffffff` | Main page background |
| Stone | `#f3f4f1` | Alternate bands, panels, input fields |
| Stone 2 | `#e9ebe6` | Neutral tags, dividers on stone |
| Rule | `#dadfd9` | Hairlines and borders |
| Forest | `#16332a` | The dark: header, footer, primary buttons, dark bands |
| Gold | `#fbbf24` | Accent only: thin rules, key numbers, primary button on dark, map states with projects |
| Gold ink | `#8a5a12` | Gold-coloured text on light backgrounds (kickers, links in a gold context) |

- Ember orange (`#f2994a`) belongs to the logo only. Never use it for
  borders, highlights, hover states or text.
- Gold is never a large background on a light page. One gold element per
  view is usually enough.
- Status colours are only for status: green for done or approved, red for
  errors, gold-tint for pending or sample.

## 2. Type

- **Headings:** Archivo, weight 500 (600 for small headings like card titles).
- **Everything else:** Source Sans 3, 400, with 600 for emphasis and buttons.
- Sentence case everywhere. No full stop at the end of a heading.
- Kickers (the small label above a heading): 0.75rem, 600, uppercase,
  0.12em letter-spacing, gold ink on light, gold on dark.
- No 700/800 display weights, no italics for emphasis, no all-caps headings.

## 3. Shape and depth

- **6px** corners on controls: buttons, inputs, tags, small toggles.
- **10px** corners on panels, cards, photos, maps and dialogs.
- **Square** corners on blocks topped with a rule (a gold or ink line across
  the top), so the line runs straight.
- Hairline borders (1px Rule) instead of shadows. Only dialogs and menus
  that float above the page get a shadow.
- No gradients, glows, glassy blur or background patterns.

## 4. Icons

- One outline set for the whole site: `L2G_ICON('name')` from
  `assets/icons.js`. Current icons: lock, arrow-right, arrow-left, check,
  x, chevron-down, land, grid, offtake.
- Drawn on a 24 x 24 grid, **1.7 stroke**, round caps and joins, no fill.
- Colour always comes from the surrounding text (`currentColor`).
- Size in em so the icon matches its text (the `.ic` class: 1.15em).
  Icon before the label, 0.4em gap.
- **No emoji** in the interface. No filled, 3D, stock or third-party icons.
- Need a new icon? Draw it in the same style, add it to `icons.js`, and
  list it above.

**Locked content** always uses the same pattern: lock icon + plain label
(for example "Log in to view"), no arrow, in gold ink or forest text.

## 5. Components

- **Primary button:** forest background, white text, 6px corners, with the
  arrow the site adds automatically. On dark backgrounds: gold with ink text.
- **Secondary button:** white with a 1px ink or forest border.
- **Text link:** forest, underlined. A trailing arrow (→) only when it
  leads somewhere new.
- **Tags:** one shape. 0.7rem, 600, uppercase, 0.08em tracking, 6px corners.
  Neutral (stone-2 / ink 2), sample or pending (gold tint / gold ink),
  done (green tint / green). One tag per card at most.
- **Dialogs:** wide two-column panel: a site photo on the left (with a
  short caption on a forest gradient), and on the right a kicker with an
  icon, heading, one paragraph, buttons and one line of fine print. 3px
  gold top rule, 10px corners. No drawn artwork or decorative steps. On
  phones it becomes a bottom sheet with a short photo strip and stacked
  buttons.
- **Cards:** white or stone, 1px rule border or no border on stone,
  10px corners. Active card: forest border on stone, no glow.

## 6. Motion

- Allowed: fade in on scroll, the hero video, the header ticker, the
  offering-page timeline, the map zoom. Dialogs fade and rise 10px.
- Not allowed: hover lifts, pulses, bouncing icons, staggered "reveal"
  animations on small UI, spinning or glowing decoration.
- Respect `prefers-reduced-motion`.

## 7. Words

- Plain, specific, second person. Concrete nouns: land, substation, bay,
  MW, PPA, open access.
- Headings: short, sentence case, no full stop on the website.
- Indian English and units (₹, lakh, crore, MW, "programme").
- Only confirmed numbers. If a number isn't confirmed, leave it out.
- Leadership "has executed 2 GW+"; never "we built 2 GW".
- Banned words: revolutionary, cutting-edge, unlock the potential,
  one-stop-shop, seamless, best-in-class, guaranteed savings, synergies,
  leverage, solutions, empower, next-generation.
- Calls to action: businesses "Share your power bill."; IPPs and EPCs
  "Tell us your MW and your state."

## 8. Photography

- **Real photos only**: Indian solar and wind sites, substations,
  transmission lines, farmland. No AI-generated images, no illustrations
  standing in for photos, no handshake or office-team stock clichés.
- **Licensed**: photos from Pexels or Unsplash (free licence, no
  attribution required, but never imply a pictured site is ours), or
  photos we own. Note every photo's source in the table below.
- **One treatment**: full colour, cropped to fill (cover), no filters,
  duotones or tints. When text sits on a photo, put a forest gradient
  under the text (transparent to 85-95% forest) so it stays readable.
- **Served at size**: request the width you display (the `w=` parameter),
  set `width` and `height`, `loading="lazy"` below the fold, and write alt
  text that says what the photo shows (empty alt only when it's purely
  decorative and the text says it all).
- **Where photos go**: page heroes, service cards, the login and sign-up
  panel, and the members-only dialog. Not inside data views (map,
  project cards, admin).

| Photo | Source | Used on |
|---|---|---|
| Utility-scale solar farm in a rural landscape | Pexels #35105440 | Home, login and sign-up panel, members-only dialog |
| Hospital ward with three beds and patient monitors | Unsplash 1778151270757-f3793f65e2de (Irshad Pathan) | Hospitals tile on For businesses, Hospitals industry page |

## 9. Logo

- Use the header logo as it is: the half-sun mark plus the "land2grid"
  wordmark in Archivo, with the "2" in gold and ember.
- Always lowercase "land2grid" in running text.
- In emails use the Dark logo PNG, `assets/brand/land2grid-logo_dark.png`,
  shown 150 px wide on the forest header (email apps can't show SVG).
  `assets/email-logo.png` is retired.
- The older full-colour badge logo (`assets/logo-full.png`) is retired
  for the website and emails.
