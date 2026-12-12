/* land2grid icon set
   One family for the whole site. Rules (see docs/BRAND.md):
   - drawn on a 24 x 24 grid, outline only, 1.7 stroke, round caps and joins
   - colour comes from the text around it (currentColor), never hard-coded
   - sized in em by the .ic class, so an icon matches the text it sits in
   - no emoji, no filled icons, no third-party icon fonts
   Usage: L2G_ICON('lock') returns an inline <svg> string. */
(function () {
  var P = {
    lock: '<rect x="5" y="11" width="14" height="9.5" rx="1.5"/><path d="M8.5 11V8a3.5 3.5 0 0 1 7 0v3"/>',
    'arrow-right': '<path d="M5 12h14"/><path d="m13 6 6 6-6 6"/>',
    'arrow-left': '<path d="M19 12H5"/><path d="m11 6-6 6 6 6"/>',
    check: '<path d="m5 12.5 4.5 4.5L19 7.5"/>',
    x: '<path d="M6 6l12 12M18 6 6 18"/>',
    'chevron-down': '<path d="m6 9 6 6 6-6"/>',
    // service icons: land, grid connectivity, offtake (C&I buyer)
    land: '<path d="M3 20 8 10h8l5 10z"/><path d="M12 10v10M10 10l-3 10M14 10l3 10"/><circle cx="18" cy="5" r="1.8"/>',
    grid: '<path d="M9.5 21 12 3l2.5 18"/><path d="M6 7h12M7.5 11.5h9M8.8 16h6.4"/><path d="M6 7v2M18 7v2"/>',
    offtake: '<path d="M3 21V11l5 3v-3l5 3v-3l5 3V5h3v16z"/><path d="M7 18h2M12 18h2"/>'
  };
  function icon(name, label) {
    var body = P[name];
    if (!body) return '';
    var a11y = label ? ' role="img" aria-label="' + String(label).replace(/"/g, '&quot;') + '"' : ' aria-hidden="true" focusable="false"';
    return '<svg class="ic ic-' + name + '" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"' + a11y + '>' + body + '</svg>';
  }
  window.L2G_ICON = icon;
  window.L2G_ICON_NAMES = Object.keys(P);
})();
