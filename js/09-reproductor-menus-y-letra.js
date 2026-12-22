/* ===== barritas animadas (anillo del mini y barras del reproductor): un solo canvas en vez de decenas de elementos animados ===== */
const TickFX = { ring:null, bars:null, running:false, reduce:false };
try{ TickFX.reduce = !!(window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches); }catch(e){}
function tickScale(now, du, d){ const p = (((now/1000 - d)/du) % 1 + 1) % 1; const h = p<.5 ? p*2 : 2-p*2; return 1 - .62*(h*h*(3-2*h)); }
function initTickFX(){
  try{
    const svg = document.getElementById('miniTicks');
    if(svg && svg.tagName.toLowerCase()==='svg'){
      const items = [...svg.querySelectorAll('g')].map(g=>{ const l=g.querySelector('line'); const m=(g.getAttribute('transform')||'').match(/rotate\(([-\d.]+)/);
        return {a:(m?parseFloat(m[1]):0)*Math.PI/180, y1:+l.getAttribute('y1'), y2:+l.getAttribute('y2'), du:parseFloat(l.style.getPropertyValue('--du'))||1.2, d:parseFloat(l.style.getPropertyValue('--d'))||0}; });
      const cv = document.createElement('canvas'); cv.className='ring-svg'; cv.id='miniTicks'; cv.setAttribute('aria-hidden','true');
      svg.replaceWith(cv); TickFX.ring = {cv, items};
    }
    const bs = document.querySelector('#player svg.p-bars');
    if(bs){
      const items = [...bs.querySelectorAll('line')].map(l=>({x:+l.getAttribute('x1'), y1:+l.getAttribute('y1'), y2:+l.getAttribute('y2'), du:parseFloat(l.style.getPropertyValue('--du'))||1.2, d:parseFloat(l.style.getPropertyValue('--d'))||0}));
      const cv = document.createElement('canvas'); cv.className='p-bars'; cv.setAttribute('aria-hidden','true');
      bs.replaceWith(cv); TickFX.bars = {cv, items};
    }
  }catch(e){}
  kickTicks();
}
function tickCtx(cv){
  const w = cv.clientWidth, h = cv.clientHeight; if(!w || !h) return null;
  const dpr = Math.min(window.devicePixelRatio||1, 3);
  if(cv.width !== Math.round(w*dpr) || cv.height !== Math.round(h*dpr)){ cv.width = Math.round(w*dpr); cv.height = Math.round(h*dpr); }
  const ctx = cv.getContext('2d'); ctx.setTransform(1,0,0,1,0,0); ctx.clearRect(0,0,cv.width,cv.height);
  ctx.lineCap = 'round'; return {ctx, w, h, dpr};
}
function drawRing(now){
  const R = TickFX.ring; if(!R) return; const c = tickCtx(R.cv); if(!c) return;
  const k = c.w/124*c.dpr, ctx = c.ctx, play = isPlaying && !TickFX.reduce;
  ctx.lineWidth = 3*k; ctx.strokeStyle = 'rgba(233,229,228,.9)'; ctx.beginPath();
  for(const it of R.items){
    const sc = play ? tickScale(now, it.du, it.d) : 1, sn = Math.sin(it.a), cs = Math.cos(it.a);
    const ri = 62 - it.y2, ro = ri + (it.y2 - it.y1)*sc;
    ctx.moveTo((62 + ri*sn)*k, (62 - ri*cs)*k); ctx.lineTo((62 + ro*sn)*k, (62 - ro*cs)*k);
  }
  ctx.stroke();
}
function drawBars(now){
  const B = TickFX.bars; if(!B) return; const c = tickCtx(B.cv); if(!c) return;
  const ctx = c.ctx, sx = c.w/400*c.dpr, sy = 20/40*c.dpr;
  ctx.lineWidth = 4*c.dpr; ctx.strokeStyle = 'rgba(233,229,228,.85)'; ctx.beginPath();
  for(const it of B.items){
    const an = TickFX.reduce ? 1 : tickScale(now, it.du, it.d), sc = .3 + (an - .3)*waveAmp;
    ctx.moveTo(it.x*sx, it.y2*sy); ctx.lineTo(it.x*sx, (it.y2 - (it.y2 - it.y1)*sc)*sy);
  }
  ctx.stroke();
}
function kickTicks(){ if(TickFX.running || !TickFX.ring) return; TickFX.running = true; requestAnimationFrame(tickLoop); }
function tickLoop(now){
  const mini = document.getElementById('mini'), pl = document.getElementById('player');
  const vis = mini && mini.classList.contains('show') && !(pl && pl.classList.contains('show'));
  if(vis) drawRing(now);
  if(vis && isPlaying && !document.hidden && !TickFX.reduce) requestAnimationFrame(tickLoop); else TickFX.running = false;
}
document.addEventListener('visibilitychange', ()=>{ document.body.classList.toggle('bg-hidden', document.hidden); kickTicks(); });
if(document.readyState==='loading') document.addEventListener('DOMContentLoaded', initTickFX); else initTickFX();
function openPlayer(){ const _pl = document.getElementById('player'); _pl.scrollTop = 0; pStickUpdate(); _pl.classList.add('show'); startWave(); lastCardLrcIdx = -999; lyrLoopStart(); }
function pStickUpdate(){
  const pl = document.getElementById('player'), bar = document.getElementById('pStick'); if(!pl || !bar) return;
  const p = Math.max(0, Math.min(1, (pl.scrollTop - 24) / 70));
  bar.style.setProperty('--p', p.toFixed(3)); bar.classList.toggle('on', p > 0.6);
}
document.getElementById('player').addEventListener('scroll', pStickUpdate, {passive:true});
/* ola de progreso: la parte reproducida ondula (solo mientras suena), el resto es una línea tenue; el marcador es una raya vertical */
let waveRun = false, waveAmp = 0, wavePhase = 0, waveLast = 0;
function startWave(){ if(waveRun) return; waveRun = true; waveLast = performance.now(); requestAnimationFrame(waveTick); }
function waveTick(now){
  const pl = document.getElementById('player');
  if(!pl || !pl.classList.contains('show') || document.hidden){ waveRun = false; return; }
  try{ drawWave(now); drawBars(now); }catch(e){}
  requestAnimationFrame(waveTick);
}
document.addEventListener('visibilitychange', ()=>{ const pl=document.getElementById('player'); if(!document.hidden && pl && pl.classList.contains('show')) startWave(); });
function drawWave(now){
  const cv = document.getElementById('waveCanvas'); if(!cv) return;
  const w = cv.clientWidth, h = cv.clientHeight; if(!w || !h) return;
  const dpr = Math.min(window.devicePixelRatio||1, 2);
  if(cv.width !== Math.round(w*dpr) || cv.height !== Math.round(h*dpr)){ cv.width = Math.round(w*dpr); cv.height = Math.round(h*dpr); }
  const ctx = cv.getContext('2d'); ctx.setTransform(dpr,0,0,dpr,0,0); ctx.clearRect(0,0,w,h);
  const dt = Math.min(.05, Math.max(0,(now-waveLast)/1000)); waveLast = now;
  const reduce = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
  waveAmp += ((isPlaying?1:0) - waveAmp) * Math.min(1, dt*6);
  if(!reduce) wavePhase += dt*5;
  const pct = parseFloat(document.getElementById('seek').value) || 0;
  const T = 7, x0 = T/2, cy = h/2, base = cy + T/2;
  const px = Math.max(x0+2, Math.min(w-x0, w*pct/100)), A = waveAmp*14;
  ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  // resto: barra lisa; reproducido: barra con ondas suaves rellenas encima
  ctx.strokeStyle = 'rgba(236,232,231,.5)'; ctx.lineWidth = T; ctx.beginPath(); ctx.moveTo(px, cy); ctx.lineTo(w-x0, cy); ctx.stroke();
  ctx.strokeStyle = '#ece8e7'; ctx.beginPath(); ctx.moveTo(x0, cy); ctx.lineTo(px, cy); ctx.stroke();
  if(A > 0.05){
    const top = x=>{
      const taper = Math.min(1, (x-x0)/40) * (0.2 + 0.8*Math.min(1, (px-x)/55));
      const s1 = (Math.sin(x*0.075 - wavePhase) + 1)/2, s2 = (Math.sin(x*0.028 + wavePhase*0.55 + 1.3) + 1)/2;
      return cy - T/2 - A*taper*(0.15 + 0.85*s1)*(0.3 + 0.7*s2);
    };
    ctx.fillStyle = '#ece8e7'; ctx.beginPath(); ctx.moveTo(x0, cy);
    for(let x=x0; x<=px; x+=2) ctx.lineTo(x, top(x));
    ctx.lineTo(px, cy); ctx.closePath(); ctx.fill();
  }
  // marcador: raya vertical redondeada
  ctx.fillStyle = '#f5f1f0'; ctx.shadowColor = 'rgba(0,0,0,.45)'; ctx.shadowBlur = 5;
  const mw = 6, mh = 28, mx = px - mw/2, my = cy - mh/2, r = mw/2;
  ctx.beginPath(); ctx.moveTo(mx+r, my); ctx.arcTo(mx+mw, my, mx+mw, my+mh, r); ctx.arcTo(mx+mw, my+mh, mx, my+mh, r); ctx.arcTo(mx, my+mh, mx, my, r); ctx.arcTo(mx, my, mx+mw, my, r); ctx.closePath(); ctx.fill();
  ctx.shadowBlur = 0;
}
function renderPlayerArtistSection(){
  const el = document.getElementById('playerArtistSection');
  if(!el || !currentTrack) return;
  const artist = (currentTrack.artist||'').trim();
  const title = (currentTrack.title||'').trim();
  const songKey = title+'|||'+artist;
  // Para colaboraciones ("Bad Bunny, Jhay Cortez") buscamos por el artista principal:
  // el nombre completo casi nunca tiene página propia en Wikipedia, y buscarlo tal cual
  // es lo que traía resultados de otro artista (como "Mora") por simple coincidencia de texto.
  const wikiArtistQuery = splitArtists(artist)[0] || artist;

  const artistCached = wikiCache[artist];
  const artistHasContent = artistCached && !artistCached.notFound;
  const artistFresh = artistCached && !wikiEntryNeedsRecheck(artistCached) && (Date.now()-artistCached.ts) < (artistCached.notFound? WIKI_NOTFOUND_COOLDOWN_DAYS : WIKI_CACHE_DAYS)*86400000;
  const songCached = songWikiCache[songKey];
  const songHasContent = songCached && !songCached.notFound;
  const songFresh = songCached && !wikiEntryNeedsRecheck(songCached) && (Date.now()-songCached.ts) < (songCached.notFound? WIKI_NOTFOUND_COOLDOWN_DAYS : WIKI_CACHE_DAYS)*86400000;

  // Mostramos de una lo que ya tengamos guardado (aunque esté vencido o pendiente de revisar
  // con el algoritmo nuevo), para que siga sirviendo sin conexión; el mensaje de "buscando…"
  // solo aparece si no hay absolutamente nada guardado todavía.
  renderArtistSectionBody(el, artist,
    artistHasContent? artistCached : null, !artistFresh && !artistHasContent,
    songHasContent? songCached : null, !songFresh && !songHasContent);

  if(!artistFresh){
    fetchWikiSummary(wikiArtistQuery).then(result=>{
      if(result){ wikiCache[artist] = {...result, ts:Date.now(), v:WIKI_MATCH_VERSION}; }
      else if(netAllowed()){ wikiCache[artist] = {notFound:true, ts:Date.now(), v:WIKI_MATCH_VERSION}; }
      // si no hubo conexión real para intentarlo, no tocamos lo que ya había guardado:
      // se reintenta solo la próxima vez que se abra con internet.
      saveWikiCache();
      if(currentTrack && (currentTrack.artist||'').trim()===artist){
        const shown = wikiCache[artist] && !wikiCache[artist].notFound ? wikiCache[artist] : null;
        const sc = songWikiCache[songKey];
        const scHasContent = sc && !sc.notFound;
        const sf = sc && !wikiEntryNeedsRecheck(sc) && (Date.now()-sc.ts) < (sc.notFound? WIKI_NOTFOUND_COOLDOWN_DAYS : WIKI_CACHE_DAYS)*86400000;
        renderArtistSectionBody(el, artist, shown, false, scHasContent? sc : null, !sf && !scHasContent);
      }
    });
  }
  if(!songFresh){
    fetchSongWikiSummary(title, artist).then(result=>{
      if(result){ songWikiCache[songKey] = {...result, ts:Date.now(), v:WIKI_MATCH_VERSION}; }
      else if(netAllowed()){ songWikiCache[songKey] = {notFound:true, ts:Date.now(), v:WIKI_MATCH_VERSION}; }
      saveSongWikiCache();
      if(currentTrack && (currentTrack.title||'').trim()===title && (currentTrack.artist||'').trim()===artist){
        const shown = songWikiCache[songKey] && !songWikiCache[songKey].notFound ? songWikiCache[songKey] : null;
        const ac = wikiCache[artist];
        const acHasContent = ac && !ac.notFound;
        const af = ac && !wikiEntryNeedsRecheck(ac) && (Date.now()-ac.ts) < (ac.notFound? WIKI_NOTFOUND_COOLDOWN_DAYS : WIKI_CACHE_DAYS)*86400000;
        renderArtistSectionBody(el, artist, acHasContent? ac : null, !af && !acHasContent, shown, false);
      }
    });
  }
}
function noteMore(btn){ const n = btn.parentElement.previousElementSibling; if(!n) return; const c = n.classList.toggle('clamp'); btn.textContent = c ? 'Leer más' : 'Leer menos'; }
function songFactsHTML(t){
  if(!t) return '';
  const rows = [];
  const al = String(t.album||'').trim();
  if(al && !isGenericAlbum(al, t.artist)) rows.push(['Álbum', al]);
  if(t.duration>0) rows.push(['Duración', fmtTime(t.duration)]);
  const n = trackPlayCount(t.id); rows.push(['Reproducciones', n ? n+(n===1?' vez':' veces') : 'Aún no la escuchas']);
  if(t.addedAt){ try{ rows.push(['Agregada', new Date(t.addedAt).toLocaleDateString('es',{day:'numeric',month:'short',year:'numeric'})]); }catch(e){} }
  return `<div class="song-facts"><div class="sf-note">No hay una reseña de esta canción en Wikipedia. Esto es lo que sé de ella:</div>`+rows.map(r=>`<div class="credits-row"><span class="role">${r[0]}</span><span>${escapeHtml(String(r[1]))}</span></div>`).join('')+`</div>`;
}
function renderArtistSectionBody(el, artist, wikiResult, loading, songResult, songLoading){
  const artistKey = akey(artist);
  const more = musicTracks().filter(t=>akey(t.artist)===artistKey && (!currentTrack || t.id!==currentTrack.id)).slice(0,10);
  const note = artistNotes[artist] || '';
  const artImg = artistImages[artistKey] || null; // la foto propia (buscada o elegida) tiene prioridad sobre la de Wikipedia

  let songHtml;
  if(songLoading){
    songHtml = `<div class="artist-note" style="color:var(--text-faint);">Buscando información sobre esta canción…</div>`;
  } else if(songResult && songResult.extract){
    songHtml = `<div class="artist-note-card">
        ${songResult.thumbnail? `<div class="artist-banner"><img src="${songResult.thumbnail}" loading="lazy"></div>` : ''}
        <div class="artist-note${songResult.extract.length>230?' clamp':''}">${escapeHtml(songResult.extract)}</div>
        <div class="wiki-source"><a href="${songResult.pageUrl}" target="_blank">Wikipedia ↗</a>${songResult.extract.length>230?'<button class="note-more" onclick="noteMore(this)">Leer más</button>':''}</div>
      </div>`;
  } else {
    songHtml = songFactsHTML(currentTrack);
  }

  let aboutHtml;
  if(loading){
    aboutHtml = `<div class="artist-note" style="color:var(--text-faint);">Buscando información sobre ${escapeHtml(artist)}…</div>`;
  } else if(wikiResult && wikiResult.extract){
    aboutHtml = `<div class="artist-note-card">
        ${(artImg||wikiResult.thumbnail)? `<div class="artist-banner"><img src="${artImg||wikiResult.thumbnail}" loading="lazy"></div>` : ''}
        <div class="artist-note${wikiResult.extract.length>230?' clamp':''}">${escapeHtml(wikiResult.extract)}</div>
        <div class="wiki-source"><a href="${wikiResult.pageUrl}" target="_blank">Wikipedia ↗</a>${wikiResult.extract.length>230?'<button class="note-more" onclick="noteMore(this)">Leer más</button>':''}</div>
      </div>`;
  } else {
    const offlineMsg = (typeof navigator!=='undefined' && navigator.onLine===false)
      ? `<div style="font-size:12.5px;color:var(--text-faint);margin-bottom:10px;">Sin conexión — no se pudo buscar información de ${escapeHtml(artist)}.</div>`
      : `<div style="font-size:12.5px;color:var(--text-faint);margin-bottom:10px;">No encontramos a ${escapeHtml(artist)} en Wikipedia.</div>`;
    aboutHtml = note
      ? `<div class="artist-note">${escapeHtml(note)}</div><button class="artist-note-edit" onclick="editArtistNote('${encA(artist)}')">Editar nota</button>`
      : `${offlineMsg}<button class="artist-note-edit" onclick="editArtistNote('${encA(artist)}')">+ Agregar una nota vos mismo</button>`;
  }

  if(artImg && !(!loading && wikiResult && wikiResult.extract)){
    aboutHtml = `<div class="artist-banner" style="border-radius:10px;margin-bottom:12px;"><img src="${artImg}" loading="lazy"></div>` + aboutHtml;
  }

  const moreHtml = more.length
    ? `<div class="artist-more-scroll">${more.map(t=>`
        <div class="artist-more-card" onclick="playTrack('${jsq(t.id)}','artist:${encA(artist)}')">
          <div class="art">${trackArt(t,96)}</div>
          <div class="t">${escapeHtml(t.title)}</div>
        </div>`).join('')}</div>`
    : `<div style="font-size:12.5px;color:var(--text-faint);margin-bottom:18px;">No tenés más canciones de este artista en tu biblioteca.</div>`;

  const composerHtml = currentTrack.composer
    ? `<div class="credits-row"><span>${escapeHtml(currentTrack.composer)}</span><span class="role">Compositor</span></div>`
    : `<div class="credits-row"><span style="color:var(--text-faint);">No disponible en el archivo</span><span class="role">Compositor</span></div>`;

  el.innerHTML = `
    <div class="player-extra">
      <div class="p-box"><h4>Acerca de esta canción<span class="jp">曲について</span></h4>${songHtml}</div>
      <div class="p-box"><h4>Acerca del artista<span class="jp">アーティスト</span></h4>${aboutHtml}</div>
      <div class="p-box"><h4>Más de ${escapeHtml(artist)}<span class="jp">もっと</span></h4>${moreHtml}</div>
      <div class="p-box"><h4>Créditos<span class="jp">クレジット</span></h4>
        <div class="credits-row"><span>${escapeHtml(artist)}</span><span class="role">Artista principal</span></div>
        ${composerHtml}
      </div>
    </div>
  `;
}
async function editArtistNote(encArtist){
  const artist = decodeURIComponent(encArtist);
  const current = artistNotes[artist] || '';
  const next = await askText('Nota sobre '+artist, {msg:'Solo la ves tú, se guarda en este celular.', value:current, placeholder:'Escribe una nota…'});
  if(next===null) return;
  if(next.trim()===''){ delete artistNotes[artist]; } else { artistNotes[artist] = next.trim(); }
  saveArtistNotes();
  renderPlayerArtistSection();
}
function closePlayer(){ document.getElementById('player').classList.remove('show'); kickTicks(); }
function fmtTime(s){ if(!isFinite(s)) return '0:00'; const m=Math.floor(s/60); const sec=Math.floor(s%60); return m+':'+String(sec).padStart(2,'0'); }

/* ============ MENÚ DE CANCIÓN ============ */
function openTrackMenu(id, playlistId){
  menuTrack = tracks.find(t=>t.id===id);
  window.__menuPlaylistId = playlistId||'';
  document.getElementById('trackMenuTitle').innerHTML = `<span class="mt-t"><span class="mt-k">曲<span>CANCIÓN</span></span>${escapeHtml(menuTrack.title)}</span><button onclick="closeOverlay('overlayTrackMenu')">✕</button>`;
  document.getElementById('menuRemoveBtn').style.display = playlistId? 'flex':'none';
  document.getElementById('menuPodcastLabel').textContent = menuTrack.isPodcast? 'Marcar como canción de nuevo' : 'Clasificar como Podcast';
  document.getElementById('overlayTrackMenu').classList.add('show');
}
function playFromMenu(){ playTrack(menuTrack.id,'all'); }
function addToQueueNext(track){
  if(queueLocked()) return;
  if(!currentTrack){ playTrack(track.id,'all'); return; }
  currentQueue.splice(currentIndex+1, 0, track);
  buzz(12);
  showToast('Sonará a continuación');
  if(document.getElementById('overlayQueue').classList.contains('show')) renderQueueList();
}
function removeFromPlaylistCurrent(){
  const p = playlists.find(pl=>pl.id===window.__menuPlaylistId);
  if(p){ p.trackIds = p.trackIds.filter(id=>id!==menuTrack.id); savePlaylists(); }
  closeOverlay('overlayTrackMenu');
  if(activeTab==='playlistDetail') refreshPlaylistRows(); else render();
}
function openLyricsFromMenu(){ currentTrack = menuTrack; openLyrics(); }
function changeCoverArt(){
  window.__coverTargetId = menuTrack.id;
  document.getElementById('coverInput').click();
}
function handleCoverInput(e){
  const file = e.target.files[0];
  e.target.value = '';
  if(!file) return;
  const t = tracks.find(x=>x.id===window.__coverTargetId);
  if(!t) return;
  const reader = new FileReader();
  reader.onload = () => {
    const dataUri = reader.result; // string base64 completo, listo para guardar en IndexedDB
    try{ if(t.cover) URL.revokeObjectURL(t.cover); }catch(err){}
    t.cover = dataURItoBlobURL(dataUri); // referencia corta y liviana para mostrar en pantalla
    idbUpdateTrackFields(t.id, {cover: dataUri});
    renderAll();
    if(currentTrack && currentTrack.id===t.id) updatePlayerUI();
    showToast('Carátula actualizada');
  };
  reader.onerror = () => showToast('No se pudo leer la imagen');
  reader.readAsDataURL(file);
}
function goToAlbumFromMenu(){
  const albums = getAlbums();
  const wantAlbum = (menuTrack.album||'').trim().toLowerCase();
  const wantArtist = akey(menuTrack.artist);
  const idx = albums.findIndex(a=>a.album.toLowerCase()===wantAlbum && akey(a.artist)===wantArtist);
  if(idx>=0) openAlbum(idx); else showToast('No se encontró el álbum');
}
function goToArtistFromMenu(){ openArtist(encodeURIComponent(artistDisplayName(menuTrack.artist))); }
let playbackSpeed = 1;
function applySpeed(el){ try{ el.defaultPlaybackRate = playbackSpeed; el.playbackRate = playbackSpeed; el.preservesPitch = true; }catch(e){} }
function openSpeedSheet(){
  const speeds = [0.5, 0.75, 1, 1.25, 1.5, 2];
  const current = playbackSpeed;
  document.getElementById('speedOptions').innerHTML = speeds.map(s=>`
    <button class="btn ${Math.abs(current-s)<0.01?'':'secondary'}" style="flex:1;min-width:80px;" onclick="setPlaybackSpeed(${s})">${s}x</button>
  `).join('');
  document.getElementById('overlaySpeed').classList.add('show');
}
function setPlaybackSpeed(s){
  playbackSpeed = s; applySpeed(audioA); applySpeed(audioB);
  closeOverlay('overlaySpeed');
  showToast('Velocidad: '+s+'x');
}

async function toggleClassifyPodcast(id){
  const t = tracks.find(x=>x.id===id);
  if(!t) return;
  t.isPodcast = !t.isPodcast;
  const fname = t.name;
  metaOverrides[fname] = {...(metaOverrides[fname]||{}), isPodcast: t.isPodcast};
  await saveOverrides();
  idbUpdateTrackFields(t.id, {isPodcast: t.isPodcast});
  if(t.isPodcast){
    playlists.forEach(p=>{ p.trackIds = p.trackIds.filter(tid=>tid!==id); });
    await savePlaylists();
    if(currentTrack && currentTrack.id===id){
      audio.pause(); audio.src=''; currentTrack=null; currentQueue=[]; currentIndex=-1;
      document.getElementById('mini').classList.remove('show');
      closePlayer();
    }
    showToast('Clasificada como Podcast');
  } else {
    showToast('Marcada como canción de nuevo');
  }
  closeOverlay('overlayTrackMenu');
  renderAll();
}
async function excludeTrack(id){
  if(!(await askConfirm('¿Excluir esta pista?', {msg:'No se borrará el archivo de tu teléfono, solo dejará de aparecer en Celestia.', ok:'Excluir', danger:true}))) return;
  const t = tracks.find(x=>x.id===id);
  if(!t) return;
  try{ URL.revokeObjectURL(t.url); }catch(e){}
  try{ if(t.cover) URL.revokeObjectURL(t.cover); }catch(e){}
  tracks = tracks.filter(x=>x.id!==id);
  idbDeleteTrack(id);
  playlists.forEach(p=>{ p.trackIds = p.trackIds.filter(tid=>tid!==id); });
  await savePlaylists();
  historyWeeks.forEach(w=>{
    if(w.plays[id]!=null){
      const c = w.plays[id];
      delete w.plays[id];
      const ak = Object.keys(w.artistPlays).find(k=>akey(k)===akey(t.artist));
      if(ak!=null){
        w.artistPlays[ak] -= c;
        if(w.artistPlays[ak]<=0) delete w.artistPlays[ak];
      }
    }
  });
  await saveHistory();
  if(currentTrack && currentTrack.id===id){
    audio.pause(); audio.src=''; currentTrack=null; currentQueue=[]; currentIndex=-1;
    document.getElementById('mini').classList.remove('show');
    closePlayer();
  }
  closeOverlay('overlayTrackMenu');
  renderAll();
  showToast('Excluida de tu biblioteca');
}

/* ============ PLAYLIST PICKER ============ */
let pendingAddTrackId = null;
function openAddToPlaylist(track){
  pendingAddTrackId = track.id;
  const list = document.getElementById('playlistPickerList');
  list.innerHTML = playlists.length? playlists.map(p=>`
    <button class="sheet-option" onclick="addTrackToPlaylist('${p.id}')">
      <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M4 6h11M4 12h11M4 18h6M17 12v7a2.5 2.5 0 11-2-2.4V9l5-1v9"/></svg>
      ${escapeHtml(p.name)} ${p.trackIds.includes(track.id)?'✓':''}
    </button>`).join('') : `<p style="color:var(--text-dim);font-size:13px;padding:8px 4px;">Aún no tienes playlists.</p>`;
  document.getElementById('overlayPlaylistPicker').classList.add('show');
}
function addTrackToPlaylist(pid){
  const p = playlists.find(pl=>pl.id===pid);
  if(!p.trackIds.includes(pendingAddTrackId)){ p.trackIds.push(pendingAddTrackId); showToast('Agregada a '+p.name); }
  else { p.trackIds = p.trackIds.filter(id=>id!==pendingAddTrackId); showToast('Quitada de '+p.name); }
  savePlaylists();
  closeOverlay('overlayPlaylistPicker');
}

/* ============ EDITAR METADATOS ============ */
let editingTrack = null;
function openEditSheet(track){
  editingTrack = track;
  document.getElementById('editTitle').value = track.title;
  document.getElementById('editArtist').value = track.artist;
  document.getElementById('editAlbum').value = track.album;
  document.getElementById('overlayEdit').classList.add('show');
}
async function saveEdit(){
  editingTrack.title = document.getElementById('editTitle').value.trim() || editingTrack.title;
  editingTrack.artist = document.getElementById('editArtist').value.trim() || editingTrack.artist;
  editingTrack.album = document.getElementById('editAlbum').value.trim() || editingTrack.album;
  const fname = editingTrack.name;
  metaOverrides[fname] = {...(metaOverrides[fname]||{}), title:editingTrack.title, artist:editingTrack.artist, album:editingTrack.album};
  await saveOverrides();
  idbUpdateTrackFields(editingTrack.id, {title:editingTrack.title, artist:editingTrack.artist, album:editingTrack.album});
  closeOverlay('overlayEdit');
  renderAll(); updatePlayerUI();
  showToast('Información actualizada');
}

/* ============ LETRA ============ */
function extractDominantColor(imgSrc, callback){
  if(!imgSrc){ callback(null); return; }
  try{
    const img = new Image();
    img.onload = () => {
      try{
        const size = 12;
        const canvas = document.createElement('canvas');
        canvas.width = size; canvas.height = size;
        const ctx = canvas.getContext('2d');
        ctx.drawImage(img, 0, 0, size, size);
        const data = ctx.getImageData(0,0,size,size).data;
        let r=0,g=0,b=0,n=0;
        for(let i=0;i<data.length;i+=4){ r+=data[i]; g+=data[i+1]; b+=data[i+2]; n++; }
        callback([Math.round(r/n), Math.round(g/n), Math.round(b/n)]);
      }catch(e){ callback(null); } // imagen no legible por canvas (poco común con data: URIs locales)
    };
    img.onerror = () => callback(null);
    img.src = imgSrc;
  }catch(e){ callback(null); }
}
function applyHeaderGradient(elId, track){
  const el = document.getElementById(elId);
  if(!el) return;
  const src = track? track.cover : null;
  window.__gradCache = window.__gradCache || {};
  const paint = (rgb)=>{ const [r,g,b] = rgb.map(c=>Math.round(c*0.7)); el.style.setProperty('--pl-color', `rgb(${r},${g},${b})`); };
  if(src && window.__gradCache[src]){ paint(window.__gradCache[src]); return; }
  el.style.setProperty('--pl-color', '#2a2a2a'); // color neutro mientras se calcula el real
  extractDominantColor(src, (rgb)=>{
    if(!el.isConnected) return; // el usuario ya salió de esta pantalla
    if(rgb){ window.__gradCache[src] = rgb; paint(rgb); }
  });
}
function openLyrics(){
  document.getElementById('lyricsText').value = currentTrack.lyrics || '';
  document.getElementById('lyricsHeadTitle').textContent = currentTrack.title;
  document.getElementById('lyricsHeadArtist').textContent = currentTrack.artist;
  document.getElementById('lyricsEditWrap').style.display = 'none';
  showLyricsReadingMode();
  extractDominantColor(currentTrack.cover, (rgb)=>{
    const bg = document.getElementById('lyricsBg');
    if(rgb){
      const base=[44,38,39]; // el fondo sigue siendo gris; la portada solo lo tiñe un poco
      const [r,g,b] = rgb.map((c,i)=>Math.round(base[i]*0.62 + c*0.3*0.62));
      bg.style.background = `linear-gradient(180deg, rgb(${r},${g},${b}) 0%, #1b1718 40%, #0e0c0d 100%)`;
    } else {
      bg.style.background = '';
    }
  });
  document.getElementById('overlayLyrics').classList.add('show');
  updatePlayIcons();
  onAudioTimeUpdate({target:audio});
}
function showLyricsReadingMode(){
  const synced = isLRC(currentTrack.lyrics);
  document.getElementById('lyricsSyncedView').style.display = synced? 'block':'none';
  document.getElementById('lyricsPlainView').style.display = synced? 'none':'block';
  if(synced) renderSyncedLyrics(); else renderPlainLyricsReading();
}
function renderPlainLyricsReading(){
  const box = document.getElementById('lyricsPlainView');
  const text = currentTrack.lyrics || '';
  if(!text.trim()){
    box.innerHTML = `<p style="color:rgba(255,255,255,.45);">No hay letra guardada todavía. Tocá el botón de arriba a la derecha para agregarla.</p>`;
    return;
  }
  const paragraphs = text.split(/\n\s*\n/).map(p=>p.trim()).filter(Boolean);
  box.innerHTML = paragraphs.map(p=>`<p>${escapeHtml(p).replace(/\n/g,'<br>')}</p>`).join('');
}
function renderSyncedLyrics(){
  refreshLRCCache();
  const box = document.getElementById('lyricsSyncedView');
  if(!currentTrackLRC || !currentTrackLRC.length){ box.innerHTML=''; return; }
  box.innerHTML = currentTrackLRC.map((l,i)=>`<p class="lrc-line" id="lrc_${i}">${escapeHtml(l.text||'♪')}</p>`).join('');
  const idx = Math.max(0, lrcIndexAt(audio.currentTime));
  lastOverlayLrcIdx = idx;
  lyricsUserScrolling = false; clearTimeout(lyricsUserScrollTimer);
  const resumeBtn = document.getElementById('lyricsResumeBtn'); if(resumeBtn) resumeBtn.classList.remove('show');
  lyrSetActive(idx);
  const scrollBox = document.getElementById('lyricsScroll');
  const tgt = scrollBox? lyrTargetTop(idx, scrollBox) : null;
  if(tgt!==null) scrollBox.scrollTop = tgt;
  lyrLoopStart();
}
function toggleLyricsEditMode(){
  const editWrap = document.getElementById('lyricsEditWrap');
  const isEditing = editWrap.style.display!=='none';
  if(isEditing){
    editWrap.style.display = 'none';
    showLyricsReadingMode();
  } else {
    document.getElementById('lyricsSyncedView').style.display = 'none';
    document.getElementById('lyricsPlainView').style.display = 'none';
    editWrap.style.display = 'block';
  }
}
async function saveLyrics(){
  currentTrack.lyrics = document.getElementById('lyricsText').value;
  const fname = currentTrack.name;
  metaOverrides[fname] = {...(metaOverrides[fname]||{}), lyrics: currentTrack.lyrics};
  await saveOverrides();
  idbUpdateTrackFields(currentTrack.id, {lyrics: currentTrack.lyrics});
  document.getElementById('lyricsEditWrap').style.display = 'none';
  showLyricsReadingMode();
  updatePlayerUI();
  showToast('Letra guardada');
}
async function fetchSyncedLyricsAuto(){
  if(!currentTrack) return;
  showToast('Buscando letra sincronizada…');
  const r = await fetchLyricsFor(currentTrack.artist, currentTrack.title, currentTrack.duration);
  if(r.synced){
    document.getElementById('lyricsText').value = r.synced;
    showToast('¡Letra sincronizada encontrada!');
  } else if(r.plain){
    document.getElementById('lyricsText').value = r.plain;
    showToast('Se encontró letra, pero sin sincronizar');
  } else if(r.error){
    showToast('No se pudo buscar — revisa tu conexión');
  } else {
    showToast('No se encontró letra para esta canción');
  }
}
function fetchLyricsNowPlaying(t){
  // Prioriza la canción que se acaba de poner a sonar, en vez de esperarle su turno en el lote general.
  if(!t || t.isPodcast || isUnknownName(t.artist) || isUnknownName(t.title)) return;
  if(lyricsProtected(t)) return;
  if(isLRC(t.lyrics) && lyricsMatchRecheckDone()) return;
  if(!lyricsOnlineEnabled() || !netAllowedForLyrics()) return;
  const key = 'ly|'+artNorm(t.artist)+'|'+artNorm(t.title);
  const miss = lsGet('celestia:lyrics-miss', {});
  if(miss[key] && Date.now()-miss[key]<7*24*3600*1000) return;
  fetchLyricsFor(t.artist, t.title, t.duration).then(r=>{
    if(r.synced){ t.lyrics = r.synced; idbUpdateTrackFields(t.id, {lyrics:r.synced}); refreshLyricsIfCurrent(t.id); }
    else if(r.plain && !t.lyrics){ t.lyrics = r.plain; idbUpdateTrackFields(t.id, {lyrics:r.plain}); refreshLyricsIfCurrent(t.id); }
    else if(!r.error){ miss[key] = Date.now(); lsSet('celestia:lyrics-miss', miss); }
  });
}
function normLyricStr(s){
  return (s||'').toLowerCase()
    .normalize('NFD').replace(/[\u0300-\u036f]/g,'') // quita acentos
    .replace(/\(.*?\)|\[.*?\]/g,' ') // quita "(remastered)", "(live)", "[explicit]", etc.
    .replace(/feat\.?|ft\.?/g,' ')
    .replace(/[^a-z0-9]+/g,' ').trim();
}
function lyricStrSim(a,b){
  a = normLyricStr(a); b = normLyricStr(b);
  if(!a || !b) return 0;
  if(a===b) return 1;
  if(a.includes(b) || b.includes(a)) return 0.75;
  const wa = new Set(a.split(' ')), wb = new Set(b.split(' '));
  let shared = 0; wa.forEach(w=>{ if(w.length>1 && wb.has(w)) shared++; });
  const denom = Math.max(wa.size, wb.size) || 1;
  return shared/denom*0.6;
}
// Pide un JSON a lrclib: primero por el sistema de Android (si estamos en la app), si falla por fetch normal,
// y reintenta hasta 3 veces con pausa antes de rendirse (el servicio gratuito a veces tarda o corta).
async function lrcGetJSON(url){
  let lastErr = null;
  for(let n=0; n<3; n++){
    if(n) await new Promise(r=>setTimeout(r, 700*n));
    const http = NATIVE ? capPlug('CapacitorHttp') : null;
    if(http){
      try{
        const r = await http.get({url, headers:{'Accept':'application/json','User-Agent':'Celestia/1.0 (https://github.com/Fabi-1H/Celestia-App)','Lrclib-Client':'Celestia'}, connectTimeout:20000, readTimeout:20000});
        if(r && r.status===200) return (typeof r.data==='string') ? JSON.parse(r.data) : r.data;
        lastErr = 'http '+(r? r.status : '?');
        if(r && r.status===404) return [];
      }catch(e){ lastErr = 'nativo: '+((e && e.message) || e); }
    }
    try{
      const res = await fetch(url);
      if(res.ok) return await res.json();
      lastErr = 'http '+res.status;
    }catch(e){ lastErr = 'red: '+((e && e.message) || e); }
  }
  window.__lyLastErr = lastErr;
  throw new Error(lastErr || 'sin respuesta');
}
async function fetchLyricsFor(artist, title, duration){
  try{
    const primary = artistDisplayName(artist) || artist;
    const mine = [primary].concat(splitArtists(artist));
    // título limpio para buscar: sin "(Official Video)", "[Lyrics]", ni el nombre del artista pegado al principio
    let ct = String(title||'').replace(/\s*[\(\[].*?[\)\]]/g,' ').replace(/\s+/g,' ').trim();
    mine.forEach(m=>{ const k = m.toLowerCase(); if(ct.toLowerCase().startsWith(k)){ const rest = ct.slice(m.length).replace(/^\s*[-–—:]\s*/,''); if(rest && rest!==ct.slice(m.length)) ct = rest.trim(); } });
    if(!ct) ct = title;
    const q1 = `https://lrclib.net/api/search?track_name=${encodeURIComponent(ct)}&artist_name=${encodeURIComponent(primary)}`;
    let results = await lrcGetJSON(q1);
    if(!results || !results.length){
      results = await lrcGetJSON(`https://lrclib.net/api/search?q=${encodeURIComponent(ct+' '+primary)}`);
    }
    if(!results || !results.length) return {};
    // Solo aceptamos una letra si coinciden de verdad el artista Y el título (y la duración, si la sabemos):
    // así no aparece la letra de otra canción con nombre parecido. Entre las buenas, la más cercana en duración.
    const cands = [];
    results.forEach(r=>{
      if(!r || (!r.syncedLyrics && !r.plainLyrics)) return;
      const theirs = [r.artistName].concat(splitArtists(r.artistName));
      let as = 0; mine.forEach(m=>theirs.forEach(t=>{ as = Math.max(as, lyricStrSim(t, m)); }));
      const ts = lyricStrSim(r.trackName, title);
      if(as < 0.6 || ts < 0.6) return;
      let d = 0;
      if(duration && r.duration){ d = Math.abs(r.duration - duration); if(d > 8) return; }
      cands.push({r, score: as + ts*1.2 - d*0.03});
    });
    cands.sort((a,b)=>b.score-a.score);
    const bs = cands.find(x=>x.r.syncedLyrics);
    if(bs) return {synced: bs.r.syncedLyrics};
    const bp = cands.find(x=>x.r.plainLyrics);
    if(bp) return {plain: bp.r.plainLyrics};
    return {};
  }catch(e){ return {error:true}; }
}
function searchLyricsWeb(){
  const q = encodeURIComponent(currentTrack.artist+' '+currentTrack.title+' letra');
  openExternal('https://www.google.com/search?q='+q);
}

