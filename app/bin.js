/* The Bin: seeing what's in it and putting things back. There is no way to delete from here. */
const fs = require("fs"), fp = fs.promises, path = require("path"), { run, there, settle } = require("./tools");
const OWN = /^(\.DS_Store|\.localized|\._.*)$/;      // macOS's own housekeeping, not something you binned
/* Finder keeps a note in the Bin of where each thing came from. This reads that note: name now -> {dir, name}. A damaged note just gives fewer answers. */
function readNotes(b) {
  const out = new Map(); if (b.length < 36 || b.toString("latin1", 4, 8) !== "Bud1") return out; let steps = 0; const U = (i) => { if (++steps > 2e6 || !(i >= 0)) throw 0; return b.readUInt32BE(i); };
  try {
    const root = U(8) + 4, n = U(root), adr = (i) => { const a = U(root + 8 + i * 4); return { at: (a & ~0x1f) + 4, size: 2 ** (a & 0x1f) }; }; let i = root + 8 + Math.ceil(n / 256) * 1024, toc = U(i), db = -1; i += 4;
    for (; toc > 0; toc--) { if (!(i < b.length)) throw 0; const l = b[i], k = b.toString("latin1", i + 1, i + 1 + l); if (k === "DSDB") db = U(i + 1 + l); i += 5 + l; } if (db < 0) return out;
    const str = (at, n) => Buffer.from(b.subarray(at, at + n * 2)).swap16().toString("utf16le"), seen = new Set();
    const record = (i) => { const l = U(i), name = str(i + 4, l); i += 4 + l * 2; const id = b.toString("latin1", i, i + 4), t = b.toString("latin1", i + 4, i + 8); i += 8; if (t === "ustr") { const n = U(i), v = str(i + 4, n); if (id === "ptbL" || id === "ptbN") { const o = out.get(name) || {}; o[id === "ptbL" ? "dir" : "name"] = v; out.set(name, o); } return i + 4 + n * 2; } if (t === "blob") return i + 4 + U(i); const s = { bool: 1, long: 4, shor: 4, type: 4, comp: 8, dutc: 8 }[t]; if (!s) throw 0; return i + s; };
    const node = (k, deep) => { if (seen.has(k) || deep > 20) return; seen.add(k); let i = adr(k).at; const next = U(i), c = U(i + 4); i += 8; for (let j = 0; j < c; j++) { if (next) { node(U(i), deep + 1); i += 4; } i = record(i); } if (next) node(next, deep + 1); };
    node(U(adr(db).at), 0);
  } catch {}
  for (const [k, v] of out) if (!v.dir) out.delete(k); return out;
}
/* Finder writes the place in full, sometimes by way of the hidden Data volume */
const whence = (root, w, n) => { const p = path.join("/", w.dir.replace(/^\/?System\/Volumes\/Data(?=\/)/, "")); return path.join(root === "/" || p.startsWith(root) || /^\/Users\//.test(p) ? p : path.join(root, p), w.name || n); };
const idOf = (s) => `${s.dev}:${s.ino}:${Math.round(s.birthtimeMs || 0)}`;      // the moment it was made is in there because memory sticks can give two things the same number
module.exports = ({ S, HOME, touch, str, files }) => {
  const uid = process.getuid ? process.getuid() : 501, CLOUD = HOME + "/Library/Mobile Documents/com~apple~CloudDocs";
  async function places() { const out = [{ dir: HOME + "/.Trash", root: "/" }, { dir: CLOUD + "/.Trash", root: "/" }]; for (const e of await fp.readdir("/Volumes", { withFileTypes: true }).catch(() => [])) if (e.isDirectory()) out.push({ dir: `/Volumes/${e.name}/.Trashes/${uid}`, root: `/Volumes/${e.name}/` }); return out; }
  async function list() {
    const items = [], shut = []; let locked = false;
    for (const pl of await places()) {
      let names; try { names = await fp.readdir(pl.dir); } catch (e) { if (/^E(PERM|ACCES|IO)$/.test(e.code)) { if (pl.dir === HOME + "/.Trash") locked = true; else shut.push(pl.root === "/" ? "iCloud Drive" : path.basename(pl.root)); } continue; }
      const notes = names.includes(".DS_Store") ? await fp.readFile(pl.dir + "/.DS_Store").then(readNotes, () => new Map()) : new Map(), dirs = [];
      for (const n of names) { if (OWN.test(n)) continue; const p = pl.dir + "/" + n, s = await fp.lstat(p).catch(() => null); if (!s) continue; const d = s.isDirectory(), w = notes.get(n), x = { p, n, t: d ? (S.isPackage(n) ? "k" : "d") : s.isSymbolicLink() ? "l" : "f", k: d && !S.isPackage(n) ? "folder" : S.kindOf(n), s: d ? 0 : s.size, m: s.mtimeMs, at: s.ctimeMs, id: idOf(s), from: w ? whence(pl.root, w, n) : "" }; if (d) dirs.push(x); items.push(x); }
      for (let i = 0; i < dirs.length; i += 100) { const by = new Map(dirs.slice(i, i + 100).map((x) => [x.p, x])), r = await run("/usr/bin/du", ["-sk", ...by.keys()]); for (const l of r.out.split("\n")) { const k = l.indexOf("\t"), x = k > 0 && by.get(l.slice(k + 1)); if (x) x.s = l.slice(0, k) * 1024; } }
    }
    return { locked, shut, items: items.sort((a, b) => b.at - a.at) };
  }
  /* Puts one thing back. If its old name has been taken since, it gets a number, so nothing is replaced. */
  async function restore(p, to) {
    str(p); str(to); if (!(await places()).some((x) => path.dirname(p) === x.dir) || OWN.test(path.basename(p))) throw new Error("That isn't in the Bin."); const dir = path.dirname(to); await files.guard(dir, true); touch(path.join(dir, path.basename(to).replace(/^\.+/, "") || "x"));      // a hidden file can go back to a folder of yours
    if (!await there(p)) throw new Error("It isn't in the Bin any more."); await fp.mkdir(dir, { recursive: true }); const st = await fp.lstat(p), home = await fp.stat(dir); if (st.dev !== home.dev) throw new Error("Its old place is on another drive now."); return settle(S, p, dir, path.basename(to), st.isDirectory() && !S.isPackage(to));
  }
  return { list, restore };
};
module.exports.readNotes = readNotes; module.exports.idOf = idOf; module.exports.whence = whence;
