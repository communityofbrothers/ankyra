/* Shared by the parts below: running one of macOS's own programs, and small safe steps with files. */
const { spawn } = require("child_process"), fs = require("fs"), fp = fs.promises, path = require("path");
const ENV = { HOME: process.env.HOME, USER: process.env.USER, PATH: "/usr/bin:/bin:/usr/sbin:/sbin", TMPDIR: process.env.TMPDIR || "/tmp", LANG: "en_US.UTF-8", LC_ALL: "en_US.UTF-8" };
/* Runs a program with its full address and separate arguments, never through a shell. Resolves {code, out, err}. */
function run(cmd, args, { signal, input, to } = {}) {
  return new Promise((ok, no) => {
    const p = spawn(cmd, args, { stdio: [input == null ? "ignore" : "pipe", to == null ? "pipe" : to, "pipe"], env: ENV, detached: true }); let out = "", err = "";
    if (p.stdout) { p.stdout.setEncoding("utf8"); p.stdout.on("data", (c) => (out += c)); } p.stderr.setEncoding("utf8"); p.stderr.on("data", (c) => { if (err.length < 6000) err += c; });
    p.on("error", no); p.on("close", (code) => (signal && signal.aborted ? no(new Error("STOPPED: stopped")) : ok({ code, out, err })));
    if (input != null) { p.stdin.on("error", () => {}); p.stdin.end(input); }
    if (signal) signal.addEventListener("abort", () => { try { process.kill(-p.pid, "SIGTERM"); } catch { try { p.kill(); } catch {} } }, { once: true });
  });
}
const there = (p) => fp.lstat(p).then(() => true, (e) => { if (e.code === "ENOENT" || e.code === "ENOTDIR") return false; throw e; });
/* A name nothing in the folder is using, so nothing is ever replaced */
async function free(S, dir, name) { for (let i = 1; i < 1000; i++) { const p = S.join(dir, i === 1 ? name : S.numbered(name, i)); if (!await there(p)) return p; } throw new Error("There are too many files with that name."); }
/* Moves without ever replacing: by renaming, or by copying when it's a different drive */
async function shift(from, to) {
  if (await there(to)) throw new Error("Something with that name is already there.");
  try { await fp.rename(from, to); } catch (e) { if (e.code !== "EXDEV") throw e; const r = await run("/bin/mv", ["-n", from, to]); if (r.code || await there(from)) throw new Error("It couldn't be moved to that drive."); }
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
module.exports = { run, there, free, shift, noteOf, passNote, plist, Q };
