/* Unpacking. macOS's own tools do the work. The contents are checked first, unpacked out of sight, then moved into place, so a half-finished folder never appears. */
const fs = require("fs"), fp = fs.promises, path = require("path"), zlib = require("zlib"), { pipeline } = require("stream/promises"), { run, settle, noteOf, passNote } = require("./tools"), { unlock } = require("./unzip"), { tag } = require("./files");
const PACKED = /\.(zip|tar|tgz|tbz|tbz2|txz|taz|gz|bz2|xz|zst|7z|rar|cpio|cbz|cbr)$/i;
/* Reads the list at the end of a zip: names, links, whether it has a password, and the full size. null means the list couldn't be read. */
async function zipList(p) {
  const f = await fp.open(p, "r");
  try {
    const { size } = await f.stat(), at = async (n, pos) => { const b = Buffer.alloc(n); const { bytesRead } = await f.read(b, 0, n, pos); return b.subarray(0, bytesRead); };
    const n = Math.min(size, 65535 + 22 + 20), tail = await at(n, size - n), e = tail.lastIndexOf("PK\x05\x06", undefined, "latin1"); if (e < 0) return null;
    let end = size - n + e, len = tail.readUInt32LE(e + 12), off = tail.readUInt32LE(e + 16);
    if (e >= 20 && tail.readUInt32LE(e - 20) === 0x07064b50) { const pos = Number(tail.readBigUInt64LE(e - 12)), z = await at(56, pos); if (z.length === 56 && z.readUInt32LE(0) === 0x06064b50) { end = pos; len = Number(z.readBigUInt64LE(40)); off = Number(z.readBigUInt64LE(48)); } }
    if (len > 3e8 || end - len < 0) return null; const cd = await at(len, end - len), names = [], links = [], items = [], lead = end - len - off; let bytes = 0, locked = false, plain = true;
    for (let i = 0; i + 46 <= cd.length && cd.readUInt32LE(i) === 0x02014b50;) {
      const flags = cd.readUInt16LE(i + 8), method = cd.readUInt16LE(i + 10), nl = cd.readUInt16LE(i + 28), xl = cd.readUInt16LE(i + 30), cl = cd.readUInt16LE(i + 32), raw = cd.subarray(i + 46, i + 46 + nl), name = raw.toString("utf8"), mode = cd.readUInt32LE(i + 38) >>> 16; let s = cd.readUInt32LE(i + 24), packed = cd.readUInt32LE(i + 20), from = cd.readUInt32LE(i + 42), aes = null;
      for (let x = i + 46 + nl, z = Math.min(x + xl, cd.length); x + 4 <= z;) {      // the extra part: big sizes, and how it's locked
        const id = cd.readUInt16LE(x), l = cd.readUInt16LE(x + 2); let k = x + 4; const big = () => { const v = k + 8 <= x + 4 + l ? Number(cd.readBigUInt64LE(k)) : NaN; k += 8; return v; };
        if (id === 1) { if (s === 0xffffffff) s = big(); if (packed === 0xffffffff) packed = big(); if (from === 0xffffffff) from = big(); } else if (id === 0x9901 && l >= 7) aes = { v: cd.readUInt16LE(k), strength: cd[k + 4], method: cd.readUInt16LE(k + 5) }; x += 4 + l;
      }
      if (flags & 1) locked = true; if (!Buffer.from(name, "utf8").equals(raw)) plain = false; bytes += s; names.push(name); const link = (mode & 0o170000) === 0o120000;
      items.push({ name, link, dir: name.endsWith("/"), mode, method, flags, crc: cd.readUInt32LE(i + 16), time: cd.readUInt16LE(i + 12), date: cd.readUInt16LE(i + 14), packed, size: s, at: from + lead, aes });
      if (link) links.push(name.replace(/\/$/, "")); i += 46 + nl + xl + cl;
    }
    return { names, links, bytes, locked, plain, items };
  } finally { await f.close(); }
}
/* Anything that tries to land outside its own folder */
function sly({ names, links }) { const L = new Set(links); return names.some((n) => n.startsWith("/") || n.split("/").includes("..")) || (L.size > 0 && names.some((n) => { const a = n.split("/"); for (let i = 1; i < a.length; i++) if (L.has(a.slice(0, i).join("/"))) return a.slice(i).some(Boolean); return false; })); }

module.exports = ({ S, HOME, DATA, touch, str, files }) => {
  const jobs = new Map(), MY = path.join(DATA, "Unpacking");
  /* Clears what a crash left in Stow's own folder. Part-finished folders on other drives are looked after in files.js. */
  const sweep = () => fp.rm(MY, { recursive: true, force: true }).catch(() => {});
  async function open(id, src, pass) {
    await files.guard(str(src)); const name = path.basename(src), ext = S.extOf(name), zip = /^(zip|cbz)$/.test(ext); if (!PACKED.test(name)) throw new Error("Stow can't unpack that kind of file.");
    let dir = path.dirname(src); if (S.mayTouch(dir, HOME, true) || !await fp.access(dir, fs.constants.W_OK).then(() => true, () => false)) dir = path.join(HOME, "Downloads");
    const stop = new AbortController(), signal = stop.signal, w = files.start("unpack"); w.signal.addEventListener("abort", () => stop.abort(), { once: true }); jobs.set(id, stop); await files.guard(dir, true); const list = zip ? await zipList(src).catch(() => null) : null, home = S.within(dir, HOME), tmp = home ? path.join(MY, id.replace(/\W/g, "")) : path.join(dir, ".stow-unpack-" + tag());
    try {
      if (list && sly(list)) throw new Error("This zip tries to put files outside its own folder, so Stow won't open it.");
      if (list && list.locked && !pass) throw new Error("PASSWORD: This zip has a password.");
      if (list && list.bytes) { const d = await fp.statfs(dir).catch(() => null); if (d && list.bytes > d.bavail * d.bsize) throw new Error(`It needs ${S.size(list.bytes)}, and there isn't that much room left.`); }
      if (!home) await files.pend.add(tmp); await fp.mkdir(tmp, { recursive: true, mode: 0o700 }); const out = path.join(tmp, "o"); await fp.mkdir(out);
      let r; const tar = (...o) => run("/usr/bin/tar", [...o, "-xf", src, "-C", out], { signal });
      if (zip && list && list.locked) { await unlock(src, list, pass, out, signal); r = { code: 0, err: "" }; }      // done here, so the password is never handed to another program
      else if (zip && list && !list.plain) r = await tar("--options", "zip:hdrcharset=CP437");     // names from older Windows zips
      else if (zip) { r = await run("/usr/bin/ditto", ["-x", "-k", src, out], { signal }); }        // keeps apps, tags and icons just as they were
      else {
        r = await tar(); const single = async () => r.code || !(await fp.readdir(out)).length, stem = path.join(out, S.stemOf(name));      // a lone file, squeezed, rather than a folder of them
        if (/^(gz|bz2)$/.test(ext) && await single()) { const h = await fp.open(stem, "wx"); try { r = await run(ext === "gz" ? "/usr/bin/gzip" : "/usr/bin/bzip2", ["-dc", src], { signal, to: h.fd }); } finally { await h.close(); } }
        else if (ext === "zst" && await starts(src, "28b52ffd") && await single()) { await pipeline(fs.createReadStream(src), zlib.createZstdDecompress(), fs.createWriteStream(stem, { flags: "wx" }), { signal }).catch((e) => { throw signal.aborted || e.code === "ENOSPC" ? e : new Error("FALLBACK: It may be damaged, or not finished downloading."); }); r = { code: 0, err: "" }; }
        else if (ext === "xz" && await starts(src, "fd377a585a00") && await single()) throw new Error("FALLBACK: There's nothing wrong with it, but a single .xz file is a kind Stow can't unpack.");
      }
      if (signal.aborted) throw new Error("STOPPED: stopped"); if (r.code) { if (/no space left/i.test(r.err)) throw new Error("The drive is full."); if (/passphrase|encrypt|password/i.test(r.err)) throw new Error("FALLBACK: It has a password that Stow can't use."); throw new Error("FALLBACK: It may be damaged, or not finished downloading."); }
      const all = await fp.readdir(out), top = all.filter((n) => n !== "__MACOSX" && n !== ".DS_Store"); if (!top.length) throw new Error("There's nothing inside it.");
      if (all.length !== top.length) for (const n of ["__MACOSX", ".DS_Store"]) await fp.rm(path.join(out, n), { recursive: true, force: true });
      await passNote(out, await noteOf(src)); if (signal.aborted) throw new Error("STOPPED: stopped");
      const one = top.length === 1 && !top[0].startsWith("."), from = one ? path.join(out, top[0]) : out, st = await fp.lstat(from); if (st.isDirectory() && (st.mode & 0o700) !== 0o700) await fp.chmod(from, st.mode & 0o7777 | 0o700); else if (!one) await fp.chmod(from, 0o755);
      const stem = S.stemOf(name).replace(/\.(tar|cpio)$/i, "") || name, to = await settle(S, from, dir, one ? top[0] : stem, st.isDirectory() && !(one && S.isPackage(top[0]))); return { to, folder: st.isDirectory() };
    } catch (e) { throw signal.aborted ? new Error("STOPPED: stopped") : /^[A-Z]+: /.test(e.message) ? e : files.plain(e); }
    finally { jobs.delete(id); if (home) await fp.rm(tmp, { recursive: true, force: true }).catch(() => {}); else await files.pend.clear(tmp); w.end(); }
  }
  return { api: { open, stop: async (id) => { const j = jobs.get(id); if (j) j.abort(); } }, sweep, stopAll: () => jobs.forEach((j) => j.abort()) };
};
const starts = async (p, hex) => { const f = await fp.open(p, "r"); try { const b = Buffer.alloc(hex.length / 2); await f.read(b, 0, b.length, 0); return b.toString("hex") === hex; } finally { await f.close(); } };
module.exports.zipList = zipList; module.exports.sly = sly; module.exports.PACKED = PACKED;
