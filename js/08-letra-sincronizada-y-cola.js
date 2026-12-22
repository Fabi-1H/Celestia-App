/* ============ LETRA SINCRONIZADA (formato LRC) ============ */
let currentTrackLRC = null;
function isLRC(text){ return /\[\d{1,2}:\d{2}(\.\d{1,2})?\]/.test(text||''); }
function parseLRC(text){
  const re = /\[(\d{1,2}):(\d{2})(?:\.(\d{1,2}))?\]/g;
  const out = [];
  (text||'').split(/\r\n|\r|\n/).forEach(line=>{
    const times = [];
    let m; re.lastIndex = 0;
    while((m = re.exec(line))){
      const min=+m[1], sec=+m[2], frac = m[3]? +('0.'+m[3]) : 0;
      times.push(min*60+sec+frac);
    }
    if(!times.length) return;
    const text2 = line.replace(/\[[^\]]*\]/g,'').trim();
    times.forEach(t=> out.push({time:t, text:text2}));
  });
  return out.sort((a,b)=>a.time-b.time);
}
function refreshLRCCache(){
  currentTrackLRC = (currentTrack && isLRC(currentTrack.lyrics)) ? parseLRC(currentTrack.lyrics) : null;
}
function lrcIndexAt(t){
  if(!currentTrackLRC || !currentTrackLRC.length) return -1;
  let idx=-1;
  for(let i=0;i<currentTrackLRC.length;i++){ if(currentTrackLRC[i].time<=t) idx=i; else break; }
  return idx;
}
let lastOverlayLrcIdx = -999;
let lyricsUserScrolling = false;
let lyricsUserScrollTimer = null;
function lyricsMarkUserScroll(){
  // Mientras el usuario está leyendo hacia adelante o hacia atrás a propósito, el auto-scroll no le
  // pelea la posición (antes lo regresaba de un tirón a la línea actual y no dejaba bajar la letra).
  lyricsUserScrolling = true;
  document.getElementById('lyricsResumeBtn').classList.add('show');
  clearTimeout(lyricsUserScrollTimer);
  lyricsUserScrollTimer = setTimeout(()=>{ lyricsUserScrolling = false; const rb=document.getElementById('lyricsResumeBtn'); if(rb) rb.classList.remove('show'); lyrLoopStart(); }, 4500);
}
function lyricsResumeAutoScroll(){
  clearTimeout(lyricsUserScrollTimer);
  lyricsUserScrolling = false;
  document.getElementById('lyricsResumeBtn').classList.remove('show');
  lastOverlayLrcIdx = -999; // fuerza a recolocarse en la línea actual ya mismo, aunque no haya cambiado
  updateLRCNow();
}
(function(){
  const box = document.getElementById('lyricsScroll');
  ['pointerdown','wheel','touchmove'].forEach(ev=>box.addEventListener(ev, lyricsMarkUserScroll, {passive:true}));
})();
function updateLRCNow(){
  if(!currentTrackLRC || !currentTrackLRC.length) return;
  if(document.getElementById('player').classList.contains('show')) lyrLoopStart(); // la línea del reproductor y el cuadro de letras las mueve lyrLoop, cuadro a cuadro
  if(document.getElementById('overlayLyrics').classList.contains('show') && document.getElementById('lyricsSyncedView').style.display!=='none'){
    lyrLoopStart(); // el cuadro a cuadro lo maneja lyrLoop: la línea activa y el desplazamiento siguen al audio en vivo
  } else {
    lastOverlayLrcIdx = -999; // se reinicia al cerrar, para que al volver a abrir se reubique de una
    if(lyricsUserScrolling){ lyricsUserScrolling = false; clearTimeout(lyricsUserScrollTimer); const rb=document.getElementById('lyricsResumeBtn'); if(rb) rb.classList.remove('show'); }
  }
}
let consecutivePlayErrors = 0;
function onAudioError(e){
  if(e.target!==audio) return;
  if(crossfading) return;
  if(!currentTrack) return; // se vació el audio a propósito (excluir/clasificar): no es un error real
  const er = audio.error;
  if(er && er.code===1) return; // carga abortada a propósito (cambio de canción): no es un fallo
  // Algunos archivos MP3 traen el final dañado: el reproductor da error en los últimos segundos en vez de "terminar".
  // Si ya casi llegó al final, se trata como un final normal, sin avisos de error.
  if(isFinite(audio.duration) && audio.duration>3 && audio.currentTime >= audio.duration-2.5){ consecutivePlayErrors = 0; onAudioEnded({target:audio}); return; }
  showToast('No se pudo reproducir "'+(currentTrack? currentTrack.title:'este archivo')+'" — formato no compatible');
  if(!currentQueue.length || currentQueue.length<2){ updatePlayIcons(); return; }
  consecutivePlayErrors++;
  if(consecutivePlayErrors>=8){
    // Si varias canciones seguidas fallan, algo más grave pasa (memoria llena, archivos dañados en
    // bloque, etc.); seguir saltando a la siguiente sin parar solo gastaría batería sin sonar nunca.
    consecutivePlayErrors = 0;
    showToast('Varias canciones seguidas no se pudieron reproducir — se detuvo la reproducción');
    audio.pause();
    updatePlayIcons();
    return;
  }
  currentIndex = (currentIndex+1) % currentQueue.length;
  loadCurrent(true);
}
[audioA, audioB].forEach(el=>{
  el.addEventListener('play', onAudioPlay);
  el.addEventListener('pause', onAudioPause);
  el.addEventListener('ended', onAudioEnded);
  el.addEventListener('timeupdate', onAudioTimeUpdate);
  el.addEventListener('error', onAudioError);
});

/* ============ CONTROL EN NOTIFICACIONES (MediaSession) ============ */
function setupMediaSession(){
  try{ nMS.setup(); }catch(e){}
  if(!('mediaSession' in navigator)) return;
  navigator.mediaSession.setActionHandler('play', ()=>remotePlay());
  navigator.mediaSession.setActionHandler('pause', ()=>{ audio.pause(); });
  navigator.mediaSession.setActionHandler('previoustrack', prevTrack);
  navigator.mediaSession.setActionHandler('nexttrack', nextTrack);
  try{
    navigator.mediaSession.setActionHandler('seekto', (d)=>{ if(d.seekTime!=null) audio.currentTime = d.seekTime; });
  }catch(e){}
}
function updateMediaSessionMetadata(){
  try{ nMS.meta(); }catch(e){}
  if(!('mediaSession' in navigator) || !currentTrack) return;
  navigator.mediaSession.metadata = new MediaMetadata({
    title: currentTrack.title,
    artist: currentTrack.artist,
    album: currentTrack.album,
    artwork: (currentTrack.cover||artistImages[akey(currentTrack.artist)])? [{src:(currentTrack.cover||artistImages[akey(currentTrack.artist)]), sizes:'300x300', type:'image/jpeg'}] : []
  });
}
function previewSeek(pct){
  // Solo actualiza lo visual mientras arrastrás — no toca audio.currentTime todavía,
  // así evitamos que cada micro-movimiento del dedo dispare un salto real de audio.
  if(!audio.duration) return;
  const t = audio.duration*(pct/100);
  document.getElementById('curTime').textContent = fmtTime(t);
  document.getElementById('seek').style.background = `linear-gradient(to right, #fff 0%, #fff ${pct}%, var(--line) ${pct}%, var(--line) 100%)`;
  const lyricsSeek = document.getElementById('lyricsSeek');
  if(lyricsSeek){
    lyricsSeek.value = pct;
    document.getElementById('lyricsCurTime').textContent = fmtTime(t);
    lyricsSeek.style.background = `linear-gradient(to right, #fff 0%, #fff ${pct}%, rgba(255,255,255,.3) ${pct}%, rgba(255,255,255,.3) 100%)`;
  }
  document.getElementById('seek').value = pct;
}
function commitSeek(pct){ seekTo(pct); } // recién acá se hace el salto real, al soltar el dedo
function seekTo(pct){ if(audio.duration) audio.currentTime = audio.duration*(pct/100); }

/* ============ COLA DE REPRODUCCIÓN ============ */
let queueEditMode = false;
function openQueue(btn){ if(queueLocked()){ lukaLockHit(btn); return; } queueEditMode = false; renderQueueList(); document.getElementById('overlayQueue').classList.add('show'); }
let queueEditHistory = [];
let queueEditHistoryPos = 0;
function toggleQueueEdit(){
  queueEditMode = !queueEditMode;
  const u = document.getElementById('queueUndoBtn'), r = document.getElementById('queueRedoBtn'), btn = document.getElementById('queueEditBtn');
  u.style.display = queueEditMode? '' : 'none';
  r.style.display = queueEditMode? '' : 'none';
  btn.textContent = queueEditMode? 'Guardar' : 'Editar';
  if(queueEditMode){
    queueEditHistory = [currentQueue.slice(currentIndex+1).map(t=>t.id)];
    queueEditHistoryPos = 0;
  }
  updateQueueEditButtons();
  renderQueueList();
}
function pushQueueEditHistory(){
  const snap = currentQueue.slice(currentIndex+1).map(t=>t.id);
  queueEditHistory = queueEditHistory.slice(0, queueEditHistoryPos+1); // un cambio nuevo borra el "rehacer" pendiente
  queueEditHistory.push(snap);
  queueEditHistoryPos = queueEditHistory.length-1;
  updateQueueEditButtons();
}
function updateQueueEditButtons(){
  const u = document.getElementById('queueUndoBtn'), r = document.getElementById('queueRedoBtn');
  if(!u || !r) return;
  u.disabled = queueEditHistoryPos<=0;
  r.disabled = queueEditHistoryPos>=queueEditHistory.length-1;
}
function applyQueueEditSnapshot(ids){
  const byId = {}; currentQueue.forEach(t=>byId[t.id]=t);
  const newUpcoming = ids.map(id=>byId[id]).filter(Boolean);
  currentQueue = currentQueue.slice(0, currentIndex+1).concat(newUpcoming);
  if(!shuffleOn) setQueueOriginalOrder();
  updateQueueEditButtons();
  renderQueueList();
}
function queueEditUndo(){
  if(queueEditHistoryPos<=0) return;
  queueEditHistoryPos--;
  applyQueueEditSnapshot(queueEditHistory[queueEditHistoryPos]);
}
function queueEditRedo(){
  if(queueEditHistoryPos>=queueEditHistory.length-1) return;
  queueEditHistoryPos++;
  applyQueueEditSnapshot(queueEditHistory[queueEditHistoryPos]);
}
function renderQueueList(){
  if(queueDrag) return; // no reconstruir la lista mientras el usuario está arrastrando una canción
  const box = document.getElementById('queueList');
  document.getElementById('queueEditBtn').textContent = queueEditMode? 'Guardar':'Editar';
  if(!currentTrack){ box.innerHTML = `<p style="color:var(--text-dim);font-size:13px;">Nada reproduciéndose.</p>`; return; }
  const upcoming = currentQueue.map((t,i)=>({t,i})).filter(x=>x.i>currentIndex);
  const svgPause = `<svg width="15" height="15" viewBox="0 0 24 24" fill="currentColor"><rect x="6" y="5" width="4" height="14" rx="1"/><rect x="14" y="5" width="4" height="14" rx="1"/></svg>`;
  const svgPlay = `<svg width="15" height="15" viewBox="0 0 24 24" fill="currentColor"><path d="M7 5l12 7-12 7V5z"/></svg>`;
  let html = `<div class="queue-sub">Reproduciendo <b>${escapeHtml(currentSource.name||currentSource.kind)}</b></div>
    <div class="q-k">AHORA<span class="jp">再生中</span></div>
    <div class="row q-now" style="cursor:default;">
      <div class="art">${trackArt(currentTrack,46)}</div>
      <div class="meta"><div class="t" style="color:var(--accent)">${escapeHtml(currentTrack.title)}</div><div class="s">${escapeHtml(currentTrack.artist)}</div></div>
      <button class="row-menu queue-playpause" onclick="togglePlay()">${isPlaying? svgPause: svgPlay}</button>
    </div>`;
  if(upcoming.length){
    html += `<div class="q-k">A CONTINUACIÓN<span class="jp">次</span><span class="q-n">${upcoming.length}</span></div>`;
    html += upcoming.map((x,pos)=>`
      <div class="row queue-row" data-qi="${x.i}" data-pos="${pos}" ${queueEditMode?`style="animation:rowEditIn .38s ease both;animation-delay:${Math.min(pos*0.035,0.4)}s;"`:`onclick="jumpToQueueIndex(${x.i})"`}>
        <div class="art">${trackArt(x.t,46)}</div>
        <div class="meta"><div class="t">${escapeHtml(x.t.title)}</div><div class="s">${escapeHtml(x.t.artist)}</div></div>
        ${queueEditMode? `
          <button class="row-menu" onclick="event.stopPropagation();removeFromQueue(${x.i})">
            <svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="9"/><path d="M8 12h8"/></svg>
          </button>
          <button class="queue-drag-handle" onpointerdown="startQueueDrag(event,${pos})">
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M4 7h16M4 12h16M4 17h16" stroke-linecap="round"/></svg>
          </button>` : `
          <button class="queue-drag-handle" aria-label="Mover" onpointerdown="startQueueDrag(event,${pos})" onclick="event.stopPropagation()">
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M4 7h16M4 12h16M4 17h16" stroke-linecap="round"/></svg>
          </button>`}
      </div>`).join('');
  } else {
    html += `<p style="color:var(--text-dim);font-size:13px;margin-top:14px;">No hay más canciones en la cola.</p>`;
  }
  box.innerHTML = html;
  document.getElementById('queuePillShuffle').classList.toggle('on', shuffleOn);
  updateRepeatUI();
}
let queueDrag = null;
function startQueueDrag(e, pos){
  e.preventDefault();
  const rows = Array.from(document.querySelectorAll('#queueList .queue-row'));
  const rowEl = rows[pos];
  if(!rowEl) return;
  // Si alguna fila todavía tiene la animación de "entrada" corriendo (rowEditIn), esa animación
  // le gana a cualquier transform que le pongamos por JS mientras dure — la fila arrastrada
  // parecía "teletransportarse" en vez de deslizarse porque su desplazamiento en vivo quedaba
  // invisible hasta que la animación terminaba. La apagamos en todas antes de arrastrar.
  rows.forEach(r=>{ r.style.animation = 'none'; });
  const rect = rowEl.getBoundingClientRect();
  queueDrag = {
    startY: e.clientY,
    pos, newPos: pos,
    rowHeight: rect.height + (parseFloat(getComputedStyle(rowEl).marginBottom)||0),
    rowEl, rows,
    upcomingStart: currentIndex+1
  };
  rowEl.classList.add('dragging');
  document.addEventListener('pointermove', onQueueDragMove);
  document.addEventListener('pointerup', onQueueDragEnd);
  document.addEventListener('pointercancel', onQueueDragEnd);
}
function onQueueDragMove(e){
  if(!queueDrag) return;
  const dy = e.clientY - queueDrag.startY;
  queueDrag.rowEl.style.transform = `translateY(${dy}px)`;
  const maxPos = queueDrag.rows.length-1;
  let newPos = queueDrag.pos + Math.round(dy/queueDrag.rowHeight);
  newPos = Math.min(Math.max(newPos,0), maxPos);
  if(newPos!==queueDrag.newPos){
    queueDrag.newPos = newPos;
    queueDrag.rows.forEach((r,idx)=>{
      if(r===queueDrag.rowEl) return;
      let shift = 0;
      if(newPos>queueDrag.pos && idx>queueDrag.pos && idx<=newPos) shift = -1;
      else if(newPos<queueDrag.pos && idx<queueDrag.pos && idx>=newPos) shift = 1;
      r.style.transform = shift? `translateY(${shift*queueDrag.rowHeight}px)` : '';
    });
  }
}
function onQueueDragEnd(){
  if(!queueDrag) return;
  document.removeEventListener('pointermove', onQueueDragMove);
  document.removeEventListener('pointerup', onQueueDragEnd);
  document.removeEventListener('pointercancel', onQueueDragEnd);
  const {pos, newPos, upcomingStart, rowEl} = queueDrag;
  if(newPos!==pos){
    const fromIdx = upcomingStart+pos, toIdx = upcomingStart+newPos;
    const [moved] = currentQueue.splice(fromIdx,1);
    currentQueue.splice(toIdx,0,moved);
    if(!shuffleOn) setQueueOriginalOrder();
    if(queueEditMode) pushQueueEditHistory();
  }
  rowEl.style.transition = 'transform .3s var(--ease-soft)';
  rowEl.classList.remove('dragging');
  rowEl.style.transform = '';
  queueDrag = null;
  setTimeout(renderQueueList, newPos!==pos ? 160 : 0); // deja terminar el "asentado" antes de redibujar la lista
}
function removeFromQueue(i){
  const row = document.querySelector(`.queue-row[data-qi="${i}"]`);
  currentQueue.splice(i,1);
  if(!shuffleOn) setQueueOriginalOrder();
  if(queueEditMode) pushQueueEditHistory();
  if(row){
    row.style.animation = ''; // quita la animación de "entrada" (rowEditIn) para que no le gane a la de salida
    row.classList.add('removing');
    row.addEventListener('animationend', renderQueueList, {once:true});
  } else renderQueueList();
}
function jumpToQueueIndex(i){
  currentIndex = i;
  loadCurrent(true);
  renderQueueList();
}
function toggleShuffleFromQueue(){ toggleShuffle(); renderQueueList(); }
function toggleRepeatFromQueue(){ toggleRepeat(); renderQueueList(); }

/* ---- Temporizador de apagado ---- */
let sleepTimerHandle = null;
let sleepTimerEndOfTrack = false;
let sleepTimerLabel = '';
function openSleepTimer(){
  document.getElementById('sleepTimerStatus').textContent = sleepTimerLabel? `Activo: ${sleepTimerLabel}` : 'No hay temporizador activo';
  document.getElementById('sleepTimerCancelBtn').style.display = sleepTimerLabel? 'flex':'none';
  document.getElementById('overlaySleepTimer').classList.add('show');
}
let sleepFadeIv = null;
function stopSleepFade(){ clearInterval(sleepFadeIv); sleepFadeIv = null; audioA.volume = 1; audioB.volume = 1; try{ audio.volume = normVol(currentTrack); }catch(e){} }
function sleepFadeAndPause(){
  clearInterval(sleepFadeIv);
  let step = 0; const steps = 40;
  sleepFadeIv = setInterval(()=>{
    step++; const v = Math.max(0, 1 - step/steps), nv = normVol(currentTrack);
    audioA.volume = v*nv; audioB.volume = v;
    if(step>=steps){ stopSleepFade(); finishCrossfade(); audio.pause(); }
  }, 250);
}
function setSleepTimer(minutes){
  clearTimeout(sleepTimerHandle); stopSleepFade();
  sleepTimerEndOfTrack = false;
  // el volumen baja suavemente durante los últimos 10 segundos antes de pausar
  sleepTimerHandle = setTimeout(()=>{
    sleepTimerLabel = '';
    showToast('Reproducción pausada por el temporizador');
    sleepFadeAndPause();
  }, Math.max(0, minutes*60000 - 10000));
  sleepTimerLabel = minutes+' min';
  showToast('Temporizador activado: '+minutes+' min');
  closeOverlay('overlaySleepTimer');
}
function setSleepTimerEndOfTrack(){
  clearTimeout(sleepTimerHandle);
  sleepTimerEndOfTrack = true;
  sleepTimerLabel = 'fin de la canción';
  showToast('Se pausará al terminar esta canción');
  closeOverlay('overlaySleepTimer');
}
function cancelSleepTimer(){
  clearTimeout(sleepTimerHandle); stopSleepFade();
  sleepTimerEndOfTrack = false;
  sleepTimerLabel = '';
  showToast('Temporizador cancelado');
  closeOverlay('overlaySleepTimer');
}
function toggleShuffle(){
  buzz(10);
  shuffleOn=!shuffleOn;
  reshuffleQueueForToggle();
  showToast(shuffleOn ? 'Aleatorio activado' : 'Aleatorio desactivado');
  const b1=document.getElementById('shuffleBtn'); if(b1) b1.classList.toggle('on',shuffleOn);
  const b2=document.getElementById('plShuffleBtn'); if(b2){ b2.classList.toggle('active-accent',shuffleOn); popEl(b2); }
  const b3=document.getElementById('miniShuffleBtn'); if(b3) b3.classList.toggle('on',shuffleOn);
  const b4=document.getElementById('queuePillShuffle'); if(b4) b4.classList.toggle('on',shuffleOn);
}
function toggleRepeat(){
  buzz(10);
  repeatMode = repeatMode===0 ? 2 : (repeatMode===2 ? 1 : 0); // 0 apagado, 2 todo en bucle, 1 solo esta canción
  updateRepeatUI();
  showToast(repeatMode===2 ? 'Repetir todo' : repeatMode===1 ? 'Repetir esta canción' : 'Repetición desactivada');
}
function updateRepeatUI(){
  [document.getElementById('repeatBtn'), document.getElementById('miniRepeatBtn')].forEach(b=>{
    if(!b) return;
    b.classList.toggle('on',repeatMode>0);
    b.classList.toggle('one',repeatMode===1);
    b.style.opacity = '1';
  });
  const q=document.getElementById('queuePillRepeat');
  if(q){ q.classList.toggle('on',repeatMode>0); q.classList.toggle('one',repeatMode===1);
    const t=q.querySelector('.qp-t'); if(t) t.textContent = repeatMode===2 ? 'Repetir todo' : repeatMode===1 ? 'Repetir canción' : 'Repetir'; }
}
function toggleLike(){ if(!currentTrack) return; buzz(14); currentTrack.liked=!currentTrack.liked; idbUpdateTrackFields(currentTrack.id, {liked: currentTrack.liked}); updatePlayIcons(); }

function updatePlayIcons(){
  const svgPause = `<svg width="24" height="24" viewBox="0 0 24 24" fill="currentColor"><rect x="6" y="5" width="4" height="14" rx="1"/><rect x="14" y="5" width="4" height="14" rx="1"/></svg>`;
  const svgPlay = `<svg width="24" height="24" viewBox="0 0 24 24" fill="currentColor"><path d="M7 5l12 7-12 7V5z"/></svg>`;
  const svgPauseSm = `<svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor"><rect x="6" y="5" width="4" height="14" rx="1"/><rect x="14" y="5" width="4" height="14" rx="1"/></svg>`;
  const svgPlaySm = `<svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor"><path d="M7 5l12 7-12 7V5z"/></svg>`;
  document.body.classList.toggle('is-playing', !!isPlaying); kickTicks();
  document.getElementById('bigPlayBtn').innerHTML = isPlaying? svgPause: svgPlay;
  const psp = document.getElementById('pStickPlay'); if(psp) psp.innerHTML = isPlaying? svgPauseSm: svgPlaySm;
  document.getElementById('miniPlayBtn').innerHTML = isPlaying? svgPauseSm: svgPlaySm;
  const lyricsPlayBtn = document.getElementById('lyricsPlayBtn');
  if(lyricsPlayBtn) lyricsPlayBtn.innerHTML = isPlaying? svgPause: svgPlay;
  document.getElementById('likeBtn').classList.toggle('active', !!(currentTrack&&currentTrack.liked));
  const ml = document.getElementById('miniLikeBtn'); if(ml) ml.classList.toggle('active', !!(currentTrack&&currentTrack.liked));
  syncSpUI();
  try{ stageMarkNow(); }catch(e){}
}
function updatePlayerUI(){
  if(!currentTrack) return;
  if(activeTab==='home') homeHeroRefresh();
  document.getElementById('playerTitle').textContent = currentTrack.title;
  document.getElementById('playerSub').textContent = currentTrack.artist;
  document.getElementById('pStickT').textContent = currentTrack.title; document.getElementById('pStickS').textContent = currentTrack.artist;
  const pal = document.getElementById('playerAlbum'); pal.textContent = currentTrack.album || ''; pal.style.display = currentTrack.album ? '' : 'none';
  document.getElementById('playerArt').innerHTML = trackArt(currentTrack,300);
  document.getElementById('playerSourceKind').textContent = 'REPRODUCIENDO DESDE '+currentSource.kind.toUpperCase();
  document.getElementById('playerSourceName').textContent = currentSource.name || '';
  refreshLRCCache();
  const firstLine = currentTrackLRC? (currentTrackLRC[0].text||'') : (currentTrack.lyrics? currentTrack.lyrics.split(/\r\n|\r|\n/).map(l=>l.trim()).find(l=>l.length) : '');
  document.getElementById('playerLyricsLine').textContent = firstLine || '';
  lastCardLrcIdx = -999;
  renderPlayerLyricsCard();
  renderPlayerArtistSection();
  updatePlayIcons();
}
let lastCardLrcIdx = -999;
function renderPlayerLyricsCard(){
  const box = document.getElementById('lyricsCardLines');
  if(!box || !currentTrack) return;
  const text = currentTrack.lyrics || '';
  lastCardLrcIdx = -999;
  if(!text.trim()){
    box.innerHTML = `<p style="color:var(--text-faint);">Toca para agregar letra</p>`;
    return;
  }
  if(currentTrackLRC && currentTrackLRC.length){
    box.innerHTML = currentTrackLRC.map((l,i)=>`<p id="cardline_${i}">${escapeHtml(l.text||'♪')}</p>`).join('');
    updateLyricsCardActiveLine(Math.max(0, lrcIndexAt(audio.currentTime)));
  } else {
    const lines = text.split(/\r\n|\r|\n/).map(l=>l.trim()).filter(Boolean).slice(0,8);
    box.innerHTML = lines.map((l,i)=>`<p class="${i===0?'active':''} line-anim">${escapeHtml(l)}</p>`).join('');
  }
}
function cardSetActive(idx){
  const n = currentTrackLRC? currentTrackLRC.length : 0;
  for(let i=0;i<n;i++){
    const el = document.getElementById('cardline_'+i); if(!el) continue;
    el.classList.toggle('active', i===idx);
    el.classList.toggle('near', i>idx && i<=idx+2);
    el.classList.toggle('past', i<idx);
  }
}
function updateLyricsCardActiveLine(idx){ // uso directo (al dibujar la tarjeta): se coloca de una, sin animar
  const box = document.getElementById('lyricsCardLines');
  if(!box) return;
  cardSetActive(idx);
  const el = document.getElementById('cardline_'+idx);
  if(el) box.scrollTop = Math.max(0, el.offsetTop - box.clientHeight*0.3);
}
function setPlayerLine(text){
  const el = document.getElementById('playerLyricsLine');
  if(!el || text==null || el.textContent===text) return;
  el.textContent = text;
  el.classList.remove('line-anim'); void el.offsetWidth; el.classList.add('line-anim');
}
/* --- motor de letra sincronizada ---
   Antes la línea activa solo se revisaba con 'timeupdate' (unas 4 veces por segundo) y el desplazamiento
   era una animación de 550 ms que se reiniciaba en cada cambio. Ahora un bucle por cuadro (solo mientras la
   página de letras está abierta) sigue el audio en vivo y el desplazamiento se acerca a su destino con
   suavizado exponencial: si el destino cambia a mitad de camino, el movimiento continúa sin tirones.
   El resaltado usa solo opacity/transform (aceleradas por GPU) y el tamaño de letra nunca cambia, así
   no hay re-acomodos de texto. */
let lyScrollRaf = 0, lyLastT = 0;
function lyrLoopStart(){ if(lyScrollRaf) return; lyLastT = performance.now(); lyScrollRaf = requestAnimationFrame(lyrLoop); }
function lyrSetActive(idx){
  const n = currentTrackLRC? currentTrackLRC.length : 0;
  for(let i=0;i<n;i++){
    const el = document.getElementById('lrc_'+i); if(!el) continue;
    el.classList.toggle('active', i===idx);
    el.classList.toggle('near', i>idx && i<=idx+2);
    el.classList.toggle('past', i<idx);
  }
}
function lyrTargetTop(idx, box){
  const el = document.getElementById('lrc_'+idx);
  if(!el) return null;
  return Math.max(0, el.offsetTop - box.clientHeight/2 + el.offsetHeight/2);
}
function lyrFollow(box, target, dt, rate, userHold){
  // acerca el scroll al destino con suavizado exponencial; devuelve true si aún se está moviendo
  if(userHold || target===null) return false;
  let diff = target - box.scrollTop;
  const far = box.clientHeight*1.1;
  if(Math.abs(diff)>far){ box.scrollTop = target - Math.sign(diff)*far; diff = target - box.scrollTop; }
  if(Math.abs(diff)>0.4){ box.scrollTop = box.scrollTop + diff*(1-Math.exp(-dt*rate)); return true; }
  if(diff!==0) box.scrollTop = target;
  return false;
}
function lyrLoop(now){
  lyScrollRaf = 0;
  if(!currentTrackLRC || !currentTrackLRC.length) return;
  const dt = Math.min(0.05, Math.max(0.001, (now-lyLastT)/1000)); lyLastT = now;
  const t = audio.currentTime + 0.12; // un pelín de adelanto: la línea se enciende justo cuando se empieza a oír
  const idx = lrcIndexAt(t);
  let keep = false, moving = false;
  // --- reproductor: línea bajo la carátula y cuadro de letras ---
  const pl = document.getElementById('player');
  if(pl && pl.classList.contains('show')){
    keep = true;
    setPlayerLine(idx>=0? currentTrackLRC[idx].text : currentTrackLRC[0].text);
    if(idx!==lastCardLrcIdx){ lastCardLrcIdx = idx; cardSetActive(idx); }
    const cb = document.getElementById('lyricsCardLines'), ce = document.getElementById('cardline_'+idx);
    if(cb && ce) moving = lyrFollow(cb, Math.max(0, ce.offsetTop - cb.clientHeight*0.3), dt, 6, false) || moving;
  }
  // --- página de letras completa ---
  const ov = document.getElementById('overlayLyrics');
  const sv = document.getElementById('lyricsSyncedView');
  const box = document.getElementById('lyricsScroll');
  if(ov && ov.classList.contains('show') && sv && sv.style.display!=='none' && box){
    keep = true;
    if(idx!==lastOverlayLrcIdx){ lastOverlayLrcIdx = idx; lyrSetActive(idx); }
    if(idx>=0) moving = lyrFollow(box, lyrTargetTop(idx, box), dt, 5.5, lyricsUserScrolling) || moving;
  }
  if(keep && (isPlaying || moving)) lyScrollRaf = requestAnimationFrame(lyrLoop);
}
(function(){
  const sv = document.getElementById('lyricsSyncedView');
  if(!sv) return;
  sv.addEventListener('click', e=>{
    const el = e.target.closest('.lrc-line'); if(!el || !currentTrackLRC) return;
    const i = +el.id.slice(4); const l = currentTrackLRC[i]; if(!l) return;
    try{ audio.currentTime = l.time; }catch(_){}
    lyricsResumeAutoScroll();
  });
})();
function animateScrollTo(el, targetTop, duration){
  const startTop = el.scrollTop, change = targetTop-startTop, startTime = performance.now();
  if(Math.abs(change)<1) return;
  const myRun = (el.__scrollRun = (el.__scrollRun||0) + 1); // cancela cualquier animación de scroll anterior sobre este mismo elemento
  function step(now){
    if(el.__scrollRun !== myRun) return; // otra llamada más nueva tomó el control; esta se detiene
    const t = Math.min(1, (now-startTime)/duration);
    const eased = 1-Math.pow(1-t,3); // ease-out, se siente suave y no brusca
    el.scrollTop = startTop + change*eased;
    if(t<1) requestAnimationFrame(step);
  }
  requestAnimationFrame(step);
}
function tintMini(){ const m=document.getElementById('mini'); if(m) m.style.backgroundColor=''; } // el mini es monocromo: ya no toma el color de la portada
(function(){
  const mini = document.getElementById('mini'); if(!mini) return;
  let x0 = null, y0 = 0, dx = 0, moved = false;
  mini.addEventListener('touchstart', e=>{
    if(e.target.closest('.mini-controls')){ x0 = null; return; }
    x0 = e.touches[0].clientX; y0 = e.touches[0].clientY; dx = 0; moved = false;
  }, {passive:true});
  mini.addEventListener('touchmove', e=>{
    if(x0===null) return;
    const t = e.touches[0]; dx = t.clientX - x0;
    if(!moved && Math.abs(t.clientY-y0) > Math.abs(dx)){ x0 = null; return; } // es scroll vertical, no swipe
    if(Math.abs(dx) > 8){
      moved = true;
      mini.style.transition = 'none';
      mini.style.transform = `translateX(${dx*0.6}px)`;
      mini.style.opacity = String(1 - Math.min(Math.abs(dx)/260, .6));
    }
  }, {passive:true});
  mini.addEventListener('touchend', ()=>{
    if(!moved){ x0 = null; return; }
    mini.style.transition = ''; mini.style.transform = ''; mini.style.opacity = '';
    window.__miniSwiped = true; setTimeout(()=>{ window.__miniSwiped = false; }, 350);
    if(Math.abs(dx) > 70){ buzz(10); if(dx < 0) nextTrack(); else prevTrack(); }
    x0 = null; moved = false;
  });
  mini.addEventListener('click', e=>{ if(window.__miniSwiped){ e.stopImmediatePropagation(); e.preventDefault(); window.__miniSwiped = false; } }, true);
})();
function renderMini(){
  const mini = document.getElementById('mini');
  if(!currentTrack){ mini.classList.remove('show'); return; }
  mini.classList.add('show'); kickTicks();
  document.getElementById('miniArt').innerHTML = trackArt(currentTrack,32);
  tintMini();
  document.getElementById('miniTitle').textContent = currentTrack.title;
  document.getElementById('miniSub').textContent = currentTrack.artist;
  updatePlayIcons();
}
const WIKI_CACHE_DAYS = 30;      // cuánto guardamos un resultado exitoso antes de volver a buscar
const WIKI_NOTFOUND_COOLDOWN_DAYS = 7; // cuánto esperamos antes de reintentar un artista sin resultados
// Subimos este número cada vez que mejoramos cómo se elige/valida el resultado de Wikipedia.
// Una entrada guardada con una versión distinta se vuelve a revisar en segundo plano la próxima
// vez que se abre esa canción/artista — pero seguimos mostrando el dato viejo mientras tanto
// (incluso sin internet), en vez de dejarlo en blanco hasta que haya conexión de nuevo.
const WIKI_MATCH_VERSION = 2;
function wikiEntryNeedsRecheck(entry){ return !entry || entry.v !== WIKI_MATCH_VERSION; }
const MUSIC_HINT_WORDS = ['cancion','sencillo','single','album','banda','grupo musical','cantante','musico',
  'rapero','cantautor','dueto','duo','discografia','song','band','singer','musician','songwriter',
  'released','recorded','rock','pop','hip hop','reggaeton','indie','discography'];
function looksMusical(extract){
  const e = normLyricStr(extract);
  return MUSIC_HINT_WORDS.some(k=>e.includes(k));
}
function mentionsArtist(extract, artist){
  // Comprueba que el resumen realmente hable de ESTA canción/artista, y no de un libro,
  // película o persona homónima (esto es justo lo que pasaba con canciones como "Arabella").
  const e = normLyricStr(extract), a = normLyricStr(artist);
  if(!e || !a) return false;
  if(e.includes(a)) return true;
  const words = a.split(' ').filter(w=>w.length>2);
  if(!words.length) return false;
  const hits = words.filter(w=>e.includes(w)).length;
  return hits/words.length >= 0.7;
}
function splitArtists(s){
  // "Bad Bunny, Jhay Cortez" / "Bad Bunny x Jhay Cortez" / "Bad Bunny feat. Jhay Cortez" -> nombres sueltos
  return String(s||'')
    .split(/\s*,\s*|\s+x\s+|\s+&\s+|\s+y\s+|\s+ft\.?\s+|\s+feat\.?\s+|\s*\/\s*/i)
    .map(x=>x.trim()).filter(Boolean);
}
function titleMatchesArtist(candidateTitle, artist){
  // Para descartar resultados de búsqueda que "suenan a música" pero son de OTRO artista
  // (como pasaba con "Mora" en canciones de Bad Bunny x Jhay Cortez): el título de la página
  // debe corresponder al nombre buscado, no solo mencionarlo de pasada en el texto.
  const t = normLyricStr(candidateTitle), a = normLyricStr(artist);
  if(!t || !a) return false;
  if(t===a) return true;
  if(t.indexOf(a)===0) return true; // "Nombre (banda)", "Nombre (cantante)", etc.
  return mentionsArtist(candidateTitle, artist);
}
async function wikiSearchTitles(query, lang='es'){
  if(!netAllowed()) return [];
  try{
    const url = `https://${lang}.wikipedia.org/w/api.php?action=query&list=search&srsearch=${encodeURIComponent(query)}&format=json&origin=*&srlimit=4`;
    const res = await fetch(url);
    if(!res.ok) return [];
    const data = await res.json();
    return (data.query && data.query.search)? data.query.search.map(r=>r.title) : [];
  }catch(e){ return []; }
}
async function fetchWikiSummaryByTitle(title, lang='es', validate=null){
  if(!netAllowed()) return null;
  try{
    const url = `https://${lang}.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(title)}`;
    const res = await fetch(url);
    if(!res.ok) return null;
    const data = await res.json();
    if(data.type==='disambiguation' || !data.extract) return null;
    if(validate && !validate(data.extract)) return null; // no "suena" a lo que buscamos: la descartamos
    return {
      extract: data.extract,
      thumbnail: data.thumbnail? data.thumbnail.source : null,
      pageUrl: data.content_urls? data.content_urls.desktop.page : null
    };
  }catch(e){ return null; }
}
async function fetchWikiSummary(artist){
  // 1) el nombre tal cual en español, pero exigiendo que el resumen "suene" a música
  //    (para no quedarnos con una persona, lugar u objeto que se llame igual).
  const esDirect = await fetchWikiSummaryByTitle(artist, 'es', looksMusical);
  if(esDirect) return esDirect;
  // 2) búsqueda en español con pistas de que es músico/banda; solo consideramos candidatos
  //    cuyo TÍTULO corresponda al artista buscado (para no aceptar la página de otro artista
  //    solo porque su texto "suena a música" o lo menciona de pasada, como pasaba con "Mora").
  const esCandidates = (await wikiSearchTitles(`${artist} banda música cantante`, 'es')).filter(t=>titleMatchesArtist(t, artist));
  for(const t of esCandidates){
    const r = await fetchWikiSummaryByTitle(t, 'es', looksMusical);
    if(r) return r;
  }
  // 3) Wikipedia en inglés: documenta muchísimos más artistas y bandas que la española
  const enDirect = await fetchWikiSummaryByTitle(artist, 'en', looksMusical);
  if(enDirect) return enDirect;
  const enCandidates = (await wikiSearchTitles(`${artist} band musician singer`, 'en')).filter(t=>titleMatchesArtist(t, artist));
  for(const t of enCandidates){
    const r = await fetchWikiSummaryByTitle(t, 'en', looksMusical);
    if(r) return r;
  }
  // 4) último recurso, sin exigir palabras musicales: mejor mostrar algo que nada
  //    para artistas muy nuevos o de nicho que Wikipedia describe de forma escueta.
  return (await fetchWikiSummaryByTitle(artist, 'es')) || (await fetchWikiSummaryByTitle(artist, 'en'));
}
async function fetchSongWikiSummary(title, artist){
  // Variantes de título típicas de Wikipedia para canciones, de más a menos específica.
  // Estas ya incluyen "canción"/"song" en el propio título, así que son bastante seguras.
  const namedCandidates = [
    [`${title} (canción de ${artist})`, 'es'],
    [`${title} (canción)`, 'es'],
    [`${title} (${artist} song)`, 'en'],
    [`${title} (song)`, 'en'],
  ];
  for(const [c, lang] of namedCandidates){
    const r = await fetchWikiSummaryByTitle(c, lang);
    if(r) return r;
  }
  // Título a secas: solo lo aceptamos si el resumen realmente menciona al artista,
  // para no traer un libro, película o persona que se llame igual.
  const bareEs = await fetchWikiSummaryByTitle(title, 'es', extract=>mentionsArtist(extract, artist));
  if(bareEs) return bareEs;
  const bareEn = await fetchWikiSummaryByTitle(title, 'en', extract=>mentionsArtist(extract, artist));
  if(bareEn) return bareEn;
  // Búsqueda por texto libre: primero descartamos candidatos cuyo título ni se parece a la
  // canción buscada (para no aceptar la página de otra canción/artista solo porque el resumen
  // menciona de pasada a este artista, como colaborador o similar), y luego validamos el resto
  // por contenido igual que antes.
  const esSearch = (await wikiSearchTitles(`${title} ${artist} canción`, 'es')).filter(t=>mentionsArtist(t, title));
  for(const t of esSearch){
    const r = await fetchWikiSummaryByTitle(t, 'es', extract=>mentionsArtist(extract, artist));
    if(r) return r;
  }
  const enSearch = (await wikiSearchTitles(`${title} ${artist} song`, 'en')).filter(t=>mentionsArtist(t, title));
  for(const t of enSearch){
    const r = await fetchWikiSummaryByTitle(t, 'en', extract=>mentionsArtist(extract, artist));
    if(r) return r;
  }
  return null;
}

