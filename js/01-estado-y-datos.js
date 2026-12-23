
/* ============ ESTADO ============ */
let tracks = [];          // {id,title,artist,album,file,url,lyrics,cover,liked,duration}
let playlists = [];       // {id,name,trackIds:[]}
let historyWeeks = [];    // [{weekKey,label,plays:{trackId:count}, artistPlays:{artist:count}}]
let recentPlays = [];     // [{ts, trackId, sourceKind, sourceName}] — historial cronológico para "Recientes"
let metaOverrides = {};   // por nombre de archivo: {title,artist,album,lyrics}
let artistManual = {};    // artistas cuya foto puso el usuario a mano (tiene prioridad sobre la búsqueda automática)
let artistImages = {};    // { 'nombre en minúsculas': urlDeImagen } — fotos de artistas buscadas en internet
let artistNotes = {};     // { artistName: 'nota escrita por el usuario' } — no hay datos reales de biografía sin internet
let wikiCache = {};       // { artistName: {extract, thumbnail, pageUrl, ts} | {notFound:true, ts} } — caché de búsquedas en Wikipedia
let songWikiCache = {};   // { "titulo|||artista": {...} | {notFound:true, ts} } — caché de búsquedas sobre la canción en sí

let profile = {name:'Tú', photo:null, featured:[]};
let pendingPhoto = null;
let pendingBanner = null;
let pendingBannerAnim = null;   // banner animado nuevo o ya guardado: {kind,mime,iw,ih,x,y,w,h,url,blob?}
let bannerAnimURL = null;       // URL del banner animado guardado (se carga al abrir la app)

/* Foto de perfil predeterminada: fondo gris con un símbolo japonés (音 = sonido). Es un dibujo vectorial: se ve nítido a cualquier tamaño. */
function kLogoSVG(){
  return `<svg viewBox="0 0 100 100" width="100%" height="100%" preserveAspectRatio="xMidYMid slice" style="display:block;background:radial-gradient(circle at 35% 25%,#8a8586 0%,#4d494a 55%,#262324 100%)" role="img" aria-label="Celestia">
    <circle cx="50" cy="50" r="38" fill="none" stroke="rgba(255,255,255,.09)" stroke-width=".8"/>
    <circle cx="50" cy="50" r="46" fill="none" stroke="rgba(255,255,255,.05)" stroke-width=".6"/>
    <text x="50" y="52" text-anchor="middle" dominant-baseline="central" font-size="52" font-weight="400" fill="#dcd7d5" style="font-family:'Noto Sans JP','Noto Sans CJK JP','Hiragino Sans','Yu Gothic','Meiryo',sans-serif">音</text>
  </svg>`;
}


let currentQueue = [];
let currentIndex = -1;
let currentTrack = null;
let isPlaying = false;
let shuffleOn = false;
let repeatMode = 0; // 0 off, 1 repite la canción actual
let activeTab = 'home';
let menuTrack = null;
let currentPlaylistViewId = null;

let audioA = document.getElementById('audio');
let audioB = document.getElementById('audioB');
let audio = audioA;
let crossfading = false;
let crossfadeState = {enabled:false, seconds:6};


/* ============ BOTÓN "ATRÁS" DEL TELÉFONO ============ */
// Antes la app no sabía nada de este botón y Android cerraba todo. Ahora, cada vez que lo presionas,
// se deshace UN paso: primero menús/ventanas abiertas, luego el reproductor, luego la pantalla en que estás.
// Solo si ya estás en Inicio y no hay nada abierto, el teléfono sale de la app como siempre.
const NAV_BASE = ['home','following','songs','albums','artists','podcasts','playlists','search'];
let navStack = [];
function navSnap(){
  const t = activeTab;
  return { tab:t, album:window.currentAlbumIdx, artist:window.currentArtist, pl:currentPlaylistViewId, stats:window.__statsKind, artistTab:window.__artistTab,
    key:[t, t==='albumDetail'?window.currentAlbumIdx:'', t==='artistDetail'?window.currentArtist:'', t==='playlistDetail'?currentPlaylistViewId:'', t==='statsDetail'?window.__statsKind:''].join('|') };
}
const NAV_HOME = { tab:'home', key:'home||||' };
function navTrack(){
  const sn = navSnap(), top = navStack[navStack.length-1];
  if(top && top.key===sn.key){ navStack[navStack.length-1] = sn; return; }  // misma pantalla: solo se actualiza
  if(NAV_BASE.includes(sn.tab)){ navStack = sn.tab==='home' ? [sn] : [NAV_HOME, sn]; return; } // pestañas de abajo: atrás -> Inicio
  navStack.push(sn); if(navStack.length>40) navStack.shift();
}
function navValid(sn){
  if(sn.tab==='playlistDetail') return !!playlists.find(p=>p.id===sn.pl);
  if(sn.tab==='albumDetail') return !!getAlbums()[sn.album];
  if(sn.tab==='artistDetail') return getArtists().includes(sn.artist);
  return true;
}
function navGoBack(){
  window.__navBack = true; // le indica a la transición que es un "volver" (la pantalla nueva entra desde la izquierda)
  navStack.pop();
  while(navStack.length>1 && !navValid(navStack[navStack.length-1])) navStack.pop(); // si lo que había ya no existe, se salta
  const sn = navStack[navStack.length-1] || NAV_HOME;
  if(NAV_BASE.includes(sn.tab)){ showTab(sn.tab); return; }
  if(sn.tab==='playlistDetail'){ currentPlaylistViewId = sn.pl; plEditMode = false; plSelectMode = false; plSearchQuery = ''; plSearchOn = false; }
  if(sn.tab==='albumDetail') window.currentAlbumIdx = sn.album;
  if(sn.tab==='artistDetail'){ window.currentArtist = sn.artist; window.__artistTab = sn.artistTab || 'music'; window.__artistShowAll = false; }
  if(sn.tab==='statsDetail') window.__statsKind = sn.stats;
  activeTab = sn.tab; render();
}
// ¿qué se deshace con un "atrás"? devuelve la acción, o null si no hay nada (entonces el teléfono sale de la app)
function backStep(){
  const dw = document.getElementById('dlgWrap');
  if(dw && dw.classList.contains('show')) return ()=>dlgClose(dw.__isText? null : (dw.__isAlert? true : false));
  const dr = document.getElementById('drawer');
  if(dr && dr.classList.contains('show')) return ()=>closeDrawer();
  const pk = document.getElementById('artistPicker');
  if(pk && pk.classList.contains('show')) return ()=>closeArtistPicker(false);
  const ovs = [...document.querySelectorAll('.overlay.show')];
  if(ovs.length){
    ovs.sort((a,b)=>(parseInt(getComputedStyle(a).zIndex)||0)-(parseInt(getComputedStyle(b).zIndex)||0));
    const top = ovs[ovs.length-1];
    return ()=>closeOverlay(top.id);
  }
  const pl = document.getElementById('player');
  if(pl && pl.classList.contains('show')) return ()=>closePlayer();
  if(activeTab==='playlistDetail' && plEditMode) return ()=>togglePlaylistEditMode();
  if(activeTab==='playlistDetail' && plSelectMode) return ()=>togglePlaylistSelectMode();
  if(activeTab==='search' && window.__srchActive) return ()=>closeSearchMode();
  if(navStack.length>1) return navGoBack;
  return null;
}
let __backTrap = false, __ignorePop = 0;
function syncBackTrap(){
  try{
    const need = !!backStep();
    if(need && !__backTrap){ history.pushState({celestiaBack:1}, ''); __backTrap = true; }       // "colchón": el atrás gasta esto en vez de salir
    else if(!need && __backTrap){ __backTrap = false; __ignorePop++; history.back(); }           // ya no hay nada que deshacer: se quita el colchón
  }catch(e){}
}
(function setupBackButton(){
  const capApp = window.Capacitor && window.Capacitor.Plugins && window.Capacitor.Plugins.App;
  if(capApp && capApp.addListener){
    // app empaquetada con Capacitor: el botón llega como evento propio
    capApp.addListener('backButton', ()=>{
      const st = backStep();
      if(st){ try{ st(); }catch(e){} }
      else if(capApp.minimizeApp) capApp.minimizeApp(); else if(capApp.exitApp) capApp.exitApp();
    });
    return;
  }
  window.addEventListener('popstate', ()=>{
    if(__ignorePop>0){ __ignorePop--; return; }
    if(!__backTrap) return;
    __backTrap = false;
    const st = backStep();
    if(st){ try{ st(); }catch(e){} }
    setTimeout(syncBackTrap, 0);
  });
  // abrir/cerrar menús, reproductor o panel lateral no pasa por render(): se vigilan sus clases
  const watch = ()=>{
    const mo = new MutationObserver(()=>syncBackTrap());
    document.querySelectorAll('.overlay, #player, #drawer, #artistPicker').forEach(el=>mo.observe(el, {attributes:true, attributeFilter:['class']}));
  };
  watch();
  setInterval(()=>{ if(!document.hidden) syncBackTrap(); }, 600); // red de seguridad
})();

/* ============ PERSISTENCIA ============ */
function buzz(ms){ try{ if(navigator.vibrate && lsGet('celestia:haptics', true)!==false) navigator.vibrate(ms||12); }catch(e){} }
function safePlay(el){ try{ const p = el.play(); if(p && p.catch) p.catch(()=>{}); }catch(e){} } // evita errores sin capturar (autoplay bloqueado, fuente cambiada a mitad)
function lsGet(key, fallback){
  try{ const v = localStorage.getItem(key); return v!==null ? JSON.parse(v) : fallback; }
  catch(e){ return fallback; }
}
function lsSet(key, value){
  let str;
  try{ str = JSON.stringify(value); localStorage.setItem(key, str); return true; }
  catch(e){
    if(str===undefined) return false;
    // Cuota llena: antes el guardado fallaba en silencio y se perdían playlists o historial al reiniciar.
    // Ahora se liberan primero las cachés que se pueden volver a generar y se reintenta una vez.
    try{ pruneCaches(); localStorage.setItem(key, str); return true; }
    catch(e2){
      if(!window.__lsFullWarned){ window.__lsFullWarned = true; try{ showToast('Almacenamiento casi lleno: libera espacio para no perder cambios'); }catch(_){} }
      return false;
    }
  }
}
function pruneCaches(){
  ['celestia:art-miss','celestia:lyrics-miss'].forEach(k=>{ try{ localStorage.removeItem(k); }catch(e){} });
  const trim = (obj, keep)=>{
    const ks = Object.keys(obj||{}); if(ks.length<=keep) return;
    ks.sort((a,b)=>(((obj[b]||{}).ts)||0)-(((obj[a]||{}).ts)||0));
    ks.slice(keep).forEach(k=>{ delete obj[k]; });
  };
  try{ trim(wikiCache, 60); localStorage.setItem('celestia:wiki-cache-v2', JSON.stringify(wikiCache)); }catch(e){ try{ localStorage.removeItem('celestia:wiki-cache-v2'); }catch(_){} }
  try{ trim(songWikiCache, 60); localStorage.setItem('celestia:song-wiki-cache', JSON.stringify(songWikiCache)); }catch(e){ try{ localStorage.removeItem('celestia:song-wiki-cache'); }catch(_){} }
}

/* ---- IndexedDB: guarda los archivos de audio reales para no tener que re-importarlos ---- */
const CELESTIA_DB_NAME = 'celestia-db';
const CELESTIA_DB_STORE = 'tracks';
let __idbP = null;
function idbOpen(){
  if(__idbP) return __idbP; // antes se abría una conexión nueva (y nunca se cerraba) en CADA operación
  __idbP = new Promise((resolve, reject)=>{
    const req = indexedDB.open(CELESTIA_DB_NAME, 3);
    req.onupgradeneeded = ()=>{
      const db = req.result;
      if(!db.objectStoreNames.contains(CELESTIA_DB_STORE)){
        db.createObjectStore(CELESTIA_DB_STORE, {keyPath:'id'});
      }
      if(!db.objectStoreNames.contains('artimg')){
        db.createObjectStore('artimg', {keyPath:'key'}); // fotos de artistas descargadas de internet
      }
      if(!db.objectStoreNames.contains('media')){
        db.createObjectStore('media', {keyPath:'key'}); // archivos propios del usuario (banner animado)
      }
    };
    req.onsuccess = ()=>{
      const db = req.result;
      db.onversionchange = ()=>{ try{ db.close(); }catch(e){} __idbP = null; };
      db.onclose = ()=>{ __idbP = null; };
      resolve(db);
    };
    req.onerror = ()=>{ __idbP = null; reject(req.error); };
  });
  return __idbP;
}
function dataURItoBlobURL(dataURI){
  try{
    const [header, base64] = dataURI.split(',');
    const mime = header.match(/data:([^;]+);/)[1];
    const binary = atob(base64);
    const arr = new Uint8Array(binary.length);
    for(let i=0;i<binary.length;i++) arr[i] = binary.charCodeAt(i);
    return URL.createObjectURL(new Blob([arr], {type: mime}));
  }catch(e){ return dataURI; } // si algo falla, devolvemos el original como respaldo
}

/* ===== Carátulas livianas: se reducen a un tamaño razonable (así la lista con cientos de canciones no se traba) ===== */
const COVER_MAX = 640;
function blobToDataURI(blob){
  return new Promise((res,rej)=>{ const fr = new FileReader(); fr.onload=()=>res(fr.result); fr.onerror=()=>rej(fr.error); fr.readAsDataURL(blob); });
}
// Devuelve {blob, shrunk}: la misma imagen si ya es pequeña, o una versión JPEG de máximo COVER_MAX px.
async function coverShrinkBlob(blob){
  try{
    const bmp = await createImageBitmap(blob);
    const big = Math.max(bmp.width, bmp.height);
    if(big <= COVER_MAX && blob.size < 150000){ bmp.close && bmp.close(); return {blob, shrunk:false}; }
    const sc = Math.min(1, COVER_MAX/big);
    const w = Math.max(1, Math.round(bmp.width*sc)), h = Math.max(1, Math.round(bmp.height*sc));
    const cv = document.createElement('canvas'); cv.width = w; cv.height = h;
    cv.getContext('2d').drawImage(bmp, 0, 0, w, h);
    bmp.close && bmp.close();
    const out = await new Promise(r=>cv.toBlob(r, 'image/jpeg', 0.86));
    if(!out || out.size >= blob.size) return {blob, shrunk:false};
    return {blob:out, shrunk:true};
  }catch(e){ return {blob, shrunk:false}; }
}
// En segundo plano, una por una: achica las carátulas grandes de canciones ya importadas (una sola vez).
let __coverOptRunning = false;
async function optimizeStoredCovers(){
  if(__coverOptRunning || lsGet('celestia:cover-opt-v', 0) >= 1) return;
  __coverOptRunning = true;
  let changed = 0, n = 0; const olds = [];
  try{
    const list = tracks.filter(t=>t.cover && String(t.cover).startsWith('blob:'));
    for(const t of list){
      if(!tracks.includes(t)) continue;
      try{
        const blob = await (await fetch(t.cover)).blob();
        const r = await coverShrinkBlob(blob);
        if(r.shrunk){
          const uri = await blobToDataURI(r.blob);
          const old = t.cover;
          t.cover = URL.createObjectURL(r.blob);
          await idbUpdateTrackFields(t.id, {cover: uri});
          olds.push(old); changed++;
        }
      }catch(e){}
      if(++n % 20 === 0){ await new Promise(r=>setTimeout(r, 120)); if(changed && n % 60 === 0) renderSoft(); }
      else await new Promise(r=>setTimeout(r, 25));
    }
    lsSet('celestia:cover-opt-v', 1);
    if(changed){ renderSoft(); if(typeof updatePlayerUI==='function') try{ updatePlayerUI(); }catch(e){} }
    setTimeout(()=>olds.forEach(u=>{ try{ URL.revokeObjectURL(u); }catch(e){} }), 3000);
  }catch(e){}
  __coverOptRunning = false;
}
async function idbPutTrack(record){
  try{
    const db = await idbOpen();
    return await new Promise((resolve,reject)=>{
      const tx = db.transaction(CELESTIA_DB_STORE, 'readwrite');
      tx.objectStore(CELESTIA_DB_STORE).put(record);
      tx.oncomplete = ()=> resolve(true);
      tx.onerror = ()=> reject(tx.error);
      tx.onabort = ()=> reject(tx.error);
    });
  }catch(e){ return false; } // el llamador decide qué hacer si no se pudo guardar
}
async function idbGetAllTracks(){
  try{
    const db = await idbOpen();
    return new Promise((resolve,reject)=>{
      const tx = db.transaction(CELESTIA_DB_STORE, 'readonly');
      const req = tx.objectStore(CELESTIA_DB_STORE).getAll();
      req.onsuccess = ()=> resolve(req.result || []);
      req.onerror = ()=> reject(req.error);
    });
  }catch(e){ return []; }
}
async function idbDeleteTrack(id){
  try{
    const db = await idbOpen();
    return new Promise((resolve,reject)=>{
      const tx = db.transaction(CELESTIA_DB_STORE, 'readwrite');
      tx.objectStore(CELESTIA_DB_STORE).delete(id);
      tx.oncomplete = ()=> resolve();
      tx.onerror = ()=> reject(tx.error);
    });
  }catch(e){}
}
async function idbDeleteArt(key){
  try{
    const db = await idbOpen();
    db.transaction('artimg', 'readwrite').objectStore('artimg').delete(key);
  }catch(e){}
}
async function idbPutArt(key, data, manual){
  try{
    const db = await idbOpen();
    const tx = db.transaction('artimg', 'readwrite');
    tx.objectStore('artimg').put({key, data, manual: !!manual});
  }catch(e){}
}
async function idbPutMedia(key, blob){
  try{
    const db = await idbOpen();
    return await new Promise(res=>{ const tx = db.transaction('media','readwrite'); tx.objectStore('media').put({key, blob, mime:blob.type||''}); tx.oncomplete=()=>res(true); tx.onerror=tx.onabort=()=>res(false); });
  }catch(e){ return false; }
}
async function idbGetMedia(key){
  try{
    const db = await idbOpen();
    return await new Promise(res=>{ const r = db.transaction('media','readonly').objectStore('media').get(key); r.onsuccess=()=>res(r.result||null); r.onerror=()=>res(null); });
  }catch(e){ return null; }
}
async function idbDeleteMedia(key){
  try{ const db = await idbOpen(); db.transaction('media','readwrite').objectStore('media').delete(key); }catch(e){}
}
async function idbGetAllArt(){
  try{
    const db = await idbOpen();
    return await new Promise((resolve)=>{
      const req = db.transaction('artimg','readonly').objectStore('artimg').getAll();
      req.onsuccess = ()=> resolve(req.result || []);
      req.onerror = ()=> resolve([]);
    });
  }catch(e){ return []; }
}
async function idbUpdateTrackFields(id, patch){
  try{
    const db = await idbOpen();
    const tx = db.transaction(CELESTIA_DB_STORE, 'readwrite');
    const store = tx.objectStore(CELESTIA_DB_STORE);
    const getReq = store.get(id);
    getReq.onsuccess = ()=>{
      const rec = getReq.result;
      if(rec){ Object.assign(rec, patch); store.put(rec); }
    };
  }catch(e){}
}

async function loadState(){
  metaOverrides = lsGet('miku:meta-overrides', {});
  artistNotes = lsGet('celestia:artist-notes', {});
  wikiCache = lsGet('celestia:wiki-cache-v2', {});
  songWikiCache = lsGet('celestia:song-wiki-cache', {});
  playlists = lsGet('miku:playlists', []);
  historyWeeks = lsGet('miku:history', []);
  recentPlays = lsGet('celestia:recent', []);
  eqState = lsGet('miku:eq', eqState);
  profile = lsGet('miku:profile', profile);
  try{ await loadBannerAnim(); }catch(e){}
  crossfadeState = lsGet('celestia:crossfade', crossfadeState);

  try{
    (await idbGetAllArt()).forEach(r=>{ if(r && r.key && r.data){ artistImages[akey(r.key)] = String(r.data).startsWith('data:')? dataURItoBlobURL(r.data) : r.data; if(r.manual) artistManual[akey(r.key)] = true; } });
  }catch(e){}
  let savedTracks = await idbGetAllTracks();
  if(!savedTracks.length){ await new Promise(r=>setTimeout(r,600)); __idbP = null; savedTracks = await idbGetAllTracks(); } // si la base tardó en abrir justo después de actualizar, se reintenta una vez
  const broken = [];
  for(const rec of savedTracks){
    // Un registro individual dañado (por ejemplo de una versión anterior con este error)
    // ya no interrumpe la carga de las demás canciones: se salta y sigue con las siguientes.
    try{
      if(!(rec.blob instanceof Blob) || !rec.blob.size) throw new Error('blob inválido');
      const url = URL.createObjectURL(rec.blob);
      tracks.push({
        id: rec.id, file: null, name: rec.name, url,
        title: rec.title, artist: rec.artist, album: rec.album,
        cover: rec.cover? dataURItoBlobURL(rec.cover) : null, duration: rec.duration || 0,
        liked: !!rec.liked, lyrics: rec.lyrics || '', composer: rec.composer || '', isPodcast: !!rec.isPodcast, addedAt: rec.addedAt || 0
      });
    }catch(e){ broken.push(rec.id); }
  }
  // Antes aquí se BORRABAN de la base de datos las canciones que fallaban al leerse. Un fallo pasajero (la app se
  // cerró a medias, poca memoria, justo tras actualizar) las eliminaba para siempre. Ahora solo se omiten esta
  // vez y se vuelven a intentar la próxima.
  if(broken.length) console.warn('Celestia: '+broken.length+' canción(es) guardada(s) no se pudieron leer ahora; se reintentará al abrir de nuevo.');
  setTimeout(()=>{ try{ optimizeStoredCovers(); }catch(e){} }, 6000); // con calma, cuando la app ya está lista
}
async function saveProfileState(){ lsSet('miku:profile', profile); }
async function saveOverrides(){ lsSet('miku:meta-overrides', metaOverrides); }
async function saveArtistNotes(){ lsSet('celestia:artist-notes', artistNotes); }
async function saveWikiCache(){ lsSet('celestia:wiki-cache-v2', wikiCache); }
async function saveSongWikiCache(){ lsSet('celestia:song-wiki-cache', songWikiCache); }
async function savePlaylists(){ lsSet('miku:playlists', playlists); }
async function saveHistory(){ lsSet('miku:history', historyWeeks); if(monthStats) lsSet('celestia:months', monthStats); }
/* Totales por mes: las semanas solo se guardan 3, así que aquí se acumula lo que no se debe perder (para el resumen del año y las listas automáticas). */
let monthStats = null;
function monthKeyNow(d){ d = d || new Date(); return d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0'); }
function newMonth(){ return {sec:0, plays:0, artists:{}, tracks:{}}; }
function ensureMonths(){
  if(monthStats) return monthStats;
  const saved = lsGet('celestia:months', null);
  if(saved && typeof saved==='object'){ monthStats = saved; return monthStats; }
  monthStats = {};
  (historyWeeks||[]).forEach(w=>{ // primera vez: se parte de las semanas que ya existen
    const mon = isoWeekMonday(w.weekKey); if(!mon) return;
    const th = new Date(mon); th.setDate(mon.getDate()+3);
    const k = monthKeyNow(th); const b = monthStats[k] || (monthStats[k] = newMonth());
    b.sec += w.totalSeconds||0;
    Object.entries(w.artistPlays||{}).forEach(([a,c])=>{ b.artists[a]=(b.artists[a]||0)+c; b.plays+=c; });
    Object.entries(w.plays||{}).forEach(([id,c])=>{ const t = tracks.find(x=>x.id===id); if(t){ const tk = trackKey(t); b.tracks[tk]=(b.tracks[tk]||0)+c; } });
  });
  lsSet('celestia:months', monthStats);
  return monthStats;
}
function monthBucket(){ const ms = ensureMonths(), k = monthKeyNow(); return ms[k] || (ms[k] = newMonth()); }
function longPlayCount(t, key){
  const ms = ensureMonths(), k = key || trackKey(t); let n = 0;
  Object.values(ms).forEach(m=>{ n += (m.tracks && m.tracks[k]) || 0; });
  return Math.max(n, trackPlayCount(t.id));
}
function fmtMinLong(min){ if(min<60) return min+' min'; const h=Math.floor(min/60), m=min%60; return h+' h'+(m?' '+m+' min':''); }
function historyLongHTML(){
  const ms = ensureMonths(), keys = Object.keys(ms).sort(); if(!keys.length) return '';
  const now = new Date(), cur = monthKeyNow(now), yr = String(now.getFullYear());
  const sec = k=>(ms[k]&&ms[k].sec)||0;
  const yKeys = keys.filter(k=>k.startsWith(yr));
  const yMin = Math.round(yKeys.reduce((n,k)=>n+sec(k),0)/60), mMin = Math.round(sec(cur)/60);
  const bars = []; for(let i=5;i>=0;i--){ const d = new Date(now.getFullYear(), now.getMonth()-i, 1); const k = monthKeyNow(d); bars.push({k, m:MONTHS_STATS[d.getMonth()], v:sec(k)}); }
  const mx = Math.max(1,...bars.map(b=>b.v));
  const aT = {}, tT = {};
  yKeys.forEach(k=>{ const m = ms[k]; Object.entries(m.artists||{}).forEach(([a,c])=>{ aT[a]=(aT[a]||0)+c; }); Object.entries(m.tracks||{}).forEach(([a,c])=>{ tT[a]=(tT[a]||0)+c; }); });
  const top = o=>Object.entries(o).sort((a,b)=>b[1]-a[1])[0];
  const ta = top(aT), tt = top(tT), idx = keyIndex(), tTrack = tt ? idx.get(tt[0]) : null;
  return `<div class="hm-box st3"><div class="hm-box-h"><span class="dot"></span><span class="tt">Tu año en música</span><span class="jp">履歴</span></div>
    <div class="st3-hero"><b>${fmtMinLong(yMin)}</b><span>escuchados en ${yr} · ${fmtMinLong(mMin)} este mes</span></div>
    <div class="st3-bars">${bars.map(b=>`<div class="st3-b ${b.k===cur?'now':''}"><div class="st3-c"><i style="height:${b.v>0?Math.max(8,b.v/mx*100):4}%"></i></div><span>${b.m}</span></div>`).join('')}</div>
  </div>
  ${(ta||tTrack)?`<div class="st3-tops">${ta?`<div class="st3-t" onclick="openArtist('${encA(ta[0])}')"><span>Artista del año</span><b>${escapeHtml(ta[0])}</b><small>${ta[1]} reproducciones</small></div>`:''}${tTrack?`<div class="st3-t" onclick="playTrack('${jsq(tTrack.id)}','all')"><span>Canción del año</span><b>${escapeHtml(tTrack.title)}</b><small>${tt[1]} reproducciones</small></div>`:''}</div>`:''}`;
}

async function saveRecent(){ lsSet('celestia:recent', recentPlays); }
async function saveEQState(){ lsSet('miku:eq', eqState); }

/* ============ IMPORTAR ARCHIVOS ============ */
function openImport(){ document.getElementById('overlayImportChoice').classList.add('show'); }
const AUDIO_EXT = /\.(mp3|m4a|m4b|aac|wav|wave|flac|ogg|oga|opus|wma|aiff|aif|alac|3gp|3ga|amr|mid|midi|mka)$/i;
function isAudioFile(f){ return (f.type && f.type.startsWith('audio/')) || AUDIO_EXT.test(f.name); }
async function handleImportedFiles(fileList){
  const all = Array.from(fileList);
  const audioFiles = all.filter(isAudioFile);
  const skipped = all.length - audioFiles.length;
  if(!audioFiles.length){ showToast('No se encontraron archivos de audio'); return; }
  const total = audioFiles.length;
  const progressEl = document.getElementById('importProgress');
  const countEl = document.getElementById('importProgressCount');
  const fileEl = document.getElementById('importProgressFile');
  const titleEl = document.getElementById('importProgressTitle');
  const barEl = document.getElementById('importProgressBar');
  clearTimeout(window.__ipHideTimer);
  progressEl.classList.remove('done');
  titleEl.textContent = 'Importando canciones';
  countEl.textContent = '0 / '+total;
  fileEl.textContent = 'Preparando…';
  barEl.style.width = '0%';
  progressEl.classList.add('show');

  const CONCURRENCY = 3;
  let done = 0, next = 0, lastRender = 0;
  const failedFiles = [];
  const update = (name)=>{
    countEl.textContent = done+' / '+total;
    barEl.style.width = Math.round((done/total)*100)+'%';
    if(name) fileEl.textContent = name;
  };
  async function worker(){
    while(next < total){
      const f = audioFiles[next++];
      fileEl.textContent = f.name.replace(/\.[^/.]+$/,'');
      try{
        const r = await addTrackFromFile(f);
        if(r && r.ok===false) failedFiles.push(r.name || f.name);
      }catch(e){ failedFiles.push(f.name); } // un archivo dañado no detiene el resto
      done++;
      update();
      const now = Date.now();
      if(now - lastRender > 900){ lastRender = now; renderSoft(); } // refresco liviano mientras se importa
      await new Promise(r=>setTimeout(r,0)); // deja respirar a la interfaz para que la barra se vea avanzar
    }
  }
  await Promise.all(Array.from({length:Math.min(CONCURRENCY,total)}, worker));

  update('');
  progressEl.classList.add('done');
  const ok = total - failedFiles.length;
  titleEl.textContent = failedFiles.length? 'Importación incompleta' : 'Importación completa';
  fileEl.textContent = ok+' canción(es) lista(s)'+(skipped? ' · '+skipped+' archivo(s) omitidos':'')+(failedFiles.length? ' · '+failedFiles.length+' no se pudieron guardar':'');
  if(failedFiles.length){
    showToast(failedFiles.length===1
      ? `No se pudo guardar "${failedFiles[0]}" — vuelve a intentar importarla`
      : `${failedFiles.length} canciones no se guardaron — vuelve a intentarlo, o revisa el espacio libre del dispositivo`);
  }
  renderSoft();
  await new Promise(r=>setTimeout(r,700));
  const art = await fetchMissingArt(true); // busca carátulas y fotos de artistas de lo recién importado
  if(!art || !art.total){
    window.__ipHideTimer = setTimeout(()=>progressEl.classList.remove('show'), 1200);
    if(art && art.offline) showToast('Sin internet: las imágenes se buscarán cuando te conectes');
  }
  await new Promise(r=>setTimeout(r,700));
  await fetchMissingLyrics(true); // luego busca la letra sincronizada de lo recién importado
  try{ const n = idCandidates().length; if(n) setTimeout(()=>showToast(n+' canción(es) con datos dudosos: Ajustes → Identificar canciones'), 2400); }catch(e){}
}
document.getElementById('fileInput').addEventListener('change', (e)=>{ handleImportedFiles(e.target.files); e.target.value=''; });
document.getElementById('folderInput').addEventListener('change', (e)=>{ handleImportedFiles(e.target.files); e.target.value=''; });


