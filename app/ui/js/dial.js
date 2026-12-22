/* Stow: the dial on the home screen. Its arcs are the real share of each kind of file; the outer ring is how full the disk is. */
(() => {
const S = globalThis.Stow, TAU = Math.PI * 2;
const ICE = "207,224,255", BLUE = "111,150,240", AMB = "255,176,46";
class Dial {
  constructor(canvas) {
    this.c = canvas; this.x = canvas.getContext("2d"); this.data = { used: 0, kinds: [], months: [] }; this.links = []; this.active = null; this.hover = null; this.t = 0; this.heat = 0; this.dir = 0;
    this.still = matchMedia("(prefers-reduced-motion: reduce)").matches; this.pts = [];
    for (let i = 0, n = 1700; i < n; i++) { const y = 1 - 2 * (i + .5) / n, r = Math.sqrt(1 - y * y), a = i * 2.399963; this.pts.push([Math.cos(a) * r, y, Math.sin(a) * r]); }
    this.tick = this.tick.bind(this);
  }
  set(d) { Object.assign(this.data, d); this.ring = null; this.kick(); }
  /* links: [{id, x, y, side: -1 left | 1 right, a: angle on the dial}] ; geo: {cx, cy, R} */
  place(w, h, geo, links) {
    const k = Math.min(devicePixelRatio || 1, 2); this.k = k; this.w = w; this.h = h; this.g = geo; this.links = links;
    this.c.width = Math.round(w * k); this.c.height = Math.round(h * k); this.c.style.width = w + "px"; this.c.style.height = h + "px"; this.ring = null; this.kick();
  }
  light(id) { if (this.active !== id) { this.active = id; this.kick(); } }
  point(id) { if (this.hover !== id) { this.hover = id; this.kick(); } }
  kick() { if (!this.on || !this.g) return; if (this.still) { this.heat = this.active ? 1 : 0; const l = this.links.find((v) => v.id === (this.active || this.hover)); if (l) this.dir = l.a; this.draw(); } else if (!this.raf) { this.last = 0; this.raf = requestAnimationFrame(this.tick); } }
  start() { this.on = true; this.kick(); }
  stop() { this.on = false; cancelAnimationFrame(this.raf); this.raf = 0; }
  tick(now) {
    this.raf = this.on && !document.hidden ? requestAnimationFrame(this.tick) : 0;
    const gap = this.active || this.hover ? 15 : 32;                       // rests at half speed to save battery
    if (this.last && now - this.last < gap) return;
    const dt = this.last ? Math.min(now - this.last, 60) / 1000 : .016; this.last = now; this.t += dt * (this.active ? 1.7 : 1);
    this.heat += ((this.active ? 1 : 0) - this.heat) * Math.min(1, dt * 4);
    const l = this.links.find((v) => v.id === (this.active || this.hover)); this.pull = (this.pull || 0) + ((l ? 1 : .35) - (this.pull || 0)) * Math.min(1, dt * 3);
    const want = l ? l.a : this.t * .12; let da = ((want - this.dir + Math.PI) % TAU + TAU) % TAU - Math.PI; this.dir += da * Math.min(1, dt * 4);
    this.draw();
  }
  arc(x, r, a, b, w, col) { x.beginPath(); x.arc(0, 0, r, a, b); x.lineWidth = w; x.strokeStyle = col; x.stroke(); }
  /* The parts that don't move, drawn once */
  still_() {
    const { R } = this.g, k = this.k, pad = 30, n = Math.ceil((R + pad) * 2 * k), c = document.createElement("canvas"); c.width = c.height = n; const x = c.getContext("2d");
    x.scale(k, k); x.translate(R + pad, R + pad); const up = -Math.PI / 2, d = this.data;
    let g = x.createRadialGradient(0, 0, 0, 0, 0, R * .5); g.addColorStop(0, "rgba(46,84,190,.75)"); g.addColorStop(.7, "rgba(22,40,110,.5)"); g.addColorStop(1, "rgba(8,14,44,0)"); x.fillStyle = g; x.beginPath(); x.arc(0, 0, R * .5, 0, TAU); x.fill();
    // outer ring: how full the disk is
    this.arc(x, R, 0, TAU, 1.2, `rgba(${ICE},.55)`);
    for (let i = 0; i < 120; i++) { const a = up + i / 120 * TAU, big = i % 30 === 0, mid = i % 5 === 0, lit = i / 120 <= d.used; x.strokeStyle = lit ? `rgba(${ICE},.95)` : `rgba(${BLUE},.4)`; x.lineWidth = big ? 2 : 1; const r1 = R - (big ? 15 : mid ? 10 : 6); x.beginPath(); x.moveTo(Math.cos(a) * (R - 2), Math.sin(a) * (R - 2)); x.lineTo(Math.cos(a) * r1, Math.sin(a) * r1); x.stroke(); }
    this.arc(x, R + 6, up, up + TAU * d.used, 4, `rgba(${ICE},.9)`);
    x.font = `600 ${Math.max(11, R * .042)}px Saira, sans-serif`; x.textAlign = "center"; x.textBaseline = "middle"; x.fillStyle = `rgba(${ICE},.8)`;
    ["0", "25", "50", "75"].forEach((t, i) => { if (R < 150 && i % 2) return; const a = up + i * Math.PI / 2, r = R - 27; x.fillText(t + (i ? "%" : ""), Math.cos(a) * r, Math.sin(a) * r); });
    // months: how many files were changed in each of the last six years' months
    const m = d.months, mx = Math.max(1, ...m);
    m.forEach((v, i) => { const a = up + (i + .5) / m.length * TAU, r0 = R * .60, r1 = r0 + R * (.018 + .05 * Math.sqrt(v / mx)); x.strokeStyle = `rgba(${ICE},${.35 + .6 * Math.sqrt(v / mx)})`; x.lineWidth = Math.max(1.4, R * .009); x.beginPath(); x.moveTo(Math.cos(a) * r0, Math.sin(a) * r0); x.lineTo(Math.cos(a) * r1, Math.sin(a) * r1); x.stroke(); });
    // kinds: real share of space, with a small gap between
    const tot = d.kinds.reduce((t, v) => t + v.s, 0); let a = up; const gap = .018, rr = R * .745, tr = R * .835;
    if (!tot) this.arc(x, rr, 0, TAU, R * .045, `rgba(${BLUE},.22)`);
    for (const v of d.kinds) {
      const w = v.s / tot * TAU; if (w > gap * 1.4) {
        x.globalAlpha = .95; this.arc(x, rr, a + gap / 2, a + w - gap / 2, R * .05, v.color); x.globalAlpha = .35; this.arc(x, rr - R * .045, a + gap / 2, a + w - gap / 2, R * .012, v.color); x.globalAlpha = 1;
        const fs = Math.max(12, R * .05); x.font = `600 ${fs}px Saira, sans-serif`; x.fillStyle = "#eaf0ff";
        const need = x.measureText(v.label).width / tr; if (need < w - .05) { let m = a + w / 2; const q = Math.PI / 2, near = Math.round(m / q) * q, room = need / 2 + .2; if (Math.abs(m - near) < room) { const up_ = near + room, dn = near - room; if (up_ + need / 2 < a + w) m = up_; else if (dn - need / 2 > a) m = dn; } this.curve(x, v.label, m, tr); }
      } a += w;
    }
    this.arc(x, R * .9, 0, TAU, 1, `rgba(${BLUE},.35)`); this.arc(x, R * .56, 0, TAU, 1, `rgba(${ICE},.4)`);
    this.ring = c; this.pad = pad;
  }
  curve(x, s, mid, r) {
    const flip = Math.sin(mid) > .15, tot = x.measureText(s).width / r; let a = flip ? mid + tot / 2 : mid - tot / 2;
    for (const ch of s) { const w = x.measureText(ch).width / r, c = flip ? a - w / 2 : a + w / 2; x.save(); x.translate(Math.cos(c) * r, Math.sin(c) * r); x.rotate(flip ? c - Math.PI / 2 : c + Math.PI / 2); x.fillText(ch, 0, 0); x.restore(); a += flip ? -w : w; }
  }
  draw() {
    if (!this.ring) this.still_();
    const x = this.x, { cx, cy, R } = this.g, k = this.k, t = this.t, up = -Math.PI / 2;
    x.setTransform(k, 0, 0, k, 0, 0); x.clearRect(0, 0, this.w, this.h);
    for (const l of this.links) this.link(x, l, cx, cy, R, t);
    x.save(); x.translate(cx, cy); x.drawImage(this.ring, -R - this.pad, -R - this.pad, (R + this.pad) * 2, (R + this.pad) * 2);
    // slow turning arcs
    const A = [[.955, 3, .05, [[0, .5], [1.2, .3], [2.4, .9], [4.4, .35]]], [.675, 2.5, -.09, [[.3, .8], [1.9, .5], [3.3, 1.1], [5.2, .4]]], [.53, 2, .16, [[0, .25], [.9, .5], [2.2, .2], [3.1, .7], [4.8, .3]]]];
    for (const [f, w, sp, segs] of A) for (const [a, b] of segs) this.arc(x, R * f, a + t * sp, a + b + t * sp, w, `rgba(${ICE},.6)`);
    if (this.heat > .02) { const h = this.heat; for (const [r, w, o] of [[.955, 5, .95], [.9, 2, .7], [.56, 4, .9]]) this.arc(x, R * r, this.dir - .3, this.dir + .3, w, `rgba(${AMB},${o * h})`); }
    this.orb(x, R * .455, t); x.restore();
  }
  link(x, l, cx, cy, R, t) {
    const hot = l.id === this.active, near = l.id === this.hover, ex = cx + Math.cos(l.a) * (R + 9), ey = cy + Math.sin(l.a) * (R + 9), dx = Math.abs(ex - l.x);
    if (dx < 8) return;
    const c1x = l.x - l.side * dx * .55, c2x = ex + l.side * dx * .28, c2y = ey + Math.sin(l.a) * 26;
    const path = (o) => { x.beginPath(); x.moveTo(l.x, l.y + o * .6); x.bezierCurveTo(c1x, l.y + o, c2x + o * .5, c2y + o * .5, ex + o * .55 * Math.sin(l.a), ey - o * .55 * Math.cos(l.a) * l.side); };
    if (hot) { for (const [w, o] of [[22, .08], [12, .16], [6, .4]]) { path(0); x.lineWidth = w; x.strokeStyle = `rgba(${AMB},${o})`; x.stroke(); } }
    for (const o of hot ? [-7, -3.5, 0, 3.5, 7] : [-4.5, 0, 4.5]) { path(o); x.lineWidth = hot ? 1.8 : 1.4; x.strokeStyle = hot ? `rgba(255,214,130,.95)` : `rgba(${near ? ICE : BLUE},${near ? .95 : .62})`; x.stroke(); }
    const B = (u) => { const v = 1 - u; return [v * v * v * l.x + 3 * v * v * u * c1x + 3 * v * u * u * c2x + u * u * u * ex, v * v * v * l.y + 3 * v * v * u * l.y + 3 * v * u * u * c2y + u * u * u * ey]; };
    for (let i = 0, n = hot ? 9 : 1; i < n; i++) { const [px, py] = B(((t * (hot ? .55 : .13) + i / n + l.a) % 1 + 1) % 1), s = hot ? 2.4 : 1.6; x.fillStyle = hot ? "rgba(255,240,205,.95)" : `rgba(${ICE},.9)`; x.beginPath(); x.arc(px, py + (hot ? (i % 5 - 2) * 2 : 0), s, 0, TAU); x.fill(); }
  }
  orb(x, r, t) {
    const ca = Math.cos(t * .22), sa = Math.sin(t * .22), ux = Math.cos(this.dir), uy = Math.sin(this.dir), pull = this.pull === undefined ? .5 : this.pull, B = [[], [], []], H = [];
    for (const [a, y, c] of this.pts) {
      const X = a * ca + c * sa, Z = c * ca - a * sa, dot = X * ux + y * uy, b = Math.exp((dot - 1) * 3.2), f = r * (.76 + .035 * Math.sin(y * 5 + t * 1.1) + .03 * Math.sin(X * 6 - t * .8) + pull * .36 * b), p = 1 + Z * .12, px = X * f * p, py = y * f * p;
      if (this.heat > .05 && b > .33) H.push(px, py, Z); else B[Z > .35 ? 2 : Z > -.35 ? 1 : 0].push(px, py);
    }
    const s = Math.max(1.1, r * .0135); [.22, .5, .95].forEach((o, i) => { x.fillStyle = `rgba(${ICE},${o})`; const q = B[i], w = s * (.8 + i * .25); for (let j = 0; j < q.length; j += 2) x.fillRect(q[j] - w / 2, q[j + 1] - w / 2, w, w); });
    const g = x.createRadialGradient(0, 0, 0, 0, 0, r * .42); g.addColorStop(0, "rgba(225,238,255,.95)"); g.addColorStop(.16, "rgba(140,185,255,.55)"); g.addColorStop(1, "rgba(80,130,255,0)"); x.fillStyle = g; x.beginPath(); x.arc(0, 0, r * .42, 0, TAU); x.fill();
    if (H.length) { x.fillStyle = `rgba(${AMB},${.35 + .6 * this.heat})`; for (let j = 0; j < H.length; j += 3) { const w = s * (H[j + 2] > 0 ? 1.45 : .95); x.fillRect(H[j] - w / 2, H[j + 1] - w / 2, w, w); } }
  }
}
S.Dial = Dial;
})();
