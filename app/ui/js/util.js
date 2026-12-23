/* Stow: shared helpers. No page or Mac access in here, so it can be tested on its own. */
(() => {
const Stow = globalThis.Stow = globalThis.Stow || {};

/* ---- Kinds of file ---- */
const KINDS = {
  image:     { label: "Images",        one: "image",        folder: "Images",        color: "#6fb3ff", ext: "jpg jpeg png gif heic heif webp tif tiff bmp svg raw cr2 cr3 nef arw dng psd ai eps ico avif" },
  video:     { label: "Videos",        one: "video",        folder: "Videos",        color: "#8f8cff", ext: "mp4 mov m4v avi mkv webm mpg mpeg wmv flv 3gp mts" },
  audio:     { label: "Audio",         one: "audio file",   folder: "Audio",         color: "#5fd6d0", ext: "mp3 m4a wav aiff aif flac aac ogg opus wma mid midi" },
  pdf:       { label: "PDFs",          one: "PDF",          folder: "PDFs",          color: "#ff8f7a", ext: "pdf" },
  doc:       { label: "Documents",     one: "document",     folder: "Documents",     color: "#a9c4ff", ext: "doc docx pages txt rtf rtfd md odt tex epub mobi" },
  sheet:     { label: "Spreadsheets",  one: "spreadsheet",  folder: "Spreadsheets",  color: "#7fdca0", ext: "xls xlsx xlsm csv tsv numbers ods" },
  slide:     { label: "Presentations", one: "presentation", folder: "Presentations", color: "#f3a6d8", ext: "ppt pptx key odp" },
  drawing:   { label: "Drawings",      one: "drawing",      folder: "Drawings",      color: "#d8e86b", ext: "dwg dxf dwf dwfx dgn dwt rvt rfa ifc skp step stp stl 3mf obj fbx shp landxml" },
  archive:   { label: "Archives",      one: "archive",      folder: "Archives",      color: "#b39ddb", ext: "zip rar 7z tar gz tgz bz2 xz" },
  installer: { label: "Installers",    one: "installer",    folder: "Installers",    color: "#8aa0c8", ext: "dmg pkg mpkg iso xip exe msi apk" },
  code:      { label: "Code",          one: "code file",    folder: "Code",          color: "#66e0ff", ext: "js ts jsx tsx mjs py html htm css json xml yml yaml sh swift c h cpp java rb go rs php sql lsp ipynb toml" },
  app:       { label: "Apps",          one: "app",          folder: "Apps",          color: "#c7d3f0", ext: "app" },
  library:   { label: "Libraries",     one: "library",      folder: "Libraries",     color: "#9fb4e8", ext: "photoslibrary photolibrary musiclibrary tvlibrary imovielibrary fcpbundle logicx band lrlibrary aplibrary theater" },
  other:     { label: "Other",         one: "file",         folder: "Other",         color: "#5b6fa8", ext: "" },
};
const EXT = new Map();
for (const [k, v] of Object.entries(KINDS)) for (const e of v.ext.split(" ")) if (e) EXT.set(e, k);

/* Folders that macOS shows as one item. Stow never looks inside them. */
const PACKAGES = ("app photoslibrary photolibrary musiclibrary tvlibrary imovielibrary fcpbundle logicx band bundle framework plugin " +
  "kext pkg mpkg pages numbers key rtfd xcodeproj xcworkspace playground sparsebundle backupbundle component vst vst3 lrlibrary lrdata " +
  "aplibrary scptd theater download prefpane qlgenerator saver").split(" ");
const isPackage = (name) => PACKAGES.includes(extOf(name));

/* Folders that belong to code projects: thousands of small files nobody sorts by hand. */
const DEV_DIRS = ["node_modules", "__pycache__", "venv", "DerivedData", "bower_components", "Pods"];

function extOf(name) { const i = name.lastIndexOf("."); return i > 0 && i < name.length - 1 ? name.slice(i + 1).toLowerCase() : ""; }
function stemOf(name) { const i = name.lastIndexOf("."); return i > 0 ? name.slice(0, i) : name; }
const kindOf = (name) => EXT.get(extOf(name)) || "other";

/* ---- Paths ---- */
const dirname = (p) => { const i = p.lastIndexOf("/"); return i <= 0 ? "/" : p.slice(0, i); };
const basename = (p) => p.slice(p.lastIndexOf("/") + 1);
const join = (d, n) => (d === "/" ? "/" + n : d + "/" + n);
const within = (p, d) => p === d || p.startsWith(d === "/" ? "/" : d + "/");
const fold = (s) => s.normalize("NFC").toLowerCase();
/* For searching only: the same with accents taken off, so "cafe" finds "Café". Never used to decide whether two names are one file. */
const bare = (s) => fold(s).normalize("NFD").replace(/[\u0300-\u036f]/g, "");
/* The Mac keeps a slash in a name as a colon, because a slash divides folders. People should see, and type, the slash. */
const show = (n) => (n.includes(":") ? n.replace(/:/g, "/") : n);

/* A file or folder name the Mac will accept, or "" */
function cleanName(s) {
  s = String(s).replace(/[\u0000-\u001f\u007f]/g, "").replace(/:/g, "-").replace(/\//g, ":").trim();
  if (!s || s === "." || s === ".." || s.startsWith(".") || new TextEncoder().encode(s).length > 250) return "";
  return s;
}
/* "Documents/Work/2026" typed by a person or suggested by Claude -> safe relative path, or "" */
function cleanRel(s) {
  const parts = String(s).replace(/^~\//, "").split("/").map((x) => x.trim()).filter(Boolean);
  if (!parts.length || parts.length > 8) return "";
  const out = parts.map(cleanName);
  return out.every(Boolean) ? out.join("/") : "";
}
/* "report.pdf" -> "report 2.pdf". A folder has no ending, so "Site visit 22.10.2026" -> "Site visit 22.10.2026 2" */
function numbered(name, n, folder = false) {
  const e = folder ? "" : extOf(name);
  return e ? `${name.slice(0, name.length - e.length - 1)} ${n}.${name.slice(name.length - e.length)}` : `${name} ${n}`;
}

/* ---- Words and numbers ---- */
const nf = new Intl.NumberFormat("en-GB");
const num = (n) => nf.format(Math.round(n));
function size(b) {
  if (b == null || b < 0) return "–";
  if (b < 1000) return b + " B";
  const u = ["KB", "MB", "GB", "TB"]; let i = -1;
  do { b /= 1000; i++; } while (b >= 999.5 && i < u.length - 1);
  return (b < 10 && i > 0 ? b.toFixed(1).replace(/\.0$/, "") : Math.round(b)) + " " + u[i];
}
const plural = (n, one, many) => `${num(n)} ${n === 1 ? one : many || one + "s"}`;
const MONTHS = ["January","February","March","April","May","June","July","August","September","October","November","December"];
const DAY = 864e5;
function startOfDay(t) { const d = new Date(t); d.setHours(0, 0, 0, 0); return d.getTime(); }
function when(t, now = Date.now()) {
  if (!t || t < 0) return "–";
  const d = new Date(t), days = Math.round((startOfDay(now) - startOfDay(t)) / DAY);
  const hm = d.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" });
  if (days === 0) return `Today ${hm}`;
  if (days === 1) return `Yesterday ${hm}`;
  const m = MONTHS[d.getMonth()].slice(0, 3);
  return d.getFullYear() === new Date(now).getFullYear() ? `${d.getDate()} ${m}` : `${d.getDate()} ${m} ${d.getFullYear()}`;
}
function ago(t, now = Date.now()) {
  const d = Math.max(0, Math.floor((now - t) / DAY));
  if (d < 1) return "today"; if (d < 2) return "yesterday"; if (d < 31) return `${d} days ago`;
  if (d < 365) { const m = Math.max(1, Math.round(d / 30.4)); return `${plural(m, "month")} ago`; }
  const y = Math.floor(d / 365.25) || 1; return `${plural(y, "year")} ago`;
}

/* Matching things in the Bin with Stow's record of binning them. A record holds a drive, a number, and the moment the thing was made. Older records have only
   the first two. If several could match, the one that still has its old name is chosen, and if none does, nothing is guessed. */
const binKeys = (id) => { const [d, i, b] = String(id || "").split(":"); return !i ? [] : b && b !== "0" ? [`${i}|${b}`, `${d}:${i}`] : [`${d}:${i}`]; };
const pairUp = (l, name) => { if (!l || !l.length) return undefined; const st = fold(stemOf(name)); return l.find((x) => x.n === name) || (l.length === 1 ? l[0] : l.find((x) => fold(x.n).startsWith(st))); };
function binMap(items) { const m = new Map(); for (const x of items) for (const k of new Set(binKeys(x.id))) m.has(k) ? m.get(k).push(x) : m.set(k, [x]); return (id, from) => pairUp(m.get(binKeys(id)[0]), basename(from)); }
function binLog(history) { const m = new Map(); for (const h of history) if (h.kind === "bin") for (const i of h.items) if (!i.back && i.id) { const k = binKeys(i.id)[0], e = { n: basename(i.from), i, h }; m.has(k) ? m.get(k).push(e) : m.set(k, [e]); } return (id, name) => { for (const k of binKeys(id)) { const l = m.get(k); if (!l) continue; const st = fold(stemOf(name)), e = l.find((x) => x.n === name) || l.find((x) => st.startsWith(fold(stemOf(x.n)))) || (l.length === 1 ? l[0] : null); if (e) return e; } return null; }; }

Object.assign(Stow, { binMap, binLog, KINDS, EXT, PACKAGES, DEV_DIRS, isPackage, extOf, stemOf, kindOf, dirname, basename, join, within, fold, bare, show,
  cleanName, cleanRel, numbered, num, size, plural, when, ago, MONTHS, DAY, startOfDay });
})();
