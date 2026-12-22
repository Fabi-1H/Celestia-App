/* ===== BIBLIOTECA (rediseño): playlists / álbumes / artistas ===== */
const LIB_TABS = ['Playlists','Álbumes','Artistas'];
const LIB_DEF_VIEW = {'Playlists':'list','Álbumes':'list','Artistas':'list'};
const LIB_DEF_SORT = {'Playlists':'recent','Álbumes':'recent','Artistas':'alpha'};
function libGet(kind){
  const k = kind==='view'?'__libViews':'__libSorts';
  if(!window[k]){ const saved = lsGet('celestia:lib-'+kind, null); window[k] = Object.assign({}, kind==='view'?LIB_DEF_VIEW:LIB_DEF_SORT, saved||{}); } // se recuerda la vista elegida aunque cierres la app
  return window[k][window.__libFilter];
}
function libSet(kind,v){ libGet(kind); const k = kind==='view'?'__libViews':'__libSorts'; window[k][window.__libFilter] = v; lsSet('celestia:lib-'+kind, window[k]); }
function libToggleView(){ libSet('view', libGet('view')==='grid'?'list':'grid'); window.__libAnim = true; render(true); }
function libToggleSort(){ libSet('sort', libGet('sort')==='alpha'?'recent':'alpha'); window.__libAnim = true; render(true); }
function libTab(c,btn){
  if(window.__libFilter===c) return;
  window.__libFilter = c; slidePill(btn);
  const box = document.getElementById('lbContent'), inp = document.getElementById('lbSearchInput');
  if(!box){ render(true); return; }
  if(inp) inp.placeholder = {'Playlists':'Buscar en tus playlists','Álbumes':'Buscar en tus álbumes','Artistas':'Buscar en tus artistas'}[c];
  // solo el contenido se intercambia (sale rápido y entra escalonado); el campo de búsqueda y el teclado no se tocan
  box.classList.add('swap-out');
  setTimeout(()=>{ box.innerHTML = libContentHTML(true); box.classList.remove('swap-out'); }, 140);
}
function libItems(filter, sort){
  const items = [];
  if(filter==='Playlists'){
    playlists.slice().reverse().forEach((p,i)=> items.push({type:'playlist', id:p.id, name:p.name, sub:(p.trackIds||[]).length+' '+((p.trackIds||[]).length===1?'canción':'canciones'), order:i}));
  } else if(filter==='Álbumes'){
    getAlbums().forEach((al,i)=> items.push({type:'album', idx:i, al:al, name:al.album||'Sin álbum', sub:al.artist, extra:al.tracks.length+' '+(al.tracks.length===1?'canción':'canciones'), order:-Math.max(0,...al.tracks.map(t=>t.addedAt||0))}));
  } else {
    const groups = artistGroups();
    getArtists().forEach(a=>{
      const g = groups.get(akey(a)) || [];
      const albums = new Set(g.map(t=>(t.album||'').trim().toLowerCase())).size;
      items.push({type:'artist', name:a, sub:g.length+' '+(g.length===1?'canción':'canciones')+(albums>0?' · '+albums+' '+(albums===1?'álbum':'álbumes'):''), order:-Math.max(0,...g.map(t=>t.addedAt||0))});
    });
  }
  if(sort==='alpha') items.sort((a,b)=>a.name.localeCompare(b.name,'es',{sensitivity:'base'}));
  else items.sort((a,b)=>a.order-b.order);
  return items;
}
function libArtFluid(item){
  if(item.type==='playlist'){
    const p = playlists.find(x=>x.id===item.id);
    return p ? playlistArtHTML(p, 160, {radius:'0', fluid:true}) : noteIcon;
  }
  if(item.type==='album'){ const al = item.al || getAlbums()[item.idx]; return trackArt(bestCoverTrack(al.tracks),160,true); }
  return artistArt(item.name,160,true);
}
function libLetter(name){ const c = (name||'#').normalize('NFD').replace(/[\u0300-\u036f]/g,'').charAt(0).toUpperCase(); return /[A-Z]/.test(c)? c : '#'; }
function libItemHTML(item, view, i, anim){
  const st = anim? ` style="animation:rowEditIn .38s ease both;animation-delay:${Math.min(i*0.035,0.4)}s;"` : '';
  const click = libItemClick(item);
  if(view==='grid'){
    return `<div class="lb-card ${item.type}" onclick="${click}"${st}><div class="lb-cover">${libArtFluid(item)}</div>
      <div class="lb-t">${escapeHtml(item.name)}</div><div class="lb-s">${escapeHtml(item.type==='album'? item.sub : item.sub)}</div></div>`;
  }
  return `<div class="lb-row ${item.type}" onclick="${click}"${st}><div class="lb-rart">${libArtFluid(item)}</div>
    <div class="lb-meta"><div class="lb-t">${escapeHtml(item.name)}</div><div class="lb-s">${escapeHtml(item.type==='album'? item.sub+' · '+item.extra : item.sub)}</div></div><span class="lb-chev">›</span></div>`;
}
function libNorm(x){ return String(x||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase(); }
function libContentHTML(anim){
  const f = window.__libFilter, view = libGet('view'), sort = libGet('sort');
  const q = libNorm((window.__libQuery||'').trim());
  let items = libItems(f, sort);
  if(q) items = items.filter(it=>libNorm(it.name+' '+(it.sub||'')).includes(q));
  const noun = {'Playlists':['playlist','playlists'],'Álbumes':['álbum','álbumes'],'Artistas':['artista','artistas']}[f];
  const likedN = tracks.filter(t=>t.liked).length;
  const showLiked = f==='Playlists' && (!q || libNorm('tus me gusta').includes(q));
  const grouped = !q && sort==='alpha' && items.length>6;
  let body = '', i = 0, lastL = null;
  items.forEach(it=>{
    if(grouped){ const L = libLetter(it.name); if(L!==lastL){ lastL = L; body += `<div class="lb-letter">${L}</div>`; } }
    body += libItemHTML(it, view, i++, anim);
  });
  const liked = showLiked ? `<div class="lb-liked" onclick="openLiked()">
      <div class="lb-liked-art"><svg width="26" height="26" viewBox="0 0 24 24" fill="#fff" stroke="none"><path d="M12 21s-7.5-4.8-10-9.3C.5 8 2 4.5 5.5 4 8 3.6 10 5 12 7.5 14 5 16 3.6 18.5 4 22 4.5 23.5 8 22 11.7 19.5 16.2 12 21 12 21z"/></svg></div>
      <div class="lb-meta"><div class="lb-t">Tus me gusta<span class="jp">愛</span></div><div class="lb-s">${likedN} ${likedN===1?'canción':'canciones'}</div></div>
      <button class="lb-lplay" onclick="event.stopPropagation();playCollection('liked')" ${likedN?'':'disabled'} aria-label="Reproducir">${SP_ICON.play}</button>
    </div>` : '';
  let empty = '';
  if(!items.length && !showLiked){
    empty = q ? `<div class="lk-empty" style="margin-top:10px;"><span class="jp0">探</span><p>No hay resultados para “${escapeHtml(window.__libQuery.trim())}”.</p></div>`
      : (f==='Playlists'
        ? `<div class="lk-empty" style="margin-top:10px;"><span class="jp0">曲</span><p>Todavía no tienes playlists propias.</p><button class="btn" style="margin-top:12px;" onclick="openCreateSheet()">Crear playlist</button></div>`
        : `<div class="lk-empty" style="margin-top:10px;"><span class="jp0">音</span><p>Importa música para ver tus ${noun[1]} aquí.</p></div>`);
  }
  const tools = (items.length||showLiked) ? `<div class="lb-tools">
      <div class="lb-count">${items.length} ${items.length===1?noun[0]:noun[1]}</div><div style="flex:1"></div>
      <button class="lb-btn" onclick="libToggleSort()"><svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M7 4v14M7 18l-3-3M7 18l3-3M17 20V6M17 6l-3 3M17 6l3 3"/></svg>${sort==='alpha'?'A–Z':'Recientes'}</button>
      <button class="lb-btn sq" onclick="libToggleView()" aria-label="Cambiar vista">${view==='grid'?
        `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="M4 6h16M4 12h16M4 18h16"/></svg>`:
        `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="4" y="4" width="7" height="7" rx="2"/><rect x="13" y="4" width="7" height="7" rx="2"/><rect x="4" y="13" width="7" height="7" rx="2"/><rect x="13" y="13" width="7" height="7" rx="2"/></svg>`}</button>
    </div>` : '';
  const autos = (f==='Playlists' && !q) ? ['top','forgotten','new'].filter(k=>autoList(k).length).map(k=>{ const m=AUTO_META[k], n=autoList(k).length; return `<div class="lb-liked lb-auto" data-g="${m.glyph}" onclick="openAuto('${k}')"><div class="lb-liked-art"><span class="lb-auto-g">${m.glyph}</span></div><div class="lb-meta"><div class="lb-t">${m.name}<span class="jp">${m.jp}</span></div><div class="lb-s">${n} ${n===1?'canción':'canciones'} · automática</div></div><button class="lb-lplay" onclick="event.stopPropagation();playCollection('auto:${k}')" aria-label="Reproducir">${SP_ICON.play}</button></div>`; }).join('') : '';
  return `${liked}${tools}<div class="${view==='grid'? 'lb-grid three' : 'lb-list'}">${body}</div>${empty}${autos?`<div class="lb-autos">${autos}</div>`:''}`;
}
/* buscador de la biblioteca: filtra dentro de la pestaña actual (playlists, álbumes o artistas) */
function libToggleSearch(){
  const on = !window.__libSearchOn;
  window.__libSearchOn = on;
  const bar = document.getElementById('lbSearch'); if(!bar) return;
  bar.classList.toggle('open', on);
  const sb = document.getElementById('lbSearchBtn'); if(sb){ sb.classList.toggle('on', on); sb.blur(); }
  const inp = document.getElementById('lbSearchInput');
  if(on){ setTimeout(()=>{ try{ inp.focus(); }catch(e){} }, 120); }
  else { inp.value = ''; libFilter(''); inp.blur(); }
}
function libFilter(v){
  window.__libQuery = v;
  const c = document.getElementById('lbContent'); if(c) c.innerHTML = libContentHTML(false);
  const x = document.getElementById('lbSearchClear'); if(x) x.style.display = v? 'flex':'none';
}
function libClearSearch(){ const inp = document.getElementById('lbSearchInput'); inp.value=''; libFilter(''); inp.focus(); }
function renderPlaylists(main){
  if(!LIB_TABS.includes(window.__libFilter)) window.__libFilter = 'Playlists';
  if(window.__lastRenderNavigated){ window.__libSearchOn = false; window.__libQuery = ''; } // al entrar de nuevo a la biblioteca la búsqueda empieza cerrada
  const f = window.__libFilter;
  const anim = window.__libAnim; window.__libAnim = false;
  const counts = {'Playlists':playlists.length+1,'Álbumes':getAlbums().length,'Artistas':getArtists().length};
  const on = !!window.__libSearchOn, q = window.__libQuery || '';
  const ph = {'Playlists':'Buscar en tus playlists','Álbumes':'Buscar en tus álbumes','Artistas':'Buscar en tus artistas'}[f];
  main.innerHTML = `
    <div class="lib-header">
      <div class="lib-title">Tu biblioteca<span class="jp">ライブラリ</span></div>
      <div style="display:flex;gap:8px;">
        <button class="ly-btn ${on?'on':''}" id="lbSearchBtn" onclick="libToggleSearch()" aria-label="Buscar en la biblioteca"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="11" cy="11" r="7"/><path d="M21 21l-4.3-4.3" stroke-linecap="round"/></svg></button>
        <button class="ly-btn" onclick="openCreateSheet()" aria-label="Crear"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 5v14M5 12h14" stroke-linecap="round"/></svg></button>
      </div>
    </div>
    <div class="lb-search ${on?'open':''}" id="lbSearch"><div class="lb-search-in">
      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="11" cy="11" r="7"/><path d="M21 21l-4.3-4.3" stroke-linecap="round"/></svg>
      <input id="lbSearchInput" type="text" placeholder="${ph}" value="${escapeHtml(q)}" oninput="libFilter(this.value)" autocomplete="off" autocapitalize="off" spellcheck="false">
      <button id="lbSearchClear" onclick="libClearSearch()" style="display:${q?'flex':'none'}" aria-label="Borrar">✕</button>
    </div></div>
    <div class="pill-seg lb-seg"><div class="pill-thumb"></div>${LIB_TABS.map(c=>`<button class="${f===c?'active':''}" onmousedown="event.preventDefault()" onclick="libTab('${c}',this)">${c}<small>${counts[c]}</small></button>`).join('')}</div>
    <div id="lbContent">${libContentHTML(anim)}</div>`;
}
function openPlaylist(id){ currentPlaylistViewId=id; plEditMode=false; plSearchQuery=''; plSearchOn=false; activeTab='playlistDetail'; render(); }
function fmtDurationTotal(totalSeconds){
  const mins = Math.round(totalSeconds/60);
  if(mins<60) return mins+' min';
  const h = Math.floor(mins/60), m = mins%60;
  return h+' h '+m+' min';
}
function playlistArtHTML(p, size, opts){
  opts = opts || {};
  const radius = opts.radius || '6px';
  const shadow = opts.shadow ? 'box-shadow:0 14px 30px rgba(0,0,0,.5);' : '';
  const click = opts.clickable ? ` onclick="pickPlaylistCover('${p.id}')"` : '';
  const cur = opts.clickable ? 'cursor:pointer;' : '';
  const dim = opts.fluid ? 'width:100%;height:100%;' : `width:${size}px;height:${size}px;`;
  if(p.cover){
    return `<div class="art"${click} style="${dim}border-radius:${radius};${shadow}${cur}flex-shrink:0;overflow:hidden;"><img src="${p.cover}" style="width:100%;height:100%;object-fit:cover;display:block;"></div>`;
  }
  const pt = (p.trackIds||[]).map(id=>tracks.find(t=>t.id===id)).filter(Boolean);
  if(!pt.length) return `<div class="art"${click} style="${dim}border-radius:${radius};${shadow}${cur}flex-shrink:0;display:flex;align-items:center;justify-content:center;color:var(--text-faint);">${noteIcon}</div>`;
  if(pt.length<4) return `<div class="art"${click} style="${dim}border-radius:${radius};${shadow}${cur}flex-shrink:0;overflow:hidden;">${trackArt(pt[0],size)}</div>`;
  // Mismo mosaico de 4 portadas que se ve al abrir la playlist, ahora también en las
  // vistas chicas (inicio, biblioteca), en vez de mostrar solo la primera canción.
  return `<div class="pl-collage grid"${click} style="${dim}border-radius:${radius};${shadow}${cur}flex-shrink:0;">${pt.slice(0,4).map(t=>`<div class="pl-tile">${trackArt(t,Math.ceil(size/2))}</div>`).join('')}</div>`;
}
function playlistCollage(p){ return playlistArtHTML(p, 220, {clickable:true, shadow:true, radius:'10px'}); }
function renderPlaylistDetail(main){
  const p = playlists.find(pl=>pl.id===currentPlaylistViewId);
  const pt = p.trackIds.map(id=>tracks.find(t=>t.id===id)).filter(Boolean);
  const totalSec = pt.reduce((s,t)=>s+(t.duration||0),0);
  const expr = 'playlist:'+p.id;
  const active = window.__curExpr===expr && !!isPlaying;
  const canSearch = pt.length && !plEditMode && !plSelectMode;
  if(!canSearch){ plSearchOn = false; }
  main.innerHTML = `
    <div class="pl-header-bg" id="plHeaderBg" style="margin-top:calc(-6px - var(--sai-t,env(safe-area-inset-top)));">
    <div class="pl-topbar"><button class="stats-back" aria-label="Atrás" onclick="showTab('playlists')"><svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M15 18l-6-6 6-6"/></svg></button></div>
    <div class="pl-hero"><div class="sp-cover">${playlistArtHTML(p, 270, {clickable:true, fluid:true, radius:'0'})}</div>
    <div class="pl-hero-info"><div class="pl-kick">PLAYLIST<span class="jp">プレイリスト</span></div>
    <div class="sp-title" id="plTitleMain">${escapeHtml(p.name)}</div>
    <div class="sp-byline" style="pointer-events:none;">
      <div class="av">${avatarHTML()}</div>
      <div class="nm">${escapeHtml(profile.name||'Tú')}</div>
    </div>
    <div class="sp-meta" id="plTrackCount">${pt.length} canción(es)${totalSec? ' • '+fmtDurationTotal(totalSec):''}</div>
    </div></div>
    <div class="sp-actions">
      <div class="sp-thumb" onclick="openPlaylistMenu('${p.id}')">${playlistArtHTML(p, 46, {fluid:true, radius:'0'})}</div>
      ${canSearch? `<button class="sp-ic ${plSearchOn?'active-accent':''}" id="plSearchBtn" aria-label="Buscar en la playlist" onclick="plToggleSearch()"><svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="11" cy="11" r="7"/><path d="M21 21l-4.3-4.3" stroke-linecap="round"/></svg></button>` : ''}
      <button class="sp-ic" onclick="openPlaylistMenu('${p.id}')">${SP_ICON.dots}</button>
      <div style="flex:1"></div>
      <button class="sp-ic ${shuffleOn?'active-accent':''}" id="plShuffleBtn" onclick="toggleShuffle()"><svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M17 3h4v4M21 3l-7 7M3 21l6-6M3 3h4l14 18h4"/></svg></button>
      <button class="sp-play ${active?'playing':''}" id="spPlayBtn" data-expr="${expr}" data-state="${active}" onclick="onSpPlay('${expr}')" ${pt.length? '':'disabled'}>${active?SP_ICON.pause:SP_ICON.play}</button>
    </div>
    ${canSearch? `<div class="lb-search pl-lbs ${plSearchOn?'open':''}" id="plSearchBar"><div class="lb-search-in">
      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="11" cy="11" r="7"/><path d="M21 21l-4.3-4.3" stroke-linecap="round"/></svg>
      <input id="plSearchInput" type="text" placeholder="Buscar en la playlist" value="${escapeHtml(plSearchQuery)}" oninput="onPlSearchInput(this.value)" autocomplete="off" autocapitalize="off" spellcheck="false">
      <button id="plSearchClear" onclick="plClearSearch()" style="display:${plSearchQuery?'flex':'none'}" aria-label="Borrar">✕</button>
    </div></div>` : ''}
    </div>
    <div class="pl-pills-row">
      <button class="btn secondary" onclick="openSongPicker('${p.id}')">
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 5v14M5 12h14"/></svg>
        Agregar
      </button>
      ${pt.length>1? `<button class="btn secondary" onclick="togglePlaylistEditMode()">
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01"/></svg>
        ${plEditMode?'Listo':'Editar'}
      </button>` : ''}
      ${pt.length>1? `<button class="btn secondary" onclick="togglePlaylistSelectMode()">
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M9 11l3 3L22 4"/><path d="M21 12v7a2 2 0 01-2 2H5a2 2 0 01-2-2V5a2 2 0 012-2h11"/></svg>
        ${plSelectMode?'Cancelar':'Seleccionar'}
      </button>` : ''}
      ${pt.length>1? `<button class="btn secondary" onclick="document.getElementById('overlaySortPlaylist').classList.add('show')">
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M3 7h10M3 12h7M3 17h4M17 4v16M17 4l-3 3M17 4l3 3M17 20l-3-3M17 20l3-3" stroke-linecap="round"/></svg>
        Ordenar
      </button>` : ''}
      <button class="btn secondary" onclick="openPlaylistInfo('${p.id}')">
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M11 4H4v16h16v-7M18.5 2.5a2.1 2.1 0 013 3L12 15l-4 1 1-4 9.5-9.5z"/></svg>
        Nombre y datos
      </button>

    </div>
    ${pt.length===0? `<div class="empty" style="padding:30px 10px;"><p>Aún no hay canciones aquí. Usa "Agregar" para empezar.</p></div>` :
      plSelectMode
        ? `<div style="display:flex;align-items:center;justify-content:space-between;margin:4px 0 10px;">
             <span id="plSelectCount" style="font-size:13px;color:var(--text-dim);">${plSelected.size} elemento(s) seleccionado(s)</span>
             <button id="plSelectAll" class="see-all" onclick="plSelectAllToggle()">${plSelected.size===pt.length? 'Ninguno':'Todos'}</button>
           </div>
           <div id="plTrackList">${pt.map((t,pos)=>`
            <div class="pl-select-row" data-id="${escapeHtml(t.id)}" onclick="togglePlSelect('${jsq(t.id)}')" style="animation:rowEditIn .38s ease both;animation-delay:${Math.min(pos*0.035,0.4)}s;">
              <div class="pl-check ${plSelected.has(t.id)?'on':''}"><svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg></div>
              <div class="art">${trackArt(t,46)}</div>
              <div class="meta"><div class="t">${escapeHtml(t.title)}</div><div class="s">${escapeHtml(t.artist)}</div></div>
            </div>`).join('')}</div>
           <div class="pl-select-bar show">
             <button class="needs-sel ${plSelected.size?'on':''}" onclick="plSelMoveToEnd(true)">
               <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M12 19V5M6 11l6-6 6 6"/></svg>
               Mover al principio
             </button>
             <button class="needs-sel ${plSelected.size?'on':''}" onclick="plSelMoveToEnd(false)">
               <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M12 5v14M6 13l6 6 6-6"/></svg>
               Mover al final
             </button>
             <button class="needs-sel danger ${plSelected.size?'on':''}" onclick="plSelDelete()">
               <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 7h16M9 7V4h6v3M6 7l1 13a2 2 0 002 2h6a2 2 0 002-2l1-13"/></svg>
               Eliminar
             </button>
           </div>`
        : plEditMode
        ? `<div id="plTrackList">${pt.map((t,pos)=>`
            <div class="row queue-row pl-row" data-pos="${pos}" style="animation:rowEditIn .38s ease both;animation-delay:${Math.min(pos*0.035,0.4)}s;">
              <div class="art">${trackArt(t,46)}</div>
              <div class="meta"><div class="t">${escapeHtml(t.title)}</div><div class="s">${escapeHtml(t.artist)}</div></div>
              <button class="row-menu" onclick="removePlaylistTrackAt(${pos})">
                <svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="9"/><path d="M8 12h8"/></svg>
              </button>
              <button class="queue-drag-handle" onpointerdown="startPlaylistDrag(event,${pos})">
                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M4 7h16M4 12h16M4 17h16" stroke-linecap="round"/></svg>
              </button>
            </div>`).join('')}</div>`
        : `<div id="plTrackList">${(()=>{ const filtered = plFilteredTracks(pt);
             return filtered.length
               ? filtered.map((t,pos)=>trackRow(t,{showAlbum:false, playlistId:p.id, queueExpr:`'playlist:${p.id}'`, animStyle:`animation:rowEditIn .38s ease both;animation-delay:${Math.min(pos*0.035,0.4)}s;`})).join('')
               : `<div class="empty" style="padding:20px 10px;"><p>No se encontraron canciones.</p></div>`;
           })()}</div>`}`;
  applyHeaderGradient('plHeaderBg', p.cover ? {cover:p.cover} : pt[0]);
}
let plEditMode = false;
let plSelectMode = false;
let plSelected = new Set();
let plSearchQuery = '';
let plSearchOn = false;
function plToggleSearch(){
  plSearchOn = !plSearchOn;
  const bar = document.getElementById('plSearchBar'); if(!bar) return;
  bar.classList.toggle('open', plSearchOn);
  const b = document.getElementById('plSearchBtn'); if(b){ b.classList.toggle('active-accent', plSearchOn); b.blur(); }
  const inp = document.getElementById('plSearchInput');
  if(plSearchOn){ setTimeout(()=>{ try{ inp.focus(); }catch(e){} }, 120); }
  else { inp.value=''; plSearchQuery=''; refreshPlaylistRows(); const x=document.getElementById('plSearchClear'); if(x) x.style.display='none'; inp.blur(); }
}
function plClearSearch(){ const inp=document.getElementById('plSearchInput'); inp.value=''; onPlSearchInput(''); inp.focus(); }
function plFilteredTracks(pt){
  if(!plSearchQuery.trim()) return pt;
  const q = normLyricStr(plSearchQuery);
  return pt.filter(t=> normLyricStr(t.title).includes(q) || normLyricStr(t.artist).includes(q));
}
function onPlSearchInput(val){ plSearchQuery = val; refreshPlaylistRows(); const x=document.getElementById('plSearchClear'); if(x) x.style.display = val? 'flex':'none'; }
function refreshPlaylistRows(){
  if(plDrag) return; // no reconstruir la lista mientras el usuario está arrastrando una canción
  const p = playlists.find(pl=>pl.id===currentPlaylistViewId);
  if(!p) return;
  const pt = p.trackIds.map(id=>tracks.find(t=>t.id===id)).filter(Boolean);
  if(pt.length<=1){ render(); return; } // casos raros donde cambia el layout de la página (vacío, o desaparece el botón Reordenar)
  const box = document.getElementById('plTrackList');
  if(box){
    box.innerHTML = plEditMode
      ? pt.map((t,pos)=>`
        <div class="row queue-row pl-row" data-pos="${pos}">
          <div class="art">${trackArt(t,46)}</div>
          <div class="meta"><div class="t">${escapeHtml(t.title)}</div><div class="s">${escapeHtml(t.artist)}</div></div>
          <button class="row-menu" onclick="removePlaylistTrackAt(${pos})">
            <svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="9"/><path d="M8 12h8"/></svg>
          </button>
          <button class="queue-drag-handle" onpointerdown="startPlaylistDrag(event,${pos})">
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M4 7h16M4 12h16M4 17h16" stroke-linecap="round"/></svg>
          </button>
        </div>`).join('')
      : (()=>{ const filtered = plFilteredTracks(pt);
          return filtered.length
            ? filtered.map(t=>trackRow(t,{showAlbum:false, playlistId:p.id, queueExpr:`'playlist:${p.id}'`})).join('')
            : `<div class="empty" style="padding:20px 10px;"><p>No se encontraron canciones.</p></div>`;
        })();
  }
  const countEl = document.getElementById('plTrackCount');
  if(countEl){
    const totalSec = pt.reduce((s,t)=>s+(t.duration||0),0);
    countEl.textContent = `${pt.length} canción(es)${totalSec? ' • '+fmtDurationTotal(totalSec):''}`;
  }
}
function togglePlaylistEditMode(){ plEditMode = !plEditMode; if(plEditMode){ plSelectMode = false; plSelected = new Set(); } render(); }
function togglePlaylistSelectMode(){
  plSelectMode = !plSelectMode;
  if(plSelectMode) plEditMode = false; else plSelected = new Set();
  render();
}
function togglePlSelect(id){
  if(plSelected.has(id)) plSelected.delete(id); else plSelected.add(id);
  const row = document.querySelector(`.pl-select-row[data-id="${jsq(id)}"] .pl-check`);
  if(row){ row.classList.toggle('on', plSelected.has(id)); popEl(row); }
  document.querySelectorAll('.pl-select-bar button.needs-sel').forEach(b=>b.classList.toggle('on', plSelected.size>0));
  const h = document.getElementById('plSelectCount'); if(h) h.textContent = plSelected.size+(plSelected.size===1?' elemento seleccionado':' elementos seleccionados');
  const all = document.getElementById('plSelectAll');
  if(all){ const p = playlists.find(pl=>pl.id===currentPlaylistViewId); all.textContent = (p && plSelected.size===p.trackIds.length && p.trackIds.length>0) ? 'Ninguno' : 'Todos'; }
}
function plSelectAllToggle(){
  const p = playlists.find(pl=>pl.id===currentPlaylistViewId); if(!p) return;
  if(plSelected.size===p.trackIds.length) plSelected = new Set(); else plSelected = new Set(p.trackIds);
  render();
}
function plSelMoveToEnd(atStart){
  if(!plSelected.size) return;
  const p = playlists.find(pl=>pl.id===currentPlaylistViewId); if(!p) return;
  const chosen = p.trackIds.filter(id=>plSelected.has(id));
  const rest = p.trackIds.filter(id=>!plSelected.has(id));
  p.trackIds = atStart ? chosen.concat(rest) : rest.concat(chosen);
  savePlaylists();
  showToast(atStart? 'Movidas al principio' : 'Movidas al final');
  plSelectMode = false; plSelected = new Set();
  render();
}
function plSelDelete(){
  if(!plSelected.size) return;
  const p = playlists.find(pl=>pl.id===currentPlaylistViewId); if(!p) return;
  const n = plSelected.size;
  p.trackIds = p.trackIds.filter(id=>!plSelected.has(id));
  savePlaylists();
  showToast(n===1? 'Canción eliminada de la playlist' : n+' canciones eliminadas de la playlist');
  plSelectMode = false; plSelected = new Set();
  render();
}
function removePlaylistTrackAt(pos){
  const row = document.querySelector(`#plTrackList .pl-row[data-pos="${pos}"]`);
  const p = playlists.find(pl=>pl.id===currentPlaylistViewId);
  p.trackIds.splice(pos,1);
  savePlaylists();
  if(row){ row.style.animation = ''; row.classList.add('removing'); row.addEventListener('animationend', refreshPlaylistRows, {once:true}); }
  else refreshPlaylistRows();
}
let plDrag = null;
function startPlaylistDrag(e, pos){
  e.preventDefault();
  const rows = Array.from(document.querySelectorAll('#plTrackList .pl-row'));
  const rowEl = rows[pos];
  if(!rowEl) return;
  rows.forEach(r=>{ r.style.animation = 'none'; }); // mismo arreglo que en la fila de reproducción
  const rect = rowEl.getBoundingClientRect();
  plDrag = { startY: e.clientY, pos, newPos: pos, rowHeight: rect.height, rowEl, rows };
  rowEl.classList.add('dragging');
  document.addEventListener('pointermove', onPlaylistDragMove);
  document.addEventListener('pointerup', onPlaylistDragEnd);
  document.addEventListener('pointercancel', onPlaylistDragEnd);
}
function onPlaylistDragMove(e){
  if(!plDrag) return;
  const dy = e.clientY - plDrag.startY;
  plDrag.rowEl.style.transform = `translateY(${dy}px)`;
  const maxPos = plDrag.rows.length-1;
  let newPos = plDrag.pos + Math.round(dy/plDrag.rowHeight);
  newPos = Math.min(Math.max(newPos,0), maxPos);
  if(newPos!==plDrag.newPos){
    plDrag.newPos = newPos;
    plDrag.rows.forEach((r,idx)=>{
      if(r===plDrag.rowEl) return;
      let shift = 0;
      if(newPos>plDrag.pos && idx>plDrag.pos && idx<=newPos) shift = -1;
      else if(newPos<plDrag.pos && idx<plDrag.pos && idx>=newPos) shift = 1;
      r.style.transform = shift? `translateY(${shift*plDrag.rowHeight}px)` : '';
    });
  }
}
function onPlaylistDragEnd(){
  if(!plDrag) return;
  document.removeEventListener('pointermove', onPlaylistDragMove);
  document.removeEventListener('pointerup', onPlaylistDragEnd);
  document.removeEventListener('pointercancel', onPlaylistDragEnd);
  const {pos, newPos, rowEl} = plDrag;
  if(newPos!==pos){
    const p = playlists.find(pl=>pl.id===currentPlaylistViewId);
    const [moved] = p.trackIds.splice(pos,1);
    p.trackIds.splice(newPos,0,moved);
    savePlaylists();
  }
  rowEl.style.transition = 'transform .3s var(--ease-soft)';
  rowEl.classList.remove('dragging');
  rowEl.style.transform = '';
  plDrag = null;
  setTimeout(refreshPlaylistRows, newPos!==pos ? 160 : 0);
}

let playlistMenuId = null;
function openPlaylistMenu(id){
  const p = playlists.find(pl=>pl.id===id); if(!p) return;
  playlistMenuId = id;
  window.__collCtx = {kind:'playlist', id, artist:''};
  renderCollMenu();
  const sh = document.getElementById('collSheet'); sh.scrollTop = 0; sh.style.transform='';
  document.getElementById('overlayCollMenu').classList.add('show');
}
function plMenuAddSongs(){ closeOverlay('overlayCollMenu'); openSongPicker(window.__collCtx.id); }
function plMenuEdit(){ closeOverlay('overlayCollMenu'); if(activeTab==='playlistDetail' && !plEditMode) togglePlaylistEditMode(); }
function plMenuInfo(){ closeOverlay('overlayCollMenu'); openPlaylistInfo(window.__collCtx.id); }
function plMenuCover(){ closeOverlay('overlayCollMenu'); pickPlaylistCover(window.__collCtx.id); }
function plMenuCoverReset(){ closeOverlay('overlayCollMenu'); resetPlaylistCover(window.__collCtx.id); }
function plMenuDelete(){ closeOverlay('overlayCollMenu'); deletePlaylist(window.__collCtx.id); }
function plMenuProfile(){
  const id = window.__collCtx.id;
  profile.featured = profile.featured || [];
  if(profile.featured.includes(id)){ profile.featured = profile.featured.filter(x=>x!==id); showToast('Eliminada de tu perfil'); }
  else {
    if(profile.featured.length>=3){ showToast('Máximo 3 playlists en tu perfil'); return; }
    profile.featured.push(id); showToast('Agregada a tu perfil');
  }
  saveProfileState(); refreshAvatarUI(); renderCollMenu();
}
function openPlaylistInfo(id){
  playlistMenuId = id;
  const p = playlists.find(pl=>pl.id===id); if(!p) return;
  document.getElementById('plInfoName').value = p.name || '';
  document.getElementById('plInfoDesc').value = p.description || '';
  document.getElementById('overlayPlaylistMenu').classList.add('show');
}
async function savePlaylistInfo(){
  const p = playlists.find(pl=>pl.id===playlistMenuId);
  if(!p) return;
  const name = document.getElementById('plInfoName').value.trim();
  p.name = name || p.name;
  p.description = document.getElementById('plInfoDesc').value.trim();
  await savePlaylists();
  closeOverlay('overlayPlaylistMenu');
  render();
}
function deletePlaylistFromMenu(){
  closeOverlay('overlayPlaylistMenu');
  deletePlaylist(playlistMenuId);
}
function sortPlaylistBy(mode){
  const p = playlists.find(pl=>pl.id===currentPlaylistViewId);
  if(!p) return;
  if(mode==='alpha'){
    p.trackIds.sort((a,b)=>{
      const ta=tracks.find(t=>t.id===a), tb=tracks.find(t=>t.id===b);
      return (ta?ta.title:'').localeCompare(tb?tb.title:'','es',{sensitivity:'base'});
    });
  } else if(mode==='artist'){
    p.trackIds.sort((a,b)=>{
      const ta=tracks.find(t=>t.id===a), tb=tracks.find(t=>t.id===b);
      return (ta?ta.artist:'').localeCompare(tb?tb.artist:'','es',{sensitivity:'base'});
    });
  } // 'custom' no reordena: deja el orden manual (de arrastrar) tal cual está
  savePlaylists();
  closeOverlay('overlaySortPlaylist');
  refreshPlaylistRows();
  showToast('Orden actualizado');
}

let songPickerPlaylistId = null;
function openSongPicker(playlistId){
  songPickerPlaylistId = playlistId;
  document.getElementById('songPickerSearch').value = '';
  renderSongPickerList('');
  document.getElementById('overlaySongPicker').classList.add('show');
}
function renderSongPickerList(q){
  q = (q||'').trim().toLowerCase();
  const p = playlists.find(pl=>pl.id===songPickerPlaylistId);
  const box = document.getElementById('songPickerList');
  if(!tracks.length){ box.innerHTML = `<p style="color:var(--text-dim);font-size:13px;padding:10px 4px;">Aún no tienes canciones importadas.</p>`; return; }
  const list = tracks.filter(t=> !q || t.title.toLowerCase().includes(q) || t.artist.toLowerCase().includes(q));
  if(!list.length){ box.innerHTML = `<p style="color:var(--text-dim);font-size:13px;padding:10px 4px;">Sin resultados.</p>`; return; }
  box.innerHTML = list.map(t=>{
    const added = p.trackIds.includes(t.id);
    return `<div class="row" onclick="toggleSongInPlaylist('${jsq(t.id)}')">
      <div class="art">${trackArt(t,46)}</div>
      <div class="meta"><div class="t">${escapeHtml(t.title)}</div><div class="s">${escapeHtml(t.artist)}</div></div>
      <div style="color:${added?'var(--accent)':'var(--text-faint)'};font-size:20px;font-weight:700;flex-shrink:0;">${added?'✓':'+'}</div>
    </div>`;
  }).join('');
}
function toggleSongInPlaylist(trackId){
  const p = playlists.find(pl=>pl.id===songPickerPlaylistId);
  if(p.trackIds.includes(trackId)){ p.trackIds = p.trackIds.filter(id=>id!==trackId); }
  else { p.trackIds.push(trackId); }
  savePlaylists();
  renderSongPickerList(document.getElementById('songPickerSearch').value);
  if(activeTab==='playlistDetail') refreshPlaylistRows();
}
async function createPlaylistPrompt(){
  let name = await askText('Nueva playlist', {placeholder:'Nombre', ok:'Crear'});
  name = name && name.trim(); if(!name) return;
  const pl = {id:'pl_'+Date.now(), name, description:'', trackIds: pendingAddTrackId? [pendingAddTrackId]:[]};
  pendingAddTrackId = null;
  playlists.push(pl); await savePlaylists();
  closeOverlay('overlayPlaylistPicker');
  showToast('Playlist creada');
  if(activeTab==='playlists') render();
}
async function deletePlaylist(id){
  if(!(await askConfirm('¿Eliminar esta playlist?', {msg:'Las canciones no se borran, solo la lista.', ok:'Eliminar', danger:true}))) return;
  playlists = playlists.filter(p=>p.id!==id); savePlaylists();
  if(profile.featured && profile.featured.includes(id)){ profile.featured = profile.featured.filter(x=>x!==id); saveProfileState(); }
  showTab('playlists');
}

/* ============ BÚSQUEDA ============ */
function renderSearch(main){
  // Un refresco de fondo (carátulas, letras…) puede volver a dibujar esta pantalla: si ya estabas
  // escribiendo, no se borra lo escrito ni se pierde el foco.
  const prevInput = document.getElementById('searchInput');
  const act = !!window.__srchActive;
  const prevValue = prevInput ? prevInput.value : (act ? (window.__lastSearchQ||'') : '');
  const prevFocused = act && prevInput && document.activeElement===prevInput;
  const prevCursor = prevFocused ? [prevInput.selectionStart, prevInput.selectionEnd] : null;
  main.innerHTML = `
    <div class="srch-wrap ${act?'active':''}">
      <div class="srch-top"><button class="avatar-btn" onclick="openDrawer()">${avatarHTML()}</button><div class="srch-title">Buscar<span class="jp">検索</span></div></div>
      <div class="srch-barrow">
        <button class="srch-back" onclick="closeSearchMode()"><svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M19 12H5M12 19l-7-7 7-7"/></svg></button>
        <div class="srch-field" onclick="if(!window.__srchActive) openSearchMode()">
          <svg class="srch-ic" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><circle cx="11" cy="11" r="7"/><path d="M21 21l-4.3-4.3"/></svg>
          <input id="searchInput" placeholder="¿Qué quieres escuchar?" ${act?'':'readonly'} oninput="doSearch(this.value)" onkeydown="if(event.key==='Enter'){this.blur();}" value="${act ? escapeHtml(prevValue) : ''}">
        </div>
      </div>
      <div class="srch-landing">${searchLandingHTML()}</div>
      <div id="searchResults"></div>
    </div>`;
  const input = document.getElementById('searchInput');
  const box = document.getElementById('searchResults');
  // lo que abres desde los resultados queda en "Recientes" (como en Spotify, son elementos, no textos)
  box.addEventListener('click', e=>{
    if(e.target.closest('.row-menu,.rec-x')) return;
    const r = e.target.closest('[data-rk],[data-tid]'); if(!r) return;
    const k = r.dataset.rk || 'song', id = r.dataset.rid || r.dataset.tid;
    if(id) addRecentItem(k, id);
  }, true);
  if(act){
    doSearch(prevValue);
    if(!window.__softNow || prevFocused){
      input.focus();
      if(prevCursor) input.setSelectionRange(prevCursor[0], prevCursor[1]);
    }
  }
}
function openSearchMode(){
  const wrap = document.querySelector('.srch-wrap'), inp = document.getElementById('searchInput');
  window.__srchActive = true; searchFilter = 'all';
  if(!wrap || !inp){ render(); const i2 = document.getElementById('searchInput'); if(i2) i2.focus(); return; }
  // todo en el mismo toque: el teclado abre al instante mientras el campo "sube" y la pantalla se desvanece
  inp.readOnly = false;
  inp.focus({preventScroll:true});
  const main = document.getElementById('main'); if(main && main.scrollTop>0) main.scrollTop = 0;
  doSearch(inp.value);
  wrap.classList.add('active');
}
function closeSearchMode(){
  window.__srchActive = false; window.__lastSearchQ = ''; searchFilter = 'all';
  const wrap = document.querySelector('.srch-wrap'), inp = document.getElementById('searchInput');
  if(!wrap || !inp){ render(); return; }
  inp.blur(); inp.value = ''; inp.readOnly = true;
  wrap.classList.remove('active');
  setTimeout(()=>{ if(!window.__srchActive){ const b = document.getElementById('searchResults'); if(b) b.innerHTML = ''; } }, 300);
}
const SRCH_COLORS = ['linear-gradient(145deg,#554d4f,#2b2527)','linear-gradient(145deg,#484447,#262224)','linear-gradient(145deg,#5a5254,#2d2729)','linear-gradient(145deg,#454649,#242325)','linear-gradient(145deg,#4f4749,#292325)','linear-gradient(145deg,#4a4648,#272426)','linear-gradient(145deg,#585052,#2c2628)','linear-gradient(145deg,#434043,#232123)'];
function searchLandingHTML(){
  const pls = playlists.slice().reverse().slice(0,10);
  const mt = musicTracks();
  const art = (t)=> t ? `<div class="xa">${trackArt(t,66)}</div>` : '';
  const artists = getArtists(), albums = getAlbums();
  const nLiked = mt.filter(t=>t.liked).length, nPod = podcastTracks().length;
  const pl_ = (n,one,many)=> n+' '+(n===1?one:many);
  const cats = [
    ['Tus me gusta','愛','openLiked()', art(mt.find(t=>t.liked)), pl_(nLiked,'canción','canciones')],
    ['Canciones','曲',"showTab('songs')", art(bestCoverTrack(mt)||mt[0]), pl_(mt.length,'canción','canciones')],
    ['Artistas','人',"showTab('artists')", artists.length? `<div class="xa">${artistArt(artists[0],66)}</div>` : '', pl_(artists.length,'artista','artistas')],
    ['Álbumes','盤',"showTab('albums')", albums.length? art(bestCoverTrack(albums[0].tracks)) : '', pl_(albums.length,'álbum','álbumes')],
    ['Playlists','集',"showTab('playlists')", pls.length? `<div class="xa">${playlistArtHTML(pls[0],66,{fluid:true,radius:'0'})}</div>` : '', pl_(playlists.length,'playlist','playlists')],
    ['Podcasts','声',"showTab('podcasts')", '', pl_(nPod,'episodio','episodios')],
    ['Estadísticas','数',"showTab('history')", '', 'Tu historial']
  ];
  return `
    ${pls.length ? `<div class="section-title">Tus playlists</div><div class="hgrid">${pls.map(p=>`<div class="pl-tall" onclick="openPlaylist('${jsq(p.id)}')"><div class="a">${playlistArtHTML(p,122,{fluid:true,radius:'0'})}</div><div class="g"></div><div class="n">${escapeHtml(p.name)}</div></div>`).join('')}</div>` : ''}
    <div class="section-title">Explorar todo<span class="jp">探索</span></div>
    <div class="xgrid">${cats.map(c=>`<div class="xcard" onclick="${c[2]}"><div class="xt"><span class="xk">${c[1]}</span><b>${c[0]}</b><small>${c[4]}</small></div>${c[3] || `<div class="xa xa-jp">${c[1]}</div>`}</div>`).join('')}</div>`;
}
function srchNorm(x){ return String(x||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase(); }
let searchFilter = 'all';
function getRecentItems(){ const l = lsGet('celestia:recent-items', []); return Array.isArray(l) ? l : []; }
function addRecentItem(k, id){
  const l = getRecentItems().filter(x=>!(x.k===k && x.id===id)); l.unshift({k, id});
  lsSet('celestia:recent-items', l.slice(0,20));
}
function removeRecentItem(i){ const l = getRecentItems(); l.splice(i,1); lsSet('celestia:recent-items', l); doSearch(''); }
function setSearchFilter(f){ searchFilter = f; doSearch(currentSearchText()); }
function currentSearchText(){ const inp = document.getElementById('searchInput'); return inp ? inp.value : ''; }
const SRCH_X = `<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round"><path d="M5 5l14 14M19 5L5 19"/></svg>`;
function recentRowHTML(r, i){
  const xb = `<button class="rec-x" onclick="event.stopPropagation();removeRecentItem(${i})">${SRCH_X}</button>`;
  const ea = escapeHtml(r.id), own = escapeHtml(profile.name||'Tú');
  if(r.k==='song'){
    const t = tracks.find(x=>x.id===r.id && !x.isPodcast); if(!t) return '';
    return `<div class="row ${currentTrack && currentTrack.id===t.id ? 'playing' : ''}" data-tid="${ea}" data-rk="song" data-rid="${ea}" onclick="playTrack('${jsq(t.id)}','all')"><div class="art">${trackArt(t,48)}</div>
      <div class="meta"><div class="t">${escapeHtml(t.title)}</div><div class="s">Canción • ${escapeHtml(t.artist)}</div></div>${xb}</div>`;
  }
  if(r.k==='artist'){
    if(!getArtists().includes(r.id)) return '';
    return `<div class="row" data-rk="artist" data-rid="${ea}" onclick="openArtist('${encA(r.id)}')"><div class="art" style="border-radius:50%">${artistArt(r.id,46)}</div>
      <div class="meta"><div class="t">${ea}</div><div class="s">Artista</div></div>${xb}</div>`;
  }
  if(r.k==='album'){
    const [alb, art] = r.id.split('|||'); const idx = getAlbums().findIndex(a=>a.album===alb && a.artist===art); if(idx<0) return '';
    const al = getAlbums()[idx];
    return `<div class="row" data-rk="album" data-rid="${ea}" onclick="openAlbum(${idx})"><div class="art">${trackArt(bestCoverTrack(al.tracks),46)}</div>
      <div class="meta"><div class="t">${escapeHtml(alb)}</div><div class="s">Álbum • ${escapeHtml(art)}</div></div>${xb}</div>`;
  }
  if(r.k==='playlist'){
    const p = playlists.find(x=>x.id===r.id); if(!p) return '';
    return `<div class="row" data-rk="playlist" data-rid="${ea}" onclick="openPlaylist('${jsq(p.id)}')"><div class="art">${playlistArtHTML(p,46,{fluid:true,radius:'0'})}</div>
      <div class="meta"><div class="t">${escapeHtml(p.name)}</div><div class="s">Playlist • ${own}</div></div>${xb}</div>`;
  }
  return '';
}
function doSearch(q){
  const box = document.getElementById('searchResults');
  if(!box || !window.__srchActive) return;
  q = (q||'').trim();
  window.__lastSearchQ = q;
  if(!q){
    const rows = getRecentItems().map((r,i)=>recentRowHTML(r,i)).join('');
    box.innerHTML = rows ? `<div class="srch-rec-title">Recientes</div>${rows}` : '';
    return;
  }
  const n = srchNorm(q);
  const songs = musicTracks().filter(t=> srchNorm(t.title).includes(n) || srchNorm(t.artist).includes(n) || srchNorm(t.album).includes(n));
  const artists = getArtists().filter(a=>srchNorm(a).includes(n));
  const albums = getAlbums().map((al,idx)=>({al,idx})).filter(x=>srchNorm(x.al.album).includes(n));
  const pls = playlists.filter(p=>srchNorm(p.name).includes(n));
  if(!songs.length && !artists.length && !albums.length && !pls.length){ box.innerHTML = `<div class="empty"><p>No se encontraron resultados para "${escapeHtml(q)}".</p></div>`; return; }
  const F = searchFilter, all = F==='all';
  const chips = [['all','Todo'],['songs','Canciones'],['artists','Artistas'],['albums','Álbumes'],['playlists','Playlists']]
    .map(([k,l])=>`<div class="srch-chip ${F===k?'active':''}" onclick="setSearchFilter('${k}')">${l}</div>`).join('');
  let h = `<div class="lib-chips srch-chips">${chips}</div>`, body = '';
  if((all||F==='songs') && songs.length) body += `<div class="section-title">Canciones</div>` + (all? songs.slice(0,6) : songs).map(t=>trackRow(t,{showAlbum:true})).join('');
  if((all||F==='artists') && artists.length) body += `<div class="section-title">Artistas</div>` + (all? artists.slice(0,3) : artists).map(a=>`<div class="row" data-rk="artist" data-rid="${escapeHtml(a)}" onclick="openArtist('${encA(a)}')"><div class="art" style="border-radius:50%">${artistArt(a,46)}</div><div class="meta"><div class="t">${escapeHtml(a)}</div><div class="s">Artista</div></div></div>`).join('');
  if((all||F==='albums') && albums.length) body += `<div class="section-title">Álbumes</div>` + (all? albums.slice(0,3) : albums).map(x=>`<div class="row" data-rk="album" data-rid="${escapeHtml(x.al.album+'|||'+x.al.artist)}" onclick="openAlbum(${x.idx})"><div class="art">${trackArt(bestCoverTrack(x.al.tracks),46)}</div><div class="meta"><div class="t">${escapeHtml(x.al.album)}</div><div class="s">Álbum • ${escapeHtml(x.al.artist)}</div></div></div>`).join('');
  if((all||F==='playlists') && pls.length) body += `<div class="section-title">Playlists</div>` + (all? pls.slice(0,3) : pls).map(p=>`<div class="row" data-rk="playlist" data-rid="${escapeHtml(p.id)}" onclick="openPlaylist('${jsq(p.id)}')"><div class="art">${playlistArtHTML(p,46,{fluid:true,radius:'0'})}</div><div class="meta"><div class="t">${escapeHtml(p.name)}</div><div class="s">Playlist • ${escapeHtml(profile.name||'Tú')}</div></div></div>`).join('');
  box.innerHTML = h + (body || `<div class="empty"><p>Sin resultados en esta categoría.</p></div>`);
}

