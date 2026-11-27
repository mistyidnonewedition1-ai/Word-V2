/** Parseur d'équations naturelles → MathML (repris et isolé de la V1). */

const GR = {
  alpha: 'α', beta: 'β', gamma: 'γ', delta: 'δ', epsilon: 'ε', zeta: 'ζ', eta: 'η',
  theta: 'θ', kappa: 'κ', lambda: 'λ', mu: 'μ', nu: 'ν', xi: 'ξ', pi: 'π', rho: 'ρ',
  sigma: 'σ', tau: 'τ', phi: 'φ', chi: 'χ', psi: 'ψ', omega: 'ω', Gamma: 'Γ', Delta: 'Δ',
  Theta: 'Θ', Lambda: 'Λ', Pi: 'Π', Sigma: 'Σ', Phi: 'Φ', Psi: 'Ψ', Omega: 'Ω',
};
const MO = { times: '×', cdot: '·', pm: '±', approx: '≈', partial: '∂', nabla: '∇', deg: '°', leq: '≤', geq: '≥', neq: '≠' };
const OP = { '-': '−', '*': '·', '+-': '±', '<=': '≤', '>=': '≥', '!=': '≠', '~=': '≈', '->': '→', '<-': '←', '=>': '⇒' };
const OV = { vec: '→', bar: '‾', hat: '^', dot: '˙', tilde: '~' };
const FN = ['sin', 'cos', 'tan', 'ln', 'log', 'exp', 'min', 'max', 'arcsin', 'arccos', 'arctan'];
const KN = new Set([...Object.keys(GR), ...Object.keys(MO), ...Object.keys(OV), ...FN, 'inf', 'sqrt', 'root', 'sum', 'prod', 'lim', 'int', 'oint']);

export const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const mi = (x) => `<mi>${x}</mi>`;

export function conv(src) {
  const t = src.match(/"[^"]*"|\d+(?:[.,]\d+)?|\p{L}+|<=|>=|!=|~=|->|<-|=>|\+-|\S/gu) || [];
  let i = 0;
  const seq = (stop) => {
    let o = '';
    while (i < t.length && t[i] !== stop) o += frac().ml;
    return o;
  };
  const grp = () => {
    i++;
    const r = `<mrow>${seq(')')}</mrow>`;
    i++;
    return r;
  };
  const arg = () => (t[i] === '(' ? grp() : atom().ml);
  const sarg = () => {
    if (t[i] === '(') return grp();
    let s = '';
    if (t[i] === '-' || t[i] === '+') s = `<mo>${t[i++] === '-' ? '−' : '+'}</mo>`;
    const a = atom().ml;
    return s ? `<mrow>${s}${a}</mrow>` : a;
  };
  function atom() {
    const x = t[i++];
    if (x === undefined) return { ml: '' };
    if (x[0] === '"') return { ml: `<mtext>${esc(x.slice(1, -1))}</mtext>` };
    if (/^\d/.test(x)) return { ml: `<mn>${x}</mn>` };
    if (x === '(') {
      i--;
      const inn = grp();
      return { ml: `<mrow><mo>(</mo>${inn}<mo>)</mo></mrow>`, inn };
    }
    if (/^\p{L}+$/u.test(x)) {
      if (GR[x]) return { ml: mi(GR[x]) };
      if (x === 'inf') return { ml: mi('∞') };
      if (MO[x]) return { ml: `<mo>${MO[x]}</mo>` };
      if (FN.includes(x)) return { ml: `<mi mathvariant="normal">${x}</mi>` };
      if (x === 'sqrt') return { ml: `<msqrt>${arg()}</msqrt>` };
      if (x === 'root') {
        const a = arg();
        const b = arg();
        return { ml: `<mroot>${b}${a}</mroot>` };
      }
      if (OV[x]) return { ml: `<mover accent="true">${arg()}<mo>${OV[x]}</mo></mover>` };
      if (x === 'sum' || x === 'prod') return { ml: `<mo>${x === 'sum' ? '∑' : '∏'}</mo>`, big: 1 };
      if (x === 'lim') return { ml: '<mi>lim</mi>', big: 1 };
      if (x === 'int' || x === 'oint') return { ml: `<mo>${x === 'int' ? '∫' : '∮'}</mo>` };
      if (x.length > 1) {
        t.splice(i - 1, 1, ...x);
        i--;
        return atom();
      }
      return { ml: mi(x) };
    }
    return { ml: `<mo>${OP[x] || esc(x)}</mo>` };
  }
  function scripted() {
    const a = t[i] === '^' || t[i] === '_' ? { ml: '<mrow></mrow>' } : atom();
    let sub = '';
    let sup = '';
    while (t[i] === '^' || t[i] === '_') {
      const k = t[i++];
      const g = sarg();
      if (k === '^') sup = g;
      else sub = g;
    }
    if (!sub && !sup) return a;
    const b = a.ml;
    if (a.big) {
      return {
        ml: sub && sup
          ? `<munderover>${b}${sub}${sup}</munderover>`
          : sub
            ? `<munder>${b}${sub}</munder>`
            : `<mover>${b}${sup}</mover>`,
      };
    }
    return {
      ml: sub && sup
        ? `<msubsup>${b}${sub}${sup}</msubsup>`
        : sub
          ? `<msub>${b}${sub}</msub>`
          : `<msup>${b}${sup}</msup>`,
    };
  }
  function frac() {
    let a = scripted();
    while (t[i] === '/') {
      i++;
      let b;
      const w = t[i] || '';
      if (/^\p{L}{2,}$/u.test(w) && !KN.has(w)) {
        i++;
        b = { ml: `<mrow>${[...w].map(mi).join('')}</mrow>` };
      } else b = scripted();
      a = { ml: `<mfrac>${a.inn || a.ml}${b.inn || b.ml}</mfrac>` };
    }
    return a;
  }
  let out = '';
  while (i < t.length) out += seq();
  return out;
}

export function render(s, block) {
  return `<math xmlns="http://www.w3.org/1998/Math/MathML" display="${block ? 'block' : 'inline'}"><mrow>${conv(s)}</mrow></math>`;
}

export { GR };
