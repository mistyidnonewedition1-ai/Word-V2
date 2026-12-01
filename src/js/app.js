import { render, GR, esc } from './equations.js';
import { chartSVG, synSVG, num } from './charts.js';
import { UndoStack } from './undo.js';
import { PreciseDictation, isDictationAvailable } from './dictation.js';
import {
  buildPdfBytes,
  buildPngBytes,
  buildHtmlString,
  buildRtfString,
  buildDocxBlob,
  EXPORT_FORMATS,
} from './export.js';

const $ = (id) => document.getElementById(id);
const doc = $('doc');
const invoke = (cmd, args) => window.__TAURI__?.core?.invoke(cmd, args);
const isTauri = () => !!window.__TAURI__;

const state = {
  path: null,
  dirty: false,
  zoom: 1,
  paper: 'seyes',
  theme: 'dark',
  pageWhite: false,
  angle: 'DEG',
  ans: 0,
  mem: 0,
  autosaveSec: 30,
  exam: false,
  examCode: '',
  examEnd: 0,
  figureN: 1,
};

const undo = new UndoStack(200);
let savedRange = null;
let editing = null;
let curCh = null;
let curSy = null;
let suppressInput = false;

/* ---------- Thème / feuille / zoom ---------- */
function applyTheme(t) {
  state.theme = t;
  let resolved = t;
  if (t === 'system') {
    resolved = window.matchMedia('(prefers-color-scheme: light)').matches ? 'light' : 'dark';
  }
  document.documentElement.setAttribute('data-theme', resolved);
  $('theme-select').value = t;
  $('set-theme').value = t;
  localStorage.setItem('me_theme', t);
}

function applyPaper(p) {
  state.paper = p;
  const base = p === 'seyes' ? 'seyes' : p;
  doc.className = base + (state.pageWhite ? ' page-white' : '');
  $('paper-type').value = p === 'seyes' ? 'seyes' : p;
}

function applyPageWhite(on) {
  state.pageWhite = !!on;
  doc.classList.toggle('page-white', state.pageWhite);
  const chk = $('chk-page-white');
  const set = $('set-page-white');
  const btn = $('btn-page-white');
  if (chk) chk.checked = state.pageWhite;
  if (set) set.checked = state.pageWhite;
  if (btn) btn.classList.toggle('main', state.pageWhite);
  localStorage.setItem('me_page_white', state.pageWhite ? '1' : '0');
  // Couleur d'encre du ruban adaptée si page blanche
  if (state.pageWhite && $('ink-color').value.toLowerCase() === '#e7eaf3') {
    $('ink-color').value = '#1a2030';
  }
}

function applyZoom(z) {
  state.zoom = Math.min(2, Math.max(0.5, z));
  doc.style.transform = `scale(${state.zoom})`;
  const pct = Math.round(state.zoom * 100);
  $('zoom-label').textContent = `${pct} %`;
  $('st-zoom').textContent = `Zoom ${pct} %`;
}

/* ---------- Undo / dirty / status ---------- */
function markDirty() {
  state.dirty = true;
  $('st-save').textContent = 'Non enregistré';
  $('st-save').classList.remove('ok');
  updateWordCount();
}

function markSaved() {
  state.dirty = false;
  $('st-save').textContent = 'Enregistré';
  $('st-save').classList.add('ok');
}

function pushHistory() {
  undo.snapshot(doc.innerHTML);
  $('btn-undo').disabled = !undo.canUndo();
  $('btn-redo').disabled = !undo.canRedo();
}

function restoreSnapshot(snap) {
  if (!snap) return;
  suppressInput = true;
  doc.innerHTML = snap.html;
  suppressInput = false;
  refreshDraggables();
  $('btn-undo').disabled = !undo.canUndo();
  $('btn-redo').disabled = !undo.canRedo();
  markDirty();
}

function updateWordCount() {
  const t = doc.innerText || '';
  const words = t.trim() ? t.trim().split(/\s+/).length : 0;
  $('st-words').textContent = `${words} mot${words > 1 ? 's' : ''}`;
}

/* ---------- Sélection / insertion ---------- */
function rememberSel() {
  const s = getSelection();
  if (s.rangeCount && doc.contains(s.anchorNode)) savedRange = s.getRangeAt(0).cloneRange();
}

function putInline(node) {
  doc.focus();
  const s = getSelection();
  let r = savedRange;
  if (!r || !doc.contains(r.commonAncestorContainer)) {
    r = document.createRange();
    r.selectNodeContents(doc);
    r.collapse(false);
  }
  s.removeAllRanges();
  s.addRange(r);
  r.deleteContents();
  r.insertNode(node);
  r = document.createRange();
  r.setStartAfter(node);
  r.collapse(true);
  s.removeAllRanges();
  s.addRange(r);
  savedRange = r.cloneRange();
  pushHistory();
  markDirty();
}

function putBlock(node) {
  let c = savedRange && doc.contains(savedRange.commonAncestorContainer) ? savedRange.commonAncestorContainer : null;
  while (c && c.parentNode !== doc && c !== doc) c = c.parentNode;
  const p = document.createElement('p');
  p.innerHTML = '<br>';
  if (c && c !== doc) c.after(node);
  else doc.append(node);
  node.after(p);
  const r = document.createRange();
  r.setStart(p, 0);
  r.collapse(true);
  savedRange = r;
  refreshDraggables();
  pushHistory();
  markDirty();
}

/* ---------- Équations ---------- */
function eqNode(s, block) {
  const sp = document.createElement('span');
  sp.className = `eq${block ? ' blk' : ''}`;
  sp.contentEditable = 'false';
  sp.dataset.src = s;
  sp.innerHTML = render(s, block);
  return sp;
}

function previewEq() {
  const src = $('src');
  const pv = $('pv');
  if (!src.value.trim()) {
    pv.className = 'err';
    pv.textContent = 'Aperçu de l’équation';
    return;
  }
  try {
    pv.className = '';
    pv.innerHTML = render(src.value, false);
  } catch {
    pv.className = 'err';
    pv.textContent = 'Équation incomplète';
  }
}

function stopEdit() {
  if (editing) editing.classList.remove('on');
  editing = null;
  $('del').style.display = 'none';
  $('ins').textContent = 'Insérer';
}

function insertEq() {
  if (!$('src').value.trim()) return;
  if (editing) {
    editing.dataset.src = $('src').value;
    editing.classList.toggle('blk', $('blk').checked);
    editing.innerHTML = render($('src').value, $('blk').checked);
    stopEdit();
  } else {
    putInline(eqNode($('src').value, $('blk').checked));
  }
  $('src').value = '';
  previewEq();
  pushHistory();
  markDirty();
}

/* ---------- Tableaux ---------- */
function mkTable(h, rows, cols) {
  const t = document.createElement('table');
  const n = h ? h.length : cols;
  let s = `<tr>${Array.from({ length: n }, (_, i) => `<th>${h ? esc(h[i]) : ''}</th>`).join('')}</tr>`;
  for (let i = 1; i < rows; i++) s += `<tr>${'<td><br></td>'.repeat(n)}</tr>`;
  t.innerHTML = s;
  return t;
}

function curCell() {
  if (!savedRange) return null;
  let n = savedRange.commonAncestorContainer;
  n = n.nodeType === 1 ? n : n.parentElement;
  return n && doc.contains(n) ? n.closest('td,th') : null;
}

/* ---------- Graphiques / synoptiques ---------- */
const PH = {
  bar: 'Catégorie;Série 1\nCaméra;1200\nSon;800',
  func: '20*log10(1/sqrt(1+(x/1000)^2))',
  pie: 'Poste;Valeur\nImage;40\nSon;25\nMontage;35',
};

function cget() {
  return {
    type: $('ct').value,
    title: $('cti').value,
    xl: $('cxl').value,
    yl: $('cyl').value,
    data: $('cd').value,
    logx: $('clg').checked,
    x0: num($('cx0').value),
    x1: num($('cx1').value),
  };
}

function cref() {
  const c = cget();
  $('cfn').style.display = c.type === 'func' || c.type === 'scatter' ? 'flex' : 'none';
  try {
    $('cpv').innerHTML = chartSVG(c.data.trim() ? c : { ...c, data: PH[c.type] || PH.bar });
  } catch {
    $('cpv').textContent = 'Données incomplètes';
  }
}

function sref() {
  const c = { t: $('sd').value, v: $('sv').checked };
  try {
    $('spv').innerHTML = synSVG(c.t.trim() ? c : { t: '(Micro) -XLR-> Console -> (Enceintes)', v: false });
  } catch {
    $('spv').textContent = 'Synoptique incomplet';
  }
}

/* ---------- Outils (Rust) ---------- */
const TOOLS = [
  { id: 'sum_db', cat: 'Son', n: 'Somme de niveaux dB', fields: [['Niveaux (;)', '80;83']], text: true },
  { id: 'diff_db', cat: 'Son', n: 'Différence de niveaux', fields: [['L1', 90], ['L2', 80]] },
  { id: 'voltage_db', cat: 'Son', n: 'Rapport tension → dB', fields: [['U2/U1', 2]] },
  { id: 'power_db', cat: 'Son', n: 'Rapport puissance → dB', fields: [['P2/P1', 2]] },
  { id: 'spl_distance', cat: 'Acoustique', n: 'Niveau vs distance', fields: [['L à 1 m', 90], ['Distance m', 8]] },
  { id: 'wavelength', cat: 'Acoustique', n: 'Longueur d’onde', fields: [['f Hz', 1000]] },
  { id: 'delay_ms_m', cat: 'Son', n: 'Retard ms → m', fields: [['ms', 10]] },
  { id: 'delay_m_ms', cat: 'Son', n: 'Distance m → ms', fields: [['m', 3.43]] },
  { id: 'note_freq', cat: 'Son', n: 'Note MIDI → Hz', fields: [['Note MIDI', 69]] },
  { id: 'room_modes', cat: 'Acoustique', n: 'Modes de pièce', fields: [['Lx', 5], ['Ly', 4], ['Lz', 2.5]] },
  { id: 'snr', cat: 'Son', n: 'Rapport signal/bruit', fields: [['Signal dB', 90], ['Bruit dB', 50]] },
  { id: 'dynamic_bits', cat: 'Numérique', n: 'Dynamique selon bits', fields: [['Bits', 24]] },
  { id: 'nyquist', cat: 'Numérique', n: 'Fréquence de Nyquist', fields: [['fe Hz', 48000]] },
  { id: 'audio_pcm', cat: 'Numérique', n: 'Taille fichier audio PCM', fields: [['fe', 48000], ['bits', 24], ['canaux', 2], ['min', 60]] },
  { id: 'video_size', cat: 'Numérique', n: 'Taille fichier vidéo', fields: [['Mb/s', 50], ['min', 10]] },
  { id: 'timecode', cat: 'Numérique', n: 'Durée → timecode', fields: [['fps', 25], ['s', 90]] },
  { id: 'fov', cat: 'Image', n: 'Champ selon focale', fields: [['f mm', 35], ['capteur mm', 36]] },
  { id: 'dof_approx', cat: 'Image', n: 'Hyperfocale approx.', fields: [['f mm', 50], ['N', 2.8], ['d m', 5]] },
  { id: 'exposure_ev', cat: 'Image', n: 'Exposition EV', fields: [['N', 5.6], ['t s', 0.01], ['ISO', 400]] },
  { id: 'ohm', cat: 'Électricité', n: 'Loi d’Ohm I=U/R', fields: [['U V', 12], ['R Ω', 8]] },
  { id: 'power_elec', cat: 'Électricité', n: 'Puissance P=U×I', fields: [['U V', 230], ['I A', 2]] },
  { id: 'cable_att', cat: 'Électricité', n: 'Atténuation câble', fields: [['dB/100m', 3], ['L m', 50]] },
  { id: 'sabine', cat: 'Acoustique', n: 'TR Sabine', fields: [['V m³', 200], ['A m²', 40]] },
  { id: 'disk_rushes', cat: 'Production', n: 'Espace rushes', fields: [['Mb/s', 100], ['heures', 2]] },
  { id: 'budget_tva', cat: 'Production', n: 'Budget + TVA', fields: [['HT €', 1000], ['TVA %', 20]] },
  { id: 'convert_level', cat: 'Son', n: 'Convertisseur V / dBu / dBV', fields: [['Volts', 1.228]] },
];

function buildTools(filter = '') {
  const box = $('cl');
  box.innerHTML = '';
  const q = filter.trim().toLowerCase();
  TOOLS.filter((t) => !q || t.n.toLowerCase().includes(q) || t.cat.toLowerCase().includes(q)).forEach((t) => {
    const d = document.createElement('details');
    d.innerHTML = `<summary>${t.cat} — ${t.n}</summary>`;
    const cb = document.createElement('div');
    cb.className = 'cb';
    const ins = t.fields.map(([l, v]) => {
      const lab = document.createElement('label');
      lab.className = 'lb';
      lab.append(l);
      const i = document.createElement('input');
      i.type = 'text';
      i.value = v;
      lab.append(i);
      cb.append(lab);
      return i;
    });
    const out = document.createElement('div');
    out.className = 'res';
    const formula = document.createElement('p');
    formula.className = 'hint';
    const run = async () => {
      if (!isTauri()) {
        out.textContent = '(Lancez via Tauri pour les calculs Rust)';
        return;
      }
      const payload = {
        id: t.id,
        inputs: t.text ? [] : ins.map((i) => num(i.value)),
        textInputs: t.text ? [ins[0].value] : null,
      };
      const r = await invoke('tool_run', { req: payload });
      out.textContent = r.text;
      formula.textContent = r.formula || '';
    };
    ins.forEach((i) => (i.oninput = run));
    run();
    cb.append(out, formula);
    const row = document.createElement('div');
    row.className = 'row';
    const b = document.createElement('button');
    b.className = 'main';
    b.textContent = 'Insérer';
    b.onclick = () => putInline(document.createTextNode(out.textContent + ' '));
    row.append(b);
    cb.append(row);
    d.append(cb);
    box.append(d);
  });
}

/* ---------- Fichiers ---------- */
function currentDocument() {
  return {
    version: 2,
    title: state.path ? state.path.split(/[/\\]/).pop() : 'Document sans titre',
    html: doc.innerHTML,
    paper: state.paper,
    theme: state.theme,
    pageWhite: state.pageWhite,
    zoom: state.zoom,
    images: {},
    createdAt: new Date().toISOString(),
    modifiedAt: new Date().toISOString(),
  };
}

async function saveTo(path) {
  if (!isTauri()) {
    const blob = new Blob([JSON.stringify(currentDocument(), null, 2)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = 'document.mathed';
    a.click();
    markSaved();
    return;
  }
  await invoke('document_save', { payload: { path, document: currentDocument() } });
  state.path = path;
  $('st-path').textContent = path;
  markSaved();
}

async function save() {
  if (state.path) return saveTo(state.path);
  return saveAs();
}

async function saveAs() {
  if (!isTauri()) return saveTo('document.mathed');
  const { save } = window.__TAURI__.dialog;
  const path = await save({
    defaultPath: 'document.mathed',
    filters: [{ name: 'MathÉditeur', extensions: ['mathed'] }],
  });
  if (path) await saveTo(path);
}

async function openDoc() {
  if (!isTauri()) return;
  const { open } = window.__TAURI__.dialog;
  const path = await open({
    multiple: false,
    filters: [
      { name: 'MathÉditeur', extensions: ['mathed', 'html'] },
    ],
  });
  if (!path) return;
  const d = await invoke('document_load', { path });
  suppressInput = true;
  doc.innerHTML = d.html;
  applyPaper(d.paper || 'seyes');
  applyPageWhite(!!d.pageWhite);
  applyZoom(d.zoom || 1);
  suppressInput = false;
  state.path = path;
  $('st-path').textContent = path;
  undo.clear();
  pushHistory();
  refreshDraggables();
  markSaved();
}

function bytesToBase64(bytes) {
  const u8 = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  let s = '';
  const chunk = 0x8000;
  for (let i = 0; i < u8.length; i += chunk) {
    s += String.fromCharCode(...u8.subarray(i, i + chunk));
  }
  return btoa(s);
}

async function blobToUint8(blob) {
  const buf = await blob.arrayBuffer();
  return new Uint8Array(buf);
}

async function saveExportBytes(path, bytes) {
  if (isTauri()) {
    await invoke('write_binary_file', {
      path,
      dataBase64: bytesToBase64(bytes),
    });
    return;
  }
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([bytes]));
  a.download = path.split(/[/\\]/).pop() || 'export.bin';
  a.click();
  URL.revokeObjectURL(a.href);
}

async function saveExportText(path, text, mime = 'text/plain') {
  if (isTauri()) {
    await invoke('write_text_file', { path, contents: text });
    return;
  }
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([text], { type: mime }));
  a.download = path.split(/[/\\]/).pop() || 'export.txt';
  a.click();
  URL.revokeObjectURL(a.href);
}

async function pickExportPath(fmt) {
  const def = `document.${fmt.ext}`;
  if (!isTauri()) return def;
  const { save } = window.__TAURI__.dialog;
  return save({
    defaultPath: def,
    filters: [{ name: fmt.label, extensions: [fmt.ext] }],
  });
}

async function exportAs(formatId) {
  const fmt = EXPORT_FORMATS.find((f) => f.id === formatId) || EXPORT_FORMATS[0];
  $('export-menu').hidden = true;
  $('st-save').textContent = `Export ${fmt.ext.toUpperCase()}…`;
  $('st-save').classList.remove('ok');
  try {
    const path = await pickExportPath(fmt);
    if (!path) {
      $('st-save').textContent = state.dirty ? 'Non enregistré' : 'Enregistré';
      return;
    }
    if (fmt.id === 'pdf') {
      const buf = await buildPdfBytes(doc);
      await saveExportBytes(path, new Uint8Array(buf));
    } else if (fmt.id === 'png') {
      const bytes = await buildPngBytes(doc);
      await saveExportBytes(path, bytes);
    } else if (fmt.id === 'docx') {
      const blob = await buildDocxBlob(doc);
      await saveExportBytes(path, await blobToUint8(blob));
    } else if (fmt.id === 'html') {
      await saveExportText(path, buildHtmlString(doc, 'Document MathÉditeur'), 'text/html');
    } else if (fmt.id === 'rtf') {
      await saveExportText(path, buildRtfString(doc), 'application/rtf');
    }
    markSaved();
    $('st-save').textContent = `Exporté (.${fmt.ext})`;
    $('st-save').classList.add('ok');
  } catch (e) {
    console.error(e);
    alert(`Échec de l’export : ${e?.message || e}`);
    $('st-save').textContent = 'Erreur export';
  }
}

function toggleExportMenu() {
  const m = $('export-menu');
  m.hidden = !m.hidden;
}

function newDoc() {
  if (state.dirty && !confirm('Document modifié. Continuer sans enregistrer ?')) return;
  doc.innerHTML = '<h2>Nouveau document</h2><p>Écrivez votre texte ici. Alt+= pour une équation. Exemple : </p>';
  doc.querySelector('p').append(eqNode('E_c = 1/2 m v^2', false), document.createTextNode('.'));
  state.path = null;
  $('st-path').textContent = 'Document sans titre';
  undo.clear();
  pushHistory();
  markDirty();
}

/* ---------- Calculatrice ---------- */
async function calcEval(expr) {
  if (!isTauri()) {
    try {
      // fallback minimal
      // eslint-disable-next-line no-new-func
      const v = Function(`"use strict"; const pi=Math.PI,e=Math.E; return (${expr})`)();
      return { ok: true, value: v, display: String(v) };
    } catch (e) {
      return { ok: false, display: String(e.message), error: String(e.message) };
    }
  }
  return invoke('calc_evaluate', {
    req: { expression: expr, angleMode: state.angle, ans: state.ans },
  });
}

function setupCalc() {
  const keys = [
    'C', 'DEG', 'Ans', '←', '÷',
    'sin', 'cos', 'tan', '(', ')',
    '7', '8', '9', '×', '√',
    '4', '5', '6', '−', 'x²',
    '1', '2', '3', '+', 'π',
    '0', ',', 'EXP', '=', 'dB20',
    'log', 'ln', 'n!', 'dB10', 'invdB',
  ];
  const box = $('calc-keys');
  let expr = '';
  const disp = $('calc-disp');
  const setDisp = (t) => { disp.textContent = t; };
  keys.forEach((k) => {
    const b = document.createElement('button');
    b.textContent = k;
    b.onclick = async () => {
      if (k === 'C') { expr = ''; setDisp('0'); return; }
      if (k === '←') { expr = expr.slice(0, -1); setDisp(expr || '0'); return; }
      if (k === 'DEG') {
        state.angle = state.angle === 'DEG' ? 'RAD' : state.angle === 'RAD' ? 'GRAD' : 'DEG';
        $('calc-mode').textContent = state.angle;
        return;
      }
      if (k === '=') {
        let e = expr
          .replace(/×/g, '*')
          .replace(/÷/g, '/')
          .replace(/−/g, '-')
          .replace(/π/g, 'pi')
          .replace(/√/g, 'sqrt')
          .replace(/x²/g, '^2')
          .replace(/n!/g, 'fact')
          .replace(/dB20/g, 'db20')
          .replace(/dB10/g, 'db10')
          .replace(/invdB/g, 'invdb20');
        // wrap trailing fact
        e = e.replace(/(\d+(?:\.\d+)?)fact/g, 'fact($1)');
        e = e.replace(/(\d+(?:\.\d+)?)\^2/g, '($1)^2');
        const r = await calcEval(e);
        setDisp(r.display);
        if (r.ok) {
          state.ans = r.value;
          expr = String(r.value);
        } else expr = '';
        return;
      }
      if (k === 'Ans') { expr += 'ans'; setDisp(expr); return; }
      if (k === 'EXP') { expr += 'e'; setDisp(expr); return; }
      if (['sin', 'cos', 'tan', 'log', 'ln', '√', 'dB10', 'dB20', 'invdB'].includes(k)) {
        const map = { '√': 'sqrt(', dB10: 'db10(', dB20: 'db20(', invdB: 'invdb20(', ln: 'ln(', log: 'log(', sin: 'sin(', cos: 'cos(', tan: 'tan(' };
        expr += map[k] || `${k}(`;
        setDisp(expr);
        return;
      }
      if (k === 'x²') { expr += '^2'; setDisp(expr); return; }
      if (k === 'n!') { expr += 'fact'; setDisp(expr); return; }
      if (k === 'π') { expr += 'pi'; setDisp(expr); return; }
      expr += k === '−' ? '-' : k === '×' ? '×' : k === '÷' ? '÷' : k;
      setDisp(expr);
    };
    box.append(b);
  });
  $('calc-close').onclick = () => $('calc-win').classList.remove('on');
  $('calc-copy').onclick = () => navigator.clipboard.writeText(disp.textContent);
  $('calc-insert').onclick = () => {
    putInline(document.createTextNode(disp.textContent + ' '));
    $('calc-win').classList.remove('on');
  };
}

/* ---------- Images ---------- */
function makeImageFigure(dataUrl, alt = 'image') {
  const fig = document.createElement('figure');
  fig.className = 'img-wrap';
  fig.contentEditable = 'false';
  fig.draggable = true;
  const img = document.createElement('img');
  img.src = dataUrl;
  img.alt = alt;
  img.draggable = false;
  const cap = document.createElement('figcaption');
  cap.textContent = `Figure ${state.figureN++}`;
  const handle = document.createElement('span');
  handle.className = 'resize-h';
  handle.title = 'Redimensionner';
  fig.append(img, handle, cap);
  enableImageResize(fig);
  return fig;
}

function insertImageFile(file) {
  const reader = new FileReader();
  reader.onload = () => {
    putBlock(makeImageFigure(reader.result, file.name));
  };
  reader.readAsDataURL(file);
}

function enableImageResize(fig) {
  const handle = fig.querySelector('.resize-h');
  const img = fig.querySelector('img');
  if (!handle || !img) return;
  handle.onmousedown = (e) => {
    e.preventDefault();
    e.stopPropagation();
    const startX = e.clientX;
    const startW = img.getBoundingClientRect().width;
    const onMove = (ev) => {
      const w = Math.max(80, Math.min(760, startW + (ev.clientX - startX)));
      img.style.width = `${w}px`;
      img.style.height = 'auto';
    };
    const onUp = () => {
      document.removeEventListener('mousemove', onMove);
      document.removeEventListener('mouseup', onUp);
      pushHistory();
      markDirty();
    };
    document.addEventListener('mousemove', onMove);
    document.addEventListener('mouseup', onUp);
  };
}

function refreshDraggables() {
  doc.querySelectorAll('.img-wrap, .cht, table').forEach((el) => {
    el.draggable = true;
    el.contentEditable = 'false';
    if (el.classList.contains('img-wrap') && !el.querySelector('.resize-h')) {
      const img = el.querySelector('img');
      if (img) {
        const handle = document.createElement('span');
        handle.className = 'resize-h';
        handle.title = 'Redimensionner';
        img.after(handle);
        enableImageResize(el);
      }
    }
  });
}

/* ---------- Drag & drop (déplacer + importer) ---------- */
let dragEl = null;

function setupDragDrop() {
  const scroll = $('scroll') || doc.parentElement;

  doc.addEventListener('dragstart', (e) => {
    const el = e.target.closest('.img-wrap, .cht, table');
    if (!el || !doc.contains(el)) return;
    dragEl = el;
    el.classList.add('dragging');
    e.dataTransfer.effectAllowed = 'move';
    e.dataTransfer.setData('application/x-mathed-block', '1');
    e.dataTransfer.setData('text/plain', el.innerText.slice(0, 80));
  });

  doc.addEventListener('dragend', () => {
    if (dragEl) dragEl.classList.remove('dragging');
    dragEl = null;
    doc.querySelectorAll('.drop-caret').forEach((n) => n.classList.remove('drop-caret'));
    scroll?.classList.remove('drop-active');
  });

  const onDragOver = (e) => {
    e.preventDefault();
    e.dataTransfer.dropEffect = dragEl ? 'move' : 'copy';
    scroll?.classList.add('drop-active');
    const block = e.target.closest?.('.img-wrap, .cht, table, p, h2, li');
    doc.querySelectorAll('.drop-caret').forEach((n) => n.classList.remove('drop-caret'));
    if (block && doc.contains(block) && block !== dragEl) block.classList.add('drop-caret');
  };

  doc.addEventListener('dragover', onDragOver);
  scroll?.addEventListener('dragover', onDragOver);

  const onDrop = async (e) => {
    e.preventDefault();
    scroll?.classList.remove('drop-active');
    doc.querySelectorAll('.drop-caret').forEach((n) => n.classList.remove('drop-caret'));

    // 1) Déplacer un bloc interne (image, graphique, tableau)
    if (dragEl && doc.contains(dragEl)) {
      const target = e.target.closest?.('.img-wrap, .cht, table, p, h2');
      if (target && target !== dragEl && doc.contains(target)) {
        const rect = target.getBoundingClientRect();
        const before = e.clientY < rect.top + rect.height / 2;
        if (before) target.before(dragEl);
        else target.after(dragEl);
      } else {
        // Insérer à la position du curseur / fin
        const range = caretRangeFromPoint(e.clientX, e.clientY);
        if (range) {
          range.collapse(true);
          const marker = document.createElement('span');
          range.insertNode(marker);
          marker.before(dragEl);
          marker.remove();
        } else {
          doc.append(dragEl);
        }
      }
      dragEl.classList.remove('dragging');
      dragEl = null;
      pushHistory();
      markDirty();
      return;
    }

    // 2) Fichiers externes (images, texte, html, mathed)
    const files = [...(e.dataTransfer?.files || [])];
    if (files.length) {
      for (const f of files) {
        if (f.type.startsWith('image/')) insertImageFile(f);
        else if (/\.(txt|md|html|htm|mathed)$/i.test(f.name) || f.type.startsWith('text/')) {
          const text = await f.text();
          if (/\.mathed$/i.test(f.name)) {
            try {
              const d = JSON.parse(text);
              if (d.html) {
                suppressInput = true;
                doc.innerHTML = d.html;
                suppressInput = false;
                refreshDraggables();
                pushHistory();
                markDirty();
                continue;
              }
            } catch { /* fallthrough */ }
          }
          if (/\.html?$/i.test(f.name)) {
            const parsed = new DOMParser().parseFromString(text, 'text/html');
            const inner = parsed.getElementById('doc');
            const p = document.createElement('div');
            p.innerHTML = inner ? inner.innerHTML : parsed.body.innerHTML;
            [...p.childNodes].forEach((n) => putBlock(n));
          } else {
            text.split(/\n+/).filter(Boolean).forEach((line) => {
              const p = document.createElement('p');
              p.textContent = line;
              putBlock(p);
            });
          }
        }
      }
      refreshDraggables();
      return;
    }

    // 3) Contenu HTML / texte glissé depuis l'extérieur
    const html = e.dataTransfer.getData('text/html');
    const plain = e.dataTransfer.getData('text/plain');
    if (html) {
      const wrap = document.createElement('div');
      wrap.innerHTML = html;
      // Nettoyage minimal (pas de scripts)
      wrap.querySelectorAll('script').forEach((s) => s.remove());
      [...wrap.childNodes].forEach((n) => {
        if (n.nodeType === 1 || (n.nodeType === 3 && n.textContent.trim())) {
          if (n.nodeType === 3) {
            const p = document.createElement('p');
            p.textContent = n.textContent;
            putBlock(p);
          } else putBlock(n);
        }
      });
      refreshDraggables();
    } else if (plain && plain.trim()) {
      plain.split(/\n+/).filter((l) => l.trim()).forEach((line) => {
        const p = document.createElement('p');
        p.textContent = line;
        putBlock(p);
      });
    }
  };

  doc.addEventListener('drop', onDrop);
  scroll?.addEventListener('drop', onDrop);
}

function caretRangeFromPoint(x, y) {
  if (document.caretRangeFromPoint) return document.caretRangeFromPoint(x, y);
  if (document.caretPositionFromPoint) {
    const pos = document.caretPositionFromPoint(x, y);
    if (!pos) return null;
    const r = document.createRange();
    r.setStart(pos.offsetNode, pos.offset);
    r.collapse(true);
    return r;
  }
  return null;
}

/* ---------- Dictée IA précise ---------- */
const dictation = new PreciseDictation({
  onInterim: (t) => {
    $('dict-interim').textContent = t || 'Écoute…';
  },
  onFinal: (t) => {
    insertDictatedText(t);
  },
  onError: (msg) => {
    $('dict-interim').textContent = msg;
  },
  onStatus: (s) => {
    const on = s === 'listening';
    $('dict-bar').classList.toggle('on', on);
    $('btn-dict')?.classList.toggle('dict-on', on);
    $('btn-dict').textContent = on ? '⏹ Arrêter' : '🎤 Dicter';
    if (!on) $('dict-interim').textContent = 'Écoute…';
  },
});

function insertDictatedText(text) {
  if (!text) return;
  doc.focus();
  const sel = getSelection();

  // Restaurer le curseur dans la feuille
  try {
    if (savedRange && doc.contains(savedRange.commonAncestorContainer)) {
      sel.removeAllRanges();
      sel.addRange(savedRange);
    } else {
      const r = document.createRange();
      r.selectNodeContents(doc);
      r.collapse(false);
      sel.removeAllRanges();
      sel.addRange(r);
    }
  } catch {
    const r = document.createRange();
    r.selectNodeContents(doc);
    r.collapse(false);
    sel.removeAllRanges();
    sel.addRange(r);
  }

  const range = sel.rangeCount ? sel.getRangeAt(0) : null;
  let prev = '';
  if (range) {
    if (range.startContainer.nodeType === Node.TEXT_NODE) {
      prev = (range.startContainer.textContent || '')[range.startOffset - 1] || '';
    } else {
      const probe = range.cloneRange();
      probe.setStart(doc, 0);
      const t = probe.toString();
      prev = t[t.length - 1] || '';
    }
  }

  let chunk = text;
  if (prev && !/\s/.test(prev) && !/^[.,;:!?)]/.test(chunk)) chunk = ` ${chunk}`;
  if (!/[.!?…\s]$/.test(chunk)) chunk += ' ';

  // insertText gère mieux contenteditable que insertNode
  let ok = false;
  try {
    ok = document.execCommand('insertText', false, chunk);
  } catch {
    ok = false;
  }
  if (!ok) {
    const r = sel.rangeCount ? sel.getRangeAt(0) : document.createRange();
    if (!sel.rangeCount) {
      r.selectNodeContents(doc);
      r.collapse(false);
      sel.addRange(r);
    }
    const node = document.createTextNode(chunk);
    r.deleteContents();
    r.insertNode(node);
    r.setStartAfter(node);
    r.collapse(true);
    sel.removeAllRanges();
    sel.addRange(r);
  }

  rememberSel();
  if (sel.rangeCount) savedRange = sel.getRangeAt(0).cloneRange();
  pushHistory();
  markDirty();
  // Garder le focus pour la suite de la dictée
  doc.focus();
}

async function toggleDictation() {
  if (!isDictationAvailable()) {
    alert(
      'Dictée indisponible.\n• Mac : autorise Microphone et Reconnaissance vocale pour MathÉditeur\n• Windows : Paramètres → Heure et langue → Parole → pack français',
    );
    return;
  }
  $('dict-interim').textContent = 'Démarrage…';
  $('dict-bar').classList.add('on');
  await dictation.toggle('fr-FR');
}

/* ---------- Mode examen ---------- */
function startExam() {
  const code = $('exam-code').value;
  if (!code) return alert('Indiquez un code');
  state.exam = true;
  state.examCode = code;
  const mins = +$('exam-mins').value || 60;
  state.examEnd = Date.now() + mins * 60000;
  $('modal-exam').classList.remove('on');
  $('exam-banner').classList.add('on');
  $('btn-exam').textContent = 'Quitter examen';
  doc.spellcheck = false;
  document.documentElement.requestFullscreen?.();
  const tick = () => {
    if (!state.exam) return;
    const left = Math.max(0, state.examEnd - Date.now());
    const m = String(Math.floor(left / 60000)).padStart(2, '0');
    const s = String(Math.floor((left % 60000) / 1000)).padStart(2, '0');
    $('exam-timer').textContent = `${m}:${s}`;
    if (left <= 0) stopExam(true);
    else requestAnimationFrame(() => setTimeout(tick, 250));
  };
  tick();
}

function askStopExam() {
  if (!state.exam) return;
  $('exam-exit-error').hidden = true;
  $('exam-exit-code').value = '';
  $('modal-exam-exit').classList.add('on');
  setTimeout(() => $('exam-exit-code').focus(), 50);
}

function confirmStopExam() {
  const code = $('exam-exit-code').value;
  if (code !== state.examCode) {
    $('exam-exit-error').hidden = false;
    $('exam-exit-code').select();
    return;
  }
  $('modal-exam-exit').classList.remove('on');
  stopExam(true);
}

function stopExam(force) {
  if (!force) {
    askStopExam();
    return;
  }
  state.exam = false;
  state.examCode = '';
  state.examEnd = 0;
  $('exam-banner').classList.remove('on');
  $('modal-exam-exit').classList.remove('on');
  $('btn-exam').textContent = 'Mode examen';
  doc.spellcheck = true;
  document.exitFullscreen?.().catch?.(() => {});
}

/* ---------- Ruban / panneaux ---------- */
function showRibbon(name) {
  document.querySelectorAll('.ribbon').forEach((r) => r.classList.remove('on'));
  document.querySelectorAll('.tabs button').forEach((b) => b.classList.toggle('on', b.dataset.ribbon === name));
  $(`ribbon-${name}`).classList.add('on');
}

function showPtab(id) {
  document.querySelectorAll('.ptab').forEach((t) => t.classList.remove('on'));
  document.querySelectorAll('.ptabs button').forEach((b) => b.classList.toggle('on', b.dataset.ptab === id));
  $(`ptab-${id}`).classList.add('on');
}

/* ---------- Modèles ---------- */
const TEMPLATES = {
  cr: '<h2>Compte rendu de TP</h2><p><b>Nom :</b> … &nbsp; <b>Date :</b> … &nbsp; <b>Binôme :</b> …</p><h2>Objectif</h2><p></p><h2>Matériel</h2><p></p><h2>Mesures</h2><p></p><h2>Analyse</h2><p></p><h2>Conclusion</h2><p></p>',
  ft: '<h2>Fiche technique</h2><p><b>Projet :</b> …</p><p><b>Lieu :</b> … &nbsp; <b>Date :</b> …</p><h2>Son</h2><p></p><h2>Image / lumière</h2><p></p><h2>Régie</h2><p></p>',
  fs: '<h2>Feuille de service</h2><p><b>Tournage :</b> … &nbsp; <b>Jour :</b> …</p>',
  devis: '<h2>Devis</h2><p><b>Client :</b> … &nbsp; <b>Date :</b> …</p>',
};

/* ---------- Init UI helpers ---------- */
function mkPal(el, items) {
  items.forEach(([label, snip, title]) => {
    const b = document.createElement('button');
    b.textContent = label;
    b.title = title || label;
    b.onmousedown = (e) => e.preventDefault();
    b.onclick = () => {
      const src = $('src');
      const p = snip.indexOf('|');
      const txt = snip.replace('|', '');
      const a = src.selectionStart;
      src.setRangeText(txt, a, src.selectionEnd, 'end');
      const pos = a + (p < 0 ? txt.length : p);
      src.focus();
      src.setSelectionRange(pos, pos);
      previewEq();
    };
    el.append(b);
  });
}

function wire() {
  document.querySelectorAll('.tabs button').forEach((b) => {
    b.onclick = () => showRibbon(b.dataset.ribbon);
  });
  document.querySelectorAll('.ptabs button').forEach((b) => {
    b.onclick = () => showPtab(b.dataset.ptab);
  });

  $('src').addEventListener('input', previewEq);
  $('ins').onclick = insertEq;
  $('del').onclick = () => {
    if (editing) {
      editing.remove();
      stopEdit();
      pushHistory();
      markDirty();
    }
  };
  $('src').addEventListener('keydown', (e) => {
    if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
      e.preventDefault();
      insertEq();
    }
  });

  mkPal($('p1'), [
    ['a/b', '(|)/()', 'Fraction'],
    ['√', 'sqrt(|)', 'Racine'],
    ['x²', '^(|)', 'Puissance'],
    ['xᵢ', '_(|)', 'Indice'],
    ['Σ', 'sum_(i=1)^(n) |', 'Somme'],
    ['∫', 'int_(a)^(b) | dx', 'Intégrale'],
  ]);
  Object.keys(GR).slice(0, 16).forEach((n) => mkPal($('p2'), [[GR[n], `${n} `, n]]));

  document.querySelectorAll('[data-cmd]').forEach((b) => {
    b.onmousedown = (e) => e.preventDefault();
    b.onclick = () => {
      const c = b.dataset.cmd;
      doc.focus();
      if (c === 'title') {
        const on = document.queryCommandValue('formatBlock').toLowerCase() === 'h2';
        document.execCommand('formatBlock', false, on ? 'p' : 'h2');
      } else document.execCommand(c, false, null);
      pushHistory();
      markDirty();
    };
  });
  document.querySelectorAll('[data-align]').forEach((b) => {
    b.onclick = () => {
      document.execCommand(`justify${b.dataset.align[0].toUpperCase()}${b.dataset.align.slice(1)}`, false, null);
      pushHistory();
      markDirty();
    };
  });

  $('font-family').onchange = () => {
    doc.style.fontFamily = $('font-family').value;
    markDirty();
  };
  const setSize = (pt) => {
    doc.style.fontSize = `${pt}px`;
    doc.style.lineHeight = 'var(--paper-line)';
    $('font-size').value = String(pt);
    markDirty();
  };
  $('font-size').onchange = () => setSize(+$('font-size').value);
  $('font-inc').onclick = () => setSize(Math.min(72, (+$('font-size').value || 16) + 2));
  $('font-dec').onclick = () => setSize(Math.max(8, (+$('font-size').value || 16) - 2));
  $('ink-color').oninput = () => document.execCommand('foreColor', false, $('ink-color').value);
  $('btn-hl').onclick = () => document.execCommand('hiliteColor', false, $('hl-color').value);

  $('paper-type').onchange = () => applyPaper($('paper-type').value);
  $('theme-select').onchange = () => applyTheme($('theme-select').value);
  $('chk-page-white').onchange = () => applyPageWhite($('chk-page-white').checked);
  $('set-page-white').onchange = () => applyPageWhite($('set-page-white').checked);
  $('btn-page-white').onclick = () => applyPageWhite(!state.pageWhite);
  $('btn-dict').onclick = toggleDictation;
  $('dict-stop').onclick = () => dictation.stop();
  $('zoom-in').onclick = () => applyZoom(state.zoom + 0.1);
  $('zoom-out').onclick = () => applyZoom(state.zoom - 0.1);
  $('zoom-reset').onclick = () => applyZoom(1);
  $('toggle-panel').onclick = () => $('wrap').classList.toggle('panel-collapsed');

  $('btn-undo').onclick = () => restoreSnapshot(undo.undo());
  $('btn-redo').onclick = () => restoreSnapshot(undo.redo());
  $('btn-new').onclick = newDoc;
  $('btn-open').onclick = openDoc;
  $('btn-save').onclick = save;
  $('btn-saveas').onclick = saveAs;
  $('btn-pdf').onclick = (e) => {
    e.stopPropagation();
    toggleExportMenu();
  };
  document.querySelectorAll('#export-menu [data-export]').forEach((b) => {
    b.onclick = () => exportAs(b.dataset.export);
  });
  document.addEventListener('click', (e) => {
    if (!e.target.closest('.export-wrap')) $('export-menu').hidden = true;
  });
  $('btn-settings').onclick = () => $('modal-settings').classList.add('on');
  $('set-close').onclick = () => $('modal-settings').classList.remove('on');
  $('btn-help').onclick = async () => {
    $('modal-help').classList.add('on');
    if (isTauri()) $('help-version').textContent = `Version ${await invoke('app_version')}`;
    else $('help-version').textContent = 'Version 2.0.0 (web)';
  };
  $('help-close').onclick = () => $('modal-help').classList.remove('on');
  $('btn-db-sheet').onclick = () => $('modal-db').classList.add('on');
  $('db-close').onclick = () => $('modal-db').classList.remove('on');
  $('btn-calc').onclick = () => $('calc-win').classList.add('on');
  $('btn-exam').onclick = () => {
    if (state.exam) askStopExam();
    else $('modal-exam').classList.add('on');
  };
  $('btn-exam-stop').onclick = askStopExam;
  $('exam-cancel').onclick = () => $('modal-exam').classList.remove('on');
  $('exam-start').onclick = startExam;
  $('exam-exit-cancel').onclick = () => $('modal-exam-exit').classList.remove('on');
  $('exam-exit-confirm').onclick = confirmStopExam;
  $('exam-exit-code').addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      confirmStopExam();
    }
  });

  $('set-theme').onchange = () => applyTheme($('set-theme').value);
  $('set-angle').onchange = () => {
    state.angle = $('set-angle').value;
    $('calc-mode').textContent = state.angle;
  };
  $('set-autosave').onchange = () => {
    state.autosaveSec = +$('set-autosave').value || 30;
  };
  $('set-reset').onclick = () => {
    localStorage.clear();
    applyTheme('dark');
    applyPaper('seyes');
    applyZoom(1);
  };

  $('ins-eq').onclick = () => { showRibbon('insert'); showPtab('eq'); $('src').focus(); };
  $('ins-table').onclick = () => { showPtab('tb'); };
  $('ins-chart').onclick = () => { showPtab('ch'); };
  $('ins-syn').onclick = () => { showPtab('sy'); };
  $('ins-img').onclick = () => $('file-img').click();
  $('file-img').onchange = (e) => {
    const f = e.target.files[0];
    if (f) insertImageFile(f);
    e.target.value = '';
  };

  document.querySelectorAll('[data-tpl]').forEach((b) => {
    b.onclick = () => {
      if (!confirm('Remplacer le contenu par le modèle ?')) return;
      doc.innerHTML = TEMPLATES[b.dataset.tpl];
      if (b.dataset.tpl === 'fs') doc.append(mkTable(['Heure', 'Séquence', 'Lieu', 'Équipe', 'Matériel'], 6));
      if (b.dataset.tpl === 'devis') doc.append(mkTable(['Poste', 'Qté', 'Prix unit.', 'Total €'], 6));
      pushHistory();
      markDirty();
    };
  });

  $('tins').onclick = () => putBlock(mkTable(null, Math.max(2, +$('tr').value || 4), Math.max(1, +$('tcn').value || 3)));
  const TPL = {
    'Feuille de service': ['Heure', 'Séquence', 'Lieu', 'Équipe', 'Matériel'],
    'Patch son': ['Voie', 'Source', 'Micro', 'Alim.', 'Remarques'],
    Budget: ['Poste', 'Qté', 'PU', 'Total'],
  };
  Object.keys(TPL).forEach((k) => {
    const b = document.createElement('button');
    b.textContent = k;
    b.onclick = () => putBlock(mkTable(TPL[k], 5));
    $('tm').append(b);
  });
  const OPS = {
    '+ Ligne': (c) => {
      const r = c.parentNode;
      const n = document.createElement('tr');
      for (let i = 0; i < r.cells.length; i++) {
        const d = document.createElement('td');
        d.innerHTML = '<br>';
        n.append(d);
      }
      r.after(n);
    },
    '− Ligne': (c) => {
      if (c.closest('table').rows.length > 1) c.parentNode.remove();
    },
    'Supprimer': (c) => c.closest('table').remove(),
  };
  Object.keys(OPS).forEach((k) => {
    const b = document.createElement('button');
    b.textContent = k;
    b.onclick = () => {
      const c = curCell();
      if (!c) return alert('Cliquez d’abord dans une cellule');
      OPS[k](c);
      pushHistory();
      markDirty();
    };
    $('to').append(b);
  });

  ['ct', 'cti', 'cxl', 'cyl', 'cd', 'cx0', 'cx1', 'clg'].forEach((id) => {
    $(id).addEventListener('input', cref);
    $(id).addEventListener('change', cref);
  });
  $('cins').onclick = () => {
    const c = cget();
    if (!c.data.trim()) return alert('Saisissez des données');
    const n = curCh || Object.assign(document.createElement('div'), { className: 'cht' });
    n.contentEditable = 'false';
    n.dataset.c = JSON.stringify(c);
    n.innerHTML = chartSVG(c);
    if (!curCh) putBlock(n);
    else { pushHistory(); markDirty(); }
    curCh = null;
    $('cdel').style.display = 'none';
    $('cins').textContent = 'Insérer';
  };
  $('cdel').onclick = () => {
    if (curCh) {
      curCh.remove();
      curCh = null;
      pushHistory();
      markDirty();
    }
  };

  ['sd', 'sv'].forEach((id) => {
    $(id).addEventListener('input', sref);
    $(id).addEventListener('change', sref);
  });
  $('sins').onclick = () => {
    const c = { t: $('sd').value, v: $('sv').checked };
    if (!c.t.trim()) return alert('Écrivez une chaîne');
    const n = curSy || Object.assign(document.createElement('div'), { className: 'cht syn' });
    n.contentEditable = 'false';
    n.dataset.s = JSON.stringify(c);
    n.innerHTML = synSVG(c);
    if (!curSy) putBlock(n);
    else { pushHistory(); markDirty(); }
    curSy = null;
    $('sdel').style.display = 'none';
    $('sins').textContent = 'Insérer';
  };
  $('sdel').onclick = () => {
    if (curSy) {
      curSy.remove();
      curSy = null;
      pushHistory();
      markDirty();
    }
  };

  $('tool-search').oninput = () => buildTools($('tool-search').value);

  doc.addEventListener('input', () => {
    if (suppressInput) return;
    markDirty();
    clearTimeout(doc._histT);
    doc._histT = setTimeout(pushHistory, 400);
  });
  document.addEventListener('selectionchange', rememberSel);
  doc.addEventListener('click', (e) => {
    const q = e.target.closest('.eq');
    if (q) {
      stopEdit();
      editing = q;
      q.classList.add('on');
      $('src').value = q.dataset.src;
      $('blk').checked = q.classList.contains('blk');
      $('del').style.display = 'inline-block';
      $('ins').textContent = 'Modifier';
      previewEq();
      showPtab('eq');
      return;
    }
    const ch = e.target.closest('.cht:not(.syn)');
    if (ch) {
      curCh = ch;
      ch.classList.add('on');
      const c = JSON.parse(ch.dataset.c);
      $('ct').value = c.type;
      $('cti').value = c.title || '';
      $('cd').value = c.data || '';
      cref();
      $('cdel').style.display = 'inline-block';
      $('cins').textContent = 'Modifier';
      showPtab('ch');
      return;
    }
    const sy = e.target.closest('.syn');
    if (sy) {
      curSy = sy;
      sy.classList.add('on');
      const c = JSON.parse(sy.dataset.s);
      $('sd').value = c.t;
      $('sv').checked = c.v;
      sref();
      $('sdel').style.display = 'inline-block';
      $('sins').textContent = 'Modifier';
      showPtab('sy');
    }
  });

  document.addEventListener('keydown', (e) => {
    const mod = e.ctrlKey || e.metaKey;
    if (mod && e.key.toLowerCase() === 'z' && !e.shiftKey) {
      e.preventDefault();
      restoreSnapshot(undo.undo());
    }
    if (mod && (e.key.toLowerCase() === 'y' || (e.key.toLowerCase() === 'z' && e.shiftKey))) {
      e.preventDefault();
      restoreSnapshot(undo.redo());
    }
    if (mod && e.key.toLowerCase() === 's') {
      e.preventDefault();
      save();
    }
    if (mod && e.key.toLowerCase() === 'n') {
      e.preventDefault();
      newDoc();
    }
    if (mod && e.key.toLowerCase() === 'o') {
      e.preventDefault();
      openDoc();
    }
    if (e.key === 'F1') {
      e.preventDefault();
      $('btn-help').click();
    }
    if (mod && e.shiftKey && e.key.toLowerCase() === 'd') {
      e.preventDefault();
      toggleDictation();
    }
    if (e.altKey && (e.code === 'Equal' || e.key === '=')) {
      e.preventDefault();
      showPtab('eq');
      $('src').focus();
    }
    if (state.exam && e.key === 'Escape') {
      e.preventDefault();
      stopExam(false);
    }
  });

  setupDragDrop();

  document.addEventListener('paste', (e) => {
    if (state.exam) {
      const html = e.clipboardData.getData('text/html');
      if (html && !doc.contains(e.target)) {
        e.preventDefault();
      }
    }
    const items = [...(e.clipboardData?.items || [])];
    const img = items.find((i) => i.type.startsWith('image/'));
    if (img) {
      e.preventDefault();
      insertImageFile(img.getAsFile());
    }
  });

  setupCalc();
  buildTools();
  previewEq();
  cref();
  sref();
}

async function startApp() {
  applyTheme(localStorage.getItem('me_theme') || 'light');
  applyPaper('seyes');
  applyPageWhite(localStorage.getItem('me_page_white') === '1');
  applyZoom(1);
  wire();
  const start = localStorage.getItem('mathediteur2');
  if (start) doc.innerHTML = start;
  else {
    doc.innerHTML = '<h2>Contrôle de physique</h2><p>Écrivez votre texte ici. Pour une équation, utilisez le panneau ou Alt+=. Exemple : l’énergie cinétique vaut </p>';
    doc.querySelector('p').append(eqNode('E_c = 1/2 m v^2', false), document.createTextNode('.'));
  }
  refreshDraggables();
  pushHistory();
  markSaved();
  updateWordCount();

  const autosave = async () => {
    try {
      localStorage.setItem('mathediteur2', doc.innerHTML);
    } catch { /* ignore */ }
    if (isTauri() && state.dirty) {
      try {
        const p = await invoke('autosave_path');
        await invoke('document_save', { payload: { path: p, document: currentDocument() } });
        $('st-save').textContent = 'Auto-sauvé';
        $('st-save').classList.add('ok');
      } catch { /* ignore */ }
    }
  };
  setInterval(autosave, 30000);

  window.addEventListener('beforeunload', (e) => {
    if (state.dirty) {
      e.preventDefault();
      e.returnValue = '';
    }
  });

  if (isTauri()) {
    try {
      const { checkForUpdates, wireUpdateUi } = await import('./update.js');
      wireUpdateUi();
      // Vérifie ~4 s après le démarrage pour ne pas bloquer l’UI
      setTimeout(() => checkForUpdates({ silent: true }), 4000);
    } catch (e) {
      console.warn('updater indisponible', e);
    }
  }
}

startApp();
