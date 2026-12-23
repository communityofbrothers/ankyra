/* Shared by the parts below: running one of macOS's own programs, and small safe steps with files. */
const { spawn } = require("child_process"), fs = require("fs"), fp = fs.promises, path = require("path");
const ENV = { HOME: process.env.HOME, USER: process.env.USER, PATH: "/usr/bin:/bin:/usr/sbin:/sbin", TMPDIR: process.env.TMPDIR || "/tmp", LANG: "en_US.UTF-8", LC_ALL: "en_US.UTF-8" };
/* Runs a program with its full address and separate arguments, never through a shell. Resolves {code, out, err}. */
function run(cmd, args, { signal, input, to } = {}) {
  return new Promise((ok, no) => {
    const p = spawn(cmd, args, { stdio: [input == null ? "ignore" : "pipe", to == null ? "pipe" : to, "pipe"], env: ENV, detached: true }); let out = "", err = "";
    if (p.stdout) { p.stdout.setEncoding("utf8"); p.stdout.on("data", (c) => (out += c)); } p.stderr.setEncoding("utf8"); p.stderr.on("data", (c) => { if (err.length < 6000) err += c; });
    p.on("error", no); p.on("close", (code, sig) => (signal && signal.aborted ? no(new Error("STOPPED: stopped")) : ok({ code: code === null ? 128 : code, sig: sig || "", out, err })));   // a program that was killed never counts as finished
    if (input != null) { p.stdin.on("error", () => {}); p.stdin.end(input); }
    if (signal) signal.addEventListener("abort", () => { try { process.kill(-p.pid, "SIGTERM"); } catch { try { p.kill(); } catch {} } }, { once: true });
  });
}
const there = (p) => fp.lstat(p).then(() => true, (e) => { if (e.code === "ENOENT" || e.code === "ENOTDIR") return false; throw e; });
/* A name nothing in the folder is using, so nothing is ever replaced */
async function free(S, dir, name, folder = false) { for (let i = 1; i < 1000; i++) { const p = S.join(dir, i === 1 ? name : S.numbered(name, i, folder)); if (!await there(p)) return p; } throw new Error("There are too many files with that name."); }
const TAKEN = "TAKEN: Something with that name is already there.", dirOf = (s) => s.isDirectory() && !s.isSymbolicLink();
/* What a file is, whatever it's called: its number on the disk, and the moment it was made. Saving a document can give it a new number but keeps the moment,
   and some drives hand out old numbers again, so the moment decides whenever both are known. */
const keyOf = (s) => s.ino + ":" + Math.round(s.birthtimeMs || 0), sameKey = (a, b) => { const [x, y] = [a, b].map((k) => String(k).split(":")), known = (v) => !!v && v !== "0"; return known(x[1]) && known(y[1]) ? x[1] === y[1] : x[0] === y[0]; };

/* ---- Moving something into a name only if nobody has it ----
   macOS can do that in one step, so there's no moment for another file to slip in between looking and moving. Node can't ask for it, so
   macOS's own scripting tool is kept open to do it. This is fixed text; the two names arrive separately. */
const ONLY = `function run() { ObjC.import("Foundation"); ObjC.bindFunction("renamex_np", ["int", ["char *", "char *", "unsigned int"]]); const i = $.NSFileHandle.fileHandleWithStandardInput, o = $.NSFileHandle.fileHandleWithStandardOutput; let rest = "";
  for (;;) { const d = i.availableData; if (!Number(d.length)) return; rest += ObjC.unwrap($.NSString.alloc.initWithDataEncoding(d, 4)); const l = rest.split("\\n"); rest = l.pop(); for (const x of l) { const [n, a, b] = JSON.parse(x); let r = -2; try { r = $.renamex_np(a, b, 4); } catch (e) {} o.writeData($(n + " " + r + "\\n").dataUsingEncoding(4)); } } }`;
let mover = null, movers = 0, dull = false;
function openMover() {
  const p = spawn("/usr/bin/osascript", ["-l", "JavaScript", "-e", ONLY], { stdio: ["pipe", "pipe", "ignore"], env: ENV, detached: true }), m = { p, wait: new Map(), n: 0, rest: "", dead: false };
  const end = () => { m.dead = true; if (mover === m) mover = null; for (const f of m.wait.values()) f(null); m.wait.clear(); }; p.on("error", end); p.on("close", end); p.stdin.on("error", () => {});
  p.stdout.setEncoding("utf8"); p.stdout.on("data", (c) => { const l = (m.rest + c).split("\n"); m.rest = l.pop(); for (const x of l) { const [n, r] = x.split(" "), f = m.wait.get(n); if (f) { m.wait.delete(n); f(+r); } } }); return m;
}
const shutMover = () => { if (mover) { const m = mover; mover = null; try { m.p.stdin.end(); m.p.kill(); } catch {} } };
/* true: done. false: the name is taken. null: this Mac or drive can't do it in one step. */
async function onlyIf(from, to) {
  if (dull || (process.platform !== "darwin" && !process.env.STOW_MOVER)) return null; if (!mover) mover = openMover(); const m = mover, n = String(++m.n), was = await fp.lstat(from);
  const r = await new Promise((ok) => { const t = setTimeout(() => { m.wait.delete(n); try { m.p.kill("SIGKILL"); } catch {} setTimeout(() => ok(null), 50); }, 6000); m.wait.set(n, (v) => { clearTimeout(t); ok(v); }); m.p.stdin.write(JSON.stringify([n, from, to]).replace(/[\u007f-\uffff]/g, (c) => "\\u" + c.charCodeAt(0).toString(16).padStart(4, "0")) + "\n"); });
  if (r === 0) return true; if (r === null && ++movers > 2) dull = true;      // it isn't working on this Mac, so stop asking
  const now = await fp.lstat(to).catch(() => null); if (now && now.ino === was.ino && now.dev === was.dev && !await there(from)) return true; return now && r === -1 ? false : null;
}
/* Gives something a new name on the same drive, and never takes the place of anything. */
async function put(from, to) {
  const s = await fp.lstat(from), d = await fp.lstat(to).catch((e) => { if (e.code === "ENOENT") return null; throw e; });
  if (d) {
    /* The one time that's all right: only the capitals are changing, so both names lead to this same item. The folder's own list settles it, because
       some drives (ExFAT memory sticks) give two different files the same number. */
    const dir = path.dirname(to), a = path.basename(from).normalize("NFC"), n = path.basename(to).normalize("NFC"), list = async () => (await fp.readdir(dir)).map((x) => x.normalize("NFC"));
    if (path.dirname(from) !== dir || a.toLowerCase() !== n.toLowerCase() || d.ino !== s.ino || d.dev !== s.dev || d.size !== s.size || d.birthtimeMs !== s.birthtimeMs) throw new Error(TAKEN);
    if (a !== n) { const l = await list(); if (l.includes(n) || !l.includes(a)) throw new Error(TAKEN); } await fp.rename(from, to);
    if (!(await list()).includes(n)) throw new Error("The name couldn't be changed."); return;
  }
  const r = await onlyIf(from, to); if (r) return; if (r === false) throw new Error(TAKEN);
  /* The other way: hold the name first, which fails if it's taken, then move into it. */
  const taken = (e) => { throw e.code === "EEXIST" ? new Error(TAKEN) : e; };
  if (dirOf(s)) { await fp.mkdir(to).catch(taken); try { await fp.rename(from, to); } catch (e) { await fp.rmdir(to).catch(() => {}); throw /^(ENOTEMPTY|EEXIST|ENOTDIR)$/.test(e.code) ? new Error(TAKEN) : e; } return; }
  const h = await fp.open(to, "wx").catch(taken); let mine; try { mine = await h.stat(); } finally { await h.close(); }
  const still = async () => { const x = await fp.lstat(to).catch(() => null); return !!x && x.ino === mine.ino && x.birthtimeMs === mine.birthtimeMs && x.size === 0; };
  try { if (!await still()) throw new Error(TAKEN); await fp.rename(from, to); } catch (e) { if (await there(from) && await still()) await fp.rm(to, { force: true }).catch(() => {}); throw e; }
}
/* The same, starting from the name you'd like: if it's taken, even at the last moment, the next number is used. */
async function settle(S, from, dir, name, folder) { for (let i = 0; i < 40; i++) { const to = await free(S, dir, name, folder); try { await put(from, to); return to; } catch (e) { if (!/^TAKEN/.test(e.message)) throw e; } } throw new Error(TAKEN); }
const shift = put;

/* ---- Checking a copy ---- */
/* Everything inside: its place, kind, size and when it last changed. macOS's own "._" partner files and .DS_Store come and go between drives, so they're left out. */
async function inside(root, signal) {
  const out = new Map(); let bytes = 0;
  const walk = async (p, rel) => { if (signal && signal.aborted) throw new Error("STOPPED: stopped"); const s = await fp.lstat(p), t = s.isSymbolicLink() ? "l" : s.isDirectory() ? "d" : "f"; if (t === "f") bytes += s.size; out.set(rel.normalize("NFC"), { p, t, s: t === "f" ? s.size : 0, m: s.mtimeMs, i: s.ino }); if (t === "d") for (const n of await fp.readdir(p)) if (!n.startsWith("._") && n !== ".DS_Store") await walk(path.join(p, n), rel + "/" + n); };
  await walk(root, ""); return { all: out, bytes };
}
const alike = (a, b) => a.all.size === b.all.size && [...a.all].every(([k, x]) => { const y = b.all.get(k); return y && y.t === x.t && y.s === x.s; }), unmoved = (a, b) => alike(a, b) && [...a.all].every(([k, x]) => { const y = b.all.get(k); return y.i === x.i && (x.t === "d" || y.m === x.m); });
/* Reads both files all the way through */
async function sameBytes(a, b, signal, seen) {
  const [x, y] = [await fp.open(a, "r"), await fp.open(b, "r")]; try { const A = Buffer.allocUnsafe(1 << 20), B = Buffer.allocUnsafe(1 << 20), fill = async (h, buf) => { let n = 0; while (n < buf.length) { const { bytesRead } = await h.read(buf, n, buf.length - n, null); if (!bytesRead) break; n += bytesRead; } return n; };
    for (;;) { if (signal && signal.aborted) throw new Error("STOPPED: stopped"); const [n, m] = await Promise.all([fill(x, A), fill(y, B)]); if (n !== m || A.compare(B, 0, n, 0, n)) return false; if (!n) return true; if (seen) seen(n); } } finally { await x.close(); await y.close(); }
}

/* The note macOS puts on downloads, so it can check an app before it first opens */
const Q = "com.apple.quarantine";
const noteOf = async (p) => { if (process.platform !== "darwin") return ""; const r = await run("/usr/bin/xattr", ["-p", Q, p]); return r.code ? "" : r.out.trim(); };
/* Passes that note on to everything unpacked or copied. If any of it can't be marked, that's an error, so nothing slips past macOS's checks. */
async function passNote(root, note) {
  if (!note) return;
  const missing = async () => (await run("/usr/bin/find", [root, "!", "-type", "l", "!", "-xattrname", Q, "-print0"])).out.split("\0").filter(Boolean);
  if (!(await missing()).length) return;
  await run("/usr/bin/find", [root, "!", "-type", "l", "!", "-xattrname", Q, "-exec", "/usr/bin/xattr", "-w", Q, note, "{}", "+"]);
  for (const p of await missing()) { const m = (await fp.lstat(p)).mode & 0o7777; await fp.chmod(p, m | 0o600); await run("/usr/bin/xattr", ["-w", Q, note, p]); await fp.chmod(p, m); }
  if ((await missing()).length) throw new Error("FALLBACK: Stow couldn't mark it as a download.");
}
const plist = (xml, key) => [...xml.matchAll(new RegExp(`<key>${key}</key>\\s*<string>([^<]*)</string>`, "g"))].map((m) => m[1].replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&apos;|&#39;/g, "'").replace(/&amp;/g, "&"));
module.exports = { run, there, free, put, shift, settle, keyOf, sameKey, inside, alike, unmoved, sameBytes, shutMover, noteOf, passNote, plist, Q, TAKEN, ONLY };
