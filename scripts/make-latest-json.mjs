#!/usr/bin/env node
/**
 * Construit updates/latest.json à partir des .sig Tauri + URLs publiques mathedits.
 *
 * Usage:
 *   node scripts/make-latest-json.mjs \
 *     --version 2.1.0 \
 *     --win-exe path/to/setup.exe \
 *     --win-sig path/to/setup.exe.sig \
 *     --mac-tar path/to/MathEditeur.app.tar.gz \
 *     --mac-sig path/to/MathEditeur.app.tar.gz.sig \
 *     --out download-site/public/updates/latest.json
 */
import fs from "node:fs";
import path from "node:path";

function arg(name) {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 ? process.argv[i + 1] : null;
}

const version = arg("version") || "2.1.0";
const base = (arg("base") || "https://mathedits.up.railway.app/updates").replace(/\/$/, "");
const out = arg("out") || "download-site/public/updates/latest.json";
const notes = arg("notes") || `MathÉditeur ${version} — mises à jour de sécurité et correctifs.`;

function readSig(p) {
  if (!p || !fs.existsSync(p)) return null;
  return fs.readFileSync(p, "utf8").trim();
}

function platformEntry(filePath, sigPath, urlName) {
  const sig = readSig(sigPath);
  if (!sig || !filePath || !fs.existsSync(filePath)) return null;
  return {
    signature: sig,
    url: `${base}/${urlName}`,
  };
}

const platforms = {};

const winExe = arg("win-exe");
const winSig = arg("win-sig") || (winExe ? `${winExe}.sig` : null);
const winEntry = platformEntry(winExe, winSig, path.basename(winExe || "MathEditeur_x64-setup.exe"));
if (winEntry) {
  platforms["windows-x86_64"] = winEntry;
  // Copie vers updates/
  const destDir = path.dirname(out);
  fs.mkdirSync(destDir, { recursive: true });
  fs.copyFileSync(winExe, path.join(destDir, path.basename(winExe)));
  if (fs.existsSync(winSig)) fs.copyFileSync(winSig, path.join(destDir, path.basename(winSig)));
}

const macTar = arg("mac-tar");
const macSig = arg("mac-sig") || (macTar ? `${macTar}.sig` : null);
const macEntry = platformEntry(macTar, macSig, path.basename(macTar || "MathEditeur.app.tar.gz"));
if (macEntry) {
  platforms["darwin-aarch64"] = macEntry;
  const destDir = path.dirname(out);
  fs.mkdirSync(destDir, { recursive: true });
  fs.copyFileSync(macTar, path.join(destDir, path.basename(macTar)));
  if (fs.existsSync(macSig)) fs.copyFileSync(macSig, path.join(destDir, path.basename(macSig)));
}

if (!Object.keys(platforms).length) {
  console.error("Aucun artefact signé fourni.");
  process.exit(1);
}

const manifest = {
  version,
  notes,
  pub_date: new Date().toISOString(),
  platforms,
};

fs.mkdirSync(path.dirname(out), { recursive: true });
fs.writeFileSync(out, JSON.stringify(manifest, null, 2) + "\n");
console.log("Wrote", out);
console.log(JSON.stringify(manifest, null, 2));
