/* Stow: the list of every file, searching it, and the rules for what Stow may touch. */
(() => {
const S = globalThis.Stow;

/* One record: p path, d folder, n name, q name for searching, s size, m modified, b created,
   t "f" file | "d" folder | "k" package | "l" link, k kind, cloud: only in iCloud, ino: disk identity */
const US = "\x1f", RS = "//\x1e";      // each record ends with two slashes: a file's address can hold any odd character, but never those two together
const DATALESS = 0x40000000;          // macOS SF_DATALESS: the contents are in iCloud, not on the Mac
function parseRecord(line) {
  const f = line.split(US);
  if (f.length < 7) return null;
  const p = f.slice(6).join(US), n = S.basename(p);
  if (!p.startsWith("/") || !n) return null;
  const pack = f[0] === "Directory" && S.isPackage(n);
  const t = pack ? "k" : f[0] === "Directory" ? "d" : f[0] === "Symbolic Link" ? "l" : "f";
  return { p, d: S.dirname(p), n, q: S.fold(n), s: t === "f" ? +f[1] || 0 : 0, m: (+f[2] || 0) * 1000, b: (+f[3] || 0) * 1000,
    t, k: t === "d" ? "folder" : S.kindOf(n), cloud: ((+f[4] || 0) & DATALESS) !== 0, ino: f[5] };
}
/* Turns a stream of text chunks into records, keeping a half-received one for next time */
function recordStream(onRecords) {
  let rest = "";
  return { push(chunk) {
    const parts = (rest + chunk).split(RS); rest = parts.pop(); if (rest.length > 1e5) rest = rest.slice(-1e5);
    const out = []; for (const x of parts) { const r = parseRecord(x); if (r && !r.p.includes("//")) out.push(r); }
    if (out.length) onRecords(out);
  } };
}

const PROJECT = new Set(["package.json", "Cargo.toml", "go.mod", "pyproject.toml", "setup.py", "CMakeLists.txt", "Makefile", "pom.xml", "build.gradle", "build.gradle.kts", "composer.json", "Gemfile", "Package.swift"]);
const MAIN = ["Desktop", "Documents", "Downloads", "Movies", "Music", "Pictures", "Public", "Library", "Applications", "Sites", "iCloud Drive"];
class Index {
  constructor(home) { this.home = home; this.clear(); }
  clear() { this.map = new Map(); this.projects = new Set(); this.version = (this.version || 0) + 1; }
  /* A folder with one of these in it belongs to a coding project. The main folders and home itself never count as one. */
  mark(d) { if (d !== this.home && d.length > 1 && !(S.dirname(d) === this.home && MAIN.includes(S.basename(d))) && !/\/com~apple~CloudDocs$/.test(d) && !/^\/Volumes\/[^/]+$/.test(d)) this.projects.add(d); }
  add(r) {
    if (r.n === ".git") { this.mark(r.d); return; }
    if (PROJECT.has(r.n) || (r.t === "k" && r.n.endsWith(".xcodeproj"))) this.mark(r.d);
    if (r.n.startsWith(".") || r.n === "Icon\r") return;
    if (r.z === undefined && /[^\x00-\x7f]/.test(r.q)) { const z = S.bare(r.n); if (z !== r.q) r.z = z; }      // kept only for names with accents
    this.map.set(r.p, r);
  }
  addAll(list) { for (const r of list) this.add(r); this.version++; }
  get size() { return this.map.size; }
  get(p) { return this.map.get(p); }
  all() { return this.map.values(); }
  *files() { for (const r of this.map.values()) if (r.t === "f" || r.t === "k") yield r; }
  *folders() { for (const r of this.map.values()) if (r.t === "d") yield r; }
  remove(p) {
    const r = this.map.get(p); this.map.delete(p);
    if (!r || r.t === "d" || r.t === "k") { const pre = p + "/"; for (const k of this.map.keys()) if (k.startsWith(pre)) this.map.delete(k); }
    this.version++;
  }
  /* Takes out many at once, with everything inside them, in a single pass */
  drop(paths) {
    const out = new Set(paths), memo = new Map(), under = (d) => { if (d.length <= 1) return false; let v = memo.get(d); if (v === undefined) memo.set(d, v = out.has(d) || under(S.dirname(d))); return v; };
    for (const [k, r] of this.map) if (out.has(k) || under(r.d)) this.map.delete(k);
    for (const x of [...this.projects]) if (out.has(x) || under(S.dirname(x))) this.projects.delete(x);
    this.version++;
  }
  move(from, to) {
    const moved = [], pre = from + "/";
    const top = this.map.get(from); if (top) moved.push(top);
    if (!top || top.t === "d") for (const [k, r] of this.map) if (k.startsWith(pre)) moved.push(r);
    for (const r of moved) this.map.delete(r.p);
    for (const r of moved) {
      const p = to + r.p.slice(from.length), n = S.basename(p);
      const x = { ...r, p, n, d: S.dirname(p), q: S.fold(n), k: r.t === "d" ? "folder" : S.kindOf(n) }, z = S.bare(n); if (z !== x.q) x.z = z; else delete x.z; this.map.set(p, x);
    }
    for (const x of [...this.projects]) if (S.within(x, from)) { this.projects.delete(x); this.projects.add(to + x.slice(from.length)); }
    this.version++;
  }
  /* Macs treat "Report" and "report" as one name. This gives a path the way it's really spelt on the disk (any: files too). */
  canon(p, any) {
    if (p === this.home || p.length <= 1 || this.map.has(p) || !p.startsWith(this.home + "/")) return p;
    const up = this.canon(S.dirname(p)), n = S.basename(p), q = S.fold(n), at = S.join(up, n); if (this.map.has(at)) return at;
    for (const r of this.map.values()) if (r.q === q && r.d === up && (any || r.t === "d")) return r.p;
    return at;
  }
  inProject(p) {
    if (!this.projects.size) return false;
    if (this._pj !== this.projects.size + ":" + this.version) { this._pj = this.projects.size + ":" + this.version; this._pm = new Map(); }
    const d0 = S.dirname(p), was = this._pm.get(d0); if (was !== undefined) return was;
    let yes = false; for (let d = d0; d.length > 1 && !yes; d = S.dirname(d)) yes = this.projects.has(d);
    this._pm.set(d0, yes); return yes;
  }
  /* Totals by kind, by month and by folder, worked out once for each change */
  stats() {
    if (this._st && this._st.v === this.version) return this._st;
    const kinds = {}, folders = new Map(), months = new Map(); let bytes = 0, files = 0, cloud = 0, cloudBytes = 0;
    for (const r of this.map.values()) {
      if (r.t === "d" || r.t === "l") continue;
      files++;
      const mk = new Date(r.m); const key = mk.getFullYear() * 12 + mk.getMonth(); months.set(key, (months.get(key) || 0) + 1);
      if (r.cloud) { cloud++; cloudBytes += r.s; continue; }     // takes no room on the Mac
      bytes += r.s;
      const k = kinds[r.k] || (kinds[r.k] = { n: 0, s: 0 }); k.n++; k.s += r.s;
      for (let d = r.d; d.length > 1; d = S.dirname(d)) { folders.set(d, (folders.get(d) || 0) + r.s); if (d === this.home) break; }
    }
    return this._st = { v: this.version, kinds, folders, months, bytes, files, cloud, cloudBytes };
  }
  children() {
    if (this._ch && this._ch.v === this.version) return this._ch.m;
    const m = new Map();
    for (const r of this.map.values()) { let a = m.get(r.d); if (!a) m.set(r.d, a = []); a.push(r); }
    this._ch = { v: this.version, m }; return m;
  }
}

/* ---- Search in plain words ---- */
const KIND_WORDS = {
  image: "image images photo photos picture pictures pic pics screenshot-no", video: "video videos movie movies film films clip clips",
  audio: "audio song songs music sound sounds", pdf: "pdf pdfs", doc: "document documents doc docs word", sheet: "spreadsheet spreadsheets excel sheet sheets csv",
  slide: "presentation presentations slides powerpoint deck", drawing: "drawing drawings dwg dwgs dxf cad", archive: "zip zips archive archives",
  installer: "installer installers dmg", code: "code script scripts", folder: "folder folders directory", app: "app apps",
};
const WORD_KIND = new Map(); for (const [k, v] of Object.entries(KIND_WORDS)) for (const w of v.split(" ")) WORD_KIND.set(w, k);
const UNIT = { b: 1, kb: 1e3, k: 1e3, mb: 1e6, m: 1e6, gb: 1e9, g: 1e9, tb: 1e12 };
const SPAN = { day: 1, week: 7, month: 30.44, year: 365.25 };

function parseQuery(text, now = Date.now()) {
  let s = " " + S.fold(text).replace(/\s+/g, " ").trim() + " ";
  const q = { words: [], kinds: [], from: 0, to: 0, min: 0, max: 0, inside: "", chips: [], text: "" };
  const eat = (re, fn) => { s = s.replace(re, (...m) => { const r = fn(...m); return r === false ? m[0] : " "; }); };
  const y = new Date(now).getFullYear(), mo = new Date(now).getMonth(), d0 = S.startOfDay(now);
  const span = (a, b, label) => { q.from = a; q.to = b; q.chips.push({ type: "date", label }); };
  // exact words
  eat(/"([^"]+)"/g, (_, w) => { q.words.push(w.trim()); });
  // sizes
  eat(/ (?:bigger than|larger than|over|above|more than|>) ?(\d+(?:\.\d+)?) ?(tb|gb|mb|kb|g|m|k)(?= )/g, (_, n, u) => { q.min = n * UNIT[u]; q.chips.push({ type: "min", label: "over " + S.size(q.min) }); });
  eat(/ (?:smaller than|under|below|less than|<) ?(\d+(?:\.\d+)?) ?(tb|gb|mb|kb|g|m|k)(?= )/g, (_, n, u) => { q.max = n * UNIT[u]; q.chips.push({ type: "max", label: "under " + S.size(q.max) }); });
  // dates
  eat(/ (?:older than|not touched (?:in|for)|before) (\d+|a|an) (day|week|month|year)s?(?: ago)?(?= )/g, (_, n, u) => { n = +n || 1; span(0, now - n * SPAN[u] * S.DAY, `older than ${S.plural(n, u)}`); });
  eat(/ (?:in the last|in the past|newer than|past|last) (\d+) (day|week|month|year)s?(?= )/g, (_, n, u) => { span(now - n * SPAN[u] * S.DAY, 0, `last ${S.plural(+n, u)}`); });
  eat(/ today(?= )/g, () => span(d0, 0, "today"));
  eat(/ yesterday(?= )/g, () => span(S.startOfDay(d0 - S.DAY / 2), d0, "yesterday"));
  const dow = (new Date(now).getDay() + 6) % 7, wk = S.startOfDay(d0 - dow * S.DAY + S.DAY / 2);
  eat(/ (?:from )?this week(?= )/g, () => span(wk, 0, "this week"));
  eat(/ (?:from )?last week(?= )/g, () => span(S.startOfDay(wk - 6.5 * S.DAY), wk, "last week"));
  eat(/ (?:from )?this month(?= )/g, () => span(+new Date(y, mo, 1), 0, "this month"));
  eat(/ (?:from )?last month(?= )/g, () => span(+new Date(y, mo - 1, 1), +new Date(y, mo, 1), "last month"));
  eat(/ (?:from )?this year(?= )/g, () => span(+new Date(y, 0, 1), 0, "this year"));
  eat(/ (?:from )?last year(?= )/g, () => span(+new Date(y - 1, 0, 1), +new Date(y, 0, 1), "last year"));
  S.MONTHS.forEach((name, i) => {
    const m = name.toLowerCase(), pat = name.length > 4 ? `${m}|${m.slice(0, 3)}` : m;
    // "may" and "march" are ordinary words too, so these need "in", "from" or a year
    eat(new RegExp(` (?:(in|from) )?(?:${pat})(?: (20\\d\\d))?(?= )`, "g"), (_, pre, yr) => {
      if (!pre && !yr) return false;
      const yy = +yr || (i > mo ? y - 1 : y); span(+new Date(yy, i, 1), +new Date(yy, i + 1, 1), `${name} ${yy}`);
    });
  });
  eat(/ (?:from|in) (20\d\d)(?= )/g, (_, yr) => span(+new Date(+yr, 0, 1), +new Date(+yr + 1, 0, 1), yr));
  // places
  eat(/ (?:in|on|inside|from) (?:my |the )?(downloads|desktop|documents|pictures|movies|music)(?= )/g, (_, p) => { q.inside = p[0].toUpperCase() + p.slice(1); q.chips.push({ type: "in", label: "in " + q.inside }); });
  // kinds
  const words = s.trim().split(" ").filter(Boolean), plain = q.words.length === 0 && !q.chips.length;
  for (const w of words) {
    const k = WORD_KIND.get(w);
    if (k && !q.kinds.includes(k)) { q.kinds.push(k); q.chips.push({ type: "kind", kind: k, label: k === "folder" ? "Folders" : S.KINDS[k].label }); }
    else if (!k) q.words.push(w);
  }
  // "show me my invoices": the asking words can go. "show reel": they stay, because they could be the name.
  const ASK = /^(?:all|show|find|me|my|files?|the|every)$/, say = q.words.map(S.bare), lead = /^(?:show me|find me|find my|show my|find all|show all|all my|find the|my)(?: |$)/.test(say.join(" "));
  if (lead || q.chips.length) { const rest = q.words.filter((x, i) => x.includes(" ") || !ASK.test(say[i])); if (rest.length || q.chips.length) q.words = rest; }
  q.text = q.words.join(" "); if (plain && !lead && !q.chips.length) q.name = q.text;
  q.empty = !q.words.length && !q.kinds.length && !q.from && !q.to && !q.min && !q.max && !q.inside;
  return q;
}
/* only: a set of files to choose from, for searches inside files. The words are left to macOS then, but every other choice still counts. */
function search(index, q, limit = 2000, opts = {}) {
  if (q.empty) return { hits: [], total: 0 };
  const hits = [], inside = q.inside ? S.join(index.home, q.inside) : "", ks = q.kinds.length ? new Set(q.kinds) : null;
  const words = q.words.map((w) => S.bare(w).replace(/\//g, ":")), whole = words.join(" "), dirs = new Map(), base = index.home.length + 1, only = opts.only;
  const folder = (d) => { let v = dirs.get(d); if (v === undefined) dirs.set(d, v = S.bare(S.within(d, index.home) ? d.slice(base) : d.replace(/^\/Volumes\//, ""))); return v; };
  for (const r of only || index.all()) {
    if (ks && !ks.has(r.k)) continue;
    if (q.min && r.s < q.min || q.max && (r.s > q.max || r.t !== "f")) continue;
    if (q.from && r.m < q.from || q.to && r.m >= q.to) continue;
    if ((q.from || q.to) && r.t === "d" && !(ks && ks.has("folder"))) continue;
    if (inside && !S.within(r.d, inside)) continue;
    let sc = 0, ok = true, named = !words.length || !!ks || !!only; const name = r.z || r.q;
    for (const w of only ? [] : words) {
      const i = name.indexOf(w);
      if (i >= 0) { named = true; sc += i === 0 ? 6 : /[^a-z0-9]/.test(name[i - 1]) ? 4 : 1; }
      else if (folder(r.d).includes(w)) sc += 0.5;         // the word can be in the name of a folder it's in
      else { ok = false; break; }
    }
    if (!ok || !named) continue;
    if (whole && (name === whole || S.bare(S.stemOf(r.n)) === whole)) sc += 20; else if (whole && words.length > 1 && name.includes(whole)) sc += 10;
    if (r.t === "d" && words.length) sc += 1;
    hits.push([sc - r.q.length / 400, r]);
  }
  const total = hits.length;
  hits.sort((a, b) => words.length ? b[0] - a[0] || b[1].m - a[1].m : q.min ? b[1].s - a[1].s : b[1].m - a[1].m);
  return { hits: hits.slice(0, limit).map((h) => h[1]), total };
}
/* Folders by name, for "Move to…". Each typed letter group has to appear, in order, in the path. */
function findFolders(index, text, limit = 40) {
  const t = S.bare(text).trim(), parts = t.split(/[\s/]+/).filter(Boolean), out = [];
  for (const r of index.folders()) {
    if (index.inProject(r.p)) continue;
    const rel = S.bare(S.within(r.p, index.home) ? r.p.slice(index.home.length + 1) : r.p.slice(9)); let at = 0, sc = 0;
    for (const w of parts) { const i = rel.indexOf(w, at); if (i < 0) { at = -1; break; } sc += i === 0 || /[/ _-]/.test(rel[i - 1]) ? 3 : 1; at = i + w.length; }
    if (at < 0) continue;
    const own = r.z || r.q; if (parts.length && own.startsWith(parts[parts.length - 1])) sc += 5;
    if (own === t) sc += 8;
    out.push([sc - rel.split("/").length * 0.6 - rel.length / 500, r]);
  }
  return out.sort((a, b) => b[0] - a[0] || a[1].p.localeCompare(b[1].p)).slice(0, limit).map((x) => x[1]);
}

/* ---- What Stow may touch ----
   Only things inside the home folder or on another drive; never the Library, apps, hidden files or the main folders themselves. */
function mayTouch(p, home, asTarget = false) {
  if (typeof p !== "string" || !p.startsWith("/") || p.includes("\0") || p.split("/").some((x) => x === ".." || x === ".") || p.includes("//")) return "That isn't a proper location.";
  const cloud = home + "/Library/Mobile Documents/com~apple~CloudDocs";
  const inCloud = S.within(p, cloud), inHome = S.within(p, home), vol = /^\/Volumes\/[^/]+/.exec(p);
  if (!inHome && !vol) return "Stow only works inside your home folder and on other drives.";
  if (inHome && !inCloud && S.fold(p.slice(home.length + 1).split("/")[0]) === "library") return "Your Library belongs to macOS and your apps, so Stow leaves it alone.";
  const root = inCloud ? cloud : inHome ? home : vol[0], rel = p.slice(root.length + 1);
  if (rel.split("/").some((x) => x.startsWith("."))) return "Hidden files are left alone.";
  if (asTarget) return "";
  if (!rel) return "That's a whole drive or your home folder.";
  if (root === home && MAIN.some((m) => S.fold(m) === S.fold(rel))) return `${rel} is one of your Mac's main folders, so it stays put.`;
  return "";
}

/* Your own places: the main folders, iCloud Drive and other drives. Anything else loose in the home folder usually belongs to an app or a tool. */
const YOURS = ["Desktop", "Documents", "Downloads", "Movies", "Music", "Pictures"];
function yours(p, home) { if (!S.within(p, home)) return p.startsWith("/Volumes/"); const rel = p.slice(home.length + 1); return YOURS.includes(rel.split("/")[0]) || rel.startsWith("Library/Mobile Documents/com~apple~CloudDocs/"); }

Object.assign(S, { yours, US, RS, parseRecord, recordStream, Index, parseQuery, search, findFolders, mayTouch, MAIN });
})();
