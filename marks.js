/* Faceless, geometric racer marks and kart drawings (canvas), shared by the picker, lobby, race and results. */
(function (root) {
'use strict';
var NAVY = '#0a1f44', BLUE = '#0099cc', MUTED = '#44546f', LINE = '#d5dce6', WARM = '#f7941d';
var BODY = { edge: '#ffffff', cruiser: '#0a1f44', sprinter: '#44546f', pod: '#e3e9f0' };
var INK = { edge: NAVY, cruiser: '#ffffff', sprinter: '#ffffff', pod: NAVY };

/* Racer mark centered at (x,y), radius r. */
function mark(ctx, id, x, y, r, ink) {
  ctx.save(); ctx.translate(x, y); ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  ctx.strokeStyle = ink; ctx.fillStyle = ink; ctx.lineWidth = Math.max(1, r * 0.18);
  if (id === 'wave') {
    ctx.beginPath(); ctx.arc(r * 0.15, r * 0.1, r * 0.82, Math.PI * 0.62, Math.PI * 1.55); ctx.stroke();
    ctx.lineWidth = Math.max(1, r * 0.13);
    ctx.beginPath(); ctx.moveTo(-r * 0.45, -r * 0.05); ctx.quadraticCurveTo(r * 0.1, -r * 0.55, r * 0.78, -r * 0.28); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(-r * 0.4, r * 0.35); ctx.quadraticCurveTo(r * 0.2, -r * 0.08, r * 0.82, r * 0.12); ctx.stroke();
  } else if (id === 'node') {
    var w = r * 1.3, h = r * 1.1;
    rr(ctx, -w / 2, -h / 2 + r * 0.1, w, h, r * 0.22); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(0, -h / 2 + r * 0.1); ctx.lineTo(0, -r * 0.85); ctx.stroke();
    for (var i = -1; i <= 1; i++) { ctx.beginPath(); ctx.arc(i * r * 0.36, r * 0.3, r * 0.1, 0, 7); ctx.fill(); }
  } else if (id === 'sentinel') {
    ctx.beginPath(); ctx.moveTo(0, -r * 0.88); ctx.lineTo(r * 0.72, -r * 0.55); ctx.lineTo(r * 0.62, r * 0.2);
    ctx.quadraticCurveTo(r * 0.4, r * 0.68, 0, r * 0.9); ctx.quadraticCurveTo(-r * 0.4, r * 0.68, -r * 0.62, r * 0.2);
    ctx.lineTo(-r * 0.72, -r * 0.55); ctx.closePath(); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(0, -r * 0.45); ctx.lineTo(0, r * 0.5); ctx.stroke();
  } else { // pulse
    ctx.beginPath(); ctx.arc(0, 0, r * 0.88, 0, 7); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(-r * 0.62, 0); ctx.lineTo(-r * 0.28, 0); ctx.lineTo(-r * 0.1, -r * 0.48); ctx.lineTo(r * 0.12, r * 0.45);
    ctx.lineTo(r * 0.3, 0); ctx.lineTo(r * 0.62, 0); ctx.stroke();
  }
  ctx.restore();
}
function rr(ctx, x, y, w, h, r) {
  r = Math.min(r, w / 2, h / 2);
  ctx.beginPath(); ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath();
}
/* Kart seen from behind. (cx, by) = bottom center, w = width in px. opts: {me, dim, outline:'dashed', tilt} */
function kart(ctx, kartId, racerId, cx, by, w, opts) {
  opts = opts || {};
  var h = w * 0.62, body = opts.body || BODY[kartId] || '#fff', ink = opts.ink || INK[kartId] || NAVY;
  ctx.save();
  ctx.translate(cx, by);
  if (opts.tilt) ctx.rotate(opts.tilt);
  if (opts.dim) ctx.globalAlpha = 0.45;
  // shadow
  ctx.fillStyle = 'rgba(10,31,68,.14)'; ctx.beginPath(); ctx.ellipse(0, -h * 0.02, w * 0.56, h * 0.09, 0, 0, 7); ctx.fill();
  // wheels
  ctx.fillStyle = '#1d2a40';
  var ww = w * 0.2, wh = h * 0.42;
  rr(ctx, -w * 0.5, -wh, ww, wh, ww * 0.3); ctx.fill();
  rr(ctx, w * 0.5 - ww, -wh, ww, wh, ww * 0.3); ctx.fill();
  ctx.strokeStyle = NAVY; ctx.lineWidth = Math.max(1, w * 0.02);
  if (opts.outline === 'dashed') ctx.setLineDash([w * 0.06, w * 0.05]);
  ctx.fillStyle = body;
  if (kartId === 'edge') {
    ctx.beginPath(); ctx.moveTo(-w * 0.34, -h * 0.12); ctx.lineTo(-w * 0.26, -h * 0.62); ctx.lineTo(w * 0.26, -h * 0.62); ctx.lineTo(w * 0.34, -h * 0.12); ctx.closePath(); ctx.fill(); ctx.stroke();
    rr(ctx, -w * 0.3, -h * 0.82, w * 0.6, h * 0.1, h * 0.04); ctx.fill(); ctx.stroke();
  } else if (kartId === 'cruiser') {
    rr(ctx, -w * 0.4, -h * 0.72, w * 0.8, h * 0.62, w * 0.06); ctx.fill(); ctx.stroke();
    rr(ctx, -w * 0.26, -h * 0.98, w * 0.52, h * 0.26, w * 0.05); ctx.fill(); ctx.stroke();
  } else if (kartId === 'sprinter') {
    ctx.beginPath(); ctx.moveTo(-w * 0.4, -h * 0.12); ctx.lineTo(-w * 0.3, -h * 0.58); ctx.lineTo(w * 0.3, -h * 0.58); ctx.lineTo(w * 0.4, -h * 0.12); ctx.closePath(); ctx.fill(); ctx.stroke();
    ctx.fillStyle = opts.me ? BLUE : NAVY;
    rr(ctx, -w * 0.52, -h * 0.98, w * 1.04, h * 0.12, h * 0.03); ctx.fill();
    ctx.fillRect(-w * 0.3, -h * 0.88, w * 0.05, h * 0.3); ctx.fillRect(w * 0.25, -h * 0.88, w * 0.05, h * 0.3);
    ctx.fillStyle = body;
  } else { // pod
    ctx.beginPath(); ctx.moveTo(-w * 0.4, -h * 0.12);
    ctx.bezierCurveTo(-w * 0.44, -h * 0.9, w * 0.44, -h * 0.9, w * 0.4, -h * 0.12); ctx.closePath(); ctx.fill(); ctx.stroke();
    ctx.setLineDash([]);
    ctx.strokeStyle = BLUE; ctx.lineWidth = Math.max(1, w * 0.015);
    ctx.beginPath(); ctx.ellipse(0, -h * 0.5, w * 0.5, h * 0.56, 0, Math.PI * 1.05, Math.PI * 1.95); ctx.stroke();
    ctx.strokeStyle = NAVY; ctx.lineWidth = Math.max(1, w * 0.02);
  }
  ctx.setLineDash([]);
  // Akamai blue stripe marks your own kart
  if (opts.me) { ctx.fillStyle = BLUE; ctx.fillRect(-w * 0.3, -h * 0.2, w * 0.6, Math.max(2, h * 0.07)); }
  // badge with racer mark
  var br = h * 0.2, bx = 0, byy = kartId === 'cruiser' ? -h * 0.44 : -h * 0.4;
  ctx.fillStyle = ink === '#ffffff' ? 'rgba(255,255,255,.14)' : 'rgba(10,31,68,.06)';
  ctx.beginPath(); ctx.arc(bx, byy, br * 1.18, 0, 7); ctx.fill();
  mark(ctx, racerId, bx, byy, br, ink);
  ctx.restore();
}
/* Picker / lobby helper: draws into a canvas element sized by CSS. */
function paint(canvas, fn) {
  var dpr = Math.min(2, root.devicePixelRatio || 1), r = canvas.getBoundingClientRect();
  var w = Math.max(1, Math.round((r.width || canvas.width) * dpr)), h = Math.max(1, Math.round((r.height || canvas.height) * dpr));
  if (canvas.width !== w) canvas.width = w; if (canvas.height !== h) canvas.height = h;
  var ctx = canvas.getContext('2d'); ctx.clearRect(0, 0, w, h); fn(ctx, w, h);
}
function racerTile(canvas, racerId, ink) { paint(canvas, function (ctx, w, h) { mark(ctx, racerId, w / 2, h / 2, Math.min(w, h) * 0.36, ink || NAVY); }); }
function kartTile(canvas, kartId, racerId, me) { paint(canvas, function (ctx, w, h) { kart(ctx, kartId, racerId || 'wave', w / 2, h * 0.86, Math.min(w * 0.78, h * 1.15), { me: me }); }); }
root.KART_MARKS = { mark: mark, kart: kart, rr: rr, racerTile: racerTile, kartTile: kartTile, paint: paint, NAVY: NAVY, BLUE: BLUE, MUTED: MUTED, LINE: LINE, WARM: WARM, BODY: BODY, INK: INK };
})(window);
