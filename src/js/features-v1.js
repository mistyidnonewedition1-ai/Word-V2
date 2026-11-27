const PAL=['#7c9aff','#ff9f6b','#5ed6a0','#f2d16b','#d98cff','#ff7b9c','#6bd4ff'];
const num=s=>parseFloat(String(s).replace(',','.'));
const fm=v=>String(+v.toPrecision(6));
function ticks(a,b){const r=(b-a)||1,p=10**Math.floor(Math.log10(r/5)),f=[1,2,5,10].map(k=>k*p).find(s=>r/s<=6),o=[];for(let i=Math.ceil(a/f-1e-9);i*f<=b+f*1e-9;i++)o.push(+(i*f).toFixed(10));return o}
const tcode=(n,f)=>{const p=x=>String(x).padStart(2,'0'),s=Math.floor(n/f);return[Math.floor(s/3600),Math.floor(s/60)%60,s%60,n%f].map(p).join(':')};

function chartSVG(c){
  const W=640,H=380,T=(x,y,s,a,x2)=>`<text x="${x}" y="${y}" text-anchor="${a||'middle'}" ${x2||''}>${esc(String(s))}</text>`;
  const R=c.data.split('\n').map(l=>l.trim()).filter(Boolean).map(l=>l.split(/[;\t]/).map(s=>s.trim()));
  let o=`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="100%" style="max-width:${W}px;font:12px 'Segoe UI',system-ui,sans-serif" fill="currentColor">`;
  if(c.title)o+=T(W/2,22,c.title,0,'font-size="15" font-weight="600"');
  const ty=c.type;
  if(!R.length)return o+'</svg>';
  if(ty==='pie'||ty==='donut'){
    const rows=R.filter(r=>r.length>1&&!isNaN(num(r[1]))),tot=rows.reduce((s,r)=>s+Math.max(0,num(r[1])),0)||1,cx=190,cy=210,r0=135,ri=ty==='donut'?70:0;let a=-Math.PI/2;
    rows.forEach((r,i)=>{const v=Math.max(0,num(r[1])),d=Math.min(v/tot*2*Math.PI,6.2831),b=a+d,P=(q,t)=>[(cx+q*Math.cos(t)).toFixed(2),(cy+q*Math.sin(t)).toFixed(2)],[x1,y1]=P(r0,a),[x2,y2]=P(r0,b),[x3,y3]=P(ri,b),[x4,y4]=P(ri,a),g=d>Math.PI?1:0,col=PAL[i%PAL.length];
      o+=`<path d="M${x1} ${y1}A${r0} ${r0} 0 ${g} 1 ${x2} ${y2}L${x3} ${y3}A${ri} ${ri} 0 ${g} 0 ${x4} ${y4}Z" fill="${col}"/>`;
      o+=`<rect x="360" y="${70+i*24}" width="12" height="12" rx="2" fill="${col}"/>`+T(380,81+i*24,`${r[0]} : ${(v/tot*100).toFixed(1)} %`,'start');a=b});
    return o+'</svg>';
  }
  let S=[],cats=null,numx=false;
  if(ty==='func'){numx=true;const x0=c.x0||0,x1=isFinite(c.x1)?c.x1:10,N=300;
    R.forEach(r=>{let f;try{f=new Function('x','with(Math){return '+r[0].replace(/\^/g,'**').replace(/\bpi\b/gi,'PI')+'}')}catch(_){return}
      const p=[];for(let i=0;i<=N;i++){const x=c.logx&&x0>0?x0*(x1/x0)**(i/N):x0+(x1-x0)*i/N;let y;try{y=f(x)}catch(_){y=NaN}if(isFinite(y))p.push({x,y})}S.push({n:'y = '+r[0],p})})}
  else if(ty==='scatter'){numx=true;const h=R[0];for(let j=1;j<h.length;j++)S.push({n:h[j],p:R.slice(1).map(r=>({x:num(r[0]),y:num(r[j])})).filter(q=>isFinite(q.x)&&isFinite(q.y))})}
  else{const h=R[0];cats=R.slice(1).map(r=>r[0]);for(let j=1;j<h.length;j++)S.push({n:h[j],p:R.slice(1).map((r,i)=>({x:i,y:num(r[j])||0}))})}
  if(!S.length||!S.some(s=>s.p.length))return o+T(W/2,H/2,'Données incomplètes')+'</svg>';
  const st=ty==='stack',L0=62,L1=W-22,T0=S.length>1?58:(c.title?40:20),T1=H-(c.xl?56:38),pw=L1-L0,ph=T1-T0;
  let y0,y1;
  if(st){const sums=S[0].p.map((_,i)=>S.reduce((a,s)=>a+Math.max(0,s.p[i]?s.p[i].y:0),0));y0=0;y1=Math.max(...sums)}
  else{const ys=S.flatMap(s=>s.p.map(q=>q.y));y0=Math.min(...ys);y1=Math.max(...ys)}
  if(['bar','stack','area'].includes(ty))y0=Math.min(0,y0);
  if(y0===y1)y1=y0+1;
  let yt=ticks(y0,y1);if(yt.length>1){const s=yt[1]-yt[0];y0=Math.floor(y0/s+1e-9)*s;y1=Math.ceil(y1/s-1e-9)*s;yt=ticks(y0,y1)}
  const sy=v=>T1-(v-y0)/(y1-y0)*ph;let sx,xt;
  if(numx){const xs=S.flatMap(s=>s.p.map(q=>q.x));let a=Math.min(...xs),b=Math.max(...xs);if(a===b)b=a+1;
    if(c.logx&&a>0){const la=Math.log10(a),lb=Math.log10(b);sx=v=>L0+(Math.log10(v)-la)/(lb-la)*pw;xt=[];for(let k=Math.ceil(la-1e-9);k<=lb+1e-9;k++)xt.push(10**k)}
    else{xt=ticks(a,b);a=Math.min(a,xt[0]);b=Math.max(b,xt[xt.length-1]);sx=v=>L0+(v-a)/(b-a)*pw}}
  else{const bw=pw/cats.length;sx=i=>L0+(i+.5)*bw;xt=cats.map((_,i)=>i)}
  const gl=(x1,y1,x2,y2,op)=>`<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="currentColor" stroke-opacity="${op}"/>`;
  yt.forEach(v=>{o+=gl(L0,sy(v),L1,sy(v),.18)+T(L0-8,sy(v)+4,fm(v),'end')});
  xt.forEach(v=>{if(numx)o+=gl(sx(v),T0,sx(v),T1,.12);o+=T(sx(v),T1+16,numx?fm(v):cats[v])});
  if(y0<0)o+=gl(L0,sy(0),L1,sy(0),.6);
  o+=gl(L0,T0,L0,T1,.6)+gl(L0,T1,L1,T1,.6);
  const bw=pw/(cats?cats.length:1);
  S.forEach((s,j)=>{const col=PAL[j%PAL.length];
    if(ty==='bar'||ty==='stack'){const gw=bw*.78,w=st?gw:gw/S.length;
      s.p.forEach((q,i)=>{let base=0;if(st)for(let k=0;k<j;k++)base+=Math.max(0,S[k].p[i]?S[k].p[i].y:0);
        const top=st?base+Math.max(0,q.y):q.y,bot=st?base:0,ya=sy(top),yb=sy(bot);
        o+=`<rect x="${(L0+i*bw+(bw-gw)/2+(st?0:j*w)).toFixed(1)}" y="${Math.min(ya,yb).toFixed(1)}" width="${(w-1).toFixed(1)}" height="${Math.max(Math.abs(ya-yb),0).toFixed(1)}" fill="${col}"/>`})}
    else{const pts=s.p.map(q=>[sx(q.x),sy(q.y)]);if(!pts.length)return;
      if(ty!=='scatter'){const d='M'+pts.map(p=>p[0].toFixed(1)+' '+p[1].toFixed(1)).join('L');
        if(ty==='area')o+=`<path d="${d}L${pts[pts.length-1][0].toFixed(1)} ${sy(Math.max(y0,0))}L${pts[0][0].toFixed(1)} ${sy(Math.max(y0,0))}Z" fill="${col}" fill-opacity=".25"/>`;
        o+=`<path d="${d}" fill="none" stroke="${col}" stroke-width="2"/>`}
      if(ty==='scatter'||(ty!=='func'&&pts.length<=30))pts.forEach(p=>{o+=`<circle cx="${p[0].toFixed(1)}" cy="${p[1].toFixed(1)}" r="${ty==='scatter'?4:3}" fill="${col}"/>`})}});
  if(S.length>1){let x=L0;S.forEach((s,j)=>{o+=`<rect x="${x}" y="38" width="12" height="12" rx="2" fill="${PAL[j%PAL.length]}"/>`+T(x+18,48,s.n,'start');x+=34+s.n.length*7})}
  if(c.xl)o+=T((L0+L1)/2,H-10,c.xl);
  if(c.yl)o+=`<text transform="translate(16 ${(T0+T1)/2}) rotate(-90)" text-anchor="middle">${esc(c.yl)}</text>`;
  return o+'</svg>';
}

const CALC=[
 {n:'Décibels : somme de niveaux',f:[['Niveaux en dB (séparés par ;)','80;83']],r:(v,r)=>{const a=r[0].split(';').map(num);return `L = ${(10*Math.log10(a.reduce((s,l)=>s+10**(l/10),0))).toFixed(1)} dB`}},
 {n:'Rapport de tension en dB',f:[['U2 / U1',2]],r:([k])=>`${(20*Math.log10(k)).toFixed(2)} dB`},
 {n:'Rapport de puissance en dB',f:[['P2 / P1',2]],r:([k])=>`${(10*Math.log10(k)).toFixed(2)} dB`},
 {n:'Niveau sonore selon la distance',f:[['Niveau à 1 m (dB SPL)',90],['Distance (m)',8]],r:([L,d])=>`L(${d} m) = ${(L-20*Math.log10(d)).toFixed(1)} dB SPL`},
 {n:'Fréquence et longueur d’onde (son)',f:[['Fréquence (Hz)',1000]],r:([f])=>`λ = ${(343/f).toFixed(3)} m (célérité 343 m/s)`},
 {n:'Fréquence de Nyquist',f:[['Échantillonnage fe (Hz)',48000]],r:([fe])=>`f max = ${fe/2} Hz`},
 {n:'Taille d’un fichier audio PCM',f:[['Échantillonnage (Hz)',48000],['Résolution (bits)',24],['Canaux',2],['Durée (min)',60]],r:([fs,b,c,m])=>`${(fs*b*c*m*60/8/1e6).toFixed(1)} Mo`},
 {n:'Taille d’un fichier vidéo',f:[['Débit (Mb/s)',50],['Durée (min)',10]],r:([d,m])=>`${(d*m*60/8/1e3).toFixed(2)} Go`},
 {n:'Durée, images et timecode',f:[['Images par seconde',25],['Durée (s)',90]],r:([i,s])=>`${i*s} images, timecode ${tcode(i*s,Math.round(i))}`},
 {n:'Temps de réverbération (Sabine)',f:[['Volume (m³)',200],['Absorption équivalente (m²)',40]],r:([V,A])=>`TR = ${(0.161*V/A).toFixed(2)} s`}
];

function synSVG(c){
  const N=[],ix={},E=[],H=44,pad=24,txt=c.t.replace(/→/g,'->');
  const nd=raw=>{let n=raw.trim();const pill=/^\(.*\)$/.test(n);if(pill)n=n.slice(1,-1).trim();if(!n)return -1;const k=n.toLowerCase();
    if(!(k in ix)){ix[k]=N.length;N.push({n,pill,w:Math.max(96,n.length*7.6+28)})}else if(pill)N[ix[k]].pill=true;return ix[k]};
  txt.split('\n').forEach(l=>{const p=l.trim().split(/\s+-([^>]*)>\s*/);let b=-1;
    for(let i=0;i<p.length;i+=2){const a=nd(p[i]);if(i&&a>=0&&b>=0)E.push([b,a,(p[i-1]||'').replace(/-+$/,'').trim()]);b=a}});
  const svg=(w,h,body)=>`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" width="100%" style="max-width:${w}px;font:13px 'Segoe UI',system-ui,sans-serif" fill="currentColor">${body}</svg>`;
  if(!N.length)return svg(300,60,'<text x="150" y="35" text-anchor="middle">Synoptique vide</text>');
  const L=N.map(()=>0);for(let k=0;k<N.length;k++)E.forEach(([s,t])=>{if(s!==t&&L[t]<L[s]+1)L[t]=Math.min(L[s]+1,N.length-1)});
  const G=[];N.forEach((_,i)=>(G[L[i]]=G[L[i]]||[]).push(i));const g2=G.filter(g=>g&&g.length),mx=Math.max(...g2.map(g=>g.length)),mw=Math.max(...N.map(n=>n.w)),V=c.v;
  const X=[],Y=[];let W,Ht;
  if(!V){let off=pad;const sp=H+34,mid=pad+(mx-1)*sp/2+H/2;g2.forEach(g=>{const w=Math.max(0,...g.map(i=>N[i].w));g.forEach((i,k)=>{X[i]=off+w/2;Y[i]=mid+(k-(g.length-1)/2)*sp});off+=w+(g.length?84:0)});W=off-84+pad;Ht=2*pad+(mx-1)*sp+H}
  else{const sp=mw+36,mid=pad+(mx-1)*sp/2+mw/2;g2.forEach((g,li)=>g.forEach((i,k)=>{Y[i]=pad+H/2+li*(H+60);X[i]=mid+(k-(g.length-1)/2)*sp}));W=2*pad+(mx-1)*sp+mw;Ht=2*pad+g2.length*H+(g2.length-1)*60}
  let o='<defs><marker id="sy-ar" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="8" markerHeight="8" orient="auto-start-reverse"><path d="M0 0L10 5L0 10z" fill="currentColor"/></marker></defs>';
  E.forEach(([s,t,l])=>{let x1,y1,x2,y2,d;
    if(!V){x1=X[s]+N[s].w/2;y1=Y[s];x2=X[t]-N[t].w/2;y2=Y[t];const dx=Math.max(30,Math.abs(x2-x1)/2);d=`M${x1} ${y1}C${x1+dx} ${y1} ${x2-dx} ${y2} ${x2} ${y2}`}
    else{x1=X[s];y1=Y[s]+H/2;x2=X[t];y2=Y[t]-H/2;const dy=Math.max(24,Math.abs(y2-y1)/2);d=`M${x1} ${y1}C${x1} ${y1+dy} ${x2} ${y2-dy} ${x2} ${y2}`}
    o+=`<path d="${d}" fill="none" stroke="currentColor" stroke-opacity=".75" stroke-width="1.6" marker-end="url(#sy-ar)"/>`;
    if(l)o+=V?`<text x="${(x1+x2)/2+8}" y="${(y1+y2)/2+4}" font-size="11" opacity=".85">${esc(l)}</text>`:`<text x="${(x1+x2)/2}" y="${(y1+y2)/2-7}" text-anchor="middle" font-size="11" opacity=".85">${esc(l)}</text>`});
  N.forEach((n,i)=>{const c1=n.pill?'#ff9f6b':'#7c9aff';
    o+=`<rect x="${X[i]-n.w/2}" y="${Y[i]-H/2}" width="${n.w}" height="${H}" rx="${n.pill?22:8}" fill="${c1}" fill-opacity=".16" stroke="${c1}" stroke-width="1.6"/><text x="${X[i]}" y="${Y[i]+5}" text-anchor="middle">${esc(n.n)}</text>`});
  return svg(Math.round(W),Math.round(Ht),o);
}

//--DOM
document.querySelector('style').textContent+=`
.tabs{display:flex;gap:2px;flex-wrap:wrap}.tabs button{border:1px solid var(--line);flex:1;padding:6px 4px;font-size:13px}.tabs button.on{background:var(--accbg);border-color:var(--acc);color:var(--acc)}
.tab{display:none;flex-direction:column;gap:14px}.tab.on{display:flex}
.panel input[type=text],.panel input[type=number],.panel select{width:100%;font:inherit;font-size:14px;padding:6px 8px;border:1px solid var(--line);border-radius:8px;background:var(--field);color:var(--ink)}
.panel input[type=number]{width:70px}.panel .lb{flex-direction:column;align-items:stretch;gap:3px;font-size:13px;color:var(--soft)}
.panel details{border:1px solid var(--line);border-radius:10px;padding:8px 10px;background:var(--field)}.panel summary{cursor:pointer;font-size:14px}
.panel .cb{display:flex;flex-direction:column;gap:8px;margin-top:10px}.res{font-weight:600;color:var(--acc);font-size:15px}
#cpv{background:var(--field);border:1px solid var(--line);border-radius:10px;padding:8px;overflow:auto}
#doc table{border-collapse:collapse;width:100%;margin:8px 0;table-layout:fixed}
#doc td,#doc th{border:1px solid #5a6ea3;padding:0 8px;line-height:32px;min-height:32px;vertical-align:top;word-break:break-word}
#doc th{background:var(--accbg);color:var(--acc);text-align:left}
.cht{margin:8px 0;text-align:center;cursor:pointer;border-radius:6px}.cht:hover,.cht.on{box-shadow:0 0 0 1px var(--acc)}
@media print{#doc td,#doc th{border-color:#000}#doc th{background:#eee;color:#000}.cht:hover{box-shadow:none}}`;

const P=document.querySelector('.panel'),mkEl=(h,id)=>{const d=document.createElement('div');d.id=id;d.className='tab';d.innerHTML=h;return d};
const eqw=mkEl('','t-eq');[...P.children].forEach(x=>eqw.append(x));
const btn=(par,label,fn,title,cls)=>{const b=document.createElement('button');b.textContent=label;if(title)b.title=title;if(cls)b.className=cls;b.onmousedown=e=>e.preventDefault();b.onclick=fn;par.append(b);return b};
const tbw=mkEl(`<h3>Tableau</h3>
<div class="row"><label>Lignes <input id="tr" type="number" min="2" max="30" value="4"></label><label>Colonnes <input id="tcn" type="number" min="1" max="10" value="3"></label></div>
<button class="main" id="tins">Insérer un tableau</button>
<div><h4>Modèles audiovisuel</h4><div class="pal" id="tm"></div></div>
<div><h4>Modifier (cliquez d’abord dans une cellule)</h4><div class="pal" id="to"></div></div>
<p class="hint">La touche Tab passe à la cellule suivante et ajoute une ligne en fin de tableau.</p>`,'t-tb');
const chw=mkEl(`<h3>Graphique</h3>
<select id="ct"><option value="bar">Histogramme / barres</option><option value="stack">Barres empilées</option><option value="line">Courbe (lignes)</option><option value="area">Aires</option><option value="scatter">Nuage de points</option><option value="pie">Camembert</option><option value="donut">Anneau</option><option value="func">Courbe d’une fonction y = f(x)</option></select>
<input type="text" id="cti" placeholder="Titre du graphique">
<div class="row"><input type="text" id="cxl" placeholder="Axe X (unité)" style="flex:1"><input type="text" id="cyl" placeholder="Axe Y (unité)" style="flex:1"></div>
<textarea id="cd" spellcheck="false" style="height:110px;font-size:14px" aria-label="Données"></textarea>
<div class="row" id="cfn"><label class="lb">x min <input type="number" id="cx0" value="0" step="any"></label><label class="lb">x max <input type="number" id="cx1" value="10" step="any"></label><label><input type="checkbox" id="clg"> Axe X logarithmique</label></div>
<div id="cpv"></div>
<div class="row"><button class="main" id="cins">Insérer</button><button id="cdel" style="display:none;color:#ff8a80">Supprimer</button><button id="cfrom" class="out">Depuis le tableau</button></div>
<div><h4>Exemples</h4><div class="pal" id="cex"></div></div>
<p class="hint">Une ligne par ligne de données, colonnes séparées par <b>;</b> ou tabulation (le copier-coller depuis Excel fonctionne). La première ligne contient les noms des séries. Pour une fonction, écrivez une expression par ligne, par exemple <b>sin(2*pi*x)</b>. Cliquez sur un graphique du document pour le modifier.</p>`,'t-ch');
const ouw=mkEl(`<h3>Calculs audiovisuel</h3><div id="cl" style="display:flex;flex-direction:column;gap:8px"></div><div><h4>Symboles à insérer</h4><div class="pal" id="sy"></div></div><p class="hint">Chaque calcul se met à jour en direct. « Insérer » place le résultat dans le document, à l’endroit du curseur.</p>`,'t-ou');
const syw=mkEl(`<h3>Synoptique</h3>
<textarea id="sd" spellcheck="false" style="height:150px;font-size:14px" aria-label="Synoptique"></textarea>
<label><input type="checkbox" id="sv"> Disposition verticale</label>
<div id="spv" style="background:var(--field);border:1px solid var(--line);border-radius:10px;padding:8px;overflow:auto"></div>
<div class="row"><button class="main" id="sins">Insérer</button><button id="sdel" style="display:none;color:#ff8a80">Supprimer</button></div>
<div><h4>Exemples</h4><div class="pal" id="sex"></div></div>
<p class="hint">Écrivez la chaîne avec des flèches : <b>Micro -&gt; Console -&gt; Ampli</b>. Une ligne par chaîne : un même nom désigne le même bloc, ce qui crée les branches. Pour nommer un câble : <b>Micro -XLR-&gt; Console</b>. Un nom entre parenthèses, comme <b>(Enceintes)</b>, devient une entrée ou une sortie (en orange). Cliquez sur un synoptique du document pour le modifier.</p>`,'t-sy');
const tabs=document.createElement('div');tabs.className='tabs';
const show=id=>{[eqw,tbw,chw,syw,ouw].forEach(t=>t.classList.toggle('on',t.id===id));[...tabs.children].forEach(b=>b.classList.toggle('on',b.dataset.t===id))};
[['t-eq','Équation'],['t-tb','Tableau'],['t-ch','Graphique'],['t-sy','Synoptique'],['t-ou','Outils']].forEach(([id,l])=>{const b=btn(tabs,l,()=>show(id));b.dataset.t=id});
P.append(tabs,eqw,tbw,chw,syw,ouw);show('t-eq');

function putInline(n){doc.focus();const s=getSelection();let r=saved;if(!r||!doc.contains(r.commonAncestorContainer)){r=document.createRange();r.selectNodeContents(doc);r.collapse(false)}
  s.removeAllRanges();s.addRange(r);r.deleteContents();r.insertNode(n);r=document.createRange();r.setStartAfter(n);r.collapse(true);s.removeAllRanges();s.addRange(r);saved=r.cloneRange();store()}
function putBlock(n){let c=saved&&doc.contains(saved.commonAncestorContainer)?saved.commonAncestorContainer:null;
  while(c&&c.parentNode!==doc&&c!==doc)c=c.parentNode;
  const p=document.createElement('p');p.innerHTML='<br>';
  if(c&&c!==doc)c.after(n);else doc.append(n);
  n.after(p);const r=document.createRange();r.setStart(p,0);r.collapse(true);saved=r;store()}
const curCell=()=>{if(!saved)return null;let n=saved.commonAncestorContainer;n=n.nodeType===1?n:n.parentElement;return n&&doc.contains(n)?n.closest('td,th'):null};
const newCell=t=>{const d=document.createElement(t||'td');d.innerHTML='<br>';return d};

/* Tableaux */
function mkTable(h,rows,cols){const t=document.createElement('table'),n=h?h.length:cols;let s='<tr>'+Array.from({length:n},(_,i)=>`<th>${h?esc(h[i]):''}</th>`).join('')+'</tr>';
  for(let i=1;i<rows;i++)s+='<tr>'+'<td></td>'.repeat(n)+'</tr>';t.innerHTML=s;t.querySelectorAll('td,th').forEach(c=>{if(!c.textContent)c.innerHTML='<br>'});return t}
$('tins').onclick=()=>putBlock(mkTable(null,Math.max(2,+$('tr').value||4),Math.max(1,+$('tcn').value||3)));
const TPL={'Feuille de service':['Heure','Séquence','Lieu','Équipe','Matériel'],'Patch son':['Voie','Source','Micro','Alim. fantôme','Pied','Remarques'],'Plan de tournage':['N°','Plan','Valeur','Mouvement','Focale','Durée'],'Découpage technique':['Plan','Image','Son','Durée'],'Budget':['Poste','Qté','Prix unitaire','Total (€)']};
Object.keys(TPL).forEach(k=>btn($('tm'),k,()=>putBlock(mkTable(TPL[k],5))));
const OPS={
 '+ Ligne':c=>{const r=c.parentNode,n=document.createElement('tr');for(let i=0;i<r.cells.length;i++)n.append(newCell());r.after(n)},
 '+ Colonne':c=>{const i=c.cellIndex;[...c.closest('table').rows].forEach(r=>r.cells[i]&&r.cells[i].after(newCell(r.cells[i].tagName)))},
 '− Ligne':c=>{if(c.closest('table').rows.length>1)c.parentNode.remove()},
 '− Colonne':c=>{const i=c.cellIndex,t=c.closest('table');if(c.parentNode.cells.length>1)[...t.rows].forEach(r=>r.cells[i]&&r.cells[i].remove())},
 'Σ Total des colonnes':c=>{const t=c.closest('table'),n=document.createElement('tr'),w=t.rows[0].cells.length;
   for(let j=0;j<w;j++){const d=newCell();let s=0,k=0;for(let i=1;i<t.rows.length;i++){const v=num(t.rows[i].cells[j]&&t.rows[i].cells[j].textContent);if(isFinite(v)){s+=v;k++}}
     d.textContent=j===0?'Total':(k?fm(s):'');if(!d.textContent)d.innerHTML='<br>';n.append(d)}t.append(n)},
 'Supprimer le tableau':c=>c.closest('table').remove()};
Object.keys(OPS).forEach(k=>btn($('to'),k,()=>{const c=curCell();if(!c){alert('Cliquez d’abord dans une cellule du tableau.');return}OPS[k](c);store()}));
doc.addEventListener('keydown',e=>{if(e.key!=='Tab')return;const a=getSelection().anchorNode,el=a&&(a.nodeType===1?a:a.parentElement),c=el&&el.closest('td,th');if(!c||!doc.contains(c))return;
  e.preventDefault();let n=c.nextElementSibling||(c.parentNode.nextElementSibling&&c.parentNode.nextElementSibling.cells[0]);
  if(!n){OPS['+ Ligne'](c);n=c.parentNode.nextElementSibling.cells[0];store()}
  const r=document.createRange();r.selectNodeContents(n);r.collapse(true);const s=getSelection();s.removeAllRanges();s.addRange(r)});

/* Graphiques */
let curCh=null;
const PH={bar:'Catégorie;Série 1;Série 2\nCaméra;1200;900\nSon;800;700',stack:'Catégorie;Série 1;Série 2\nA;3;5\nB;4;2',line:'Mois;Série 1\nJan;3\nFév;5\nMars;4',area:'Mois;Série 1\nJan;3\nFév;5\nMars;4',scatter:'x;y\n1;2\n2;3.5\n3;3.9',pie:'Poste;Valeur\nImage;40\nSon;25\nMontage;35',donut:'Poste;Valeur\nImage;40\nSon;25\nMontage;35',func:'20*log10(1/sqrt(1+(x/1000)^2))'};
const cget=()=>({type:$('ct').value,title:$('cti').value,xl:$('cxl').value,yl:$('cyl').value,data:$('cd').value,logx:$('clg').checked,x0:num($('cx0').value),x1:num($('cx1').value)});
const cset=c=>{$('ct').value=c.type;$('cti').value=c.title||'';$('cxl').value=c.xl||'';$('cyl').value=c.yl||'';$('cd').value=c.data||'';$('clg').checked=!!c.logx;$('cx0').value=isFinite(c.x0)?c.x0:0;$('cx1').value=isFinite(c.x1)?c.x1:10;cref()};
function cref(){const c=cget();$('cd').placeholder=PH[c.type]||'';$('cfn').style.display=c.type==='func'||c.type==='scatter'?'flex':'none';
  try{$('cpv').innerHTML=chartSVG(c.data.trim()?c:{...c,data:PH[c.type]})}catch(_){$('cpv').textContent='Données incomplètes'}}
['ct','cti','cxl','cyl','cd','cx0','cx1','clg'].forEach(i=>{$(i).addEventListener('input',cref);$(i).addEventListener('change',cref)});
function cstop(){if(curCh)curCh.classList.remove('on');curCh=null;$('cdel').style.display='none';$('cins').textContent='Insérer'}
$('cins').onclick=()=>{const c=cget();if(!c.data.trim()){alert('Saisissez d’abord des données.');return}
  const n=curCh||Object.assign(document.createElement('div'),{className:'cht'});n.contentEditable='false';n.dataset.c=JSON.stringify(c);n.innerHTML=chartSVG(c);
  if(!curCh)putBlock(n);cstop();store()};
$('cdel').onclick=()=>{if(curCh){curCh.remove();cstop();store()}};
doc.addEventListener('click',e=>{const q=e.target.closest('.cht:not(.syn)');if(!q)return;cstop();stopEdit();curCh=q;q.classList.add('on');cset(JSON.parse(q.dataset.c));$('cdel').style.display='inline-block';$('cins').textContent='Modifier';show('t-ch')});
$('cfrom').onclick=()=>{const c=curCell(),t=c&&c.closest('table');if(!t){alert('Cliquez d’abord dans une cellule du tableau à représenter.');return}
  $('cd').value=[...t.rows].map(r=>[...r.cells].map(x=>x.textContent.trim()).join(';')).join('\n');if($('ct').value==='func')$('ct').value='bar';cref()};
[['Courbe de Bode',{type:'func',title:'Filtre passe-bas (fc = 1 kHz)',xl:'Fréquence (Hz)',yl:'Gain (dB)',data:'20*log10(1/sqrt(1+(x/1000)^2))',logx:true,x0:20,x1:20000}],
 ['Signal sinusoïdal',{type:'func',title:'Signal de 2 Hz',xl:'Temps (s)',yl:'Tension (V)',data:'sin(2*pi*2*x)',x0:0,x1:2}],
 ['Budget',{type:'bar',title:'Budget par poste',yl:'€',data:'Poste;Prévu;Réel\nImage;1200;1350\nSon;800;760\nLumière;650;700\nMontage;400;400'}],
 ['Répartition',{type:'pie',title:'Temps de production',data:'Tâche;Heures\nTournage;12\nMontage;20\nMixage;8'}]
].forEach(([l,c])=>btn($('cex'),l,()=>{cstop();cset(c)}));
cref();

/* Calculs */
CALC.forEach(k=>{const d=document.createElement('details'),box=document.createElement('div'),out=document.createElement('div');d.innerHTML=`<summary>${k.n}</summary>`;box.className='cb';out.className='res';
  const ins=k.f.map(([l,v])=>{const lab=document.createElement('label');lab.className='lb';lab.append(l);const i=document.createElement('input');i.type='text';i.value=v;lab.append(i);box.append(lab);return i});
  const run=()=>{try{const raw=ins.map(i=>i.value);out.textContent=k.r(raw.map(num),raw)}catch(_){out.textContent='—'}};
  ins.forEach(i=>i.oninput=run);run();box.append(out);
  const row=document.createElement('div');btn(row,'Insérer le résultat',()=>putInline(document.createTextNode(out.textContent)),'','main');box.append(row);d.append(box);$('cl').append(d)});
['dB','dBu','dBV','dB SPL','Hz','kHz','MHz','µs','ms','Ω','λ','±','°','×','→'].forEach(s=>btn($('sy'),s,()=>putInline(document.createTextNode(s+' '))));

/* Synoptiques */
let curSy=null;const SPH='(Micro) -XLR-> Console -> (Enceintes)';
const sget=()=>({t:$('sd').value,v:$('sv').checked});
const sref=()=>{const c=sget();$('sd').placeholder=SPH;try{$('spv').innerHTML=synSVG(c.t.trim()?c:{t:SPH,v:c.v})}catch(_){$('spv').textContent='Synoptique incomplet'}};
const sstop=()=>{if(curSy)curSy.classList.remove('on');curSy=null;$('sdel').style.display='none';$('sins').textContent='Insérer'};
['sd','sv'].forEach(i=>{$(i).addEventListener('input',sref);$(i).addEventListener('change',sref)});
$('sins').onclick=()=>{const c=sget();if(!c.t.trim()){alert('Écrivez d’abord votre chaîne, par exemple : Micro -> Console -> Ampli');return}
  const n=curSy||Object.assign(document.createElement('div'),{className:'cht syn'});n.contentEditable='false';n.dataset.s=JSON.stringify(c);n.innerHTML=synSVG(c);
  if(!curSy)putBlock(n);sstop();store()};
$('sdel').onclick=()=>{if(curSy){curSy.remove();sstop();store()}};
doc.addEventListener('click',e=>{const q=e.target.closest('.syn');if(!q)return;sstop();stopEdit();curSy=q;q.classList.add('on');const c=JSON.parse(q.dataset.s);$('sd').value=c.t;$('sv').checked=c.v;sref();$('sdel').style.display='inline-block';$('sins').textContent='Modifier';show('t-sy')});
[['Chaîne son','(Micro voix) -XLR-> Console\n(Micro guitare) -XLR-> Console\n(Ordinateur) -Jack-> Console\nConsole -AES-> Enregistreur\nConsole -> Ampli -> (Enceintes)'],
 ['Régie vidéo','(Caméra 1) -SDI-> Mélangeur\n(Caméra 2) -SDI-> Mélangeur\n(Ordinateur) -HDMI-> Mélangeur\nMélangeur -HDMI-> (Moniteur)\nMélangeur -> Encodeur -> (Streaming)'],
 ['Post-production','(Rushes) -> Dérushage -> Montage -> Étalonnage -> Mixage -> Export -> (Diffusion)']
].forEach(([l,t])=>btn($('sex'),l,()=>{sstop();$('sd').value=t;sref()}));
sref();
