/* ============ NAVEGACIÓN DE TABS ============ */
const TAB_ORDER = ['home','songs','following','podcasts'];
function showTab(tab){
  const oldTab = activeTab;
  activeTab = tab;
  try{ syncTabsBar(); }catch(e){} // la píldora reacciona al instante, sin esperar a que termine la salida del contenido
  document.querySelectorAll('.tab').forEach(t=>t.classList.toggle('active', t.dataset.tab===tab));
  const navTab = (tab==='following') ? 'home' : tab; // Siguiendo vive dentro de Inicio
  document.querySelectorAll('nav.bottom button').forEach(b=>b.classList.toggle('active', b.dataset.tab===navTab || (navTab!=='home'&&navTab!=='search'&&b.dataset.tab==='playlists')));
  document.getElementById('tabsBar').style.display = (tab==='search'||tab==='history'||tab==='playlists')? 'none':'flex';
  const oldIdx = TAB_ORDER.indexOf(oldTab), newIdx = TAB_ORDER.indexOf(tab);
  const dir = (oldIdx>=0 && newIdx>=0 && newIdx!==oldIdx) ? (newIdx>oldIdx?1:-1) : 0;
  const main = document.getElementById('main');
  if(dir!==0 && main.childElementCount){
    // el contenido de la pestaña anterior se va hacia un lado y el de la nueva entra por el otro,
    // como en Spotify — en vez de reemplazarse de golpe
    main.classList.remove('anim','tab-in-l','tab-in-r');
    void main.offsetWidth;
    main.classList.add(dir>0 ? 'tab-out-l' : 'tab-out-r');
    setTimeout(()=>{
      main.classList.remove('tab-out-l','tab-out-r');
      window.__tabSlideDir = dir;
      render();
    }, 130);
  } else {
    render();
  }
}


/* detalles en japonés bajo demanda: añade el texto japonés a los encabezados conocidos */
const JP_TITLES = {'Lo más reciente de tus artistas':'最新','Artistas que sigues':'フォロー中','Tu semana':'今週','Artistas':'アーティスト','Álbumes':'アルバム','Tus podcasts':'ポッドキャスト','Tus playlists':'プレイリスト','Playlists':'プレイリスト','Canciones':'曲','Populares':'人気','Canciones más reproducidas':'人気の曲','Artistas más reproducidos':'人気のアーティスト','Más de este artista':'もっと'};
function decorateJP(){
  try{
    document.querySelectorAll('#main .section-title, #main .ar-h').forEach(el=>{
      if(el.querySelector('.jp')) return;
      const n = el.firstChild; if(!n || n.nodeType!==3) return;
      const jp = JP_TITLES[n.nodeValue.trim()]; if(!jp) return;
      const sp = document.createElement('span'); sp.className='jp'; sp.textContent = jp; const w = document.createElement('span'); w.className='st-txt'; n.replaceWith(w); n.nodeValue = n.nodeValue.trim(); w.append(n, sp);
    });
  }catch(e){}
}

/* ===== entrar/salir de pantallas: la pantalla que se va se desliza y desvanece mientras la nueva entra ===== */
function navDirection(){
  if(window.__navBack){ window.__navBack = false; return -1; }
  const sn = navSnap(), top = navStack[navStack.length-1];
  if(!top || top.key===sn.key) return 0;
  if(navStack.length>1 && navStack[navStack.length-2].key===sn.key) return -1; // volver
  const newBase = NAV_BASE.includes(sn.tab), oldBase = NAV_BASE.includes(top.tab);
  if(newBase) return oldBase ? 0 : -1;
  return 1; // entrar a una pantalla de detalle
}
function navGhost(main, dir, scrollTop){
  try{
    document.querySelectorAll('.nav-ghost').forEach(g=>g.remove());
    if(!main.firstChild || main.childElementCount>400) return; // listas enormes: se omite para no costar rendimiento
    const r = main.getBoundingClientRect();
    const g = main.cloneNode(false);
    g.removeAttribute('id'); g.className = 'nav-ghost '+(dir>0?'out-l':'out-r');
    g.style.cssText += `;position:fixed;left:${r.left}px;top:${r.top}px;width:${r.width}px;height:${r.height}px;`;
    while(main.firstChild) g.appendChild(main.firstChild); // se mueven los nodos (no se copian): es barato
    main.parentNode.insertBefore(g, main.nextSibling);
    g.scrollTop = scrollTop;
    setTimeout(()=>g.remove(), 260);
  }catch(e){}
}
/* ===== píldoras con indicador deslizante (misma animación que Música ⇄ Siguiendo) ===== */
function placePill(seg, instant){
  const th = seg.querySelector('.pill-thumb'); const act = seg.querySelector('button.active');
  if(!th || !act) return;
  if(instant){ th.style.transition = 'none'; }
  th.style.left = act.offsetLeft+'px'; th.style.width = act.offsetWidth+'px'; th.style.opacity = '1';
  if(instant){ void th.offsetWidth; th.style.transition = ''; }
  if(seg.scrollWidth>seg.clientWidth+2){ // si la fila se desplaza, el activo queda centrado
    seg.scrollTo({left: Math.max(0, act.offsetLeft-(seg.clientWidth-act.offsetWidth)/2), behavior: instant?'auto':'smooth'});
  }
}
function slidePill(btn){
  const seg = btn.closest('.pill-seg'); if(!seg) return;
  seg.querySelectorAll('button').forEach(b=>b.classList.toggle('active', b===btn));
  placePill(seg,false);
}
function initPills(){ document.querySelectorAll('.pill-seg').forEach(seg=>placePill(seg,true)); }
window.addEventListener('resize', ()=>{ try{ initPills(); }catch(e){} });
function statsWeek(i,btn){
  if(window.__histWeekIdx===i) return;
  window.__histWeekIdx = i; slidePill(btn);
  setTimeout(()=>{ if(activeTab==='history') render(); }, 360); // deja que el indicador termine de deslizarse antes de cambiar los datos
}
function setPodShow(key,btn){
  if(window.__podShow===key) return;
  window.__podShow = key; window.__podAnim = true; slidePill(btn);
  setTimeout(()=>{ if(activeTab==='podcasts') render(true); }, 300);
}
function render(soft){
  __aCache = null;
  const r = renderCore(soft);
  decorateJP();
  try{ settleUI(); }catch(e){}
  try{ navTrack(); syncBackTrap(); }catch(e){}
  try{ initPills(); }catch(e){}
  return r;
}
function renderCore(soft){
  const main = document.getElementById('main');
  const navKey = activeTab+'|'+(activeTab==='albumDetail'?window.currentAlbumIdx:'')+'|'+(activeTab==='artistDetail'?window.currentArtist:'');
  const navChanged = navKey!==window.__lastNavKey;
  const prevScroll = main.scrollTop;
  const navDir = navChanged ? navDirection() : 0;
  if(navChanged){ window.__lastNavKey = navKey; main.scrollTop = 0; } // pantalla nueva: siempre arranca arriba
  window.__lastRenderNavigated = navChanged;
  const animate = (soft!==true) && navChanged; // refrescar la misma pantalla = cambio silencioso, sin parpadeo
  window.__softNow = !animate;
  main.onscroll = null; // la barra que aparece al bajar la vuelve a enganchar cada pantalla que la usa
  syncTabsBar();
  if(animate){
    const dir = window.__tabSlideDir; window.__tabSlideDir = null;
    main.classList.remove('anim','tab-in-l','tab-in-r','nav-push','nav-pop'); void main.offsetWidth;
    if(dir){ main.classList.add(dir===1 ? 'tab-in-r' : 'tab-in-l'); }
    else if(navDir!==0){ main.classList.add(navDir>0 ? 'nav-push' : 'nav-pop'); }
    else main.classList.add('anim');
  }
  const detailScreens = ['search','messages','playlistDetail','artistDetail','albumDetail','likedDetail','autoDetail','profile','appSettings','recentAdded','statsDetail','history','recent'];
  const isDetail = detailScreens.includes(activeTab);
  document.body.classList.toggle('no-stars', isDetail);
  { const tb = document.getElementById('tabsBar'); if(tb) tb.style.display = (isDetail || activeTab==='playlists') ? 'none' : 'flex'; }
  document.querySelector('header.top').style.display = isDetail ? 'none' : 'flex';
  main.style.paddingTop = isDetail ? 'calc(6px + var(--sai-t,env(safe-area-inset-top)))' : '6px';
  if(activeTab==='home') return renderHome(main);
  if(activeTab==='following') return renderFollowing(main);
  if(activeTab==='messages') return renderMessages(main);
  if(activeTab==='songs') return renderSongs(main);
  if(activeTab==='artists') return renderArtists(main);
  if(activeTab==='albums') return renderAlbums(main);
  if(activeTab==='playlists') return renderPlaylists(main);
  if(activeTab==='podcasts') return renderPodcasts(main);
  if(activeTab==='history') return renderHistory(main);
  if(activeTab==='recent') return renderRecent(main);
  if(activeTab==='appSettings') return renderAppSettings(main);
  if(activeTab==='recentAdded') return renderRecentAdded(main);
  if(activeTab==='statsDetail') return renderStatsDetail(main);
  if(activeTab==='search') return renderSearch(main);
  if(activeTab==='playlistDetail') return renderPlaylistDetail(main);
  if(activeTab==='artistDetail') return renderArtistDetail(main);
  if(activeTab==='albumDetail') return renderAlbumDetail(main);
  if(activeTab==='likedDetail') return renderLikedDetail(main);
  if(activeTab==='autoDetail') return renderAutoDetail(main);
  if(activeTab==='profile') return renderProfileView(main);
}
function renderAll(){ render(); renderMini(); }
function renderSoft(){ render(true); renderMini(); }

function emptyState(icon, title, text, btnLabel){
  if(typeof noteIcon!=='undefined' && icon===noteIcon) icon = CELESTIAL_ICON;
  return `<div class="empty">${icon}<h3>${title}</h3><p>${text}</p><span class="jp-note" aria-hidden="true">静かな夜</span>
  ${btnLabel? `<button class="btn" onclick="openImport()">${btnLabel}</button>`:''}</div>`;
}
const CELESTIAL_ICON = `<svg width="56" height="56" viewBox="0 0 24 24" fill="none" stroke="#5C5254" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="M20 14.5A8.5 8.5 0 019.5 4a8.5 8.5 0 1010.5 10.5z"/><path d="M17.5 3.5v3M16 5h3M20.6 8.6v2M19.6 9.6h2"/></svg>`;
const noteIcon = `<svg width="52" height="52" viewBox="0 0 24 24" fill="none" stroke="#5C5C61" stroke-width="1.6"><path d="M9 18V5l12-2v13M9 9l12-2M9 18a3 3 0 11-6 0 3 3 0 016 0zM21 16a3 3 0 11-6 0 3 3 0 016 0z"/></svg>`;

function trackArt(t, size, lazy){
  const L = lazy ? ' loading="lazy" decoding="async"' : '';
  if(!t) return `<span class="art-ph"><svg width="${size*0.45}" height="${size*0.45}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6"><path d="M9 18V5l12-2v13M9 9l12-2M9 18a3 3 0 11-6 0 3 3 0 016 0zM21 16a3 3 0 11-6 0 3 3 0 016 0z"/></svg></span>`;
  const au = t.cover ? null : artistImages[akey(t.artist)];
  if(au) return `<img src="${au}"${L}>`;
  return t.cover ? `<img src="${t.cover}"${L}>` : `<span class="art-ph"><svg width="${size*0.45}" height="${size*0.45}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6"><path d="M9 18V5l12-2v13M9 9l12-2M9 18a3 3 0 11-6 0 3 3 0 016 0zM21 16a3 3 0 11-6 0 3 3 0 016 0z"/></svg></span>`;
}

function trackRow(t, opts={}){
  return `<div class="row ${currentTrack && currentTrack.id===t.id?'playing':''}" data-tid="${escapeHtml(t.id)}" ${opts.animStyle?`style="${opts.animStyle}"`:''} onclick="playTrack('${jsq(t.id)}', ${opts.queueExpr||"'all'"})">
    <div class="art">${trackArt(t,46,true)}</div>
    <div class="meta"><div class="t">${escapeHtml(t.title)}</div><div class="s">${escapeHtml(t.artist)} ${opts.showAlbum?'• '+escapeHtml(t.album):''}</div></div>
    <button class="row-menu" onclick="event.stopPropagation();openTrackMenu('${jsq(t.id)}', '${opts.playlistId||''}')">
      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="5" r="1.5"/><circle cx="12" cy="12" r="1.5"/><circle cx="12" cy="19" r="1.5"/></svg>
    </button>
  </div>`;
}

function buildQuickAccess(){
  const items = [];
  items.push({type:'liked', name:'Tus me gusta'});
  playlists.slice(0,5).forEach(p=> items.push({type:'playlist', id:p.id, name:p.name}));
  return items.slice(0,6);
}
function quickTileArt(item){
  if(item.type==='liked'){
    return `<div class="quick-art heart"><svg width="24" height="24" viewBox="0 0 24 24" fill="#fff" stroke="none"><path d="M12 21s-7.5-4.8-10-9.3C.5 8 2 4.5 5.5 4 8 3.6 10 5 12 7.5 14 5 16 3.6 18.5 4 22 4.5 23.5 8 22 11.7 19.5 16.2 12 21 12 21z"/></svg></div>`;
  }
  const p = playlists.find(pl=>pl.id===item.id);
  if(!p) return `<div class="quick-art">${noteIcon}</div>`;
  return playlistArtHTML(p, 54, {radius:'0px'}).replace('class="art"','class="quick-art"');
}
/* ============ INICIO (rediseño) ============ */
function heroTrack(){
  if(currentTrack && !currentTrack.isPodcast) return currentTrack;
  const rp = (recentPlays||[]).slice().reverse();
  for(const r of rp){ const t = tracks.find(x=>x.id===(r.trackId||r.id)); if(t && !t.isPodcast) return t; }
  return musicTracks().slice().sort((a,b)=>b.addedAt-a.addedAt)[0] || null;
}
function homeHeroHTML(){
  const t = heroTrack(); if(!t) return '';
  const isCur = !!(currentTrack && currentTrack.id===t.id);
  const pct = (isCur && audio.duration && isFinite(audio.duration)) ? Math.min(100, audio.currentTime/audio.duration*100) : 0;
  const cur = isCur ? fmtTime(audio.currentTime||0) : '0:00';
  const dur = isCur ? fmtTime((audio.duration && isFinite(audio.duration))? audio.duration : (t.duration||0)) : fmtTime(t.duration||0);
  const label = isCur ? 'Continuar' : 'Última canción';
  const labelJp = isCur ? '続き' : '前回';
  return `<div class="hm-hero-art" onclick="openPlayer()">${trackArt(t,120)}</div>
    <div class="hm-hero-body">
      <div class="hm-hero-lab"><span>${label}</span><span class="jp">${labelJp}</span></div>
      <div class="hm-hero-title" onclick="openPlayer()">${escapeHtml(t.title)}</div>
      <div class="hm-hero-sub">${escapeHtml(t.artist||'')}</div>
      <div class="hm-hero-ctl">
        <button class="hm-play" aria-label="Reproducir o pausar" onclick="homeHeroPlay()">
          <svg class="i-play" width="20" height="20" viewBox="0 0 24 24" fill="currentColor"><path d="M7 5l12 7-12 7V5z"/></svg>
          <svg class="i-pause" width="20" height="20" viewBox="0 0 24 24" fill="currentColor"><rect x="6" y="5" width="4" height="14" rx="1"/><rect x="14" y="5" width="4" height="14" rx="1"/></svg>
        </button>
        <div class="hm-prog"><div class="hm-prog-bar"><i id="hmBar" style="width:${pct}%"></i></div>
          <div class="hm-prog-t"><span id="hmCur">${cur}</span><span id="hmDur">${dur}</span></div></div>
      </div>
    </div>
    <div class="hm-eq" aria-hidden="true"><i></i><i></i><i></i><i></i></div>`;
}
function homeHeroRefresh(){
  const el = document.getElementById('hmHero'); if(!el) return;
  el.innerHTML = homeHeroHTML();
}
function homeHeroPlay(){
  if(currentTrack && !currentTrack.isPodcast){ togglePlay(); return; }
  const t = heroTrack(); if(t) playTrack(t.id,'all');
}
function homeTick(){ // llamado desde onAudioTimeUpdate (solo si la app está visible)
  const bar = document.getElementById('hmBar'); if(!bar) return;
  const pct = (audio.duration && isFinite(audio.duration))? Math.min(100, audio.currentTime/audio.duration*100) : 0;
  bar.style.width = pct+'%';
  const c=document.getElementById('hmCur'), d=document.getElementById('hmDur');
  if(c) c.textContent = fmtTime(audio.currentTime||0);
  if(d) d.textContent = fmtTime(audio.duration||0);
}
function homeWeekCardHTML(){
  const w = historyWeeks[historyWeeks.length-1];
  if(!w || w.weekKey!==isoWeekKey() || !(w.totalSeconds>0 || Object.keys(w.plays||{}).length)) return '';
  const mins = Math.round((w.totalSeconds||0)/60);
  const ds = (w.daySeconds||[0,0,0,0,0,0,0]); const mx = Math.max(1,...ds);
  const today = (new Date().getDay()+6)%7;
  const dn = ['L','M','M','J','V','S','D'];
  const ta = mergedArtistPlays(w)[0];
  const tt = topTracksThisWeek(1)[0];
  const bars = ds.map((v,i)=>`<div class="hm-day ${i===today?'now':''}"><i style="height:${Math.max(6, Math.round(v/mx*100))}%"></i><span>${dn[i]}</span></div>`).join('');
  return `<div class="hm-week" onclick="goToHistory()">
    <div class="hm-week-l">
      <div class="hm-week-lab">Esta semana<span class="jp">今週</span></div>
      <div class="hm-week-num">${mins}<small> min</small></div>
      <div class="hm-week-facts">
        ${ta?`<div><b>${escapeHtml(ta[0])}</b><span>artista más escuchado</span></div>`:''}
        ${tt?`<div><b>${escapeHtml(tt.track.title)}</b><span>canción más escuchada</span></div>`:''}
      </div>
    </div>
    <div class="hm-days">${bars}</div>
  </div>`;
}
function renderHome(main){
  if(musicTracks().length===0){
    main.innerHTML = emptyState(noteIcon,'Tu biblioteca está vacía','Importa canciones desde el almacenamiento de tu celular para empezar a escuchar.','Importar música');
    return;
  }
  const quick = buildQuickAccess().slice(0,4);
  const recents = musicTracks().slice().sort((a,b)=>b.addedAt-a.addedAt).slice(0,8);
  const totals = artistPlayTotals();
  const artistsAll = getArtists().sort((a,b)=> (totals[akey(b)]||0)-(totals[akey(a)]||0) || a.localeCompare(b)); // los que más escuchas primero
  const artistsList = artistsAll.slice(0,8);
  const stages = stageList();
  const albumsTop = getAlbums().map((al,idx)=>({al, idx, plays: al.tracks.reduce((n,t)=>n+trackPlayCount(t.id),0)}))
    .filter(x=>!isUnknownName(x.al.album))
    .sort((a,b)=> b.plays-a.plays || a.al.album.localeCompare(b.al.album)).slice(0,8);
  const hr = new Date().getHours();
  const greet = hr<12 ? 'Buenos días' : (hr<20 ? 'Buenas tardes' : 'Buenas noches');
  const greetJp = hr<12 ? 'おはよう' : (hr<20 ? 'こんにちは' : 'こんばんは');
  const box = (title, jp, more, inner, cls='') => `<div class="hm-box ${cls}"><div class="hm-box-h"><span class="dot"></span><span class="tt">${title}</span>${jp?`<span class="jp">${jp}</span>`:''}${more||''}</div>${inner}</div>`;
  const moreBtn = (fn)=>`<span class="more" onclick="event.stopPropagation();${fn}"><svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor"><circle cx="5" cy="12" r="1.8"/><circle cx="12" cy="12" r="1.8"/><circle cx="19" cy="12" r="1.8"/></svg></span>`;
  const sq = (art, t, s, click, extra='') => `<div class="hm-sq ${extra}" onclick="${click}"><div class="hm-sq-art">${art}</div><div class="t">${escapeHtml(t)}</div><div class="s">${escapeHtml(s||'')}</div></div>`;
  const likedN = musicTracks().filter(t=>t.liked).length;
  const wk = historyWeeks[historyWeeks.length-1];
  const hasWk = !!(wk && wk.weekKey===isoWeekKey() && wk.totalSeconds>0);
  const mins = hasWk ? Math.round(wk.totalSeconds/60) : 0;
  const ds = hasWk ? (wk.daySeconds||[0,0,0,0,0,0,0]) : [0,0,0,0,0,0,0]; const mx = Math.max(1,...ds);
  const today = (new Date().getDay()+6)%7;
  main.innerHTML = `
    <div class="home-greet">${greet}<span class="jp">${greetJp}</span></div>
    <div class="hm-hero" id="hmHero">${homeHeroHTML()}</div>
    <div class="hm-duo">
      <div class="hm-tile" onclick="openLiked()">
        <div class="hm-tile-lab">Tus me gusta<span class="jp">好き</span></div>
        <div class="hm-tile-heart"><svg width="26" height="26" viewBox="0 0 24 24" fill="currentColor"><path d="M12 21s-7.5-4.8-10-9.3C.5 8 2 4.5 5.5 4 8 3.6 10 5 12 7.5 14 5 16 3.6 18.5 4 22 4.5 23.5 8 22 11.7 19.5 16.2 12 21 12 21z"/></svg></div>
        <div class="hm-tile-num">${likedN}<small> ${likedN===1?'canción':'canciones'}</small></div>
      </div>
      <div class="hm-tile" onclick="goToHistory()">
        <div class="hm-tile-lab">Esta semana<span class="jp">今週</span></div>
        <div class="hm-tile-bars">${ds.map((v,i)=>`<i class="${i===today?'now':''}" style="height:${hasWk?Math.max(8,Math.round(v/mx*100)):8}%"></i>`).join('')}</div>
        <div class="hm-tile-num">${hasWk?mins:'—'}<small> min</small></div>
      </div>
    </div>
    ${lukaCardHTML()}
    ${stages.length? box('Stage','ステージ','', `<div class="hm-rail" id="stageRail">${stages.map(stageCardHTML).join('')}</div>`):''}
    ${playlists.length? box('Tus playlists','プレイリスト', playlists.length>4?moreBtn("showTab('playlists')"):'', `<div class="hm-pgrid">${playlists.slice(0,4).map(pl=>
      `<div class="hm-pl" onclick="openPlaylist('${pl.id}')"><div class="hm-pl-art">${playlistArtHTML(pl,52,{radius:'0px',fluid:true})}</div><div class="hm-pl-b"><b>${escapeHtml(pl.name)}</b><span>${(pl.trackIds||[]).length} canciones</span></div></div>`).join('')}</div>`):''}
    ${box('Agregadas recientemente','最近', musicTracks().length>4?moreBtn('goToRecentAdded()'):'', `<div class="hm-list2">${recents.slice(0,4).map(t=>trackRow(t)).join('')}</div>`)}
    ${albumsTop.length? box('Álbumes','アルバム','', `<div class="hm-rail">${albumsTop.map(({al,idx})=>sq(trackArt(bestCoverTrack(al.tracks),84,true), al.album, al.artist, `openAlbum(${idx})`)).join('')}</div>`):''}
    ${artistsList.length? box('Artistas','アーティスト', getArtists().length>8?moreBtn('goToLibraryArtists()'):'', `<div class="hm-rail hm-avs">${artistsList.map(a=>`<div class="hm-av" onclick="openArtist('${encA(a)}')"><div class="hm-av-art">${artistArt(a,72)}</div><div class="n">${escapeHtml(a)}</div></div>`).join('')}</div>`):''}
    <div class="hm-end" aria-hidden="true">静かな夜</div>
  `;
}
function goToLibraryArtists(){ window.__libFilter='Artistas'; showTab('playlists'); }
function goToRecentAdded(){ activeTab='recentAdded'; document.getElementById('tabsBar').style.display='none'; render(); }
function renderRecentAdded(main){
  const backBtn = `<button class="stats-back" onclick="activeTab='home';document.getElementById('tabsBar').style.display='';render()">
      <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M15 18l-6-6 6-6"/></svg>
    </button>`;
  const cutoff = Date.now() - 7*24*60*60*1000; // últimos 7 días
  const list = musicTracks().filter(t=>t.addedAt>=cutoff).sort((a,b)=>b.addedAt-a.addedAt);
  const body = list.length
    ? list.map(t=>trackRow(t,{showAlbum:true})).join('')
    : `<div style="padding:20px 4px;color:var(--text-dim);font-size:13.5px;">No importaste canciones nuevas en los últimos 7 días.</div>`;
  main.innerHTML = `<div class="stats-header">${backBtn}<div class="stats-title">Agregadas recientemente</div></div>` + body;
}
function openLiked(){ activeTab='likedDetail'; document.getElementById('tabsBar').style.display='none'; render(); }
function renderLikedDetail(main){
  const liked = tracks.filter(t=>t.liked);
  const sec = liked.reduce((n,t)=>n+(t.duration||0),0);
  const active = window.__curExpr==='liked' && !!isPlaying;
  const heart = `<svg width="46" height="46" viewBox="0 0 24 24" fill="#fff" stroke="none"><path d="M12 21s-7.5-4.8-10-9.3C.5 8 2 4.5 5.5 4 8 3.6 10 5 12 7.5 14 5 16 3.6 18.5 4 22 4.5 23.5 8 22 11.7 19.5 16.2 12 21 12 21z"/></svg>`;
  const backBtn = `<button class="stats-back" onclick="showTab('home')"><svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M15 18l-6-6 6-6"/></svg></button>`;
  const anim = (window.__lastRenderNavigated!==false);
  main.innerHTML = `
    <div class="stats-header big">${backBtn}<div class="stats-title">Tus me gusta<span class="jp">好き</span></div><span></span></div>
    <div class="lk-hero">
      <div class="lk-art">${heart}</div>
      <div class="lk-info">
        <div class="lk-kick"><span class="jp0">愛</span><span>PLAYLIST</span></div>
        <div class="lk-title">Tus me gusta</div>
        <div class="lk-sub">${liked.length} ${liked.length===1?'canción':'canciones'}${sec>0?' · '+fmtDurationTotal(sec):''}</div>
      </div>
    </div>
    <div class="sp-actions lk-actions">
      <div class="pc-count">Tu música favorita</div>
      <div style="flex:1"></div>
      <button class="sp-ic ${shuffleOn?'active-accent':''}" id="plShuffleBtn" onclick="toggleShuffle()">${SP_ICON.shuffle}</button>
      <button class="sp-play ${active?'playing':''}" id="spPlayBtn" data-expr="liked" data-state="${active}" onclick="onSpPlay('liked')" ${liked.length?'':'disabled'}>${active?SP_ICON.pause:SP_ICON.play}</button>
    </div>
    ${liked.length? liked.map((t,i)=>trackRow(t,{showAlbum:true, queueExpr:"'liked'", animStyle: anim?`animation:rowEditIn .38s ease both;animation-delay:${Math.min(i*0.04,0.4)}s;`:''})).join('') : `<div class="lk-empty"><span class="jp0">愛</span><p>Toca el corazón dentro del reproductor para guardar canciones aquí.</p></div>`}`;
}

const __esCollator = new Intl.Collator('es',{sensitivity:'base'});
function renderSongs(main){
  const list = musicTracks().slice().sort((a,b)=>__esCollator.compare(a.title||'',b.title||''));
  if(list.length===0){ main.innerHTML = emptyState(noteIcon,'Sin canciones','Importa archivos de audio desde tu celular.','Importar música'); return; }
  // Las primeras filas salen al instante (la animación de la pestaña no se traba) y el resto se agrega en tandas
  const FIRST = 24, STEP = 60;
  main.innerHTML = `<div class="section-title"><span>Todas las canciones<span class="jp">曲</span></span><span class="see-all" onclick="openImport()">+ Agregar</span></div>
    ${list.slice(0,FIRST).map(t=>trackRow(t,{showAlbum:true})).join('')}`;
  if(list.length<=FIRST) return;
  const token = main.__songsTok = (main.__songsTok||0)+1;
  let i = FIRST;
  const later = (fn)=>{ if(window.requestIdleCallback) requestIdleCallback(fn,{timeout:250}); else setTimeout(fn,40); };
  const step = ()=>{
    if(main.__songsTok!==token || activeTab!=='songs') return;
    main.insertAdjacentHTML('beforeend', list.slice(i,i+STEP).map(t=>trackRow(t,{showAlbum:true})).join(''));
    i += STEP;
    if(i<list.length) later(step);
  };
  later(step);
}
const podcastIcon = `<svg width="52" height="52" viewBox="0 0 24 24" fill="none" stroke="#5C5254" stroke-width="1.6"><path d="M12 14a3 3 0 003-3V6a3 3 0 00-6 0v5a3 3 0 003 3z"/><path d="M19 11a7 7 0 01-14 0M12 18v3"/></svg>`;
function renderPodcasts(main){
  const pods = podcastTracks().slice().sort((x,y)=>(y.addedAt||0)-(x.addedAt||0));
  if(!pods.length){
    main.innerHTML = emptyState(podcastIcon,'Aún no tienes podcasts','Marca cualquier audio como Podcast desde su menú (⋮) para que aparezca aquí.',null);
    return;
  }
  // programas = artistas distintos
  const shows = []; const seen = {};
  pods.forEach(t=>{ const k = akey(t.artist)||'?'; if(!seen[k]){ seen[k] = {key:k, name:(t.artist||'Sin programa').trim(), n:0}; shows.push(seen[k]); } seen[k].n++; });
  if(window.__podShow && window.__podShow!=='all' && !seen[window.__podShow]) window.__podShow = 'all';
  const sel = window.__podShow || 'all';
  const list = sel==='all'? pods : pods.filter(t=>(akey(t.artist)||'?')===sel);
  const sec = list.reduce((n,t)=>n+(t.duration||0),0);
  const active = window.__curExpr==='podcasts' && !!isPlaying;
  const anim = window.__podAnim; window.__podAnim = false;
  const covers = pods.slice(0,3).map((t,i)=>`<div class="pc-cv c${i}">${trackArt(t,80,true)}</div>`).join('');
  main.innerHTML = `
    <div class="pc-hero">
      <div class="pc-covers">${covers}</div>
      <div class="pc-info">
        <div class="lk-kick"><span class="jp0">番組</span><span>PODCAST</span></div>
        <div class="pc-title">Tus podcasts</div>
        <div class="lk-sub">${pods.length} ${pods.length===1?'episodio':'episodios'}${sec>0?' · '+fmtDurationTotal(sec):''}</div>
      </div>
    </div>
    <div class="sp-actions lk-actions">
      <div class="pc-count">${shows.length} ${shows.length===1?'programa':'programas'}</div>
      <div style="flex:1"></div>
      <button class="sp-play ${active?'playing':''}" id="spPlayBtn" data-expr="podcasts" data-state="${active}" onclick="onSpPlay('podcasts')">${active?SP_ICON.pause:SP_ICON.play}</button>
    </div>
    ${shows.length>1? `<div class="pill-seg pc-pills"><div class="pill-thumb"></div>
      <button class="${sel==='all'?'active':''}" onclick="setPodShow('all',this)">Todos</button>
      ${shows.map(sh=>`<button class="${sel===sh.key?'active':''}" onclick="setPodShow('${jsq(sh.key)}',this)">${escapeHtml(sh.name)}</button>`).join('')}
    </div>`:''}
    <div class="pc-list">${list.map((t,i)=>`
      <div class="pc-ep ${currentTrack && currentTrack.id===t.id?'playing':''}" data-tid="${escapeHtml(t.id)}" ${anim?`style="animation:rowEditIn .38s ease both;animation-delay:${Math.min(i*0.05,0.4)}s;"`:''} onclick="playTrack('${jsq(t.id)}','podcasts')">
        <div class="pc-art">${trackArt(t,64,true)}</div>
        <div class="pc-meta"><div class="pc-t">${escapeHtml(t.title)}</div>
          <div class="pc-s">${escapeHtml(t.artist||'')}${t.duration? ' · '+fmtDurationTotal(t.duration):''}</div></div>
        <button class="row-menu" onclick="event.stopPropagation();openTrackMenu('${jsq(t.id)}', '')">
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="5" r="1.5"/><circle cx="12" cy="12" r="1.5"/><circle cx="12" cy="19" r="1.5"/></svg>
        </button>
      </div>`).join('')}</div>`;
}

function musicTracks(){ return tracks.filter(t=>!t.isPodcast); }
function podcastTracks(){ return tracks.filter(t=>t.isPodcast); }
function getArtists(){
  const seen = {};
  musicTracks().forEach(t=>{
    const v = aCanon(t.artist);
    if(v.key && !seen[v.key]) seen[v.key] = v.name;
  });
  return Object.values(seen).sort((a,b)=>a.localeCompare(b));
}
function getArtistTracks(a){
  const key = akey(a);
  return musicTracks().filter(t=>akey(t.artist)===key);
}
function getAlbums(){
  const map={};
  musicTracks().forEach(t=>{
    const key=(t.album||'').trim().toLowerCase()+'|||'+akey(t.artist);
    if(!map[key]) map[key]={album:(t.album||'').trim(), artist:artistDisplayName(t.artist), tracks:[]};
    map[key].tracks.push(t);
  });
  return Object.values(map).sort((a,b)=>a.album.localeCompare(b.album));
}

function renderArtists(main){
  const list = getArtists();
  if(!list.length){ main.innerHTML = emptyState(noteIcon,'Sin artistas','Importa música para ver a tus artistas aquí.',null); return; }
  const groups = artistGroups();
  main.innerHTML = `<div class="section-title">Artistas<span class="jp">アーティスト</span></div>` + list.map(a=>{
    const at = groups.get(akey(a)) || [];
    return `<div class="row" onclick="openArtist('${encA(a)}')">
      <div class="art">${artistArt(a,46,true,at)}</div>
      <div class="meta"><div class="t">${escapeHtml(a)}</div><div class="s">${at.length} canción(es)</div></div>
    </div>`;
  }).join('');
}
/* --- utilidades para los nuevos diseños de álbum y artista --- */
