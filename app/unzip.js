/* Zips with a password. macOS's own unpackers take the password as part of the command, where other programs on the Mac could read it,
   so Stow opens these itself. Both usual kinds of lock are covered: the old one, and AES. */
const fs = require("fs"), fp = fs.promises, path = require("path"), zlib = require("zlib"), crypto = require("crypto"), { Transform } = require("stream"), { pipeline } = require("stream/promises");
const WRONG = "PASSWORD: That password didn't work.", ODD = "FALLBACK: It's locked in a way that Stow can't open.", BROKEN = "FALLBACK: It may be damaged, or not finished downloading.";
const T = new Uint32Array(256).map((_, n) => { for (let k = 0; k < 8; k++) n = n & 1 ? 0xedb88320 ^ (n >>> 1) : n >>> 1; return n >>> 0; });
/* The old lock: three numbers stirred by each letter of the password, then by each byte */
function oldLock(pass) {
  let a = 0x12345678, b = 0x23456789, c = 0x34567890; const stir = (x) => { a = (T[(a ^ x) & 255] ^ (a >>> 8)) >>> 0; b = (Math.imul((b + (a & 255)) >>> 0, 134775813) + 1) >>> 0; c = (T[(c ^ (b >>> 24)) & 255] ^ (c >>> 8)) >>> 0; };
  for (const x of pass) stir(x); return (buf) => { for (let i = 0; i < buf.length; i++) { const t = (c | 2) & 0xffff, v = buf[i] ^ ((Math.imul(t, t ^ 1) >>> 8) & 255); stir(v); buf[i] = v; } return buf; };
}
/* AES as zips use it: a counter that starts at 1 and counts from the small end */
function aesLock(key) {
  const c = crypto.createCipheriv(`aes-${key.length * 8}-ecb`, key, null); c.setAutoPadding(false); let n = 1, left = Buffer.alloc(0);
  return (buf) => { let i = 0; while (i < buf.length) { if (!left.length) { const blocks = Math.min(4096, Math.ceil((buf.length - i) / 16)), ctr = Buffer.alloc(blocks * 16); for (let b = 0; b < blocks; b++, n++) { ctr.writeUInt32LE(n >>> 0, b * 16); ctr.writeUInt32LE(Math.floor(n / 4294967296), b * 16 + 4); } left = c.update(ctr); } const k = Math.min(left.length, buf.length - i); for (let j = 0; j < k; j++) buf[i + j] ^= left[j]; left = left.subarray(k); i += k; } return buf; };
}
async function unlock(src, list, pass, out, signal) {
  const f = await fp.open(src, "r"), P = Buffer.from(pass, "utf8"), keys = new Map(), read = async (n, at) => { const b = Buffer.alloc(n), { bytesRead } = await f.read(b, 0, n, at); if (bytesRead !== n) throw new Error(BROKEN); return b; };
  try {
    const later = []; for (const e of list.items) {
      if (signal.aborted) throw new Error("STOPPED: stopped"); const parts = e.name.split("/").filter(Boolean); if (!parts.length || parts[0] === "__MACOSX" || parts.at(-1).startsWith("._")) continue; const to = path.join(out, ...parts); if (!to.startsWith(out + "/")) throw new Error("This zip tries to put files outside its own folder, so Stow won't open it.");
      if (e.dir) { await fp.mkdir(to, { recursive: true }); continue; } await fp.mkdir(path.dirname(to), { recursive: true });
      const h = await read(30, e.at); if (h.readUInt32LE(0) !== 0x04034b50) throw new Error(BROKEN); let at = e.at + 30 + h.readUInt16LE(26) + h.readUInt16LE(28), n = e.packed, method = e.method, open = null, mac = null, end = 0, crcToo = true; const locked = e.flags & 1;
      if (e.flags & 0x40) throw new Error(ODD);
      if (locked && method === 99) {
        if (!e.aes || ![1, 2, 3].includes(e.aes.strength)) throw new Error(ODD); const kl = 8 * (e.aes.strength + 1), sl = kl / 2; method = e.aes.method; crcToo = e.aes.v === 1; const salt = await read(sl, at), check = await read(2, at + sl), k = salt.toString("hex") + kl;
        if (!keys.has(k)) keys.set(k, await new Promise((ok, no) => crypto.pbkdf2(P, salt, 1000, kl * 2 + 2, "sha1", (x, v) => (x ? no(x) : ok(v))))); const K = keys.get(k); if (!K.subarray(kl * 2).equals(check)) throw new Error(WRONG); open = aesLock(K.subarray(0, kl)); mac = crypto.createHmac("sha1", K.subarray(kl, kl * 2)); at += sl + 2; n -= sl + 12; end = at + n;
      } else if (locked) { open = oldLock(P); const x = open(await read(12, at)); if (x[11] !== (e.flags & 8 ? e.time >>> 8 : e.crc >>> 24)) throw new Error(WRONG); at += 12; n -= 12; }
      if (n < 0) throw new Error(BROKEN); if (method !== 0 && method !== 8) throw new Error(ODD); const go = (async function* () { for (let left = n; left > 0;) { const b = await read(Math.min(left, 1 << 18), at); at += b.length; left -= b.length; if (mac) mac.update(b); yield open ? open(b) : b; } })();
      let crc = 0, size = 0; const count = new Transform({ transform(b, _, ok) { size += b.length; if (size > e.size) return ok(new Error(locked ? WRONG : BROKEN)); crc = zlib.crc32(b, crc); ok(null, b); } }), bits = []; const last = e.link ? new Transform({ transform(b, _, ok) { bits.push(b); ok(); } }) : fs.createWriteStream(to, { flags: "wx", mode: (e.mode & 0o777 || 0o644) | 0o600 });
      if (e.link) last.resume(); try { await pipeline(go, ...(method === 8 ? [zlib.createInflateRaw()] : []), count, last, { signal }); } catch (x) { throw signal.aborted ? new Error("STOPPED: stopped") : x.code === "EEXIST" ? new Error(BROKEN) : /^Z_/.test(x.code || "") ? new Error(locked && !mac ? WRONG : BROKEN) : x; }
      if (mac && !mac.digest().subarray(0, 10).equals(await read(10, end))) throw new Error(BROKEN); if (size !== e.size || (crcToo && crc !== e.crc)) throw new Error(locked && !mac ? WRONG : BROKEN);
      if (e.link) { later.push([Buffer.concat(bits).toString("utf8"), to]); continue; } const d = new Date(1980 + (e.date >> 9), ((e.date >> 5) & 15) - 1, e.date & 31, e.time >> 11, (e.time >> 5) & 63, (e.time & 31) * 2); if (+d) await fp.utimes(to, d, d).catch(() => {});
    }
    for (const [at, to] of later) await fp.symlink(at, to);      // shortcuts last, so nothing can be written through one
  } finally { await f.close(); }
}
module.exports = { unlock };
