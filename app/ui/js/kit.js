/* Stow: small building blocks for the screens. Text always goes in as text, never as markup. */
(() => {
const S = globalThis.Stow;
function h(tag, props, ...kids) {
  const [, name, rest] = /^([a-z0-9]+)(.*)$/.exec(tag), el = document.createElement(name);
  for (const m of rest.matchAll(/([.#])([\w-]+)/g)) m[1] === "." ? el.classList.add(m[2]) : (el.id = m[2]);
  if (props && (props.nodeType || typeof props !== "object" || Array.isArray(props))) { kids.unshift(props); props = null; }
  for (const [k, v] of Object.entries(props || {})) {
    if (v == null || v === false) continue;
    if (k.startsWith("on")) el.addEventListener(k.slice(2), v);
    else if (k === "class") v.split(" ").filter(Boolean).forEach((c) => el.classList.add(c));
    else if (k === "style" && typeof v === "object") for (const [a, b] of Object.entries(v)) el.style.setProperty(a, b);
    else if (k in el && typeof v !== "string" && k !== "list") el[k] = v;
    else el.setAttribute(k, v === true ? "" : v);
  }
  for (const c of kids.flat(3)) if (c != null && c !== false) el.append(c.nodeType ? c : document.createTextNode(c));
  return el;
}
const P = {
  home: '<circle cx="12" cy="12" r="8.5"/><circle cx="12" cy="12" r="3.2"/><path d="M12 3.5v3M12 17.5v3M3.5 12h3M17.5 12h3"/>',
  files: '<path d="M3.5 7.5v10a2 2 0 0 0 2 2h13a2 2 0 0 0 2-2v-8a2 2 0 0 0-2-2h-6.6L9.7 5H5.5a2 2 0 0 0-2 2.500z"/>',
  find: '<circle cx="10.500" cy="10.500" r="6"/><path d="m15 15 5 5"/>',
  sort: '<path d="M4 6.500h16M4 12h10M4 17.500h5"/><path d="m16.500 14.500 0 6m-2.500-2.500 2.500 2.500 2.500-2.500"/>',
  dups: '<rect x="8.500" y="8.500" width="11" height="11" rx="2"/><path d="M15.500 5.500a1 1 0 0 0-1-1h-9a1 1 0 0 0-1 1v9a1 1 0 0 0 1 1"/>',
  clutter: '<path d="m12 3.500 7.400 4.250v8.500L12 20.500l-7.400-4.250v-8.500z"/><path d="M9 12h6"/>',
  space: '<rect x="3.500" y="4.500" width="17" height="15" rx="1.500"/><path d="M12 4.500v15M12 12.500h8.500M16.500 12.500v7"/>',
  history: '<path d="M4 12a8 8 0 1 0 2.600-5.900L4 8.500"/><path d="M4 4v4.500h4.500M12 7.500V12l3 2"/>',
  settings: '<circle cx="12" cy="12" r="3"/><path d="M12 3.500v2.400M12 18.100v2.400M20.500 12h-2.400M5.900 12H3.500M18 6l-1.700 1.700M7.700 16.300 6 18M18 18l-1.700-1.700M7.700 7.700 6 6"/>',
  back: '<path d="m14.500 5.500-6.500 6.500 6.500 6.500"/>', next: '<path d="m9.500 5.500 6.500 6.500-6.500 6.500"/>', up: '<path d="M12 19V5.500m-6 6 6-6 6 6"/>',
  bin: '<path d="M4.500 7h15M9.500 7V4.500h5V7M6.500 7l.9 12.500h9.200L17.500 7M10 10.500v5.500M14 10.500v5.500"/>',
  move: '<path d="M3.500 18.500v-12h5l2 2.500h10v9.500z"/><path d="M8.500 14h6.500m-2.500-2.500L15 14l-2.500 2.500"/>',
  rename: '<path d="m5 19 .8-3.800L16.500 4.500l3 3L8.800 18.200z"/>', eye: '<path d="M2.500 12S6 5.500 12 5.500 21.500 12 21.500 12 18 18.500 12 18.500 2.500 12 2.500 12z"/><circle cx="12" cy="12" r="2.800"/>',
  open: '<path d="M10 5.500H5.500v13h13V14"/><path d="M13.500 4.500h6v6M19.500 4.500 11 13"/>', plus: '<path d="M12 5v14M5 12h14"/>', x: '<path d="m6 6 12 12M18 6 6 18"/>', check: '<path d="m5 12.500 4.500 4.500L19 7.500"/>',
  list: '<path d="M4 6.500h16M4 12h16M4 17.500h16"/>', grid: '<rect x="4" y="4" width="6.500" height="6.500" rx="1"/><rect x="13.500" y="4" width="6.500" height="6.500" rx="1"/><rect x="4" y="13.500" width="6.500" height="6.500" rx="1"/><rect x="13.500" y="13.500" width="6.500" height="6.500" rx="1"/>',
  pin: '<path d="M9 4h6l-.8 6 3.300 3.500h-11L9.800 10zM12 13.500V20"/>', drive: '<rect x="3.500" y="13" width="17" height="6" rx="1.500"/><path d="m5.500 13 2-7.500h9l2 7.500M16.500 16h.5"/>', cloud: '<path d="M7 18.500a4 4 0 0 1-.4-8 5.500 5.500 0 0 1 10.600 1.200 3.400 3.400 0 0 1-.2 6.800z"/>',
  share: '<path d="M12 14.500V3.800M8.200 7.400 12 3.600l3.800 3.800"/><path d="M8.500 10.500H6v9.500h12v-9.500h-2.500"/>', airdrop: '<path d="M7.200 17.200a7.200 7.200 0 1 1 9.600 0M9.300 14.300a3.900 3.900 0 1 1 5.400 0"/><path d="m12 13.200 4.200 7.300H7.800z"/>', stop: '<rect x="6.500" y="6.500" width="11" height="11" rx="1.500"/>', pdf: '<path d="M6 3.500h8l4 4v13H6z"/>',
  copy: '<path d="M8.500 8.500V5.500h11v11h-3"/><rect x="4.500" y="8.500" width="11" height="11" rx="1.500"/>', unpack: '<path d="M4.500 9.500v9.500h15V9.500M3.500 5h17v4.500h-17z"/><path d="M12 17v-5m-2.300 2.200L12 12l2.300 2.200"/>', eject: '<path d="m12 5 7 8.500H5zM5 18h14"/>', install: '<path d="M12 4v10m-4-4 4 4 4-4"/><path d="M4.500 14.500v5h15v-5"/>', apps: '<path d="m7.500 19 6-14M16.500 19l-3.800-9M4.500 15.500h11M17.500 15.500h2"/>',
  refresh: '<path d="M19.500 12a7.500 7.500 0 1 1-2.300-5.400l2.300 2.200"/><path d="M19.500 4v4.800h-4.800"/>', undo: '<path d="M8.500 5 4.500 9l4 4"/><path d="M4.500 9H14a5 5 0 0 1 0 10H9"/>', spark: '<path d="M12 3.500 13.800 10l6.700 2-6.700 2L12 20.500 10.200 14l-6.700-2 6.700-2z"/>', folderplus: '<path d="M3.500 18.500v-12h5l2 2.500h10v9.500z"/><path d="M12 11.500v5M9.500 14h5"/>',
};
function icon(n, size = 20) { const s = document.createElementNS("http://www.w3.org/2000/svg", "svg"); for (const [k, v] of Object.entries({ viewBox: "0 0 24 24", width: size, height: size, fill: "none", stroke: "currentColor", "stroke-width": 1.6, "stroke-linecap": "round", "stroke-linejoin": "round", "aria-hidden": "true" })) s.setAttribute(k, v); s.innerHTML = P[n] || P.files; return s; }
/* A folder, or a page in its kind's colour with its ending written on it */
function fileIcon(r, size = 22) {
  const s = document.createElementNS("http://www.w3.org/2000/svg", "svg"), ns = (t, a, txt) => { const e = document.createElementNS("http://www.w3.org/2000/svg", t); for (const k in a) e.setAttribute(k, a[k]); if (txt) e.textContent = txt; s.append(e); };
  s.setAttribute("viewBox", "0 0 32 32"); s.setAttribute("width", size); s.setAttribute("height", size); s.setAttribute("aria-hidden", "true");
  if (r.t === "d") { ns("path", { d: "M3 8.500A2.500 2.500 0 0 1 5.500 6h6.700l3 3.500h11.300A2.500 2.500 0 0 1 29 12v12a2.500 2.500 0 0 1-2.500 2.500h-21A2.500 2.500 0 0 1 3 24z", fill: "#2f58c4" }); ns("path", { d: "M3 13h26v11a2.500 2.500 0 0 1-2.500 2.500h-21A2.500 2.500 0 0 1 3 24z", fill: "#6d9bff" }); return s; }
  const c = (S.KINDS[r.k] || S.KINDS.other).color, e = S.extOf(r.n).slice(0, 4).toUpperCase();
  ns("path", { d: "M7 3h12.500L26 9.500V27a2 2 0 0 1-2 2H7.900A1.900 1.900 0 0 1 6 27.100V4a1 1 0 0 1 1-1z", fill: "#131f4d", stroke: c, "stroke-width": 1.5 }); ns("path", { d: "M19.500 3v6.500H26", fill: "none", stroke: c, "stroke-width": 1.5 });
  if (e && size > 26) ns("text", { x: 16, y: 23, "text-anchor": "middle", "font-size": e.length > 3 ? 6.500 : 7.500, "font-weight": 700, "font-family": "Saira, sans-serif", fill: c }, e); else ns("rect", { x: 10, y: 17, width: 12, height: 6, rx: 1, fill: c });
  return s;
}
const btn = (label, ic, fn, cls = "", props = {}) => h("button.btn", { type: "button", class: cls, onclick: fn, ...props }, ic && icon(ic, 18), label && h("span", label));
const ib = (label, ic, fn, props = {}) => h("button.ib", { type: "button", "aria-label": label, title: label, onclick: fn, ...props }, icon(ic, 20));

/* ---- Messages ---- */
/* A message goes by itself, unless it belongs to a job that's still running (stay). Those keep their Stop button until the job ends, however many others arrive. */
function toast(text, { label, fn, bad, long, stay } = {}) {
  stay = stay || long > 6e4;
  const box = document.getElementById("toasts"), t = h("div.toast", { class: (bad ? "bad" : "") + (stay ? " stay" : "") }, h("span", text), label && h("button", { type: "button", onclick() { if (stay) this.disabled = true; else t.remove(); fn(); } }, label), !stay && h("button.close", { type: "button", "aria-label": "Close", onclick: () => t.remove() }, icon("x", 16)));
  box.append(t); for (let old; box.children.length > 3 && (old = [...box.children].find((x) => x !== t && !x.classList.contains("stay")));) old.remove(); if (!stay) setTimeout(() => t.remove(), long || label || bad ? 9000 : 4500); return t;
}
function dialog(build) {
  return new Promise((ok) => {
    const d = h("dialog.dlg"); let out = null; const close = (v) => { out = v; d.close(); };
    d.append(build(close)); d.addEventListener("close", () => { d.remove(); ok(out); }); d.addEventListener("pointerdown", (e) => { if (e.target === d) close(null); });
    d.addEventListener("keydown", (e) => e.stopPropagation()); document.body.append(d); d.showModal(); const f = d.querySelector("[autofocus],input,.go"); f && f.focus(); if (f && f.select) f.select();
  });
}
const ask = ({ title, body, yes, no = "Cancel", danger }) => dialog((close) => h("div.dlg-in", h("h2", title), [body].flat().map((b) => (b && b.nodeType ? b : h("p", b))), h("div.dlg-row", btn(no, null, () => close(false)), btn(yes, null, () => close(true), danger ? "go hot" : "go"))));
/* stem: how many letters to pick out to begin with, so a file's ending is there to change but isn't by accident */
const prompt = ({ title, value = "", yes, note, check, label = "Name", secret, stem }) => dialog((close) => {
  const i = h("input", { type: secret ? "password" : "text", value, "aria-label": label, autocomplete: "off", spellcheck: "false" }), err = h("p.err", { role: "alert" });
  const go = async () => { const bad = check ? await check(i.value) : ""; if (bad) { err.textContent = bad; i.focus(); } else close(i.value); };
  i.value = value; if (stem) requestAnimationFrame(() => i.setSelectionRange(0, stem)); i.addEventListener("keydown", (e) => { if (e.key === "Enter" && !e.repeat) { e.preventDefault(); go(); } });
  return h("div.dlg-in", h("h2", title), note && h("p", note), i, err, h("div.dlg-row", btn("Cancel", null, () => close(null)), btn(yes, null, go, "go")));
});
/* Which keys are down, exactly: "cmd+shift+n". On a Mac, Control is its own key, so Control-Command-A is never taken for Command-A. */
const MAC = /Mac/.test(navigator.platform || "");
const keys = (e) => { const ctrl = e.ctrlKey && (MAC || e.metaKey), cmd = e.metaKey || (e.ctrlKey && !MAC); return (ctrl ? "ctrl+" : "") + (e.altKey ? "alt+" : "") + (cmd ? "cmd+" : "") + (e.shiftKey ? "shift+" : "") + (e.key === "Delete" ? "backspace" : e.key.toLowerCase()); };
/* ---- Right-click menu ---- */
function menu(x, y, items) {
  const m = document.getElementById("menu"); m.replaceChildren(...items.filter(Boolean).map((i) => i === "-" ? h("hr") : h("button", { type: "button", role: "menuitem", class: i.bad ? "hot" : "", onclick() { m.hidden = true; i.fn(); } }, icon(i.icon, 18), h("span", i.label), i.key && h("kbd", i.key))));
  m.hidden = false; const b = m.getBoundingClientRect(); m.style.left = Math.max(8, Math.min(x, innerWidth - b.width - 8)) + "px"; m.style.top = Math.max(8, Math.min(y, innerHeight - b.height - 8)) + "px"; m.querySelector("button").focus({ preventScroll: true });
}
addEventListener("pointerdown", (e) => { const m = document.getElementById("menu"); if (m && !m.hidden && !m.contains(e.target)) m.hidden = true; }, true);

/* ---- A list that stays quick with hundreds of thousands of rows: only the visible ones exist ---- */
class VList {
  constructor({ row, height, cols, cls = "", hold }) { this.hold = hold || (() => -1); this.uid = "v" + (S.vn = (S.vn || 0) + 1) + "-";
    this.row = row; this.rowH = height; this.colsOf = cols || (() => 1); this.items = []; this.live = new Map();
    this.pad = h("div.vl-pad"); this.el = h("div.vl", { class: cls, tabindex: "0", onscroll: () => this.draw() }, this.pad);
    this.ro = new ResizeObserver(() => { const c = this.colsOf(this.el.clientWidth); if (c !== this.c) { this.c = c; this.fresh(); } else this.draw(); }); this.ro.observe(this.el); this.c = 1;
  }
  set(items) { this.items = items; this.fresh(); }
  fresh() { this.live.forEach((e) => e.remove()); this.live.clear(); this.pad.style.height = Math.ceil(this.items.length / this.c) * this.rowH + "px"; this.draw(); }
  draw() {
    const { scrollTop: t, clientHeight: H } = this.el, a = Math.max(0, Math.floor(t / this.rowH) - 6) * this.c, b = Math.min(this.items.length, (Math.ceil((t + H) / this.rowH) + 6) * this.c);
    const held = new Set([this.hold()].flat().filter((i) => i >= 0 && i < this.items.length));      // the row you're on, or dragging, stays even when it's scrolled away
    for (const [i, e] of this.live) if ((i < a || i >= b) && !held.has(i)) { e.remove(); this.live.delete(i); }
    const all = [...held]; for (let i = a; i < b; i++) all.push(i);
    for (const i of all) if (!this.live.has(i)) {
      const e = this.row(this.items[i], i); e.dataset.i = i; e.id = this.uid + i; e.setAttribute("aria-setsize", this.items.length); e.setAttribute("aria-posinset", i + 1); e.style.top = Math.floor(i / this.c) * this.rowH + "px"; e.style.height = this.rowH + "px"; e.style.left = (i % this.c) * 100 / this.c + "%"; e.style.width = 100 / this.c + "%"; this.live.set(i, e); this.pad.append(e);
    }
  }
  show(i) { const y = Math.floor(i / this.c) * this.rowH, { scrollTop: t, clientHeight: H } = this.el; if (y < t) this.el.scrollTop = y; else if (y + this.rowH > t + H) this.el.scrollTop = y + this.rowH - H; }
}

const byName = new Intl.Collator("en", { numeric: true }).compare;      // far quicker than comparing with localeCompare
const COL = { n: ["Name", (a, b) => (b.t === "d") - (a.t === "d") || byName(a.q, b.q)], where: ["Where", (a, b) => byName(a.d, b.d)], m: ["Changed", (a, b) => b.m - a.m], s: ["Size", null], k: ["Kind", (a, b) => a.k.localeCompare(b.k)] };
/* The file list used in Files, Find and Big files: sorting, selecting, dragging, keys and right-click */
class FileList {
  constructor(A, { cols, sort = "n", grid = false, onSel, drop = true, keepOrder = false }) {
    Object.assign(this, { A, cols, sort, dir: 1, onSel, drop, keepOrder }); this.sel = new Set(); this.at = -1; this.raw = []; this.items = [];
    this.head = h("div.fl-head"); this.el = h("div.fl", this.head); this.view(grid);
  }
  view(grid) {
    const hold = () => [this.end ?? this.at, this.dragging ?? -1]; this.grid = grid; if (this.v) { this.v.ro.disconnect(); this.v.el.remove(); }
    this.v = grid ? new VList({ row: (r) => this.tile(r), height: 164, cols: (w) => Math.max(2, Math.floor(w / 148)), cls: "tiles", hold }) : new VList({ row: (r) => this.line(r), height: 40, hold });
    for (const [k, v] of [["aria-label", "Files"], ["role", "listbox"], ["aria-multiselectable", "true"]]) this.v.el.setAttribute(k, v); this.el.append(this.v.el); this.bind(this.v.el); this.el.classList.toggle("is-grid", grid); this.heads(); this.v.set(this.items || []);
  }
  heads() { this.head.replaceChildren(...["n", ...this.cols].map((c) => h("button", { type: "button", class: "c-" + c + (this.sort === c ? " on" : ""), "aria-label": `Sort by ${COL[c][0].toLowerCase()}`, onclick: () => { if (this.sort === c) this.dir = -this.dir; else { this.sort = c; this.dir = 1; } this.set(this.raw); this.heads(); if (this.sorted) this.sorted(this.sort, this.dir); } }, COL[c][0], this.sort === c && h("i", this.dir > 0 ? "▾" : "▴")))); }
  size(r) { return r.t === "d" ? this.A.index.stats().folders.get(r.p) || 0 : r.s; }
  set(raw) {
    this.raw = raw; const f = this.sort === "s" ? (a, b) => this.size(b) - this.size(a) : this.sort && COL[this.sort][1];
    this.items = f ? [...raw].sort((a, b) => this.dir * f(a, b) || byName(a.q, b.q)) : raw.slice();
    const has = new Set(this.items.map((r) => r.p)); for (const p of this.sel) if (!has.has(p)) this.sel.delete(p);
    const was = this.on; this.at = this.end = was ? this.items.findIndex((r) => r.p === was) : -1; if (this.at < 0) this.on = ""; this.v.set(this.items); this.mark(); this.onSel && this.onSel();
  }
  chosen() { return this.items.filter((r) => this.sel.has(r.p)); }
  attrs(r) { const on = this.sel.has(r.p), z = this.size(r); return { class: (on ? "sel " : "") + (r.cloud ? "cloud " : ""), draggable: !matchMedia("(pointer:coarse)").matches, title: `${S.show(r.n)}\nIn ${this.A.short(r.d)}`, role: "option", "aria-selected": String(on), "aria-label": `${S.show(r.n)}, ${r.t === "d" ? "folder" : (S.KINDS[r.k] || S.KINDS.other).one}${z ? ", " + S.size(z) : ""}${r.cloud ? ", only in iCloud" : ""}, changed ${S.when(r.m)}` }; }
  /* Long names lose their middle rather than their end, because the end is often what tells two files apart */
  name(r) { const n = S.show(r.n), k = n.length > 22 ? Math.min(14, Math.max(8, S.extOf(r.n).length + 8)) : 0; return k ? h("b", { class: "cut" }, h("span", n.slice(0, -k)), h("span", n.slice(-k))) : h("b", n); }
  line(r) {
    const z = this.size(r);
    return h("div.fl-row", this.attrs(r), h("span.c-n", fileIcon(r), this.name(r), r.cloud && h("em", { title: "Only in iCloud" }, icon("cloud", 15)), r.t === "l" && h("small", "shortcut")), this.cols.map((c) => h("span", { class: "c-" + c }, c === "where" ? this.A.short(r.d) : c === "m" ? S.when(r.m) : c === "s" ? (r.t === "l" || (!z && r.t !== "f") ? "–" : S.size(z)) : r.t === "d" ? "Folder" : (S.KINDS[r.k] || S.KINDS.other).one)));
  }
  tile(r) {
    const pic = h("div.pic", fileIcon(r, 58)), e = h("div.tile", this.attrs(r), pic, h("b", S.show(r.n)));
    if (["image", "pdf", "video"].includes(r.k) && !r.cloud) setTimeout(() => { if (e.isConnected) this.A.be.thumb(r, () => e.isConnected).then((u) => { if (u && e.isConnected) pic.replaceChildren(h("img", { src: u, alt: "", draggable: "false" })); }); }, 160);
    return e;
  }
  /* Tells VoiceOver which row you're on */
  mark() { const i = this.end ?? this.at; if (i >= 0 && this.v.live.has(i)) this.v.el.setAttribute("aria-activedescendant", this.v.uid + i); else this.v.el.removeAttribute("aria-activedescendant"); for (const [j, e] of this.v.live) e.classList.toggle("on", j === i); }
  paint() { this.v.draw(); for (const [i, e] of this.v.live) { const on = this.sel.has(this.items[i].p); e.classList.toggle("sel", on); e.setAttribute("aria-selected", String(on)); } this.mark(); this.onSel && this.onSel(); }
  /* Only counts if you can see it: a selection left behind on a hidden screen must never be acted on */
  get seen() { return this.el.isConnected && this.v.el.getClientRects().length > 0; }
  pick(i, e = {}) {
    const r = this.items[i]; if (!r) return;
    if (e.shiftKey && this.at >= 0) { if (!e.metaKey) this.sel.clear(); for (let j = Math.min(i, this.at); j <= Math.max(i, this.at); j++) this.sel.add(this.items[j].p); this.end = i; }
    else { if (e.metaKey || e.ctrlKey || e.touch) this.sel.has(r.p) ? this.sel.delete(r.p) : this.sel.add(r.p); else { this.sel.clear(); this.sel.add(r.p); } this.at = this.end = i; }
    this.on = r.p; this.paint();
  }
  bind(el) {
    const idx = (e) => { const x = e.target.closest("[data-i]"); return x ? +x.dataset.i : -1; }, A = this.A;
    el.addEventListener("pointerdown", (e) => { this.touch = e.pointerType === "touch"; });
    el.addEventListener("click", (e) => { const i = idx(e); if (i < 0) { this.sel.clear(); this.paint(); return; } if (this.touch && this.items[i].t === "d" && !this.sel.size) return A.open(this.items[i]); this.pick(i, { shiftKey: e.shiftKey, metaKey: e.metaKey, ctrlKey: e.ctrlKey, touch: this.touch }); });
    el.addEventListener("dblclick", (e) => { const i = idx(e); if (i >= 0 && !this.touch) A.open(this.items[i]); });
    el.addEventListener("contextmenu", (e) => { e.preventDefault(); const i = idx(e); if (i >= 0 && !this.sel.has(this.items[i].p)) this.pick(i); A.fileMenu(e.clientX, e.clientY, i >= 0 ? this.chosen() : []); });
    el.addEventListener("dragstart", (e) => { const i = idx(e); if (i < 0) return; if (!this.sel.has(this.items[i].p)) this.pick(i); this.dragging = i; A.startDrag(this.chosen().map((r) => r.p), () => { this.dragging = -1; }); e.dataTransfer.effectAllowed = "copyMove"; e.dataTransfer.setData("text/plain", A.drag.join("\n")); const g = h("div.ghost", S.plural(A.drag.length, "item")); document.body.append(g); e.dataTransfer.setDragImage(g, 10, 10); setTimeout(() => g.remove()); });
    if (this.drop) A.dropOn(el, (e) => { const x = e.target.closest("[data-i]"), r = x && this.items[+x.dataset.i]; return r && r.t === "d" && !A.drag.includes(r.p) ? { el: x, p: r.p } : null; });
    el.addEventListener("keydown", (e) => {
      const n = this.items.length, k = S.keys(e), cmd = e.metaKey || e.ctrlKey, cur = this.end ?? this.at, step = { ArrowDown: this.v.c, ArrowUp: -this.v.c, ArrowRight: this.grid ? 1 : 0, ArrowLeft: this.grid ? -1 : 0 }[e.key];
      if (step && !cmd) { e.preventDefault(); const i = Math.max(0, Math.min(n - 1, (cur ?? -1) + (cur < 0 ? 1 : step))); if (!e.shiftKey) this.at = i; this.pick(i, { shiftKey: e.shiftKey }); this.v.show(i); }
      else if (k === "cmd+a") { e.preventDefault(); this.items.forEach((r) => this.sel.add(r.p)); this.paint(); }
      else if (k === "cmd+arrowdown" || k === "cmd+o") { e.preventDefault(); if (!e.repeat) A.openAll(this.chosen()); }
      else if (k === "enter") { e.preventDefault(); const c = this.chosen(); if (c.length === 1 && !e.repeat) A.rename(c[0]); }
      else if (k === " " || k === "cmd+y") { e.preventDefault(); const c = this.chosen(); if (c.length && !e.repeat) A.look(c[0]); }
      else if (k === "cmd+backspace") { e.preventDefault(); if (!e.repeat) A.bin(this.chosen()); }
      else if (e.key === "Escape" && this.sel.size) { e.stopPropagation(); this.sel.clear(); this.paint(); }
      else if (e.key.length === 1 && !cmd && !e.altKey) { e.preventDefault(); this.typed = (Date.now() - (this.typedAt || 0) < 900 ? this.typed : "") + S.fold(e.key); this.typedAt = Date.now(); const i = this.items.findIndex((r) => r.q.startsWith(this.typed)); if (i >= 0) { this.pick(i); this.v.show(i); } }
    });
  }
  stop() { this.v.ro.disconnect(); }
}
Object.assign(S, { keys, h, icon, fileIcon, btn, ib, toast, dialog, ask, prompt, menu, VList, FileList });
})();
