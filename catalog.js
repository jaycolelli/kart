/* Akamai Kart catalog: racers, karts, zones, product-themed hazards / pads / items, and the one-lap track layout.
   Product lines follow the Journey hub cards (see slides/journey-hub/notes/akamai-kart-concept.md). Public product language only. */
(function (root) {
'use strict';
var RACERS = [
  { id: 'wave', name: 'Wave', blurb: 'The Akamai wave, on wheels.' },
  { id: 'node', name: 'Node', blurb: 'A compact edge node.' },
  { id: 'sentinel', name: 'Sentinel', blurb: 'A shield that drives.' },
  { id: 'pulse', name: 'Pulse', blurb: 'A packet with places to be.' }
];
// Stats are internal multipliers only; the UI describes karts in words, never numbers.
var KARTS = [
  { id: 'edge', name: 'Edge Kart', blurb: 'Light and nimble. Tight corners.', max: 0.97, accel: 1.12, steer: 1.22, grip: 0.82, tough: 1.0 },
  { id: 'cruiser', name: 'Compute Cruiser', blurb: 'Stable. Holds its line through traffic.', max: 1.0, accel: 1.0, steer: 1.0, grip: 0.95, tough: 0.75 },
  { id: 'sprinter', name: 'GPU Sprinter', blurb: 'Fastest on straights, looser in corners.', max: 1.05, accel: 0.96, steer: 0.92, grip: 1.25, tough: 1.0 },
  { id: 'pod', name: 'Sandbox Pod', blurb: 'Hazards glance off. Drops land closer.', max: 0.98, accel: 1.0, steer: 1.0, grip: 1.0, tough: 0.6 }
];
var ZONES = [
  { id: 'edge', name: 'Edge City', sub: 'Edge DNS · DNS Posture · Prolexic · Guardicore', len: 360, ground: ['#eef3f8', '#e7eef5'], decor: 'tower' },
  { id: 'access', name: 'Access District', sub: 'Enterprise App. Access · Secure Internet Access · Akamai MFA', len: 300, ground: ['#f1f4f7', '#e9eef3'], decor: 'gate' },
  { id: 'app', name: 'App Alley', sub: 'App & API Protector · Bot & Agent Control · Account, Content, Client-Side · API Security', len: 420, ground: ['#eef1f6', '#e6eaf1'], decor: 'rack' },
  { id: 'cloud', name: 'Cloud Switchbacks', sub: 'Cloud Compute · GPU · LKE · Functions · Inference · Agent Sandbox', len: 360, ground: ['#eff6fa', '#e6f0f7'], decor: 'cloud' },
  { id: 'canyon', name: 'Prompt Canyon', sub: 'Workforce Protector · AI & API Manager · Firewall for AI · AI Brand Presence · Brand Guardian', len: 360, ground: ['#f3f3f5', '#ebecef'], decor: 'slab' }
];
/* Things on the track. cls: hazard | counter | pad | box | strip | wall.
   For counters, 'guards' lists the hazard types they make you immune to for a few seconds. */
var THINGS = {
  // ---- hazards
  flood:    { cls: 'hazard', name: 'Traffic Flood', product: 'Prolexic Solutions', tip: 'A DDoS-style flood of dummy karts. Prolexic scrubs floods: grab the Scrub pad.', w: 0.2, ghostable: true },
  pothole:  { cls: 'hazard', name: 'Misconfig Pothole', product: 'DNS Posture Mgt.', tip: 'Hidden until you are close. A Posture Sweep reveals and fills them.', w: 0.18, hidden: true },
  slick:    { cls: 'hazard', name: 'Lateral Slick', product: 'Guardicore', tip: 'Tries to slide you sideways. A Segment Wall stops lateral movement.', w: 0.22 },
  phish:    { cls: 'hazard', name: 'Phishing Billboard', product: 'Secure Internet Access', tip: 'That “free boost” was a phish. The DNS Firewall pad blocks it.', w: 0.2 },
  waf:      { cls: 'wall',   name: 'WAF Gate', product: 'App & API Protector', tip: 'The WAF inspects every lane. Take the open lane, the clean request.', w: 0.3 },
  swarm:    { cls: 'hazard', name: 'Bot Swarm', product: 'Bot & Agent Control', tip: 'Bad bots clog the lane. Good Bot Pass lets you through.', w: 0.16, ghostable: true },
  swap:     { cls: 'hazard', name: 'Takeover Swap', product: 'Account Protector', tip: 'Someone else is steering! Account Lock or a FIDO2 Key stops it.', w: 0.18 },
  drone:    { cls: 'hazard', name: 'Scraper Drone', product: 'Content Protector', tip: 'Scrapers grab your item. The Honeypot pad traps them.', w: 0.18 },
  hook:     { cls: 'hazard', name: 'Skimmer Hook', product: 'Client-Side Protection', tip: 'A skimmer latched on. Steer left-right to shake it, or take Script Lock.', w: 0.18 },
  trap:     { cls: 'strip',  name: 'Shadow Shortcut', product: 'API Security', tip: 'A shortcut that is not really there. The API Map marks the real path.', w: 0.2, hazardStrip: true },
  inject:   { cls: 'hazard', name: 'Injection Prompt', product: 'Firewall for AI', tip: 'A prompt tried to hijack your steering. Prompt Shield blocks it.', w: 0.2 },
  spill:    { cls: 'hazard', name: 'Prompt Spill', product: 'Workforce Protector', tip: 'Leaked data is slippery. DLP Wipe clears the trail.', w: 0.24 },
  imposter: { cls: 'hazard', name: 'Imposter Kart', product: 'Brand Guardian', tip: 'A kart in your colors. Authenticity Check pops the disguise.', w: 0.18, ghostable: true },
  cone:     { cls: 'hazard', name: 'Loose Pods', product: 'LKE: Managed Kubernetes', tip: 'Scattered pods. Orchestrate lines them up.', w: 0.14, ghostable: true },
  median:   { cls: 'wall',   name: 'Route Split', product: 'AI & API Manager', tip: 'The road splits. Smart Route picks the cleaner side.', w: 0.12 },
  // ---- counters (product defends you)
  scrub:        { cls: 'counter', name: 'Scrub', product: 'Prolexic Solutions', guards: ['flood'], tip: 'DDoS floods pass right through you for a few seconds.' },
  sweep:        { cls: 'counter', name: 'Posture Sweep', product: 'DNS Posture Mgt.', guards: ['pothole'], tip: 'Misconfig potholes revealed and filled.' },
  segwall:      { cls: 'counter', name: 'Segment Wall', product: 'Guardicore', guards: ['slick'], tip: 'Microsegmentation: no more lateral slides.' },
  dnsfw:        { cls: 'counter', name: 'DNS Firewall', product: 'Secure Internet Access', guards: ['phish'], tip: 'Phishing billboards blocked.' },
  goodbot:      { cls: 'counter', name: 'Good Bot Pass', product: 'Bot & Agent Control', guards: ['swarm'], tip: 'Bad bots filtered, good traffic flows.' },
  acctlock:     { cls: 'counter', name: 'Account Lock', product: 'Account Protector', guards: ['swap'], tip: 'Your account, your steering.' },
  honeypot:     { cls: 'counter', name: 'Honeypot', product: 'Content Protector', guards: ['drone'], tip: 'Scraper drones trapped. Your item is safe.' },
  scriptlock:   { cls: 'counter', name: 'Script Lock', product: 'Client-Side Protection', guards: ['hook'], tip: 'Malicious scripts blocked. Hooks fall off.' },
  apimap:       { cls: 'counter', name: 'API Map', product: 'API Security', guards: ['trap'], tip: 'Shadow shortcuts marked and closed.' },
  promptshield: { cls: 'counter', name: 'Prompt Shield', product: 'Firewall for AI', guards: ['inject'], tip: 'Prompt injections blocked.' },
  dlpwipe:      { cls: 'counter', name: 'DLP Wipe', product: 'Workforce Protector', guards: ['spill'], tip: 'Data leaks cleaned up.' },
  authcheck:    { cls: 'counter', name: 'Authenticity Check', product: 'Brand Guardian', guards: ['imposter'], tip: 'Imposters exposed. They spin out.' },
  // ---- power pads
  anycast:     { cls: 'pad', name: 'Anycast Signpost', product: 'Edge DNS', tip: 'The racing line snaps into view.' },
  onramp:      { cls: 'strip', name: 'Authorized On-Ramp', product: 'Enterprise App. Access', tip: 'Your private lane. Stay on it for a boost.', w: 0.2 },
  fido2:       { cls: 'pad', name: 'FIDO2 Key', product: 'Akamai MFA', tip: 'Verified driver: takeover and imposter hazards cannot touch you.' },
  spinup:      { cls: 'pad', name: 'Instance Spin-Up', product: 'Akamai Cloud Compute', tip: 'More capacity under you. Steady boost.' },
  gpu:         { cls: 'pad', name: 'GPU Burst', product: 'GPU instances', tip: 'Short, sharp sprint. Hold on in the corners.' },
  orchestrate: { cls: 'pad', name: 'Orchestrate', product: 'LKE: Managed Kubernetes', tip: 'Traffic falls into line. Clean merge.' },
  blink:       { cls: 'pad', name: 'Edge Blink', product: 'Akamai Functions', tip: 'Low latency: hop straight to the next corner.' },
  racingline:  { cls: 'pad', name: 'Racing Line', product: 'Akamai Inference', tip: 'A ghost line shows the best path for a moment.' },
  sandbox:     { cls: 'pad', name: 'Sandbox Bubble', product: 'Akamai Agent Sandbox', tip: 'Isolated: hazards bounce off. Outbound blocked, so no items.' },
  smartroute:  { cls: 'pad', name: 'Smart Route', product: 'AI & API Manager', tip: 'Routed onto the cleaner path.' },
  beacon:      { cls: 'pad', name: 'Visibility Beacon', product: 'AI Brand Presence', tip: 'Easier to find: everyone sees you on the map, and you draft ahead.' },
  box:         { cls: 'box', name: 'Item Box', product: '', tip: '' }
};
// Held items (rolled by the server at item boxes). 'drop' items leave a hazard behind you for the racers chasing you.
var ITEMS = {
  spinup: { name: 'Instance Spin-Up', product: 'Akamai Cloud Compute', kind: 'boost' },
  gpu: { name: 'GPU Burst', product: 'GPU instances', kind: 'boost' },
  blink: { name: 'Edge Blink', product: 'Akamai Functions', kind: 'boost' },
  fido2: { name: 'FIDO2 Key', product: 'Akamai MFA', kind: 'shield' },
  sandbox: { name: 'Sandbox Bubble', product: 'Akamai Agent Sandbox', kind: 'shield' },
  racingline: { name: 'Racing Line', product: 'Akamai Inference', kind: 'guide' },
  orchestrate: { name: 'Orchestrate', product: 'LKE: Managed Kubernetes', kind: 'guide' },
  beacon: { name: 'Visibility Beacon', product: 'AI Brand Presence', kind: 'boost' },
  botswarm: { name: 'Bot Swarm', product: 'Bot & Agent Control', kind: 'drop', drop: 'swarm' },
  injection: { name: 'Injection Prompt', product: 'Firewall for AI', kind: 'drop', drop: 'inject' }
};
var L = -0.62, C = 0, R = 0.62;
/* Layout: [segment within zone, type, x, extra]. Segment numbers are absolute below (zone starts are summed). */
function layout() {
  var z = [], start = [], s = 0;
  ZONES.forEach(function (zn) { start.push(s); s += zn.len; });
  var raceSegs = s, box = 0, o = [];
  function at(zi, seg, type, x, ex) { var t = { seg: start[zi] + seg, type: type, x: x, zone: zi }; if (ex) for (var k in ex) t[k] = ex[k]; o.push(t); }
  function boxes(zi, seg) { [L, C, R].forEach(function (x) { at(zi, seg, 'box', x, { box: box++ }); }); }
  // Zone 0: Edge City
  boxes(0, 48);
  at(0, 72, 'anycast', C);
  at(0, 86, 'sweep', R);
  [[98, L], [108, R], [118, C], [130, L], [140, R]].forEach(function (a) { at(0, a[0], 'pothole', a[1]); });
  at(0, 160, 'scrub', L);
  [[176, C], [176, R], [188, L], [188, C], [200, C], [200, R], [212, L], [212, R]].forEach(function (a, i) { at(0, a[0], 'flood', a[1], { sway: 0.12, ph: i }); });
  at(0, 232, 'segwall', C);
  [[248, L], [260, R], [272, C], [284, L]].forEach(function (a) { at(0, a[0], 'slick', a[1]); });
  boxes(0, 306);
  at(0, 334, 'anycast', R);
  // Zone 1: Access District
  at(1, 18, 'onramp', -0.86, { len: 70 });
  at(1, 104, 'dnsfw', R);
  [[122, C], [140, L], [158, R], [176, C]].forEach(function (a) { at(1, a[0], 'phish', a[1]); });
  boxes(1, 200);
  [[224, L], [244, R]].forEach(function (a) { at(1, a[0], 'phish', a[1]); });
  at(1, 272, 'fido2', C);
  // Zone 2: App Alley
  at(2, 20, 'waf', 0, { gap: R });
  at(2, 46, 'waf', 0, { gap: L });
  at(2, 74, 'goodbot', C);
  [[90, L], [90, C], [104, C], [104, R], [118, L], [118, R]].forEach(function (a, i) { at(2, a[0], 'swarm', a[1], { sway: 0.16, ph: i * 1.7 }); });
  at(2, 140, 'acctlock', L);
  [[156, C], [172, R], [186, L]].forEach(function (a) { at(2, a[0], 'swap', a[1]); });
  boxes(2, 204);
  at(2, 224, 'honeypot', R);
  [[240, L], [252, C], [264, R]].forEach(function (a, i) { at(2, a[0], 'drone', a[1], { sway: 0.2, ph: i * 2 }); });
  at(2, 286, 'scriptlock', C);
  [[300, L], [314, R], [328, C]].forEach(function (a) { at(2, a[0], 'hook', a[1]); });
  at(2, 344, 'apimap', L);
  at(2, 354, 'trap', 0.86, { len: 34 });
  at(2, 398, 'waf', 0, { gap: C });
  // Zone 3: Cloud Switchbacks
  at(3, 18, 'spinup', C);
  at(3, 60, 'gpu', L);
  at(3, 100, 'orchestrate', R);
  [[116, L], [118, C], [124, R], [130, C], [136, L]].forEach(function (a) { at(3, a[0], 'cone', a[1]); });
  boxes(3, 160);
  at(3, 192, 'blink', C);
  at(3, 226, 'racingline', R);
  at(3, 262, 'spinup', L);
  at(3, 296, 'sandbox', C);
  at(3, 330, 'gpu', R);
  // Zone 4: Prompt Canyon
  at(4, 18, 'promptshield', C);
  [[36, L], [52, R], [68, C], [84, L], [100, R]].forEach(function (a) { at(4, a[0], 'inject', a[1]); });
  at(4, 120, 'dlpwipe', R);
  [[136, C], [150, L], [164, R], [178, C]].forEach(function (a) { at(4, a[0], 'spill', a[1]); });
  at(4, 196, 'smartroute', C);
  for (var m = 206; m <= 262; m += 4) at(4, m, 'median', 0);
  [[220, R + 0.1], [236, 0.42], [252, R]].forEach(function (a) { at(4, a[0], 'spill', a[1]); });
  boxes(4, 276);
  at(4, 288, 'authcheck', L);
  [[302, C], [316, R], [330, L]].forEach(function (a, i) { at(4, a[0], 'imposter', a[1], { sway: 0.3, ph: i * 1.3 }); });
  at(4, 346, 'beacon', C);
  return { things: o, raceSegs: raceSegs, zoneStart: start, boxes: box };
}
/* Road shape per zone: [segments, curve, hill] runs. Curves are eased in and out by the builder. */
var SHAPE = [
  [[40, 0, 0], [60, 2, 0], [40, 0, 0], [70, -3, 0], [50, 0, 0], [60, 3, 0], [40, 0, 0]],
  [[60, 0, 0], [50, -2, 0], [50, 0, 0], [60, 2.5, 0], [80, 0, 0]],
  [[40, 0, 0], [50, 3, 0], [40, 0, 0], [50, -3, 0], [60, 0, 0], [40, 4, 0], [40, -4, 0], [60, 0, 0], [40, 2, 0]],
  [[50, 3, 20], [50, -4, -20], [50, 4, 30], [40, 0, -30], [60, -5, 25], [50, 5, -25], [60, 0, 0]],
  [[60, 0, 0], [60, -2, 0], [80, 0, 0], [60, 3, 0], [60, 0, 0], [40, 0, 0]]
];
var api = { RACERS: RACERS, KARTS: KARTS, ZONES: ZONES, THINGS: THINGS, ITEMS: ITEMS, SHAPE: SHAPE, layout: layout, LANES: [L, C, R] };
api.kart = function (id) { for (var i = 0; i < KARTS.length; i++) if (KARTS[i].id === id) return KARTS[i]; return KARTS[1]; };
api.racer = function (id) { for (var i = 0; i < RACERS.length; i++) if (RACERS[i].id === id) return RACERS[i]; return RACERS[0]; };
root.KART_CATALOG = api;
if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
