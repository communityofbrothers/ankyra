/* Stow: talks to the Mac. Every command is fixed text with its full address, so nothing
   else on the Mac can stand in for it; file names only ever travel as separate arguments. */
(() => {
const S = globalThis.Stow;
const Q = (arr) => arr.map((x) => `-name '*.${x}'`).join(" -o "), D = S.DEV_DIRS.map((x) => `-name ${x}`).join(" -o ");

/* $1 home, $2 stat format, $3 where to keep a copy, rest: folders to read */
const SCAN = `H="$1"; F="$2"; C="$3"; shift 3
/usr/bin/find -x "$@" -mindepth 1 \\( -path "$H/Library" -o \\( -name '.*' ! -name .git \\) \\) -prune -o \\( -type d \\( -name .git -o ${D} -o ${Q(S.PACKAGES)} \\) \\) -prune -print0 -o -print0 2>/dev/null | /usr/bin/xargs -0 -n 1000 /usr/bin/stat -n -f "$F" 2>/dev/null | /usr/bin/tee "$C.tmp"
/bin/mv -f "$C.tmp" "$C"`;
const LIST = `cd "$1" || exit 3
/usr/bin/find -x "$1" -mindepth 1 -maxdepth 1 -print0 | /usr/bin/xargs -0 /usr/bin/stat -n -f "$2" 2>/dev/null; exit 0`;
/* The same for several folders at once. $1 stat format, rest: folders */
const MANY = `F="$1"; shift
/usr/bin/find -x "$@" -mindepth 1 -maxdepth 1 -print0 2>/dev/null | /usr/bin/xargs -0 /usr/bin/stat -n -f "$F" 2>/dev/null; exit 0`;
/* Prints a folder's name only if nothing but folders and .DS_Store is anywhere inside. Any error counts as "not empty". */
const EMPTY = `for d; do if [ -z "$(/usr/bin/find "$d" ! -type d ! -name .DS_Store ! -name .localized 2>&1 | /usr/bin/head -n 1)" ]; then printf '%s\\0' "$d"; fi; done`;

const FMT = (flags) => ["%HT", "%z", "%m", "%B", flags, "%d:%i", "%N"].join(S.US) + S.RS;

class Mac {
  constructor(desktop) { this.demo = false; this.d = desktop; this.thumbs = new Map(); this.busy = Promise.resolve(); }
  /* Runs a program; onOut gets its text as it arrives. Resolves {code, err}. */
  run(cmd, args, { onOut, signal } = {}) {
    return new Promise((ok, no) => {
      let err = "", out = "", done = false;
      const p = this.d.childProcess.spawn(cmd, args);
      const end = (f, v) => { if (!done) { done = true; f(v); } };
      p.stdout.on("data", (c) => (onOut ? onOut(c) : (out += c)));
      p.stderr.on("data", (c) => { if (err.length < 4000) err += c; });
      p.on("error", (e) => end(no, e));
      p.on("close", (code) => end(ok, { code, out, err }));
      if (signal) signal.addEventListener("abort", () => { Promise.resolve(p.kill()).catch(() => {}); end(no, new DOMException("Stopped", "AbortError")); }, { once: true });
    });
  }
  async start() {
    const i = await this.d.os.info();
    this.home = i.homedir.replace(/\/$/, ""); this.version = i.version || ""; this.release = +String(i.release || "").split(".")[0] || 0; this.dir = this.home + "/Library/Application Support/Stow"; this.tmp = this.dir + "/Previews";
    await this.d.fs.mkdir(this.tmp, { recursive: true });
    this.fmt = FMT("%f");
    const t = await this.run("/usr/bin/stat", ["-n", "-f", this.fmt, this.home]);   // does this Mac know every field?
    if (!S.parseRecord(t.out.split(S.RS)[0])) this.fmt = FMT("0");
    const cloud = this.home + "/Library/Mobile Documents/com~apple~CloudDocs";
    this.cloud = await this.d.fs.exists(cloud).catch(() => false) ? cloud : "";
  }
  async drives() {
    const out = [];
    for (const e of await this.d.fs.readdir("/Volumes").catch(() => [])) if (e.isDirectory && !e.isSymbolicLink && !e.name.startsWith(".")) out.push({ name: e.name, p: "/Volumes/" + e.name });
    return out;
  }
  async disk() {
    const { out } = await this.run("/bin/df", ["-k", "-P", this.home]);
    const f = out.trim().split("\n").pop().split(/\s+/), total = f[1] * 1024, free = f[3] * 1024;
    return total > 0 ? { total, free } : null;
  }
  async cached(onRecords) { const s = S.recordStream(onRecords); const r = await this.run("/bin/cat", [this.dir + "/index"], { onOut: s.push }); return r.code === 0; }
  async scan(roots, onRecords, signal) {
    const s = S.recordStream(onRecords);
    await this.run("/bin/sh", ["-c", SCAN, "stow", this.home, this.fmt, this.dir + "/index", ...roots], { onOut: s.push, signal });
  }
  async list(dir) {
    const out = [], s = S.recordStream((r) => out.push(...r));
    const r = await this.run("/bin/sh", ["-c", LIST, "stow", dir, this.fmt], { onOut: s.push });
    if (/not permitted|denied/i.test(r.err) && !out.length) throw new Error("macOS hasn't given access to this folder. You can allow it in System Settings, under Privacy & Security, Files & Folders.");
    if (r.code === 3) throw new Error("This folder can't be opened. It may have been moved.");
    return out;
  }
  async listMany(dirs) { const out = new Map(), s = S.recordStream((a) => a.forEach((r) => { let l = out.get(r.d); if (!l) out.set(r.d, l = []); l.push(r); })); await this.run("/bin/sh", ["-c", MANY, "stow", this.fmt, ...dirs], { onOut: s.push }); return out; }
  /* Everything inside some new folders. It keeps its copy under another name, so the main list isn't touched. */
  async scanPart(dirs, onRecords) { const s = S.recordStream(onRecords); await this.run("/bin/sh", ["-c", SCAN, "stow", this.home, this.fmt, this.dir + "/part", ...dirs], { onOut: s.push }); }
  async sizes(paths) {
    const m = new Map();
    for (let i = 0; i < paths.length; i += 100) {
      const { out } = await this.run("/usr/bin/du", ["-sk", ...paths.slice(i, i + 100)]);
      for (const l of out.split("\n")) { const k = l.indexOf("\t"); if (k > 0) m.set(l.slice(k + 1), l.slice(0, k) * 1024); }
    }
    return m;
  }
  exists(p) { return this.d.fs.lstat(p).then(() => true, (e) => { if (/^ENOENT|^ENOTDIR/.test(e.message)) return false; throw e; }); }
  mkdir(p) { return this.d.fs.mkdir(p, { recursive: true }); }
  /* The caller has already checked that nothing is at "to". mv -n never replaces a file, so it is used across drives. */
  async move(from, to) {
    try { await this.d.fs.rename(from, to); }
    catch (e) {
      if (!/EXDEV/.test(e.message)) throw e;
      const r = await this.run("/bin/mv", ["-n", from, to]);
      if (r.code !== 0 || await this.exists(from)) throw new Error("It couldn't be moved to that drive.");
    }
  }
  bin(p) { return this.d.shell.trashItem(p); }
  /* ---- Only in Stow's own app ---- */
  get own() { return !!this.d.archive; }
  async unpack(p, pass, signal) { const id = "u" + Date.now().toString(36) + Math.random().toString(36).slice(2, 6), off = () => this.d.archive.stop(id); signal.addEventListener("abort", off, { once: true }); return this.d.archive.open(id, p, pass); }
  mount(p) { return this.d.disks.open(p); }
  eject(p) { return this.d.disks.eject(p); }
  apps() { return this.own ? this.d.disks.apps().then((a) => a.map((x) => x.name)) : Promise.resolve(null); }
  install(p, yes) { return this.d.disks.install(p, yes); }
  binned() { return this.d.bin.list(); }
  restore(p, to) { return this.d.bin.restore(p, to); }
  viewer() { return this.d.viewer.state(); }
  setViewer(what, on) { return this.d.viewer.set(what, on); }
  watch(more) { return this.d.live.start(more); }
  came() { return this.d.came.take(); }
  real(p) { return this.d.fs.real(p); }
  copy(p, dir) { return this.d.fs.copy(p, dir); }
  pane(w) { return this.d.app.settings(w); }
  reopen() { return this.d.app.reopen(); }
  async openIn(id, p) { const r = await this.run("/usr/bin/open", ["-b", id, p]); if (r.code) throw new Error("macOS couldn't open it either."); }
  async open(p) { const r = await this.run("/usr/bin/open", [p]); if (r.code) throw new Error("No app on this Mac opens that file."); }
  openBin() { return this.run("/usr/bin/open", [this.home + "/.Trash"]); }
  /* Once Stow is the default, asking macOS to show a file would only come back here, so Finder is asked by name */
  async reveal(p) { if (this.own && (await this.viewer().catch(() => ({}))).show) return this.openIn("com.apple.finder", S.dirname(p)); return this.run("/usr/bin/open", ["-R", p]); }
  look(p) { if (this.looking) this.looking.abort(); this.looking = new AbortController(); this.run("/usr/bin/qlmanage", ["-p", p], { signal: this.looking.signal, onOut() {} }).catch(() => {}); }
  /* A picture of a file, made by macOS itself, so PDFs, videos and drawings with previews work too */
  thumb(r) {
    if (r.cloud || r.t !== "f") return Promise.resolve(null);
    const key = r.p + "|" + r.m;
    if (!this.thumbs.has(key)) {
      const job = this.busy.then(async () => {
        const dir = this.tmp + "/" + (this.n = (this.n || 0) + 1) + "-" + Date.now().toString(36);
        await this.d.fs.mkdir(dir, { recursive: true });
        try {
          await Promise.race([this.run("/usr/bin/qlmanage", ["-t", "-s", "640", "-o", dir, r.p]), new Promise((ok) => setTimeout(ok, 6000))]);
          const f = (await this.d.fs.readdir(dir)).find((e) => e.name.endsWith(".png"));
          return f ? "data:image/png;base64," + await this.d.fs.readFile(dir + "/" + f.name, "base64") : null;
        } finally { this.d.fs.rm(dir, { recursive: true, force: true }).catch(() => {}); }
      }).catch(() => null);
      this.busy = job; this.thumbs.set(key, job);
      if (this.thumbs.size > 150) this.thumbs.delete(this.thumbs.keys().next().value);
    }
    return this.thumbs.get(key);
  }
  /* Fingerprints. Batches of up to 64 files or 400 MB, two at a time. */
  async hash(files, onHash, signal) {
    const batches = []; let b = [], n = 0;
    for (const r of files) { if (b.length && (b.length >= 64 || n + r.s > 4e8)) { batches.push(b); b = []; n = 0; } b.push(r); n += r.s; }
    if (b.length) batches.push(b);
    const work = async () => {
      for (let x; (x = batches.shift());) {
        if (signal.aborted) return;
        const want = new Map(x.map((r) => [r.p, r])); let rest = "";
        const line = (l) => { const m = /^([0-9a-f]{32}) (.*)$/.exec(l), r = m && want.get(m[2]); if (r) { want.delete(r.p); onHash(r, m[1]); } };
        await this.run("/sbin/md5", ["-r", ...x.map((r) => r.p)], { signal, onOut(c) { const a = (rest + c).split("\n"); rest = a.pop(); a.forEach(line); } });
        if (rest) line(rest);
        // Some versions of md5 respell odd characters in names, so anything left over is asked about on its own
        for (const r of want.values()) {
          if (signal.aborted) return;
          const { out } = await this.run("/sbin/md5", ["-q", r.p], { signal }), m = /^[0-9a-f]{32}(?=\s*$)/.exec(out);
          onHash(r, m ? m[0] : "");   // "" means it couldn't be read, so it's never treated as a duplicate
        }
      }
    };
    await Promise.all([work(), work()]);
  }
  async same(a, b) { return (await this.run("/usr/bin/cmp", ["-s", a, b])).code === 0; }
  async reallyEmpty(dirs) {
    let out = ""; if (dirs.length) await this.run("/bin/sh", ["-c", EMPTY, "stow", ...dirs], { onOut: (c) => (out += c) });
    return new Set(out.split("\0").filter(Boolean));
  }
  async contents(text) {
    let out = ""; const t = text.replace(/^[-\s]+/, ""); if (!t) return [];
    await this.run("/usr/bin/mdfind", ["-0", "-onlyin", this.home, t], { onOut: (c) => (out += c) });
    return out.split("\0").filter(Boolean);
  }
  async load() { try { return JSON.parse(await this.d.fs.readFile(this.dir + "/stow.json", "utf8")); } catch { return null; } }
  save(o) { const t = JSON.stringify(o); this.saving = (this.saving || Promise.resolve()).then(() => this.d.fs.writeFile(this.dir + "/stow.json", t)).catch(() => {}); return this.saving; }
}
S.Mac = Mac; S.SCRIPTS = { SCAN, LIST, MANY, EMPTY };
})();
