/* ---------- Apprentissage adapté ----------
   Profil : trois questions au départ, puis le site s'ajuste aux résultats (niveau et mémoire, thème par thème).
   Chargé avant app.js : S, visQ, etc. ne sont utilisés qu'au moment des appels.
   S.learn = {min:5|15|30, lvl:0-2, but:0-2, at} ou {skip:1, at} ; S.mem = thème -> {n, c, u} (révisions arrivées à leur date). */
const L_MIN = {5:8, 15:20, 30:40};   // durée -> nombre de questions
const L_GOAL = {5:10, 15:20, 30:40}; // durée habituelle -> objectif du jour
const L_LVL = ["Je débute", "J'ai des bases", "Je suis à l'aise"];
const L_LVN = ["débutant", "des bases", "à l'aise"];
const L_BUT = ["Apprendre du nouveau", "Ne pas oublier", "M'entraîner au concours"];
const L_NEW = [.6, .2, .4];          // part de questions nouvelles selon le but
const L_SEEN = 8;                    // questions vues dans un thème avant de juger le niveau sur les résultats
const hasProf = () => !!(S.learn && S.learn.min && !S.learn.skip);
let dayMin = 0;                      // durée choisie sur l'accueil (0 = celle du profil)
const curMin = () => dayMin || (hasProf() ? S.learn.min : 0);

/* Niveau par thème : les résultats dès que possible, sinon la réponse du profil. */
function levels(){
  const g = {}, r = {};
  visQ().forEach(q => { const p = S.qp[q.id], x = g[q.t] || (g[q.t] = {n:0, ok:0, b:0}); if(p){ x.n++; x.ok += p.ok?1:0; x.b += boxOf(p); } });
  const base = hasProf() ? S.learn.lvl : 1;
  for(const [t,x] of Object.entries(g)){ const k = x.n ? x.ok/x.n : 0;
    r[t] = x.n < L_SEEN ? {l:base, auto:false} : {l: k < .6 ? 0 : k >= .85 && x.b/x.n >= 2 ? 2 : 1, auto:true}; }
  return r;
}

/* Mémoire : part de réussite quand une question revient à sa date. On vise environ 85 %. */
function memRecord(prev, ok, t){
  if(!prev || boxOf(prev) < 1 || !isDue(prev)) return;
  const m = S.mem[t] || {n:0, c:0, u:0}, h = m.n >= 40 ? .5 : 1; // les réponses récentes comptent davantage
  S.mem[t] = {n:m.n*h+1, c:m.c*h+(ok?1:0), u:(m.u||0)+1};
}
function memK(t){
  const m = S.mem[t]; if(!m || m.n < 10) return 1;
  const r = m.c/m.n; return r < .7 ? .6 : r < .8 ? .8 : r > .92 ? 1.3 : 1;
}
const memDays = (d, t) => Math.max(1, Math.round(d * memK(t)));

/* Session du jour : durée choisie, dosage selon le but. Sans durée, on garde le plan du jour tel quel. */
function dayMix(p){
  const m = curMin(); if(!m) return {n:p.n, due:p.due, fresh:p.fresh, min:p.min};
  const qs = visQ(), due = qs.filter(q=>isDue(S.qp[q.id])).length, fr = qs.filter(q=>!S.qp[q.id]).length, n = L_MIN[m];
  let nw = Math.round(n * (hasProf() ? L_NEW[S.learn.but] : .4));
  nw = Math.max(nw, Math.min(p.need||0, Math.round(n*.6)));
  let d = Math.min(due, n - Math.min(nw, fr)); const f = Math.min(fr, n - d); d = Math.min(due, n - f);
  return {n:d+f, due:d, fresh:f, min:m};
}
/* Forme de la question selon le niveau : guidé au début, plus difficile ensuite. */
function lvlFmt(q, l){ return l === 0 ? "qcm" : l === 2 ? (canTxt(q) ? "txt" : "mix") : "mix"; }
const FICHE_DAYS = 3; // une fiche lue n'est pas remontrée avant ce délai
function ficheFor(t){
  if(!hasProf() || S.learn.but === 2 && levels()[t]?.auto) return "";
  const f = FICHES.some(x => x.t === t && lvOk(x)), last = S.lu[t];
  return f && (levels()[t]||{}).l === 0 && !(last && dayDiff(last, today()) < FICHE_DAYS) ? t : "";
}
function startDay(){
  const m = dayMix(dayPlan()); if(!m.n){ startQuiz(themesForLevel(), 10, "all"); return; }
  startQuiz(themesForLevel(), m.n, "day");
  if(quiz.empty || !hasProf()) return;
  const lv = levels(), but = S.learn.but, L = t => (lv[t]||{l:1}).l;
  if(but === 2){ // conditions du concours : chrono, pas d'aide, correction à la fin
    quiz.blind = 1; quiz.t = 60; quiz.items = quiz.items.map(it => mkItem(it.q.base||it.q, "qcm"));
  } else quiz.items = quiz.items.map(it => { const q = it.q.base||it.q; return mkItem(q, lvlFmt(q, L(q.t))); });
  // Quelques questions à plusieurs réponses, comme au concours, à la place de questions nouvelles (en mode concours, aussi à la place de révisions).
  const k = Math.round(m.n * .2), mu = shuffle(visM().filter(q => (but === 2 || L(q.t) === 2) && (!S.qp[q.id] || isDue(S.qp[q.id])))).slice(0, k);
  for(let i = quiz.items.length-1; i >= 0 && mu.length; i--) if(!S.qp[quiz.items[i].q.id]) quiz.items[i] = mkItem(mu.pop());
  if(but === 2) for(let i = quiz.items.length-1, r = k - quiz.items.filter(x=>x.fmt==='multi').length; i >= 0 && r > 0 && mu.length; i--) if(quiz.items[i].fmt !== 'multi'){ quiz.items[i] = mkItem(mu.pop()); r--; }
  quiz.items = shuffle(quiz.items);
  if(but === 2) return;
  // Débutant : la fiche du thème le plus présent parmi les nouvelles questions, puis ces questions d'abord.
  const cnt = {}; quiz.items.forEach(it => { if(!S.qp[it.q.id]) cnt[it.q.t] = (cnt[it.q.t]||0)+1; });
  const t = Object.keys(cnt).sort((a,b)=>cnt[b]-cnt[a]).find(ficheFor);
  if(t){ quiz.pre = t; const a = x => x.q.t === t && !S.qp[x.q.id]; quiz.items = [...quiz.items.filter(a), ...quiz.items.filter(x=>!a(x))]; }
}
function startTheme(t){ startQuiz([t], 10, "all"); if(!quiz.empty){ const f = ficheFor(t); if(f) quiz.pre = f; } }

/* Fiche avant les questions */
function preHtml(){
  const t = quiz.pre, l = FICHES.filter(x => x.t === t && lvOk(x)), n = quiz.items.length;
  return `<section style="display:grid;gap:14px">
    <div class="runhead"><a class="runx" href="#accueil" aria-label="Quitter (tu pourras reprendre plus tard)">${ICON.x}</a><div class="qhead"><span class="label">${badge(t)} ${TH[t].n}</span><span class="num muted">avant de commencer</span></div></div>
    <h2>L'essentiel d'abord</h2>
    <p class="lead">Lis ${l.length>1?"ces fiches":"cette fiche"}, puis réponds de mémoire aux ${n} questions.</p>
    <div style="display:grid;gap:10px">${l.map((f,i)=>`<details class="fiche" ${i?"":"open"}><summary><h3>${f.n}</h3></summary><div class="body">${f.h}</div></details>`).join("")}</div>
    <div class="row"><button type="button" class="btn primary" id="pre-ok">J'ai lu, commencer</button><button type="button" class="btn" id="pre-no">Passer la fiche</button></div>
  </section>`;
}
function bindPre(){
  $("#pre-ok").onclick = () => { S.lu[quiz.pre] = today(); quiz.pre = ""; save(); render(); window.scrollTo(0,0); };
  $("#pre-no").onclick = () => { quiz.pre = ""; render(); window.scrollTo(0,0); };
}

/* Deux erreurs de suite sur la même question : passage de la fiche, puis la question revient un peu plus loin sous une autre forme. */
const L_STOP = new Set("les des une aux par pour sur dans avec est sont qui que quoi quel quelle quels quelles son ses leur leurs cette ces ont pas plus moins tout tous toute toutes comment combien entre sans sous vers chez peut doit faut etre avoir fait faire lors apres avant puis dont elle ils elles nous vous signifie appelle utilise sert role principal principale cas lequel laquelle parmi selon".split(" "));
const words = s => [...new Set(String(s).replace(/<[^>]+>/g," ").replace(/(\d)\s(?=\d{3}\b)/g,"$1").normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase().match(/[a-z]{3,}|\d+(?:[.,]\d+)?/g)||[])].filter(w=>!L_STOP.has(w)).map(w => /^\d/.test(w) ? w : w.replace(/(es|s|x|e)$/,""));
/* Synthèse correspondant à la source d'une question (l'année doit concorder). */
const L_DIV = /bateaux|effondrés|toxicité des fumées 2020|télépilotés|cynotechniques/i;
function synthOf(src){
  if(typeof SYNTH === "undefined") return "";
  const m = src.match(/^(.*?)\s+(\d{4})$/); if(!m) return "";
  if(L_DIV.test(src)) return "divers";
  const s = SYNTH.find(x => x.ref.includes(m[2]) && (x.ref.startsWith(m[1]) || x.id === "agri" && /silos/.test(m[1])));
  return s ? s.id : "";
}
let L_IDX = null;
function passIndex(){
  if(L_IDX) return L_IDX;
  const rows = [], add = (o, h, list) => list.forEach((x,i) => rows.push({...o, h, x, list, i, w:new Set(words(x)), wh:new Set(words(o.n+" "+h))}));
  FICHES.forEach(f => { const d = new DOMParser().parseFromString(f.h, "text/html"); let h = "";
    for(const e of d.body.children){
      if(e.tagName === "H4") h = e.textContent;
      else if(e.tagName === "UL") add({n:"Fiche « "+f.n+" »", t:f.t, f}, h, [...e.children].map(li=>li.innerHTML));
      else if(e.querySelector("tr")) add({n:"Fiche « "+f.n+" »", t:f.t, f}, h, [...e.querySelectorAll("tr")].filter(r=>r.querySelector("td")).map(r=>[...r.children].map(c=>c.innerHTML).join(" : ")));
    } });
  if(typeof SYNTH !== "undefined") SYNTH.forEach(s => s.g.forEach(([h,l]) => add({n:"Synthèse « "+s.ref+" »", sid:s.id}, h, l)));
  const df = {}; rows.forEach(r => r.w.forEach(w => df[w] = (df[w]||0)+1));
  return L_IDX = {rows, idf: w => Math.log(rows.length/(df[w]||1))};
}
function passage(q0){
  if(q0.t === "math") return null; // des calculs : pas de passage à relire
  const q = q0.base||q0, X = passIndex(), sid = synthOf(srcOf(q));
  const wa = words((q.multi ? q.ok.map(i=>q.o[i]) : q.ordre ? q.o : [q.o[0]]).join(" ")), wq = words(q.q).filter(w=>!wa.includes(w));
  let best = null, bs = 0;
  X.rows.forEach(r => {
    if(r.f ? r.t !== q.t || !lvOk(r.f) : r.sid !== sid) return;
    const a = wa.filter(w=>r.w.has(w)), k = wq.filter(w=>r.w.has(w)), kh = wq.filter(w=>!r.w.has(w) && r.wh.has(w));
    if(!a.length || !k.length && !kh.length) return;
    const sum = (l,c) => l.reduce((s,w)=>s+c*X.idf(w),0), cov = sum(a,1)/(sum(wa,1)||1);
    const s = cov*6 + sum(k,1) + sum(kh,.5);
    if(cov >= .6 && s > bs){ bs = s; best = r; }
  });
  return best && bs >= 9 ? best : null;
}
function passHtml(q){
  const r = passage(q); if(!r) return "";
  const l = r.list.slice(Math.max(0, r.i-1), r.i+2);
  return `<div class="passage"><span class="label">À relire · ${r.n}${r.h?" · "+r.h:""}</span><ul>${l.map(x=>`<li${x===r.x?' class="on"':""}>${x}</li>`).join("")}</ul></div>`;
}
const canAgain = it => !quiz.sd && !quiz.blind && !it.again && !it.q.gen && !it.q.mine;
function planAgain(it){
  const q = it.q.base||it.q, f = ["txt","vf","qcm"].filter(k => k !== (it.fmt||"qcm") && (k !== "txt" || canTxt(q)) && (k !== "vf" || canVf(q)));
  const x = mkItem(q, f[0]||"qcm"); x.again = 1; it.back = 1;
  quiz.items.splice(Math.min(quiz.i+4, quiz.items.length), 0, x);
}
const stuckHtml = it => it.back ? passHtml(it.q) + `<p class="muted" style="margin:0">Deuxième erreur de suite sur cette question : elle revient dans un instant, sous une autre forme.</p>` : "";

/* Profil : formulaire de l'accueil et des Réglages */
let prof = null; // réponses en cours de saisie
function profForm(first){
  const d = prof || (prof = hasProf() ? {...S.learn} : {});
  const row = (k, t, o) => `<div class="pq" role="group" aria-label="${t}"><b>${t}</b><div class="chips">${o.map(([v,n])=>`<button type="button" class="chip" data-pk="${k}" data-pv="${v}" aria-pressed="${d[k]===v}">${n}</button>`).join("")}</div></div>`;
  const full = d.min && d.lvl != null && d.but != null;
  return `<section class="panel prof" id="prof"><h3>${first?"Trois questions pour adapter tes sessions":"Apprentissage adapté"}</h3>
    ${row("min", "Combien de temps par jour, en général ?", [[5,"5 min"],[15,"15 min"],[30,"30 min"]])}
    ${row("lvl", "Où en es-tu ?", L_LVL.map((n,i)=>[i,n]))}
    ${row("but", "Ton but en ce moment ?", L_BUT.map((n,i)=>[i,n]))}
    <p class="muted" style="font-size:.9rem">Ensuite, le site s'ajuste tout seul à tes résultats, thème par thème.${d.min?` Objectif du jour : ${L_GOAL[d.min]} réponses.`:""}${d.but===2?" But « concours » : chrono d'une minute par question et correction à la fin.":""}</p>
    <div class="row"><button type="button" class="btn primary" id="prof-ok" ${full?"":"disabled"}>Enregistrer</button>${first?`<button type="button" class="btn" id="prof-no">Plus tard</button>`:""}</div></section>`;
}
function bindProf(){
  const el = $("#prof"); if(!el) return;
  el.onclick = e => { const b = e.target.closest("[data-pk]"); if(!b) return; prof[b.dataset.pk] = +b.dataset.pv; render();
    const n = document.querySelector(`[data-pk="${b.dataset.pk}"][data-pv="${b.dataset.pv}"]`); if(n) n.focus({preventScroll:true}); };
  $("#prof-ok").onclick = () => { if(!hasProf() || S.learn.min !== prof.min) S.goal = L_GOAL[prof.min];
    S.learn = {min:prof.min, lvl:prof.lvl, but:prof.but, at:Date.now()}; prof = null; dayMin = 0; save(); render(); toast("Profil enregistré : tes sessions s'adaptent."); };
  const no = $("#prof-no"); if(no) no.onclick = () => { S.learn = {skip:1, at:Date.now()}; prof = null; save(); render(); };
}
/* Page « Mon niveau » : ce que le site a compris */
function learnTable(){
  if(!hasProf()) return "";
  const lv = levels(), pace = {0.6:"bien plus tôt", 0.8:"plus tôt", 1:"rythme normal", 1.3:"plus tard"};
  return `<section style="display:grid;gap:12px"><h2>Ce que le site a compris de toi</h2>
    <p class="muted">Ton niveau règle l'aide et la difficulté. Ta mémoire règle les dates de révision : un thème que tu oublies vite revient plus tôt.</p>
    <div class="panel"><div class="tbl"><table><tr><th>Thème</th><th>Niveau</th><th>Révisions</th></tr>${themesForLevel().map(t=>`<tr><td>${TH[t].n}</td><td>${L_LVN[lv[t].l]}${lv[t].auto?"":` <span class="muted">(ta réponse)</span>`}</td><td>${(S.mem[t]||{}).n >= 10 ? pace[memK(t)] : `<span class="muted">pas encore assez de réponses</span>`}</td></tr>`).join("")}</table></div>
    <div><a class="btn" href="#reglages">Changer mon profil</a></div></div></section>`;
}
