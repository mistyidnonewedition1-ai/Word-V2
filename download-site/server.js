/**
 * MathÉditeur — serveur de téléchargement durci
 * - Aucune dépendance npm (surface d’attaque minimale)
 * - Whitelist stricte des fichiers téléchargeables
 * - En-têtes de sécurité HTTP complets
 * - Rate limiting mémoire
 * - Pas de listing de répertoire
 */
import http from "node:http";
import fs from "node:fs";
import fsp from "node:fs/promises";
import path from "node:path";
import crypto from "node:crypto";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PUBLIC = path.join(__dirname, "public");
const PORT = Number(process.env.PORT) || 8080;

const MIME = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".txt": "text/plain; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".ico": "image/x-icon",
  ".exe": "application/vnd.microsoft.binary",
  ".msi": "application/octet-stream",
  ".dmg": "application/x-apple-diskimage",
  ".command": "application/x-sh",
  ".zip": "application/zip",
  ".sig": "text/plain; charset=utf-8",
  ".gz": "application/gzip",
};

/** Fichiers autorisés en téléchargement (hors pages statiques). */
const DOWNLOAD_ALLOW = new Set([
  "/releases/windows/MathEditeur_2.0.0_x64-setup.exe",
  "/releases/windows/MathEditeur_2.0.0_x64.msi",
  "/releases/windows/MathEditeur_2.1.0_x64-setup.exe",
  "/releases/macos/MathEditeur_2.0.2_Apple-Silicon.dmg",
  "/releases/macos/Installer.command",
  "/releases/macos/LISEZMOI-macOS.txt",
  "/releases/checksums.json",
]);

const UPDATE_EXTS = new Set([".json", ".exe", ".msi", ".sig", ".gz", ".zip", ".dmg", ".tar"]);

function isUpdatePath(urlPath) {
  if (!urlPath.startsWith("/updates/")) return false;
  if (urlPath.includes("..")) return false;
  const base = path.posix.basename(urlPath);
  if (!base || base.startsWith(".")) return false;
  // .tar.gz → check last meaningful ext
  if (urlPath.endsWith(".tar.gz") || urlPath.endsWith(".tar.gz.sig")) return true;
  const ext = path.posix.extname(urlPath).toLowerCase();
  return UPDATE_EXTS.has(ext);
}

const PAGE_ALLOW = new Set([
  "/",
  "/index.html",
  "/styles.css",
  "/verify.js",
  "/favicon.svg",
  "/robots.txt",
  "/security.txt",
]);

const rateMap = new Map();
const RATE_WINDOW_MS = 60_000;
const RATE_MAX = 90;

function clientIp(req) {
  const xf = req.headers["x-forwarded-for"];
  if (typeof xf === "string" && xf.length) return xf.split(",")[0].trim();
  return req.socket.remoteAddress || "unknown";
}

function rateLimit(ip) {
  const now = Date.now();
  let bucket = rateMap.get(ip);
  if (!bucket || now - bucket.start > RATE_WINDOW_MS) {
    bucket = { start: now, count: 0 };
    rateMap.set(ip, bucket);
  }
  bucket.count += 1;
  return bucket.count <= RATE_MAX;
}

function securityHeaders(nonce) {
  const csp = [
    "default-src 'none'",
    `script-src 'nonce-${nonce}' 'strict-dynamic'`,
    "style-src 'self'",
    "img-src 'self' data:",
    "font-src 'self'",
    "connect-src 'self'",
    "base-uri 'none'",
    "form-action 'self'",
    "frame-ancestors 'none'",
    "object-src 'none'",
    "upgrade-insecure-requests",
  ].join("; ");

  return {
    "Content-Security-Policy": csp,
    "Strict-Transport-Security": "max-age=63072000; includeSubDomains; preload",
    "X-Content-Type-Options": "nosniff",
    "X-Frame-Options": "DENY",
    "Referrer-Policy": "no-referrer",
    "Permissions-Policy":
      "accelerometer=(), camera=(), geolocation=(), gyroscope=(), magnetometer=(), microphone=(), payment=(), usb=()",
    "Cross-Origin-Opener-Policy": "same-origin",
    "Cross-Origin-Resource-Policy": "same-origin",
    "X-DNS-Prefetch-Control": "off",
    "Cache-Control": "no-store",
  };
}

function safeResolve(urlPath) {
  const decoded = decodeURIComponent(urlPath.split("?")[0]);
  if (decoded.includes("\0") || decoded.includes("..")) return null;
  const normalized = path.posix.normalize(decoded);
  if (!normalized.startsWith("/")) return null;
  const abs = path.join(PUBLIC, normalized.slice(1));
  if (!abs.startsWith(PUBLIC)) return null;
  return { urlPath: normalized, abs };
}

async function sendFile(res, abs, urlPath, headers, asDownload) {
  const st = await fsp.stat(abs);
  if (!st.isFile()) {
    res.writeHead(404, headers);
    res.end("Not found");
    return;
  }
  const ext = path.extname(abs).toLowerCase();
  const type = MIME[ext] || "application/octet-stream";
  const out = {
    ...headers,
    "Content-Type": type,
    "Content-Length": st.size,
    "X-Content-Type-Options": "nosniff",
  };
  if (asDownload) {
    out["Content-Disposition"] = `attachment; filename="${path.basename(abs)}"`;
    out["Cache-Control"] = "public, max-age=300, immutable";
  } else if (ext === ".html") {
    out["Cache-Control"] = "no-store";
  } else {
    out["Cache-Control"] = "public, max-age=3600";
  }
  res.writeHead(200, out);
  fs.createReadStream(abs).pipe(res);
}

async function handle(req, res) {
  const ip = clientIp(req);
  if (!rateLimit(ip)) {
    res.writeHead(429, { "Content-Type": "text/plain; charset=utf-8", "Retry-After": "60" });
    res.end("Trop de requêtes. Réessayez dans une minute.");
    return;
  }

  if (req.method !== "GET" && req.method !== "HEAD") {
    res.writeHead(405, { Allow: "GET, HEAD" });
    res.end("Method Not Allowed");
    return;
  }

  const nonce = crypto.randomBytes(16).toString("base64url");
  const headers = securityHeaders(nonce);

  let urlPath = req.url || "/";
  if (urlPath === "/") urlPath = "/index.html";

  const resolved = safeResolve(urlPath);
  if (!resolved) {
    res.writeHead(400, headers);
    res.end("Bad request");
    return;
  }

  const isDownload =
    DOWNLOAD_ALLOW.has(resolved.urlPath) || isUpdatePath(resolved.urlPath);
  const isPage = PAGE_ALLOW.has(resolved.urlPath) || resolved.urlPath === "/index.html";

  if (!isDownload && !isPage) {
    res.writeHead(404, { ...headers, "Content-Type": "text/plain; charset=utf-8" });
    res.end("Not found");
    return;
  }

  try {
    if (resolved.urlPath.endsWith(".html") || resolved.urlPath === "/index.html") {
      let html = await fsp.readFile(resolved.abs, "utf8");
      html = html.replaceAll("%%CSP_NONCE%%", nonce);
      const buf = Buffer.from(html, "utf8");
      res.writeHead(200, {
        ...headers,
        "Content-Type": "text/html; charset=utf-8",
        "Content-Length": buf.length,
      });
      if (req.method === "HEAD") {
        res.end();
        return;
      }
      res.end(buf);
      return;
    }

    if (req.method === "HEAD") {
      const st = await fsp.stat(resolved.abs);
      res.writeHead(200, {
        ...headers,
        "Content-Type": MIME[path.extname(resolved.abs).toLowerCase()] || "application/octet-stream",
        "Content-Length": st.size,
      });
      res.end();
      return;
    }

    await sendFile(res, resolved.abs, resolved.urlPath, headers, isDownload);
  } catch {
    res.writeHead(404, { ...headers, "Content-Type": "text/plain; charset=utf-8" });
    res.end("Not found");
  }
}

const server = http.createServer((req, res) => {
  handle(req, res).catch(() => {
    if (!res.headersSent) res.writeHead(500);
    res.end("Server error");
  });
});

server.listen(PORT, "0.0.0.0", () => {
  console.log(`MathÉditeur download server on :${PORT}`);
});
