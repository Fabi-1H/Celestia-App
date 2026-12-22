/* ============ STAGE: dos artistas, sus canciones intercaladas y un voto por ronda ============ */
const STAGE_KEY = 'celestia:stages';
function stageStore(){ return lsGet(STAGE_KEY, {}); }
function stageSave(st){ lsSet(STAGE_KEY, st); }
function stageSongs(a, n){
  const sc = t => trackPlayCount(t.id) + (t.liked?2:0);
  return getArtistTracks(a).slice().sort((x,y)=> sc(y)-sc(x) || x.title.localeCompare(y.title,'es',{sensitivity:'base'})).slice(0,n);
}
/* hasta 4 por semana: artistas con 3+ canciones, emparejados con escuchas parecidas; cada semana cambian los pares */
function stageList(){
  const tot = artistPlayTotals();
  const arts = getArtists().filter(a=>getArtistTracks(a).length>=3).sort((a,b)=> (tot[akey(b)]||0)-(tot[akey(a)]||0) || a.localeCompare(b));
  const wk = isoWeekKey(); const off = (parseInt(String(wk).replace(/\D/g,'').slice(-2),10)||0) % 2;
  const pool = arts.slice(off, off+8); const out = [];
  for(let i=0; i+1<pool.length && out.length<4; i+=2){
    const a = pool[i], b = pool[i+1];
    const n = Math.min(5, getArtistTracks(a).length, getArtistTracks(b).length);
    out.push({id: wk+':'+akey(a)+'|'+akey(b), no: out.length+1, a, b, n, sa: stageSongs(a,n), sb: stageSongs(b,n)});
  }
  return out;
}
function stageById(id){ return stageList().find(x=>x.id===id) || null; }
function stageQueueOf(sg){ const q = []; for(let i=0;i<sg.n;i++){ q.push(sg.sa[i]); q.push(sg.sb[i]); } return q.filter(Boolean); }
function stageRec(sg){ const r = stageStore()[sg.id] || {}; r.picks = (r.picks||[]).slice(0,sg.n); return r; }
function stageScore(sg, rec){
  let a=0,b=0; for(let i=0;i<sg.n;i++){ const p=(rec.picks||[])[i]; if(p==='A') a++; else if(p==='B') b++; }
  return {a,b};
}
function stageIsCurrent(sg){ return !!currentTrack && String(window.__curExpr||'')==='stage:'+sg.id; }
function stageInitial(n){ const m = String(n||'?').trim().match(/[A-Za-zÁÉÍÓÚÜÑáéíóúüñ0-9\u3040-\u30ff\u4e00-\u9fff]/); return (m? m[0] : '?').toUpperCase(); }
const STAGE_SQ = (a)=>{
  const real = !!artistImages[akey(a)] || getArtistTracks(a).some(t=>t.cover);
  return real ? `<div class="st-sq">${artistArt(a,64)}</div>` : `<div class="st-sq ini">${escapeHtml(stageInitial(a))}</div>`;
};
function stageBarHTML(sg, side){
  const sc = stageScore(sg, stageRec(sg)), v = side==='A'? sc.a : sc.b;
  return `<div class="st-bar ${side==='B'?'r':''}" aria-hidden="true"><div class="f" data-stage="${sg.id}" data-side="${side}" style="width:${Math.round(100*v/sg.n)}%"></div></div>`;
}
function stageCardHTML(sg){
  const no = String(sg.no).padStart(2,'0');
  const on = stageIsCurrent(sg) && isPlaying;
  return `<div class="hm-stage ${on?'on':''}" data-stage="${sg.id}" onclick="stageTap('${sg.id}')" ontouchstart="stageHold('${sg.id}')" ontouchend="stageHoldEnd()" ontouchmove="stageHoldEnd()" ontouchcancel="stageHoldEnd()" oncontextmenu="return false">
    <div class="st-half a"></div>
    <div class="st-half b"></div>
    <div class="st-cut"></div>
    <div class="st-kick">STAGE ${no}<span class="jp">ステージ</span></div>
    <div class="st-n"><span class="st-eq" aria-hidden="true"><i></i><i></i><i></i></span><span class="st-nt">${sg.n} RONDAS</span></div>
    <div class="st-seal">対</div>
    <div class="st-side a">${STAGE_SQ(sg.a)}<b>${escapeHtml(sg.a)}</b>${stageBarHTML(sg,'A')}</div>
    <div class="st-side b">${STAGE_SQ(sg.b)}<b>${escapeHtml(sg.b)}</b>${stageBarHTML(sg,'B')}</div>
  </div>`;
}
/* ---- reproducción: las canciones completas, intercaladas A1 B1 A2 B2 … ---- */
function stagePlay(sg){
  const q = stageQueueOf(sg); if(!q.length) return;
  if(shuffleOn) toggleShuffle();   // el orden intercalado es la gracia: sin aleatorio
  window.__stageQueue = q; window.__stageQueueId = sg.id; window.__stageAsked = null;
  playTrack(q[0].id, 'stage:'+sg.id);
}
let stageHoldT = null, stageHeld = false;
function stageHold(id){ stageHeld = false; clearTimeout(stageHoldT); stageHoldT = setTimeout(()=>{ stageHeld = true; stageAskReset(id); }, 650); }
function stageHoldEnd(){ clearTimeout(stageHoldT); }
async function stageAskReset(id){
  buzz&&buzz(14);
  const ok = await askConfirm('¿Reiniciar este Stage?', {msg:'Se borran tus votos y las barras se vacían.', ok:'Reiniciar'});
  if(ok){ const st = stageStore(); delete st[id]; stageSave(st); stageBarsUpdate(); }
}
function stageTap(id){
  if(stageHeld){ stageHeld = false; return; }
  const sg = stageById(id); if(!sg){ showToast('Este Stage ya cambió'); return; }
  if(stageIsCurrent(sg) && currentTrack){ togglePlay(); } else stagePlay(sg);
}
/* barras: se llenan / vacían como líquido */
function stageBarsUpdate(){
  document.querySelectorAll('.st-bar .f').forEach(f=>{
    const sg = stageList().find(x=>x.id===f.dataset.stage); if(!sg) return;
    const sc = stageScore(sg, stageRec(sg)), v = f.dataset.side==='A'? sc.a : sc.b;
    const w = Math.round(100*v/sg.n)+'%';
    if(f.style.width===w) return;
    const up = parseFloat(w) > (parseFloat(f.style.width)||0);
    f.classList.remove('up','down'); void f.offsetWidth; f.classList.add(up?'up':'down');
    f.style.width = w;
  });
}
function stageRefreshHome(){
  if(activeTab!=='home') return;
  const rail = document.getElementById('stageRail'); if(!rail) return;
  rail.innerHTML = stageList().map(stageCardHTML).join('');
}
function stageSetPick(sg, i, side, toggle){
  const st = stageStore(); const rec = st[sg.id] || {picks:[]};
  rec.picks = rec.picks||[];
  rec.picks[i] = (toggle && rec.picks[i]===side) ? null : side;   // tocar la misma otra vez quita el voto
  st[sg.id] = rec; stageSave(st);
}
/* ---- aviso de votación: aparece solo, al terminar la segunda canción de cada ronda ---- */
let stageSeen = null, stageVoteT = null;
function stageVoteHide(){ clearTimeout(stageVoteT); const v = document.getElementById('stageVote'); if(v) v.classList.remove('show'); }
function stageVoteAsk(sg, r){
  const key = sg.id+':'+r; if(window.__stageAsked===key) return; window.__stageAsked = key;
  const ta = sg.sa[r], tb = sg.sb[r]; if(!ta||!tb) return;
  let v = document.getElementById('stageVote');
  if(!v){ v = document.createElement('div'); v.id = 'stageVote'; document.body.appendChild(v); }
  v.dataset.sg = sg.id; v.dataset.r = r;
  const sel = (stageRec(sg).picks||[])[r];
  v.innerHTML = `<div class="sv-top"><span class="sv-k">対 STAGE ${String(sg.no).padStart(2,'0')} · RONDA ${r+1}</span><button class="sv-x" onclick="stageVoteHide()" aria-label="Cerrar">✕</button></div>
    <div class="sv-q">¿Cuál te gustó más?</div>
    <div class="sv-row">
      <button class="sv-b ${sel==='A'?'sel':''}" data-side="A" onclick="stageVoteGo('A')"><i>${escapeHtml(sg.a)}</i><b>${escapeHtml(ta.title)}</b></button>
      <button class="sv-b ${sel==='B'?'sel':''}" data-side="B" onclick="stageVoteGo('B')"><i>${escapeHtml(sg.b)}</i><b>${escapeHtml(tb.title)}</b></button>
    </div>`;
  const pl = document.getElementById('player');
  v.style.bottom = (pl && pl.classList.contains('show')) ? 'calc(22px + var(--sai-b,0px))' : 'calc(146px + var(--sai-b,0px))';
  requestAnimationFrame(()=>v.classList.add('show'));
  clearTimeout(stageVoteT); stageVoteT = setTimeout(stageVoteHide, 22000);
  buzz&&buzz(8);
}
function stageVoteGo(side){
  const v = document.getElementById('stageVote'); if(!v) return;
  const sg = stageById(v.dataset.sg); if(!sg) return; const r = +v.dataset.r; buzz&&buzz(12);
  stageSetPick(sg, r, side, true);
  const sel = (stageRec(sg).picks||[])[r];
  v.querySelectorAll('.sv-b').forEach(b=>b.classList.toggle('sel', b.dataset.side===sel));
  stageBarsUpdate();
  clearTimeout(stageVoteT); stageVoteT = setTimeout(stageVoteHide, 3500);   // se cierra solo; en esos segundos puedes cambiar o quitar el voto
}
function stageTrackTick(){
  const ex = String(window.__curExpr||'');
  if(!ex.startsWith('stage:')){ if(stageSeen){ stageSeen = null; stageVoteHide(); } return; }
  const sg = stageById(ex.slice(6)); if(!sg) return;
  const cur = currentTrack ? currentTrack.id : null;
  if(stageSeen && stageSeen.sg===sg.id && stageSeen.tid!==cur){
    for(let i=0;i<sg.n;i++){ if(sg.sb[i] && sg.sb[i].id===stageSeen.tid){ stageVoteAsk(sg,i); break; } }
  }
  // fin de la cola: la última canción terminó y se detuvo
  const lastB = sg.sb[sg.n-1];
  if(lastB && cur===lastB.id && !isPlaying && audio && audio.duration && (audio.ended || audio.currentTime >= audio.duration-0.6)) stageVoteAsk(sg, sg.n-1);
  stageSeen = {sg:sg.id, tid:cur};
}
/* tarjetas: marcan cuál suena; la fila se bloquea mientras dura (la gracia es no saber qué viene) */
function stageMarkNow(){
  try{ stageTrackTick(); }catch(e){}
  try{ lukaSyncLock(); }catch(e){}
  try{
    const all = stageList();
    document.querySelectorAll('.hm-stage').forEach(c=>{
      const sg = all.find(x=>x.id===c.dataset.stage); const cur = !!sg && stageIsCurrent(sg);
      c.classList.toggle('on', cur && isPlaying);
      const t = c.querySelector('.st-nt'); if(!t||!sg) return;
      let txt = sg.n+' RONDAS';
      if(cur && currentTrack){ for(let i=0;i<sg.n;i++){ if((sg.sa[i]&&sg.sa[i].id===currentTrack.id)||(sg.sb[i]&&sg.sb[i].id===currentTrack.id)){ txt = 'RONDA '+(i+1)+' / '+sg.n; break; } } }
      if(t.textContent!==txt) t.textContent = txt;
    });
  }catch(e){}
}
/* ============ INIT ============ */
(async function init(){
  if('serviceWorker' in navigator && !NATIVE){
    window.addEventListener('load', ()=>{
      navigator.serviceWorker.register('sw.js').catch(()=>{});
    });
  }
  await loadState();
  refreshAvatarUI();
  setupMediaSession();
  restoreSession();
  if(NATIVE) setupHeadsetStart();
  try{ if(navigator.storage && navigator.storage.persist) navigator.storage.persist(); }catch(e){} // pide que Android no borre tus canciones guardadas si falta espacio
  document.addEventListener('visibilitychange', ()=>{
    if(!document.hidden && audioCtx && audioCtx.state==='suspended' && currentTrack && !audio.paused){
      audioCtx.resume().catch(()=>{});
    }
  });
  render();
  setTimeout(()=>fetchMissingArt(true), 1500); // completa imágenes que falten (solo si hay conexión)
  setTimeout(()=>fetchMissingLyrics(true), 3000); // y letras sincronizadas de lo que falte
})();

/* hojas inferiores: la rayita de arriba ahora sí funciona — se desliza hacia abajo para cerrar */
(function(){
  let g = null;
  const sheetFrom = t => { const sh = t.closest && t.closest('.overlay .sheet'); if(!sh) return null; const ov = sh.parentElement; if(!ov || ov.id==='overlayLyrics' || !ov.classList.contains('show')) return null; return sh; };
  document.addEventListener('touchstart', e=>{
    g = null; if(e.touches.length!==1) return;
    const sh = sheetFrom(e.target); if(!sh) return;
    if(e.target.closest('input,textarea,select,.queue-drag-handle,.eq-bands,[data-nodrag]')) return;
    const y = e.touches[0].clientY, top = (y - sh.getBoundingClientRect().top) < 70;
    if(!top && sh.scrollTop>1) return;
    g = {sh, ov:sh.parentElement, y0:y, x0:e.touches[0].clientX, t0:Date.now(), on:false, dy:0, top};
  }, {passive:true});
  document.addEventListener('touchmove', e=>{
    if(!g) return; const t = e.touches[0], dy = t.clientY-g.y0, dx = t.clientX-g.x0;
    if(!g.on){
      if(Math.abs(dx)>Math.abs(dy) && Math.abs(dx)>8){ g=null; return; }
      if(dy<-6){ g=null; return; }
      if(dy<8) return;
      if(!g.top && g.sh.scrollTop>1){ g=null; return; }
      g.on = true; g.sh.style.transition = 'none';
    }
    if(e.cancelable) e.preventDefault();
    g.dy = Math.max(0, dy);
    g.sh.style.transform = 'translateY('+g.dy+'px)';
    g.ov.style.background = 'rgba(0,0,0,'+(.55*(1-Math.min(1,g.dy/420))).toFixed(3)+')';
  }, {passive:false});
  const end = ()=>{
    if(!g) return; const s = g; g = null; if(!s.on) return;
    const v = s.dy/Math.max(1, Date.now()-s.t0);
    if(s.dy>110 || (v>.6 && s.dy>40)){
      const id = s.ov.id;
      s.sh.style.transition = 'transform .22s ease-out'; s.sh.style.transform = 'translateY(100%)';
      setTimeout(()=>{
        const b = id && s.sh.querySelector('button[onclick*="closeOverlay(\''+id+'\')"]');
        if(b) b.click(); else s.ov.classList.remove('show');
        setTimeout(()=>{ s.sh.style.transition=''; s.sh.style.transform=''; s.ov.style.background=''; }, 420);
      }, 200);
    } else {
      s.sh.style.transition = 'transform .25s cubic-bezier(.22,1,.36,1)'; s.sh.style.transform = '';
      s.ov.style.background = '';
      setTimeout(()=>{ s.sh.style.transition=''; }, 260);
    }
  };
  document.addEventListener('touchend', end, {passive:true});
  document.addEventListener('touchcancel', end, {passive:true});
})();

/* gestos del reproductor: en la portada, abajo = cerrar · izquierda = siguiente · derecha = anterior (reinicia primero, como el botón) */
(function(){
  const pl = document.getElementById('player'); if(!pl) return;
  let g = null;
  pl.addEventListener('touchstart', e=>{
    g = null; if(e.touches.length!==1) return;
    const cover = e.target.closest('.p-cover'), head = e.target.closest('.phead');
    if(!cover && !head) return;
    if(e.target.closest('button, input')) return;
    g = {x0:e.touches[0].clientX, y0:e.touches[0].clientY, t0:Date.now(), axis:null, dx:0, dy:0, cover:!!cover};
  }, {passive:true});
  pl.addEventListener('touchmove', e=>{
    if(!g) return; const t = e.touches[0]; g.dx = t.clientX-g.x0; g.dy = t.clientY-g.y0;
    const cv = document.getElementById('playerArt');
    if(!g.axis){
      if(Math.max(Math.abs(g.dx),Math.abs(g.dy))<9) return;
      if(Math.abs(g.dx)>Math.abs(g.dy)) g.axis = g.cover? 'x' : 'no'; else g.axis = g.dy>0? 'y' : 'no';
      if(g.axis==='no'){ g=null; return; }
      if(g.axis==='x' && cv) cv.style.transition='none';
      if(g.axis==='y'){ pl.style.transition='none'; }
    }
    if(e.cancelable) e.preventDefault();
    if(g.axis==='x' && cv){ cv.style.transform='translateX('+(g.dx*.7)+'px) rotate('+(g.dx/60)+'deg)'; cv.style.opacity=String(1-Math.min(Math.abs(g.dx)/320,.55)); }
    if(g.axis==='y'){ pl.style.transform='translateY('+Math.max(0,g.dy)+'px)'; }
  }, {passive:false});
  const end = ()=>{
    if(!g) return; const s = g; g = null; if(!s.axis) return;
    const cv = document.getElementById('playerArt');
    const v = Math.abs(s.axis==='x'? s.dx : s.dy)/Math.max(1,Date.now()-s.t0);
    if(s.axis==='x'){
      if(cv){ cv.style.transition='transform .28s cubic-bezier(.22,1,.36,1), opacity .28s ease'; cv.style.transform=''; cv.style.opacity=''; setTimeout(()=>{ cv.style.transition=''; },300); }
      if(Math.abs(s.dx)>80 || (v>.5 && Math.abs(s.dx)>35)){ buzz(10); if(s.dx<0) nextTrack(); else prevTrack(); }
    } else {
      pl.style.transition='';
      if(s.dy>130 || (v>.6 && s.dy>50)){ pl.style.transform=''; closePlayer(); }
      else pl.style.transform='';
    }
  };
  pl.addEventListener('touchend', end, {passive:true});
  pl.addEventListener('touchcancel', end, {passive:true});
})();
/* letra: arrastrar hacia abajo desde la barra de arriba la cierra */
(function(){
  const ov = document.getElementById('overlayLyrics'); if(!ov) return;
  const sh = ov.querySelector('.sheet'); let g = null;
  ov.addEventListener('touchstart', e=>{
    g = null; if(e.touches.length!==1 || !e.target.closest('.ly-top') || e.target.closest('button')) return;
    g = {y0:e.touches[0].clientY, x0:e.touches[0].clientX, on:false, dy:0};
  }, {passive:true});
  ov.addEventListener('touchmove', e=>{
    if(!g) return; const t = e.touches[0]; const dy = t.clientY-g.y0, dx = t.clientX-g.x0;
    if(!g.on){ if(Math.abs(dx)>Math.abs(dy)||dy<-6){ g=null; return; } if(dy<9) return; g.on=true; sh.style.transition='none'; }
    if(e.cancelable) e.preventDefault(); g.dy=Math.max(0,dy); sh.style.transform='translateY('+g.dy+'px)';
  }, {passive:false});
  const end = ()=>{
    if(!g) return; const s=g; g=null; if(!s.on) return;
    if(s.dy>120){ sh.style.transition='transform .22s ease-out'; sh.style.transform='translateY(100%)'; setTimeout(()=>{ closeOverlay('overlayLyrics'); setTimeout(()=>{ sh.style.transition=''; sh.style.transform=''; },480); },200); }
    else { sh.style.transition='transform .25s cubic-bezier(.22,1,.36,1)'; sh.style.transform=''; setTimeout(()=>{ sh.style.transition=''; },260); }
  };
  ov.addEventListener('touchend', end, {passive:true}); ov.addEventListener('touchcancel', end, {passive:true});
})();
