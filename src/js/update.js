/**
 * Mises à jour automatiques Tauri (signature minisign obligatoire).
 */
import { check } from '@tauri-apps/plugin-updater';
import { relaunch } from '@tauri-apps/plugin-process';

function $(id) {
  return document.getElementById(id);
}

function setBanner(text, mode = 'info') {
  const el = $('update-banner');
  if (!el) return;
  el.hidden = false;
  el.dataset.mode = mode;
  el.querySelector('.update-text').textContent = text;
}

function hideBanner() {
  const el = $('update-banner');
  if (el) el.hidden = true;
}

export async function checkForUpdates({ silent = true } = {}) {
  if (!window.__TAURI__) return;
  try {
    const update = await check();
    if (!update) {
      if (!silent) setBanner('MathÉditeur est à jour.', 'ok');
      return;
    }

    setBanner(
      `Mise à jour ${update.version} disponible — téléchargement…`,
      'info',
    );

    let downloaded = 0;
    let contentLength = 0;
    await update.downloadAndInstall((event) => {
      if (event.event === 'Started') {
        contentLength = event.data.contentLength || 0;
      } else if (event.event === 'Progress') {
        downloaded += event.data.chunkLength || 0;
        if (contentLength > 0) {
          const pct = Math.min(100, Math.round((downloaded / contentLength) * 100));
          setBanner(`Téléchargement de la mise à jour… ${pct} %`, 'info');
        }
      } else if (event.event === 'Finished') {
        setBanner('Installation… redémarrage', 'ok');
      }
    });

    await relaunch();
  } catch (err) {
    console.warn('[updater]', err);
    if (!silent) {
      setBanner(
        `Mise à jour impossible : ${err?.message || err}`,
        'err',
      );
    }
  }
}

export function wireUpdateUi() {
  const btn = $('btn-check-update');
  if (btn) {
    btn.onclick = () => checkForUpdates({ silent: false });
  }
  const dismiss = $('update-dismiss');
  if (dismiss) {
    dismiss.onclick = () => hideBanner();
  }
}
