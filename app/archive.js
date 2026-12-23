/* Unpacking. macOS's own tools do the work. The contents are checked first, unpacked out of sight, then moved into place, so a half-finished folder never appears. */
const fs = require("fs"), fp = fs.promises, path = require("path"), { run, free, shift, noteOf, passNote } = require("./tools");
const PACKED = /\.(zip|tar|tgz|tbz|tbz2|txz|taz|gz|bz2|xz|zst|7z|rar|cpio|cbz|cbr)$/i;
/* Reads the list at the end of a zip: names, links, whether it has a password, and the full size. null means the list couldn't be read. */
async function zipList(p) {
  const f = await fp.open(p, "r");
  try {
    const { size } = await f.stat(), at = async (n, pos) => { const b = Buffer.alloc(n); const { bytesRead } = await f.read(b, 0, n, pos); return b.subarray(0, bytesRead); };
    const n = Math.min(size, 65535 + 22 + 20), tail = await at(n, size - n), e = tail.lastIndexOf("PK\x05\x06", undefined, "latin1"); if (e < 0) return null;
    let end = size - n + e, len = tail.readUInt32LE(e + 12), off = tail.readUInt32LE(e + 16);
    if (e >= 20 && tail.readUInt32LE(e - 20) === 0x07064b50) { const pos = Number(tail.readBigUInt64LE(e - 12)), z = await at(56, pos); if (z.length === 56 && z.readUInt32LE(0) === 0x06064b50) { end = pos; len = Number(z.readBigUInt64LE(40)); off = Number(z.readBigUInt64LE(48)); } }
    if (len > 3e8 || end - len < 0) return null; const cd = await at(len, end - len), names = [], links = []; let bytes = 0, locked = false, plain = true;
    for (let i = 0; i + 46 <= cd.length && cd.readUInt32LE(i) === 0x02014b50;) {
      const flags = cd.readUInt16LE(i + 8), nl = cd.readUInt16LE(i + 28), xl = cd.readUInt16LE(i + 30), cl = cd.readUInt16LE(i + 32), raw = cd.subarray(i + 46, i + 46 + nl), name = raw.toString("utf8"); let s = cd.readUInt32LE(i + 24);
      if (s === 0xffffffff) for (let x = i + 46 + nl, z = x + xl; x + 12 <= z;) { const id = cd.readUInt16LE(x), l = cd.readUInt16LE(x + 2); if (id === 1) { s = Number(cd.readBigUInt64LE(x + 4)); break; } x += 4 + l; }
      if (flags & 1) locked = true; if (!Buffer.from(name, "utf8").equals(raw)) plain = false; bytes += s; names.push(name);
      if (((cd.readUInt32LE(i + 38) >>> 16) & 0o170000) === 0o120000) links.push(name.replace(/\/$/, "")); i += 46 + nl + xl + cl;
    }
    return { names, links, bytes, locked, plain };
  } finally { await f.close(); }
}
/* Anything that tries to land outside its own folder */
function sly({ names, links }) { const L = new Set(links); return names.some((n) => n.startsWith("/") || n.split("/").includes("..")) || (L.size > 0 && names.some((n) => { const a = n.split("/"); for (let i = 1; i < a.length; i++) if (L.has(a.slice(0, i).join("/"))) return a.slice(i).some(Boolean); return false; })); }

module.exports = ({ S, HOME, DATA, touch, str }) => {
  const jobs = new Map(), LEFT = path.join(DATA, "unpacking.json"), MY = path.join(DATA, "Unpacking"); let away = [];
  const note = () => fp.mkdir(DATA, { recursive: true }).then(() => fp.writeFile(LEFT, JSON.stringify(away))).catch(() => {});
  /* Clears anything a crash or a pulled-out drive left behind. Only folders with Stow's own hidden name are ever removed. */
  async function sweep() { await fp.rm(MY, { recursive: true, force: true }).catch(() => {}); try { for (const p of JSON.parse(await fp.readFile(LEFT, "utf8"))) if (/^\/Volumes\/.+\/\.stow-unpack-[a-z0-9]{8,}$/.test(p) && !p.includes("..")) await fp.rm(p, { recursive: true, force: true }); } catch {} await fp.rm(LEFT, { force: true }).catch(() => {}); }
  async function open(id, src, pass) {
    touch(str(src)); const name = path.basename(src), ext = S.extOf(name), zip = /^(zip|cbz)$/.test(ext); if (!PACKED.test(name)) throw new Error("Stow can't unpack that kind of file.");
    let dir = path.dirname(src); if (S.mayTouch(dir, HOME, true) || !await fp.access(dir, fs.constants.W_OK).then(() => true, () => false)) dir = path.join(HOME, "Downloads");
    const stop = new AbortController(), signal = stop.signal; jobs.set(id, stop); const list = zip ? await zipList(src).catch(() => null) : null, home = S.within(dir, HOME), tmp = home ? path.join(MY, id.replace(/\W/g, "")) : path.join(dir, ".stow-unpack-" + Date.now().toString(36) + Math.random().toString(36).slice(2, 8));
    try {
      if (list && sly(list)) throw new Error("This zip tries to put files outside its own folder, so Stow won't open it.");
      if (list && list.locked && !pass) throw new Error("PASSWORD: This zip has a password.");
      if (list && list.bytes) { const d = await fp.statfs(dir).catch(() => null); if (d && list.bytes > d.bavail * d.bsize) throw new Error(`It needs ${S.size(list.bytes)}, and there isn't that much room left.`); }
      if (!home) { away.push(tmp); await note(); } await fp.mkdir(tmp, { recursive: true, mode: 0o700 }); const out = path.join(tmp, "o"); await fp.mkdir(out);
      let r; const tar = (...o) => run("/usr/bin/tar", [...o, "-xf", src, "-C", out], { signal });
      if (zip && list && list.locked) { r = await tar("--passphrase", pass); if (r.code && /passphrase|decrypt/i.test(r.err)) throw new Error("PASSWORD: That password didn't work."); }
      else if (zip && list && !list.plain) r = await tar("--options", "zip:hdrcharset=CP437");     // names from older Windows zips
      else if (zip) { r = await run("/usr/bin/ditto", ["-x", "-k", src, out], { signal }); }        // keeps apps, tags and icons just as they were
      else {
        r = await tar();
        if (r.code && /unrecognized archive format/i.test(r.err) && /^(gz|bz2)$/.test(ext)) { const h = await fp.open(path.join(out, S.stemOf(name)), "wx"); try { r = await run(ext === "gz" ? "/usr/bin/gzip" : "/usr/bin/bzip2", ["-dc", src], { signal, to: h.fd }); } finally { await h.close(); } }
      }
      if (r.code) { if (/no space left/i.test(r.err)) throw new Error("The drive is full."); if (/passphrase|encrypt|password/i.test(r.err)) throw new Error("FALLBACK: It has a password that Stow can't use."); throw new Error("FALLBACK: It may be damaged, or not finished downloading."); }
      const all = await fp.readdir(out), top = all.filter((n) => n !== "__MACOSX" && n !== ".DS_Store"); if (!top.length) throw new Error("There's nothing inside it.");
      if (all.length !== top.length) for (const n of ["__MACOSX", ".DS_Store"]) await fp.rm(path.join(out, n), { recursive: true, force: true });
      await passNote(out, await noteOf(src)); if (signal.aborted) throw new Error("STOPPED: stopped");
      const one = top.length === 1 && !top[0].startsWith("."), from = one ? path.join(out, top[0]) : out, st = await fp.lstat(from); if (st.isDirectory() && (st.mode & 0o700) !== 0o700) await fp.chmod(from, st.mode & 0o7777 | 0o700); else if (!one) await fp.chmod(from, 0o755);
      const stem = S.stemOf(name).replace(/\.(tar|cpio)$/i, "") || name, to = await free(S, dir, one ? top[0] : stem); await shift(from, to); return { to, folder: st.isDirectory() };
    } finally { jobs.delete(id); await fp.rm(tmp, { recursive: true, force: true }).catch(() => {}); if (!home) { away = away.filter((x) => x !== tmp); await note(); } }
  }
  return { api: { open, stop: async (id) => { const j = jobs.get(id); if (j) j.abort(); } }, sweep, stopAll: () => jobs.forEach((j) => j.abort()) };
};
module.exports.zipList = zipList; module.exports.sly = sly; module.exports.PACKED = PACKED;
