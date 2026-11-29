(() => {
  "use strict";

  const grid = document.getElementById("release-grid");
  const result = document.getElementById("verify-result");
  const fileInput = document.getElementById("file-check");
  const osHint = document.getElementById("os-hint");
  const cta = document.getElementById("cta-primary");

  const ua = navigator.userAgent || "";
  const isMac = /Mac|iPhone|iPad|iPod/.test(navigator.platform) || /Mac OS X/.test(ua);
  const isWin = /Win/.test(navigator.platform) || /Windows/.test(ua);

  function formatBytes(n) {
    if (n < 1024) return `${n} o`;
    if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} Ko`;
    return `${(n / (1024 * 1024)).toFixed(2)} Mo`;
  }

  function escapeHtml(s) {
    return String(s)
      .replaceAll("&", "&amp;")
      .replaceAll("<", "&lt;")
      .replaceAll(">", "&gt;")
      .replaceAll('"', "&quot;");
  }

  async function sha256(buffer) {
    const hash = await crypto.subtle.digest("SHA-256", buffer);
    return [...new Uint8Array(hash)].map((b) => b.toString(16).padStart(2, "0")).join("");
  }

  function card(r) {
    const el = document.createElement("article");
    el.className = "card";
    el.dataset.id = r.id;
    el.innerHTML = `
      <div class="badge">${escapeHtml(r.platform)}</div>
      <h3>${escapeHtml(r.label)}</h3>
      <div class="meta">v${escapeHtml(r.version)} · ${formatBytes(r.bytes)} · ${escapeHtml(r.filename)}</div>
      <div class="hash" title="SHA-256">SHA-256: ${escapeHtml(r.sha256)}</div>
      <div class="actions">
        <a class="btn btn-primary" href="${escapeHtml(r.path)}" download>Télécharger</a>
        <button type="button" class="btn btn-ghost copy-hash" data-hash="${escapeHtml(r.sha256)}">Copier le hash</button>
      </div>
    `;
    return el;
  }

  async function loadManifest() {
    const res = await fetch("/releases/checksums.json", { credentials: "same-origin" });
    if (!res.ok) throw new Error("manifest");
    const data = await res.json();
    grid.replaceChildren();
    for (const r of data.releases) {
      if (r.id === "mac-installer") continue; // lié au flux mac, pas carte principale
      grid.appendChild(card(r));
    }

    // Carte mac installateur helper
    const helper = data.releases.find((r) => r.id === "mac-installer");
    if (helper) {
      const tip = document.createElement("article");
      tip.className = "card";
      tip.innerHTML = `
        <div class="badge">macos</div>
        <h3>Aide installation macOS</h3>
        <div class="meta">À utiliser si Gatekeeper dit « endommagé »</div>
        <div class="hash">SHA-256: ${escapeHtml(helper.sha256)}</div>
        <div class="actions">
          <a class="btn btn-ghost" href="${escapeHtml(helper.path)}" download>Installer.command</a>
          <a class="btn btn-ghost" href="/releases/macos/LISEZMOI-macOS.txt" download>LISEZMOI</a>
        </div>
      `;
      grid.appendChild(tip);
    }

    grid.addEventListener("click", async (e) => {
      const btn = e.target.closest(".copy-hash");
      if (!btn) return;
      try {
        await navigator.clipboard.writeText(btn.dataset.hash);
        btn.textContent = "Copié";
        setTimeout(() => {
          btn.textContent = "Copier le hash";
        }, 1400);
      } catch {
        btn.textContent = "Échec copie";
      }
    });

    if (isMac) {
      osHint.hidden = false;
      osHint.textContent = "Mac détecté → privilégiez le .dmg Apple Silicon, puis Installer.command si besoin.";
      cta.href = "#telechargements";
      const mac = grid.querySelector('[data-id="mac-dmg"] .btn-primary');
      if (mac) cta.href = mac.getAttribute("href");
    } else if (isWin) {
      osHint.hidden = false;
      osHint.textContent = "Windows détecté → l’installateur .exe NSIS est recommandé.";
      const win = grid.querySelector('[data-id="win-exe"] .btn-primary');
      if (win) cta.href = win.getAttribute("href");
    }

    window.__MATH_RELEASES__ = data.releases;
  }

  fileInput.addEventListener("change", async () => {
    result.className = "";
    result.textContent = "Calcul SHA-256…";
    const file = fileInput.files && fileInput.files[0];
    if (!file) {
      result.textContent = "";
      return;
    }
    try {
      const buf = await file.arrayBuffer();
      const digest = await sha256(buf);
      const releases = window.__MATH_RELEASES__ || [];
      const match = releases.find((r) => r.sha256 === digest);
      if (match) {
        result.className = "ok";
        result.textContent = `Authentique : correspond à « ${match.label} » (${match.filename}).`;
      } else {
        result.className = "bad";
        result.textContent = `Hash ${digest} — ne correspond à aucun installateur officiel publié ici.`;
      }
    } catch {
      result.className = "bad";
      result.textContent = "Impossible de vérifier ce fichier dans ce navigateur.";
    }
  });

  loadManifest().catch(() => {
    grid.textContent = "Impossible de charger la liste des installateurs.";
  });
})();
