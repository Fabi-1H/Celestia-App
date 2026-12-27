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
      ${(profile.bannerAnim && bannerAnimURL)? bannerMediaHTML(profile.bannerAnim, bannerAnimURL) : ''}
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
  placeBannerMedia(main.querySelector('.pf-banner'));
}

let pendingFeatured = [];
function peCount(id){
  const el=document.getElementById(id), c=document.getElementById('cnt_'+id);
  if(el&&c){ c.textContent = el.value.length+'/'+el.maxLength; c.classList.toggle('full', el.value.length>=el.maxLength); }
}
function peInput(el){
  // limpia en vivo lo que no se permite, así no hay errores al guardar
  if(el.id==='profileNameInput') el.value = el.value.replace(/[^A-Za-zÀ-ÿ .]/g,'');
  if(el.id==='profileHandleInput') el.value = el.value.replace(/^@/,'').toLowerCase().replace(/[^a-z0-9_.]/g,'');
  peCount(el.id);
}
function paintFeatured(){
  const picker = document.getElementById('featuredPicker');
  document.getElementById('featCount').textContent = pendingFeatured.length+'/3';
  if(!playlists.length){
    picker.innerHTML = `<p class="pe-empty">Crea playlists primero para poder destacarlas aquí.</p>`;
    return;
  }
  picker.innerHTML = playlists.map(p=>{
    const on = pendingFeatured.includes(p.id);
    return `<button type="button" class="pe-chip${on?' on':''}" id="feat_${p.id}" onclick="toggleFeatured('${p.id}')">${on?'<span class="pe-ck">✓</span>':''}<span class="pe-chip-n">${escapeHtml(p.name)}</span></button>`;
  }).join('');
}
function openProfileEdit(){
  document.getElementById('profileNameInput').value = profile.name || '';
  pendingPhoto = profile.photo;
  dropPendingAnimURL();
  pendingBanner = profile.banner || null;
  pendingBannerAnim = (profile.bannerAnim && bannerAnimURL) ? Object.assign({}, profile.bannerAnim, {url:bannerAnimURL}) : null;
  pendingFeatured = (profile.featured||[]).filter(id=>playlists.some(p=>p.id===id)).slice(0,3);
  document.getElementById('profileHandleInput').value = (profile.handle || '');
  document.getElementById('profileBioInput').value = profBio();
  document.getElementById('profileTagInput').value = profTag();
  ['profileNameInput','profileHandleInput','profileBioInput','profileTagInput'].forEach(peCount);
  paintBannerPreview();
  document.getElementById('photoPreview').innerHTML = avatarHTML();
  paintFeatured();
  const sh = document.querySelector('#overlayProfile .sheet'); if(sh) sh.scrollTop = 0;
  document.getElementById('overlayProfile').classList.add('show');
}
/* ---- banner animado: se guarda el archivo original (IndexedDB) y solo la zona elegida (x,y,w,h en fracciones) ---- */
const BN_BLANK = 'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7'; // póster transparente: evita el icono gris de "play" de Android mientras carga
const BANNER_ANIM_MAX = 6*1024*1024, BANNER_ANIM_SECS = 10;
function bannerMediaHTML(a, url){
  const d = `data-crop='${JSON.stringify({iw:a.iw,ih:a.ih,x:a.x,y:a.y,w:a.w,h:a.h})}'`;
  return a.kind==='video'
    ? `<video class="bn-media" src="${url}" poster="${BN_BLANK}" ${d} muted loop autoplay playsinline preload="auto" disablepictureinpicture></video>`
    : `<img class="bn-media" src="${url}" ${d} alt="">`;
}
function placeBannerMedia(box){
  const m = box && box.querySelector('.bn-media'); if(!m) return;
  const W = box.clientWidth, H = box.clientHeight; if(!W || !H) return;
  let c; try{ c = JSON.parse(m.dataset.crop); }catch(e){ return; }
  const rw = c.w*c.iw, rh = c.h*c.ih, k = Math.max(W/rw, H/rh);
  const cx = (c.x+c.w/2)*c.iw, cy = (c.y+c.h/2)*c.ih;
  const w = c.iw*k, h = c.ih*k;
  m.style.width = w+'px'; m.style.height = h+'px';
  m.style.left = Math.min(0, Math.max(W-w, W/2-cx*k))+'px';
  m.style.top  = Math.min(0, Math.max(H-h, H/2-cy*k))+'px';
  if(!m._wired){
    m._wired = true;
    const show = ()=>m.classList.add('on');
    if(m.tagName==='VIDEO'){ m.addEventListener('loadeddata', show); m.addEventListener('playing', show); if(m.readyState>=2) show(); }
    else { m.addEventListener('load', show); if(m.complete && m.naturalWidth) show(); }
  }
  if(m.tagName==='VIDEO'){ m.muted = true; const pr = m.play && m.play(); if(pr && pr.catch) pr.catch(()=>{}); }
}
window.addEventListener('resize', ()=>document.querySelectorAll('.pf-banner,.pe-banner').forEach(placeBannerMedia));
async function loadBannerAnim(){
  if(bannerAnimURL){ try{ URL.revokeObjectURL(bannerAnimURL); }catch(e){} bannerAnimURL = null; }
  if(!profile || !profile.bannerAnim) return;
  const rec = await idbGetMedia('banner');
  if(rec && rec.blob) bannerAnimURL = URL.createObjectURL(rec.blob);
}
function dropPendingAnimURL(){
  if(pendingBannerAnim && pendingBannerAnim.blob && pendingBannerAnim.url){ try{ URL.revokeObjectURL(pendingBannerAnim.url); }catch(e){} }
}
function paintBannerPreview(){
  const b=document.getElementById('bannerPreview'); if(!b) return;
  b.querySelectorAll('.bn-media').forEach(n=>n.remove());
  if(pendingBannerAnim && pendingBannerAnim.url){ b.insertAdjacentHTML('afterbegin', bannerMediaHTML(pendingBannerAnim, pendingBannerAnim.url)); placeBannerMedia(b); }
  b.style.backgroundImage = pendingBanner ? `url('${pendingBanner}')` : 'none';
  b.classList.toggle('has', !!pendingBanner);
  const x=document.getElementById('bannerClear'); if(x) x.style.display = pendingBanner ? 'flex' : 'none';
}
function clearBanner(){ dropPendingAnimURL(); pendingBanner = null; pendingBannerAnim = null; paintBannerPreview(); }
async function handleBannerInput(e){
  const file = e.target.files[0]; e.target.value = '';
  if(!file) return;
  const isVideo = /^video\//.test(file.type);
  let animated = isVideo || file.type==='image/gif';
  if(!animated && file.type==='image/webp'){
    try{ animated = /ANIM/.test(String.fromCharCode.apply(null, new Uint8Array(await file.slice(0,4096).arrayBuffer()))); }catch(_){}
  }
  if(animated && file.size > BANNER_ANIM_MAX){
    showToast('Pesa '+(file.size/1048576).toFixed(1)+' MB: el máximo para un banner animado es '+(BANNER_ANIM_MAX/1048576)+' MB');
    return;
  }
  openCrop(file, {title:'Recortar banner', aspect:800/360, outW:800, outH:360, quality:0.8,
    hint: animated ? 'Se verá animado. Elige la parte que quieres mostrar' : 'Elige la parte del banner que quieres mostrar',
    anim: animated ? (isVideo?'video':'image') : null, maxSeconds:BANNER_ANIM_SECS,
    onDone:(url, extra)=>{
      dropPendingAnimURL();
      if(extra && extra.anim) pendingBannerAnim = Object.assign({}, extra.anim, {url:URL.createObjectURL(file), blob:file});
      else pendingBannerAnim = null;
      pendingBanner = url; paintBannerPreview();
    }});
}
function toggleFeatured(id){
  if(pendingFeatured.includes(id)){ pendingFeatured = pendingFeatured.filter(x=>x!==id); }
  else {
    if(pendingFeatured.length>=3){ showToast('Máximo 3 playlists en tu perfil'); return; }
    pendingFeatured.push(id);
  }
  paintFeatured();
}
function handlePhotoInput(e){
  const file = e.target.files[0]; e.target.value = '';
  if(!file) return;
  openCrop(file, {title:'Recortar foto', aspect:1, outW:320, outH:320, quality:0.88, circle:true, hint:'Elige cómo se verá tu foto',
    onDone:(url)=>{ pendingPhoto = url; document.getElementById('photoPreview').innerHTML = `<img src="${url}">`; }});
}

/* ============ RECORTADOR DE IMÁGENES (foto de perfil y banner) ============
   openCrop(archivo, {aspect, outW, outH, quality, circle, title, hint, anim:null|'image'|'video', maxSeconds, onDone(dataURL, extra)})
   La imagen se arrastra y se acerca (pellizco, rueda o deslizador); al terminar se recorta
   exactamente lo que se ve en el recuadro. Si el archivo es animado (GIF, WebP animado o video),
   dataURL es solo un cuadro fijo y extra.anim lleva la zona elegida (x,y,w,h en fracciones del original). */
let __crop = null;
function openCrop(file, o){
  const url = URL.createObjectURL(file);
  const fail = (m)=>{ URL.revokeObjectURL(url); showToast(m); };
  if(o.anim==='video'){
    const v = document.getElementById('cropVid');
    v.onloadeddata = ()=>{
      if(o.maxSeconds && v.duration > o.maxSeconds+0.5){ fail('El video dura '+Math.round(v.duration)+' s: el máximo es '+o.maxSeconds+' s'); return; }
      if(!v.videoWidth){ fail('No se pudo abrir ese video'); return; }
      cropStart(v, v, url, o, v.videoWidth, v.videoHeight);
    };
    v.onerror = ()=>fail('No se pudo abrir ese video');
    v.muted = true; v.loop = true; v.playsInline = true; v.src = url;
    return;
  }
  const img = new Image();
  img.onload = ()=>{ cropStart(img, document.getElementById('cropImg'), url, o, img.naturalWidth, img.naturalHeight); };
  img.onerror = ()=>fail('No se pudo abrir esa imagen');
  img.src = url;
}
function cropStart(el, view, url, o, iw, ih){
  const st = document.getElementById('cropStage');
  const im = document.getElementById('cropImg'), vd = document.getElementById('cropVid');
  __crop = {el, view, url, o, iw, ih, zoom:1, ox:0, oy:0, sc:1, sw:0, sh:0, ptr:new Map(), pinch:0};
  document.getElementById('cropTitle').textContent = o.title || 'Recortar imagen';
  document.getElementById('cropHint').textContent = o.hint || 'Arrastra para mover y pellizca para acercar';
  st.style.setProperty('--ar', o.aspect);
  st.classList.toggle('circle', !!o.circle);
  document.getElementById('cropZoom').value = 1;
  if(view===im){ im.src = url; im.style.display = 'block'; vd.style.display = 'none'; }
  else { vd.style.display = 'block'; im.style.display = 'none'; try{ vd.play(); }catch(_){} }
  view.style.width = iw+'px'; view.style.height = ih+'px';
  document.getElementById('overlayCrop').classList.add('show');
  requestAnimationFrame(()=>requestAnimationFrame(()=>{ cropLayout(true); }));
  cropBind(st);
}
function cropLayout(center){
  const c = __crop; if(!c) return;
  const st = document.getElementById('cropStage');
  c.sw = st.clientWidth; c.sh = st.clientHeight;
  if(!c.sw || !c.sh) return;
  const base = Math.max(c.sw/c.iw, c.sh/c.ih);
  c.sc = base*c.zoom;
  if(center){ c.ox = (c.sw-c.iw*c.sc)/2; c.oy = (c.sh-c.ih*c.sc)/2; }
  cropApply();
}
function cropApply(){
  const c = __crop; if(!c) return;
  c.ox = Math.min(0, Math.max(c.sw-c.iw*c.sc, c.ox));
  c.oy = Math.min(0, Math.max(c.sh-c.ih*c.sc, c.oy));
  c.view.style.transform = `translate(${c.ox}px,${c.oy}px) scale(${c.sc})`;
}
function cropSetZoom(z, cx, cy){
  const c = __crop; if(!c || !c.sw) return;
  z = Math.min(4, Math.max(1, z));
  if(cx==null){ cx = c.sw/2; cy = c.sh/2; }
  const base = Math.max(c.sw/c.iw, c.sh/c.ih);
  const px = (cx-c.ox)/c.sc, py = (cy-c.oy)/c.sc;     // punto de la imagen bajo el dedo
  c.zoom = z; c.sc = base*z;
  c.ox = cx-px*c.sc; c.oy = cy-py*c.sc;
  document.getElementById('cropZoom').value = z;
  cropApply();
}
function cropBind(st){
  if(st.__bound) return; st.__bound = true;
  const pos = (e)=>{ const r = st.getBoundingClientRect(); return {x:e.clientX-r.left, y:e.clientY-r.top}; };
  st.addEventListener('pointerdown', e=>{
    if(!__crop) return;
    try{ st.setPointerCapture(e.pointerId); }catch(_){}
    __crop.ptr.set(e.pointerId, pos(e));
    __crop.pinch = 0;
  });
  st.addEventListener('pointermove', e=>{
    const c = __crop; if(!c || !c.ptr.has(e.pointerId)) return;
    const prev = c.ptr.get(e.pointerId), cur = pos(e);
    c.ptr.set(e.pointerId, cur);
    if(c.ptr.size===1){
      c.ox += cur.x-prev.x; c.oy += cur.y-prev.y; cropApply();
    } else if(c.ptr.size>=2){
      const [a,b] = [...c.ptr.values()];
      const d = Math.hypot(a.x-b.x, a.y-b.y), mx=(a.x+b.x)/2, my=(a.y+b.y)/2;
      if(c.pinch) cropSetZoom(c.zoom*d/c.pinch, mx, my);
      c.pinch = d;
    }
  });
  const up = e=>{ if(!__crop) return; __crop.ptr.delete(e.pointerId); __crop.pinch = 0; };
  st.addEventListener('pointerup', up); st.addEventListener('pointercancel', up);
  st.addEventListener('wheel', e=>{ if(!__crop) return; e.preventDefault(); const p = pos(e); cropSetZoom(__crop.zoom*(e.deltaY<0?1.1:0.9), p.x, p.y); }, {passive:false});
}
function cropEnd(){
  if(__crop){ try{ URL.revokeObjectURL(__crop.url); }catch(_){} }
  __crop = null;
  const im = document.getElementById('cropImg'), vd = document.getElementById('cropVid');
  im.removeAttribute('src');
  try{ vd.pause(); }catch(_){}
  vd.removeAttribute('src'); try{ vd.load(); }catch(_){}
  vd.onloadeddata = vd.onerror = null;
}
function cropCancel(){ closeOverlay('overlayCrop'); setTimeout(cropEnd, 350); }
function cropDone(){
  const c = __crop; if(!c) return;
  const o = c.o;
  const cv = document.createElement('canvas'); cv.width = o.outW; cv.height = o.outH;
  const ctx = cv.getContext('2d');
  ctx.fillStyle = '#111'; ctx.fillRect(0,0,o.outW,o.outH);
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(c.el, -c.ox/c.sc, -c.oy/c.sc, c.sw/c.sc, c.sh/c.sc, 0, 0, o.outW, o.outH);
  let url = '';
  try{ url = cv.toDataURL('image/jpeg', o.quality||0.85); }catch(e){ showToast('No se pudo recortar la imagen'); return; }
  const extra = o.anim ? {anim:{kind:o.anim, mime:'', iw:c.iw, ih:c.ih, x:-c.ox/c.sc/c.iw, y:-c.oy/c.sc/c.ih, w:c.sw/c.sc/c.iw, h:c.sh/c.sc/c.ih}} : null;
  closeOverlay('overlayCrop');
  try{ o.onDone && o.onDone(url, extra); }catch(e){}
  setTimeout(cropEnd, 350);
}
window.addEventListener('resize', ()=>{ if(__crop) cropLayout(false); });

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
  profile.featured = pendingFeatured.slice(0,3);
  // banner animado: archivo nuevo, el mismo de antes, o ninguno
  if(pendingBannerAnim && pendingBannerAnim.blob){
    const ok = await idbPutMedia('banner', pendingBannerAnim.blob);
    if(ok){
      const m = pendingBannerAnim;
      profile.bannerAnim = {kind:m.kind, mime:(m.blob.type||''), iw:m.iw, ih:m.ih, x:m.x, y:m.y, w:m.w, h:m.h};
      await loadBannerAnim();
    } else { profile.bannerAnim = undefined; showToast('No se pudo guardar el banner animado; se usó una imagen fija'); }
  } else if(!pendingBannerAnim && profile.bannerAnim){
    profile.bannerAnim = undefined; await idbDeleteMedia('banner'); await loadBannerAnim();
  }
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


