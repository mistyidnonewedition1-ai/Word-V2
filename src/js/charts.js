import { esc } from './equations.js';

const PAL = ['#7c9aff', '#ff9f6b', '#5ed6a0', '#f2d16b', '#d98cff', '#ff7b9c', '#6bd4ff'];
const num = (s) => parseFloat(String(s).replace(',', '.'));
const fm = (v) => String(+v.toPrecision(6));

function ticks(a, b) {
  const r = (b - a) || 1;
  const p = 10 ** Math.floor(Math.log10(r / 5));
  const f = [1, 2, 5, 10].map((k) => k * p).find((s) => r / s <= 6);
  const o = [];
  for (let i = Math.ceil(a / f - 1e-9); i * f <= b + f * 1e-9; i++) o.push(+(i * f).toFixed(10));
  return o;
}

export function chartSVG(c) {
  const W = 640;
  const H = 380;
  const T = (x, y, s, a, x2) => `<text x="${x}" y="${y}" text-anchor="${a || 'middle'}" ${x2 || ''}>${esc(String(s))}</text>`;
  const R = c.data.split('\n').map((l) => l.trim()).filter(Boolean).map((l) => l.split(/[;\t]/).map((s) => s.trim()));
  let o = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="100%" style="max-width:${W}px;font:12px 'Segoe UI',system-ui,sans-serif" fill="currentColor">`;
  if (c.title) o += T(W / 2, 22, c.title, 0, 'font-size="15" font-weight="600"');
  const ty = c.type;
  if (!R.length) return `${o}</svg>`;
  if (ty === 'pie' || ty === 'donut') {
    const rows = R.filter((r) => r.length > 1 && !isNaN(num(r[1])));
    const tot = rows.reduce((s, r) => s + Math.max(0, num(r[1])), 0) || 1;
    const cx = 190;
    const cy = 210;
    const r0 = 135;
    const ri = ty === 'donut' ? 70 : 0;
    let a = -Math.PI / 2;
    rows.forEach((r, i) => {
      const v = Math.max(0, num(r[1]));
      const d = Math.min((v / tot) * 2 * Math.PI, 6.2831);
      const b = a + d;
      const P = (q, t) => [(cx + q * Math.cos(t)).toFixed(2), (cy + q * Math.sin(t)).toFixed(2)];
      const [x1, y1] = P(r0, a);
      const [x2, y2] = P(r0, b);
      const [x3, y3] = P(ri, b);
      const [x4, y4] = P(ri, a);
      const g = d > Math.PI ? 1 : 0;
      const col = PAL[i % PAL.length];
      o += `<path d="M${x1} ${y1}A${r0} ${r0} 0 ${g} 1 ${x2} ${y2}L${x3} ${y3}A${ri} ${ri} 0 ${g} 0 ${x4} ${y4}Z" fill="${col}"/>`;
      o += `<rect x="360" y="${70 + i * 24}" width="12" height="12" rx="2" fill="${col}"/>${T(380, 81 + i * 24, `${r[0]} : ${((v / tot) * 100).toFixed(1)} %`, 'start')}`;
      a = b;
    });
    return `${o}</svg>`;
  }
  let S = [];
  let cats = null;
  let numx = false;
  if (ty === 'func') {
    numx = true;
    const x0 = c.x0 || 0;
    const x1 = isFinite(c.x1) ? c.x1 : 10;
    const N = 300;
    R.forEach((r) => {
      let f;
      try {
        f = new Function('x', `with(Math){return ${r[0].replace(/\^/g, '**').replace(/\bpi\b/gi, 'PI')}}`);
      } catch {
        return;
      }
      const p = [];
      for (let i = 0; i <= N; i++) {
        const x = c.logx && x0 > 0 ? x0 * (x1 / x0) ** (i / N) : x0 + ((x1 - x0) * i) / N;
        let y;
        try {
          y = f(x);
        } catch {
          y = NaN;
        }
        if (isFinite(y)) p.push({ x, y });
      }
      S.push({ n: `y = ${r[0]}`, p });
    });
  } else if (ty === 'scatter') {
    numx = true;
    const h = R[0];
    for (let j = 1; j < h.length; j++) {
      S.push({
        n: h[j],
        p: R.slice(1).map((r) => ({ x: num(r[0]), y: num(r[j]) })).filter((q) => isFinite(q.x) && isFinite(q.y)),
      });
    }
  } else {
    const h = R[0];
    cats = R.slice(1).map((r) => r[0]);
    for (let j = 1; j < h.length; j++) {
      S.push({ n: h[j], p: R.slice(1).map((r, i) => ({ x: i, y: num(r[j]) || 0 })) });
    }
  }
  if (!S.length || !S.some((s) => s.p.length)) return `${o}${T(W / 2, H / 2, 'Données incomplètes')}</svg>`;
  const st = ty === 'stack';
  const L0 = 62;
  const L1 = W - 22;
  const T0 = S.length > 1 ? 58 : c.title ? 40 : 20;
  const T1 = H - (c.xl ? 56 : 38);
  const pw = L1 - L0;
  const ph = T1 - T0;
  let y0;
  let y1;
  if (st) {
    const sums = S[0].p.map((_, i) => S.reduce((a, s) => a + Math.max(0, s.p[i] ? s.p[i].y : 0), 0));
    y0 = 0;
    y1 = Math.max(...sums);
  } else {
    const ys = S.flatMap((s) => s.p.map((q) => q.y));
    y0 = Math.min(...ys);
    y1 = Math.max(...ys);
  }
  if (['bar', 'stack', 'area'].includes(ty)) y0 = Math.min(0, y0);
  if (y0 === y1) y1 = y0 + 1;
  let yt = ticks(y0, y1);
  if (yt.length > 1) {
    const s = yt[1] - yt[0];
    y0 = Math.floor(y0 / s + 1e-9) * s;
    y1 = Math.ceil(y1 / s - 1e-9) * s;
    yt = ticks(y0, y1);
  }
  const sy = (v) => T1 - ((v - y0) / (y1 - y0)) * ph;
  let sx;
  let xt;
  if (numx) {
    const xs = S.flatMap((s) => s.p.map((q) => q.x));
    let a = Math.min(...xs);
    let b = Math.max(...xs);
    if (a === b) b = a + 1;
    if (c.logx && a > 0) {
      const la = Math.log10(a);
      const lb = Math.log10(b);
      sx = (v) => L0 + ((Math.log10(v) - la) / (lb - la)) * pw;
      xt = [];
      for (let k = Math.ceil(la - 1e-9); k <= lb + 1e-9; k++) xt.push(10 ** k);
    } else {
      xt = ticks(a, b);
      a = Math.min(a, xt[0]);
      b = Math.max(b, xt[xt.length - 1]);
      sx = (v) => L0 + ((v - a) / (b - a)) * pw;
    }
  } else {
    const bw = pw / cats.length;
    sx = (i) => L0 + (i + 0.5) * bw;
    xt = cats.map((_, i) => i);
  }
  const gl = (x1, y1b, x2, y2, op) => `<line x1="${x1}" y1="${y1b}" x2="${x2}" y2="${y2}" stroke="currentColor" stroke-opacity="${op}"/>`;
  yt.forEach((v) => {
    o += gl(L0, sy(v), L1, sy(v), 0.18) + T(L0 - 8, sy(v) + 4, fm(v), 'end');
  });
  xt.forEach((v) => {
    if (numx) o += gl(sx(v), T0, sx(v), T1, 0.12);
    o += T(sx(v), T1 + 16, numx ? fm(v) : cats[v]);
  });
  if (y0 < 0) o += gl(L0, sy(0), L1, sy(0), 0.6);
  o += gl(L0, T0, L0, T1, 0.6) + gl(L0, T1, L1, T1, 0.6);
  const bw = pw / (cats ? cats.length : 1);
  S.forEach((s, j) => {
    const col = PAL[j % PAL.length];
    if (ty === 'bar' || ty === 'stack') {
      const gw = bw * 0.78;
      const w = st ? gw : gw / S.length;
      s.p.forEach((q, i) => {
        let base = 0;
        if (st) for (let k = 0; k < j; k++) base += Math.max(0, S[k].p[i] ? S[k].p[i].y : 0);
        const top = st ? base + Math.max(0, q.y) : q.y;
        const bot = st ? base : 0;
        const ya = sy(top);
        const yb = sy(bot);
        o += `<rect x="${(L0 + i * bw + (bw - gw) / 2 + (st ? 0 : j * w)).toFixed(1)}" y="${Math.min(ya, yb).toFixed(1)}" width="${(w - 1).toFixed(1)}" height="${Math.max(Math.abs(ya - yb), 0).toFixed(1)}" fill="${col}"/>`;
      });
    } else {
      const pts = s.p.map((q) => [sx(q.x), sy(q.y)]);
      if (!pts.length) return;
      if (ty !== 'scatter') {
        const d = `M${pts.map((p) => `${p[0].toFixed(1)} ${p[1].toFixed(1)}`).join('L')}`;
        if (ty === 'area') {
          o += `<path d="${d}L${pts[pts.length - 1][0].toFixed(1)} ${sy(Math.max(y0, 0))}L${pts[0][0].toFixed(1)} ${sy(Math.max(y0, 0))}Z" fill="${col}" fill-opacity=".25"/>`;
        }
        o += `<path d="${d}" fill="none" stroke="${col}" stroke-width="2"/>`;
      }
      if (ty === 'scatter' || (ty !== 'func' && pts.length <= 30)) {
        pts.forEach((p) => {
          o += `<circle cx="${p[0].toFixed(1)}" cy="${p[1].toFixed(1)}" r="${ty === 'scatter' ? 4 : 3}" fill="${col}"/>`;
        });
      }
    }
  });
  if (S.length > 1) {
    let x = L0;
    S.forEach((s, j) => {
      o += `<rect x="${x}" y="38" width="12" height="12" rx="2" fill="${PAL[j % PAL.length]}"/>${T(x + 18, 48, s.n, 'start')}`;
      x += 34 + s.n.length * 7;
    });
  }
  if (c.xl) o += T((L0 + L1) / 2, H - 10, c.xl);
  if (c.yl) o += `<text transform="translate(16 ${(T0 + T1) / 2}) rotate(-90)" text-anchor="middle">${esc(c.yl)}</text>`;
  return `${o}</svg>`;
}

/**
 * Synoptique sans croisement de flèches :
 * couches topologiques + ordonnancement barycentre (Sugiyama)
 * + nœuds fantômes pour les arcs longs + ports ordonnés.
 */
export function synSVG(c) {
  const H = 44;
  const pad = 28;
  const gapLayer = 96;
  const gapNode = 28;
  const V = !!c.v;
  const txt = (c.t || '').replace(/→/g, '->');

  const nodes = [];
  const ix = {};
  const rawEdges = [];

  const nd = (raw) => {
    let n = raw.trim();
    const pill = /^\(.*\)$/.test(n);
    if (pill) n = n.slice(1, -1).trim();
    if (!n) return -1;
    const k = n.toLowerCase();
    if (!(k in ix)) {
      ix[k] = nodes.length;
      nodes.push({
        n,
        pill,
        w: Math.max(96, n.length * 7.6 + 28),
        dummy: false,
      });
    } else if (pill) nodes[ix[k]].pill = true;
    return ix[k];
  };

  txt.split('\n').forEach((line) => {
    const p = line.trim().split(/\s+-([^>]*)>\s*/);
    let prev = -1;
    for (let i = 0; i < p.length; i += 2) {
      const a = nd(p[i]);
      if (i && a >= 0 && prev >= 0 && a !== prev) {
        rawEdges.push({
          s: prev,
          t: a,
          label: (p[i - 1] || '').replace(/-+$/g, '').trim(),
        });
      }
      prev = a;
    }
  });

  const svg = (w, h, body) =>
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" width="100%" style="max-width:${w}px;font:13px 'Segoe UI',system-ui,sans-serif" fill="currentColor">${body}</svg>`;

  if (!nodes.length) {
    return svg(300, 60, '<text x="150" y="35" text-anchor="middle">Synoptique vide</text>');
  }

  // --- Couches (plus long chemin depuis les sources) ---
  const layer = nodes.map(() => 0);
  for (let pass = 0; pass < nodes.length; pass++) {
    rawEdges.forEach(({ s, t }) => {
      if (s !== t && layer[t] < layer[s] + 1) layer[t] = layer[s] + 1;
    });
  }

  // --- Arcs longs → segments via nœuds fantômes (évite les croisements) ---
  const edges = [];
  const wrapEdges = [];
  rawEdges.forEach((e) => {
    const ls = layer[e.s];
    const lt = layer[e.t];
    if (lt <= ls) {
      // Retour / même couche : détour externe (couloir dédié, sans croiser le flux)
      wrapEdges.push({ s: e.s, t: e.t, label: e.label });
      return;
    }
    if (lt === ls + 1) {
      edges.push({ s: e.s, t: e.t, label: e.label, real: true });
      return;
    }
    // lt > ls + 1 : chaîne de fantômes
    let prev = e.s;
    for (let L = ls + 1; L < lt; L++) {
      const dummy = nodes.length;
      nodes.push({ n: '', pill: false, w: 12, dummy: true });
      layer.push(L);
      edges.push({
        s: prev,
        t: dummy,
        label: L === ls + 1 ? e.label : '',
        real: L === ls + 1,
      });
      prev = dummy;
    }
    edges.push({ s: prev, t: e.t, label: '', real: false });
  });

  const maxL = Math.max(0, ...layer);
  const columns = Array.from({ length: maxL + 1 }, () => []);
  nodes.forEach((_, i) => columns[layer[i]].push(i));

  // --- Ordonnancement barycentre pour minimiser les croisements ---
  const posInCol = (col) => {
    const m = new Map();
    col.forEach((id, i) => m.set(id, i));
    return m;
  };

  const barycenter = (ids, neighborPos, neighborsOf) => {
    const scored = ids.map((id) => {
      const ns = neighborsOf(id);
      if (!ns.length) return { id, b: neighborPos.get(id) ?? 0 };
      const avg = ns.reduce((s, n) => s + (neighborPos.get(n) ?? 0), 0) / ns.length;
      return { id, b: avg };
    });
    scored.sort((a, b) => a.b - b.b || a.id - b.id);
    return scored.map((x) => x.id);
  };

  for (let iter = 0; iter < 8; iter++) {
    // gauche → droite
    for (let L = 1; L <= maxL; L++) {
      const prevPos = posInCol(columns[L - 1]);
      columns[L] = barycenter(
        columns[L],
        prevPos,
        (id) => edges.filter((e) => e.t === id && layer[e.s] === L - 1).map((e) => e.s),
      );
    }
    // droite → gauche
    for (let L = maxL - 1; L >= 0; L--) {
      const nextPos = posInCol(columns[L + 1]);
      columns[L] = barycenter(
        columns[L],
        nextPos,
        (id) => edges.filter((e) => e.s === id && layer[e.t] === L + 1).map((e) => e.t),
      );
    }
  }

  // --- Coordonnées ---
  const X = new Array(nodes.length);
  const Y = new Array(nodes.length);
  let W;
  let Ht;

  if (!V) {
    // Horizontal : colonnes L→R, nœuds empilés verticalement
    const colW = columns.map((col) =>
      Math.max(48, ...col.map((i) => (nodes[i].dummy ? 0 : nodes[i].w))),
    );
    let xOff = pad;
    const colX = columns.map((col, li) => {
      const cx = xOff + colW[li] / 2;
      xOff += colW[li] + (li < columns.length - 1 ? gapLayer : 0);
      return cx;
    });
    W = xOff + pad;

    const heights = columns.map((col) => {
      const real = col.filter((i) => !nodes[i].dummy);
      const n = Math.max(1, real.length || col.length);
      return n * H + (n - 1) * gapNode;
    });
    Ht = 2 * pad + Math.max(...heights, H);

    columns.forEach((col, li) => {
      const real = col.filter((i) => !nodes[i].dummy);
      const dummies = col.filter((i) => nodes[i].dummy);
      const stack = real.length ? real : col;
      const total = stack.length * H + Math.max(0, stack.length - 1) * gapNode;
      const y0 = pad + (Ht - 2 * pad - total) / 2 + H / 2;
      stack.forEach((id, k) => {
        X[id] = colX[li];
        Y[id] = y0 + k * (H + gapNode);
      });
      // Fantômes : alignés entre les ports des voisins (affiné après)
      dummies.forEach((id) => {
        if (X[id] == null) {
          X[id] = colX[li];
          Y[id] = Ht / 2;
        }
      });
    });

    // Positionner les fantômes au barycentre Y de leurs voisins
    for (let pass = 0; pass < 3; pass++) {
      nodes.forEach((n, i) => {
        if (!n.dummy) return;
        const preds = edges.filter((e) => e.t === i).map((e) => Y[e.s]);
        const succs = edges.filter((e) => e.s === i).map((e) => Y[e.t]);
        const vals = [...preds, ...succs].filter((v) => Number.isFinite(v));
        if (vals.length) Y[i] = vals.reduce((a, b) => a + b, 0) / vals.length;
      });
    }
  } else {
    // Vertical : lignes T→B
    const rowH = H;
    let yOff = pad;
    const rowY = columns.map((col, li) => {
      const cy = yOff + rowH / 2;
      yOff += rowH + (li < columns.length - 1 ? gapLayer : 0);
      return cy;
    });
    Ht = yOff + pad;

    const widths = columns.map((col) => {
      const real = col.filter((i) => !nodes[i].dummy);
      const stack = real.length ? real : col;
      return stack.reduce((s, id, k) => s + nodes[id].w + (k ? gapNode : 0), 0);
    });
    W = 2 * pad + Math.max(...widths, 120);

    columns.forEach((col, li) => {
      const real = col.filter((i) => !nodes[i].dummy);
      const stack = real.length ? real : col;
      const total = stack.reduce((s, id, k) => s + nodes[id].w + (k ? gapNode : 0), 0);
      let x = pad + (W - 2 * pad - total) / 2;
      stack.forEach((id) => {
        X[id] = x + nodes[id].w / 2;
        Y[id] = rowY[li];
        x += nodes[id].w + gapNode;
      });
      col.filter((i) => nodes[i].dummy && X[i] == null).forEach((id) => {
        X[id] = W / 2;
        Y[id] = rowY[li];
      });
    });

    for (let pass = 0; pass < 3; pass++) {
      nodes.forEach((n, i) => {
        if (!n.dummy) return;
        const preds = edges.filter((e) => e.t === i).map((e) => X[e.s]);
        const succs = edges.filter((e) => e.s === i).map((e) => X[e.t]);
        const vals = [...preds, ...succs].filter((v) => Number.isFinite(v));
        if (vals.length) X[i] = vals.reduce((a, b) => a + b, 0) / vals.length;
      });
    }
  }

  // --- Ports ordonnés : flèches entre couches adjacentes ne se croisent pas ---
  const uid = `sy${Math.random().toString(36).slice(2, 8)}`;
  let o = `<defs><marker id="${uid}-ar" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto"><path d="M0 0L10 5L0 10z" fill="currentColor"/></marker></defs>`;

  // Grouper les arcs par paire de couches adjacentes
  const byLane = new Map();
  edges.forEach((e, idx) => {
    const key = `${layer[e.s]}->${layer[e.t]}`;
    if (!byLane.has(key)) byLane.set(key, []);
    byLane.get(key).push({ ...e, idx });
  });

  const outPort = nodes.map(() => 0);
  const inPort = nodes.map(() => 0);
  const outCount = nodes.map(() => 0);
  const inCount = nodes.map(() => 0);
  edges.forEach((e) => {
    outCount[e.s]++;
    inCount[e.t]++;
  });

  // Trier chaque couloir pour un ordre monotone (sans croisement)
  byLane.forEach((list) => {
    list.sort((a, b) => {
      if (!V) {
        const dy = Y[a.s] - Y[b.s];
        if (Math.abs(dy) > 1) return dy;
        return Y[a.t] - Y[b.t];
      }
      const dx = X[a.s] - X[b.s];
      if (Math.abs(dx) > 1) return dx;
      return X[a.t] - X[b.t];
    });
  });

  // Assigner un index de port local par nœud (ordre de dessin)
  const edgePorts = new Map();
  byLane.forEach((list) => {
    list.forEach((e) => {
      const op = outPort[e.s]++;
      const ip = inPort[e.t]++;
      edgePorts.set(e.idx, { op, ip, oc: outCount[e.s], ic: inCount[e.t] });
    });
  });

  const portOffset = (i, count, span) => {
    if (count <= 1) return 0;
    const step = span / (count + 1);
    return step * (i + 1) - span / 2;
  };

  edges.forEach((e, idx) => {
    const ports = edgePorts.get(idx) || { op: 0, ip: 0, oc: 1, ic: 1 };
    const sn = nodes[e.s];
    const tn = nodes[e.t];
    let x1;
    let y1;
    let x2;
    let y2;
    let d;
    let lx;
    let ly;

    if (!V) {
      const span = Math.min(H - 12, 28);
      y1 = Y[e.s] + portOffset(ports.op, ports.oc, span);
      y2 = Y[e.t] + portOffset(ports.ip, ports.ic, span);
      x1 = X[e.s] + (sn.dummy ? 0 : sn.w / 2);
      x2 = X[e.t] - (tn.dummy ? 0 : tn.w / 2);
      // Courbe monotone : même ordre de ports ⇒ pas de croisement
      const dx = Math.max(36, (x2 - x1) * 0.45);
      d = `M${x1.toFixed(1)} ${y1.toFixed(1)} C${(x1 + dx).toFixed(1)} ${y1.toFixed(1)} ${(x2 - dx).toFixed(1)} ${y2.toFixed(1)} ${x2.toFixed(1)} ${y2.toFixed(1)}`;
      lx = (x1 + x2) / 2;
      ly = (y1 + y2) / 2 - 8;
    } else {
      const span = Math.min((sn.dummy ? 20 : sn.w) - 12, 40);
      x1 = X[e.s] + portOffset(ports.op, ports.oc, span);
      x2 = X[e.t] + portOffset(ports.ip, ports.ic, span);
      y1 = Y[e.s] + (sn.dummy ? 0 : H / 2);
      y2 = Y[e.t] - (tn.dummy ? 0 : H / 2);
      const dy = Math.max(28, (y2 - y1) * 0.45);
      d = `M${x1.toFixed(1)} ${y1.toFixed(1)} C${x1.toFixed(1)} ${(y1 + dy).toFixed(1)} ${x2.toFixed(1)} ${(y2 - dy).toFixed(1)} ${x2.toFixed(1)} ${y2.toFixed(1)}`;
      lx = (x1 + x2) / 2 + 10;
      ly = (y1 + y2) / 2 + 4;
    }

    const marker = e.t && !nodes[e.t].dummy ? ` marker-end="url(#${uid}-ar)"` : '';
    // Segments vers fantôme : trait plus léger, sans flèche si ce n'est pas la fin
    const opacity = nodes[e.t].dummy || nodes[e.s].dummy ? '0.55' : '0.8';
    o += `<path d="${d}" fill="none" stroke="currentColor" stroke-opacity="${opacity}" stroke-width="1.7"${marker}/>`;
    if (e.label && e.real) {
      o += `<text x="${lx.toFixed(1)}" y="${ly.toFixed(1)}" text-anchor="middle" font-size="11" opacity=".9">${esc(e.label)}</text>`;
    }
  });

  // Flèches retour : couloirs au-dessus/dessous (ou côtés) pour ne pas croiser le flux
  const wrapLane = 22;
  wrapEdges.forEach((e, wi) => {
    const sn = nodes[e.s];
    const tn = nodes[e.t];
    const lane = pad / 2 + wi * wrapLane;
    let d;
    let lx;
    let ly;
    if (!V) {
      const x1 = X[e.s] + sn.w / 2;
      const y1 = Y[e.s] - H / 2;
      const x2 = X[e.t] - tn.w / 2;
      const y2 = Y[e.t] - H / 2;
      const yTop = Math.min(y1, y2) - 18 - lane;
      d = `M${x1.toFixed(1)} ${y1.toFixed(1)} L${x1.toFixed(1)} ${yTop.toFixed(1)} L${x2.toFixed(1)} ${yTop.toFixed(1)} L${x2.toFixed(1)} ${y2.toFixed(1)}`;
      lx = (x1 + x2) / 2;
      ly = yTop - 4;
      Ht = Math.max(Ht, Math.abs(yTop) + pad + H);
      if (yTop < pad) {
        // décaler tout le dessin n'est pas trivial ici : on étend la hauteur haute via viewBox négatif
      }
    } else {
      const x1 = X[e.s] + sn.w / 2;
      const y1 = Y[e.s];
      const x2 = X[e.t] + tn.w / 2;
      const y2 = Y[e.t];
      const xRight = Math.max(x1, x2) + 24 + lane;
      d = `M${x1.toFixed(1)} ${(y1 + H / 2).toFixed(1)} L${xRight.toFixed(1)} ${(y1 + H / 2).toFixed(1)} L${xRight.toFixed(1)} ${(y2 - H / 2).toFixed(1)} L${x2.toFixed(1)} ${(y2 - H / 2).toFixed(1)}`;
      lx = xRight + 8;
      ly = (y1 + y2) / 2;
      W = Math.max(W, xRight + pad);
    }
    o += `<path d="${d}" fill="none" stroke="currentColor" stroke-opacity="0.75" stroke-width="1.7" stroke-dasharray="5 3" marker-end="url(#${uid}-ar)"/>`;
    if (e.label) {
      o += `<text x="${lx.toFixed(1)}" y="${ly.toFixed(1)}" text-anchor="middle" font-size="11" opacity=".9">${esc(e.label)}</text>`;
    }
  });

  // Nœuds réels uniquement
  nodes.forEach((n, i) => {
    if (n.dummy) return;
    const c1 = n.pill ? '#ff9f6b' : '#7c9aff';
    o += `<rect x="${(X[i] - n.w / 2).toFixed(1)}" y="${(Y[i] - H / 2).toFixed(1)}" width="${n.w}" height="${H}" rx="${n.pill ? 22 : 8}" fill="${c1}" fill-opacity=".16" stroke="${c1}" stroke-width="1.6"/><text x="${X[i].toFixed(1)}" y="${(Y[i] + 5).toFixed(1)}" text-anchor="middle">${esc(n.n)}</text>`;
  });

  let minY = Infinity;
  let maxY = -Infinity;
  let minX = Infinity;
  let maxX = -Infinity;
  nodes.forEach((n, i) => {
    if (!Number.isFinite(X[i]) || !Number.isFinite(Y[i])) return;
    const hw = n.dummy ? 4 : n.w / 2;
    minX = Math.min(minX, X[i] - hw);
    maxX = Math.max(maxX, X[i] + hw);
    minY = Math.min(minY, Y[i] - H / 2);
    maxY = Math.max(maxY, Y[i] + H / 2);
  });
  // Inclure les détours hauts des wraps
  if (wrapEdges.length && !V) {
    minY = Math.min(minY, pad / 2 - wrapEdges.length * wrapLane - 18);
  }
  const shiftX = minX < pad ? pad - minX : 0;
  const shiftY = minY < pad ? pad - minY : 0;
  if (shiftX || shiftY) {
    o = `<g transform="translate(${shiftX},${shiftY})">${o}</g>`;
  }
  W = Math.max(W, maxX + pad + shiftX);
  Ht = Math.max(Ht, maxY + pad + shiftY);

  return svg(Math.round(W), Math.round(Ht), o);
}

export { num, fm };
