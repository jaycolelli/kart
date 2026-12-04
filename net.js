/* WebSocket connection with reconnect and a simple server clock estimate (min-RTT ping sample). */
(function (root) {
'use strict';
function serverUrl() {
  var q = new URLSearchParams(location.search).get('server');
  var cfg = (root.KART_CONFIG && root.KART_CONFIG.server) || '';
  if (q && /^wss?:\/\//.test(q)) return q;
  if (cfg) return cfg;
  return (location.protocol === 'https:' ? 'wss://' : 'ws://') + location.host + '/ws';
}
function Net() {
  this.url = serverUrl(); this.h = {}; this.offset = 0; this.bestRtt = Infinity; this.queue = []; this.tries = 0; this.closedByUs = false;
  this.connect();
}
Net.prototype.on = function (t, fn) { (this.h[t] = this.h[t] || []).push(fn); return this; };
Net.prototype.emit = function (t, m) { (this.h[t] || []).forEach(function (f) { f(m); }); (this.h['*'] || []).forEach(function (f) { f(m); }); };
Net.prototype.connect = function () {
  var self = this, ws;
  try { ws = new WebSocket(this.url); } catch (e) { this.emit('status', { up: false, error: true }); return this.retry(); }
  this.ws = ws;
  ws.onopen = function () {
    self.tries = 0; self.emit('status', { up: true });
    var q = self.queue; self.queue = []; q.forEach(function (m) { self.send(m); });
    self.sync(5);
    self.emit('open', {});
  };
  ws.onmessage = function (e) {
    var m; try { m = JSON.parse(e.data); } catch (_) { return; }
    if (m.t === 'pong') {
      var now = Date.now(), rtt = now - m.c;
      if (rtt <= self.bestRtt) { self.bestRtt = rtt; self.offset = m.now + rtt / 2 - now; }
      return;
    }
    if (m.now && self.bestRtt === Infinity) self.offset = m.now - Date.now();
    self.emit(m.t, m);
  };
  ws.onclose = function () { self.emit('status', { up: false }); if (!self.closedByUs) self.retry(); };
  ws.onerror = function () {};
};
Net.prototype.retry = function () {
  var self = this, d = Math.min(5000, 400 * Math.pow(1.6, this.tries++));
  clearTimeout(this.rt); this.rt = setTimeout(function () { self.connect(); }, d);
};
Net.prototype.sync = function (n) {
  var self = this, k = 0;
  (function ping() { if (!self.ws || self.ws.readyState !== 1) return; self.send({ t: 'ping', c: Date.now() }); if (++k < n) setTimeout(ping, 250); })();
};
Net.prototype.send = function (m) {
  if (this.ws && this.ws.readyState === 1) this.ws.send(JSON.stringify(m));
  else if (m.t !== 'pos' && m.t !== 'ping') this.queue.push(m);
};
Net.prototype.serverNow = function () { return Date.now() + this.offset; };
/* convert a server epoch ms to a performance.now() timestamp */
Net.prototype.toLocal = function (serverMs) { return performance.now() + (serverMs - this.serverNow()); };
Net.prototype.close = function () { this.closedByUs = true; try { this.ws.close(); } catch (_) {} };
root.KartNet = Net;
})(window);
