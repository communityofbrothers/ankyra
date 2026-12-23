/* Stow: everything that changes a file goes through here. Each step is checked, recorded and, where possible, can be undone. */
(() => {
const S = globalThis.Stow;
const say = (e) => {
  const m = String(e && e.message || e);
  if (/^ENOENT/.test(m)) return "It isn't there any more.";
  if (/^(EACCES|EPERM)/.test(m)) return "macOS didn't allow it.";
  if (/^ENOSPC/.test(m)) return "The drive is full.";
  if (/^EROFS/.test(m)) return "That drive can only be read.";
  return m.replace(/^[A-Z]{3,}: /, "");
};
class Ops {
  constructor(store) { this.st = store; }            // store: {be, index, history, changed()}
  get be() { return this.st.be; }
  /* A name nothing else in the folder is using, so nothing is ever replaced */
  async free(dir, name, self = "") {
    for (let i = 1; i < 1000; i++) {
      const p = S.join(dir, i === 1 ? name : S.numbered(name, i));
      if (self && S.fold(p) === S.fold(self)) return p;
      if (!await this.be.exists(p)) return p;
    }
    throw new Error("There are too many files with that name.");
  }
  record(kind, label, items) {
    if (!items.length) return null;
    const h = { id: Date.now() + "-" + Math.random().toString(36).slice(2, 7), at: Date.now(), kind, label, items };
    this.st.history.unshift(h); this.st.history.length = Math.min(this.st.history.length, 300); this.st.changed(); return h;
  }
  /* jobs: [{from, dir}] -> moves each into its folder, making the folder if needed */
  async move(jobs, label, onStep) {
    const done = [], failed = [], made = new Set(), real = new Map();
    for (const [i, { from, dir }] of jobs.entries()) {
      const j = { from: this.st.index.canon(from, true), dir: real.get(dir) || dir };
      try {
        const bad = S.mayTouch(j.from, this.be.home) || S.mayTouch(j.dir, this.be.home, true);
        if (bad) throw new Error(bad);
        if (!real.has(dir)) real.set(dir, j.dir = this.st.index.canon(dir));
        if (S.within(S.fold(j.dir), S.fold(j.from))) throw new Error("A folder can't go inside itself.");
        if (S.dirname(j.from) === j.dir) continue;
        if (!made.has(j.dir)) { const fresh = !await this.be.exists(j.dir); await this.be.mkdir(j.dir); made.add(j.dir); if (fresh) this.addFolders(j.dir); }
        const to = await this.free(j.dir, S.basename(j.from));
        await this.be.move(j.from, to); this.st.index.move(j.from, to); done.push({ from: j.from, to });
      } catch (e) { failed.push({ p: j.from, why: say(e) }); }
      onStep && onStep(i + 1, jobs.length);
    }
    return { done, failed, entry: this.record("move", label || `Moved ${S.plural(done.length, "item")}`, done) };
  }
  addFolders(dir) {
    const now = Date.now();
    for (let d = dir; d.length > this.be.home.length && !this.st.index.get(d); d = S.dirname(d)) {
      if (S.mayTouch(d, this.be.home, true) || /^\/Volumes\/[^/]+$/.test(d)) break;
      this.st.index.add({ p: d, d: S.dirname(d), n: S.basename(d), q: S.fold(S.basename(d)), s: 0, m: now, b: now, t: "d", k: "folder", cloud: false, ino: "" });
    }
    this.st.index.version++;
  }
  async rename(p, name) {
    p = this.st.index.canon(p, true); const n = S.cleanName(name), bad = S.mayTouch(p, this.be.home);
    if (bad) throw new Error(bad);
    if (!n) throw new Error("That name can't be used.");
    if (n === S.basename(p)) return null;
    const to = S.join(S.dirname(p), n), caseOnly = S.fold(to) === S.fold(p);
    if (!caseOnly && await this.be.exists(to)) throw new Error(`There's already something called “${n}” here.`);
    try {
      if (caseOnly) { const mid = await this.free(S.dirname(p), n + " (renaming)"); await this.be.move(p, mid); await this.be.move(mid, to); }
      else await this.be.move(p, to);
    } catch (e) { throw new Error(say(e)); }
    this.st.index.move(p, to);
    return this.record("rename", `Renamed “${S.basename(p)}” to “${n}”`, [{ from: p, to }]);
  }
  async folder(dir, name) {
    const n = S.cleanName(name); if (!n) throw new Error("That name can't be used.");
    const p = S.join(dir, n), bad = S.mayTouch(p, this.be.home, true); if (bad) throw new Error(bad);
    if (await this.be.exists(p)) throw new Error(`There's already something called “${n}” here.`);
    try { await this.be.mkdir(p); } catch (e) { throw new Error(say(e)); }
    this.addFolders(p); return p;
  }
  /* items: [{p, twin?}]. With a twin, both files are compared byte for byte first and the twin has to stay. */
  async bin(items, label, onStep) {
    const done = [], failed = [], gone = new Set(items.map((x) => x.p)), sizes = new Map(); let bytes = 0;
    for (const x of items) { const r = this.st.index.get(x.p); if (r) sizes.set(x.p, r.t === "d" ? this.st.index.stats().folders.get(x.p) || 0 : r.s); }   // worked out once, up front
    for (const [i, x] of items.entries()) {
      try {
        const bad = S.mayTouch(x.p, this.be.home); if (bad) throw new Error(bad);
        if (x.twin !== undefined) {
          if (!x.twin || S.fold(x.twin) === S.fold(x.p) || gone.has(x.twin)) throw new Error("Stow always keeps one copy, so this one stayed.");
          if (!await this.be.same(x.twin, x.p)) throw new Error("It no longer matches the copy you're keeping, so it stayed.");
        }
        if (x.empty && !(await this.be.reallyEmpty([x.p])).has(x.p)) throw new Error("It isn't empty any more, so it stayed.");
        const s = sizes.get(x.p) || 0;
        const at = await this.be.bin(x.p); this.st.index.remove(x.p); bytes += s; done.push({ from: x.p, s, ...(at && at.id ? { id: at.id } : {}) });
      } catch (e) { failed.push({ p: x.p, why: say(e) }); }
      onStep && onStep(i + 1, items.length);
    }
    return { done, failed, bytes, entry: this.record("bin", label || `Moved ${S.plural(done.length, "item")} to the Bin`, done) };
  }
  /* Takes things back out of the Bin. Each one is known by its identity on the disk, so two files with one name can't be mixed up. */
  async unbin(h) {
    const done = [], failed = []; if (!this.be.own || h.undone) return { done, failed }; const b = await this.be.binned(); if (b.locked) return { done, failed, locked: true };
    const ids = new Map(b.items.map((x) => [x.id, x])), froms = new Map(b.items.filter((x) => x.from).map((x) => [x.from, x]));
    for (const x of h.items) if (!x.back) try { const at = (x.id && ids.get(x.id)) || (!x.id && froms.get(x.from)); if (!at) throw new Error("It isn't in the Bin any more."); x.back = await this.be.restore(at.p, x.from); done.push(x); } catch (e) { failed.push({ p: x.from, why: say(e) }); }
    if (h.items.every((x) => x.back)) h.undone = true; this.st.changed(); return { done, failed };
  }
  /* Puts moved and renamed things back. A file that has since changed place, or whose old spot is taken, is left alone. */
  async undo(h) {
    if (h.kind === "bin") return this.unbin(h); if (h.kind === "install" || h.kind === "copy" || h.undone) return { done: [], failed: [] };
    const done = [], failed = [];
    for (const x of [...h.items].reverse()) {
      try {
        const now = this.st.index.canon(x.to, true);
        if (!await this.be.exists(now)) throw new Error("It isn't where Stow put it any more.");
        if (S.fold(x.from) !== S.fold(x.to) && await this.be.exists(x.from)) throw new Error("Something else is in its old place now.");
        const bad = S.mayTouch(now, this.be.home) || S.mayTouch(x.from, this.be.home); if (bad) throw new Error(bad);
        const up = this.st.index.canon(S.dirname(x.from)), back = S.join(up, S.basename(x.from)); if (!await this.be.exists(up)) { await this.be.mkdir(up); this.addFolders(up); }
        await this.be.move(now, back); this.st.index.move(now, back); done.push(x);
      } catch (e) { failed.push({ p: x.to, why: say(e) }); }
    }
    if (done.length) h.undone = true;
    this.st.changed(); return { done, failed };
  }
}
S.Ops = Ops; S.sayError = say;
})();
