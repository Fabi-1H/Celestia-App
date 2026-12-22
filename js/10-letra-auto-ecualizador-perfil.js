/* ============ LETRA SINCRONIZADA: BÚSQUEDA AUTOMÁTICA (igual que carátulas y fotos de artista) ============ */
function lyricsOnlineEnabled(){ return lsGet('celestia:lyrics-online', true) !== false; }
function toggleLyricsOnline(){
  lsSet('celestia:lyrics-online', !lyricsOnlineEnabled());
  render();
  if(lyricsOnlineEnabled()) fetchMissingLyrics(true);
}
function refreshLyricsIfCurrent(trackId){
  if(!currentTrack || currentTrack.id!==trackId) return;
  refreshLRCCache();
  lastCardLrcIdx = -999; lastOverlayLrcIdx = -999;
  if(document.getElementById('overlayLyrics').classList.contains('show')){
    if(currentTrackLRC) showLyricsReadingMode(); // ya hay letra sincronizada: pasa de "sin letra" a la vista sincronizada sola
  }
}
let lyricsRunning = false;
// Letra guardada a mano por el usuario: esa nunca se reemplaza sola. Las que vienen dentro del archivo (a veces mal hechas) sí pueden mejorarse.
function lyricsProtected(t){ const o = metaOverrides[t.name]; return !!(o && o.lyrics); }
// Subimos este número cada vez que mejoramos qué tan bien elige fetchLyricsFor entre varios
// resultados. La primera vez que corre la búsqueda automática después de eso, revisa TAMBIÉN
// las canciones que ya tenían letra sincronizada (por si esa letra vieja quedó mal elegida) —
// después vuelve a saltarse las que ya están sincronizadas, como siempre, para no golpear el
// servicio gratuito en cada apertura de la app.
const LYRICS_MATCH_VERSION = 4;
function lyricsMatchRecheckDone(){ return lsGet('celestia:lyrics-match-v', 0) >= LYRICS_MATCH_VERSION; }
async function fetchMissingLyrics(showCard){
  if(lyricsRunning || !lyricsOnlineEnabled()) return null;
  if(!netAllowedForLyrics()) return {offline:true, total:0};
  const recheckAll = !lyricsMatchRecheckDone();
  const miss = lsGet('celestia:lyrics-miss', {});
  const now = Date.now(), COOL = 7*24*3600*1000;
  const jobs = musicTracks().filter(t=>{
    if(isUnknownName(t.artist) || isUnknownName(t.title)) return false;
    if(lyricsProtected(t)) return false;
    if(isLRC(t.lyrics) && !recheckAll) return false;
    const key = 'ly|'+artNorm(t.artist)+'|'+artNorm(t.title);
    return !(miss[key] && now-miss[key]<COOL);
  });
  const total = jobs.length;
  if(!total){ if(recheckAll) lsSet('celestia:lyrics-match-v', LYRICS_MATCH_VERSION); return {found:0, total:0}; }

  lyricsRunning = true;
  const progressEl = document.getElementById('importProgress');
  const titleEl = document.getElementById('importProgressTitle');
  const countEl = document.getElementById('importProgressCount');
  const fileEl = document.getElementById('importProgressFile');
  const barEl = document.getElementById('importProgressBar');
  if(showCard){
    clearTimeout(window.__ipHideTimer);
    progressEl.classList.remove('done');
    titleEl.textContent = 'Buscando letras sincronizadas';
    countEl.textContent = '0 / '+total;
    fileEl.textContent = 'Solo se envían título y artista…';
    barEl.style.width = '0%';
    progressEl.classList.add('show');
  }
  let found = 0, done = 0, next = 0, consecFail = 0, aborted = false, dirty = false, lastRender = 0;
  async function worker(){
    while(next < total && !aborted){
      const t = jobs[next++];
      if(showCard) fileEl.textContent = t.title;
      const key = 'ly|'+artNorm(t.artist)+'|'+artNorm(t.title);
      const r = await fetchLyricsFor(t.artist, t.title, t.duration);
      if(r.error){ consecFail++; if(consecFail>=6){ aborted=true; break; } }
      else{
        consecFail = 0;
        if(r.synced){ t.lyrics = r.synced; idbUpdateTrackFields(t.id, {lyrics:r.synced}); found++; dirty=true; refreshLyricsIfCurrent(t.id); }
        else if(r.plain && !t.lyrics){ t.lyrics = r.plain; idbUpdateTrackFields(t.id, {lyrics:r.plain}); found++; dirty=true; refreshLyricsIfCurrent(t.id); }
        else miss[key] = Date.now();
      }
      done++;
      if(showCard){ countEl.textContent = done+' / '+total; barEl.style.width = Math.round(done/total*100)+'%'; }
      await new Promise(r=>setTimeout(r,150)); // no saturamos el servicio gratuito
    }
  }
  await Promise.all([worker(), worker()]);
  lsSet('celestia:lyrics-miss', miss);
  if(recheckAll && !aborted) lsSet('celestia:lyrics-match-v', LYRICS_MATCH_VERSION);
  lyricsRunning = false;
  if(showCard){
    progressEl.classList.add('done');
    titleEl.textContent = aborted? 'No se pudo conectar' : (found? 'Letras listas' : 'Sin letras nuevas');
    fileEl.textContent = aborted? ('Se reintentará más tarde'+(window.__lyLastErr? ' ('+window.__lyLastErr+')':'')) : (found? found+' canción(es) con letra nueva' : 'No se encontró nada nuevo por ahora');
    window.__ipHideTimer = setTimeout(()=>progressEl.classList.remove('show'), aborted?2200:1800);
  }
  return {found, total, aborted};
}
function manualLyricsSearch(){
  if(!lyricsOnlineEnabled()){ showToast('Activa primero "Buscar letras sincronizadas"'); return; }
  if(!netAllowedForLyrics()){ showToast('Sin conexión a internet'); return; }
  lsSet('celestia:lyrics-miss', {});
  fetchMissingLyrics(true).then(r=>{ if(r && !r.total) showToast('Todas tus canciones ya tienen letra, o no hay nada que buscar'); });
}

/* ============ ECUALIZADOR + CROSSFADE ============ */
let eqState = {enabled:false, bands:[0,0,0,0,0,0], preset:'Manual'};
const eqFreqs = [60,150,400,1000,2400,15000];
const eqPresetsData = {
  'Plano':[0,0,0,0,0,0], 'Bass Boost':[6,4,2,0,0,0], 'Voz':[-2,0,3,4,2,-1],
  'Agudos+':[-1,-1,0,1,4,6], 'Electrónica':[4,2,0,-1,2,4]
};
let audioCtx=null, chainA=null, chainB=null;
function buildChain(el){
  const source = audioCtx.createMediaElementSource(el);
  const gainNode = audioCtx.createGain();
  const filters = eqFreqs.map((f,i)=>{
    const filt = audioCtx.createBiquadFilter();
    filt.type = i===0?'lowshelf': (i===eqFreqs.length-1?'highshelf':'peaking');
    filt.frequency.value = f; filt.Q.value=1; filt.gain.value = eqState.enabled? eqState.bands[i]:0;
    return filt;
  });
  // Limitador suave: sin esto, subir graves u otras bandas del ecualizador puede saturar y distorsionar
  // el sonido (recorte digital) en vez de sonar simplemente "más fuerte". Actúa solo cuando hace falta,
  // en la reproducción normal (sin EQ o con ganancias bajas) no se nota ninguna diferencia.
  const limiter = audioCtx.createDynamicsCompressor();
  limiter.threshold.value = -3; limiter.knee.value = 6; limiter.ratio.value = 12;
  limiter.attack.value = 0.003; limiter.release.value = 0.25;
  source.connect(filters[0]);
  for(let i=0;i<filters.length-1;i++) filters[i].connect(filters[i+1]);
  filters[filters.length-1].connect(limiter);
  limiter.connect(gainNode);
  gainNode.connect(audioCtx.destination);
  return {source, filters, limiter, gain: gainNode};
}
function ensureEQGraph(){
  if(audioCtx) return;
  try{
    audioCtx = new (window.AudioContext||window.webkitAudioContext)({latencyHint:'playback'});
    // si Android lo suspende mientras la canción sigue sonando (segundo plano), se reactiva solo en vez de quedar en silencio
    audioCtx.onstatechange = ()=>{ try{ if(audioCtx.state==='suspended' && currentTrack && isPlaying && !audio.paused) audioCtx.resume().catch(()=>{}); }catch(e){} };
    chainA = buildChain(audioA);
    chainB = buildChain(audioB);
  }catch(e){ console.warn('EQ no disponible', e); }
}
function resumeAudioCtx(){
  // El navegador puede suspender el contexto de audio (al pasar la app a segundo plano, o antes
  // del primer gesto del usuario); si el sonido pasa por este grafo y sigue suspendido, no se oye
  // nada aunque el elemento <audio> esté "reproduciendo". Nos aseguramos de reactivarlo en cada play.
  // Solo se crea el grafo de Web Audio si de verdad se usa (ecualizador o crossfade). Crearlo por gusto desde la notificación,
  // sin tocar la pantalla, lo dejaba suspendido y el audio pasaba por él: la notificación decía "sonando" pero no se oía nada.
  if(eqState.enabled || crossfadeState.enabled) ensureEQGraph();
  if(audioCtx && audioCtx.state!=='running') audioCtx.resume().catch(()=>{});
}
function applyEQGains(){
  [chainA, chainB].forEach(chain=>{
    if(!chain) return;
    chain.filters.forEach((f,i)=>{ f.gain.value = eqState.enabled? eqState.bands[i]:0; });
  });
}
function openEQ(){
  ensureEQGraph();
  document.getElementById('eqSwitch').classList.toggle('on', eqState.enabled);
  const bandsBox = document.getElementById('eqBands');
  bandsBox.innerHTML = eqFreqs.map((f,i)=>`
    <div class="eq-slider-wrap">
      <input type="range" min="-12" max="12" value="${eqState.bands[i]}" oninput="setBand(${i}, this.value)">
      <span>${f>=1000? (f/1000)+'k':f}</span>
    </div>`).join('');
  document.getElementById('eqPresets').innerHTML = Object.keys(eqPresetsData).map(name=>`
    <button class="${eqState.preset===name?'active':''}" onclick="applyPreset('${name}')">${name}</button>`).join('');
  document.getElementById('cfSwitch').classList.toggle('on', crossfadeState.enabled);
  document.getElementById('cfDurations').innerHTML = [3,6,9,12].map(s=>`
    <button class="${crossfadeState.seconds===s?'active':''}" onclick="setCrossfadeSeconds(${s})">${s}s</button>`).join('');
  document.getElementById('cfDurations').style.display = crossfadeState.enabled? 'flex':'none';
  document.getElementById('overlayEQ').classList.add('show');
}
function toggleEQ(){ eqState.enabled=!eqState.enabled; document.getElementById('eqSwitch').classList.toggle('on',eqState.enabled); applyEQGains(); saveEQState(); }
function setBand(i,val){ eqState.bands[i]=+val; eqState.preset='Manual'; applyEQGains(); saveEQState(); }
function applyPreset(name){ eqState.bands=[...eqPresetsData[name]]; eqState.preset=name; eqState.enabled=true; applyEQGains(); openEQ(); saveEQState(); }
function toggleCrossfade(){
  crossfadeState.enabled = !crossfadeState.enabled;
  if(crossfadeState.enabled) resumeAudioCtx(); // se prepara el audio ahora, con el toque del usuario, no a mitad de canción
  document.getElementById('cfSwitch').classList.toggle('on', crossfadeState.enabled);
  document.getElementById('cfDurations').style.display = crossfadeState.enabled? 'flex':'none';
  saveCrossfadeState();
}
function setCrossfadeSeconds(s){
  crossfadeState.seconds = s;
  document.getElementById('cfDurations').querySelectorAll('button').forEach(b=> b.classList.toggle('active', b.textContent===s+'s'));
  saveCrossfadeState();
}
async function saveCrossfadeState(){ lsSet('celestia:crossfade', crossfadeState); }

/* ============ AVATAR / DRAWER / PERFIL ============ */
function avatarHTML(){ return profile.photo? `<img src="${profile.photo}">` : kLogoSVG(); }
function refreshAvatarUI(){
  document.getElementById('headerAvatarBtn').innerHTML = avatarHTML();
  document.getElementById('headerNameText').textContent = profile.name || 'Tú';
  document.getElementById('drawerAvatar').innerHTML = avatarHTML();
  document.getElementById('drawerName').textContent = profile.name || 'Tú';
  const feat = document.getElementById('drawerFeatured');
  feat.innerHTML = (profile.featured||[]).map(id=>{
    const p = playlists.find(pl=>pl.id===id);
    return p? `<div class="chip" onclick="closeDrawer();openPlaylist('${p.id}')">${escapeHtml(p.name)}</div>`:'';
  }).join('');
}
function openDrawer(){ refreshAvatarUI(); refreshDrawerActivity(); document.getElementById('drawer').classList.add('show'); document.getElementById('drawerOverlay').classList.add('show'); }
function refreshDrawerActivity(){
  const ring = document.getElementById('drawerActivityRing');
  const status = document.getElementById('drawerActivityStatus');
  if(!ring) return;
  ring.innerHTML = avatarHTML() + '<div class="drawer-circle-badge" id="drawerActivityBadge"></div>';
  const badge = document.getElementById('drawerActivityBadge');
  const playing = !!(currentTrack && audio && !audio.paused);
  ring.classList.toggle('playing', playing);
  status.textContent = playing? 'Activada' : 'Sin actividad';
  status.classList.toggle('on', playing);
  if(playing && currentTrack && currentTrack.cover){
    badge.style.display = 'block';
    badge.innerHTML = `<img src="${currentTrack.cover}">`;
  } else {
    badge.style.display = 'none';
    badge.innerHTML = '';
  }
}
function inviteFriends(){
  const url = 'https://fabi-1h.github.io/Celestia-App/';
  const shareData = { title:'Celestia', text:'Probá Celestia, mi reproductor de música', url };
  if(navigator.share){
    navigator.share(shareData).catch(()=>{});
  } else if(navigator.clipboard){
    navigator.clipboard.writeText(url).then(()=> showToast('Enlace copiado')).catch(()=> showToast(url));
  } else {
    showToast(url);
  }
}
function closeDrawer(){ document.getElementById('drawer').classList.remove('show'); document.getElementById('drawerOverlay').classList.remove('show'); }
function goToHistory(){ activeTab='history'; window.__histWeekIdx=0; document.getElementById('tabsBar').style.display='none'; render(); }
function goToRecent(){ activeTab='recent'; document.getElementById('tabsBar').style.display='none'; render(); }
function goToAppSettings(){ activeTab='appSettings'; document.getElementById('tabsBar').style.display='none'; render(); }

function goToProfile(){ activeTab='profile'; document.getElementById('tabsBar').style.display='none'; render(); }
function profHandle(){ const h = profile.handle || (String(profile.name||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z0-9_.]/g,'')) || 'celestia'; return '@'+h; }
function profBio(){ return profile.bio != null ? profile.bio : '音楽は心の言葉。'; }
function profTag(){ return profile.tag != null ? profile.tag : 'Celestia ☾'; }
function profMinutes(){ return Math.round((historyWeeks||[]).reduce((a,w)=>a+((w&&w.totalSeconds)||0),0)/60); }
function renderProfileView(main){
  const shown = (profile.featured&&profile.featured.length? profile.featured.map(id=>playlists.find(p=>p.id===id)).filter(Boolean) : playlists.slice(0,12));
  // lo más escuchado: canciones y artistas según las reproducciones guardadas
  const mtr = musicTracks();
  const topSongs = mtr.map(t=>({t, n:trackPlayCount(t.id)})).filter(x=>x.n>0).sort((a,b)=>b.n-a.n).slice(0,5);
  const playsByArtist = {}; mtr.forEach(t=>{ const n = trackPlayCount(t.id); if(n) playsByArtist[akey(t.artist)] = (playsByArtist[akey(t.artist)]||0)+n; });
  const topArtists = getArtists().map(a=>({a, n:playsByArtist[akey(a)]||0})).filter(x=>x.n>0).sort((x,y)=>y.n-x.n).slice(0,8);
  const songs = tracks.filter(t=>!t.isPodcast).length, likes = tracks.filter(t=>t.liked && !t.isPodcast).length;
  const nf = n=>Number(n).toLocaleString('en-US');
  const bannerStyle = profile.banner ? `style="background-image:url('${profile.banner}')"` : '';
  const bio = profBio(), tag = profTag();
  main.innerHTML = `
    <div class="pf-banner" ${bannerStyle}>
      ${profile.banner? '' : '<div class="pf-kanji" aria-hidden="true">星</div>'}
      <button class="pf-nav back" aria-label="Atrás" onclick="showTab('home')"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M15 18l-6-6 6-6"/></svg></button>
      <button class="pf-nav gear" aria-label="Configuración" onclick="goToAppSettings()"><svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 00.3 1.9l.1.1a2 2 0 11-2.8 2.8l-.1-.1a1.7 1.7 0 00-1.9-.3 1.7 1.7 0 00-1 1.5V21a2 2 0 11-4 0v-.1a1.7 1.7 0 00-1-1.6 1.7 1.7 0 00-1.9.3l-.1.1a2 2 0 11-2.8-2.8l.1-.1a1.7 1.7 0 00.3-1.9 1.7 1.7 0 00-1.5-1H3a2 2 0 110-4h.1a1.7 1.7 0 001.5-1 1.7 1.7 0 00-.3-1.9l-.1-.1a2 2 0 112.8-2.8l.1.1a1.7 1.7 0 001.9.3H9a1.7 1.7 0 001-1.5V3a2 2 0 114 0v.1a1.7 1.7 0 001 1.5 1.7 1.7 0 001.9-.3l.1-.1a2 2 0 112.8 2.8l-.1.1a1.7 1.7 0 00-.3 1.9V9a1.7 1.7 0 001.5 1H21a2 2 0 110 4h-.1a1.7 1.7 0 00-1.5 1z"/></svg></button>
    </div>
    <div class="pf-top">
      <div class="pf-id"><div class="pf-name">${escapeHtml(profile.name||'Tú')}</div><div class="pf-handle">${escapeHtml(profHandle())}</div></div>
      <div class="pf-avcol">
        ${tag? `<div class="pf-tag"><span>${escapeHtml(tag)}</span></div>` : ''}
        <div class="pf-avwrap"><div class="profile-av">${avatarHTML()}</div>
          <button class="pf-plus" aria-label="Cambiar foto" onclick="openProfileEdit()"><span class="pf-moon">月</span></button>
        </div>
      </div>
    </div>
    <div class="pf-stats">
      <div class="pf-stat"><div class="n">${nf(songs)}</div><div class="l">Canciones<span class="jp">曲</span></div></div>
      <div class="pf-stat"><div class="n">${nf(profMinutes())}</div><div class="l">Minutos<span class="jp">分</span></div></div>
      <div class="pf-stat"><div class="n">${nf(likes)}</div><div class="l">Me gusta<span class="jp">好</span></div></div>
    </div>
    ${bio? `<p class="pf-bio">${escapeHtml(bio)}</p>` : ''}
    <div class="pf-btns">
      <button onclick="openProfileEdit()"><svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 20h9M16.5 3.5a2.1 2.1 0 013 3L7 19l-4 1 1-4z"/></svg>Editar perfil</button>
      <button onclick="goToHistory()"><svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="M6 20V11M12 20V4M18 20v-6"/></svg>Estadísticas</button>
    </div>
    <div class="section-title" style="margin-top:0">Playlists<span class="jp">プレイリスト</span><span class="see-all" onclick="showTab('playlists')">Administrar</span></div>
    ${shown.length? `<div class="hgrid pf-pls">${shown.map(p=>`
      <div class="pf-pl" onclick="openPlaylist('${jsq(p.id)}')">
        <div class="pf-pl-a">${playlistArtHTML(p, 118, {fluid:true, radius:'0'})}</div>
        <div class="pf-pl-t">${escapeHtml(p.name)}</div><div class="pf-pl-s">${p.trackIds.length} canción(es)</div>
      </div>`).join('')}</div>` : `<p style="color:var(--text-dim);font-size:13px;">Aún no tienes playlists.</p>`}
    ${topSongs.length ? `<div class="section-title">Más escuchadas<span class="jp">人気</span></div>
      ${topSongs.map(x=>trackRow(x.t,{showAlbum:false})).join('')}` : ''}
    ${topArtists.length ? `<div class="section-title">Tus artistas<span class="jp">アーティスト</span></div>
      <div class="hgrid pf-arts">${topArtists.map(x=>`<div class="pf-ar" onclick="openArtist('${encA(x.a)}')"><div class="pf-ar-a">${artistArt(x.a,76)}</div><div class="pf-ar-n">${escapeHtml(x.a)}</div><div class="pf-ar-s">${x.n} ${x.n===1?'vez':'veces'}</div></div>`).join('')}</div>` : ''}
    ${(!topSongs.length) ? `<div class="pf-empty"><span class="jp0">聴</span><b>Aún no hay reproducciones</b><span>Escucha música y aquí aparecerán tus canciones y artistas favoritos.</span></div>` : ''}
  `;
}

function openProfileEdit(){
  document.getElementById('profileNameInput').value = profile.name || '';
  pendingPhoto = profile.photo;
  pendingBanner = profile.banner || null;
  document.getElementById('profileHandleInput').value = (profile.handle || '');
  document.getElementById('profileBioInput').value = profBio();
  document.getElementById('profileTagInput').value = profTag();
  paintBannerPreview();
  document.getElementById('photoPreview').innerHTML = avatarHTML();
  const picker = document.getElementById('featuredPicker');
  if(!playlists.length){
    picker.innerHTML = `<p style="color:var(--text-dim);font-size:13px;">Crea playlists primero para poder destacarlas aquí.</p>`;
  } else {
    picker.innerHTML = playlists.map(p=>`
      <button class="sheet-option" onclick="toggleFeatured('${p.id}')" id="feat_${p.id}" style="padding:10px 4px;">
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M4 6h11M4 12h11M4 18h6M17 12v7a2.5 2.5 0 11-2-2.4V9l5-1v9"/></svg>
        ${escapeHtml(p.name)} <span style="margin-left:auto;color:var(--accent);">${(profile.featured||[]).includes(p.id)?'✓':''}</span>
      </button>`).join('');
  }
  document.getElementById('overlayProfile').classList.add('show');
}
function paintBannerPreview(){ const b=document.getElementById('bannerPreview'); if(b) b.style.backgroundImage = pendingBanner ? `url('${pendingBanner}')` : 'none'; }
function clearBanner(){ pendingBanner = null; paintBannerPreview(); }
function handleBannerInput(e){
  const file = e.target.files[0]; e.target.value = '';
  if(!file) return;
  const img = new Image(), reader = new FileReader();
  reader.onload = ()=>{
    img.onload = ()=>{
      const W = 800, H = 360, canvas = document.createElement('canvas'); canvas.width = W; canvas.height = H;
      const ctx = canvas.getContext('2d');
      const k = Math.max(W/img.width, H/img.height), sw = W/k, sh = H/k;
      ctx.drawImage(img, (img.width-sw)/2, (img.height-sh)/2, sw, sh, 0, 0, W, H);
      pendingBanner = canvas.toDataURL('image/jpeg', 0.78);
      paintBannerPreview();
    };
    img.src = reader.result;
  };
  reader.readAsDataURL(file);
}
function toggleFeatured(id){
  profile.featured = profile.featured || [];
  if(profile.featured.includes(id)){ profile.featured = profile.featured.filter(x=>x!==id); }
  else {
    if(profile.featured.length>=3){ showToast('Máximo 3 playlists en tu perfil'); return; }
    profile.featured.push(id);
  }
  openProfileEdit();
}
function handlePhotoInput(e){
  const file = e.target.files[0];
  if(!file) return;
  const img = new Image();
  const reader = new FileReader();
  reader.onload = ()=>{
    img.onload = ()=>{
      const size = 200;
      const canvas = document.createElement('canvas');
      canvas.width = size; canvas.height = size;
      const ctx = canvas.getContext('2d');
      const s = Math.min(img.width, img.height);
      ctx.drawImage(img, (img.width-s)/2, (img.height-s)/2, s, s, 0, 0, size, size);
      pendingPhoto = canvas.toDataURL('image/jpeg', 0.85);
      document.getElementById('photoPreview').innerHTML = `<img src="${pendingPhoto}">`;
    };
    img.src = reader.result;
  };
  reader.readAsDataURL(file);
}
async function saveProfile(){
  const name = document.getElementById('profileNameInput').value.trim();
  if(name && !/^[A-Za-zÀ-ÿ .]{1,10}$/.test(name)){
    showToast('Nombre inválido: usa solo letras, espacios y puntos (máx. 10)');
    return;
  }
  const handle = document.getElementById('profileHandleInput').value.trim().replace(/^@/,'').toLowerCase();
  if(handle && !/^[a-z0-9_.]{1,20}$/.test(handle)){ showToast('Usuario inválido: solo letras, números, _ y .'); return; }
  profile.handle = handle || undefined;
  profile.bio = document.getElementById('profileBioInput').value.trim().slice(0,90);
  profile.tag = document.getElementById('profileTagInput').value.trim().slice(0,14);
  profile.banner = pendingBanner || undefined;
  profile.name = name || profile.name || 'Tú';
  profile.photo = pendingPhoto;
  await saveProfileState();
  refreshAvatarUI();
  closeOverlay('overlayProfile');
  if(activeTab==='profile'||activeTab==='home') render();
  showToast('Perfil actualizado');
}
function openPlanSheet(){ document.getElementById('overlayPlan').classList.add('show'); }
function openSettingsSheet(){
  document.getElementById('settingsAvatar').innerHTML = avatarHTML();
  document.getElementById('settingsName').textContent = profile.name || 'Tú';
  document.getElementById('overlaySettings').classList.add('show');
}
async function confirmClearHistory(){
  if(!(await askConfirm('¿Borrar tus estadísticas?', {msg:'Se borra todo tu historial de reproducción. No se puede deshacer.', ok:'Borrar', danger:true}))) return;
  historyWeeks = []; monthStats = {}; normMap = normMap; 
  await saveHistory();
  closeOverlay('overlaySettings');
  if(activeTab==='history') render();
  showToast('Estadísticas borradas');
}


/* ============ VOLUMEN PAREJO ============
   Mide una vez qué tan fuerte es cada canción y baja el volumen de las más fuertes para que todas suenen parecido.
   Solo BAJA (nunca sube), usa el volumen del reproductor y no pasa por Web Audio: así no afecta la
   reproducción en segundo plano. La medición se hace de a una canción, en pausas, y se guarda para no repetirla. */
let normMap = lsGet('celestia:norm', {}); // id de canción -> nivel medido (RMS); -1 = no se pudo medir
function normOn(){ return lsGet('celestia:norm-on', true)!==false; }
function normTarget(){
  const v = Object.values(normMap).filter(x=>x>0).sort((a,b)=>a-b);
  if(v.length<5) return 0.10;
  return Math.max(0.06, Math.min(0.14, v[Math.floor(v.length*0.35)]));
}
function normVol(t){
  if(!t || !normOn()) return 1;
  const r = normMap[t.id]; if(!(r>0)) return 1;
  return Math.max(0.3, Math.min(1, normTarget()/r));
}
const normQ = []; let normBusy = false, normDirty = false, normRampIv = null;
function normEnqueue(t, first){
  if(!t || !normOn() || normMap[t.id]!==undefined || normQ.some(x=>x.id===t.id)) return;
  if(first) normQ.unshift(t); else normQ.push(t);
  normPump();
}
function normSchedule(){
  if(!normOn()) return;
  clearTimeout(window.__normT);
  window.__normT = setTimeout(()=>{
    normEnqueue(currentTrack, true);
    for(let k=1;k<=3;k++){ const t = currentQueue[currentIndex+k]; if(t) normEnqueue(t); }
  }, 1200);
}
async function analyzeRms(t){
  const res = await fetch(t.url); const buf = await res.arrayBuffer();
  if(buf.byteLength > 80e6) return -1;
  const OAC = window.OfflineAudioContext || window.webkitOfflineAudioContext; if(!OAC) return -1;
  const oc = new OAC(1, 1, 8000); // decodifica a 8 kHz: poca memoria
  const ab = await oc.decodeAudioData(buf);
  const chans = []; for(let c=0;c<ab.numberOfChannels;c++) chans.push(ab.getChannelData(c));
  const B = 3200, n = ab.length, blocks = [];
  for(let i=0;i+B<=n;i+=B){
    let sum = 0; for(const d of chans){ for(let j=i;j<i+B;j++){ const x=d[j]; sum += x*x; } }
    blocks.push(sum/(B*chans.length));
  }
  if(!blocks.length) return -1;
  const mean = blocks.reduce((a,b)=>a+b,0)/blocks.length;
  const kept = blocks.filter(x=>x>1e-5 && x>=mean*0.1);
  if(!kept.length) return -1;
  return Math.sqrt(kept.reduce((a,b)=>a+b,0)/kept.length);
}
async function normPump(){
  if(normBusy) return; normBusy = true;
  try{
    while(normQ.length){
      const t = normQ.shift();
      if(!tracks.includes(t) || normMap[t.id]!==undefined) continue;
      let r = -1; try{ r = await analyzeRms(t); }catch(e){ r = -1; }
      normMap[t.id] = r>0 ? +r.toFixed(4) : -1; normDirty = true;
      if(currentTrack && currentTrack.id===t.id) normApplyCurrent();
      await new Promise(res=>setTimeout(res,300)); // pausa: la app no se traba mientras mide
    }
  } finally {
    normBusy = false;
    if(normDirty){ normDirty = false; lsSet('celestia:norm', normMap); }
  }
}
function normApplyCurrent(){
  if(!currentTrack || fadeInIv || sleepFadeIv || crossfading || xf || swapPending) return;
  const target = normVol(currentTrack), el = audio; if(Math.abs(el.volume-target)<0.01) return;
  clearInterval(normRampIv);
  const v0 = el.volume, t0 = performance.now(), D = 700;
  normRampIv = setInterval(()=>{
    const k = Math.min(1,(performance.now()-t0)/D);
    if(el!==audio || sleepFadeIv || crossfading){ clearInterval(normRampIv); return; }
    el.volume = v0 + (target-v0)*k;
    if(k>=1) clearInterval(normRampIv);
  }, 30);
}
/* ============ APARIENCIA: tonos de gris ============ */
const TONES = [
  {id:'carbon',  name:'Carbón',  sw:'#2a2526'},
  {id:'grafito', name:'Grafito', sw:'#3a3a3b'},
  {id:'ceniza',  name:'Ceniza',  sw:'#4d4d4f'},
  {id:'tinta',   name:'Tinta',   sw:'#101010'}
];

function toneNow(){ const t = lsGet('celestia:tone','carbon'); return TONES.some(x=>x.id===t) ? t : 'carbon'; }
function applyTone(){
  const t = toneNow(); document.documentElement.setAttribute('data-tone', t);
  try{ const m = document.querySelector('meta[name="theme-color"]'); if(m) m.setAttribute('content', getComputedStyle(document.documentElement).getPropertyValue('--bg').trim()||'#0A0909'); }catch(e){}
}
function setTone(id){ lsSet('celestia:tone', id); applyTone(); render(); }
try{ applyTone(); }catch(e){}
function toggleNorm(){
  const on = !normOn(); lsSet('celestia:norm-on', on);
  if(on) normSchedule(); else { clearInterval(normRampIv); normQ.length = 0; }
  try{ clearInterval(fadeInIv); fadeInIv = null; if(!sleepFadeIv) audio.volume = normVol(currentTrack); }catch(e){}
  render(); showToast(on ? 'Volumen parejo activado' : 'Volumen parejo desactivado');
}


