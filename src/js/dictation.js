/**
 * Dictée IA précise (français) via Web Speech API.
 * N'insère que les résultats finaux (pas les hypothèses temporaires).
 */

const SpeechRec = window.SpeechRecognition || window.webkitSpeechRecognition;

export function isDictationAvailable() {
  return typeof SpeechRec === 'function';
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
  }

  start(lang = 'fr-FR') {
    if (!isDictationAvailable()) {
      this.onError('La dictée n’est pas disponible sur ce système. Installez la reconnaissance vocale Windows (français).');
      return false;
    }
    if (this.listening) return true;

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
        // Relance automatique pour une dictée continue stable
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
        'not-allowed': 'Micro refusé. Autorisez le microphone pour MathÉditeur.',
        'no-speech': 'Aucune parole détectée — continuez à parler.',
        'audio-capture': 'Aucun microphone trouvé.',
        'network': 'La reconnaissance vocale nécessite une connexion (moteur système).',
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
      let finals = [];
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

  stop() {
    this.listening = false;
    try {
      this.rec?.stop();
    } catch { /* ignore */ }
    this.onStatus('stopped');
    this.onInterim('');
  }

  toggle(lang = 'fr-FR') {
    if (this.listening) {
      this.stop();
      return false;
    }
    return this.start(lang);
  }
}

function pickBestAlternative(result) {
  // Choisir l’hypothèse avec le meilleur score de confiance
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

/** Normalisation légère pour un français plus exact (sans inventer de mots). */
function polishFrench(text) {
  let t = text.trim();
  if (!t) return '';
  // Espaces autour ponctuation française
  t = t.replace(/\s+([?!:;])/g, '\u00a0$1');
  t = t.replace(/\s+,/g, ',');
  t = t.replace(/\s+\./g, '.');
  // Majuscule en début si phrase complète
  if (/^[a-zàâäéèêëïîôùûüç]/.test(t)) {
    t = t.charAt(0).toUpperCase() + t.slice(1);
  }
  // Espace après ponctuation si manquant
  t = t.replace(/([.!?])([A-Za-zÀ-ÿ])/g, '$1 $2');
  return t;
}
