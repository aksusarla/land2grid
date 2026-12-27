# Bill calculations

`states.js` (tariffs), `engine.js` (the sums) and `meter.js` (reading meter
files) come from the bill analyser and are copied here unchanged. Fix them
there, run its tests, then copy the new files over and raise the `?v=` numbers
in `business/`.

They set `L2G_STATES`, `L2G_ENGINE` and `L2G_METER`, and have no page code.
One site is one JSON record (`v: 1`), stored in `buyer_sites.record`.

Solar, battery and developer prices in `engine.js` are planning estimates.
