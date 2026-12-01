/**
 * Exports WYSIWYG (PDF / PNG) + formats compatibles (DOCX / HTML / RTF).
 */
import { toPng, toJpeg } from 'html-to-image';
import { jsPDF } from 'jspdf';
import {
  Document,
  Packer,
  Paragraph,
  TextRun,
  HeadingLevel,
  ImageRun,
  Table,
  TableRow,
  TableCell,
  WidthType,
  BorderStyle,
  AlignmentType,
} from 'docx';

const A4_W_MM = 210;
const A4_H_MM = 297;
const A4_W_PX = 794; // ≈ largeur feuille éditeur

const EXPORT_INK = '#1a2030';
const LINE_CSS_PX = 32; // hauteur de ligne Seyès / papier

/** Clone #doc hors zoom pour un rendu fidèle et lisible. */
export function prepareExportNode(docEl) {
  const host = document.createElement('div');
  host.id = 'me-export-host';
  Object.assign(host.style, {
    position: 'fixed',
    left: '-10000px',
    top: '0',
    width: `${A4_W_PX}px`,
    background: '#ffffff',
    color: EXPORT_INK,
    zIndex: '-1',
    pointerEvents: 'none',
  });
  // Forcer un contexte clair (évite d’hériter du thème sombre)
  host.style.setProperty('color-scheme', 'light');
  host.style.setProperty('--ink', EXPORT_INK);
  host.style.setProperty('--soft', '#5a6578');
  host.style.setProperty('--acc', '#3b5bdb');
  host.style.setProperty('--paper', '#ffffff');
  host.style.setProperty('--paper-line', `${LINE_CSS_PX}px`);

  const clone = docEl.cloneNode(true);
  clone.id = 'me-export-doc';
  clone.removeAttribute('contenteditable');
  clone.classList.add('page-white');
  clone.querySelectorAll('.resize-h, .on').forEach((n) => {
    n.classList.remove('on');
    if (n.classList.contains('resize-h')) n.remove();
  });

  Object.assign(clone.style, {
    transform: 'none',
    width: `${A4_W_PX}px`,
    minHeight: '1123px',
    margin: '0',
    boxShadow: 'none',
    borderRadius: '0',
    backgroundColor: '#ffffff',
    color: EXPORT_INK,
  });
  clone.style.setProperty('--ink', EXPORT_INK);
  clone.style.setProperty('--soft', '#5a6578');
  clone.style.setProperty('--acc', '#3b5bdb');
  clone.style.setProperty('--accbg', '#e8eefc');
  clone.style.setProperty('--grid', '#c5d0ef');
  clone.style.setProperty('--vgrid', '#dde3f2');
  clone.style.setProperty('--margin', '#c45c6a');
  clone.style.setProperty('--paper', '#ffffff');
  clone.style.setProperty('--paper-line', `${LINE_CSS_PX}px`);

  // SVG / MathML : currentColor lisible
  clone.querySelectorAll('svg').forEach((svg) => {
    svg.setAttribute('fill', EXPORT_INK);
    svg.style.color = EXPORT_INK;
  });
  clone.querySelectorAll('*').forEach((el) => {
    const cs = el.style;
    if (!cs) return;
    // Neutraliser d’éventuelles couleurs claires inline
    if (cs.color && isTooLight(cs.color)) cs.color = EXPORT_INK;
  });

  host.appendChild(clone);
  document.body.appendChild(host);
  return { host, clone };
}

function isTooLight(color) {
  const m = String(color).match(/rgba?\((\d+),\s*(\d+),\s*(\d+)/i);
  if (!m) return false;
  const [, r, g, b] = m.map(Number);
  // luminance relative approx.
  return 0.299 * r + 0.587 * g + 0.114 * b > 180;
}

function cleanup(host) {
  host?.remove();
}

async function captureDoc(docEl, { pixelRatio = 2, type = 'png' } = {}) {
  const { host, clone } = prepareExportNode(docEl);
  await document.fonts?.ready?.catch?.(() => {});
  await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
  try {
    const opts = {
      cacheBust: true,
      pixelRatio,
      backgroundColor: '#ffffff',
      width: A4_W_PX,
      height: Math.max(clone.scrollHeight, clone.offsetHeight),
      style: {
        transform: 'none',
        backgroundColor: '#ffffff',
        color: EXPORT_INK,
      },
      filter: (node) => {
        if (node?.classList?.contains('resize-h')) return false;
        return true;
      },
    };
    const dataUrl = type === 'jpeg'
      ? await toJpeg(clone, { ...opts, quality: 0.95 })
      : await toPng(clone, opts);
    return { dataUrl, width: A4_W_PX, height: clone.scrollHeight, pixelRatio };
  } finally {
    cleanup(host);
  }
}

function dataUrlToUint8(dataUrl) {
  const b64 = dataUrl.split(',')[1];
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

/**
 * Points de coupe alignés sur les lignes du papier (évite de trancher une ligne de texte).
 */
function pageBreaks(fullH, pageH, linePx) {
  const breaks = [0];
  let y = 0;
  while (y + pageH < fullH - 1) {
    let next = y + pageH;
    // Reculer jusqu’à la frontière de ligne précédente
    const snapped = y + Math.floor((next - y) / linePx) * linePx;
    if (snapped > y + linePx * 2) next = snapped;
    breaks.push(next);
    y = next;
  }
  breaks.push(fullH);
  return breaks;
}

/** PDF multi-pages : capture visuelle exacte, texte sombre, coupures sur les lignes. */
export async function buildPdfBytes(docEl) {
  const pixelRatio = 2;
  const { dataUrl } = await captureDoc(docEl, { pixelRatio, type: 'png' });
  const pdf = new jsPDF({ unit: 'mm', format: 'a4', orientation: 'portrait', compress: true });
  const img = await loadImage(dataUrl);
  const fullW = img.naturalWidth || img.width;
  const fullH = img.naturalHeight || img.height;
  const pageH = (A4_H_MM / A4_W_MM) * fullW;
  const linePx = LINE_CSS_PX * pixelRatio;
  const breaks = pageBreaks(fullH, pageH, linePx);

  for (let i = 0; i < breaks.length - 1; i++) {
    const y0 = breaks[i];
    const y1 = breaks[i + 1];
    const sliceH = Math.max(1, Math.round(y1 - y0));
    if (i > 0) pdf.addPage();

    const canvas = document.createElement('canvas');
    canvas.width = fullW;
    canvas.height = sliceH;
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(img, 0, y0, fullW, sliceH, 0, 0, fullW, sliceH);

    const slice = canvas.toDataURL('image/png');
    const sliceHmm = Math.min(A4_H_MM, (sliceH / fullW) * A4_W_MM);
    pdf.addImage(slice, 'PNG', 0, 0, A4_W_MM, sliceHmm);
  }
  return pdf.output('arraybuffer');
}

function loadImage(src) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = reject;
    img.src = src;
  });
}

/** PNG fidèle à l’éditeur. */
export async function buildPngBytes(docEl) {
  const { dataUrl } = await captureDoc(docEl, { pixelRatio: 2, type: 'png' });
  return dataUrlToUint8(dataUrl);
}

/** HTML autonome (même CSS + contenu) — ouverture dans Word / navigateur. */
export function buildHtmlString(docEl, title = 'Document MathÉditeur') {
  const styles = [...document.querySelectorAll('style, link[rel="stylesheet"]')]
    .map((n) => (n.tagName === 'STYLE' ? n.textContent : ''))
    .join('\n');
  // Inliner le CSS app via fetch synchrone impossible ; on embarque les variables critiques
  const critical = `
    body{margin:0;background:#fff;font-family:Cambria,Georgia,serif;color:#1a2030}
    #doc{width:794px;min-height:1123px;margin:24px auto;padding:32px 56px 64px 104px;
      background:#fff;color:#1a2030;box-shadow:none;line-height:32px;font-size:16px}
    #doc h2{font-size:1.6em;line-height:64px;margin:0;color:#3b5bdb}
    #doc p,#doc ul{margin:0}
    #doc table{border-collapse:collapse;width:100%;margin:8px 0}
    #doc td,#doc th{border:1px solid #9aafd8;padding:0 8px;line-height:32px}
    #doc th{background:#e8eefc;color:#3b5bdb;text-align:left}
    .eq{display:inline-block;padding:0 4px}
    .eq.blk{display:block;text-align:center;margin:8px 0}
    .img-wrap{display:block;text-align:center;margin:8px 0}
    .img-wrap img{max-width:100%;height:auto}
    .cht{margin:8px 0;text-align:center}
    .seyes{background-image:
      linear-gradient(to right,transparent 79px,#c45c6a 79px,#c45c6a 81px,transparent 81px),
      linear-gradient(#c5d0ef 1px,transparent 1px),
      linear-gradient(to right,#dde3f2 1px,transparent 1px);
      background-size:100% 100%,100% 32px,32px 100%;
      background-position:0 0,0 23px,0 0}
  `;
  const clone = docEl.cloneNode(true);
  clone.querySelectorAll('.resize-h').forEach((h) => h.remove());
  clone.removeAttribute('contenteditable');
  clone.classList.add('page-white');
  return `<!DOCTYPE html><html lang="fr"><head><meta charset="utf-8"><title>${escapeHtml(title)}</title>
<style>${critical}\n${styles}</style></head><body>${clone.outerHTML}</body></html>`;
}

/** RTF simple (WordPad / Word). */
export function buildRtfString(docEl) {
  const parts = ['{\\rtf1\\ansi\\deff0{\\fonttbl{\\f0 Times New Roman;}}\\f0\\fs24'];
  walkForPlain(docEl, (kind, text) => {
    const t = rtfEscape(text);
    if (!t) return;
    if (kind === 'h2') parts.push(`\\pard\\b\\fs36 ${t}\\b0\\fs24\\par`);
    else parts.push(`\\pard ${t}\\par`);
  });
  parts.push('}');
  return parts.join('\n');
}

/** DOCX structuré (texte, titres, tableaux, images). */
export async function buildDocxBlob(docEl) {
  const children = [];
  await walkDomToDocx(docEl, children);
  if (!children.length) {
    children.push(new Paragraph({ children: [new TextRun('')] }));
  }
  const docx = new Document({
    creator: 'MathÉditeur',
    title: 'Document MathÉditeur',
    sections: [{
      properties: {
        page: {
          size: { width: 11906, height: 16838 },
          margin: { top: 1134, right: 1134, bottom: 1134, left: 1418 },
        },
      },
      children,
    }],
  });
  return Packer.toBlob(docx);
}

async function walkDomToDocx(root, out) {
  for (const node of root.childNodes) {
    if (node.nodeType === Node.TEXT_NODE) {
      const t = node.textContent.replace(/\u00a0/g, ' ');
      if (t.trim()) out.push(new Paragraph({ children: [new TextRun(t)] }));
      continue;
    }
    if (node.nodeType !== Node.ELEMENT_NODE) continue;
    const el = node;
    const tag = el.tagName.toLowerCase();

    if (el.classList?.contains('img-wrap')) {
      const img = el.querySelector('img');
      if (img?.src) {
        try {
          const { data, type, width, height } = await imageToDocxData(img);
          out.push(new Paragraph({
            alignment: AlignmentType.CENTER,
            children: [new ImageRun({ type, data, transformation: { width, height } })],
          }));
          const cap = el.querySelector('figcaption')?.textContent;
          if (cap) {
            out.push(new Paragraph({
              alignment: AlignmentType.CENTER,
              children: [new TextRun({ text: cap, italics: true, size: 20, color: '5a6578' })],
            }));
          }
        } catch { /* skip broken image */ }
      }
      continue;
    }

    if (el.classList?.contains('cht') || el.classList?.contains('eq')) {
      // Rasteriser l’équation / graphique pour fidélité visuelle dans Word
      try {
        const dataUrl = await toPng(el, { pixelRatio: 2, backgroundColor: '#ffffff' });
        const { data, type, width, height } = await dataUrlToDocxImage(dataUrl, el);
        out.push(new Paragraph({
          alignment: el.classList.contains('eq') && !el.classList.contains('blk')
            ? AlignmentType.LEFT
            : AlignmentType.CENTER,
          children: [new ImageRun({ type, data, transformation: { width, height } })],
        }));
      } catch {
        const t = el.innerText?.trim();
        if (t) out.push(new Paragraph({ children: [new TextRun(t)] }));
      }
      continue;
    }

    if (tag === 'table') {
      out.push(await htmlTableToDocx(el));
      continue;
    }

    if (tag === 'h2') {
      out.push(new Paragraph({
        heading: HeadingLevel.HEADING_1,
        children: [new TextRun({ text: el.innerText, bold: true, font: 'Cambria', size: 32, color: '3B5BDB' })],
      }));
      continue;
    }

    if (tag === 'p' || tag === 'div' || tag === 'li') {
      const runs = await inlineRuns(el);
      if (runs.length) out.push(new Paragraph({ children: runs }));
      else out.push(new Paragraph({ children: [new TextRun('')] }));
      continue;
    }

    if (tag === 'ul' || tag === 'ol') {
      await walkDomToDocx(el, out);
      continue;
    }

    // Conteneur générique
    if (el.childNodes.length) await walkDomToDocx(el, out);
  }
}

async function inlineRuns(el) {
  const runs = [];
  for (const n of el.childNodes) {
    if (n.nodeType === Node.TEXT_NODE) {
      const t = n.textContent.replace(/\u00a0/g, ' ');
      if (t) runs.push(new TextRun({ text: t, font: 'Cambria', size: 24 }));
    } else if (n.nodeType === Node.ELEMENT_NODE) {
      if (n.classList?.contains('eq')) {
        try {
          const dataUrl = await toPng(n, { pixelRatio: 2, backgroundColor: '#ffffff' });
          const img = await dataUrlToDocxImage(dataUrl, n, 28);
          runs.push(new ImageRun({ type: img.type, data: img.data, transformation: { width: img.width, height: img.height } }));
        } catch {
          runs.push(new TextRun({ text: n.dataset?.src || n.innerText, italics: true }));
        }
      } else if (n.tagName === 'BR') {
        runs.push(new TextRun({ break: 1 }));
      } else if (n.tagName === 'B' || n.tagName === 'STRONG') {
        runs.push(new TextRun({ text: n.innerText, bold: true, font: 'Cambria', size: 24 }));
      } else if (n.tagName === 'I' || n.tagName === 'EM') {
        runs.push(new TextRun({ text: n.innerText, italics: true, font: 'Cambria', size: 24 }));
      } else if (n.tagName === 'U') {
        runs.push(new TextRun({ text: n.innerText, underline: {}, font: 'Cambria', size: 24 }));
      } else {
        const t = n.innerText;
        if (t) runs.push(new TextRun({ text: t, font: 'Cambria', size: 24 }));
      }
    }
  }
  return runs;
}

async function htmlTableToDocx(table) {
  const rows = [...table.rows].map((tr) => {
    const cells = [...tr.cells].map((td) => new TableCell({
      width: { size: Math.floor(9000 / (tr.cells.length || 1)), type: WidthType.DXA },
      borders: {
        top: { style: BorderStyle.SINGLE, size: 4, color: '9AAFD8' },
        bottom: { style: BorderStyle.SINGLE, size: 4, color: '9AAFD8' },
        left: { style: BorderStyle.SINGLE, size: 4, color: '9AAFD8' },
        right: { style: BorderStyle.SINGLE, size: 4, color: '9AAFD8' },
      },
      children: [new Paragraph({
        children: [new TextRun({
          text: td.innerText.replace(/\u00a0/g, ' ').trim(),
          bold: td.tagName === 'TH',
          font: 'Cambria',
          size: 22,
        })],
      })],
    }));
    return new TableRow({ children: cells });
  });
  return new Table({
    width: { size: 9000, type: WidthType.DXA },
    rows,
  });
}

async function imageToDocxData(img) {
  const dataUrl = img.src.startsWith('data:')
    ? img.src
    : await toPng(img, { pixelRatio: 2 });
  return dataUrlToDocxImage(dataUrl, img);
}

async function dataUrlToDocxImage(dataUrl, el, maxH = 400) {
  const isJpeg = dataUrl.startsWith('data:image/jpeg');
  const type = isJpeg ? 'jpg' : 'png';
  const data = dataUrlToUint8(dataUrl);
  const natW = el.naturalWidth || el.offsetWidth || 400;
  const natH = el.naturalHeight || el.offsetHeight || 200;
  let width = Math.min(500, el.offsetWidth || natW || 400);
  let height = Math.round((natH / natW) * width) || 100;
  if (height > maxH) {
    width = Math.round((width * maxH) / height);
    height = maxH;
  }
  return { data, type, width, height };
}

function walkForPlain(root, cb) {
  for (const node of root.childNodes) {
    if (node.nodeType === Node.ELEMENT_NODE) {
      const tag = node.tagName.toLowerCase();
      if (tag === 'h2') cb('h2', node.innerText);
      else if (tag === 'p') cb('p', node.innerText);
      else if (node.classList?.contains('img-wrap')) cb('p', node.querySelector('figcaption')?.textContent || '[image]');
      else walkForPlain(node, cb);
    }
  }
}

function escapeHtml(s) {
  return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

function rtfEscape(s) {
  return String(s)
    .replace(/\\/g, '\\\\')
    .replace(/\{/g, '\\{')
    .replace(/\}/g, '\\}')
    .replace(/[^\x00-\x7F]/g, (c) => `\\u${c.charCodeAt(0)}?`);
}

export const EXPORT_FORMATS = [
  { id: 'pdf', label: 'PDF (identique à l’écran)', ext: 'pdf', mime: 'application/pdf' },
  { id: 'docx', label: 'Word (.docx)', ext: 'docx', mime: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' },
  { id: 'html', label: 'HTML (compatible Word)', ext: 'html', mime: 'text/html' },
  { id: 'png', label: 'Image PNG', ext: 'png', mime: 'image/png' },
  { id: 'rtf', label: 'RTF (WordPad / Word)', ext: 'rtf', mime: 'application/rtf' },
];
