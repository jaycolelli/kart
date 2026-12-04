/* Akamai Kart host view: create a room, show the join link + QR + code, watch the lobby, Start, standings, results. */
(function () {
'use strict';
var CAT = window.KART_CATALOG, MK = window.KART_MARKS, U = window.KART_UTIL;
var $ = function (id) { return document.getElementById(id); };
var net = new window.KartNet(), room = null, players = [], status = 'lobby', startedAt = 0;
var KEY = 'kart.admin';
// Host key (server HOST_KEY). Entered once in the box below (or opened once as ?key=...), then saved in this browser's
// localStorage. It is removed from the address bar so it does not show while the host screen is shared.
var HKEY = 'kart.hostkey', HOSTKEY = '';
(function () {
  try {
    var q = new URLSearchParams(location.search), k = q.get('key');
    if (k) { localStorage.setItem(HKEY, k); q.delete('key'); history.replaceState(null, '', location.pathname + (q.toString() ? '?' + q : '') + location.hash); }
    HOSTKEY = localStorage.getItem(HKEY) || '';
  } catch (_) {}
})();
function joinBase() {
  var cfg = (window.KART_CONFIG && window.KART_CONFIG.joinUrl) || '';
  if (cfg) return cfg;
  return location.origin + location.pathname.replace(/(admin|host)\.html$/, '');
}
net.on('status', function (s) { $('conn').textContent = s.up ? '' : 'Reconnecting…'; $('conn').classList.toggle('on', !s.up); });
net.on('open', function () {
  var saved = null; try { saved = JSON.parse(localStorage.getItem(KEY) || 'null'); } catch (_) {}
  if (saved && saved.code && saved.adminToken) net.send({ t: 'admin', code: saved.code, adminToken: saved.adminToken });
});
function showKeybox(on) { $('a-keybox').hidden = !on; }
showKeybox(!HOSTKEY);
$('create').addEventListener('click', function () {
  $('a-err').textContent = '';
  var typed = ($('a-key').value || '').trim();
  if (typed) { HOSTKEY = typed; try { localStorage.setItem(HKEY, typed); } catch (_) {} }
  net.send({ t: 'create', key: HOSTKEY });
});
$('start').addEventListener('click', function () { net.send({ t: 'start' }); });
$('end').addEventListener('click', function () { net.send({ t: 'end' }); });
$('again').addEventListener('click', function () { net.send({ t: 'reset' }); });
$('newroom').addEventListener('click', function () {
  if (!confirm('Close this room and create a new one? Racers in this room will be sent back to the code screen.')) return;
  net.send({ t: 'close' }); try { localStorage.removeItem(KEY); } catch (_) {}
  setTimeout(function () { location.reload(); }, 300);
});
net.on('error', function (m) {
  if (m.code === 'NOT_ADMIN') { try { localStorage.removeItem(KEY); } catch (_) {} $('a-new').hidden = false; $('a-room').hidden = true; return; }
  $('a-err').textContent = m.code === 'NO_PLAYERS' ? 'Nobody has joined yet.' : m.code === 'SERVER_FULL' ? 'The server is busy. Try again.' : m.code === 'HOST_KEY' ? 'That host key was not accepted. Enter it again.' : '';
  if (m.code === 'HOST_KEY') { HOSTKEY = ''; try { localStorage.removeItem(HKEY); } catch (_) {} $('a-key').value = ''; showKeybox(true); }
});
net.on('closed', function () { try { localStorage.removeItem(KEY); } catch (_) {} $('a-new').hidden = false; $('a-room').hidden = true; });
net.on('adminOk', function (m) {
  room = m.code; try { localStorage.setItem(KEY, JSON.stringify({ code: m.code, adminToken: m.adminToken })); } catch (_) {}
  $('a-new').hidden = true; $('a-room').hidden = false;
  var url = joinBase(), full = url + (url.indexOf('?') >= 0 ? '&' : '?') + 'room=' + m.code;
  $('a-url').textContent = url.replace(/^https?:\/\//, '').replace(/\/$/, '');
  $('a-code').textContent = m.code;
  drawQR($('a-qr'), full);
  history.replaceState(null, '', location.pathname + '?room=' + m.code);
});
function drawQR(el, text) {
  var qr = window.qrcode(0, 'M'); qr.addData(text); qr.make();
  var n = qr.getModuleCount(), q = 4, size = n + q * 2, d = '';
  for (var r = 0; r < n; r++) for (var c = 0; c < n; c++) if (qr.isDark(r, c)) d += 'M' + (c + q) + ' ' + (r + q) + 'h1v1h-1z';
  el.innerHTML = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ' + size + ' ' + size + '" shape-rendering="crispEdges"><rect width="' + size + '" height="' + size + '" fill="#fff"/><path fill="#0a1f44" d="' + d + '"/></svg>';
}
function mini(p) { var cv = document.createElement('canvas'); cv.className = 'k-mini'; cv.setAttribute('aria-hidden', 'true'); requestAnimationFrame(function () { MK.kartTile(cv, p.kart, p.racer, false); }); return cv; }
function setStatus() {
  var lbl = { lobby: 'Waiting', countdown: 'Starting', racing: 'Racing', finished: 'Finished' }[status] || status;
  $('a-status').textContent = lbl; $('a-status').className = 'k-pill ' + status;
  var anyOn = players.some(function (p) { return p.connected; });
  $('start').hidden = status !== 'lobby'; $('start').disabled = !anyOn;
  $('end').hidden = !(status === 'racing' || status === 'countdown');
  $('again').hidden = status !== 'finished';
  $('a-title').textContent = status === 'finished' ? 'Results' : status === 'lobby' ? 'Lobby' : 'Race';
  $('a-lobby').hidden = status !== 'lobby'; $('a-stand').hidden = !(status === 'racing' || status === 'countdown'); $('a-results').hidden = status !== 'finished';
}
net.on('lobby', function (m) {
  players = m.players; status = m.status; startedAt = m.startedAt || startedAt;
  var ul = $('a-lobby'); ul.innerHTML = '';
  players.forEach(function (p) {
    var li = document.createElement('li'); if (!p.connected) li.classList.add('away');
    li.appendChild(mini(p));
    var b = document.createElement('b'); b.textContent = p.name; li.appendChild(b);
    var s = document.createElement('span'); s.textContent = CAT.racer(p.racer).name + ' · ' + CAT.kart(p.kart).name + (p.connected ? '' : ' · reconnecting'); li.appendChild(s);
    ul.appendChild(li);
  });
  var n = players.length; $('a-count').textContent = n ? (n === 1 ? '1 racer in the lobby' : n + ' racers in the lobby') : 'No racers yet. Share the code.';
  setStatus();
});
var zoneEnds = (function () { var t = 0, a = []; CAT.ZONES.forEach(function (z) { t += z.len; a.push(t); }); return a.map(function (v) { return v / t; }); })();
function zoneAt(p) { for (var i = 0; i < zoneEnds.length; i++) if (p < zoneEnds[i]) return CAT.ZONES[i].name; return 'Finish'; }
net.on('state', function (m) {
  var byId = {}; players.forEach(function (p) { byId[p.id] = p; });
  var rows = m.players.map(function (q) { return { p: byId[q[0]], prog: q[1], f: q[4], on: q[5] }; }).filter(function (r) { return r.p; });
  rows.sort(function (a, b) { if (a.p.place && b.p.place) return a.p.place - b.p.place; if (a.p.place) return -1; if (b.p.place) return 1; return b.prog - a.prog; });
  var ol = $('a-stand');
  rows.forEach(function (r, i) {
    var li = ol.querySelector('[data-id="' + r.p.id + '"]');
    if (!li) { li = document.createElement('li'); li.setAttribute('data-id', r.p.id); li.innerHTML = '<b></b><span></span><i class="k-track"><i></i></i>'; li.querySelector('b').textContent = r.p.name; }
    ol.appendChild(li);
    li.querySelector('span').textContent = r.p.place ? 'Finished ' + U.ordinal(r.p.place) : zoneAt(r.prog);
    li.querySelector('.k-track i').style.width = (r.prog * 100).toFixed(1) + '%';
    li.classList.toggle('away', !r.on);
  });
});
net.on('finished', function (m) { players.forEach(function (p) { if (p.id === m.id) p.place = m.place; }); });
net.on('results', function (m) {
  status = 'finished'; var ol = $('a-results'); ol.innerHTML = '';
  m.order.forEach(function (p) {
    var li = document.createElement('li');
    var pl = document.createElement('em'); pl.textContent = p.place ? U.ordinal(p.place) : '—'; li.appendChild(pl);
    li.appendChild(mini(p));
    var b = document.createElement('b'); b.textContent = p.name; li.appendChild(b);
    var s = document.createElement('span'); s.textContent = CAT.racer(p.racer).name + ' · ' + CAT.kart(p.kart).name; li.appendChild(s);
    var tm = document.createElement('strong'); tm.textContent = p.ms != null ? U.fmtTime(p.ms) : 'Did not finish'; li.appendChild(tm);
    ol.appendChild(li);
  });
  $('a-stand').innerHTML = '';
  setStatus();
});
net.on('reset', function () { $('a-stand').innerHTML = ''; });
window.KART_ADMIN = { net: net, get room() { return room; } };
})();
