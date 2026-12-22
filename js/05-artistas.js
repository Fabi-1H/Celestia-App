/* ===== Artistas unificados: "Shakira", "Shakira, Maluma", "Shakira; Karol G", "ShakiraVevo"… son la misma artista ===== */
const A_STRONG = /\s*;\s*|\s+(?:feat\.?|ft\.?|featuring)\s+|\s+x\s+/i;
const A_WEAK = /\s*,\s*|\s+&\s+|\s+y\s+|\s*\/\s*|\s+\+\s+/i;
function aKeyOf(raw){
  let t = String(raw==null?'':raw).normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().trim();
  t = t.replace(/\s*-\s*topic$/,'');
  let c = t.replace(/[^a-z0-9]+/g,'');
  c = c.replace(/(?:vevo|official|oficial)$/,(m)=> c.length>m.length+2 ? '' : m);
  return c;
}
function aCleanName(raw){
  return String(raw||'').replace(/\s*-\s*topic$/i,'').replace(/\s*(?:vevo|official|oficial)$/i,(m,o,str)=> str.replace(m,'').trim().length>2 ? '' : m).trim();
}
let __aCache = null;
function aBuildCache(){
  const cnt = new Map();
  tracks.forEach(t=>{ if(t.isPodcast) return; const r = String(t.artist==null?'':t.artist).replace(/\s+/g,' ').trim(); if(!r) return; cnt.set(r,(cnt.get(r)||0)+1); });
  const solo = new Map();   // clave -> {name,count} de quienes aparecen solos
  const firstTok = new Map(); // clave del 1er nombre -> en cuántos textos distintos encabeza
  cnt.forEach((n,r)=>{
    const multi = A_STRONG.test(r) || A_WEAK.test(r);
    if(!multi){
      const k = aKeyOf(r); if(!k) return;
      const nm = aCleanName(r) || r;
      const cur = solo.get(k);
      const score = n + (/\s/.test(nm)?0.5:0) + (nm===r?0.25:0);
      if(!cur || score>cur.score) solo.set(k,{name:nm,score});
    } else {
      const f = r.split(A_STRONG)[0].split(A_WEAK)[0].trim(); const k = aKeyOf(f);
      if(k) firstTok.set(k,(firstTok.get(k)||0)+1);
    }
  });
  const map = new Map();
  const resolve = (r)=>{
    const multi = A_STRONG.test(r) || A_WEAK.test(r);
    if(!multi){
      let k = aKeyOf(r);
      // "Imagine Dragons V" (letra suelta al final) -> la artista conocida
      const words = r.split(' ');
      if(words.length>2 && words[words.length-1].length===1){ const k2 = aKeyOf(words.slice(0,-1).join(' ')); if(solo.has(k2)) k = k2; }
      const sn = solo.get(k);
      return {key:k, name: sn? sn.name : (aCleanName(r)||r)};
    }
    const toks = r.split(A_STRONG).flatMap(x=>x.split(A_WEAK)).map(x=>x.trim()).filter(Boolean);
    for(const tk of toks){ const k = aKeyOf(tk); if(solo.has(k)) return {key:k, name:solo.get(k).name}; }
    const f = toks[0]||r, kf = aKeyOf(f);
    if(A_STRONG.test(r) || (firstTok.get(kf)||0)>=2) return {key:kf, name:aCleanName(f)||f};
    return {key:aKeyOf(r), name:r};
  };
  return {map, resolve};
}
function aCanon(a){
  if(!__aCache || __aCache.n!==tracks.length){ __aCache = Object.assign(aBuildCache(), {n:tracks.length}); }
  const r = String(a==null?'':a).replace(/\s+/g,' ').trim();
  let v = __aCache.map.get(r);
  if(!v){ v = __aCache.resolve(r); __aCache.map.set(r,v); }
  return v;
}
function akey(a){ return aCanon(a).key; }
function artistDisplayName(a){ const v = aCanon(a); return v.name || String(a||'').trim(); }
function jsq(x){ return String(x).replace(/\\/g,'\\\\').replace(/'/g,"\\'").replace(/"/g,'&quot;').replace(/\n/g,' '); }
function encA(a){ return encodeURIComponent(a).replace(/'/g,'%27'); }
function bestCoverTrack(list){ return list.find(t=>t.cover) || list[0]; }
function trackPlayCount(id){ let n=0; historyWeeks.forEach(w=>{ n += (w.plays && w.plays[id]) || 0; }); return n; }
function getArtistPopular(a){
  return getArtistTracks(a).slice().sort((x,y)=> (trackPlayCount(y.id)-trackPlayCount(x.id)) || x.title.localeCompare(y.title,'es',{sensitivity:'base'}));
}
function fmtMinutes(list){
  const sec = list.reduce((n,t)=>n+(t.duration||0),0);
  if(!sec) return '';
  const m = Math.round(sec/60);
  return m>=60 ? Math.floor(m/60)+' h '+(m%60)+' min' : Math.max(1,m)+' min';
}
const SP_ICON = {
  back:`<svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M15 18l-6-6 6-6"/></svg>`,
  dots:`<svg width="24" height="24" viewBox="0 0 24 24" fill="currentColor"><circle cx="12" cy="5" r="1.7"/><circle cx="12" cy="12" r="1.7"/><circle cx="12" cy="19" r="1.7"/></svg>`,
  shuffle:`<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M17 3h4v4M21 3l-7 7M3 21l6-6M3 3h4l14 18h4"/></svg>`,
  play:`<svg width="28" height="28" viewBox="0 0 24 24" fill="currentColor"><path d="M7 4.5l13 7.5-13 7.5v-15z"/></svg>`,
  download:`<svg width="30" height="30" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"/><path d="M12 7v9M8.5 12.5L12 16l3.5-3.5"/></svg>`,
  checkFill:`<span class="sp-checkfill"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg></span>`,
  checkOn:`<svg width="26" height="26" viewBox="0 0 24 24"><circle cx="12" cy="12" r="11" fill="currentColor"/><path d="M6.8 12.4l3.8 3.8 6.6-7" fill="none" stroke="var(--accent-ink)" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/></svg>`,
  checkOff:`<svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><circle cx="12" cy="12" r="10.2"/><path d="M12 7.5v9M7.5 12h9"/></svg>`,
  note:`<svg width="60" height="60" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.4"><path d="M9 18V5l12-2v13M9 9l12-2M9 18a3 3 0 11-6 0 3 3 0 016 0zM21 16a3 3 0 11-6 0 3 3 0 016 0z"/></svg>`
};
const __ic = (p)=>`<svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round">${p}</svg>`;
Object.assign(SP_ICON, {
  pen: __ic('<path d="M16.5 3.5a2.1 2.1 0 013 3L7.5 18.5 3 20l1.5-4.5z"/>'),
  lines: __ic('<path d="M4 7h16M4 12h16M4 17h16"/>'),
  trash: __ic('<path d="M3.5 6h17M9 6V4h6v2M18.5 6l-1 14h-11l-1-14M10 10.5v6M14 10.5v6"/>'),
  video: __ic('<rect x="3" y="4.5" width="18" height="15" rx="2.2"/><path d="M10.2 9.2l4.6 2.8-4.6 2.8z"/>'),
  invite: __ic('<circle cx="10" cy="8.5" r="3.8"/><path d="M3 20.5a7 7 0 0114 0M19 6.5v5M16.5 9h5"/>'),
  folder: __ic('<path d="M3 6.5A2 2 0 015 4.5h4l2 2h8a2 2 0 012 2v9a2 2 0 01-2 2H5a2 2 0 01-2-2z"/>'),
  profileOff: __ic('<circle cx="12" cy="12" r="9.5"/><circle cx="12" cy="10" r="3"/><path d="M6.3 18.2a7 7 0 0111.4 0"/>'),
  sparkle: __ic('<path d="M20.5 12.5V18a2.5 2.5 0 01-2.5 2.5H6A2.5 2.5 0 013.5 18V6A2.5 2.5 0 016 3.5h6"/><path d="M8.2 16.4l.9-3.4 6.4-6.4 2.5 2.5-6.4 6.4z"/><path d="M18.5 2.8l.8 1.9 1.9.8-1.9.8-.8 1.9-.8-1.9-1.9-.8 1.9-.8z"/>')
});
function likeBtnHTML(t){ return ''; } // las canciones de álbum/artista no llevan ningún símbolo; para "me gusta" está el botón del álbum y el corazón del reproductor
function refreshLikeAllBtn(){
  const b = document.getElementById('spLikeAll'); if(!b) return;
  const list = window.__spLikeList || [];
  const all = !!(list.length && list.every(t=>t.liked));
  if(b.dataset.all === String(all)) return;
  b.dataset.all = String(all);
  b.innerHTML = all ? SP_ICON.checkFill : SP_ICON.checkOff;
  b.style.color = all ? '' : 'var(--text-dim)';
  popEl(b);
}
function toggleLikeAll(){
  const list = window.__spLikeList || [];
  if(!list.length) return;
  buzz(14);
  const all = list.every(t=>t.liked);
  list.forEach(t=>{ t.liked = !all; idbUpdateTrackFields(t.id,{liked:t.liked}); });
  updatePlayIcons();
  showToast(all ? 'Quitado de Tus me gusta' : 'Agregado a Tus me gusta');
}
function popEl(el){ if(!el) return; el.classList.remove('pop'); void el.offsetWidth; el.classList.add('pop'); }
Object.assign(SP_ICON, {
  pause:`<svg width="28" height="28" viewBox="0 0 24 24" fill="currentColor"><rect x="6" y="4.5" width="4.6" height="15" rx="1.2"/><rect x="13.4" y="4.5" width="4.6" height="15" rx="1.2"/></svg>`,
  share:`<svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="18" cy="5" r="3"/><circle cx="6" cy="12" r="3"/><circle cx="18" cy="19" r="3"/><path d="M8.6 13.5l6.8 4M15.4 6.5l-6.8 4"/></svg>`,
  dl:`<svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"/><path d="M12 7v9M8.5 12.5L12 16l3.5-3.5"/></svg>`,
  user:`<svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="8" r="4"/><path d="M4 21c0-4 4-6 8-6s8 2 8 6"/></svg>`,
  follow:`<svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M3 5v5M0.5 7.5h5" transform="translate(1 0)"/><circle cx="14" cy="9" r="4"/><path d="M6.5 21c0-4 3.2-6 7.5-6s7.5 2 7.5 6"/></svg>`,
  following:`<svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="10" cy="8" r="4"/><path d="M2.5 21c0-4 3.2-6 7.5-6 1.6 0 3 .3 4.2.8M16 18l2.5 2.5L23 15.5"/></svg>`,
  block:`<svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><circle cx="12" cy="12" r="10"/><path d="M7.5 12h9"/></svg>`,
  queue:`<svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M3 6h11M3 11h8M3 16h8M18 10v9M13.5 14.5h9"/></svg>`,
  jam:`<svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="9" cy="12" r="6"/><circle cx="15" cy="12" r="6"/></svg>`,
  radio:`<svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><circle cx="12" cy="12" r="2.2"/><path d="M7.9 7.9a5.8 5.8 0 000 8.2M16.1 7.9a5.8 5.8 0 010 8.2M4.9 4.9a10 10 0 000 14.2M19.1 4.9a10 10 0 010 14.2"/></svg>`,
  plus:`<svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><circle cx="12" cy="12" r="10"/><path d="M12 7.5v9M7.5 12h9"/></svg>`,
  image:`<svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="3" width="18" height="18" rx="2.5"/><circle cx="8.5" cy="8.5" r="1.6"/><path d="M21 15l-5-5L5 21"/></svg>`,
  refresh:`<svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M21 12a9 9 0 11-3-6.7L21 8M21 3v5h-5"/></svg>`,
  list:`<svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M4 6h11M4 12h11M4 18h6M17 12v7a2.5 2.5 0 11-2-2.4V9l5-1v9"/></svg>`
});
function playCollection(expr){
  const q = buildQueue(expr);
  if(!q.length){ showToast('No hay canciones para reproducir'); return; }
  const first = (shuffleOn && !expr.startsWith('radio:')) ? q[Math.floor(Math.random()*q.length)] : q[0];
  playTrack(first.id, expr);
}
function shufflePlayCollection(expr){
  if(!shuffleOn) toggleShuffle();
  playCollection(expr);
}
/* botón de play grande: se convierte en pausa cuando este álbum/artista es lo que suena */
function onSpPlay(expr){
  if(window.__curExpr===expr && currentTrack){ togglePlay(); } else { playCollection(expr); }
}
function refreshSpPlay(){
  document.querySelectorAll('#spPlayBtn, .sp-play-mini').forEach(b=>{
    const active = window.__curExpr===b.dataset.expr && !!isPlaying;
    if(b.dataset.state !== String(active)){
      b.dataset.state = String(active);
      b.innerHTML = active ? SP_ICON.pause : SP_ICON.play;
      if(b.id==='spPlayBtn'){ b.classList.toggle('playing', active); popEl(b); }
    }
  });
}
function stickyBarHTML(title, expr, active){
  return `<div class="sp-sticky" id="spSticky">
    <button class="sb-back" onclick="showTab('playlists')">${SP_ICON.back}</button>
    <div class="sb-title">${escapeHtml(title)}</div>
    <button class="sb-play sp-play-mini" data-expr="${expr}" data-state="${active}" onclick="onSpPlay('${expr}')">${active?SP_ICON.pause:SP_ICON.play}</button>
  </div>`;
}
function bindStickyBar(main, targetSel){
  const bar = document.getElementById('spSticky'); if(!bar) return;
  const fn = ()=>{
    const tg = main.querySelector(targetSel); if(!tg) return;
    const r = tg.getBoundingClientRect().top - main.getBoundingClientRect().top;
    const p = Math.max(0, Math.min(1, (bar.offsetHeight + 8 - r) / 44));
    bar.style.setProperty('--p', p.toFixed(3));
    bar.classList.toggle('on', p > 0.6);
  };
  main.onscroll = fn; fn();
}
function syncSpUI(){
  refreshLikeAllBtn();
  document.querySelectorAll('.sp-row[data-tid], .row[data-tid], .pc-ep[data-tid]').forEach(r=>{
    r.classList.toggle('playing', !!currentTrack && r.dataset.tid===currentTrack.id);
  });
  refreshSpPlay();
}

/* ---------- hoja de opciones de álbum / artista ---------- */
function collPl(){ const c=window.__collCtx; return (c && c.kind==='playlist') ? playlists.find(p=>p.id===c.id) : null; }
function collExpr(){ const c=window.__collCtx; return c.kind==='album' ? 'album:'+c.idx : (c.kind==='playlist' ? 'playlist:'+c.id : 'artistpop:'+encA(c.artist)); }
function collTracks(){ const c=window.__collCtx; if(!c) return []; if(c.kind==='playlist'){ const p=collPl(); return p ? p.trackIds.map(id=>tracks.find(t=>t.id===id)).filter(Boolean) : []; } return c.kind==='album' ? (getAlbums()[c.idx]||{tracks:[]}).tracks : getArtistTracks(c.artist); }
function spmHead(){
  const c = window.__collCtx;
  if(c.kind==='playlist'){
    const p = collPl();
    return `<div class="spm-head" style="--i:0"><div class="spm-art">${playlistArtHTML(p, 56, {fluid:true, radius:'0'})}</div>
      <div style="min-width:0;"><div class="spm-k">プレイリスト</div><div class="t">${escapeHtml(p.name)}</div><div class="s">de ${escapeHtml(profile.name||'Tú')} • Playlist pública</div></div></div>`;
  }
  if(c.kind==='album'){
    const al = getAlbums()[c.idx];
    const ct = bestCoverTrack(al.tracks);
    return `<div class="spm-head" style="--i:0"><div class="spm-art">${ct && ct.cover ? trackArt(ct,56) : SP_ICON.note.replace('width="60" height="60"','width="28" height="28"')}</div>
      <div style="min-width:0;"><div class="t">${escapeHtml(al.album)}</div><div class="s">${escapeHtml(al.artist)}</div></div></div>`;
  }
  const src = artistImgSrc(c.artist);
  return `<div class="spm-head" style="--i:0"><div class="spm-art round">${src ? `<img src="${src}">` : SP_ICON.note.replace('width="60" height="60"','width="28" height="28"')}</div>
    <div style="min-width:0;"><div class="t">${escapeHtml(c.artist)}</div></div></div>`;
}
function spmOpt(icon,label,action,i,extra){
  return `<button class="spm-opt ${extra&&extra.on?'on':''}" style="--i:${i}" onclick="${action}"><span class="spm-ic">${icon}</span><span class="spm-lb">${label}</span>${extra&&extra.badge?`<span class="spm-badge">${extra.badge}</span>`:''}</button>`;
}
function openArtistMenu(enc){
  const a = decodeURIComponent(enc);
  window.__spLikeList = getArtistTracks(a);
  openCollMenu('artist', a);
}
function openCollMenu(kind, artistName){
  if(kind==='album'){
    const al = getAlbums()[window.currentAlbumIdx]; if(!al) return;
    window.__collCtx = {kind:'album', idx:window.currentAlbumIdx, artist:al.artist};
  } else {
    window.__collCtx = {kind:'artist', artist: artistName || window.currentArtist};
  }
  renderCollMenu();
  const sh = document.getElementById('collSheet'); sh.scrollTop = 0; sh.style.transform='';
  document.getElementById('overlayCollMenu').classList.add('show');
}
function renderCollMenu(){
  const c = window.__collCtx; const body = document.getElementById('collMenuBody');
  let n = 1, h = spmHead();
  if(c.kind==='playlist'){
    const p = collPl(), list = collTracks();
    const feat = (profile.featured||[]).includes(p.id);
    h += spmOpt(SP_ICON.share,'Compartir','collShare()',n++);
    h += spmOpt(SP_ICON.plus,'Agregar a esta playlist','plMenuAddSongs()',n++);
    if(list.length>1) h += spmOpt(SP_ICON.lines,'Editar playlist','plMenuEdit()',n++);
    h += spmOpt(SP_ICON.pen,'Nombre y datos','plMenuInfo()',n++);
    h += spmOpt(SP_ICON.sparkle,'Crear portada','plMenuCover()',n++);
    if(p.cover) h += spmOpt(SP_ICON.refresh,'Restablecer portada','plMenuCoverReset()',n++);
    h += spmOpt(SP_ICON.trash,'Eliminar playlist','plMenuDelete()',n++);
    if(list.length && !queueLocked()) h += spmOpt(SP_ICON.queue,'Agregar a la fila','collQueue()',n++);
    h += spmOpt(SP_ICON.plus,'Agregar a otra playlist','collAddPlaylist()',n++);
    h += spmOpt(SP_ICON.profileOff, feat ? 'Eliminar del perfil' : 'Agregar al perfil','plMenuProfile()',n++,{on:feat});
  } else if(c.kind==='album'){
    const all = collTracks().length && collTracks().every(t=>t.liked);
    h += spmOpt(SP_ICON.share,'Compartir','collShare()',n++);
    h += spmOpt(all? SP_ICON.checkFill : SP_ICON.checkOff, all? 'Quitar de Tus me gusta' : 'Agregar a Tus me gusta','collLikeAll()',n++,{on:all});
    h += spmOpt(SP_ICON.image,'Cambiar portada del álbum','collPickAlbumImage()',n++);
    if(isAlbumManual(c.artist, getAlbums()[c.idx].album)) h += spmOpt(SP_ICON.refresh,'Volver a la portada automática','collResetAlbumImage()',n++);
    h += spmOpt(SP_ICON.dl,'Descargar','collDownload()',n++);
    h += spmOpt(SP_ICON.user,'Ir al artista','collGoArtist()',n++);
    if(!queueLocked()) h += spmOpt(SP_ICON.queue,'Agregar a la fila','collQueue()',n++);
    h += spmOpt(SP_ICON.radio,'Ir a la radio del álbum','collRadio()',n++);
    h += spmOpt(SP_ICON.plus,'Agregar a playlist','collAddPlaylist()',n++);
  } else {
    const fol = artistFollowing(c.artist), blk = artistBlocked(c.artist);
    h += spmOpt(SP_ICON.share,'Compartir','collShare()',n++);
    if(activeTab!=='artistDetail') h += spmOpt(SP_ICON.user,'Ir al artista','collGoArtist()',n++);
    const allA = collTracks().length && collTracks().every(t=>t.liked);
    h += spmOpt(allA? SP_ICON.checkFill : SP_ICON.checkOff, allA? 'Quitar de Tus me gusta' : 'Agregar a Tus me gusta','collLikeAll()',n++,{on:allA});
    h += spmOpt(SP_ICON.image,'Cambiar foto del artista','collPickImage()',n++);
    if(artistManual[akey(c.artist)]) h += spmOpt(SP_ICON.refresh,'Volver a la foto automática','collResetImage()',n++);
    h += spmOpt(fol? SP_ICON.following : SP_ICON.follow, fol? 'Dejar de seguir' : 'Seguir','collFollow()',n++,{on:fol});
    h += spmOpt(SP_ICON.block, blk? 'Volver a reproducir a este artista' : 'No reproducir a este artista','collBlock()',n++,{on:blk});
    h += spmOpt(SP_ICON.radio,'Ir a la radio del artista','collRadio()',n++);
    h += spmOpt(SP_ICON.plus,'Agregar a playlist','collAddPlaylist()',n++);
  }
  body.innerHTML = h;
}
function collShare(){
  const c = window.__collCtx;
  if(c.kind==='playlist'){ closeOverlay('overlayCollMenu'); sharePlaylistFile(c.id); return; }
  const text = c.kind==='album' ? `${getAlbums()[c.idx].album} — ${c.artist}` : (c.kind==='playlist' ? `${(collPl()||{}).name||'Playlist'} — playlist de ${profile.name||'Tú'}` : `${c.artist}`);
  closeOverlay('overlayCollMenu');
  if(navigator.share){ navigator.share({title:text, text:text+' · Escúchalo en Celestia'}).catch(()=>{}); }
  else if(navigator.clipboard){ navigator.clipboard.writeText(text).then(()=>showToast('Copiado al portapapeles')).catch(()=>showToast('No se pudo compartir en este dispositivo')); }
  else showToast('No se pudo compartir en este dispositivo');
}
function collLikeAll(){ closeOverlay('overlayCollMenu'); toggleLikeAll(); }
function collDownload(){ closeOverlay('overlayCollMenu'); showToast('Ya está guardado en tu dispositivo'); }
function collGoArtist(){ closeOverlay('overlayCollMenu'); openArtist(encA(window.__collCtx.artist)); }
function collQueue(){
  if(queueLocked()) return;
  const list = collTracks(); if(!list.length) return;
  closeOverlay('overlayCollMenu');
  if(!currentTrack){ playCollection(collExpr()); return; }
  currentQueue.splice(currentIndex+1, 0, ...list);
  buzz(12);
  if(!shuffleOn) setQueueOriginalOrder();
  showToast(list.length+' canción(es) agregadas a la fila');
  if(document.getElementById('overlayQueue').classList.contains('show')) renderQueueList();
}
function collRadio(){
  const c = window.__collCtx; closeOverlay('overlayCollMenu');
  playCollection(c.kind==='album' ? 'radio:album:'+c.idx : 'radio:artist:'+encA(c.artist));
}
function collPickImage(){ closeOverlay('overlayCollMenu'); pickArtistImage(window.__collCtx.artist); }
function collPickAlbumImage(){ closeOverlay('overlayCollMenu'); pickAlbumImage(window.__collCtx.idx); }
function collResetAlbumImage(){ closeOverlay('overlayCollMenu'); resetAlbumImage(window.__collCtx.idx); }
function collResetImage(){ closeOverlay('overlayCollMenu'); resetArtistImage(window.__collCtx.artist); }
function collFollow(){ closeOverlay('overlayCollMenu'); toggleFollowArtist(encA(window.__collCtx.artist)); }
function collBlock(){
  const a = window.__collCtx.artist;
  const b = lsGet('celestia:blocked-artists', []);
  const i = b.findIndex(x=>x.toLowerCase()===a.toLowerCase());
  if(i>=0) b.splice(i,1); else b.push(a);
  lsSet('celestia:blocked-artists', b);
  closeOverlay('overlayCollMenu');
  const m = document.getElementById('arMeta'); if(m){ m.innerHTML = artistMetaHTML(a); popEl(m); }
  showToast(i>=0 ? 'Volverá a sonar en tus listas' : 'No sonará en tus listas ni mezclas');
}
function collAddPlaylist(){
  const c = window.__collCtx; const body = document.getElementById('collMenuBody');
  const list = collTracks();
  let h = `<div class="spm-head" style="--i:0"><button class="sp-ic" onclick="renderCollMenu()" style="color:var(--text);">${SP_ICON.back}</button><div class="t">Agregar a playlist</div></div>`;
  const __others = playlists.filter(p=>!(c.kind==='playlist' && p.id===c.id));
  h += __others.length ? __others.slice().reverse().map((p,k)=>{
      const has = list.length && list.every(t=>p.trackIds.includes(t.id));
      return spmOpt(SP_ICON.list, escapeHtml(p.name)+(has?' ✓':''), `collAddToPl('${jsq(p.id)}')`, k+1);
    }).join('') : `<div class="spm-empty">Aún no tienes playlists.</div>`;
  h += spmOpt(SP_ICON.plus,'Nueva playlist','collNewPl()',playlists.length+1);
  body.innerHTML = h;
}
function collAddToPl(pid){
  const p = playlists.find(x=>x.id===pid); if(!p) return;
  const missing = collTracks().filter(t=>!p.trackIds.includes(t.id));
  missing.forEach(t=>p.trackIds.push(t.id));
  savePlaylists();
  closeOverlay('overlayCollMenu');
  showToast(missing.length ? missing.length+' canción(es) agregadas a '+p.name : 'Ya estaba todo en '+p.name);
}
async function collNewPl(){
  let name = await askText('Nueva playlist', {placeholder:'Nombre', ok:'Crear'});
  name = name && name.trim(); if(!name) return;
  playlists.push({id:'pl_'+Date.now(), name, description:'', trackIds: collTracks().map(t=>t.id)});
  await savePlaylists();
  closeOverlay('overlayCollMenu');
  showToast('Playlist creada');
}
/* arrastrar hacia abajo para cerrar la hoja */
(function(){
  const sh = document.getElementById('collSheet'); if(!sh) return;
  let y0 = null, dy = 0;
  sh.addEventListener('touchstart', e=>{ if(sh.scrollTop>0){ y0=null; return; } y0 = e.touches[0].clientY; dy = 0; }, {passive:true});
  sh.addEventListener('touchmove', e=>{
    if(y0===null) return;
    dy = Math.max(0, e.touches[0].clientY - y0);
    if(dy>0){ sh.style.transition='none'; sh.style.transform = `translateY(${dy}px)`; }
  }, {passive:true});
  sh.addEventListener('touchend', ()=>{
    if(y0===null) return;
    sh.style.transition = '';
    if(dy>90){ closeOverlay('overlayCollMenu'); setTimeout(()=>{ sh.style.transform=''; }, 450); }
    else sh.style.transform = '';
    y0 = null; dy = 0;
  });
})();

/* ============ ARTISTA ============ */
function artistFollowing(a){ return lsGet('celestia:following', []).some(x=>x.toLowerCase()===a.toLowerCase()); }
function artistBlocked(a){ return lsGet('celestia:blocked-artists', []).some(x=>x.toLowerCase()===a.toLowerCase()); }
function openArtist(enc){
  window.currentArtist = artistDisplayName(decodeURIComponent(enc));
  window.__artistTab = 'music'; window.__artistShowAll = false;
  activeTab='artistDetail';
  document.getElementById('tabsBar').style.display='none';
  render();
}
function artistMetaHTML(a){
  const at = getArtistTracks(a);
  const n = getAlbums().filter(al=>akey(al.artist)===akey(a)).length;
  const mins = fmtMinutes(at);
  const chip = (t,j)=>`<span class="ar-chip">${t}<span class="jp">${j}</span></span>`;
  return chip(at.length+(at.length===1?' canción':' canciones'),'曲')+(n? chip(n+(n===1?' álbum':' álbumes'),'盤') : '')+(mins? chip(mins,'時間') : '')+(artistBlocked(a)? `<span class="ar-chip">Silenciado</span>` : '');
}
function artistBodyHTML(a, rowAnim){
  const tab = window.__artistTab || 'music';
  const showAll = !!window.__artistShowAll;
  const pop = getArtistPopular(a);
  const expr = `artistpop:${encA(a)}`;
  if(tab==='albums'){
    const albumsOf = getAlbums().map((al,idx)=>({al,idx})).filter(x=>akey(x.al.artist)===akey(a));
    return albumsOf.length
      ? `<div class="ar-h">Álbumes</div><div class="hgrid" style="flex-wrap:wrap;margin:0;padding:0;">${albumsOf.map(({al,idx})=>`
          <div class="card" onclick="openAlbum(${idx})">
            <div class="art">${trackArt(bestCoverTrack(al.tracks),132)}</div>
            <div class="t">${escapeHtml(al.album)}</div><div class="s">${al.tracks.length} canción(es)</div>
          </div>`).join('')}</div>`
      : `<div class="empty" style="padding:30px 10px;"><p>No hay álbumes de este artista.</p></div>`;
  }
  const list = showAll ? pop : pop.slice(0,5);
  return `<div class="ar-h">Populares</div>
    ${list.map((t,i)=>{
      const n = trackPlayCount(t.id);
      const st = rowAnim ? rowAnim(i) : '';
      return `<div class="sp-row ${currentTrack&&currentTrack.id===t.id?'playing':''}" data-tid="${escapeHtml(t.id)}" ${st?`style="${st}"`:''} onclick="playTrack('${jsq(t.id)}','${expr}')">
        <div class="rk">${i+1}</div>
        <div class="rart">${trackArt(t,54)}</div>
        <div class="mt"><div class="t">${escapeHtml(t.title)}</div><div class="s">${n>0? n+(n===1?' reproducción':' reproducciones') : escapeHtml(t.album)}</div></div>
        ${likeBtnHTML(t)}
        <button class="row-menu" onclick="event.stopPropagation();openTrackMenu('${jsq(t.id)}','')">${SP_ICON.dots}</button>
      </div>`;
    }).join('')}
    ${pop.length>5? `<button class="ar-more" onclick="toggleArtistShowAll()">${showAll?'Mostrar menos':'Ver más'}</button>`:''}`;
}
function positionArInd(instant){
  const bar = document.getElementById('arTabs'), ind = document.getElementById('arInd');
  if(!bar || !ind) return;
  const on = bar.querySelector('button.on'); if(!on) return;
  if(instant){ ind.style.transition='none'; }
  ind.style.left = on.offsetLeft+'px'; ind.style.width = on.offsetWidth+'px';
  if(instant){ void ind.offsetWidth; ind.style.transition=''; }
}
function setArtistTab(t){
  if((window.__artistTab||'music')===t) return;
  const dir = t==='albums' ? 1 : -1;
  window.__artistTab = t;
  document.querySelectorAll('#arTabs button').forEach(b=>b.classList.toggle('on', b.dataset.t===t));
  positionArInd(false);
  const body = document.getElementById('arBody'); if(!body) return;
  body.innerHTML = artistBodyHTML(window.currentArtist);
  body.classList.remove('swap-l','swap-r'); void body.offsetWidth;
  body.classList.add(dir>0 ? 'swap-l' : 'swap-r');
}
function toggleArtistShowAll(){
  const was = !!window.__artistShowAll;
  window.__artistShowAll = !was;
  const body = document.getElementById('arBody'); if(!body) return;
  body.innerHTML = artistBodyHTML(window.currentArtist, was ? null : (i)=> i>=5 ? `animation:rowEditIn .38s ease both;animation-delay:${Math.min((i-5)*0.045,0.4)}s;` : '');
}
function toggleFollowArtist(enc){
  const a = decodeURIComponent(enc);
  const f = lsGet('celestia:following', []);
  const i = f.findIndex(x=>x.toLowerCase()===a.toLowerCase());
  if(i>=0) f.splice(i,1); else f.push(a);
  lsSet('celestia:following', f);
  const b = document.getElementById('arFollow');
  if(b && window.currentArtist===a){
    const on = i<0;
    b.classList.toggle('on', on);
    b.textContent = on ? 'Siguiendo' : 'Seguir';
    popEl(b);
  }
  showToast(i>=0 ? 'Dejaste de seguir a '+a : 'Ahora sigues a '+a);
}
function renderArtistDetail(main){
  const a = window.currentArtist;
  const at = getArtistTracks(a);
  const coverT = bestCoverTrack(at);
  const following = artistFollowing(a);
  const tab = window.__artistTab || 'music';
  const expr = `artistpop:${encA(a)}`;
  const active = window.__curExpr===expr && !!isPlaying;
  window.__spLikeList = null;
  const animate = !window.__softNow;
  window.__spLikeList = at;
  main.innerHTML = stickyBarHTML(a, expr, active) + `
    <div class="ar-hero">
      ${artistImgSrc(a) ? `<img src="${artistImgSrc(a)}">` : SP_ICON.note}
      <button class="ar-cam" onclick="pickArtistImage(window.currentArtist)">${SP_ICON.image}</button>
      <div class="ar-titles"><div class="pl-kick">ARTISTA<span class="jp">アーティスト</span></div><div class="ar-name">${escapeHtml(a)}</div></div>
    </div>
    <div class="ar-meta" id="arMeta">${artistMetaHTML(a)}</div>
    <div class="sp-actions" style="margin-top:0;">
      <div class="sp-thumb">${trackArt(coverT,46)}</div>
      <button class="ar-follow ${following?'on':''}" id="arFollow" onclick="toggleFollowArtist('${encA(a)}')">${following?'Siguiendo':'Seguir'}</button>
      <button class="sp-ic" onclick="openCollMenu('artist')">${SP_ICON.dots}</button>
      <div style="flex:1"></div>
      <button class="sp-ic ${shuffleOn?'active-accent':''}" id="plShuffleBtn" onclick="toggleShuffle()">${SP_ICON.shuffle}</button>
      <button class="sp-play ${active?'playing':''}" id="spPlayBtn" data-expr="${expr}" data-state="${active}" onclick="onSpPlay('${expr}')" ${at.length?'':'disabled'}>${active?SP_ICON.pause:SP_ICON.play}</button>
    </div>
    <div class="ar-tabs" id="arTabs">
      <button data-t="music" class="${tab==='music'?'on':''}" onclick="setArtistTab('music')">Música</button>
      <button data-t="albums" class="${tab==='albums'?'on':''}" onclick="setArtistTab('albums')">Álbumes</button>
      <div class="ar-ind" id="arInd"></div>
    </div>
    <div id="arBody">${artistBodyHTML(a, animate ? (i)=>`animation:rowEditIn .38s ease both;animation-delay:${Math.min(i*0.045,0.4)}s;` : null)}</div>`;
  positionArInd(true);
  requestAnimationFrame(()=>positionArInd(true));
  bindStickyBar(main, '.ar-name');
}

function renderAlbums(main){
  const list = getAlbums();
  if(!list.length){ main.innerHTML = emptyState(noteIcon,'Sin álbumes','Importa música para organizarla por álbum.',null); return; }
  main.innerHTML = `<div class="section-title">Álbumes<span class="jp">アルバム</span></div><div class="hgrid album-grid" style="flex-wrap:wrap;">
    ${list.map((al,i)=>`<div class="card" onclick="openAlbum(${i})">
      <div class="art">${trackArt(al.tracks[0],132,true)}</div>
      <div class="t">${escapeHtml(al.album)}</div><div class="s">${escapeHtml(al.artist)}</div>
    </div>`).join('')}</div>`;
}
function openAlbum(i){
  window.currentAlbumIdx=i; activeTab='albumDetail';
  document.getElementById('tabsBar').style.display='none';
  render();
}
function renderAlbumDetail(main){
  const al = getAlbums()[window.currentAlbumIdx];
  if(!al){ showTab('playlists'); return; }
  const coverT = bestCoverTrack(al.tracks);
  const idx = window.currentAlbumIdx;
  const expr = 'album:'+idx;
  const allLiked = al.tracks.length && al.tracks.every(t=>t.liked);
  const active = window.__curExpr===expr && !!isPlaying;
  window.__spLikeList = al.tracks;
  const animate = !window.__softNow;
  const mins = fmtMinutes(al.tracks);
  main.innerHTML = stickyBarHTML(al.album, expr, active) + `<div class="pl-header-bg" id="albHeaderBg" style="margin-top:0;">
    <div style="height:calc(54px + var(--sai-t,env(safe-area-inset-top)));"></div>
    <div class="pl-hero"><div class="sp-cover">${coverT && coverT.cover ? trackArt(coverT,270) : SP_ICON.note}</div>
    <div class="pl-hero-info"><div class="pl-kick">ÁLBUM<span class="jp">アルバム</span></div>
    <div class="sp-title">${escapeHtml(al.album)}</div>
    <div class="sp-byline" onclick="openArtist('${encA(al.artist)}')">
      <div class="av">${artistArt(al.artist,26)}</div>
      <div class="nm">${escapeHtml(al.artist)}</div>
    </div>
    <div class="sp-meta">${al.tracks.length} canción(es)${mins? ' • '+mins:''}</div></div></div>
    <div class="sp-actions">
      <div class="sp-thumb">${trackArt(coverT,46)}</div>
      <button class="sp-ic" id="spLikeAll" data-all="${!!allLiked}" onclick="toggleLikeAll()" style="${allLiked?'':'color:var(--text-dim)'}">${allLiked?SP_ICON.checkFill:SP_ICON.checkOff}</button>
      <button class="sp-ic" onclick="popEl(this);showToast('Ya está guardado en tu dispositivo')">${SP_ICON.download}</button>
      <button class="sp-ic" onclick="openCollMenu('album')">${SP_ICON.dots}</button>
      <div style="flex:1"></div>
      <button class="sp-ic ${shuffleOn?'active-accent':''}" id="plShuffleBtn" onclick="toggleShuffle()">${SP_ICON.shuffle}</button>
      <button class="sp-play ${active?'playing':''}" id="spPlayBtn" data-expr="${expr}" data-state="${active}" onclick="onSpPlay('${expr}')">${active?SP_ICON.pause:SP_ICON.play}</button>
    </div>
  </div>
  ${al.tracks.map((t,i)=>`<div class="sp-row ${currentTrack&&currentTrack.id===t.id?'playing':''}" data-tid="${escapeHtml(t.id)}" onclick="playTrack('${jsq(t.id)}','${expr}')" style="${animate?`animation:rowEditIn .38s ease both;animation-delay:${Math.min(i*0.045,0.45)}s;`:''}">
      <div class="rk">${i+1}</div>
      <div class="mt"><div class="t">${escapeHtml(t.title)}</div><div class="s">${t.duration? fmtTime(t.duration) : escapeHtml(t.artist)}</div></div>
      ${likeBtnHTML(t)}
      <button class="row-menu" onclick="event.stopPropagation();openTrackMenu('${jsq(t.id)}','')">${SP_ICON.dots}</button>
    </div>`).join('')}`;
  applyHeaderGradient('albHeaderBg', coverT);
  bindStickyBar(main, '.sp-title');
}

function buildLibraryItems(filter){
  const items = [];
  if(filter==='Playlists'){
    items.push({type:'liked', name:'Tus me gusta', subtitle:'Playlist • '+(profile.name||'Tú')});
    playlists.slice().reverse().forEach(p=> items.push({type:'playlist', id:p.id, name:p.name, subtitle:'Playlist • '+(profile.name||'Tú')}));
  }
  if(filter==='Álbumes'){
    getAlbums().forEach((al,i)=> items.push({type:'album', idx:i, name:al.album, subtitle:'Álbum • '+al.artist}));
  }
  if(filter==='Artistas'){
    getArtists().forEach(a=> items.push({type:'artist', name:a, subtitle:'Artista'}));
  }
  if(window.__libSort==='alpha') items.sort((a,b)=>a.name.localeCompare(b.name));
  return items;
}
function libItemArt(item, size){
  const r = item.type==='artist'? '12px':'12px';
  if(item.type==='liked'){
    return `<div class="quick-art heart" style="width:${size}px;height:${size}px;border-radius:${r};flex-shrink:0;"><svg width="${Math.round(size*0.42)}" height="${Math.round(size*0.42)}" viewBox="0 0 24 24" fill="#fff" stroke="none"><path d="M12 21s-7.5-4.8-10-9.3C.5 8 2 4.5 5.5 4 8 3.6 10 5 12 7.5 14 5 16 3.6 18.5 4 22 4.5 23.5 8 22 11.7 19.5 16.2 12 21 12 21z"/></svg></div>`;
  }
  if(item.type==='playlist'){
    const p = playlists.find(x=>x.id===item.id);
    return p ? playlistArtHTML(p, size, {radius: r}) : `<div class="art" style="width:${size}px;height:${size}px;border-radius:${r};flex-shrink:0;">${noteIcon}</div>`;
  }
  if(item.type==='album'){
    const al = item.al || getAlbums()[item.idx];
    return `<div class="art" style="width:${size}px;height:${size}px;border-radius:${r};flex-shrink:0;">${trackArt(al.tracks[0],size)}</div>`;
  }
  return `<div class="art" style="width:${size}px;height:${size}px;border-radius:${r};flex-shrink:0;">${artistArt(item.name,size)}</div>`;
}
function libItemClick(item){
  if(item.type==='liked') return 'openLiked()';
  if(item.type==='playlist') return `openPlaylist('${item.id}')`;
  if(item.type==='album') return `openAlbum(${item.idx})`;
  return `openArtist('${encodeURIComponent(item.name)}')`;
}
function libRow(item){
  return `<div class="row" onclick="${libItemClick(item)}">${libItemArt(item,52)}
    <div class="meta"><div class="t">${escapeHtml(item.name)}</div><div class="s">${escapeHtml(item.subtitle)}</div></div>
  </div>`;
}
function libCard(item){
  return `<div class="card" onclick="${libItemClick(item)}">${libItemArt(item,132)}
    <div class="t">${escapeHtml(item.name)}</div><div class="s">${escapeHtml(item.subtitle)}</div>
  </div>`;
}
