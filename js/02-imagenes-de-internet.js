/* ============ IMÁGENES DESDE INTERNET (carátulas y fotos de artistas) ============ */
function artOnlineEnabled(){ return lsGet('celestia:art-online', true) !== false; }
function artNorm(x){
  return (x||'').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'')
    .replace(/\(.*?\)|\[.*?\]/g,' ').replace(/&/g,' and ').replace(/[^a-z0-9]+/g,' ').trim();
}
function isGenericAlbum(n, artist){
  n = String(n||'').trim();
  if(!n || isUnknownName(n)) return true;
  if(artist && akey(n)===akey(artist)) return true; // álbum = nombre del canal/artista: no dice nada
  if(typeof ID_SITE!=='undefined' && ID_SITE.test(n)) return true;
  return /(grandes?\s+[eé]xitos|greatest\s+hits|best\s+of|the\s+best|lo\s+mejor|[eé]xitos|\bhits\b|essentials?|collection|colecci[oó]n|recopilaci[oó]n|compilation|singles?|sencillos?|\bmix\b|playlist|top\s*\d+|various|varios|ultimate|anthology|antolog[ií]a|\d+\s+a[nñ]os|\bvol\.?\s*\d*\b)/i.test(n);
}
async function songCoverLookup(t){
  const artist = artistDisplayName(t.artist);
  let title = String(t.title||'').replace(/\s*[\(\[]\s*(?:official|oficial|lyrics?|letra|video|v[ií]deo|audio|visuali[sz]er|hd|4k|hq|mv|explicit)[^\)\]]*[\)\]]/gi,' ').replace(/\s+/g,' ').trim();
  const variants = [title]; const sp = title.replace(/\s*[\(\[].*?[\)\]]/g,' ').replace(/\s+/g,' ').trim(); if(sp && sp!==title) variants.push(sp);
  let anyOk = false;
  for(const tv of variants){
    for(const src of [deezerCover, itunesCover]){
      const r = await src(artist, '', tv);
      if(!r.ok) continue; anyOk = true;
      if(r.url) return {ok:true, url:r.url};
    }
  }
  return {ok:anyOk, url:null};
}
function artLike(a,b){
  a = artNorm(a); b = artNorm(b);
  if(!a || !b) return false;
  if(a===b) return true;
  const short = a.length<b.length? a : b;
  if(short.length<3) return false;
  return a.includes(b) || b.includes(a);
}
function isUnknownName(x){ return !x || /desconocid/i.test(x); }
let __dzNext = 0;
async function __dzSlot(){ const now = Date.now(); const at = Math.max(now, __dzNext); __dzNext = at + 260; if(at>now) await new Promise(r=>setTimeout(r, at-now)); } // Deezer limita ~50 consultas / 5 s
async function jsonp(url, timeout){
  const isDz = /api\.deezer\.com/.test(url);
  for(let n=0; n<2; n++){
    if(isDz) await __dzSlot();
    let d = await jsonp1(url, timeout);
    if(d && d.error && isDz && n===0){ await new Promise(r=>setTimeout(r, 1200)); continue; } // límite de consultas: espera y reintenta
    return d;
  }
  return null;
}
async function jsonp1(url, timeout){
  // en la app se usa la conexión nativa (sin CORS, más estable que el truco de <script>)
  try{
    const http = (typeof NATIVE!=='undefined' && NATIVE) ? capPlug('CapacitorHttp') : null;
    if(http){
      const u = url.replace(/([?&])output=jsonp&?/,'$1').replace(/[?&]$/,'');
      const r = await http.get({url:u, headers:{'Accept':'application/json'}, connectTimeout:12000, readTimeout:12000});
      if(r && r.status===200 && r.data!=null){ try{ return (typeof r.data==='string') ? JSON.parse(r.data) : r.data; }catch(e){} }
    }
  }catch(e){}
  return jsonpScript(url, timeout);
}
function jsonpScript(url, timeout){
  return new Promise((resolve)=>{
    const cb = '__jp'+Math.random().toString(36).slice(2);
    const sc = document.createElement('script');
    let finished = false;
    const done = (v)=>{ if(finished) return; finished = true; clearTimeout(tm); try{ delete window[cb]; }catch(e){ window[cb]=undefined; } sc.remove(); resolve(v); };
    const tm = setTimeout(()=>done(null), timeout||9000);
    window[cb] = (d)=>done(d);
    sc.onerror = ()=>done(null);
    sc.src = url + (url.includes('?')?'&':'?') + 'callback=' + cb;
    document.head.appendChild(sc);
  });
}
async function deezerCover(artist, album, title){
  const q = title ? `artist:"${artist}" track:"${title}"` : `artist:"${artist}" album:"${album}"`;
  const d = await jsonp('https://api.deezer.com/search'+(title?'':'/album')+'?output=jsonp&limit=8&q='+encodeURIComponent(q));
  if(!d || !Array.isArray(d.data)) return {ok:false};
  const hit = d.data.find(r=> artLike(r.artist && r.artist.name, artist) && artLike(r.title, title||album));
  const alb = hit && (title? hit.album : hit);
  let url = alb && (alb.cover_xl || alb.cover_big) || null;
  if(url && url.includes('/cover//')) url = null; // Deezer devuelve una imagen vacía cuando no tiene carátula
  return {ok:true, url};
}
async function itunesCover(artist, album, title){
  const q = artist+' '+(title||album);
  const d = await jsonp('https://itunes.apple.com/search?media=music&limit=8&entity='+(title?'song':'album')+'&term='+encodeURIComponent(q));
  if(!d || !Array.isArray(d.results)) return {ok:false};
  const hit = d.results.find(r=> artLike(r.artistName, artist) && artLike(title? r.trackName : r.collectionName, title||album));
  const url = hit && hit.artworkUrl100 ? hit.artworkUrl100.replace(/\d+x\d+bb/,'600x600bb') : null;
  return {ok:true, url};
}
async function deezerArtistImage(name){
  const d = await jsonp('https://api.deezer.com/search/artist?output=jsonp&limit=5&q='+encodeURIComponent(name));
  if(!d || !Array.isArray(d.data)) return {ok:false};
  const hit = d.data.find(r=> artNorm(r.name)===artNorm(name));
  let url = hit && (hit.picture_xl || hit.picture_big) || null;
  if(url && url.includes('/artist//')) url = null;
  return {ok:true, url};
}
async function fetchImageAsDataURI(url, max){
  try{
    const ctrl = new AbortController();
    const tm = setTimeout(()=>ctrl.abort(), 12000);
    const r = await fetch(url, {signal: ctrl.signal});
    clearTimeout(tm);
    if(!r.ok) return null;
    const blob = await r.blob();
    if(!blob.type.startsWith('image/')) return null;
    const bmp = await createImageBitmap(blob);
    const sc = Math.min(1, max/Math.max(bmp.width,bmp.height));
    const c = document.createElement('canvas');
    c.width = Math.max(1,Math.round(bmp.width*sc)); c.height = Math.max(1,Math.round(bmp.height*sc));
    c.getContext('2d').drawImage(bmp,0,0,c.width,c.height);
    return c.toDataURL('image/jpeg',0.85);
  }catch(e){ return null; } // si el servidor no permite descargar la imagen, usamos su enlace directo como respaldo
}
async function applyCover(list, url){
  const dataURI = await fetchImageAsDataURI(url, 600);
  const stored = dataURI || url;
  list.forEach(t=>{
    if(t.cover) return;
    t.cover = dataURI ? dataURItoBlobURL(dataURI) : url;
    idbUpdateTrackFields(t.id, {cover: stored});
  });
}
async function applyAlbumCover(list, url){
  const dataURI = await fetchImageAsDataURI(url, 600);
  const stored = dataURI || url;
  const shown = dataURI ? dataURItoBlobURL(dataURI) : url;
  // a diferencia de applyCover, aquí SÍ se reemplaza una portada que ya tuviera la canción
  // (normalmente la miniatura del propio archivo, que muchas veces es solo de una canción o de un video)
  list.forEach(t=>{ t.cover = shown; idbUpdateTrackFields(t.id, {cover: stored}); });
}
function albumAutoDoneSet(){ return lsGet('celestia:album-autodone', {}); }
function isAlbumAutoDone(key){ return !!albumAutoDoneSet()[key]; }
function markAlbumAutoDone(key){ const m = albumAutoDoneSet(); m[key] = true; lsSet('celestia:album-autodone', m); }
async function applyArtistImage(name, url){
  const key = akey(name);
  if(artistManual[key]) return; // la foto elegida a mano manda
  const dataURI = await fetchImageAsDataURI(url, 500);
  if(artistManual[key]) return;
  const stored = dataURI || url;
  artistImages[key] = dataURI ? dataURItoBlobURL(dataURI) : url;
  idbPutArt(key, stored, false);
  refreshPlayerArtist(name);
}
function albumKeyOf(artist,album){ return (album||'').trim().toLowerCase()+'|||'+akey(artist); }
function albumManualSet(){ return lsGet('celestia:album-manual', {}); }
function isAlbumManual(artist,album){ return !!albumManualSet()[albumKeyOf(artist,album)]; }
function pickAlbumImage(idx){
  window.__pickAlbumIdx = idx;
  const inp = document.getElementById('albumImgInput'); inp.value=''; inp.click();
}
document.getElementById('albumImgInput').addEventListener('change', async (e)=>{
  const f = e.target.files && e.target.files[0];
  if(f && window.__pickAlbumIdx!=null) await setAlbumImageManual(window.__pickAlbumIdx, f);
});
async function setAlbumImageManual(idx, file){
  const al = getAlbums()[idx]; if(!al) return;
  let dataURI;
  try{
    const bmp = await createImageBitmap(file);
    const sc = Math.min(1, 700/Math.max(bmp.width,bmp.height));
    const c = document.createElement('canvas');
    c.width = Math.max(1,Math.round(bmp.width*sc)); c.height = Math.max(1,Math.round(bmp.height*sc));
    c.getContext('2d').drawImage(bmp,0,0,c.width,c.height);
    dataURI = c.toDataURL('image/jpeg',0.88);
  }catch(e){ showToast('No se pudo leer esa imagen'); return; }
  const blobUrl = dataURItoBlobURL(dataURI);
  al.tracks.forEach(t=>{ t.cover = blobUrl; idbUpdateTrackFields(t.id, {cover: dataURI}); });
  const man = albumManualSet(); man[albumKeyOf(al.artist,al.album)] = true; lsSet('celestia:album-manual', man);
  markAlbumAutoDone('al|'+artNorm(al.artist)+'|'+artNorm(al.album));
  renderSoft();
  if(currentTrack && akey(currentTrack.artist)===akey(al.artist) && (currentTrack.album||'').trim().toLowerCase()===al.album.trim().toLowerCase()) updatePlayerUI();
  showToast('Portada de '+al.album+' actualizada');
}
function pickPlaylistCover(id){
  window.__pickPlaylistId = id;
  const inp = document.getElementById('playlistImgInput'); inp.value=''; inp.click();
}
document.getElementById('playlistImgInput').addEventListener('change', async (e)=>{
  const f = e.target.files && e.target.files[0];
  if(f && window.__pickPlaylistId!=null) await setPlaylistCoverManual(window.__pickPlaylistId, f);
});
async function setPlaylistCoverManual(id, file){
  const p = playlists.find(pl=>pl.id===id); if(!p) return;
  let dataURI;
  try{
    const bmp = await createImageBitmap(file);
    const sc = Math.min(1, 512/Math.max(bmp.width,bmp.height));
    const c = document.createElement('canvas');
    c.width = Math.max(1,Math.round(bmp.width*sc)); c.height = Math.max(1,Math.round(bmp.height*sc));
    c.getContext('2d').drawImage(bmp,0,0,c.width,c.height);
    dataURI = c.toDataURL('image/jpeg',0.85);
  }catch(e){ showToast('No se pudo leer esa imagen'); return; }
  p.cover = dataURI;
  await savePlaylists();
  renderSoft();
  showToast('Portada de la playlist actualizada');
}
async function resetPlaylistCover(id){
  const p = playlists.find(pl=>pl.id===id); if(!p) return;
  p.cover = null;
  await savePlaylists();
  renderSoft();
  showToast('Portada restablecida');
}
async function resetAlbumImage(idx){
  const al = getAlbums()[idx]; if(!al) return;
  const albumKey = 'al|'+artNorm(al.artist)+'|'+artNorm(al.album);
  const man = albumManualSet(); delete man[albumKeyOf(al.artist,al.album)]; lsSet('celestia:album-manual', man);
  const done = albumAutoDoneSet(); delete done[albumKey]; lsSet('celestia:album-autodone', done);
  al.tracks.forEach(t=>{ t.cover = null; idbUpdateTrackFields(t.id, {cover: null}); });
  const miss = lsGet('celestia:art-miss', {}); delete miss[albumKey]; lsSet('celestia:art-miss', miss);
  renderSoft();
  if(currentTrack && akey(currentTrack.artist)===akey(al.artist) && (currentTrack.album||'').trim().toLowerCase()===al.album.trim().toLowerCase()) updatePlayerUI();
  if(artOnlineEnabled() && netAllowed()){ showToast('Buscando la portada automática…'); fetchMissingArt(true); }
  else showToast('Portada manual quitada');
}
function refreshPlayerArtist(name){
  if(currentTrack && akey(currentTrack.artist)===akey(name) && document.getElementById('playerArtistSection')) renderPlayerArtistSection();
}
/* ----- foto de artista elegida por el usuario ----- */
function pickArtistImage(name){
  window.__pickArtist = name;
  const inp = document.getElementById('artistImgInput'); inp.value = ''; inp.click();
}
document.getElementById('artistImgInput').addEventListener('change', async (e)=>{
  const f = e.target.files && e.target.files[0];
  const name = window.__pickArtist;
  if(f && name) await setArtistImageManual(name, f);
});
async function setArtistImageManual(name, file){
  let dataURI;
  try{
    const bmp = await createImageBitmap(file);
    const sc = Math.min(1, 700/Math.max(bmp.width,bmp.height));
    const c = document.createElement('canvas');
    c.width = Math.max(1,Math.round(bmp.width*sc)); c.height = Math.max(1,Math.round(bmp.height*sc));
    c.getContext('2d').drawImage(bmp,0,0,c.width,c.height);
    dataURI = c.toDataURL('image/jpeg',0.88);
  }catch(e){ showToast('No se pudo leer esa imagen'); return; }
  const key = akey(name);
  artistImages[key] = dataURItoBlobURL(dataURI);
  artistManual[key] = true;
  idbPutArt(key, dataURI, true);
  renderSoft(); refreshPlayerArtist(name);
  showToast('Foto de '+name+' actualizada');
}
async function resetArtistImage(name){
  const key = akey(name);
  delete artistImages[key]; delete artistManual[key];
  idbDeleteArt(key);
  const miss = lsGet('celestia:art-miss', {}); delete miss['ar|'+artNorm(name)]; lsSet('celestia:art-miss', miss);
  renderSoft(); refreshPlayerArtist(name);
  if(artOnlineEnabled() && netAllowed()){ showToast('Buscando la foto automática…'); fetchMissingArt(true); }
  else showToast('Foto manual quitada');
}
function artistImgSrc(a){
  const u = artistImages[akey(a)];
  if(u) return u;
  const t = bestCoverTrack(getArtistTracks(a));
  return t && t.cover ? t.cover : null;
}
function artistFullImg(a){
  const src = artistImgSrc(a);
  if(!src) return trackArt(bestCoverTrack(getArtistTracks(a)),300);
  return `<img class="bg" src="${src}"><img class="fg" src="${src}">`; // foto completa, con su propio desenfoque de fondo
}
function artistArt(a,size,lazy,at){
  const u = artistImages[akey(a)];
  if(u) return `<img src="${u}"${lazy?' loading="lazy" decoding="async"':''}>`;
  return trackArt(bestCoverTrack(at || getArtistTracks(a)), size, lazy);
}
// canciones agrupadas por artista en una sola pasada (antes se recorría toda la biblioteca una vez por cada artista)
function artistGroups(){
  const m = new Map();
  musicTracks().forEach(t=>{ const k = akey(t.artist); if(!k) return; let g = m.get(k); if(!g){ g = []; m.set(k,g); } g.push(t); });
  return m;
}

let artRunning = false;
async function fetchMissingArt(showCard){
  if(artRunning || !artOnlineEnabled()) return null;
  if(lsGet('celestia:art-miss-v', 0) < 2){ lsSet('celestia:art-miss', {}); lsSet('celestia:art-miss-v', 2); } // una vez: reintenta lo que antes no se encontró (ahora también se busca por canción)
  if(!netAllowed()) return {offline:true, total:0};
  const miss = lsGet('celestia:art-miss', {});
  const now = Date.now(), COOL = 7*24*3600*1000;
  const jobs = [];
  const groups = {};
  // canciones sueltas sin álbum conocido: solo se buscan mientras no tengan ya alguna miniatura
  musicTracks().forEach(t=>{
    if(t.cover || isUnknownName(t.artist) || !isGenericAlbum(t.album, t.artist)) return;
    const key = 'so|'+artNorm(t.artist)+'|'+artNorm(t.title);
    if(!groups[key]) groups[key] = {key, unknownAlbum:true, artist:artistDisplayName(t.artist), album:'', title:t.title, tracks:[]};
    groups[key].tracks.push(t);
  });
  // álbumes con nombre conocido: se buscan siempre, aunque los archivos ya traigan una miniatura
  // propia (a menudo de una sola canción, o de un video), porque lo que queremos es la portada
  // oficial del álbum — igual que con la foto de los artistas. Una vez encontrada, no se repite.
  getAlbums().forEach(al=>{
    if(isUnknownName(al.artist) || isGenericAlbum(al.album, al.artist)) return; // álbumes genéricos ("Grandes éxitos"…) se buscan por canción
    const key = 'al|'+artNorm(al.artist)+'|'+artNorm(al.album);
    if(isAlbumManual(al.artist, al.album) || isAlbumAutoDone(key)) return;
    groups[key] = {key, unknownAlbum:false, artist:al.artist, album:al.album, title:null, tracks: al.tracks};
  });
  Object.values(groups).forEach(g=>{ if(!(miss[g.key] && now-miss[g.key]<COOL)) jobs.push({type:'cover', g, label:g.unknownAlbum? g.title : g.album}); });
  getArtists().forEach(a=>{
    const key = 'ar|'+artNorm(a);
    if(isUnknownName(a) || artistImages[akey(a)]) return;
    if(miss[key] && now-miss[key]<COOL) return;
    jobs.push({type:'artist', a, key, label:a});
  });
  const total = jobs.length;
  if(!total) return {covers:0, artists:0, total:0};

  artRunning = true;
  const progressEl = document.getElementById('importProgress');
  const titleEl = document.getElementById('importProgressTitle');
  const countEl = document.getElementById('importProgressCount');
  const fileEl = document.getElementById('importProgressFile');
  const barEl = document.getElementById('importProgressBar');
  if(showCard){
    clearTimeout(window.__ipHideTimer);
    progressEl.classList.remove('done');
    titleEl.textContent = 'Buscando imágenes en internet';
    countEl.textContent = '0 / '+total;
    fileEl.textContent = 'Carátulas y fotos de artistas…';
    barEl.style.width = '0%';
    progressEl.classList.add('show');
  }
  const stats = {covers:0, artists:0, total};
  let done = 0, next = 0, consecFail = 0, aborted = false, lastRender = 0, dirty = false;
  async function runJob(j){
    if(j.type==='cover'){
      const g = j.g;
      const title = g.unknownAlbum ? g.title : null;
      let url = null, anyOk = false, allOk = true;
      for(const src of [deezerCover, itunesCover]){
        const r = await src(g.artist, g.album, title);
        if(!r.ok){ allOk = false; continue; }
        anyOk = true;
        if(r.url){ url = r.url; break; }
      }
      if(url){
        if(g.unknownAlbum) await applyCover(g.tracks, url);
        else { await applyAlbumCover(g.tracks, url); markAlbumAutoDone(g.key); }
        stats.covers++; dirty = true;
      } else if(anyOk && allOk){
        // el álbum no apareció (nombre raro o equivocado): se busca la portada de cada canción por su título y artista
        let got = 0;
        if(!g.unknownAlbum){
          for(const t of g.tracks){
            if(t.cover) continue;
            let sr = null; try{ sr = await songCoverLookup(t); }catch(e){}
            if(sr && sr.url){ await applyCover([t], sr.url); got++; }
          }
        }
        if(got){ stats.covers += got; dirty = true; markAlbumAutoDone(g.key); }
        else miss[g.key] = Date.now();
      }
      return anyOk;
    }
    const r = await deezerArtistImage(j.a);
    if(r.url){ await applyArtistImage(j.a, r.url); stats.artists++; dirty = true; }
    else if(r.ok) miss[j.key] = Date.now();
    return r.ok;
  }
  async function worker(){
    while(next < total && !aborted){
      const j = jobs[next++];
      if(showCard) fileEl.textContent = j.label;
      let ok = false;
      try{ ok = await runJob(j); }catch(e){}
      consecFail = ok ? 0 : consecFail+1;
      if(consecFail >= 6){ aborted = true; break; } // sin conexión real o servicio bloqueado: paramos en vez de esperar cada búsqueda
      done++;
      if(showCard){ countEl.textContent = done+' / '+total; barEl.style.width = Math.round(done/total*100)+'%'; }
      if(dirty && Date.now()-lastRender > 1200){ lastRender = Date.now(); dirty = false; renderSoft(); }
      await new Promise(r=>setTimeout(r,120)); // no saturamos los servicios gratuitos
    }
  }
  await Promise.all([worker(), worker()]);
  lsSet('celestia:art-miss', miss);
  artRunning = false;
  stats.aborted = aborted;
  if(dirty) renderSoft();
  if(showCard){
    progressEl.classList.add('done');
    const none = !stats.covers && !stats.artists;
    titleEl.textContent = aborted ? 'No se pudo conectar' : (none ? 'Sin imágenes nuevas' : 'Imágenes listas');
    fileEl.textContent = aborted ? 'Se reintentará cuando haya conexión' : (none ? 'No se encontró nada nuevo por ahora' : (stats.covers+' carátula(s) · '+stats.artists+' foto(s) de artista'));
    barEl.style.width = aborted ? barEl.style.width : '100%';
    window.__ipHideTimer = setTimeout(()=>progressEl.classList.remove('show'), 2200);
  }
  return stats;
}
window.addEventListener('online', ()=>{ setTimeout(()=>fetchMissingArt(true), 800); setTimeout(()=>fetchMissingLyrics(true), 1600); });
function toggleArtOnline(){
  lsSet('celestia:art-online', !artOnlineEnabled());
  render();
  if(artOnlineEnabled()) fetchMissingArt(true);
}
async function manualArtSearch(){
  if(!artOnlineEnabled()){ showToast('Activa primero "Imágenes desde internet"'); return; }
  if(!netAllowed()){ showToast(isOfflineMode()?'Modo offline activado':(isDataSaver()?'Ahorro de datos: solo con Wi‑Fi':'Sin conexión a internet')); return; }
  lsSet('celestia:art-miss', {}); // reintentamos también lo que antes no se encontró
  const r = await fetchMissingArt(true);
  if(r && !r.total) showToast('Todo tiene imagen o no hay nada que buscar');
}


