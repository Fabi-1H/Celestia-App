/* ============ SIN PARPADEO AL REDIBUJAR + CONTINUIDAD DE LOS BOTONES ============ */
(function(){
  // si el HTML nuevo es idéntico al que ya está en pantalla, no se toca nada (cero parpadeo)
  const main = document.getElementById('main');
  const d = Object.getOwnPropertyDescriptor(Element.prototype, 'innerHTML');
  Object.defineProperty(main, 'innerHTML', {
    configurable:true,
    get(){ return d.get.call(this); },
    set(v){
      if(this.__lastHTML === v && this.childElementCount > 0 && activeTab!=='search') return;
      this.__lastHTML = v;
      d.set.call(this, v);
    }
  });
})();
let __press = null;
const __STATE_CLS = new Set(['active','on','playing','pop','settle','out','liked','top','today']);
function baseCls(c){ return String(c||'').split(/\s+/).filter(x=>x && !__STATE_CLS.has(x)).join(' '); }
document.addEventListener('click', (e)=>{
  const main = document.getElementById('main');
  const el = e.target.closest ? e.target.closest('button,[onclick]') : null;
  if(!el || !main.contains(el)){ __press = null; return; }
  const par = el.parentElement;
  const sw = el.classList.contains('switch') ? el : el.querySelector('.switch');
  __press = {
    el, on: el.getAttribute('onclick')||'', cls: baseCls(el.className), txt: (el.textContent||'').trim().slice(0,40),
    swOn: sw ? sw.classList.contains('on') : null,
    sib: par ? [...par.children].map(c=>c.className) : [],
    t: Date.now()
  };
}, true);
function settleUI(){
  const p = __press;
  if(!p || Date.now()-p.t > 800 || window.__lastRenderNavigated) return;
  if(p.el.isConnected) return; // sigue vivo: su transición de CSS ya lo anima
  const main = document.getElementById('main');
  const cands = [...main.querySelectorAll('button,[onclick]')].filter(c=>(c.getAttribute('onclick')||'')===p.on && baseCls(c.className)===p.cls);
  if(!cands.length) return;
  const c = cands.find(x=>(x.textContent||'').trim().slice(0,40)===p.txt) || cands[0];
  if(c.closest('.pill-seg')){ __press = null; return; } // las píldoras con indicador deslizante ya se animaron solas
  // 1) los hermanos que cambiaron de estado (pestañas, chips...) se animan desde su estado anterior
  const par = c.parentElement;
  const morph = [];
  if(par && par.children.length===p.sib.length){
    [...par.children].forEach((k,i)=>{ if(k.className!==p.sib[i]) morph.push([k, k.className, p.sib[i]]); });
  }
  // 2) interruptores: el círculo se desliza
  const sw = c.classList.contains('switch') ? c : c.querySelector('.switch');
  const swNow = sw ? sw.classList.contains('on') : null;
  if(sw && p.swOn!==null && swNow!==p.swOn) morph.push([sw, sw.className, p.swOn ? 'switch on' : 'switch']);
  if(morph.length){
    morph.forEach(([k,to,from])=>{ k.className = from; });
    void main.offsetWidth;
    requestAnimationFrame(()=>requestAnimationFrame(()=>{ morph.forEach(([k,to])=>{ k.className = to; }); }));
  }
  // 3) el propio botón asienta
  c.classList.add('settle');
  c.addEventListener('animationend', ()=>c.classList.remove('settle'), {once:true});
  __press = null;
}

/* ============ MODOS: offline · sesión privada · ahorro de datos ============ */
function isOfflineMode(){ return lsGet('celestia:offline', false)===true; }
function isPrivateSession(){ return lsGet('celestia:private', false)===true; }
function isDataSaver(){ return lsGet('celestia:datasaver', false)===true; }
function netAllowed(){
  if(isOfflineMode() || (!NATIVE && !navigator.onLine)) return false; // en la app de Android navigator.onLine miente a veces
  if(isDataSaver()){ const c = navigator.connection; if(c && c.type && !['wifi','ethernet'].includes(c.type)) return false; }
  return true;
}
// Para letras usamos esta variante SIN navigator.onLine: en el WebView de Android (Capacitor)
// navigator.onLine puede reportar "sin conexión" aunque sí haya internet, y eso hacía que la
// búsqueda automática de letras nunca se intentara (mientras que el botón manual, que no
// consulta navigator.onLine, sí funcionaba). Si en verdad no hay conexión, fetchLyricsFor ya
// falla sola de forma controlada (try/catch) y el lote se corta solo tras varios fallos seguidos.
function netAllowedForLyrics(){
  if(isOfflineMode()) return false;
  if(isDataSaver()){ const c = navigator.connection; if(c && c.type && !['wifi','ethernet'].includes(c.type)) return false; }
  return true;
}
function toggleMode(key, msgOn, msgOff){
  const on = !lsGet(key,false);
  lsSet(key, on);
  render();
  showToast(on ? msgOn : msgOff);
  if(!on && key!=='celestia:private') fetchMissingArt(true);
}
function syncTabsBar(){
  document.querySelectorAll('#tabsBar .tab').forEach(t=>t.classList.toggle('active', t.dataset.tab===activeTab));
  const seg = document.getElementById('tabSeg');
  if(!seg) return;
  const wasOpen = seg.classList.contains('open');
  const isOpen = activeTab==='songs' || activeTab==='following';
  // "Siguiendo" sale y vuelve a esconderse con animación: el ancho se anima desde/hacia su tamaño real
  // (antes iba desde/hacia un máximo de 130px, así que al cerrar los primeros instantes no se veía nada)
  const fol = seg.querySelector('.tab-follow');
  if(fol && wasOpen!==isOpen){
    const inner = fol.querySelector('.tf-inner');
    clearTimeout(fol.__clr);
    if(isOpen){
      fol.style.maxWidth = '0px';
      void fol.offsetWidth;
      fol.style.maxWidth = ((inner? inner.scrollWidth : 90)+32)+'px';
    } else {
      fol.style.maxWidth = fol.offsetWidth+'px';
      void fol.offsetWidth;
      fol.style.maxWidth = '0px';
    }
    fol.__clr = setTimeout(()=>{ fol.style.maxWidth = ''; }, 700);
  }
  seg.classList.toggle('open', isOpen);
  // si no cabe todo, la fila se desliza sola con la animación para dejar a la vista lo que se abre/cierra
  if(wasOpen!==isOpen){
    const bar = document.getElementById('tabsBar'); const t0 = performance.now();
    cancelAnimationFrame(window.__tabScrollRaf);
    const step = (now)=>{
      if(!bar) return;
      if(!isOpen) bar.scrollLeft = 0; /* al abrir, Inicio se queda fijo y Podcast se corre a la derecha */
      if(now - t0 < 750) window.__tabScrollRaf = requestAnimationFrame(step);
    };
    window.__tabScrollRaf = requestAnimationFrame(step);
  }
  document.querySelectorAll('#tabSeg .tab-seg-btn').forEach(b=>b.classList.toggle('active', b.dataset.tab===activeTab));
  // la primera vez (o si la sección estaba cerrada) la píldora se coloca sin animar, para que no "viaje" desde cero
  positionTabThumb(!wasOpen && isOpen ? false : (wasOpen!==isOpen));
}
function positionTabThumb(skipAnim){
  const seg = document.getElementById('tabSeg'), thumb = document.getElementById('tabSegThumb');
  if(!seg || !thumb) return;
  const go = ()=>{
    const active = seg.querySelector('.tab-seg-btn.active');
    if(!active){ thumb.style.opacity = '0'; return; } // al cerrarse la sección, la píldora se desvanece en su sitio en vez de saltar
    const target = active;
    if(!target) return;
    if(skipAnim){ thumb.style.transition = 'none'; }
    thumb.style.left = target.offsetLeft+'px';
    thumb.style.width = target.offsetWidth+'px';
    thumb.style.opacity = active ? '1' : '0'; // solo se ve cuando Canciones o Siguiendo es lo que estás viendo
    if(skipAnim){ void thumb.offsetWidth; thumb.style.transition = ''; }
  };
  requestAnimationFrame(go);
}
window.addEventListener('resize', ()=>positionTabThumb(true));

/* ============ SIGUIENDO ============ */
function followingList(){ return lsGet('celestia:following', []); }
function followingTracks(){
  const set = new Set(followingList().map(akey));
  return musicTracks().filter(t=>set.has(akey(t.artist))).sort((a,b)=>(b.addedAt||0)-(a.addedAt||0));
}
function renderFollowing(main){
  if(musicTracks().length===0){
    main.innerHTML = emptyState(noteIcon,'Tu biblioteca está vacía','Importa canciones para poder elegir a los artistas que sigues.','Importar música');
    return;
  }
  const fol = followingList().filter(n=>getArtistTracks(n).length);
  const animate = !window.__softNow;
  if(!fol.length){
    const totals = artistPlayTotals();
    const sample = getArtists().filter(a=>!isUnknownName(a)).sort((a,b)=>(totals[akey(b)]||0)-(totals[akey(a)]||0)).slice(0,5);
    main.innerHTML = `<div class="section-title" style="margin-top:14px;">Lo más reciente de tus artistas</div>
      <div class="fol-card">
        <div class="fol-avs">${sample.map((a,i)=>`<div class="fol-av ${i===Math.floor(sample.length/2)?'mid':''}">${artistArt(a,60)}</div>`).join('')}</div>
        <div class="fol-t">Elige tus artistas</div>
        <div class="fol-s">Dinos qué artistas te gustan y aquí verás lo más reciente de ellos.</div>
        <button class="btn-pill" onclick="openArtistPicker()">Elegir artistas</button>
      </div>`;
    return;
  }
  const tks = followingTracks().slice(0,30);
  main.innerHTML = `
    <div class="section-title" style="margin-top:14px;">Artistas que sigues<span class="see-all" onclick="openArtistPicker()">Editar</span></div>
    <div class="hgrid">${fol.map(a=>`
      <div class="card artist" onclick="openArtist('${encA(a)}')">
        <div class="art">${artistArt(a,132)}</div>
        <div class="t">${escapeHtml(a)}</div><div class="s">Artista</div>
      </div>`).join('')}</div>
    <div class="section-title">Lo más reciente de tus artistas</div>
    ${tks.map((t,i)=>trackRow(t,{queueExpr:"'following'", animStyle: animate ? `animation:rowEditIn .38s ease both;animation-delay:${Math.min(i*0.04,0.4)}s;` : ''})).join('')}`;
}

/* ============ ELEGIR ARTISTAS ============ */
function openArtistPicker(){
  window.__pickSel = new Set(followingList().map(akey));
  window.__pickNames = {};
  getArtists().forEach(a=>{ window.__pickNames[akey(a)] = a; });
  document.getElementById('pickerSearch').value = '';
  renderPickerGrid();
  document.getElementById('pickerScroll').scrollTop = 0;
  document.getElementById('artistPicker').classList.add('show');
}
function renderPickerGrid(){
  const q = artNorm(document.getElementById('pickerSearch').value);
  const totals = artistPlayTotals();
  const list = getArtists().filter(a=>!isUnknownName(a) && (!q || artNorm(a).includes(q)))
    .sort((a,b)=>(totals[akey(b)]||0)-(totals[akey(a)]||0) || a.localeCompare(b));
  const chk = `<span class="pk-check"><svg width="34" height="34" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg></span>`;
  const __grp = artistGroups();
  updatePickerCount();
  document.getElementById('pickerGrid').innerHTML = list.length
    ? list.map(a=>`<div class="pk-item ${window.__pickSel.has(akey(a))?'sel':''}" onclick="togglePick(this,'${encA(a)}')"><div class="pk-av">${artistArt(a,104,true,__grp.get(akey(a)))}${chk}</div><div class="pk-name">${escapeHtml(a)}</div></div>`).join('')
    : `<div class="spm-empty" style="grid-column:1/-1;text-align:center;">No hay artistas con ese nombre.</div>`;
}
function togglePick(el, enc){
  const k = akey(decodeURIComponent(enc));
  if(window.__pickSel.has(k)) window.__pickSel.delete(k); else window.__pickSel.add(k);
  el.classList.toggle('sel', window.__pickSel.has(k));
  popEl(el.querySelector('.pk-av'));
  updatePickerCount();
}
function updatePickerCount(){ const b = document.querySelector('.picker-done'); if(b){ const n = window.__pickSel ? window.__pickSel.size : 0; b.textContent = n ? 'Listo · '+n : 'Listo'; } }
function closeArtistPicker(save){
  document.getElementById('artistPicker').classList.remove('show');
  document.getElementById('pickerSearch').blur();
  if(!save) return;
  const names = [...window.__pickSel].map(k=>window.__pickNames[k]).filter(Boolean);
  const keep = followingList().filter(n=>!window.__pickNames[akey(n)]); // los que ya no están en la biblioteca se conservan
  lsSet('celestia:following', names.concat(keep));
  if(activeTab==='following' || activeTab==='artistDetail') render();
  showToast(names.length ? 'Sigues a '+names.length+(names.length===1?' artista':' artistas') : 'No sigues a ningún artista');
}

/* ============ MENSAJES (compartir) ============ */
const ICON_COMPOSE = `<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M11 4H5a2 2 0 00-2 2v13a2 2 0 002 2h13a2 2 0 002-2v-6M18.5 2.5a2.1 2.1 0 013 3L12 15l-4 1 1-4z"/></svg>`;
function goToMessages(){ activeTab='messages'; document.getElementById('tabsBar').style.display='none'; render(); }
function msgRowsHTML(){
  const now = currentTrack ? `${currentTrack.title} — ${currentTrack.artist}` : 'No hay nada sonando ahora';
  const ic = (d)=>`<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round">${d}</svg>`;
  return `
    <div class="msg-row" onclick="shareNowPlaying()"><div class="circ">${ic('<path d="M9 18V5l12-2v13M9 9l12-2"/><circle cx="6" cy="18" r="3"/><circle cx="18" cy="16" r="3"/>')}</div><div style="min-width:0;"><div class="t">Compartir lo que suena</div><div class="s" style="white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${escapeHtml(now)}</div></div></div>
    <div class="msg-row" onclick="shareMyWeek()"><div class="circ">${ic('<path d="M4 21V14M4 10V3M12 21v-9M12 8V3M20 21v-5M20 12V3M1 14h6M9 8h6M17 16h6"/>')}</div><div><div class="t">Compartir mi semana</div><div class="s">Tus 5 canciones más escuchadas</div></div></div>`;
}
function renderMessages(main){
  const backBtn = `<button class="stats-back" onclick="activeTab='home';document.getElementById('tabsBar').style.display='';render()"><svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M15 18l-6-6 6-6"/></svg></button>`;
  main.innerHTML = `
    <div class="stats-header big">${backBtn}<div class="stats-title">Mensajes<span class="jp">連絡</span></div><button class="stats-back" onclick="openNewMessage()">${ICON_COMPOSE}</button></div>
    <div style="margin-top:20px;">${msgRowsHTML()}
      <div class="msg-row" onclick="inviteFriends()"><div class="circ"><svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><circle cx="18" cy="5" r="3"/><circle cx="6" cy="12" r="3"/><circle cx="18" cy="19" r="3"/><path d="M8.6 13.5l6.8 4M15.4 6.5l-6.8 4"/></svg></div><div><div class="t">Invitar a un amigo</div><div class="s">Envíale el enlace para que use Celestia</div></div></div>
    </div>`;
}
function openNewMessage(){
  document.getElementById('newMsgBody').innerHTML = msgRowsHTML().replace(/onclick="share/g,'onclick="closeOverlay(\'overlayNewMsg\');share') + `
    <div class="nm-invite">
      <div class="t">Invita a tus amigos a usar Celestia</div>
      <div class="s">Envíales un enlace para que puedan escuchar y compartir música contigo.</div>
      <button class="btn-pill" onclick="closeOverlay('overlayNewMsg');inviteFriends()"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="18" cy="5" r="3"/><circle cx="6" cy="12" r="3"/><circle cx="18" cy="19" r="3"/><path d="M8.6 13.5l6.8 4M15.4 6.5l-6.8 4"/></svg>Invitar</button>
    </div>`;
  document.getElementById('overlayNewMsg').classList.add('show');
}
function shareNowPlaying(){
  if(!currentTrack){ showToast('No hay nada sonando ahora'); return; }
  shareStatsText(`Estoy escuchando "${currentTrack.title}" de ${currentTrack.artist} en Celestia`);
}
function shareMyWeek(){
  const w = historyWeeks[historyWeeks.length-1];
  const list = (w && w.weekKey===isoWeekKey()) ? songPlaysList(w).slice(0,5) : [];
  if(!list.length){ showToast('Aún no tienes reproducciones esta semana'); return; }
  shareStatsText(`Mi semana en Celestia (${compactRange(w)})\n` + list.map((x,i)=>`${i+1}. ${x.t.title} — ${x.t.artist}`).join('\n'));
}

function guessFromFilename(name){
  const clean = name.replace(/\.[^/.]+$/,'');
  const parts = clean.split(' - ');
  if(parts.length>=2) return {artist:parts[0].trim(), title:parts.slice(1).join(' - ').trim()};
  return {artist:'Artista desconocido', title:clean};
}

async function addTrackFromFile(file){
  const id = 't_'+file.name+'_'+file.size;
  if(tracks.some(t=>t.id===id)) return {ok:true, skipped:true}; // ya importada anteriormente

  // Copiamos los bytes del archivo a un Blob propio ANTES de seguir. Algunos selectores
  // de Android ("Archivos", Google Drive, etc., a diferencia de elegir una carpeta) entregan
  // un archivo cuyo acceso puede volverse inválido poco después de cerrarse el selector.
  // Si eso pasa, mejor detectarlo aquí y avisar, en vez de guardar una referencia rota que
  // hace que la canción desaparezca al volver a abrir la app.
  let storageBlob;
  try{
    storageBlob = new Blob([await file.arrayBuffer()], {type: file.type || 'application/octet-stream'});
  }catch(e){
    return {ok:false, name:file.name};
  }
  const url = URL.createObjectURL(storageBlob);
  const base = { id, file:null, name: file.name, url, title:null, artist:null, album:null, cover:null, duration:0, liked:false, lyrics:'', composer:'', isPodcast:false, addedAt: Date.now() };

  return await new Promise((resolve)=>{
    let settled = false;
    const finish = async (tag)=>{
      if(settled) return; settled = true;
      const guess = guessFromFilename(file.name);
      const ov = metaOverrides[file.name] || {};
      base.title = ov.title || (tag && tag.title) || guess.title;
      base.artist = ov.artist || (tag && tag.artist) || guess.artist;
      base.album = ov.album || (tag && tag.album) || 'Álbum desconocido';
      base.lyrics = ov.lyrics || (tag && tag.lyrics) || '';
      base.composer = ov.composer || (tag && tag.composer) || '';
      base.isPodcast = !!ov.isPodcast;
      let coverForStorage = null;
      if(tag && tag.picture){
        try{
          const {data, format} = tag.picture;
          const raw = new Blob([new Uint8Array(data)], {type: format || 'image/jpeg'});
          const r = await coverShrinkBlob(raw); // máx. 640 px: carga y desplazamiento mucho más ligeros
          coverForStorage = await blobToDataURI(r.blob);
          base.cover = URL.createObjectURL(r.blob);
        }catch(e){} // carátula corrupta o demasiado pesada: seguimos sin ella
      }
      // Se confirma en el almacenamiento del dispositivo antes de darla por importada;
      // si falla (o el dispositivo se queda sin espacio), no queda "importada a medias".
      let saved = await idbPutTrack({
        id: base.id, blob: storageBlob, name: base.name, title: base.title, artist: base.artist,
        album: base.album, cover: coverForStorage, lyrics: base.lyrics, composer: base.composer,
        isPodcast: base.isPodcast, liked: base.liked, duration: 0, addedAt: base.addedAt
      });
      if(!saved) saved = await idbPutTrack({ // un solo reintento, por si fue un tropiezo puntual
        id: base.id, blob: storageBlob, name: base.name, title: base.title, artist: base.artist,
        album: base.album, cover: coverForStorage, lyrics: base.lyrics, composer: base.composer,
        isPodcast: base.isPodcast, liked: base.liked, duration: 0, addedAt: base.addedAt
      });
      if(!saved){ resolve({ok:false, name:file.name}); return; }
      tracks.push(base);
      const probe = new Audio();
      probe.preload = 'metadata';
      probe.addEventListener('loadedmetadata', ()=>{
        base.duration = probe.duration || 0;
        idbUpdateTrackFields(base.id, {duration: base.duration});
      }, {once:true});
      probe.src = url;
      resolve({ok:true});
    };

    if(window.jsmediatags){
      // Si la lectura de metadatos se traba (tag corrupto, formato raro, etc.),
      // no dejamos que bloquee el resto de la importación para siempre.
      const timeoutId = setTimeout(()=> { finish(null); }, 20000); // red de seguridad: el límite real está en la cola
      try{
        readTagsQueued(file, {
          onSuccess: (t)=>{
            clearTimeout(timeoutId);
            const tg = t.tags;
            let lyr = '';
            if(tg.lyrics && tg.lyrics.lyrics) lyr = tg.lyrics.lyrics;
            finish({title:tg.title, artist:tg.artist, album:tg.album, picture:tg.picture, lyrics:lyr, composer:tg.composer});
          },
          onError: ()=>{ clearTimeout(timeoutId); finish(null); }
        });
      }catch(e){ clearTimeout(timeoutId); finish(null); }
    } else { finish(null); }
  });
}
let __tagReadQueue = Promise.resolve();
function readTagsQueued(file, callbacks){
  // jsmediatags no está pensado para leer varios archivos EN PARALELO a la vez; hacerlo así puede
  // hacer que una lectura se pierda o nunca llame a onSuccess/onError, dejando esa canción a medias
  // (o directamente cortando ahí la importación de las que faltan). Las ponemos en fila, una por una.
  const run = ()=> new Promise((resolve)=>{
    let finished = false, tm = null;
    const end = (fn, arg)=>{ if(finished) return; finished = true; clearTimeout(tm); try{ fn(arg); }catch(e){} resolve(); };
    // si un archivo hace que jsmediatags no responda nunca, la fila SIGUE con el siguiente
    // en vez de quedarse esperando para siempre (eso hacía que las demás perdieran sus datos)
    tm = setTimeout(()=> end(callbacks.onError, new Error('timeout')), 7000);
    try{
      window.jsmediatags.read(file, { onSuccess: (t)=>end(callbacks.onSuccess, t), onError: (e)=>end(callbacks.onError, e) });
    }catch(e){ end(callbacks.onError, e); }
  });
  const p = __tagReadQueue.then(run, run);
  __tagReadQueue = p;
  return p;
}

