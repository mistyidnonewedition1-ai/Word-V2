/**
 * Dictée précise (français).
 * - Tauri macOS : Apple Speech (natif)
 * - Windows / navigateur : Web Speech API
 *
 * Sur macOS, SFSpeechRecognizer envoie surtout des interim ; le « final »
 * peut ne jamais arriver. On commit donc après une courte pause de parole.
 */

const SpeechRec = window.SpeechRecognition || window.webkitSpeechRecognition;
const COMMIT_PAUSE_MS = 900;

function isTauri() {
  return !!window.__TAURI__;
}

export function isDictationAvailable() {
  if (typeof SpeechRec === 'function') return true;
  return isTauri();
}

export class PreciseDictation {
  constructor({ onInterim, onFinal, onError, onStatus }) {
    this.onInterim = onInterim || (() => {});
    this.onFinal = onFinal || (() => {});
    this.onError = onError || (() => {});
    this.onStatus = onStatus || (() => {});
    this.rec = null;
    this.listening = false;
    this._restarting = false;
    this._mode = null;
    this._unsubs = [];
    /** Texte déjà envoyé à onFinal pour l’utterance en cours */
    this._committed = '';
    this._pending = '';
    this._commitTimer = null;
    this._utteranceClosed = false;
  }

  async ensureMicPermission() {
    if (!navigator.mediaDevices?.getUserMedia) return true;
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      stream.getTracks().forEach((t) => t.stop());
      return true;
    } catch {
      this.onError(
        'Micro refusé. Autorise MathÉditeur dans Réglages → Confidentialité et sécurité → Microphone.',
      );
      return false;
    }
  }

  async start(lang = 'fr-FR') {
    if (this.listening) return true;

    if (isTauri()) {
      try {
        const nativeOk = await window.__TAURI__.core.invoke('dictation_available');
        if (nativeOk) {
          await this.ensureMicPermission();
          return await this.startNative(lang);
        }
      } catch {
        // fallback web
      }
    }

    if (typeof SpeechRec === 'function') {
      const micOk = await this.ensureMicPermission();
      if (!micOk) return false;
      return this.startWeb(lang);
    }

    this.onError(
      'Dictée indisponible. Sur Mac : autorise Microphone + Reconnaissance vocale pour MathÉditeur.',
    );
    return false;
  }

  _clearCommitTimer() {
    if (this._commitTimer) {
      clearTimeout(this._commitTimer);
      this._commitTimer = null;
    }
  }

  /** Insère uniquement le delta non encore écrit. */
  _commitText(fullRaw) {
    const full = (fullRaw || '').trim();
    if (!full) return;

    let base = this._committed;
    // Nouvelle phrase si le texte ne prolonge plus l’ancien
    if (base && !full.startsWith(base) && !base.startsWith(full)) {
      base = '';
      this._committed = '';
    }

    let delta = full;
    if (base && full.startsWith(base)) {
      delta = full.slice(base.length).trim();
    } else if (base === full) {
      delta = '';
    }

    if (delta) {
      this.onFinal(polishFrench(delta));
      this._committed = full;
    }
  }

  _onNativeHypothesis(text, isFinal) {
    const t = (text || '').trim();
    if (!isFinal) {
      // Nouvelle utterance après commit
      if (this._utteranceClosed && t) {
        this._committed = '';
        this._utteranceClosed = false;
      }
      this._pending = t;
      this.onInterim(t || 'Écoute…');
      this._clearCommitTimer();
      if (!t) return;
      // Après silence ≈ 0,9 s → écrire dans le document
      this._commitTimer = setTimeout(() => {
        this._commitTimer = null;
        this._commitText(this._pending);
        this._utteranceClosed = true;
        this._pending = '';
        this.onInterim('Écoute…');
      }, COMMIT_PAUSE_MS);
      return;
    }

    // Vrai final Apple (ou flush à l’arrêt)
    this._clearCommitTimer();
    if (this._utteranceClosed && t && this._committed && t.startsWith(this._committed)) {
      // déjà commit via pause — éventuellement un petit delta
      this._utteranceClosed = false;
    }
    this._commitText(t);
    this._utteranceClosed = true;
    this._pending = '';
    this.onInterim('Écoute…');
  }

  async startNative(lang) {
    this._mode = 'native';
    this._committed = '';
    this._pending = '';
    this._clearCommitTimer();
    await this.clearNativeListeners();

    const listen = window.__TAURI__.event.listen;
    this._unsubs.push(
      await listen('dictation-interim', (e) => {
        this._onNativeHypothesis(e.payload?.text || '', false);
      }),
    );
    this._unsubs.push(
      await listen('dictation-final', (e) => {
        this._onNativeHypothesis(e.payload?.text || '', true);
      }),
    );
    this._unsubs.push(
      await listen('dictation-error', (e) => {
        this.onError(e.payload?.error || 'Erreur de dictée');
      }),
    );
    this._unsubs.push(
      await listen('dictation-status', (e) => {
        const s = e.payload?.text;
        if (s === 'listening') {
          this.listening = true;
          this.onStatus('listening');
        } else if (s === 'stopped') {
          this.listening = false;
          this.onStatus('stopped');
        }
      }),
    );

    try {
      await window.__TAURI__.core.invoke('dictation_start', { lang });
      this.listening = true;
      this.onStatus('listening');
      return true;
    } catch (e) {
      await this.clearNativeListeners();
      this.listening = false;
      this.onError(String(e?.message || e));
      this.onStatus('stopped');
      return false;
    }
  }

  async clearNativeListeners() {
    this._clearCommitTimer();
    for (const unlisten of this._unsubs) {
      try {
        if (typeof unlisten === 'function') unlisten();
      } catch { /* ignore */ }
    }
    this._unsubs = [];
  }

  startWeb(lang = 'fr-FR') {
    this._mode = 'web';
    this.rec = new SpeechRec();
    this.rec.lang = lang;
    this.rec.continuous = true;
    this.rec.interimResults = true;
    this.rec.maxAlternatives = 3;

    this.rec.onstart = () => {
      this.listening = true;
      this.onStatus('listening');
    };

    this.rec.onend = () => {
      if (this.listening && !this._restarting) {
        this._restarting = true;
        try {
          this.rec.start();
        } catch {
          this.listening = false;
          this.onStatus('stopped');
        }
        this._restarting = false;
      } else if (!this.listening) {
        this.onStatus('stopped');
      }
    };

    this.rec.onerror = (e) => {
      const map = {
        'not-allowed': 'Micro refusé. Autorise le microphone pour MathÉditeur.',
        'no-speech': 'Aucune parole détectée — continue à parler.',
        'audio-capture': 'Aucun microphone trouvé.',
        network: 'La reconnaissance vocale nécessite une connexion (moteur système).',
        aborted: null,
      };
      const msg = map[e.error];
      if (e.error === 'aborted') return;
      if (msg) this.onError(msg);
      if (e.error === 'not-allowed' || e.error === 'audio-capture') {
        this.listening = false;
        this.onStatus('stopped');
      }
    };

    this.rec.onresult = (event) => {
      let interim = '';
      const finals = [];
      for (let i = event.resultIndex; i < event.results.length; i++) {
        const res = event.results[i];
        const best = pickBestAlternative(res);
        if (res.isFinal) finals.push(best);
        else interim += best;
      }
      if (interim) this.onInterim(interim);
      finals.forEach((t) => {
        const cleaned = polishFrench(t);
        if (cleaned) this.onFinal(cleaned);
      });
    };

    try {
      this.rec.start();
      return true;
    } catch (e) {
      this.onError(String(e.message || e));
      return false;
    }
  }

  async stop() {
    // Flush le texte en attente avant d’arrêter
    this._clearCommitTimer();
    if (this._pending) {
      this._commitText(this._pending);
      this._pending = '';
      this._utteranceClosed = true;
    }
    this.listening = false;
    if (this._mode === 'native' && isTauri()) {
      try {
        await window.__TAURI__.core.invoke('dictation_stop');
      } catch { /* ignore */ }
      await this.clearNativeListeners();
    } else {
      try {
        this.rec?.stop();
      } catch { /* ignore */ }
    }
    this.onStatus('stopped');
    this.onInterim('');
  }

  async toggle(lang = 'fr-FR') {
    if (this.listening) {
      await this.stop();
      return false;
    }
    return this.start(lang);
  }
}

function pickBestAlternative(result) {
  let best = result[0];
  let bestConf = best.confidence ?? 0;
  for (let i = 1; i < result.length; i++) {
    const c = result[i].confidence ?? 0;
    if (c > bestConf) {
      best = result[i];
      bestConf = c;
    }
  }
  return (best?.transcript || '').trim();
}

function polishFrench(text) {
  let t = text.trim();
  if (!t) return '';
  t = t.replace(/\s+([?!:;])/g, '\u00a0$1');
  t = t.replace(/\s+,/g, ',');
  t = t.replace(/\s+\./g, '.');
  if (/^[a-zàâäéèêëïîôùûüç]/.test(t)) {
    t = t.charAt(0).toUpperCase() + t.slice(1);
  }
  t = t.replace(/([.!?])([A-Za-zÀ-ÿ])/g, '$1 $2');
  return t;
}
