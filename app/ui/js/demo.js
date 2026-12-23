/* Stow: made-up files, so the app can be tried anywhere before it is installed on the Mac. */
(() => {
const S = globalThis.Stow;
const H = "/Users/you";
class Demo {
  constructor() { this.demo = true; this.home = H; this.cloud = ""; this.fs = new Map(); this.state = null; this.build(); }
  put(p, s = 0, age = 10, t = "f", hash = "") {
    const n = S.basename(p), at = Date.now() - age * S.DAY; let d = S.dirname(p);
    while (d.length > H.length && !this.fs.has(d)) { this.fs.set(d, this.rec(d, 0, at, "d")); d = S.dirname(d); }
    const r = this.rec(p, s, at, t === "f" && S.isPackage(n) ? "k" : t); r.h = hash || p + s; this.fs.set(p, r); return r;
  }
  rec(p, s, at, t) { const n = S.basename(p); return { p, d: S.dirname(p), n, q: S.fold(n), s, m: at, b: at, t, k: t === "d" ? "folder" : S.kindOf(n), cloud: false, ino: "1:" + (this.id = (this.id || 0) + 1) }; }
  build() {
    let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647, pick = (a) => a[Math.floor(rnd() * a.length)], R = (a, b) => a + rnd() * (b - a);
    const D = H + "/Documents/", dl = H + "/Downloads/", dk = H + "/Desktop/", P = H + "/Pictures/", M = H + "/Movies/";
    const topics = ["Soil mechanics", "Fluid mechanics", "Structures", "Highway design", "Surveying", "Maths"];
    for (const t of topics) for (let w = 1; w <= 12; w++) { this.put(`${D}University/${t}/Week ${w} lecture.pdf`, R(1.2e6, 1.8e7), R(20, 420)); if (rnd() > .5) this.put(`${D}University/${t}/Week ${w} notes.docx`, R(4e4, 9e5), R(20, 420)); if (rnd() > .7) this.put(`${D}University/${t}/Tutorial ${w}.xlsx`, R(2e4, 4e5), R(20, 420)); }
    for (const j of ["Access road", "Drainage layout", "Retaining wall", "Car park levels"]) for (const v of ["P01", "P02", "P03"]) { this.put(`${D}Projects/${j}/${j} ${v}.dwg`, R(2e6, 3.4e7), R(5, 300)); this.put(`${D}Projects/${j}/${j} ${v}.pdf`, R(4e5, 6e6), R(5, 300)); }
    for (let i = 0; i < 26; i++) this.put(`${D}Letters and forms/${pick(["Letter", "Form", "Receipt", "Invoice", "Policy"])} ${i + 1}.pdf`, R(5e4, 2e6), R(10, 900));
    for (let i = 0; i < 18; i++) this.put(`${D}Writing/${pick(["Talk outline", "Study notes", "Reading list", "Draft"])} ${i + 1}.docx`, R(2e4, 4e5), R(2, 500));
    for (const [y, n] of [[2023, 160], [2024, 240], [2025, 310], [2026, 280]]) for (let i = 0; i < n; i++) this.put(`${P}${y}/IMG_${(y - 2020) * 1000 + i}.${pick(["heic", "heic", "jpg"])}`, R(1.4e6, 6.5e6), (2027 - y) * 365 - R(10, 355));
    for (const [n, s, a] of [["Harbour walk", 4.8e9, 140], ["Family Christmas 2025", 7.1e9, 360], ["Street talk full recording", 1.24e10, 24], ["Drone test", 2.2e9, 210], ["Bridge visit", 1.6e9, 75]]) this.put(`${M}${n}.mov`, s, a);
    for (let i = 0; i < 90; i++) this.put(`${H}/Music/Recordings/Practice ${i + 1}.m4a`, R(3e6, 2.2e7), R(5, 700));
    this.put(P + "Photos Library.photoslibrary", 0, 1);
    // Downloads: the usual mess
    for (const [n, s, a] of [["Firefox 131.dmg", 1.38e8, 90], ["Zoom.pkg", 9.6e7, 200], ["Blender-4.dmg", 3.4e8, 150], ["printer-driver.pkg", 5.2e7, 410], ["android-tools.zip", 6.1e7, 12], ["site-photos.zip", 8.8e8, 60], ["fonts.zip", 1.2e7, 100],
      ["lecture-recording.mp4.crdownload", 6.4e8, 45], ["big-dataset.csv.part", 2.3e8, 9], ["timetable.pdf", 2.1e5, 80], ["quote.pdf", 1.8e5, 240], ["manual-de-usuario.pdf", 8.2e6, 390], ["IMG_4120.jpg", 3.1e6, 22], ["levels export.csv", 8.4e5, 14], ["site plan rev C.dwg", 1.9e7, 14], ["presentation final.pptx", 2.4e7, 33], ["sample audio.wav", 4.4e7, 260], ["notes.txt", 0, 70]]) this.put(dl + n, s, a);
    for (let i = 0; i < 40; i++) this.put(`${dl}${pick(["document", "scan", "form", "statement", "ticket", "invoice"])}-${1000 + i}.${pick(["pdf", "pdf", "docx", "jpg", "xlsx"])}`, R(6e4, 9e6), R(1, 520));
    for (let i = 0; i < 24; i++) this.put(`${dl}site-photos/DSC_0${100 + i}.jpg`, R(2e7, 4.4e7), 60);
    for (let i = 0; i < 22; i++) this.put(`${dk}Screenshot 2026-${String(1 + i % 12).padStart(2, "0")}-${String(3 + i).padStart(2, "0")} at 10.${20 + i}.14.png`, R(3e5, 3.8e6), 350 - (i % 12) * 28);
    for (const [n, s, a] of [["Shopping list.txt", 900, 3], ["Tide times.pdf", 3.4e5, 6], ["Budget.xlsx", 4.2e4, 9], ["Access road P03 marked up.pdf", 5.4e6, 4]]) this.put(dk + n, s, a);
    // True copies
    const copy = (from, to, age) => { const r = this.fs.get(from); if (r) this.put(to, r.s, age, "f", r.h); };
    const drone = M + "Drone test.mov"; copy(drone, dl + "Drone test.mov", 205); copy(M + "Bridge visit.mov", dk + "Bridge visit copy.mov", 70);
    for (const w of [2, 5, 9]) { copy(`${D}University/Soil mechanics/Week ${w} lecture.pdf`, `${dl}Week ${w} lecture.pdf`, 30); copy(`${D}University/Soil mechanics/Week ${w} lecture.pdf`, `${dl}Week ${w} lecture (1).pdf`, 28); }
    copy(`${D}Projects/Access road/Access road P02.dwg`, `${dk}Access road P02.dwg`, 12); copy(`${D}Projects/Drainage layout/Drainage layout P03.dwg`, `${dl}Drainage layout P03 (1).dwg`, 20);
    for (let i = 0; i < 9; i++) copy(`${P}2025/IMG_${5000 + i * 7}.heic`, `${P}Old backup/IMG_${5000 + i * 7}.heic`, 300);
    for (const e of ["New folder", "Untitled folder", "Coursework/Drafts"]) this.put(`${D}${e}`, 0, 120, "d");
  }
  wait(ms) { return new Promise((ok) => setTimeout(ok, ms)); }
  async start() {} async drives() { return [{ name: "Backup drive", p: "/Volumes/Backup drive" }]; }
  async disk() { return { total: 4.94e11, free: 1.03e11 }; }
  async cached() { return false; }
  async scan(roots, on, signal) { const a = [...this.fs.values()].map((r) => ({ ...r })); for (let i = 0; i < a.length; i += 60) { if (signal.aborted) throw new DOMException("Stopped", "AbortError"); on(a.slice(i, i + 60)); await this.wait(45); } }
  async list(dir) { return [...this.fs.values()].filter((r) => r.d === dir).map((r) => ({ ...r })); }
  async sizes() { return new Map(); }
  async exists(p) { const q = S.fold(p); for (const k of this.fs.keys()) if (S.fold(k) === q) return true; return false; }
  async mkdir(p) { if (!this.fs.has(p)) this.put(p, 0, 0, "d"); }
  async move(a, b) { const h = this.fs.get(a); if (!h) throw new Error("ENOENT: it isn't there any more"); for (const [k, r] of [...this.fs]) if (S.within(k, a)) { const p = b + k.slice(a.length), n = S.basename(p); this.fs.delete(k); this.fs.set(p, { ...r, p, d: S.dirname(p), n, q: S.fold(n), k: r.t === "d" ? "folder" : S.kindOf(n) }); } await this.wait(6); }
  async bin(p) { if (!this.fs.has(p)) throw new Error("ENOENT: it isn't there any more"); for (const k of [...this.fs.keys()]) if (S.within(k, p)) this.fs.delete(k); await this.wait(10); }
  async listMany(ds) { const m = new Map(); for (const d of ds) { const l = await this.list(d); if (l.length) m.set(d, l); } return m; }
  async apps() { return ["Firefox", "zoom.us", "Blender", "Visual Studio Code"]; }
  async open() { throw new Error("These are sample files. Install Stow on your Mac to open your own."); }
  openBin() { return this.open(); } reveal() { return this.open(); } look() { return this.open(); }
  async thumb() { return null; }
  async hash(files, on, signal) { for (const r of files) { if (signal.aborted) throw new DOMException("Stopped", "AbortError"); await this.wait(Math.min(90, 8 + r.s / 5e7)); on(r, this.fs.get(r.p)?.h || ""); } }
  async same(a, b) { const x = this.fs.get(a), y = this.fs.get(b); return !!x && !!y && x.h === y.h; }
  async reallyEmpty(ds) { return new Set(ds.filter((d) => ![...this.fs.values()].some((r) => r.t !== "d" && S.within(r.p, d)))); }
  async contents() { return []; }
  async load() { return this.state; } async save(o) { this.state = JSON.parse(JSON.stringify(o)); }
}
S.Demo = Demo;
})();
