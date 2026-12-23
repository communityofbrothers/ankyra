/* Stow: everything that changes a file goes through here. Each step is checked, recorded and, where possible, can be undone. */
(() => {
const S = globalThis.Stow;
const say = (e) => {
  const m = String(e && e.message || e);
  if (/^ENOENT/.test(m)) return "It isn't there any more.";
  if (/^(EACCES|EPERM)/.test(m)) return /: (Your Library|Hidden files|Stow only|That's|.* is one of your)/.test(m) ? m.replace(/^[A-Z]+: /, "") : "macOS didn't allow it.";
  if (/^ENOSPC/.test(m)) return "The drive is full.";
  if (/^EROFS/.test(m)) return "That drive can only be read.";
  return m.replace(/^[A-Z]{3,}: /, "");
};
/* Is this still the thing Stow put there? The first part is its number on the disk, the second is when it was made, and that one decides whenever both are known. */
const same = (a, b) => { if (!a || !b) return true; const [x, y] = [String(a).split(":"), String(b).split(":")], known = (v) => !!v && v !== "0"; return known(x[1]) && known(y[1]) ? x[1] === y[1] : x[0] === y[0]; };
const newJob = () => Date.now().toString(36) + "-" + Math.random().toString(36).slice(2, 8);
class Ops {
  constructor(store) { this.st = store; }            // store: {be, index, history, changed()}
  get be() { return this.st.be; }
  /* A name nothing else in the folder is using, so nothing is ever replaced */
  async free(dir, name, self = "", folder = false) {
    for (let i = 1; i < 1000; i++) {
      const p = S.join(dir, i === 1 ? name : S.numbered(name, i, folder));
      if (self && S.fold(p) === S.fold(self)) return p;
      if (!await this.be.exists(p)) return p;
    }
    throw new Error("There are too many files with that name.");
  }
  /* A job is in History from its very first change, and each change is added as it happens. In Stow's own app a small log on the disk is kept too,
     in case Stow stops halfway; it's cleared once History is safely saved. */
  async open(kind, label) { const j = { id: newJob(), kind, label, at: Date.now(), h: null }; if (this.be.begin) await this.be.begin(j.id, kind, label); if (this.st.opened) this.st.opened(j); return j; }
  add(j, item) {
    if (!j.h) { j.h = { id: j.id, at: j.at, kind: j.kind, label: j.label, items: [] }; const H = this.st.history; H.unshift(j.h); if (H.length > S.KEEP) H.length = S.KEEP; } j.h.items.push(item); j.h.till = Date.now(); return j.h;
  }
  async close(j, label) { if (j.h && label) j.h.label = label; if (this.st.closed) this.st.closed(j); const ok = await this.save(); if (ok !== false && this.be.finish) await this.be.finish(j.id); return j.h; }
  /* During a long undo, at most about once a second. The log on the disk covers the moments between. */
  soon() { if (Date.now() - (this.savedAt || 0) < 800) return; this.savedAt = Date.now(); return this.save(); }
  save() { return Promise.resolve(this.st.changed()).then((v) => v !== false, () => false); }
  record(kind, label, items) {
    if (!items.length) return null;
    const h = { id: newJob(), at: Date.now(), kind, label, items }; this.st.history.unshift(h); this.st.history.length = Math.min(this.st.history.length, S.KEEP); this.save(); return h;
  }
  /* A folder has a new address, so anything that points to it, or to something inside it, follows */
  follow(from, to) { this.st.index.move(from, to); if (this.st.moved) this.st.moved(from, to); }
  /* jobs: [{from, dir}] -> moves each into its folder, making the folder if needed */
  async move(jobs, label, onStep, signal) {
    const done = [], failed = [], made = new Set(), real = new Map(), job = await this.open("move", label || "Moved"); let stopped = false;
    for (const [i, { from, dir }] of jobs.entries()) {
      if (signal && signal.aborted) { stopped = true; break; }
      const j = { from: this.st.index.canon(from, true), dir: real.get(dir) || dir };
      try {
        const bad = S.mayTouch(j.from, this.be.home) || S.mayTouch(j.dir, this.be.home, true);
        if (bad) throw new Error(bad);
        if (!real.has(dir)) real.set(dir, j.dir = this.st.index.canon(dir));
        if (S.within(S.fold(j.dir), S.fold(j.from))) throw new Error("A folder can't go inside itself.");
        if (S.dirname(j.from) === j.dir) continue;
        if (!made.has(j.dir)) { const fresh = !await this.be.exists(j.dir); await this.be.mkdir(j.dir); made.add(j.dir); if (fresh) this.addFolders(j.dir); }
        const r0 = this.st.index.get(j.from), folder = !!r0 && r0.t === "d"; let to, r;
        for (let k = 0; ; k++) { to = await this.free(j.dir, S.basename(j.from), "", folder); try { r = await this.be.move(j.from, to, job.id); break; } catch (e) { if (k > 20 || !/^TAKEN/.test(e.message)) throw e; } }      // somebody took the name a moment ago, so try the next one
        const item = { from: j.from, to, ...(r && r.id ? { id: r.id } : {}), ...(r && r.across ? { across: true } : {}) };
        if (r && r.kept) { failed.push({ p: j.from, why: `It was copied to ${S.basename(j.dir)}, but the original is still here. ${r.kept}`, copied: true }); item.kept = true; } else this.follow(j.from, to);
        done.push(item); this.add(job, item);
      } catch (e) { if (/^STOPPED/.test(e.message)) { stopped = true; break; } failed.push({ p: j.from, why: say(e) }); }
      onStep && onStep(i + 1, jobs.length);
    }
    return { done, failed, stopped, entry: await this.close(job, label && done.length === jobs.length ? label : `${/^Sorted/.test(label || "") ? "Sorted" : "Moved"} ${S.plural(done.length, "item")}`) };
  }
  addFolders(dir) {
    const now = Date.now();
    for (let d = dir; d.length > this.be.home.length && !this.st.index.get(d); d = S.dirname(d)) {
      if (S.mayTouch(d, this.be.home, true) || /^\/Volumes\/[^/]+$/.test(d)) break;
      this.st.index.add({ p: d, d: S.dirname(d), n: S.basename(d), q: S.fold(S.basename(d)), s: 0, m: now, b: now, t: "d", k: "folder", cloud: false, ino: "" });
    }
    this.st.index.version++;
  }
  /* One step, straight to the new name. If only the capitals change, the Mac's side checks that both names really are this same file. */
  async rename(p, name) {
    p = this.st.index.canon(p, true); const n = S.cleanName(name), bad = S.mayTouch(p, this.be.home);
    if (bad) throw new Error(bad);
    if (!n) throw new Error("That name can't be used.");
    if (n === S.basename(p)) return null;
    const to = S.join(S.dirname(p), n), caseOnly = S.fold(to) === S.fold(p), taken = `There's already something called “${S.show(n)}” here.`;
    if (await this.be.exists(to)) { if (!caseOnly) throw new Error(taken); if (this.be.sameItem && !await this.be.sameItem(p, to)) throw new Error(taken); if (!this.be.sameItem && !this.be.demo) throw new Error(taken); }
    const job = await this.open("rename", `Renamed “${S.show(S.basename(p))}” to “${S.show(n)}”`);
    try { const r = await this.be.move(p, to, job.id); this.follow(p, to); this.add(job, { from: p, to, ...(r && r.id ? { id: r.id } : {}) }); } catch (e) { await this.close(job); throw new Error(/^TAKEN/.test(e.message) ? taken : say(e)); }
    return this.close(job);
  }
  async folder(dir, name) {
    const n = S.cleanName(name); if (!n) throw new Error("That name can't be used.");
    const p = S.join(dir, n), bad = S.mayTouch(p, this.be.home, true); if (bad) throw new Error(bad);
    if (await this.be.exists(p)) throw new Error(`There's already something called “${S.show(n)}” here.`);
    try { await this.be.mkdir(p); } catch (e) { throw new Error(say(e)); }
    this.addFolders(p); return p;
  }
  /* items: [{p, twin?, near?, empty?}]. With a twin, both files are compared byte for byte first and the twin has to stay. */
  async bin(items, label, onStep, signal) {
    const done = [], failed = [], gone = new Set(items.map((x) => x.p)), sizes = new Map(), job = await this.open("bin", label || "Moved to the Bin"); let bytes = 0, stopped = false;
    for (const x of items) { const r = this.st.index.get(x.p); if (r) sizes.set(x.p, r.t === "d" ? this.st.index.stats().folders.get(x.p) || 0 : r.s); }   // worked out once, up front
    for (const [i, x] of items.entries()) {
      if (signal && signal.aborted) { stopped = true; break; }
      try {
        const bad = S.mayTouch(x.p, this.be.home); if (bad) throw new Error(bad);
        if (x.twin !== undefined) {
          if (!x.twin || S.fold(x.twin) === S.fold(x.p) || gone.has(x.twin)) throw new Error("Stow always keeps one copy, so this one stayed.");
          if (!await this.be.same(x.twin, x.p)) throw new Error("It no longer matches the copy you're keeping, so it stayed.");
        }
        if (x.near && !await this.be.exists(x.near)) throw new Error("The folder beside it has gone, so it stayed.");
        if (x.empty && !(await this.be.reallyEmpty([x.p])).has(x.p)) throw new Error("It isn't empty any more, so it stayed.");
        const s = sizes.get(x.p) || 0, at = await this.be.bin(x.p, job.id, s), item = { from: x.p, s, ...(at && at.id ? { id: at.id } : {}) }; this.st.index.remove(x.p); bytes += s; done.push(item); this.add(job, item);
      } catch (e) { failed.push({ p: x.p, why: say(e) }); }
      onStep && onStep(i + 1, items.length);
    }
    return { done, failed, bytes, stopped, entry: await this.close(job, label && done.length === items.length ? label : `Moved ${S.plural(done.length, "item")} to the Bin`) };
  }
  /* Takes things back out of the Bin. Each one is known by its identity on the disk, so two files with one name can't be mixed up. */
  async unbin(h) {
    const done = [], failed = []; if (!this.be.own || h.undone) return { done, failed }; const b = await this.be.binned(); if (b.locked) return { done, failed, locked: true };
    const ids = new Map(b.items.map((x) => [x.id, x])), froms = new Map(b.items.filter((x) => x.from).map((x) => [x.from, x]));
    for (const x of h.items) if (!x.back) try { const at = (x.id && ids.get(x.id)) || (!x.id && froms.get(x.from)); if (!at) throw new Error("It isn't in the Bin any more."); x.back = await this.be.restore(at.p, x.from); done.push(x); await this.soon(); } catch (e) { failed.push({ p: x.from, why: say(e) }); }
    if (h.items.every((x) => x.back)) h.undone = true; await this.save(); return { done, failed };
  }
  /* Puts moved and renamed things back, one at a time, and remembers which ones are done, so the rest can be tried again.
     A file that has since changed place, been swapped for another, or whose old spot is taken, is left alone. A copy that's undone goes to the Bin. */
  async undo(h) {
    if (h.kind === "bin") return this.unbin(h); if (h.kind === "install" || h.undone) return { done: [], failed: [] };
    const done = [], failed = [], job = this.be.begin ? await this.open("undo", h.label) : null;
    for (const x of [...h.items].reverse()) {
      if (x.un) continue;
      try {
        const now = this.st.index.canon(x.to, true);
        if (!await this.be.exists(now)) throw new Error("It isn't where Stow put it any more.");
        if (x.id && this.be.key && !same(x.id, await this.be.key(now))) throw new Error("A different file has that name now, so it was left alone.");
        if (h.kind === "copy" || x.kept) { const bad = S.mayTouch(now, this.be.home); if (bad) throw new Error(bad); await this.be.bin(now, "", 0); this.st.index.remove(now); x.un = true; done.push(x); await this.soon(); continue; }
        if (S.fold(x.from) !== S.fold(x.to) && await this.be.exists(x.from)) throw new Error("Something else is in its old place now.");
        const bad = S.mayTouch(now, this.be.home) || S.mayTouch(x.from, this.be.home); if (bad) throw new Error(bad);
        const up = this.st.index.canon(S.dirname(x.from)), back = S.join(up, S.basename(x.from)); if (!await this.be.exists(up)) { await this.be.mkdir(up); this.addFolders(up); }
        const r = await this.be.move(now, back, job ? job.id : ""); x.un = true; done.push(x); await this.soon(); if (r && r.kept) failed.push({ p: now, why: r.kept }); else this.follow(now, back);
      } catch (e) { failed.push({ p: x.to, why: /^TAKEN/.test(e.message) ? "Something else is in its old place now." : say(e) }); }
    }
    if (h.items.every((x) => x.un)) h.undone = true; const ok = await this.save(); if (job) { if (this.st.closed) this.st.closed(job); if (ok && this.be.finish) await this.be.finish(job.id); }
    return { done, failed };
  }
}
S.KEEP = 300; S.Ops = Ops; S.sayError = say; S.sameItem = same;
})();
