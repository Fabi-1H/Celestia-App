/* ============ IDENTIFICAR CANCIONES: completa título, artista y álbum buscando la canción en internet ============ */
const ID_JUNK = /\s*[\(\[]\s*(?:official|oficial|lyrics?|letra|video|v[ií]deo|audio|visuali[sz]er|hd|4k|hq|mv|music video|clip|explicit|full album|con letra|lyric video)[^\)\]]*[\)\]]/gi;
const ID_SITE = /(\.(com|net|org|co|io|me|cc|ru|info|biz|app|tv)\b|www\.|https?:|youtube|youtu\.be|spotify|download|y2mate|mp3|soundcloud|tubidy|zippy|vevo|\btopic\b|desconocid)/i;
const ID_JUNK_T = new RegExp(ID_JUNK.source,'i');
function idClean(s){ return String(s||'').replace(ID_JUNK,' ').replace(/\s*[-|–]\s*topic$/i,'').replace(/\s+/g,' ').trim(); }
function idSuspicious(t){
  if(!t || t.isPodcast) return false;
  const ti = String(t.title||''), ar = String(t.artist||''), al = String(t.album||'');
  return isUnknownName(ar) || ID_SITE.test(ar) || ID_SITE.test(al) || /\s[-–—]\s/.test(ti) || ID_JUNK_T.test(ti) || isUnknownName(al) || /\b(lyrics?|letra|official|oficial|video|audio|visuali[sz]er)\b/i.test(ti) || /\s[-–—]\s|\w-\w/.test(ar) || isGenericAlbum(al, ar);
}
function idCandidates(){ return musicTracks().filter(idSuspicious); }
async function idDeezer(a, t){
  const q = a ? `artist:"${a.replace(/"/g,'')}" track:"${t.replace(/"/g,'')}"` : t;
  let d = await jsonp('https://api.deezer.com/search?output=jsonp&limit=10&q='+encodeURIComponent(q));
  let list = (d && Array.isArray(d.data)) ? d.data : [];
  if(!list.length){ d = await jsonp('https://api.deezer.com/search?output=jsonp&limit=10&q='+encodeURIComponent((a?a+' ':'')+t)); list = (d && Array.isArray(d.data)) ? d.data : []; }
  return list;
}
async function idItunes(a, t){
  const d = await jsonp('https://itunes.apple.com/search?media=music&entity=song&limit=10&term='+encodeURIComponent((a?a+' ':'')+t));
  const list = (d && Array.isArray(d.results)) ? d.results : [];
  return list.map(r=>({title:r.trackName, artist:{name:r.artistName}, album:{title:r.collectionName}, duration:(r.trackTimeMillis||0)/1000}));
}
function idPick(list, a, t, dur){
  let best = null;
  list.forEach(r=>{
    if(!r || !r.title || !r.artist) return;
    const ts = lyricStrSim(r.title, t);
    let as = 0; if(a){ [a].concat(splitArtists(a)).forEach(x=>{ as = Math.max(as, lyricStrSim(r.artist.name, x)); }); }
    let d = null; if(dur>0 && r.duration>0) d = Math.abs(r.duration - dur);
    if(ts < 0.8) return;
    if(a){ if(as < 0.6) return; if(d!==null){ const lim = (as>=0.85 && ts>=0.9) ? 30 : 7; if(d>lim) return; } }
    else { if(d===null ? ts<0.95 : d>4) return; }
    const score = ts*1.2 + as - (d||0)*0.02;
    if(!best || score>best.score) best = {r, score};
  });
  return best && best.r;
}
function idStripParens(x){ return String(x||'').replace(/\s*[\(\[].*?[\)\]]/g,' ').replace(/\s+/g,' ').trim(); }
const ID_JUNK_W = /\b(official|oficial|lyrics?|letras?|video|videoclip|audio|visuali[sz]er|hd|hq|4k|mv|music|clip|explicit|full album|con letra|lyric|remastered|remasterizado|ft|feat|featuring|prod|topic|vevo)\b/g;
function idNorm(x){ return ' '+String(x||'').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/\.[a-z0-9]{2,4}$/,'').replace(/[\(\[][^\)\]]*[\)\]]/g,' ').replace(/[^a-z0-9ñ]+/g,' ').replace(ID_JUNK_W,' ').replace(/\s+/g,' ').trim()+' '; }
async function idLrclib(q){
  try{ const d = await lrcGetJSON('https://lrclib.net/api/search?q='+encodeURIComponent(q)); return (Array.isArray(d)?d:[]).slice(0,10).map(r=>({title:r.trackName, artist:{name:r.artistName}, album:{title:r.albumName}, duration:r.duration||0})); }catch(e){ return []; }
}
// El nombre del archivo es una sola frase ("Sanitarios - Caramelos de Cianuro lyrics"): se busca esa frase y se acepta el resultado
// cuyo título Y artista aparecen dentro de ella, sin importar el orden ni la basura alrededor.
function idPickText(list, query, dur){
  const nq = idNorm(query); const qLen = nq.trim().length; if(qLen<4) return null;
  let best = null;
  list.forEach(r=>{
    if(!r || !r.title || !r.artist || !r.artist.name) return;
    const nt = idNorm(String(r.title).replace(/\s+[-–—]\s+.*$/,'')); const tl = nt.trim().length;
    if(tl<2 || !nq.includes(nt)) return;
    const names = [r.artist.name].concat(splitArtists(r.artist.name)).map(idNorm).filter(x=>x.trim().length>=2);
    let al = 0; names.forEach(na=>{ if(nq.includes(na)) al = Math.max(al, na.trim().length); });
    if(!al) return;
    const cov = (tl+al+1)/qLen; if(cov < 0.7) return;
    let d = null; if(dur>0 && r.duration>0) d = Math.abs(r.duration-dur);
    if(d!==null && d>(cov>=0.9?30:12)) return;
    const score = cov*2 - (d||0)*0.03 + tl*0.002;
    if(!best || score>best.score) best = {r, score};
  });
  return best && best.r;
}
async function identifyOne(t){
  const dur0 = t.duration||0;
  const nameBase = String(t.name||'').replace(/\.[^/.]+$/,'');
  const texts = [];
  [nameBase, [t.title, (isUnknownName(t.artist)||ID_SITE.test(t.artist))?'':t.artist].join(' '), t.title].forEach(x=>{ const n = idNorm(x).trim(); if(n.length>=4 && !texts.includes(n)) texts.push(n); });
  for(const q of texts.slice(0,3)){
    for(const src of [()=>idDeezer('', q), ()=>idLrclib(q), ()=>idItunes('', q)]){
      let list = []; try{ list = await src(); }catch(e){}
      const hit = idPickText(list, q, dur0);
      if(hit) return idBuild(t, {a:'', t:q}, hit) || {skip:true};
    }
  }
  return identifyOneOld(t);
}
async function identifyOneOld(t){
  const T0 = idClean(t.title);
  const A0 = (isUnknownName(t.artist) || ID_SITE.test(t.artist)) ? '' : idClean(t.artist);
  const base = idClean(String(t.name||'').replace(/\.[^/.]+$/,''));
  const tries = [];
  const add = (a,tt)=>{ a = (a||'').trim(); tt = (tt||'').trim(); if(!tt) return; if(!tries.some(x=>x.a===a && x.t===tt)) tries.push({a, t:tt}); };
  const splits = [];
  [T0, base].forEach(src=>{ const m = src.split(/\s+[-–—]\s+/); if(m.length>=2){ splits.push([m[0], m.slice(1).join(' - ')]); splits.push([m.slice(1).join(' - '), m[0]]); } });
  const hasSplit = splits.length>0;
  // si el título trae "Artista - Título", eso manda sobre el "artista" guardado (suele ser el canal o la página de descarga)
  if(hasSplit){ splits.forEach(p=>add(p[0], p[1])); if(A0 && T0) add(A0, T0); }
  else { if(A0 && T0) add(A0, T0); add('', T0); }
  const dur = t.duration||0;
  const used = tries.slice(0,3);
  for(const tr of used){
    const variants = [tr.t]; const sp = idStripParens(tr.t); if(sp && sp!==tr.t) variants.push(sp);
    for(const tv of variants){
      let hit = idPick(await idDeezer(tr.a, tv), tr.a, tv, dur);
      if(!hit) hit = idPick(await idItunes(tr.a, tv), tr.a, tv, dur);
      if(hit) return idBuild(t, tr, hit);
    }
  }
  // sin coincidencia en internet: si el nombre es claramente "Artista - Título" y el artista guardado es dudoso, se separa por el nombre
  const m = T0.split(/\s+[-–—]\s+/);
  const al = String(t.album||'').trim(), ar = String(t.artist||'').trim();
  if(m.length>=2 && (isUnknownName(ar) || ID_SITE.test(ar) || (ar && al && ar.toLowerCase()===al.toLowerCase()))){
    const after = {title:m.slice(1).join(' - ').trim(), artist:m[0].trim(), album:(isUnknownName(al)||ID_SITE.test(al)||al.toLowerCase()===ar.toLowerCase())? 'Álbum desconocido' : al};
    const before = {title:t.title||'', artist:ar, album:al};
    if(after.title && after.artist && (after.title!==before.title || after.artist!==before.artist || after.album!==before.album)) return {id:t.id, before, after, local:true};
  }
  return {miss:true, id:t.id, title:t.title||t.name||'', artist:t.artist||''};
}
function idBuild(t, tr, hit){
  const before = {title:t.title||'', artist:t.artist||'', album:t.album||''};
  const titleOk = !(/\s[-–—]\s/.test(before.title)) && before.title===idClean(before.title) && !ID_SITE.test(before.title);
  const artistOk = before.artist && !isUnknownName(before.artist) && !ID_SITE.test(before.artist) && (idNorm(before.artist).includes(idNorm(hit.artist.name)) || lyricStrSim(before.artist, hit.artist.name)>=0.6) && !/\s[-–—]\s|\w-\w/.test(before.artist);
  const albumOk = before.album && !isUnknownName(before.album) && !ID_SITE.test(before.album) && before.album.toLowerCase()!==before.artist.toLowerCase() && !isGenericAlbum(before.album, before.artist);
  const hitTitle = (/[\(\[]/.test(tr.t) && !/[\(\[]/.test(hit.title)) ? tr.t : hit.title; // conserva "(Remix)" si el servicio no lo trae
  const after = {
    title: (titleOk && lyricStrSim(before.title, hit.title)>=0.8) ? before.title : hitTitle,
    artist: artistOk ? before.artist : hit.artist.name,
    album: albumOk ? before.album : ((hit.album && hit.album.title) || before.album)
  };
  if(after.title===before.title && after.artist===before.artist && after.album===before.album) return null;
  return {id:t.id, before, after};
}
let __identResults = [], __identMiss = [];
async function identifySongs(){
  if(window.__identRunning) return;
  if(!netAllowed()){ showToast(isOfflineMode()?'Modo offline activado':'Sin conexión a internet'); return; }
  const cands = idCandidates();
  if(!cands.length){ showToast('Tus canciones ya tienen sus datos completos'); return; }
  window.__identRunning = true;
  closeOverlay('overlaySettings');
  const progressEl = document.getElementById('importProgress'), titleEl = document.getElementById('importProgressTitle'), countEl = document.getElementById('importProgressCount'), fileEl = document.getElementById('importProgressFile'), barEl = document.getElementById('importProgressBar');
  clearTimeout(window.__ipHideTimer); progressEl.classList.remove('done');
  titleEl.textContent = 'Identificando canciones'; countEl.textContent = '0 / '+cands.length; fileEl.textContent = 'Solo se envían título y artista…'; barEl.style.width = '0%';
  progressEl.classList.add('show');
  const found = [], misses = []; let done = 0, next = 0;
  async function worker(){
    while(next < cands.length){
      const t = cands[next++];
      fileEl.textContent = t.title || t.name;
      try{ const r = await identifyOne(t); if(r && r.miss) misses.push(r); else if(r && !r.skip) found.push(r); }catch(e){ misses.push({id:t.id,title:t.title||t.name||'',artist:t.artist||''}); }
      done++; countEl.textContent = done+' / '+cands.length; barEl.style.width = Math.round(done/cands.length*100)+'%';
      await new Promise(r=>setTimeout(r,120));
    }
  }
  await Promise.all([worker(), worker()]);
  window.__identRunning = false;
  progressEl.classList.add('done');
  titleEl.textContent = (found.length||misses.length) ? 'Listo para revisar' : 'Sin cambios';
  fileEl.textContent = found.length ? found.length+' canción(es) con datos mejorados' : 'No encontré nada seguro para corregir';
  window.__ipHideTimer = setTimeout(()=>progressEl.classList.remove('show'), 1600);
  if(!found.length && !misses.length) return;
  __identMiss = misses;
  __identResults = found.map(r=>({...r, on:!r.local})); // las separadas solo por el nombre (sin confirmar en internet) salen desmarcadas
  renderIdentList();
  document.getElementById('overlayIdent').classList.add('show');
}
function renderIdentList(){
  const info = document.getElementById('identInfo'), box = document.getElementById('identList');
  const n = __identResults.filter(r=>r.on).length;
  info.textContent = __identResults.length ? 'Encontré datos más completos para '+__identResults.length+' canción(es). Revisa y desmarca las que no quieras cambiar (las que no pude confirmar en internet salen desmarcadas). Solo cambia cómo se ven en Celestia, no tus archivos.' : 'No encontré datos seguros para corregir.';
  box.innerHTML = __identResults.map((r,i)=>`<div class="id-row ${r.on?'on':''}" onclick="identToggle(${i})"><div class="ck"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="#141112" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg></div><div class="tx"><div class="bf">${escapeHtml(r.before.title)}${r.before.artist?' · '+escapeHtml(r.before.artist):''}${r.before.album?' · '+escapeHtml(r.before.album):''}</div><div class="af">${escapeHtml(r.after.title)}<small>${escapeHtml(r.after.artist)}${r.after.album?' · '+escapeHtml(r.after.album):''}${r.local?' · por el nombre del archivo':''}</small></div></div></div>`).join('') + (__identMiss.length ? `<div class="id-miss"><b>Sin identificar (${__identMiss.length})</b>${__identMiss.slice(0,14).map(m=>'<div>'+escapeHtml(m.title)+(m.artist?' · '+escapeHtml(m.artist):'')+'</div>').join('')}${__identMiss.length>14?'<div>…</div>':''}<div class="id-miss-n">No hubo una coincidencia segura en internet. Puedes corregirlas a mano desde el menú ⋮ de la canción → Editar información.</div></div>` : '');
  const b = document.getElementById('identApply'); b.disabled = !n; b.textContent = n ? 'Aplicar a '+n+' canción(es)' : 'Nada seleccionado';
}
function identToggle(i){ const r = __identResults[i]; if(!r) return; r.on = !r.on; renderIdentList(); }
async function identApply(){
  const list = __identResults.filter(r=>r.on); if(!list.length) return;
  for(const r of list){
    const t = tracks.find(x=>x.id===r.id); if(!t) continue;
    t.title = r.after.title; t.artist = r.after.artist; t.album = r.after.album;
    metaOverrides[t.name] = {...(metaOverrides[t.name]||{}), title:t.title, artist:t.artist, album:t.album};
    idbUpdateTrackFields(t.id, {title:t.title, artist:t.artist, album:t.album});
  }
  await saveOverrides();
  closeOverlay('overlayIdent');
  __aCache = null; renderAll(); try{ updatePlayerUI(); }catch(e){}
  showToast(list.length+' canción(es) actualizadas');
  lsSet('celestia:lyrics-miss', {});
  await new Promise(r=>setTimeout(r,900));
  await fetchMissingArt(true);   // con los datos ya correctos, busca portadas
  await new Promise(r=>setTimeout(r,500));
  await fetchMissingLyrics(true); // y letras
}

/* ============ UTILIDADES ============ */
function closeOverlay(id){ document.getElementById(id).classList.remove('show'); }
function escapeHtml(s){ return (s||'').replace(/[&<>"']/g, c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c])); }
let toastTimer;

/* ============ VENTANAS PROPIAS ============ */
let __dlgResolve = null;
function dlgClose(val){
  const w = document.getElementById('dlgWrap'); if(!w) return;
  w.classList.remove('show');
  const r = __dlgResolve; __dlgResolve = null;
  if(r) r(val);
}
function dlgOpen(o){
  // gancho para pruebas automáticas
  if(typeof window.__dlgAuto === 'function'){ const v = window.__dlgAuto(o); return Promise.resolve(v); }
  let w = document.getElementById('dlgWrap');
  if(!w){
    w = document.createElement('div'); w.id = 'dlgWrap';
    w.innerHTML = '<div id="dlgCard" role="dialog" aria-modal="true"><h3 id="dlgTitle"></h3><p id="dlgMsg"></p><input id="dlgInput" type="text" autocomplete="off" autocapitalize="sentences" enterkeyhint="done"><div id="dlgBtns"><button id="dlgCancel" type="button"></button><button id="dlgOk" type="button"></button></div></div>';
    document.body.appendChild(w);
    w.addEventListener('click', e=>{ if(e.target===w && __dlgResolve) dlgClose(w.__isText? null : (w.__isAlert? true : false)); });
    w.querySelector('#dlgCancel').addEventListener('click', ()=>dlgClose(w.__isText? null : false));
    w.querySelector('#dlgOk').addEventListener('click', ()=>dlgClose(w.__isText? document.getElementById('dlgInput').value : true));
    document.getElementById('dlgInput').addEventListener('keydown', e=>{ if(e.key==='Enter'){ e.preventDefault(); dlgClose(document.getElementById('dlgInput').value); } });
  }
  if(__dlgResolve) dlgClose(null);
  w.__isText = o.kind==='text'; w.__isAlert = o.kind==='alert';
  document.getElementById('dlgTitle').textContent = o.title || '';
  document.getElementById('dlgTitle').style.display = o.title ? '' : 'none';
  const m = document.getElementById('dlgMsg'); m.textContent = o.msg || ''; m.style.display = o.msg ? '' : 'none';
  const inp = document.getElementById('dlgInput'); inp.style.display = w.__isText ? '' : 'none'; inp.value = o.value || ''; inp.placeholder = o.placeholder || '';
  const c = document.getElementById('dlgCancel'); c.style.display = o.kind==='alert' ? 'none' : ''; c.textContent = o.cancel || 'Cancelar';
  const ok = document.getElementById('dlgOk'); ok.textContent = o.ok || 'Aceptar'; ok.classList.toggle('danger', !!o.danger);
  return new Promise(res=>{
    __dlgResolve = res;
    requestAnimationFrame(()=>{ w.classList.add('show'); if(w.__isText) setTimeout(()=>{ inp.focus(); inp.select(); }, 120); });
  });
}
function askText(title, o){ o = o||{}; return dlgOpen({kind:'text', title, msg:o.msg, value:o.value, placeholder:o.placeholder, ok:o.ok||'Guardar'}); }
function askConfirm(title, o){ o = o||{}; return dlgOpen({kind:'confirm', title, msg:o.msg, ok:o.ok||'Aceptar', cancel:o.cancel, danger:o.danger}); }
function showInfo(title, msg){ return dlgOpen({kind:'alert', title, msg, ok:'Entendido'}); }
function showToast(msg){
  const t = document.getElementById('toast');
  t.textContent = msg; t.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(()=>t.classList.remove('show'), 2200);
}

/* ============ SESIÓN DE REPRODUCCIÓN: al reabrir la app (o si Android la cierra) la canción sigue ahí, en pausa ============ */
const SESSION_KEY = 'celestia:session', SESSION_POS_KEY = 'celestia:session-pos';
let __sessPosT = 0;
function saveSession(){
  if(!currentTrack || !currentQueue.length) return;
  lsSet(SESSION_KEY, {id:currentTrack.id, ids:currentQueue.map(t=>t.id), orig:queueOriginalOrder, expr:window.__curExpr||'all', src:currentSource, shuffle:shuffleOn, repeat:repeatMode, speed:playbackSpeed});
  lsSet(SESSION_POS_KEY, {id:currentTrack.id, t:+audio.currentTime||0});
}
function saveSessionPos(){
  const n = Date.now(); if(n-__sessPosT<1500 || !currentTrack) return; __sessPosT = n;
  lsSet(SESSION_POS_KEY, {id:currentTrack.id, t:+audio.currentTime||0});
}
function restoreSession(){
  try{
    const s = lsGet(SESSION_KEY, null); if(!s || !s.id) return;
    const byId = new Map(tracks.map(t=>[t.id,t]));
    const q = (s.ids||[]).map(id=>byId.get(id)).filter(Boolean);
    const cur = byId.get(s.id); const idx = q.findIndex(t=>t.id===s.id);
    if(!q.length || !cur || idx<0) return;
    currentQueue = q; currentIndex = idx; currentTrack = cur;
    window.__curExpr = s.expr||'all'; if(s.src) currentSource = s.src;
    queueOriginalOrder = (s.orig||[]).filter(id=>byId.has(id));
    shuffleOn = !!s.shuffle; repeatMode = (s.repeat|0);
    if(s.speed && s.speed>0) playbackSpeed = s.speed;
    audio.src = cur.url; applySpeed(audio);
    const pos = lsGet(SESSION_POS_KEY, null);
    const t0 = (pos && pos.id===cur.id) ? (+pos.t||0) : 0;
    if(t0>0.5) audio.addEventListener('loadedmetadata', ()=>{ try{ audio.currentTime = Math.min(t0, Math.max(0,(audio.duration||t0)-0.5)); }catch(e){} }, {once:true});
    lastListenTick = null; playCounted = false;
    updatePlayerUI(); renderMini(); updateMediaSessionMetadata(); updateRepeatUI();
    const b1=document.getElementById('shuffleBtn'); if(b1) b1.classList.toggle('on',shuffleOn);
    const b3=document.getElementById('miniShuffleBtn'); if(b3) b3.classList.toggle('on',shuffleOn);
  }catch(e){ console.warn('No se pudo restaurar la sesión', e); }
}
document.addEventListener('visibilitychange', ()=>{ if(document.hidden) saveSession(); });
window.addEventListener('pagehide', saveSession);

/* ============ ANDROID (APK con Capacitor) ============
   Todo esto se activa SOLO dentro del APK: notificación de reproducción con controles, permisos,
   batería, guardar/compartir archivos. En el navegador o la PWA no hace absolutamente nada. */
const NATIVE = (()=>{ try{ const c = window.Capacitor; return !!(c && ((c.isNativePlatform && c.isNativePlatform()) || (c.getPlatform && c.getPlatform()==='android'))); }catch(e){ return false; } })();
function capPlug(n){ try{ return (window.Capacitor && window.Capacitor.Plugins && window.Capacitor.Plugins[n]) || null; }catch(e){ return null; } }
function nCall(p, fn){ try{ const r = fn(); if(r && r.catch) r.catch(()=>{}); return r; }catch(e){ return null; } }
const nMS = {
  artCache: {}, lastPos: 0,
  setup(){
    const m = capPlug('MediaSession'); if(!NATIVE || !m) return;
    const acts = {
      play: ()=>remotePlay(),
      pause: ()=>{ audio.pause(); },
      previoustrack: ()=>prevTrack(),
      nexttrack: ()=>nextTrack(),
      seekto: (d)=>{ if(d && d.seekTime!=null) audio.currentTime = d.seekTime; },
      stop: ()=>{ audio.pause(); }
    };
    Object.keys(acts).forEach(a=>nCall(m, ()=>m.setActionHandler({action:a}, acts[a])));
  },
  art(src){   // la notificación necesita una imagen que el sistema pueda leer: se reduce a 256 px
    if(!src) return Promise.resolve(null);
    if(this.artCache[src]) return Promise.resolve(this.artCache[src]);
    return new Promise(res=>{
      try{
        const im = new Image();
        im.onload = ()=>{
          try{
            const s = 256, c = document.createElement('canvas'); c.width = c.height = s;
            const k = Math.max(s/im.width, s/im.height), w = im.width*k, h = im.height*k;
            c.getContext('2d').drawImage(im, (s-w)/2, (s-h)/2, w, h);
            const d = c.toDataURL('image/jpeg', .82);
            const keys = Object.keys(this.artCache); if(keys.length>20) delete this.artCache[keys[0]];
            this.artCache[src] = d; res(d);
          }catch(e){ res(null); }
        };
        im.onerror = ()=>res(null);
        im.src = src;
      }catch(e){ res(null); }
    });
  },
  meta(){
    const m = capPlug('MediaSession'); if(!NATIVE || !m || !currentTrack) return;
    const t = currentTrack, id = t.id;
    const base = {title:t.title||'', artist:t.artist||'', album:t.album||''};
    nCall(m, ()=>m.setMetadata(base));
    const src = t.cover || artistImages[akey(t.artist)];
    if(src) this.art(src).then(d=>{
      if(d && currentTrack && currentTrack.id===id) nCall(m, ()=>m.setMetadata(Object.assign({}, base, {artwork:[{src:d, sizes:'256x256', type:'image/jpeg'}]})));
    });
  },
  /* 'pausado' se envía con un pequeño retraso: al terminar una canción el navegador avisa "pausa" un instante antes de que empiece
     la siguiente, y si Android recibiera eso con la pantalla apagada podría detener el servicio de música y no poder reiniciarlo. */
  stT: null, stLast: '',
  state(s){
    const m = capPlug('MediaSession'); if(!NATIVE || !m) return;
    clearTimeout(this.stT);
    const send = (v)=>{ if(this.stLast===v) return; this.stLast = v; nCall(m, ()=>m.setPlaybackState({playbackState:v})); };
    if(s==='playing') send('playing');
    else this.stT = setTimeout(()=>{ if(audio.paused) send(s); }, 1200);
  },
  pos(){
    const m = capPlug('MediaSession'); if(!NATIVE || !m) return;
    const n = Date.now(); if(n-this.lastPos<1000) return; this.lastPos = n;
    if(isFinite(audio.duration) && audio.duration>0) nCall(m, ()=>m.setPositionState({duration:audio.duration, playbackRate:playbackSpeed||1, position:Math.min(audio.currentTime, audio.duration)}));
  }
};
/* permisos y batería: se piden una sola vez, la primera vez que suena música */
let nativeBgOk = null;
async function nativeBgRefresh(){
  const pw = capPlug('CelestiaPower'); if(!NATIVE || !pw) return;
  try{ const r = await pw.status(); nativeBgOk = !!(r && r.ignoring); if(activeTab==='appSettings') render(); }catch(e){}
}
async function nativeAskNotif(){
  const ln = capPlug('LocalNotifications'); if(!ln || !ln.requestPermissions) return;
  try{
    if(ln.checkPermissions){ const st = await ln.checkPermissions(); if(st && st.display==='granted') return; }
    await ln.requestPermissions();
  }catch(e){}
}
async function nativeSetupFlow(){
  await nativeAskNotif();
  await nativeBgRefresh();
  const pw = capPlug('CelestiaPower');
  if(pw && nativeBgOk===false){ await new Promise(r=>setTimeout(r, 700)); try{ await pw.request(); }catch(e){} setTimeout(nativeBgRefresh, 1500); }
}
function nativeFirstPlay(){
  if(!NATIVE) return;
  if(lsGet('celestia:native-setup', false)) return;
  lsSet('celestia:native-setup', true);
  setTimeout(nativeSetupFlow, 900);
}
function nativeBgAction(){
  const pw = capPlug('CelestiaPower'); if(!pw) return;
  if(nativeBgOk){ showToast('Ya está permitido: la música sigue con la pantalla apagada'); return; }
  nativeAskNotif().then(async()=>{ try{ await pw.request(); }catch(e){} setTimeout(nativeBgRefresh, 1500); });
}
/* guardar o enviar archivos (las descargas por enlace no funcionan dentro de un APK) */
async function nativeShareBlob(blob, name){
  const fs = capPlug('Filesystem'), sh = capPlug('Share'); if(!fs || !sh) return false;
  const b64 = await new Promise((res,rej)=>{ const r = new FileReader(); r.onload = ()=>res(String(r.result).split(',')[1]||''); r.onerror = rej; r.readAsDataURL(blob); });
  const w = await fs.writeFile({path:name, data:b64, directory:'CACHE'});
  await sh.share({title:name, files:[w.uri], dialogTitle:'Guardar o enviar'});
  return true;
}
function openExternal(url){
  const b = capPlug('Browser');
  if(NATIVE && b && b.open){ nCall(b, ()=>b.open({url})); return; }
  window.open(url, '_blank');
}
(function nativeInit(){
  if(!NATIVE) return;
  const sh = capPlug('Share');
  if(sh && !navigator.share){   // el WebView no trae "compartir": se usa el panel de Android
    try{ Object.defineProperty(navigator, 'share', {configurable:true, value:(d)=>sh.share({title:d&&d.title, text:d&&d.text, url:d&&d.url, dialogTitle:'Compartir'})}); }catch(e){}
  }
  const app = capPlug('App');
  if(app && app.addListener) nCall(app, ()=>app.addListener('appStateChange', (s)=>{ if(s && s.isActive){ nativeBgRefresh(); nativeInsets(); } }));
  setTimeout(nativeBgRefresh, 1200);
})();


/* Márgenes del sistema (barra de estado / gestos) en la app de Android: se los pedimos al sistema y los usamos como --sai-* */
async function nativeInsets(){
  const p = capPlug('CelestiaPower'); if(!NATIVE || !p || !p.insets) return;
  try{
    const r = await p.insets(); const st = document.documentElement.style;
    st.setProperty('--sai-t', (r.top||0)+'px'); st.setProperty('--sai-b', (r.bottom||0)+'px');
    st.setProperty('--sai-l', (r.left||0)+'px'); st.setProperty('--sai-r', (r.right||0)+'px');
  }catch(e){}
}
if(NATIVE){
  [0,300,900,2000].forEach(t=>setTimeout(nativeInsets,t));
  window.addEventListener('resize', ()=>setTimeout(nativeInsets,120));
  window.addEventListener('orientationchange', ()=>setTimeout(nativeInsets,300));
}
/* ============ ACTUALIZACIONES (APK) ============ */
const UPD_REPO = 'Fabi-1H/Celestia-App';
async function updInstalled(){
  try{ const A = capPlug('App'); const i = await A.getInfo(); const m = String(i.version||'').match(/(\d+)\s*$/); return m? +m[1] : (+i.build||0); }catch(e){ return 0; }
}
async function updLatest(){
  const http = capPlug('CapacitorHttp'); if(!http) throw new Error('sin red nativa');
  const r = await http.get({url:'https://api.github.com/repos/'+UPD_REPO+'/releases/tags/android-latest', headers:{Accept:'application/vnd.github+json'}, connectTimeout:9000, readTimeout:9000});
  if(!r || r.status!==200) throw new Error('http '+(r&&r.status));
  const j = typeof r.data==='string'? JSON.parse(r.data) : r.data;
  const m = String((j&&j.body)||'').match(/1\.0\.(\d+)/);
  const a = j && j.assets && j.assets.find(x=>/\.apk$/i.test(x.name));
  return {n: m? +m[1] : 0, url: (a&&a.browser_download_url) || ('https://github.com/'+UPD_REPO+'/releases/download/android-latest/Celestia.apk')};
}
let __updBusy = false;
async function checkUpdate(manual){
  if(!NATIVE){ if(manual) showInfo('Actualizaciones','Esto solo aplica a la app de Android.'); return; }
  if(__updBusy) return; __updBusy = true;
  try{
    if(!manual){ try{ const t = +localStorage.getItem('celestia:upd-t')||0; if(Date.now()-t < 6*3600e3) return; }catch(e){} }
    const [cur, last] = await Promise.all([updInstalled(), updLatest()]);
    try{ localStorage.setItem('celestia:upd-t', String(Date.now())); }catch(e){}
    if(last.n > cur && cur>0){
      let skip = 0; try{ skip = +localStorage.getItem('celestia:upd-skip')||0; }catch(e){}
      if(!manual && skip===last.n) return;
      const ok = await askConfirm('Hay una versión nueva', {msg:'Celestia 1.0.'+last.n+' está lista (tienes la 1.0.'+cur+'). Se descarga el archivo y Android te pide instalarlo; tu música y tus datos se conservan.', ok:'Descargar', cancel:'Ahora no'});
      if(ok) openExternal(last.url);
      else { try{ localStorage.setItem('celestia:upd-skip', String(last.n)); }catch(e){} }
    } else if(manual){
      showToast(cur>0? 'Ya tienes la última versión (1.0.'+cur+')' : 'No pude leer tu versión instalada');
    }
  }catch(e){
    if(manual) showToast('No se pudo buscar: revisa tu conexión');
  } finally { __updBusy = false; }
}
if(NATIVE) setTimeout(()=>checkUpdate(false), 7000);

/* botón del audífono con la app cerrada: Android abre Celestia y aquí se reanuda lo último que sonaba */
function headsetStart(){
  try{
    if(!currentTrack || isPlaying) return;
    togglePlay();
  }catch(e){}
}
async function setupHeadsetStart(){
  window.addEventListener('celestiaAutoplay', ()=>{ try{ const p = capPlug('CelestiaPower'); if(p && p.consumeAutoplay) p.consumeAutoplay().catch(()=>{}); }catch(e){} setTimeout(headsetStart, 250); });
  try{ const p = capPlug('CelestiaPower'); const r = p && p.consumeAutoplay ? await p.consumeAutoplay() : null; if(r && r.autoplay) setTimeout(headsetStart, 400); }catch(e){}
}
/* ============ SINCRONÍA: pantalla ↔ audio ↔ notificación ============
   El estado de la pantalla (play/pausa) se vuelve a leer del audio real cada vez que se vuelve a la app,
   y el botón play de la notificación recarga la canción si el audio quedó inservible tras una pausa larga. */
function reloadCurrentAudio(play){
  if(!currentTrack) return;
  const t0 = audio.currentTime || 0;
  try{
    audio.src = currentTrack.url; applySpeed(audio);
    audio.addEventListener('loadedmetadata', ()=>{ try{ if(t0>0.5) audio.currentTime = Math.min(t0, Math.max(0,(audio.duration||t0)-0.5)); }catch(e){} if(play) safePlay(audio); }, {once:true});
    audio.load();
  }catch(e){}
}
function remotePlay(){
  try{ resumeAudioCtx(); }catch(e){}
  try{
    if(!currentTrack) return;
    if(audio.error || audio.readyState===0 || !audio.src){ reloadCurrentAudio(true); return; }
    const p = audio.play();
    if(p && p.catch) p.catch(()=>{ reloadCurrentAudio(true); });
    verifyRemotePlay(0, audio.currentTime, false);
  }catch(e){ reloadCurrentAudio(true); }
}
/* comprueba que de verdad suena (el tiempo avanza y el audio no está suspendido); si no, lo reintenta en vez de dejar la notificación mintiendo */
function verifyRemotePlay(n, t0, reloaded){
  setTimeout(()=>{
    try{
      if(audio.paused || !currentTrack) return;           // la pausaste tú otra vez
      let ok = Math.abs(audio.currentTime - t0) > 0.12;
      if(audioCtx && audioCtx.state!=='running'){ ok = false; audioCtx.resume().catch(()=>{}); }
      if(ok){ syncPlayState(true); return; }
      if(n>=4){ if(!reloaded){ reloadCurrentAudio(true); verifyRemotePlay(0, audio.currentTime, true); } return; }
      if(audio.paused) safePlay(audio);
      verifyRemotePlay(n+1, t0, reloaded);
    }catch(e){}
  }, 700);
}
function syncPlayState(force){
  try{
    const real = !!(audio && !audio.paused && !audio.ended);
    if(force || real!==!!isPlaying){
      isPlaying = real; updatePlayIcons();
      if('mediaSession' in navigator) navigator.mediaSession.playbackState = real?'playing':'paused';
    }
    if(force){ try{ nMS.stLast=''; nMS.state(real?'playing':'paused'); nMS.meta(); }catch(e){} }
  }catch(e){}
}
let __syncBad = 0;
setInterval(()=>{
  if(document.hidden) return;
  const real = !!(audio && !audio.paused && !audio.ended);
  if(real!==!!isPlaying){ if(++__syncBad>=2){ __syncBad=0; syncPlayState(true); } } else __syncBad = 0;
}, 1500);
function onAppResumed(){ syncPlayState(true); setTimeout(()=>syncPlayState(false), 600); }
document.addEventListener('visibilitychange', ()=>{ if(!document.hidden) onAppResumed(); });
window.addEventListener('focus', onAppResumed);
window.addEventListener('pageshow', onAppResumed);
(function(){ try{ const a = capPlug('App'); if(a && a.addListener) a.addListener('appStateChange', st=>{ if(st && st.isActive) onAppResumed(); }); }catch(e){} })();
