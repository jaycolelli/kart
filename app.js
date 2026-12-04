/* Akamai Kart player page: room code, racer / kart / name, lobby, race, results. */
(function () {
'use strict';
var CAT = window.KART_CATALOG, MK = window.KART_MARKS, U = window.KART_UTIL;
var $ = function (id) { return document.getElementById(id); };
var qs = new URLSearchParams(location.search);
var RM = window.matchMedia('(prefers-reduced-motion: reduce)');
/* Don't treat desktop Chrome as a phone: 'ontouchstart' in window is true on many laptops. */
/* Touch-only = a coarse pointer and NO fine pointer / hover anywhere. A Windows touchscreen laptop
   also has a trackpad (any-pointer: fine), so it keeps the keyboard layout. */
var TOUCH = (function () {
  try {
    var mm = function (q) { return window.matchMedia(q).matches; };
    if (mm('(any-pointer: fine)') || mm('(any-hover: hover)')) return false;
    return mm('(pointer: coarse)') || mm('(any-pointer: coarse)');
  } catch (e) { return false; }
})();
document.body.classList.toggle('is-touch', TOUCH);
var ERR = {
  NO_ROOM: "We can't find that room. Check the code on the host's screen.",
  STARTED: 'This race has already started. Ask the host to start another round.',
  FULL: 'This room is full (20 racers).', BAD_NAME: 'Please enter a name.', BAD_PICK: 'Pick a racer and a kart.',
  SERVER_FULL: 'All 10 tracks are busy, try again in a few minutes.', ALREADY_IN_ROOM: 'Reload the page to join a different room.'
};
var st = { code: '', racer: null, kart: null, name: '', id: null, token: null, players: [], status: 'lobby', race: null, joined: false };
var net = new window.KartNet();
var screens = ['s-code', 's-pick', 's-lobby', 's-results', 's-ended'];
function show(id) {
  screens.forEach(function (s) { $(s).hidden = s !== id; });
  $('race').hidden = id !== 'race'; $('app').hidden = id === 'race';
  document.body.classList.toggle('in-race', id === 'race');
  if (id === 'race') {
    // Pull focus out of the now-hidden lobby/name fields. A hidden focused
    // control can swallow keydown, so keys appeared to work only after a click.
    var ae = document.activeElement; if (ae && ae !== document.body && ae.blur) { try { ae.blur(); } catch (_) {} }
    try { $('race').focus({ preventScroll: true }); } catch (_) {}
  } else {
    var h = $(id) && $(id).querySelector('h1');
    if (h) { h.setAttribute('tabindex', '-1'); try { h.focus({ preventScroll: true }); } catch (_) {} }
  }
}
net.on('status', function (s) { $('conn').textContent = s.up ? '' : 'Reconnecting…'; $('conn').classList.toggle('on', !s.up); });

/* ---------- step 1: code ---------- */
function normCode(v) { return String(v || '').toUpperCase().replace(/[^A-HJKMNP-Z]/g, '').slice(0, 4); }
$('code').addEventListener('input', function () { var v = normCode(this.value); if (this.value !== v) this.value = v; $('code-err').textContent = ''; });
$('f-code').addEventListener('submit', function (e) {
  e.preventDefault();
  var c = normCode($('code').value);
  if (c.length !== 4) { $('code-err').textContent = 'Room codes are four letters.'; return; }
  st.code = c; net.send({ t: 'peek', code: c });
});
net.on('peek', function (m) {
  st.code = normCode(m.code) || st.code;
  if (!m.ok) { $('code-err').textContent = ERR.NO_ROOM; return; }
  if (m.status !== 'lobby') { $('code-err').textContent = ERR.STARTED; return; }
  $('pick-code').textContent = st.code; show('s-pick'); paintPicks();
});

/* ---------- step 2: racer, kart, name ---------- */
function option(group, item, kind) {
  var id = kind + '-' + item.id, lab = document.createElement('label');
  lab.className = 'k-opt'; lab.htmlFor = id;
  lab.innerHTML = '<input type="radio" name="' + kind + '" id="' + id + '" value="' + item.id + '"><canvas aria-hidden="true"></canvas><b></b><span></span>';
  lab.querySelector('b').textContent = item.name; lab.querySelector('span').textContent = item.blurb;
  lab.querySelector('input').addEventListener('change', function () { st[kind] = item.id; paintPicks(); $('pick-err').textContent = ''; });
  group.appendChild(lab);
}
CAT.RACERS.forEach(function (r) { option($('racers'), r, 'racer'); });
CAT.KARTS.forEach(function (k) { option($('karts'), k, 'kart'); });
function paintPicks() {
  document.querySelectorAll('#racers canvas').forEach(function (cv, i) { MK.racerTile(cv, CAT.RACERS[i].id, MK.NAVY); });
  document.querySelectorAll('#karts canvas').forEach(function (cv, i) { MK.kartTile(cv, CAT.KARTS[i].id, st.racer || 'wave', true); });
}
window.addEventListener('resize', function () { if (!$('s-pick').hidden) paintPicks(); if (st.race) st.race.resize(); });
$('back').addEventListener('click', function () { show('s-code'); });
$('f-pick').addEventListener('submit', function (e) {
  e.preventDefault();
  var name = $('name').value.replace(/\s+/g, ' ').trim();
  if (!st.racer || !st.kart) { $('pick-err').textContent = ERR.BAD_PICK; return; }
  if (!name) { $('pick-err').textContent = ERR.BAD_NAME; return; }
  st.name = name;
  net.send({ t: 'join', code: st.code, name: name, racer: st.racer, kart: st.kart });
});
net.on('error', function (m) {
  var msg = m.msg || ERR[m.code];
  if (m.code === 'FINISH_REJECTED') return;
  if (!$('s-pick').hidden) $('pick-err').textContent = msg || 'Something went wrong.';
  else if (!$('s-code').hidden) $('code-err').textContent = msg || 'Something went wrong.';
  if (m.code === 'NO_ROOM' && st.joined) { forget(); st.joined = false; show('s-code'); $('code-err').textContent = 'That room has closed.'; }
});

/* ---------- lobby ---------- */
function remember() { try { sessionStorage.setItem('kart.seat', JSON.stringify({ code: st.code, token: st.token, racer: st.racer, kart: st.kart, name: st.name })); } catch (_) {} }
function forget() { try { sessionStorage.removeItem('kart.seat'); } catch (_) {} }
net.on('joined', function (m) {
  st.id = m.id; st.token = m.token; st.code = m.code; st.joined = true;
  if (m.you) { st.racer = m.you.racer; st.kart = m.you.kart; st.name = m.you.name; }
  remember();
  $('lobby-code').textContent = st.code; $('res-code').textContent = st.code;
  if (m.status === 'lobby' || m.status === 'finished') show('s-lobby');
});
net.on('open', function () {
  // resume a seat after a reload or a dropped connection
  var seat = null; try { seat = JSON.parse(sessionStorage.getItem('kart.seat') || 'null'); } catch (_) {}
  if (seat && seat.token && (!qs.get('room') || normCode(qs.get('room')) === seat.code)) net.send({ t: 'join', code: seat.code, token: seat.token });
});
function racerCanvas(p, size) {
  var cv = document.createElement('canvas'); cv.className = 'k-mini'; cv.setAttribute('aria-hidden', 'true');
  requestAnimationFrame(function () { MK.kartTile(cv, p.kart, p.racer, p.id === st.id); });
  return cv;
}
net.on('lobby', function (m) {
  st.players = m.players; st.status = m.status;
  if (st.race) st.race.setRoster(m.players);
  var ul = $('lobby'); ul.innerHTML = '';
  m.players.forEach(function (p) {
    var li = document.createElement('li'); if (p.id === st.id) li.className = 'me'; if (!p.connected) li.classList.add('away');
    li.appendChild(racerCanvas(p));
    var b = document.createElement('b'); b.textContent = p.name + (p.id === st.id ? ' (you)' : ''); li.appendChild(b);
    var s = document.createElement('span'); s.textContent = CAT.racer(p.racer).name + ' · ' + CAT.kart(p.kart).name; li.appendChild(s);
    ul.appendChild(li);
  });
  var n = m.players.length; $('lobby-count').textContent = n === 1 ? '1 racer in the lobby' : n + ' racers in the lobby';
  if (st.joined && m.status === 'racing' && !st.race) startRace(m.startedAt, true);
});

/* ---------- tilt (optional) ---------- */
var tiltOn = false;
$('tilt').addEventListener('change', function () {
  var box = this;
  if (!box.checked) { tiltOn = false; return; }
  var D = window.DeviceOrientationEvent;
  if (D && typeof D.requestPermission === 'function') {
    D.requestPermission().then(function (r) { tiltOn = r === 'granted'; box.checked = tiltOn; }).catch(function () { box.checked = false; });
  } else tiltOn = !!D;
});
window.addEventListener('deviceorientation', function (e) {
  if (!tiltOn || !st.race) return;
  var a = (screen.orientation && screen.orientation.angle) || window.orientation || 0, v;
  if (a === 90) v = e.beta; else if (a === -90 || a === 270) v = -e.beta; else v = e.gamma;
  if (v == null) return;
  st.race.input.tilt = Math.max(-1, Math.min(1, v / 22));
});

/* ---------- race ---------- */
var hud = {
  place: $('h-place'), of: $('h-of'), bar: $('h-bar'), dots: $('h-dots'), chips: $('h-chips'), timer: $('h-time'),
  toast: $('toast'), toastT: $('toast-t'), toastL: $('toast-l'), item: $('item'), itemName: $('item-name'), itemSub: $('item-sub'), itemBtn: $('item-btn')
};
(function zticks() {
  var tot = 0, el = $('h-zticks'); CAT.ZONES.forEach(function (z) { tot += z.len; });
  var acc = 0; CAT.ZONES.forEach(function (z, i) { if (i) { var t = document.createElement('i'); t.style.left = (acc / tot * 100) + '%'; el.appendChild(t); } acc += z.len; });
})();
function startRace(startedAt, late) {
  if (st.race) st.race.stop();
  show('race'); $('done').hidden = true;
  var race = new window.KartRace($('cv'), hud, {
    me: { id: st.id, name: st.name, racer: st.racer, kart: st.kart },
    reducedMotion: RM.matches, autopilot: !!(window.KART_TEST && window.KART_TEST.autopilot),
    send: function (p, x, s, f) { net.send({ t: 'pos', p: +p.toFixed(5), x: +x.toFixed(3), s: Math.round(s), f: f }); },
    onPickup: function (box) { net.send({ t: 'pickup', box: box }); },
    onUse: function (kind, p, x) { net.send({ t: 'use', kind: kind, p: p, x: x }); },
    onStolen: function () { net.send({ t: 'stolen' }); },
    onZone: function (zi) { var z = CAT.ZONES[zi]; $('h-zone').textContent = z.name; $('h-zsub').textContent = z.sub; },
    onFinish: function () {
      net.send({ t: 'pos', p: 1, x: race.x, s: Math.round(race.speed), f: 32 }); net.send({ t: 'finish' });
      $('done').hidden = false; $('done-t').textContent = 'Finished!'; $('done-l').textContent = 'Waiting for the other racers…';
    }
  });
  st.race = race; race.setRoster(st.players); race.renderItem();
  race.resize();
  if (!hintEl.parentNode) $('race').appendChild(hintEl);
  releaseFocus(); if (!TOUCH) { hintEl.classList.add('on'); clearTimeout(hintTimer); hintTimer = setTimeout(function () { hintEl.classList.remove('on'); }, 4000); }
  var local = net.toLocal(startedAt);
  race.run(local);
  countdown(local);
}
function countdown(local) {
  var el = $('count');
  (function tick() {
    var left = local - performance.now();
    if (left > 0) { var n = Math.ceil(left / 1000); var txt = n > 3 ? '' : String(n); if (el.textContent !== txt) { el.textContent = txt; el.className = 'k-count on' + (RM.matches ? '' : ' pop'); } requestAnimationFrame(tick); }
    else { el.textContent = 'GO'; el.className = 'k-count on go'; setTimeout(function () { el.className = 'k-count'; el.textContent = ''; }, 800); }
  })();
}
net.on('countdown', function (m) { if (st.joined) startRace(m.startedAt); });
net.on('state', function (m) { if (st.race) st.race.setOthers(m.players, performance.now()); });
net.on('item', function (m) { if (st.race) st.race.giveItem(m.kind); });
net.on('drop', function (m) { if (st.race) st.race.addDrop(m); });
net.on('finished', function (m) {
  if (m.id === st.id && st.race) { st.race.placeFinal = m.place; $('done-t').textContent = 'You finished ' + U.ordinal(m.place); $('done-l').textContent = U.fmtTime(m.ms) + ' · waiting for the other racers…'; }
});
net.on('results', function (m) {
  if (st.race) { st.race.stop(); st.race = null; }
  var ol = $('results'); ol.innerHTML = '';
  m.order.forEach(function (p, i) {
    var li = document.createElement('li'); if (p.id === st.id) li.className = 'me';
    var pl = document.createElement('em'); pl.textContent = p.place ? U.ordinal(p.place) : '—'; li.appendChild(pl);
    li.appendChild(racerCanvas(p));
    var b = document.createElement('b'); b.textContent = p.name + (p.id === st.id ? ' (you)' : ''); li.appendChild(b);
    var s = document.createElement('span'); s.textContent = CAT.racer(p.racer).name + ' · ' + CAT.kart(p.kart).name; li.appendChild(s);
    var tm = document.createElement('strong'); tm.textContent = p.ms != null ? U.fmtTime(p.ms) : 'Did not finish'; li.appendChild(tm);
    ol.appendChild(li);
  });
  show('s-results');
});
net.on('reset', function () { if (st.race) { st.race.stop(); st.race = null; } show('s-lobby'); });
net.on('kicked', function () { forget(); st.joined = false; if (st.race) { st.race.stop(); st.race = null; } show('s-code'); $('code-err').textContent = 'The host removed you from the room.'; });
net.on('closed', function () {
  forget(); st.joined = false;
  if (st.race) { st.race.stop(); st.race = null; }
  show('s-ended');
});
$('ended-join').addEventListener('click', function () { $('code-err').textContent = ''; show('s-code'); $('code').focus(); });


/* ---------- controls ---------- */
var KEYS = {
  ArrowLeft: 'left', a: 'left', A: 'left', KeyA: 'left',
  ArrowRight: 'right', d: 'right', D: 'right', KeyD: 'right',
  ArrowDown: 'brake', s: 'brake', S: 'brake', KeyS: 'brake',
  ArrowUp: 'accel', w: 'accel', W: 'accel', KeyW: 'accel'
};
var KEYCODES = { 37: 'left', 65: 'left', 39: 'right', 68: 'right', 40: 'brake', 83: 'brake', 38: 'accel', 87: 'accel' };
function keyAction(e) { return KEYS[e.key] || KEYS[e.code] || KEYCODES[e.keyCode || e.which]; }
function isItemKey(e) { var k = e.keyCode || e.which; return e.key === ' ' || e.key === 'Spacebar' || e.code === 'Space' || e.key === 'x' || e.key === 'X' || e.code === 'KeyX' || k === 32 || k === 88; }
function typingInField(el) {
  if (!el || el === document.body || el === document.documentElement) return false;
  if (el.closest && el.closest('#race')) return false;
  var tag = (el.tagName || '').toUpperCase();
  return (tag === 'INPUT' || tag === 'TEXTAREA' || el.isContentEditable) && el.offsetParent !== null;
}
/* On-screen hint + ?debug=keys overlay */
var DEBUG_KEYS = qs.get('debug') === 'keys';
var hintEl = document.createElement('div'); hintEl.className = 'k-keyhint'; hintEl.id = 'keyhint';
hintEl.textContent = TOUCH ? '' : 'Use \u2190 \u2192 or A/D to steer \u00b7 \u2193/S brake \u00b7 Space item';
var dbgEl = null;
if (DEBUG_KEYS) { dbgEl = document.createElement('pre'); dbgEl.className = 'k-keydbg'; dbgEl.id = 'keydbg'; dbgEl.textContent = 'debug=keys: press a key'; document.body.appendChild(dbgEl); }
function focusName(el) { if (!el) return 'none'; var n = (el.tagName || '?').toLowerCase(); if (el.id) n += '#' + el.id; return n; }
function debugKey(e, act, handled) {
  if (!dbgEl) return;
  dbgEl.textContent = e.type + ' key=' + JSON.stringify(e.key) + ' code=' + JSON.stringify(e.code) + ' keyCode=' + (e.keyCode || e.which) +
    ' repeat=' + !!e.repeat + '\naction=' + (act || '-') + ' handled=' + handled + ' race=' + !!st.race +
    '\ntarget=' + focusName(e.target) + ' active=' + focusName(document.activeElement) + ' docFocus=' + document.hasFocus() + '\nUA=' + navigator.userAgent;
}
var hintTimer = 0;
function flashHint() { if (TOUCH || !st.race) return; hintEl.classList.add('on'); clearTimeout(hintTimer); hintTimer = setTimeout(function () { hintEl.classList.remove('on'); }, 1400); }
function releaseFocus() {
  var a = document.activeElement;
  if (a && a !== document.body && !(a.closest && a.closest('#race')) && a.blur) { try { a.blur(); } catch (_) {} }
  try { $('race').focus({ preventScroll: true }); } catch (_) {}
}
function onKeyDown(e) {
  if (e.isComposing) return;
  if (e.__kart) return; e.__kart = true;
  var act = keyAction(e), handled = false;
  if (TOUCH && st.race && !typingInField(e.target) && !e.repeat && (act || isItemKey(e))) { TOUCH = false; document.body.classList.remove('is-touch'); hintEl.textContent = 'Use \u2190 \u2192 or A/D to steer \u00b7 \u2193/S brake \u00b7 Space item'; }
  if (st.race && !typingInField(e.target)) {
    if (act) { st.race.input[act] = true; handled = true; e.preventDefault(); if (!e.repeat) flashHint(); }
    else if (isItemKey(e)) { if (!e.repeat) st.race.useItem(); handled = true; e.preventDefault(); }
  }
  debugKey(e, act, handled);
}
function onKeyUp(e) {
  if (e.__kart) return; e.__kart = true;
  var act = keyAction(e);
  if (st.race && act) st.race.input[act] = false;
  debugKey(e, act, !!(st.race && act));
}
// Capture on window, with document/bubble fallbacks in case a capture listener is skipped.
window.addEventListener('keydown', onKeyDown, true); document.addEventListener('keydown', onKeyDown, false);
window.addEventListener('keyup', onKeyUp, true); document.addEventListener('keyup', onKeyUp, false);
function clearInput() { if (st.race) { st.race.input.left = st.race.input.right = st.race.input.brake = st.race.input.accel = false; } }
window.addEventListener('blur', clearInput);
window.addEventListener('focus', function () { clearInput(); if (st.race) releaseFocus(); });
document.addEventListener('visibilitychange', function () { if (document.hidden) clearInput(); else if (st.race) releaseFocus(); });
function hold(el, k) {
  function on(e) { e.preventDefault(); if (st.race) st.race.input[k] = true; el.classList.add('on'); try { el.setPointerCapture(e.pointerId); } catch (_) {} }
  function off() { if (st.race) st.race.input[k] = false; el.classList.remove('on'); }
  el.addEventListener('pointerdown', on); el.addEventListener('mousedown', function (e) { e.preventDefault(); }); el.addEventListener('focus', function () { try { el.blur(); $('race').focus({ preventScroll: true }); } catch (_) {} }); el.addEventListener('pointerup', off); el.addEventListener('pointercancel', off); el.addEventListener('lostpointercapture', off);
  el.addEventListener('contextmenu', function (e) { e.preventDefault(); });
}
hold($('t-left'), 'left'); hold($('t-right'), 'right');
$('item-btn').addEventListener('click', function () { if (st.race) st.race.useItem(); });

/* ---------- start ---------- */
var pre = normCode(qs.get('room'));
if (pre) $('code').value = pre;
show('s-code');
if (pre.length === 4) net.on('open', function once() { if (!st.joined && !$('s-code').hidden && $('code').value === pre) net.send({ t: 'peek', code: pre }); });
window.KART_APP = { state: st, net: net };
})();
