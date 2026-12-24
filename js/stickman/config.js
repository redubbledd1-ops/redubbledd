export const cfg = Object.assign({
  platform: '.side-menu',
  color: '#ff2a2a',
  glow: true,
  size: 26,
  walkSpeed: 1.2,
  gravity: 0.55,
  launchBoost: 14,   // extra kick omhoog bij launch
  fallBoost: 4,      // extra duw omlaag bij fall
  standoff: 80,     // afstand waar hij stopt
  fleeRadius: 50,   // NIEUW: te dichtbij = weglopen
  easeRadius: 60,
  footSink: 6,       // px dat z'n voeten INT het platform gedrukt worden
  debug: false
}, window.StickmanConfig || {});
