/* Akamai Kart race: pseudo-3D road renderer, kart physics, product hazards / pads / items, and the race HUD.
   Network-agnostic: the app wires net events in through the public methods (setState, addDrop, giveItem, ...). */
(function (root) {
'use strict';
var CAT = root.KART_CATALOG, MK = root.KART_MARKS;
var SEG = 200, ROADW = 2000, RUMBLE = 3, DRAW = 220, FOV = 100, CAMH = 1000;
var DEPTH = 1 / Math.tan((FOV / 2) * Math.PI / 180), PLAYERZ = CAMH * DEPTH;
var NAVY = MK.NAVY, BLUE = MK.BLUE, WARM = MK.WARM;
var PAD_LEN = 4;

function easeIn(a, b, p) { return a + (b - a) * Math.pow(p, 2); }
function easeInOut(a, b, p) { return a + (b - a) * ((-Math.cos(p * Math.PI) / 2) + 0.5); }
function lerp(a, b, p) { return a + (b - a) * p; }
function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }

function buildTrack() {
  var lay = CAT.layout(), segs = [], y = 0;
  function add(curve, yy, zone) {
    var n = segs.length;
    segs.push({ i: n, zone: zone, curve: curve, p1: { world: { y: y, z: n * SEG }, camera: {}, screen: {} }, p2: { world: { y: yy, z: (n + 1) * SEG }, camera: {}, screen: {} },
      things: [], flats: [], decor: [], clip: 0 });
    y = yy;
  }
  CAT.SHAPE.forEach(function (runs, zi) {
    runs.forEach(function (r) {
      var n = r[0], curve = r[1], dh = r[2] * 100, enter = Math.min(12, Math.floor(n / 4)), leave = enter, hold = n - enter - leave, y0 = y, y1 = y + dh;
      for (var k = 0; k < n; k++) {
        var c = k < enter ? easeIn(0, curve, k / enter) : k < enter + hold ? curve : easeInOut(curve, 0, (k - enter - hold) / leave);
        add(c, easeInOut(y0, y1, (k + 1) / n), zi);
      }
    });
  });
  var raceSegs = segs.length;
  for (var k = 0; k < DRAW + 80; k++) add(0, y, CAT.ZONES.length - 1);
  // decor, deterministic
  var seed = 7; function rnd() { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; }
  for (var s = 10; s < segs.length; s += 7) {
    var zi = segs[s].zone, side = (s / 7) % 2 ? 1 : -1;
    segs[s].decor.push({ kind: CAT.ZONES[zi].decor, x: side * (1.7 + rnd() * 1.4), v: rnd() });
    if (rnd() > 0.55) segs[s].decor.push({ kind: CAT.ZONES[zi].decor, x: -side * (2.2 + rnd() * 1.6), v: rnd() });
  }
  // zone gantries + start + finish
  lay.zoneStart.forEach(function (st, zi) { segs[Math.max(6, st + 2)].decor.push({ kind: 'gantry', x: 0, label: CAT.ZONES[zi].name }); });
  segs[raceSegs].decor.push({ kind: 'gantry', x: 0, label: 'FINISH', finish: true });
  // things
  var things = lay.things.map(function (t, idx) {
    var d = CAT.THINGS[t.type], o = { id: idx, type: t.type, def: d, seg: t.seg, x: t.x, x0: t.x, w: d.w || 0.2, sway: t.sway || 0, ph: t.ph || 0, gap: t.gap, box: t.box, len: t.len || 0, hit: false };
    return o;
  });
  things.forEach(addThing);
  function addThing(o) {
    var d = o.def;
    if (d.cls === 'strip') { for (var k = 0; k < o.len; k++) if (segs[o.seg + k]) segs[o.seg + k].flats.push(o); segs[o.seg].things.push(o); }
    else if (d.cls === 'pad' || d.cls === 'counter' || o.type === 'phish' || o.type === 'pothole' || o.type === 'slick' || o.type === 'spill') {
      for (var j = 0; j < PAD_LEN; j++) if (segs[o.seg + j]) segs[o.seg + j].flats.push(o);
      segs[o.seg].things.push(o);
    } else segs[o.seg].things.push(o);
  }
  return { segs: segs, raceSegs: raceSegs, len: raceSegs * SEG, things: things, layout: lay, addThing: addThing };
}

function Race(canvas, hud, opts) {
  this.cv = canvas; this.ctx = canvas.getContext('2d'); this.hud = hud; this.o = opts;
  this.rm = !!opts.reducedMotion; this.auto = !!opts.autopilot;
  this.me = opts.me; this.kart = CAT.kart(opts.me.kart);
  this.T = buildTrack();
  this.maxSpeed = SEG * 41.6 * this.kart.max;
  this.pos = 0; this.x = 0; this.speed = 0; this.lastSeg = 0; this.steer = 0;
  this.input = { left: false, right: false, brake: false, tilt: null };
  this.fx = {}; this.immune = {}; this.item = null; this.rolling = 0;
  this.others = {}; this.finished = false; this.started = false; this.startAt = 0;
  this.shake = { n: 0, last: 0, t: 0 }; this.toastT = 0; this.zone = -1; this.place = 0; this.slideV = 0;
  this.ghostLine = 0; this.jackDir = 0; this.tilt = 0; this.decorT = 0; this.beacons = {};
  this.sendT = 0; this.now = 0; this.frame = this.frame.bind(this); this.running = false;
  this.resize();
}
Race.prototype.resize = function () {
  var dpr = Math.min(2, root.devicePixelRatio || 1), r = this.cv.getBoundingClientRect();
  this.W = Math.max(320, Math.round(r.width * dpr)); this.H = Math.max(200, Math.round(r.height * dpr));
  this.cv.width = this.W; this.cv.height = this.H; this.dpr = dpr;
};
Race.prototype.run = function (startAtLocal) {
  this.startAt = startAtLocal; this.running = true; this.last = performance.now();
  requestAnimationFrame(this.frame);
};
Race.prototype.stop = function () { this.running = false; };
Race.prototype.frame = function (t) {
  if (!this.running) return;
  var dt = Math.min(0.05, (t - this.last) / 1000); this.last = t; this.now = t;
  try { this.update(dt, t); this.render(t); } catch (e) { if (!this.errLogged) { this.errLogged = true; console.error('race frame', e); } }
  requestAnimationFrame(this.frame);
};
Race.prototype.has = function (k) { return (this.fx[k] || 0) > this.now; };
Race.prototype.isImmune = function (type) { return this.has('sandbox') || (this.immune[type] || 0) > this.now || (this.has('ghost') && CAT.THINGS[type].ghostable); };
Race.prototype.seg = function (z) { var s = this.T.segs; return s[clamp(Math.floor(z / SEG), 0, s.length - 1)]; };
Race.prototype.progress = function () { return clamp((this.pos) / this.T.len, 0, 1); };
Race.prototype.thingX = function (o, t) { return o.sway ? o.x0 + Math.sin(t / 1000 * 1.4 + o.ph) * o.sway : o.x; };

/* Steering target: look ahead and pick the lane with the least trouble and the most help. Used by autopilot and guide effects. */
Race.prototype.bestX = function () {
  var segs = this.T.segs, s0 = Math.floor((this.pos + PLAYERZ) / SEG), lanes = CAT.LANES.slice(), self = this, t = this.now;
  var cost = lanes.map(function () { return 0; }), gateGap = null, split = false;
  for (var n = 1; n < 40; n++) {
    var sg = segs[s0 + n]; if (!sg) break;
    var wgt = n < 8 ? 3 : n < 20 ? 1.5 : 0.6;
    sg.things.concat(sg.flats).forEach(function (o) {
      if (o.hit && o.def.cls !== 'strip') return;
      var cls = o.def.cls, ox = self.thingX(o, t);
      if (o.type === 'waf') { if (gateGap === null && n < 30) gateGap = o.gap; return; }
      if (o.type === 'median') { split = true; return; }
      lanes.forEach(function (lx, i) {
        var d = Math.abs(lx - ox);
        if (o.type === 'trap') { if (lx > 0.4 && !self.isImmune('trap')) cost[i] += 2 * wgt; return; }
        if (o.type === 'onramp') { if (lx < -0.4) cost[i] -= 0.4 * wgt; return; }
        if (d > 0.36) return;
        if (cls === 'hazard' && !self.isImmune(o.type)) cost[i] += 2 * wgt;
        else if (cls === 'pad' || cls === 'counter') cost[i] -= 0.8 * wgt;
        else if (cls === 'box' && !self.item) cost[i] -= 0.5 * wgt;
      });
    });
  }
  if (gateGap !== null) return gateGap;
  if (split) return -0.55;
  var best = 0;
  for (var i = 1; i < lanes.length; i++) if (cost[i] < cost[best] - 0.01 || (Math.abs(cost[i] - cost[best]) < 0.01 && Math.abs(lanes[i] - this.x) < Math.abs(lanes[best] - this.x))) best = i;
  return lanes[best];
};

Race.prototype.update = function (dt, t) {
  var k = this.kart, segs = this.T.segs, started = performance.now() >= this.startAt;
  this.started = started;
  var pseg = this.seg(this.pos + PLAYERZ), speedPct = this.speed / this.maxSpeed;
  // ---- input
  var steer = 0;
  if (this.input.tilt !== null) steer = clamp(this.input.tilt, -1, 1);
  if (this.input.left) steer -= 1; if (this.input.right) steer += 1;
  steer = clamp(steer, -1, 1);
  // Guide pull only steers when the player isn't: a held steer key keeps full authority.
  var guided = this.auto || this.has('guide') || this.finished;
  if (guided) { var bx = this.bestX(); var g = clamp((bx - this.x) * 3, -1, 1); steer = (this.auto || this.finished) ? g : ((this.input.left || this.input.right) ? steer : clamp(g * 0.7, -1, 1)); }
  if (this.has('invert')) steer = -steer;
  if (this.has('jack')) steer = this.jackDir * 0.9;
  // skimmer hook: shake it off with quick left-right
  if (this.has('hook') && steer) {
    var sgn = steer > 0 ? 1 : -1;
    if (sgn !== this.shake.last) { this.shake.last = sgn; if (t - this.shake.t < 700) this.shake.n++; else this.shake.n = 1; this.shake.t = t; }
    if (this.shake.n >= 4 || this.auto) { this.fx.hook = 0; this.toast('Shaken off', 'Skimmer Hook gone', 'pad'); this.shake.n = 0; }
  }
  if (this.has('spin') || this.has('stun')) steer = 0;
  // ---- speed
  var cap = this.maxSpeed;
  if (this.has('gpu')) cap *= 1.32; else if (this.has('boost')) cap *= 1.16; else if (this.has('draft')) cap *= 1.1;
  if (this.has('tar')) cap *= 0.45; if (this.has('hook')) cap *= 0.7; if (this.has('spin')) cap *= 0.25; if (this.has('stun')) cap = 0;
  var off = Math.abs(this.x) > 1.05;
  if (off) cap = Math.min(cap, this.maxSpeed * 0.35);
  var accel = (this.maxSpeed / 3.2) * k.accel * ((this.has('gpu') || this.has('boost')) ? 2.2 : 1);
  if (!started) this.speed = 0;
  else if (this.input.brake && !this.auto) this.speed -= this.maxSpeed * 1.2 * dt;
  else if (this.speed < cap) this.speed = Math.min(cap, this.speed + accel * dt);
  else this.speed = Math.max(cap, this.speed - this.maxSpeed * 1.6 * dt);
  this.speed = clamp(this.speed, 0, this.maxSpeed * 1.4);
  // onramp strip boost
  // ---- lateral
  var dx = dt * 2.1 * Math.max(0.25, speedPct) * k.steer;
  this.x += dx * steer;
  this.x -= dx * speedPct * pseg.curve * 0.3 * k.grip * (this.has('gpu') ? 1.25 : 1) * (started ? 1 : 0);
  if (this.has('slide')) this.x += this.slideV * dt;
  this.x = clamp(this.x, -2.1, 2.1);
  this.steerVis = lerp(this.steerVis || 0, steer, 1 - Math.exp(-dt * 10));
  // ---- move
  var prevPos = this.pos;
  this.pos += this.speed * dt;
  if (!this.finished && this.pos >= this.T.len) { this.pos = Math.min(this.pos, this.T.len + SEG * 2); this.finish(); }
  this.pos = Math.min(this.pos, (segs.length - DRAW - 20) * SEG);
  // ---- collisions for every segment we crossed
  var s0 = Math.floor((prevPos + PLAYERZ) / SEG), s1 = Math.floor((this.pos + PLAYERZ) / SEG);
  if (started && !this.finished) for (var s = s0; s <= s1; s++) this.collide(segs[s], t);
  // ---- zone
  var zi = this.seg(this.pos + PLAYERZ).zone;
  if (zi !== this.zone && this.pos + PLAYERZ < this.T.len) { this.zone = zi; if (this.o.onZone) this.o.onZone(zi); }
  // ---- network
  this.sendT -= dt;
  if (this.sendT <= 0 && this.o.send) { this.sendT = 1 / 15; this.o.send(this.progress(), this.x, this.speed, this.flags()); }
  this.hudTick(t);
};
Race.prototype.flags = function () {
  return (this.has('spin') ? 1 : 0) | ((this.has('sandbox') || this.has('fido2')) ? 2 : 0) | ((this.has('boost') || this.has('gpu')) ? 4 : 0) |
    ((this.has('tar') || this.has('hook')) ? 8 : 0) | (this.has('beacon') ? 16 : 0) | (this.finished ? 32 : 0);
};
Race.prototype.collide = function (sg, t) {
  if (!sg) return;
  var self = this, kw = 0.16;
  sg.things.concat(sg.flats).forEach(function (o) {
    var d = o.def, ox = self.thingX(o, t), cls = d.cls;
    if (o.type === 'waf') {
      if (o.hit) return; o.hit = true;
      if (Math.abs(self.x - o.gap) > 0.3 && !self.has('sandbox')) self.hazard(o, 'spin');
      else self.toast('Clean request', 'Through the WAF Gate · App & API Protector', 'pad');
      return;
    }
    if (o.type === 'median') { if (Math.abs(self.x) < o.w + kw * 0.5 && !self.has('sandbox') && !o.hit) { o.hit = true; self.hazard(o, 'bump'); self.x = self.x < 0 ? -0.35 : 0.35; } return; }
    if (cls === 'strip') {
      var on = Math.abs(self.x - ox) < o.w + 0.05;
      if (o.type === 'onramp' && on) { self.fx.boost = Math.max(self.fx.boost || 0, self.now + 300); if (!o.hit) { o.hit = true; self.toast(d.name, d.product + ' · ' + d.tip, 'pad'); } }
      if (o.type === 'trap' && on && !o.hit) { if (self.isImmune('trap')) { o.hit = true; self.toast('Blocked shortcut', 'API Map marked it · API Security', 'pad'); } else { o.hit = true; self.hazard(o, 'dump'); } }
      return;
    }
    if (o.hit) return;
    if (Math.abs(self.x - ox) > o.w + kw) return;
    if (cls === 'box') { o.hit = true; self.pickup(o); return; }
    o.hit = true;
    if (cls === 'counter') { d.guards.forEach(function (g) { self.immune[g] = self.now + 7000; }); if (o.type === 'scriptlock') self.fx.hook = 0; self.toast(d.name, d.product + ' · ' + d.tip, 'counter'); return; }
    if (cls === 'pad') { self.pad(o.type, true); return; }
    if (cls === 'hazard') { if (self.isImmune(o.type) || ((o.type === 'swap' || o.type === 'imposter') && self.has('fido2'))) { self.toast('Blocked', d.name + ' · ' + d.product, 'counter'); return; } self.hazard(o); }
  });
};
Race.prototype.pad = function (type, fromTrack) {
  var d = CAT.THINGS[type] || {}, n = this.now, self = this;
  var tough = 1;
  switch (type) {
    case 'anycast': this.fx.guide = n + 2500; break;
    case 'racingline': this.fx.guide = n + 4000; this.ghostLine = n + 4000; break;
    case 'orchestrate': this.fx.ghost = n + 3500; this.fx.guide = n + 2000; break;
    case 'smartroute': this.fx.guide = n + 3000; this.fx.boost = n + 1000; break;
    case 'spinup': this.fx.boost = n + 1700; break;
    case 'gpu': this.fx.gpu = n + 1100; break;
    case 'blink': this.pos += SEG * 9; this.fx.blinkfx = n + 250; break;
    case 'beacon': this.fx.draft = n + 2500; this.fx.beacon = n + 4000; break;
    case 'fido2': this.fx.fido2 = n + 9000; break;
    case 'sandbox': this.fx.sandbox = n + 4500; break;
  }
  if (type === 'fido2' || type === 'sandbox' || type === 'beacon') this.o.onFx && this.o.onFx(type);
  var it = CAT.ITEMS[type];
  this.toast(d.name || (it && it.name), (d.product || (it && it.product)) + ' · ' + (d.tip || ''), 'pad');
};
Race.prototype.hazard = function (o, kind) {
  var d = o.def || CAT.THINGS[o.type], n = this.now, k = this.kart, dur = function (ms) { return ms * k.tough; };
  kind = kind || ({ flood: 'slow', swarm: 'slow', cone: 'slow', pothole: 'bump', slick: 'slide', spill: 'slide', phish: 'tar', swap: 'invert',
    drone: 'steal', hook: 'hook', inject: 'jack', imposter: 'bump' })[o.type] || 'slow';
  switch (kind) {
    case 'slow': this.speed *= 0.45; this.fx.slow = n + dur(700); break;
    case 'bump': this.speed *= 0.62; this.fx.bumpfx = n + 300; break;
    case 'slide': this.slideV = (this.x > 0 ? 1 : -1) * (o.type === 'slick' ? 1.5 : 1.1) * (Math.random() < 0.3 ? -1 : 1); this.fx.slide = n + dur(800); break;
    case 'tar': this.fx.tar = n + dur(1500); break;
    case 'spin': this.fx.spin = n + dur(1100); this.speed *= 0.5; break;
    case 'invert': this.fx.invert = n + dur(2000); break;
    case 'jack': this.jackDir = this.x >= 0 ? 1 : -1; this.fx.jack = n + dur(1100); break;
    case 'hook': this.fx.hook = n + dur(3200); this.shake.n = 0; break;
    case 'dump': this.speed = 0; this.x = 0; this.fx.stun = n + dur(800); break;
    case 'steal':
      if (this.item) { this.item = null; this.o.onStolen && this.o.onStolen(); this.renderItem(); } else { this.speed *= 0.7; }
      break;
  }
  if (!this.rm && kind !== 'tar') this.fx.shakefx = n + 280;
  this.toast(d.name, d.product + ' · ' + d.tip, 'hazard');
};
Race.prototype.pickup = function (o) {
  if (this.item || this.rolling > this.now) return;
  this.rolling = this.now + 5000; this.renderItem();
  this.o.onPickup && this.o.onPickup(o.box);
};
Race.prototype.giveItem = function (kind) { this.item = kind; this.rolling = 0; this.renderItem(); if (this.auto) { var self = this; setTimeout(function () { self.useItem(); }, 1200); } };
Race.prototype.useItem = function () {
  if (!this.item || this.finished || !this.started) return;
  if (this.has('sandbox')) { this.toast('Outbound blocked', 'Items wait until the Sandbox Bubble ends', 'counter'); return; }
  var kind = this.item, it = CAT.ITEMS[kind]; this.item = null; this.renderItem();
  if (it.kind === 'drop') {
    var back = this.kart.id === 'pod' ? 2 : 4;
    this.o.onUse && this.o.onUse(kind, Math.max(0, (this.pos + PLAYERZ - back * SEG) / this.T.len), this.x);
    this.toast(it.name + ' dropped', 'Racers behind you: watch out', 'pad');
  } else { this.o.onUse && this.o.onUse(kind); this.pad(kind, false); }
};
Race.prototype.addDrop = function (dr) {
  if (dr.by === this.me.id) return;
  var it = CAT.ITEMS[dr.kind]; if (!it || !it.drop) return;
  var seg = Math.floor(dr.p * this.T.len / SEG), type = it.drop, def = CAT.THINGS[type];
  if (seg <= Math.floor((this.pos + PLAYERZ) / SEG) + 1) return; // already past it
  var xs = type === 'swarm' ? [dr.x - 0.25, dr.x + 0.25] : [dr.x];
  var self = this;
  xs.forEach(function (x, i) { var o = { id: 'd' + dr.id + i, type: type, def: def, seg: seg, x: clamp(x, -0.8, 0.8), x0: clamp(x, -0.8, 0.8), w: def.w, sway: type === 'swarm' ? 0.12 : 0, ph: i, hit: false, dropped: true }; self.T.addThing(o); });
};
Race.prototype.setOthers = function (list, nowLocal) {
  var seen = {};
  for (var i = 0; i < list.length; i++) {
    var p = list[i], id = p[0]; if (id === this.me.id) continue; seen[id] = 1;
    var o = this.others[id] || (this.others[id] = { p: p[1], x: p[2], dp: p[1], dx: p[2] });
    o.p = p[1]; o.x = p[2]; o.s = p[3]; o.f = p[4]; o.on = p[5]; o.t = nowLocal;
  }
  for (var k in this.others) if (!seen[k]) delete this.others[k];
};
Race.prototype.setRoster = function (players) { var r = {}; players.forEach(function (p) { r[p.id] = p; }); this.roster = r; };
Race.prototype.finish = function () {
  if (this.finished) return; this.finished = true;
  this.o.onFinish && this.o.onFinish();
};

/* ---------------- render ---------------- */
Race.prototype.project = function (p, cx, cy, cz) {
  p.camera.x = (p.world.x || 0) - cx; p.camera.y = (p.world.y || 0) - cy; p.camera.z = (p.world.z || 0) - cz;
  p.screen.scale = DEPTH / p.camera.z;
  p.screen.x = Math.round(this.W / 2 + p.screen.scale * p.camera.x * this.W / 2);
  p.screen.y = Math.round(this.H / 2 - p.screen.scale * p.camera.y * this.H / 2);
  p.screen.w = Math.round(p.screen.scale * ROADW * this.W / 2);
};
Race.prototype.render = function (t) {
  var c = this.ctx, W = this.W, H = this.H, segs = this.T.segs, self = this;
  c.setTransform(1, 0, 0, 1, 0, 0);
  var shake = (this.has('shakefx') && !this.rm) ? (Math.random() - 0.5) * 6 * this.dpr : 0;
  c.translate(shake, 0);
  // sky
  var sky = c.createLinearGradient(0, 0, 0, H * 0.6); sky.addColorStop(0, '#ffffff'); sky.addColorStop(1, '#f2f5f9');
  c.fillStyle = sky; c.fillRect(-10, 0, W + 20, H);
  var base = this.seg(this.pos), basePct = (this.pos % SEG) / SEG, pseg = this.seg(this.pos + PLAYERZ);
  var pPct = ((this.pos + PLAYERZ) % SEG) / SEG, playerY = lerp(pseg.p1.world.y, pseg.p2.world.y, pPct);
  this.skyline(c, pseg.zone, t);
  var maxy = H, x = 0, dx = -(base.curve * basePct), camX = this.x * ROADW;
  for (var n = 0; n < DRAW; n++) {
    var sg = segs[base.i + n]; if (!sg) break;
    sg.p1.world.x = 0; sg.p2.world.x = 0;
    this.project(sg.p1, camX - x, playerY + CAMH, this.pos);
    this.project(sg.p2, camX - x - dx, playerY + CAMH, this.pos);
    x += dx; dx += sg.curve; sg.clip = maxy; sg.fog = n / DRAW;
    if (sg.p1.camera.z <= DEPTH || sg.p2.screen.y >= sg.p1.screen.y || sg.p2.screen.y >= maxy) { sg.vis = false; continue; }
    sg.vis = true;
    this.segment(c, sg);
    maxy = sg.p1.screen.y;
  }
  // sprites back to front
  for (n = DRAW - 1; n > 0; n--) {
    sg = segs[base.i + n]; if (!sg || !sg.p1.screen.scale || sg.p1.camera.z <= DEPTH) continue;
    var sc = sg.p1.screen.scale, sx = sg.p1.screen.x, sy = sg.p1.screen.y;
    c.save(); c.beginPath(); c.rect(-10, 0, W + 20, sg.clip); c.clip();
    for (var d = 0; d < sg.decor.length; d++) this.decor(c, sg.decor[d], sc, sx, sy, sg);
    for (var k2 = 0; k2 < sg.things.length; k2++) this.thing(c, sg.things[k2], sc, sx, sy, t, sg);
    this.othersIn(c, sg, sc, sx, sy, t);
    c.restore();
  }
  if (this.ghostLine > this.now) this.drawGhost(c, base);
  // player
  var kw = W * 0.2, tilt = 0;
  if (this.has('spin')) tilt = this.rm ? 0 : Math.sin(t / 60) * 0.5;
  else if (!this.rm) tilt = this.steerVis * 0.06;
  var bounce = (this.speed > 0 && !this.rm) ? Math.sin(t / 45) * this.dpr * (this.speed / this.maxSpeed) : 0;
  var py = H - H * 0.03 + bounce;
  if (this.has('sandbox')) { c.strokeStyle = BLUE; c.lineWidth = 3 * this.dpr; c.beginPath(); c.ellipse(W / 2, py - kw * 0.32, kw * 0.7, kw * 0.48, 0, 0, 7); c.stroke(); }
  if (this.has('fido2') && !this.has('sandbox')) { c.save(); c.strokeStyle = BLUE; c.lineWidth = 2 * this.dpr; c.setLineDash([8 * this.dpr, 6 * this.dpr]); c.beginPath(); c.ellipse(W / 2, py - kw * 0.32, kw * 0.66, kw * 0.44, 0, 0, 7); c.stroke(); c.restore(); }
  MK.kart(c, this.me.kart, this.me.racer, W / 2, py, kw, { me: true, tilt: tilt, outline: this.has('spin') && this.rm ? 'dashed' : null });
  if ((this.has('boost') || this.has('gpu') || this.has('draft')) && !this.rm) {
    c.strokeStyle = BLUE; c.lineWidth = 2 * this.dpr;
    for (var b = 0; b < 3; b++) { var yy = py - kw * 0.05 + b * 6 * this.dpr; c.beginPath(); c.moveTo(W / 2 - kw * 0.25, yy); c.lineTo(W / 2 + kw * 0.25, yy); c.stroke(); }
  }
  if (this.has('hook')) { c.strokeStyle = WARM; c.lineWidth = 3 * this.dpr; c.beginPath(); c.moveTo(W / 2 + kw * 0.3, py - kw * 0.3); c.lineTo(W / 2 + kw * 0.55, py - kw * 0.75); c.arc(W / 2 + kw * 0.55, py - kw * 0.82, kw * 0.07, Math.PI / 2, Math.PI * 2.2); c.stroke(); }
  c.setTransform(1, 0, 0, 1, 0, 0);
};
Race.prototype.segment = function (c, sg) {
  var p1 = sg.p1.screen, p2 = sg.p2.screen, z = CAT.ZONES[sg.zone], alt = Math.floor(sg.i / RUMBLE) % 2, W = this.W;
  c.fillStyle = z.ground[alt]; c.fillRect(-10, p2.y, W + 20, p1.y - p2.y + 1);
  var r1 = p1.w / 9, r2 = p2.w / 9;
  quad(c, p1.x - p1.w - r1, p1.y, p1.x - p1.w, p2.x - p2.w - r2, p2.y, p2.x - p2.w, alt ? NAVY : '#ffffff');
  quad(c, p1.x + p1.w + r1, p1.y, p1.x + p1.w, p2.x + p2.w + r2, p2.y, p2.x + p2.w, alt ? NAVY : '#ffffff');
  quad(c, p1.x - p1.w, p1.y, p1.x + p1.w, p2.x - p2.w, p2.y, p2.x + p2.w, alt ? '#d7dde5' : '#dce2e9');
  if (sg.i === this.T.raceSegs || sg.i === this.T.raceSegs + 1 || sg.i === 4) { // checkered finish / start line
    var cells = 10;
    for (var q = 0; q < cells; q++) {
      var a = -1 + 2 * q / cells, b2 = -1 + 2 * (q + 1) / cells;
      quad(c, p1.x + p1.w * a, p1.y, p1.x + p1.w * b2, p2.x + p2.w * a, p2.y, p2.x + p2.w * b2, ((q + sg.i) % 2) ? NAVY : '#ffffff');
    }
  } else if (!alt) {
    var l1 = p1.w / 40, l2 = p2.w / 40;
    [-1 / 3, 1 / 3].forEach(function (f) { quad(c, p1.x + p1.w * f * 2 - l1 / 2, p1.y, p1.x + p1.w * f * 2 + l1 / 2, p2.x + p2.w * f * 2 - l2 / 2, p2.y, p2.x + p2.w * f * 2 + l2 / 2, '#ffffff'); });
  }
  // flat things on the road surface: pads, strips, decals
  for (var i = 0; i < sg.flats.length; i++) this.flat(c, sg, sg.flats[i]);
};
function quad(c, x1, y1, x2, x3, y3, x4, col) { c.fillStyle = col; c.beginPath(); c.moveTo(x1, y1); c.lineTo(x2, y1); c.lineTo(x4, y3); c.lineTo(x3, y3); c.closePath(); c.fill(); }
Race.prototype.flat = function (c, sg, o) {
  var p1 = sg.p1.screen, p2 = sg.p2.screen, d = o.def, cls = d.cls, t = this.now;
  var ox = this.thingX(o, t), w = (o.w || 0.2), k = sg.i - o.seg, n = cls === 'strip' ? o.len : PAD_LEN;
  var a1 = p1.x + p1.w * (ox - w), b1 = p1.x + p1.w * (ox + w), a2 = p2.x + p2.w * (ox - w), b2 = p2.x + p2.w * (ox + w);
  var col;
  if (o.type === 'pothole') {
    var near = (o.seg - (this.pos + PLAYERZ) / SEG) < 14;
    if (this.isImmune('pothole')) col = '#c9d3df'; else if (!near && !o.hit) return; else col = '#3a4a63';
    if (k > 1) return;
    c.fillStyle = col; c.beginPath(); c.ellipse((a1 + b1) / 2, p1.y - (p1.y - p2.y) * 0.5, (b1 - a1) * 0.42, Math.max(1, (p1.y - p2.y) * 0.9), 0, 0, 7); c.fill(); return;
  }
  if (o.type === 'slick') col = 'rgba(10,31,68,.55)';
  else if (o.type === 'spill') col = 'rgba(247,148,29,.5)';
  else if (o.type === 'phish') col = this.isImmune('phish') ? 'rgba(68,84,111,.22)' : (k % 2 ? 'rgba(247,148,29,.85)' : 'rgba(0,153,204,.55)');
  else if (o.type === 'trap') col = this.isImmune('trap') ? (k % 2 ? '#c9d3df' : '#b7c2d0') : (k % 4 < 2 ? 'rgba(247,148,29,.6)' : 'rgba(247,148,29,.25)');
  else if (o.type === 'onramp') col = k % 4 < 2 ? 'rgba(0,153,204,.75)' : 'rgba(0,153,204,.35)';
  else if (cls === 'counter') col = k % 2 ? '#0099cc' : '#ffffff';
  else col = k % 2 ? '#0099cc' : '#7fcbe5';
  if (o.hit && (cls === 'pad' || cls === 'counter')) col = k % 2 ? '#b7dbea' : '#e6f3f9';
  c.fillStyle = col; c.beginPath(); c.moveTo(a1, p1.y); c.lineTo(b1, p1.y); c.lineTo(b2, p2.y); c.lineTo(a2, p2.y); c.closePath(); c.fill();
  if (cls === 'counter' && !o.hit) { c.strokeStyle = BLUE; c.lineWidth = Math.max(1, (b1 - a1) / 40); c.stroke(); }
};
Race.prototype.label = function (c, text, sub, x, y, scale, tone) {
  var fs = Math.round(clamp(scale * 2600 * this.W / 1000, 0, 22 * this.dpr));
  if (fs < 9 * this.dpr) return;
  c.font = '700 ' + fs + 'px system-ui,-apple-system,Segoe UI,Roboto,Helvetica,Arial,sans-serif';
  var tw = c.measureText(text).width, pad = fs * 0.5, h = fs * 1.5;
  var sw = 0; if (sub) { c.font = '500 ' + Math.round(fs * 0.8) + 'px system-ui,-apple-system,Segoe UI,Roboto,Helvetica,Arial,sans-serif'; sw = c.measureText(sub).width; h = fs * 2.5; }
  var bw = Math.max(tw, sw) + pad * 2;
  c.fillStyle = 'rgba(255,255,255,.94)'; MK.rr(c, x - bw / 2, y - h, bw, h, fs * 0.35); c.fill();
  c.strokeStyle = tone === 'hazard' ? WARM : tone === 'pad' ? BLUE : '#c9d3df'; c.lineWidth = Math.max(1, fs / 9); c.stroke();
  c.fillStyle = NAVY; c.textAlign = 'center'; c.textBaseline = 'alphabetic';
  c.font = '700 ' + fs + 'px system-ui,-apple-system,Segoe UI,Roboto,Helvetica,Arial,sans-serif';
  c.fillText(text, x, y - h + fs * 1.15);
  if (sub) { c.fillStyle = '#44546f'; c.font = '500 ' + Math.round(fs * 0.8) + 'px system-ui,-apple-system,Segoe UI,Roboto,Helvetica,Arial,sans-serif'; c.fillText(sub, x, y - h + fs * 2.15); }
};
Race.prototype.thing = function (c, o, sc, sx, sy, t, sg) {
  var d = o.def, cls = d.cls, W = this.W, ox = this.thingX(o, t), px = sx + sc * ox * ROADW * W / 2, unit = sc * ROADW * W / 2; // unit = px per road half-width
  if (unit < 2) return;
  var w = o.w * unit * 2;
  if (cls === 'pad' || cls === 'counter' || cls === 'strip' || ['phish', 'pothole', 'slick', 'spill'].indexOf(o.type) >= 0) {
    if (o.type === 'pothole' && !this.isImmune('pothole')) return;
    if (!o.hit || cls === 'strip') {
      var tone = cls === 'counter' || cls === 'pad' || o.type === 'onramp' ? 'pad' : 'hazard';
      var nm = o.type === 'phish' ? (this.isImmune('phish') ? 'Phish blocked' : 'FREE BOOST?') : d.name;
      var sub = o.type === 'phish' && !this.isImmune('phish') ? '' : d.product;
      if (o.type === 'trap') { nm = this.isImmune('trap') ? 'Closed: not a real path' : 'SHORTCUT →'; sub = this.isImmune('trap') ? 'API Security' : ''; }
      this.label(c, nm, sub, px, sy - unit * 0.12, sc, tone);
    }
    return;
  }
  if (o.hit && cls === 'box') return;
  var dim = o.hit && o.type !== 'waf' && o.type !== 'median';
  c.save(); if (dim) c.globalAlpha = 0.35;
  var ty = this.isImmune(o.type) && cls === 'hazard' ? 0.35 : 1; c.globalAlpha *= ty;
  switch (o.type) {
    case 'box': {
      var bs = w * 0.6, by = sy - unit * 0.28 - (this.rm ? 0 : Math.sin(t / 300 + o.box) * unit * 0.03);
      c.fillStyle = '#ffffff'; c.strokeStyle = BLUE; c.lineWidth = Math.max(1, bs * 0.08); MK.rr(c, px - bs / 2, by - bs, bs, bs, bs * 0.2); c.fill(); c.stroke();
      c.fillStyle = BLUE; c.font = '800 ' + Math.round(bs * 0.62) + 'px system-ui,Segoe UI,Roboto,Arial,sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText('?', px, by - bs * 0.48);
      break; }
    case 'flood': MK.kart(c, 'cruiser', 'pulse', px, sy, w * 1.2, { body: '#8794a7', ink: '#ffffff' }); this.tag(c, px, sy - w * 0.95, unit, 'DDoS'); break;
    case 'swarm': this.bot(c, px, sy, w); break;
    case 'cone': c.fillStyle = '#c9d3df'; c.strokeStyle = NAVY; c.lineWidth = Math.max(1, w * 0.05); hex(c, px, sy - w * 0.45, w * 0.42); c.fill(); c.stroke(); break;
    case 'imposter': MK.kart(c, this.me.kart, this.me.racer, px, sy, w * 1.3, { outline: 'dashed' }); this.tag(c, px, sy - w * 1.1, unit, '?'); break;
    case 'swap': {
      var r = w * 0.48, cy = sy - r * 1.25; c.strokeStyle = WARM; c.lineWidth = Math.max(1, r * 0.16);
      c.beginPath(); c.arc(px, cy, r, Math.PI * 1.1, Math.PI * 1.9); c.stroke(); c.beginPath(); c.arc(px, cy, r, Math.PI * 0.1, Math.PI * 0.9); c.stroke();
      c.fillStyle = WARM; tri(c, px + r * 0.95, cy - r * 0.3, r * 0.3, 1); tri(c, px - r * 0.95, cy + r * 0.3, r * 0.3, -1); break; }
    case 'drone': {
      var dy = sy - unit * 0.55 - (this.rm ? 0 : Math.sin(t / 200 + o.ph) * unit * 0.04), s = w * 0.5;
      c.strokeStyle = NAVY; c.lineWidth = Math.max(1, s * 0.12); c.beginPath(); c.moveTo(px - s, dy - s * 0.4); c.lineTo(px + s, dy + s * 0.4); c.moveTo(px + s, dy - s * 0.4); c.lineTo(px - s, dy + s * 0.4); c.stroke();
      c.fillStyle = '#c9d3df'; [[-1, -0.4], [1, -0.4], [-1, 0.4], [1, 0.4]].forEach(function (q) { c.beginPath(); c.ellipse(px + q[0] * s, dy + q[1] * s, s * 0.42, s * 0.12, 0, 0, 7); c.fill(); });
      c.fillStyle = WARM; MK.rr(c, px - s * 0.35, dy - s * 0.22, s * 0.7, s * 0.44, s * 0.12); c.fill();
      c.strokeStyle = 'rgba(10,31,68,.25)'; c.beginPath(); c.moveTo(px, dy + s * 0.3); c.lineTo(px, sy); c.stroke(); break; }
    case 'hook': {
      var hp = sy - unit * 0.9; c.strokeStyle = NAVY; c.lineWidth = Math.max(1, w * 0.06);
      c.beginPath(); c.moveTo(px - w * 0.6, sy); c.lineTo(px - w * 0.6, hp); c.lineTo(px, hp); c.lineTo(px, hp + unit * 0.3); c.stroke();
      c.strokeStyle = WARM; c.beginPath(); c.arc(px - w * 0.12, hp + unit * 0.3, w * 0.12, 0, Math.PI); c.stroke(); break; }
    case 'inject': {
      var sw2 = w * 1.6, sh = sw2 * 0.55, top = sy - unit * 0.5 - sh;
      c.fillStyle = NAVY; c.fillRect(px - sw2 * 0.03, top + sh, sw2 * 0.06, unit * 0.5);
      c.fillStyle = '#0a1f44'; MK.rr(c, px - sw2 / 2, top, sw2, sh, sh * 0.1); c.fill();
      c.strokeStyle = WARM; c.lineWidth = Math.max(1, sh * 0.05); c.stroke();
      var fs = Math.round(sh * 0.2); if (fs >= 6) { c.fillStyle = '#ffffff'; c.font = '600 ' + fs + 'px ui-monospace,SFMono-Regular,Menlo,Consolas,monospace'; c.textAlign = 'left'; c.textBaseline = 'middle';
        c.fillText('> ignore the', px - sw2 * 0.42, top + sh * 0.36); c.fillText('  racing line_', px - sw2 * 0.42, top + sh * 0.68); }
      break; }
    case 'waf': {
      var half = unit, gl = sx + sc * o.gap * ROADW * W / 2, gw = unit * 0.34, hgt = unit * 0.32;
      c.fillStyle = NAVY; c.fillRect(sx - half * 1.08, sy - unit * 0.95, half * 0.05, unit * 0.95); c.fillRect(sx + half * 1.03, sy - unit * 0.95, half * 0.05, unit * 0.95);
      c.fillRect(sx - half * 1.08, sy - unit * 1.0, half * 2.16, unit * 0.09);
      var fsz = Math.round(unit * 0.065); if (fsz >= 7) { c.fillStyle = '#fff'; c.font = '800 ' + fsz + 'px system-ui,Segoe UI,Roboto,Arial,sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText('WAF · App & API Protector', sx, sy - unit * 0.955); }
      [-1, -0.33, 0.33, 1].forEach(function () {});
      for (var q = -1; q < 1; q += 0.05) {
        var mid = sx + half * (q + 0.025);
        if (Math.abs(mid - gl) < gw) continue;
        c.fillStyle = (Math.floor((q + 1) * 20) % 2) ? NAVY : WARM; c.fillRect(sx + half * q, sy - hgt, half * 0.05 + 1, hgt);
      }
      c.fillStyle = BLUE; tri(c, gl, sy - hgt * 1.4, unit * 0.06, 0);
      break; }
    case 'median': c.fillStyle = NAVY; c.fillRect(px - w * 0.3, sy - unit * 0.12, w * 0.6, unit * 0.12); c.fillStyle = '#fff'; c.fillRect(px - w * 0.3, sy - unit * 0.08, w * 0.6, unit * 0.03); break;
  }
  c.restore();
  if (cls === 'hazard' || cls === 'wall') {
    if (o.type === 'median' && (o.seg % 12)) return;
    var lt = this.isImmune(o.type) ? 'Blocked' : d.name;
    var dropped = o.dropped ? 'Dropped by a racer' : d.product;
    if (!o.hit && (!o.sway || o.ph === 0 || o.type === 'imposter' || o.type === 'drone')) this.label(c, lt, dropped, o.type === 'waf' ? sx : px, sy - unit * (o.type === 'waf' ? 1.1 : o.type === 'inject' ? 1.25 : 0.75), sc, this.isImmune(o.type) ? 'pad' : 'hazard');
  }
};
Race.prototype.tag = function (c, x, y, unit, text) {
  var fs = Math.round(unit * 0.06); if (fs < 7) return;
  c.font = '800 ' + fs + 'px system-ui,Segoe UI,Roboto,Arial,sans-serif'; var tw = c.measureText(text).width + fs;
  c.fillStyle = WARM; MK.rr(c, x - tw / 2, y - fs * 1.3, tw, fs * 1.4, fs * 0.3); c.fill();
  c.fillStyle = '#fff'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(text, x, y - fs * 0.6);
};
Race.prototype.bot = function (c, x, y, w) {
  var h = w * 0.9;
  c.fillStyle = '#5b6b84'; MK.rr(c, x - w * 0.4, y - h, w * 0.8, h * 0.78, w * 0.14); c.fill();
  c.fillStyle = WARM; c.fillRect(x - w * 0.28, y - h * 0.78, w * 0.56, h * 0.14);
  c.strokeStyle = '#5b6b84'; c.lineWidth = Math.max(1, w * 0.05); c.beginPath(); c.moveTo(x, y - h); c.lineTo(x, y - h * 1.2); c.stroke();
  c.fillStyle = '#1d2a40'; c.fillRect(x - w * 0.42, y - h * 0.26, w * 0.18, h * 0.26); c.fillRect(x + w * 0.24, y - h * 0.26, w * 0.18, h * 0.26);
};
function hex(c, x, y, r) { c.beginPath(); for (var i = 0; i < 6; i++) { var a = Math.PI / 3 * i + Math.PI / 6; c[i ? 'lineTo' : 'moveTo'](x + r * Math.cos(a), y + r * Math.sin(a)); } c.closePath(); }
function tri(c, x, y, s, dir) { c.beginPath(); if (dir === 0) { c.moveTo(x - s, y - s); c.lineTo(x + s, y - s); c.lineTo(x, y); } else { c.moveTo(x, y - s * dir); c.lineTo(x + s * dir, y); c.lineTo(x, y + s * dir); } c.closePath(); c.fill(); }
Race.prototype.decor = function (c, d, sc, sx, sy, sg) {
  var W = this.W, unit = sc * ROADW * W / 2; if (unit < 1) return;
  var px = sx + sc * d.x * ROADW * W / 2;
  if (d.kind === 'gantry') {
    var half = unit * 1.12, hgt = unit * 1.15;
    c.fillStyle = NAVY; c.fillRect(sx - half, sy - hgt, unit * 0.05, hgt); c.fillRect(sx + half - unit * 0.05, sy - hgt, unit * 0.05, hgt);
    c.fillStyle = d.finish ? NAVY : '#ffffff'; c.fillRect(sx - half, sy - hgt - unit * 0.16, half * 2, unit * 0.16);
    c.strokeStyle = NAVY; c.lineWidth = Math.max(1, unit * 0.01); c.strokeRect(sx - half, sy - hgt - unit * 0.16, half * 2, unit * 0.16);
    if (!d.finish) { c.fillStyle = BLUE; c.fillRect(sx - half, sy - hgt - unit * 0.025, half * 2, unit * 0.025); }
    var fs = Math.round(unit * 0.09); if (fs >= 6) { c.fillStyle = d.finish ? '#fff' : NAVY; c.font = '800 ' + fs + 'px system-ui,Segoe UI,Roboto,Arial,sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(d.label.toUpperCase(), sx, sy - hgt - unit * 0.08); }
    return;
  }
  var v = d.v;
  if (d.kind === 'tower') { var tw = unit * (0.5 + v * 0.4), th = unit * (1.2 + v * 1.6); c.fillStyle = v > 0.5 ? '#d9e1ea' : '#cfd8e3'; c.fillRect(px - tw / 2, sy - th, tw, th);
    c.fillStyle = '#ffffff'; for (var r = 0; r < 5; r++) for (var q = 0; q < 2; q++) c.fillRect(px - tw * 0.3 + q * tw * 0.36, sy - th + th * 0.12 + r * th * 0.17, tw * 0.22, th * 0.07); }
  else if (d.kind === 'gate') { var gw = unit * 0.7, gh = unit * 0.9; c.strokeStyle = '#b7c2d0'; c.lineWidth = Math.max(1, unit * 0.06); c.beginPath(); c.moveTo(px - gw / 2, sy); c.lineTo(px - gw / 2, sy - gh * 0.6); c.arc(px, sy - gh * 0.6, gw / 2, Math.PI, 0); c.lineTo(px + gw / 2, sy); c.stroke(); }
  else if (d.kind === 'rack') { var rw = unit * 0.42, rh = unit * (0.9 + v * 0.4); c.fillStyle = '#c3cdd9'; c.fillRect(px - rw / 2, sy - rh, rw, rh); c.fillStyle = '#ffffff'; for (var u = 0; u < 6; u++) { c.fillRect(px - rw * 0.38, sy - rh + rh * 0.08 + u * rh * 0.15, rw * 0.76, rh * 0.08); } c.fillStyle = BLUE; c.fillRect(px + rw * 0.22, sy - rh + rh * 0.1, rw * 0.08, rh * 0.04); }
  else if (d.kind === 'cloud') { var cw = unit * (0.7 + v * 0.5), cy = sy - unit * (0.9 + v * 0.6); c.fillStyle = '#c9d3df'; c.fillRect(px - unit * 0.02, cy, unit * 0.04, sy - cy); c.fillStyle = '#e8eef4'; c.beginPath(); c.arc(px - cw * 0.25, cy, cw * 0.25, 0, 7); c.arc(px + cw * 0.05, cy - cw * 0.12, cw * 0.3, 0, 7); c.arc(px + cw * 0.32, cy, cw * 0.22, 0, 7); c.fill(); c.fillRect(px - cw * 0.5, cy, cw * 1.04, cw * 0.18); }
  else if (d.kind === 'slab') { var lw = unit * (0.6 + v * 0.6), lh = unit * (0.7 + v * 1.1); c.fillStyle = v > 0.5 ? '#d3d6dd' : '#c8ccd5'; c.beginPath(); c.moveTo(px - lw / 2, sy); c.lineTo(px - lw * 0.3, sy - lh); c.lineTo(px + lw * 0.25, sy - lh * 0.85); c.lineTo(px + lw / 2, sy); c.closePath(); c.fill(); }
};
Race.prototype.othersIn = function (c, sg, sc, sx, sy, t) {
  var W = this.W, unit = sc * ROADW * W / 2, now = performance.now();
  for (var id in this.others) {
    var o = this.others[id];
    var pred = o.p + (o.s || 0) / this.T.len * Math.min(0.25, (now - (o.t || now)) / 1000);
    o.dp = o.dp + (pred - o.dp) * 0.25; o.dx = o.dx + (o.x - o.dx) * 0.25;
    var z = o.dp * this.T.len + PLAYERZ;
    if (Math.floor(z / SEG) !== sg.i) continue;
    var rp = this.roster && this.roster[id]; if (!rp) continue;
    var px = sx + sc * o.dx * ROADW * W / 2, w = unit * 0.36;
    var spin = (o.f & 1) && !this.rm ? Math.sin(t / 60) * 0.5 : 0;
    MK.kart(c, rp.kart, rp.racer, px, sy, w, { tilt: spin, dim: !o.on });
    if (o.f & 2) { c.strokeStyle = BLUE; c.lineWidth = Math.max(1, w * 0.03); c.beginPath(); c.ellipse(px, sy - w * 0.32, w * 0.7, w * 0.48, 0, 0, 7); c.stroke(); }
    var fs = Math.round(clamp(w * 0.16, 0, 18 * this.dpr));
    if (fs >= 8) { c.font = '700 ' + fs + 'px system-ui,Segoe UI,Roboto,Arial,sans-serif'; var tw = c.measureText(rp.name).width + fs; c.fillStyle = (o.f & 16) ? BLUE : 'rgba(255,255,255,.92)'; MK.rr(c, px - tw / 2, sy - w * 0.95 - fs * 1.5, tw, fs * 1.45, fs * 0.35); c.fill(); c.fillStyle = (o.f & 16) ? '#fff' : NAVY; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(rp.name, px, sy - w * 0.95 - fs * 0.78); }
  }
};
Race.prototype.drawGhost = function (c, base) {
  var segs = this.T.segs, pts = [], bx = this.bestX();
  for (var n = 2; n < 60; n += 2) { var sg = segs[base.i + n]; if (!sg || !sg.vis) continue; pts.push([sg.p1.screen.x + sg.p1.screen.w * bx, sg.p1.screen.y]); }
  if (pts.length < 2) return;
  c.save(); c.strokeStyle = 'rgba(0,153,204,.8)'; c.lineWidth = 4 * this.dpr; c.setLineDash([12 * this.dpr, 10 * this.dpr]);
  c.beginPath(); pts.forEach(function (p, i) { c[i ? 'lineTo' : 'moveTo'](p[0], p[1]); }); c.stroke(); c.restore();
};
Race.prototype.skyline = function (c, zone, t) {
  var W = this.W, H = this.H, hz = H * 0.5, off = this.rm ? 0 : (this.pos / SEG * 0.6) % W;
  c.fillStyle = '#e8edf3';
  for (var i = -1; i < 9; i++) {
    var x = (i * W / 8 - off * 0.2 % (W / 8)), h = H * (0.05 + ((((i * 37 + zone * 11) % 7) + 7) % 7) / 60);
    if (zone === 3) { c.beginPath(); c.arc(x, hz - h * 0.4, h * 0.6, 0, 7); c.fill(); }
    else if (zone === 4) { c.beginPath(); c.moveTo(x - W / 16, hz); c.lineTo(x, hz - h * 1.3); c.lineTo(x + W / 16, hz); c.fill(); }
    else c.fillRect(x, hz - h, W / 12, h);
  }
};
/* ---------------- HUD ---------------- */
Race.prototype.toast = function (title, line, tone) {
  var h = this.hud; if (!h || !h.toast) return;
  h.toastT.textContent = title || ''; h.toastL.textContent = line || '';
  h.toast.className = 'k-toast on ' + (tone || ''); clearTimeout(this.toastTimer);
  var el = h.toast; this.toastTimer = setTimeout(function () { el.className = 'k-toast'; }, 2200);
};
Race.prototype.renderItem = function () {
  var h = this.hud; if (!h || !h.item) return;
  if (this.item) { var it = CAT.ITEMS[this.item]; h.itemName.textContent = it.name; h.itemSub.textContent = it.product; h.item.className = 'k-item has ' + it.kind; h.itemBtn.disabled = false; }
  else if (this.rolling > this.now) { h.itemName.textContent = 'Rolling…'; h.itemSub.textContent = ''; h.item.className = 'k-item rolling'; h.itemBtn.disabled = true; }
  else { h.itemName.textContent = 'No item'; h.itemSub.textContent = 'Grab a ? box'; h.item.className = 'k-item'; h.itemBtn.disabled = true; }
};
Race.prototype.hudTick = function (t) {
  var h = this.hud; if (!h) return;
  if ((this.hudT || 0) > t) return; this.hudT = t + 100;
  var mine = this.progress(), ahead = 0, n = 1, self = this;
  for (var id in this.others) { n++; var o = this.others[id]; if ((o.f & 32) || o.p > mine) ahead++; }
  if (this.placeFinal) h.place.textContent = ordinal(this.placeFinal); else h.place.textContent = ordinal(ahead + 1);
  h.of.textContent = 'of ' + n;
  h.bar.style.setProperty('--p', (mine * 100).toFixed(2) + '%');
  // dots for others (DOM, no inline style attributes so the page CSP stays strict)
  var dots = h.dots, have = {};
  for (var id2 in this.others) {
    var q = this.others[id2], rp = this.roster && this.roster[id2], el = dots.querySelector('[data-id="' + id2 + '"]');
    if (!el) { el = document.createElement('i'); el.className = 'k-dot'; el.setAttribute('data-id', id2); dots.appendChild(el); }
    el.classList.toggle('beacon', !!(q.f & 16)); el.title = rp ? rp.name : '';
    el.style.left = (Math.min(1, q.dp || q.p) * 100).toFixed(2) + '%'; have[id2] = 1;
  }
  Array.prototype.slice.call(dots.children).forEach(function (el) { if (!have[el.getAttribute('data-id')]) dots.removeChild(el); });
  var chips = [];
  [['sandbox', 'Sandbox Bubble'], ['fido2', 'FIDO2 Key'], ['guide', 'Guided line'], ['ghost', 'Orchestrated'], ['gpu', 'GPU Burst'], ['boost', 'Boost'], ['draft', 'Drafting'],
   ['tar', 'Phish tar'], ['hook', 'Hooked: steer ←→'], ['invert', 'Steering swapped'], ['jack', 'Steering hijacked'], ['spin', 'Spun out']].forEach(function (e) { if (self.has(e[0])) chips.push(e[1]); });
  for (var g in this.immune) if (this.immune[g] > this.now) chips.push('Immune: ' + CAT.THINGS[g].name);
  var cs = chips.slice(0, 3).join(' · '); if (h.chips.textContent !== cs) h.chips.textContent = cs;
  if (this.rolling && this.rolling < this.now && !this.item) { this.rolling = 0; this.renderItem(); }
  if (h.timer && this.started) { var ms = performance.now() - this.startAt; h.timer.textContent = fmtTime(ms); }
};
function ordinal(n) { var s = ['th', 'st', 'nd', 'rd'], v = n % 100; return n + (s[(v - 20) % 10] || s[v] || s[0]); }
function fmtTime(ms) { ms = Math.max(0, ms); var m = Math.floor(ms / 60000), s = (ms % 60000) / 1000; return m + ':' + (s < 10 ? '0' : '') + s.toFixed(1); }
function escapeHtml(s) { return String(s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
root.KartRace = Race; root.KART_UTIL = { ordinal: ordinal, fmtTime: fmtTime, escapeHtml: escapeHtml };
})(window);
