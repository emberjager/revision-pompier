/* Recherche dans tout le site (loupe de l'en-tête, page #recherche).
   Cherche dans les questions (énoncé, réponses, explication), les fiches, les chiffres clés et les cas pratiques.
   Sans accents ni majuscules, sur le début des mots ; si un mot ne donne rien, on accepte une faute de frappe.
   Tout est déjà dans la page : marche hors ligne. Chargé avant app.js ; ses fonctions sont appelées par app.js. */
const srN = s => String(s||"").normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase();
const srTxt = s => String(s||"").replace(/<[^>]+>/g," ").replace(/&nbsp;/g," ").replace(/&amp;/g,"&").replace(/&lt;/g,"<").replace(/&gt;/g,">").replace(/\s+/g," ").trim();
const srWords = s => srN(s).split(/[^a-z0-9]+/).filter(Boolean);
const SR = {q:"", th:null, open:new Set(), more:20, idx:null, idxObj:null, timer:0, fiche:null};
function srLev(a, b){ // distance d'édition (fautes de frappe), arrêtée dès qu'elle dépasse 1
  if(Math.abs(a.length-b.length) > 1) return 2;
  let p = [...Array(b.length+1).keys()];
  for(let i=1;i<=a.length;i++){ const c=[i]; let m=i; for(let j=1;j<=b.length;j++){ c[j]=Math.min(p[j]+1, c[j-1]+1, p[j-1]+(a[i-1]===b[j-1]?0:1)); if(c[j]<m) m=c[j]; } if(m>1) return 2; p=c; }
  return p[b.length];
}
/* Index construit une fois (et refait si l'objectif change) : pour chaque élément, ses mots. */
function srIndex(){
  if(SR.idx && SR.idxObj===S.obj) return SR.idx;
  const it = [];
  for(const q of [...visQ(), ...visM(), ...visO()]){
    const ans = q.multi ? q.o.filter((_,i)=>q.ok.includes(i)) : q.ordre ? q.o : [q.o[0]];
    it.push({k:"q", t:q.t, ref:q, title:srTxt(q.q), w:new Set(srWords(q.q+" "+q.o.join(" ")+" "+q.e)), wt:new Set(srWords(q.q)), ans});
  }
  for(const f of FICHES.filter(lvOk)) it.push({k:"f", t:f.t, ref:f, title:f.n, body:srTxt(f.h), w:new Set(srWords(f.n+" "+srTxt(f.h))), wt:new Set(srWords(f.n))});
  if(typeof SYNTH!=="undefined") for(const x of SYNTH){ const b = x.g.map(([t,l])=>t+" : "+l.join(" ; ")).join(" · "); it.push({k:"s", t:null, ref:x, title:"Chiffres clés · "+x.ref, body:srTxt(b), w:new Set(srWords(x.ref+" "+b)), wt:new Set(srWords(x.ref))}); }
  for(const c of CAS.filter(lvOk)){ const b = c.intro+" "+c.steps.map(s=>s.s+" "+s.q).join(" "); it.push({k:"c", t:c.t, ref:c, title:c.n, body:srTxt(c.intro), w:new Set(srWords(c.n+" "+b)), wt:new Set(srWords(c.n))}); }
  const voc = new Set(); it.forEach(x=>x.w.forEach(w=>voc.add(w)));
  SR.idx = {it, voc:[...voc]}; SR.idxObj = S.obj; return SR.idx;
}
/* Pour chaque mot tapé : les mots du site qui commencent pareil ; sinon, ceux à une faute près. */
function srTerms(q){
  const {voc} = srIndex(), terms = srWords(q), fuzzy = [];
  const sets = terms.map(t => {
    let m = voc.filter(w => w.startsWith(t));
    if(!m.length && t.length>=4){ m = voc.filter(w => srLev(w.slice(0, t.length+(w.length>t.length?1:0)), t)<=1 || srLev(w, t)<=1); if(m.length) fuzzy.push(t); }
    return new Set(m);
  });
  return {terms, sets, fuzzy};
}
function srFind(q){
  const {terms, sets, fuzzy} = srTerms(q);
  if(!terms.length) return {terms, res:[], fuzzy, marks:new Set()};
  const has = (ws, s) => { for(const w of s) if(ws.has(w)) return true; return false; };
  const res = srIndex().it.filter(x => sets.every(s => has(x.w, s)))
    .map(x => ({...x, sc: sets.filter(s => has(x.wt, s)).length})).sort((a,b) => b.sc-a.sc);
  const marks = new Set(); sets.forEach(s=>s.forEach(w=>marks.add(w)));
  return {terms, res, fuzzy, marks};
}
const srHl = (t, marks) => esc(t).replace(/[A-Za-zÀ-ÿ0-9]+/g, x => marks.has(srN(x)) ? `<mark>${x}</mark>` : x);
function srCut(t, marks, n=170){ // extrait autour du premier mot trouvé
  const re = /[A-Za-zÀ-ÿ0-9]+/g; let m, i = 0;
  while((m = re.exec(t))) if(marks.has(srN(m[0]))){ i = m.index; break; }
  const a = Math.max(0, i-60), s = t.slice(a, a+n);
  return (a?"… ":"") + s + (a+n<t.length?" …":"");
}
const srHist = () => LS.get("srch", []);
function srKeep(q){ q = q.trim(); if(q.length<2) return; LS.set("srch", [q, ...srHist().filter(x=>srN(x)!==srN(q))].slice(0,5)); }

function srItem(x, i, marks){
  const tag = x.t ? badge(x.t)+" " : "";
  if(x.k==="q"){
    const q = x.ref, id = q.id, o = SR.open.has(id), inQ = [...x.wt].some(w=>marks.has(w));
    const {txt, src} = splitE(q.e);
    const ans = o ? `<div class="sr-ans"><b>${x.ans.map(a=>srHl(srTxt(a), marks)).join(q.ordre?" → ":" · ")}</b>${txt?`<span>${srHl(srTxt(txt), marks)}</span>`:""}${src?`<small>Source : ${esc(src)}</small>`:""}</div>`
      : `<button type="button" class="sr-lk" data-open="${esc(id)}">Voir la réponse</button>`;
    return `<div class="sr-it"><span class="sr-tg">${tag}${q.multi?"Plusieurs réponses":q.ordre?"Remettre dans l'ordre":"Question"}${!o&&!inQ?" · le mot est dans la réponse":""}</span><span class="sr-t">${srHl(x.title, marks)}</span>${ans}</div>`;
  }
  const act = x.k==="c" ? ["cas","Commencer le cas"] : ["fiche","Ouvrir la fiche"];
  return `<div class="sr-it"><span class="sr-tg">${tag}${x.k==="c"?"Cas pratique":x.k==="s"?"Chiffres clés":"Fiche"}</span><span class="sr-t">${srHl(x.title, marks)}</span><span>${srHl(srCut(x.body, marks), marks)}</span><button type="button" class="sr-lk" data-${act[0]}="${i}">${act[1]}</button></div>`;
}
let srLast = [];
function srResults(){
  const q = SR.q;
  if(!srWords(q).length){
    const h = srHist();
    return h.length ? `<p class="label">Dernières recherches</p><div class="chips">${h.map(x=>`<button type="button" class="chip" data-s="${esc(x)}">${esc(x)}</button>`).join("")}</div>`
      : `<p class="muted">Tape un mot : LDV, garrot, ARI, DAE… La recherche marche aussi sans réseau.</p>`;
  }
  const {res, fuzzy, marks} = srFind(q); srLast = res;
  if(!res.length) return `<p><b>Rien trouvé pour « ${esc(q)} ».</b></p><p class="muted">Essaie un mot plus court ou un autre mot. Si tu as un objectif SPV ou SPP, certaines questions sont réservées à l'autre objectif (menu « Objectif »).</p>`;
  const ths = [...new Set(res.map(x=>x.t).filter(Boolean))]; if(SR.th && !ths.includes(SR.th)) SR.th = null;
  const L = res.map((x,i)=>[x,i]).filter(([x]) => !SR.th || x.t===SR.th);
  const qs = L.filter(([x])=>x.k==="q"), fs = L.filter(([x])=>x.k==="f"||x.k==="s"), cs = L.filter(([x])=>x.k==="c");
  const grp = (n, l, lim) => l.length ? `<div class="sr-g"><h3>${n} <span class="muted num">${l.length}</span></h3>${l.slice(0,lim).map(([x,i])=>srItem(x,i,marks)).join("")}${l.length>lim?`<button type="button" class="btn" data-more="1">Voir ${Math.min(20,l.length-lim)} de plus</button>`:""}</div>` : "";
  return `<p class="num"><b>${L.length} résultat${L.length>1?"s":""} pour « ${esc(q)} »</b></p>`
    + (fuzzy.length ? `<p class="muted">Aucun mot ne commence par « ${esc(fuzzy.join(" », « "))} » : voici les mots proches.</p>` : "")
    + (ths.length>1 ? `<div class="chips"><button type="button" class="chip" data-th="" aria-pressed="${!SR.th}">Tous</button>${ths.map(t=>`<button type="button" class="chip" data-th="${t}" aria-pressed="${SR.th===t}">${badge(t)} ${TH[t].n}</button>`).join("")}</div>` : "")
    + (qs.length ? `<div><button type="button" class="btn primary" id="sr-quiz">S'entraîner sur ${qs.length>40?"40 de ces":qs.length===1?"cette":"ces "+qs.length} question${qs.length>1?"s":""}</button></div>` : "")
    + grp("Fiches", fs, 99) + grp("Cas pratiques", cs, 99) + grp("Questions", qs, SR.more);
}
function vRecherche(){
  return `<section class="sr" style="display:grid;gap:16px">
    <h2>Rechercher</h2>
    <form class="sr-box" id="sr-form" role="search"><svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true"><circle cx="10.5" cy="10.5" r="6.5"/><path d="M15.5 15.5 21 21"/></svg><input id="sr-q" type="search" enterkeyhint="search" autocomplete="off" aria-label="Rechercher dans le site" placeholder="Un mot : LDV, garrot, ARI…" value="${esc(SR.q)}"><button type="button" id="sr-clr" class="sr-clr" ${SR.q?"":"hidden"}>Effacer</button></form>
    <div id="sr-res" style="display:grid;gap:14px" aria-live="polite">${srResults()}</div>
  </section>`;
}
function bindRecherche(){
  const inp = $("#sr-q"), box = $("#sr-res"), clr = $("#sr-clr");
  const upd = () => { box.innerHTML = srResults(); clr.hidden = !SR.q; };
  const typed = () => { SR.q = inp.value; SR.open.clear(); SR.more = 20; SR.th = null; upd(); clearTimeout(SR.timer); SR.timer = setTimeout(()=>{ if(srLast.length) srKeep(SR.q); }, 2000); };
  inp.addEventListener("input", typed);
  $("#sr-form").addEventListener("submit", e => { e.preventDefault(); if(srLast.length) srKeep(SR.q); inp.blur(); });
  clr.onclick = () => { inp.value = ""; typed(); inp.focus(); };
  if(!SR.q) inp.focus();
  box.addEventListener("click", e => {
    const b = e.target.closest("button"); if(!b) return;
    const d = b.dataset;
    if(d.s!=null){ inp.value = d.s; typed(); return; }
    if(SR.q && srLast.length) srKeep(SR.q);
    if(d.open){ SR.open.add(d.open); upd(); }
    else if(d.th!=null){ SR.th = d.th || null; upd(); }
    else if(d.more){ SR.more += 20; upd(); }
    else if(d.cas!=null){ casStart(srLast[+d.cas].ref); go("cas"); }
    else if(d.fiche!=null){ const x = srLast[+d.fiche]; if(x.t && !activeThemes().includes(x.t)){ S.themes = [...activeThemes(), x.t]; save(); } SR.fiche = x.k==="s" ? "synth-"+x.ref.id : x.title; go("fiches"); }
    else if(b.id==="sr-quiz"){
      const pool = srLast.filter(x => x.k==="q" && (!SR.th || x.t===SR.th)).map(x=>x.ref).slice(0,40);
      quiz = {items:shuffle(pool).map(q=>mkItem(q, "qcm")), i:0, picked:null, score:0, wrong:[], t:0}; go("qcm");
    }
  });
}
/* Fiche demandée depuis la recherche : on l'ouvre et on la montre (appelé par bindFiches). */
function srOpenFiche(){
  const f = SR.fiche; SR.fiche = null; if(!f) return;
  const d = f.startsWith("synth-") ? document.getElementById(f) : [...document.querySelectorAll("details.fiche:not(.synth)")].find(x => x.querySelector("h3")?.textContent === f);
  if(d){ d.open = true; setTimeout(() => d.scrollIntoView({block:"start"}), 0); }
}
