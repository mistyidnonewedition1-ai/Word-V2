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

export function synSVG(c) {
  const N = [];
  const ix = {};
  const E = [];
  const H = 44;
  const pad = 24;
  const txt = c.t.replace(/→/g, '->');
  const nd = (raw) => {
    let n = raw.trim();
    const pill = /^\(.*\)$/.test(n);
    if (pill) n = n.slice(1, -1).trim();
    if (!n) return -1;
    const k = n.toLowerCase();
    if (!(k in ix)) {
      ix[k] = N.length;
      N.push({ n, pill, w: Math.max(96, n.length * 7.6 + 28) });
    } else if (pill) N[ix[k]].pill = true;
    return ix[k];
  };
  txt.split('\n').forEach((l) => {
    const p = l.trim().split(/\s+-([^>]*)>\s*/);
    let b = -1;
    for (let i = 0; i < p.length; i += 2) {
      const a = nd(p[i]);
      if (i && a >= 0 && b >= 0) E.push([b, a, (p[i - 1] || '').replace(/-+$/, '').trim()]);
      b = a;
    }
  });
  const svg = (w, h, body) =>
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" width="100%" style="max-width:${w}px;font:13px 'Segoe UI',system-ui,sans-serif" fill="currentColor">${body}</svg>`;
  if (!N.length) return svg(300, 60, '<text x="150" y="35" text-anchor="middle">Synoptique vide</text>');
  const L = N.map(() => 0);
  for (let k = 0; k < N.length; k++) {
    E.forEach(([s, t]) => {
      if (s !== t && L[t] < L[s] + 1) L[t] = Math.min(L[s] + 1, N.length - 1);
    });
  }
  const G = [];
  N.forEach((_, i) => (G[L[i]] = G[L[i]] || []).push(i));
  const g2 = G.filter((g) => g && g.length);
  const mx = Math.max(...g2.map((g) => g.length));
  const mw = Math.max(...N.map((n) => n.w));
  const V = c.v;
  const X = [];
  const Y = [];
  let W;
  let Ht;
  if (!V) {
    let off = pad;
    const sp = H + 34;
    const mid = pad + ((mx - 1) * sp) / 2 + H / 2;
    g2.forEach((g) => {
      const w = Math.max(0, ...g.map((i) => N[i].w));
      g.forEach((i, k) => {
        X[i] = off + w / 2;
        Y[i] = mid + (k - (g.length - 1) / 2) * sp;
      });
      off += w + (g.length ? 84 : 0);
    });
    W = off - 84 + pad;
    Ht = 2 * pad + (mx - 1) * sp + H;
  } else {
    const sp = mw + 36;
    const mid = pad + ((mx - 1) * sp) / 2 + mw / 2;
    g2.forEach((g, li) =>
      g.forEach((i, k) => {
        Y[i] = pad + H / 2 + li * (H + 60);
        X[i] = mid + (k - (g.length - 1) / 2) * sp;
      }),
    );
    W = 2 * pad + (mx - 1) * sp + mw;
    Ht = 2 * pad + g2.length * H + (g2.length - 1) * 60;
  }
  let o =
    '<defs><marker id="sy-ar" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="8" markerHeight="8" orient="auto-start-reverse"><path d="M0 0L10 5L0 10z" fill="currentColor"/></marker></defs>';
  E.forEach(([s, t, l]) => {
    let x1;
    let y1;
    let x2;
    let y2;
    let d;
    if (!V) {
      x1 = X[s] + N[s].w / 2;
      y1 = Y[s];
      x2 = X[t] - N[t].w / 2;
      y2 = Y[t];
      const dx = Math.max(30, Math.abs(x2 - x1) / 2);
      d = `M${x1} ${y1}C${x1 + dx} ${y1} ${x2 - dx} ${y2} ${x2} ${y2}`;
    } else {
      x1 = X[s];
      y1 = Y[s] + H / 2;
      x2 = X[t];
      y2 = Y[t] - H / 2;
      const dy = Math.max(24, Math.abs(y2 - y1) / 2);
      d = `M${x1} ${y1}C${x1} ${y1 + dy} ${x2} ${y2 - dy} ${x2} ${y2}`;
    }
    o += `<path d="${d}" fill="none" stroke="currentColor" stroke-opacity=".75" stroke-width="1.6" marker-end="url(#sy-ar)"/>`;
    if (l) {
      o += V
        ? `<text x="${(x1 + x2) / 2 + 8}" y="${(y1 + y2) / 2 + 4}" font-size="11" opacity=".85">${esc(l)}</text>`
        : `<text x="${(x1 + x2) / 2}" y="${(y1 + y2) / 2 - 7}" text-anchor="middle" font-size="11" opacity=".85">${esc(l)}</text>`;
    }
  });
  N.forEach((n, i) => {
    const c1 = n.pill ? '#ff9f6b' : '#7c9aff';
    o += `<rect x="${X[i] - n.w / 2}" y="${Y[i] - H / 2}" width="${n.w}" height="${H}" rx="${n.pill ? 22 : 8}" fill="${c1}" fill-opacity=".16" stroke="${c1}" stroke-width="1.6"/><text x="${X[i]}" y="${Y[i] + 5}" text-anchor="middle">${esc(n.n)}</text>`;
  });
  return svg(Math.round(W), Math.round(Ht), o);
}

export { num, fm };
