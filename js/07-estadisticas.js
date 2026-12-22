/* ============ ESTADÍSTICAS DE REPRODUCCIÓN ============ */
const MONTHS_ES = ['ene','feb','mar','abr','may','jun','jul','ago','sep','oct','nov','dic'];
function isoWeekKey(d=new Date()){
  const date = new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()));
  const day = date.getUTCDay() || 7;
  date.setUTCDate(date.getUTCDate() + 4 - day);
  const yearStart = new Date(Date.UTC(date.getUTCFullYear(),0,1));
  const weekNo = Math.ceil((((date - yearStart) / 86400000) + 1)/7);
  return `${date.getUTCFullYear()}-W${weekNo}`;
}
function weekRangeLabel(d=new Date()){
  const day = (d.getDay()+6)%7;
  const monday = new Date(d); monday.setDate(d.getDate()-day);
  const sunday = new Date(monday); sunday.setDate(monday.getDate()+6);
  return `${monday.getDate()} de ${MONTHS_ES[monday.getMonth()]} – ${sunday.getDate()} de ${MONTHS_ES[sunday.getMonth()]}`;
}
function weeksAgo(w){
  const a = isoWeekMonday(isoWeekKey()), b = isoWeekMonday(w && w.weekKey);
  return (a && b) ? Math.max(0, Math.round((a-b)/(7*86400000))) : 0;
}
function weekTabLabel(w){ const n = weeksAgo(w); return n===0 ? 'Esta semana' : (n===1 ? 'Semana pasada' : 'Hace '+n+' semanas'); }
function currentWeekBucket(){
  const key = isoWeekKey();
  let w = historyWeeks.find(x=>x.weekKey===key);
  if(!w){
    w = {weekKey:key, rangeLabel:weekRangeLabel(), plays:{}, artistPlays:{}, totalSeconds:0};
    historyWeeks.push(w);
    if(historyWeeks.length>3) historyWeeks.shift(); // borra la semana más antigua
  }
  return w;
}
function mergedArtistPlays(w){
  const lib = {}; getArtists().forEach(n=>{ lib[akey(n)] = n; });
  const m = {};
  Object.entries((w&&w.artistPlays)||{}).forEach(([name,c])=>{
    const k = akey(name); if(!k) return;
    if(!m[k]) m[k] = {name: lib[k] || name.replace(/\s+/g,' ').trim(), c:0};
    m[k].c += c;
  });
  return Object.values(m).sort((a,b)=>b.c-a.c).map(x=>[x.name, x.c]);
}
function artistPlayTotals(){
  const tot = {};
  historyWeeks.forEach(w=>{ Object.entries(w.artistPlays||{}).forEach(([n,c])=>{ const k=akey(n); tot[k]=(tot[k]||0)+c; }); });
  return tot;
}
function registerPlay(track){
  if(track.isPodcast) return; // los podcasts no cuentan en estadísticas de reproducción
  const w = currentWeekBucket();
  w.plays[track.id] = (w.plays[track.id]||0)+1;
  const an = (track.artist||'').replace(/\s+/g,' ').trim();
  w.artistPlays[an] = (w.artistPlays[an]||0)+1;
  try{ const mb = monthBucket(); mb.plays++; mb.artists[an]=(mb.artists[an]||0)+1; const tk = trackKey(track); mb.tracks[tk]=(mb.tracks[tk]||0)+1; }catch(e){}
  saveHistory();
}
function logPlayEvent(track){
  if(isPrivateSession()) return; // sesión privada: no se guarda lo que escuchas
  registerPlay(track);
  recentPlays.push({ts: Date.now(), trackId: track.id, sourceKind: currentSource.kind, sourceName: currentSource.name});
  if(recentPlays.length>300) recentPlays = recentPlays.slice(-300); // no crece sin límite
  saveRecent();
}
let listenSaveTimer = null;
function addListenSeconds(sec){
  if(isPrivateSession() || (currentTrack && currentTrack.isPodcast)) return;
  const w = currentWeekBucket();
  w.totalSeconds = (w.totalSeconds||0) + sec;
  if(!w.daySeconds) w.daySeconds = [0,0,0,0,0,0,0];
  w.daySeconds[(new Date().getDay()+6)%7] += sec; // lunes = 0
  try{ monthBucket().sec += sec; }catch(e){}
  clearTimeout(listenSaveTimer);
  listenSaveTimer = setTimeout(saveHistory, 4000);
}
function topTracksThisWeek(n){
  const w = historyWeeks[historyWeeks.length-1];
  if(!w || w.weekKey!==isoWeekKey()) return []; // si esta semana aún no hay reproducciones, no mostrar las de otra
  return Object.entries(w.plays).sort((a,b)=>b[1]-a[1]).slice(0,n)
    .map(([id,count])=>({track: tracks.find(t=>t.id===id), count})).filter(x=>x.track && !x.track.isPodcast);
}
function renderHistory(main){
  const backBtn = `<button class="stats-back" onclick="showTab('home')">
      <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M15 18l-6-6 6-6"/></svg>
    </button>`;
  if(!historyWeeks.length){
    main.innerHTML = `<div class="stats-header">${backBtn}<div class="stats-title">Estadísticas de reproducción</div></div>` +
      emptyState(noteIcon,'Aún no hay estadísticas','Reproduce canciones y aquí verás tus más escuchadas de la semana.',null);
    return;
  }
  const weeksOrdered = [...historyWeeks].reverse();
  window.__histWeekIdx = window.__histWeekIdx ?? 0;
  const w = weeksOrdered[window.__histWeekIdx] || weeksOrdered[0];
  const weekLabel = weekTabLabel(w);
  const songs = Object.entries(w.plays).sort((a,b)=>b[1]-a[1]).map(([id,c])=>({t:tracks.find(x=>x.id===id),c})).filter(x=>x.t && !x.t.isPodcast);
  const artistsArr = mergedArtistPlays(w);
  const maxSong = songs[0]?songs[0].c:1;
  const maxArtist = artistsArr[0]?artistsArr[0][1]:1;
  const minutes = Math.round((w.totalSeconds||0)/60);
  const topArtist = artistsArr[0]? artistsArr[0][0] : null;

  const prevW = weeksOrdered[window.__histWeekIdx+1] || null;
  const prevMin = prevW? Math.round((prevW.totalSeconds||0)/60) : null;
  let delta = '';
  if(prevMin!==null && prevMin>0){
    const pct = Math.round((minutes-prevMin)/prevMin*100);
    delta = `<span class="st2-delta ${pct>=0?'up':'down'}">${pct>=0?ST_UP:ST_DOWN}${Math.abs(pct)} % vs. la semana anterior</span>`;
  } else if(prevMin===0 && minutes>0){ delta = `<span class="st2-delta up">${ST_UP}Semana nueva</span>`; }
  const days = (w.daySeconds||[0,0,0,0,0,0,0]).map(x=>Math.round((x||0)/60));
  const maxDay = Math.max(1,...days);
  const todayIdx = weeksAgo(w)===0 ? (new Date().getDay()+6)%7 : -1;
  const dayNames = ['L','M','X','J','V','S','D'];
  const totalPlays = songs.reduce((n,x)=>n+x.c,0);
  const activeDays = days.filter(x=>x>0).length;
  const topArtistPlays = artistsArr[0]? artistsArr[0][1] : 0;
  const songRow = (x,i)=>`
      <div class="st2-row" onclick="playTrack('${jsq(x.t.id)}','all')">
        <div class="st2-n">${i+1}</div>
        <div class="st2-art">${trackArt(x.t,80,true)}</div>
        <div class="st2-info"><div class="st2-t">${escapeHtml(x.t.title)}</div><div class="st2-s">${escapeHtml(x.t.artist)}</div>
          <div class="st2-bar"><i style="width:${Math.max(4,x.c/maxSong*100)}%"></i></div></div>
        <div class="st2-count">${x.c}<small>x</small></div>
      </div>`;
  const artistRow = ([an,c],i)=>`
      <div class="st2-row" onclick="openArtist('${encA(an)}')">
        <div class="st2-n">${i+1}</div>
        <div class="st2-art">${artistArt(an,80,true)}</div>
        <div class="st2-info"><div class="st2-t">${escapeHtml(an)}</div>
          <div class="st2-bar"><i style="width:${Math.max(4,c/maxArtist*100)}%"></i></div></div>
        <div class="st2-count">${c}<small>x</small></div>
      </div>`;

  main.innerHTML = `
    <div class="stats-header big">${backBtn}<div class="stats-title">Estadísticas<span class="jp">統計</span></div><span></span></div>
    <div class="week-tabs st2-tabs pill-seg"><div class="pill-thumb"></div>${weeksOrdered.map((wk,i)=>`<button class="${i===window.__histWeekIdx?'active':''}" onclick="statsWeek(${i},this)">${weekTabLabel(wk)}</button>`).join('')}</div>

    <div class="st2-hero" onclick="openStatsDetail('minutes')">
      <div class="st2-kick"><span class="jp0">週</span><span>${compactRange(w)}</span><span class="st2-chev">›</span></div>
      <div class="st2-minrow"><div class="st2-min">${minutes.toLocaleString('es')}</div><div class="st2-unit">minutos<br>escuchados</div></div>
      ${delta}
      <div class="st2-days">${days.map((m,i)=>`
        <div class="st2-day ${i===todayIdx?'today':''}"><div class="st2-col"><i style="height:${m>0?Math.max(8,m/maxDay*100):3}%"></i></div><span>${dayNames[i]}</span></div>`).join('')}</div>
    </div>

    <div class="st2-mini">
      <div><b>${totalPlays.toLocaleString('es')}</b><span>reproducciones</span></div>
      <div><b>${songs.length.toLocaleString('es')}</b><span>canciones</span></div>
      <div><b>${activeDays}<small>/7</small></b><span>días activos</span></div>
    </div>

    ${topArtist? `<div class="st2-top" onclick="openArtist('${encA(topArtist)}')">
      <div class="st2-top-art">${artistArt(topArtist,200)}</div>
      <div class="st2-top-info">
        <div class="st2-kick" style="margin:0 0 6px;"><span class="jp0">一番</span><span>ARTISTA PRINCIPAL</span></div>
        <div class="st2-top-name">${escapeHtml(topArtist)}</div>
        <div class="st2-top-sub">${topArtistPlays} reproducciones</div>
      </div>
      <span class="st2-chev">›</span>
    </div>`:''}

    <div class="section-title st2-sec" style="margin-top:26px;cursor:pointer;" onclick="openStatsDetail('songs')">Canciones más reproducidas
      <span class="see-all">Ver todo ›</span></div>
    <div class="st2-list">${songs.length? songs.slice(0,5).map(songRow).join('') : `<p class="st2-empty">Sin reproducciones esta semana.</p>`}</div>
    <div class="section-title st2-sec" style="cursor:pointer;" onclick="openStatsDetail('artists')">Artistas más reproducidos
      <span class="see-all">Ver todo ›</span></div>
    <div class="st2-list">${artistsArr.length? artistsArr.slice(0,5).map(artistRow).join('') : `<p class="st2-empty">Sin datos.</p>`}</div>
    ${historyLongHTML()}`;
}

function shareStatsText(text){
  if(navigator.share){ navigator.share({text}).catch(()=>{}); }
  else { showToast('No se pudo compartir en este dispositivo'); }
}
function shareCurrentTrack(){
  if(!currentTrack) return;
  shareStatsText(`${currentTrack.title} - ${currentTrack.artist}`);
}
function openStatsDetail(kind){
  window.__statsKind = kind;
  activeTab = 'statsDetail';
  document.getElementById('tabsBar').style.display='none';
  render();
}
const MONTHS_STATS = ['ene','feb','mar','abr','may','jun','jul','ago','sept','oct','nov','dic'];
function isoWeekMonday(key){
  const m = /^(\d+)-W(\d+)$/.exec(key||''); if(!m) return null;
  const y = +m[1], wk = +m[2];
  const jan4 = new Date(y,0,4); const dow = (jan4.getDay()+6)%7;
  return new Date(y,0,4-dow+(wk-1)*7);
}
function compactRange(w){
  const mon = isoWeekMonday(w.weekKey); if(!mon) return w.rangeLabel||'';
  const sun = new Date(mon); sun.setDate(mon.getDate()+6);
  return mon.getMonth()===sun.getMonth()
    ? `${mon.getDate()} – ${sun.getDate()} de ${MONTHS_STATS[sun.getMonth()]}`
    : `${mon.getDate()} de ${MONTHS_STATS[mon.getMonth()]} – ${sun.getDate()} de ${MONTHS_STATS[sun.getMonth()]}`;
}
function songPlaysList(w){
  return Object.entries((w&&w.plays)||{}).sort((a,b)=>b[1]-a[1]).map(([id,c])=>({t:tracks.find(x=>x.id===id),c})).filter(x=>x.t && !x.t.isPodcast);
}
const ST_UP = `<svg width="15" height="9" viewBox="0 0 16 10"><path d="M8 0.8l7.4 8.4H0.6z" fill="#4ADE80"/></svg>`;
const ST_DOWN = `<svg width="15" height="9" viewBox="0 0 16 10"><path d="M8 9.2L0.6 0.8h14.8z" fill="#F87171"/></svg>`;
function moveArrow(rank, prevRank, hasPrev){
  if(!hasPrev) return '';
  if(prevRank==null || rank<prevRank) return ST_UP;   // subió o es nueva en la lista
  if(rank>prevRank) return ST_DOWN;
  return '';
}
function statsHero(range, headline, kj){
  return `<div class="st-hero"><span class="st-kj" aria-hidden="true">${kj}</span><div class="st-range">${range}</div><div class="st-headline">${headline}</div></div>`;
}
function renderStatsDetail(main){
  const kind = window.__statsKind;
  const weeksOrdered = [...historyWeeks].reverse();
  const wi = window.__histWeekIdx || 0;
  const w = weeksOrdered[wi] || weeksOrdered[0];
  const prevW = weeksOrdered[wi+1] || null;
  const range = compactRange(w);
  const rowAnim = (i)=> window.__softNow ? '' : `animation:rowEditIn .38s ease both;animation-delay:${Math.min(i*0.05,0.45)}s;`;
  const dots = `<svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor"><circle cx="12" cy="5" r="1.6"/><circle cx="12" cy="12" r="1.6"/><circle cx="12" cy="19" r="1.6"/></svg>`;
  const backBtn = `<button class="stats-back" onclick="backToStats()">
      <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M15 18l-6-6 6-6"/></svg>
    </button>`;
  const shareBtn = `<button class="stats-back" onclick="shareStatsText(window.__statsShare)">
      <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="18" cy="5" r="2.5"/><circle cx="6" cy="12" r="2.5"/><circle cx="18" cy="19" r="2.5"/><path d="M8.2 10.6l7.6-4.2M8.2 13.4l7.6 4.2"/></svg>
    </button>`;

  if(kind==='songs'){
    const all = songPlaysList(w);
    const list = all.slice(0,10);
    const prevRanks = {}; songPlaysList(prevW).forEach((x,i)=>{ prevRanks[x.t.id] = i+1; });
    const hasPrev = !!prevW && Object.keys(prevRanks).length>0;
    window.__statsShare = `Mis canciones principales (${range}) en Celestia\n` + list.slice(0,5).map((x,i)=>`${i+1}. ${x.t.title} — ${x.t.artist}`).join('\n');
    main.innerHTML = `
      <div class="stats-header big">${backBtn}<div class="stats-title">Canciones principales</div>${shareBtn}</div>
      ${statsHero(range, `Escuchaste <span class="accent-num">${all.length.toLocaleString('es')}</span> ${all.length===1?'canción':'canciones'} esta semana`, '曲')}
      ${list.map((s2,i)=>`
        <div class="stats-rank-row" style="${rowAnim(i)}" onclick="playTrack('${jsq(s2.t.id)}','all')">
          <div class="rk">${moveArrow(i+1, prevRanks[s2.t.id], hasPrev)}<span>${i+1}</span></div>
          <div class="art">${trackArt(s2.t,84)}</div>
          <div class="meta">
            <div class="t">${escapeHtml(s2.t.title)}</div>
            <div class="s">${escapeHtml(s2.t.artist)}</div>
            <div class="plays">${s2.c} ${s2.c===1?'reproducción':'reproducciones'}</div>
          </div>
          <button class="row-menu" onclick="event.stopPropagation();openTrackMenu('${jsq(s2.t.id)}','')">${dots}</button>
        </div>`).join('') || `<p style="color:var(--text-dim);font-size:14px;margin-top:20px;">Sin reproducciones esta semana.</p>`}
    `;
  } else if(kind==='artists'){
    const all = mergedArtistPlays(w);
    const list = all.slice(0,10);
    const prevRanks = {}; if(prevW) mergedArtistPlays(prevW).forEach(([n],i)=>{ prevRanks[akey(n)] = i+1; });
    const hasPrev = !!prevW && Object.keys(prevRanks).length>0;
    // semanas (de las que guarda la app) en que el artista estuvo en el top 5
    const top5Weeks = {};
    weeksOrdered.slice(wi).forEach(wk=>{ mergedArtistPlays(wk).slice(0,5).forEach(([n])=>{ const k=akey(n); top5Weeks[k]=(top5Weeks[k]||0)+1; }); });
    window.__statsShare = `Mis artistas principales (${range}) en Celestia\n` + list.slice(0,5).map(([n],i)=>`${i+1}. ${n}`).join('\n');
    main.innerHTML = `
      <div class="stats-header big">${backBtn}<div class="stats-title">Artistas principales</div>${shareBtn}</div>
      ${statsHero(range, `Escuchaste <span class="accent-num">${all.length.toLocaleString('es')}</span> ${all.length===1?'artista':'artistas'} esta semana`, '人')}
      ${list.map(([a,c],i)=>{
        const k = akey(a), tw = top5Weeks[k]||0;
        return `<div class="stats-rank-row" style="${rowAnim(i)}" onclick="openArtist('${encA(a)}')">
          <div class="rk">${moveArrow(i+1, prevRanks[k], hasPrev)}<span>${i+1}</span></div>
          <div class="art round">${artistArt(a,84)}</div>
          <div class="meta"><div class="t">${escapeHtml(a)}</div>${(i<5 && tw>=2)? `<div class="s">${tw} semanas en el top 5</div>` : ''}</div>
          <button class="row-menu" onclick="event.stopPropagation();openArtistMenu('${encA(a)}')">${dots}</button>
        </div>`;
      }).join('') || `<p style="color:var(--text-dim);font-size:14px;margin-top:20px;">Sin datos esta semana.</p>`}
    `;
  } else {
    // minutos escuchados
    const mins = Math.round((w.totalSeconds||0)/60);
    const prevMins = prevW ? Math.round((prevW.totalSeconds||0)/60) : null;
    const ds = w.daySeconds || null;
    const DAYS = ['L','M','M','J','V','S','D'], DAYS_FULL = ['lunes','martes','miércoles','jueves','viernes','sábado','domingo'];
    const todayIdx = (new Date().getDay()+6)%7;
    let chart = '', extra = '';
    if(ds && ds.some(v=>v>0)){
      const max = Math.max(...ds);
      const topDay = ds.indexOf(max);
      chart = `<div class="st-box"><div class="st-box-h">Minutos por día<span class="jp">日</span></div>
        <div class="day-chart">${ds.map((v,i)=>{
          const m = Math.round(v/60);
          return `<div class="day-col ${i===topDay?'top':''} ${(wi===0&&i===todayIdx)?'today':''}">
            <div class="day-val">${m>0?m:''}</div>
            <div class="day-wrap"><div class="day-bar" style="height:${v>0? Math.max(4, v/max*100) : 0}%;animation-delay:${i*0.05}s"></div></div>
            <div class="day-lbl">${DAYS[i]}</div></div>`;
        }).join('')}</div></div>`;
      const active = ds.filter(v=>v>0);
      const avg = Math.round(active.reduce((a,b)=>a+b,0)/active.length/60);
      extra = `<div class="st-tiles"><div class="st-tile"><small>Día con más música</small><b>${DAYS_FULL[topDay].charAt(0).toUpperCase()+DAYS_FULL[topDay].slice(1)}</b><span>${Math.round(max/60)} min</span></div>
        <div class="st-tile"><small>Promedio por día activo</small><b>${avg} min</b><span>${active.length} ${active.length===1?'día activo':'días activos'}</span></div></div>`;
    } else {
      chart = `<p style="color:var(--text-dim);font-size:14px;margin:22px 0 4px;">El detalle por día se empieza a guardar desde ahora; esta semana aún no lo tiene.</p>`;
    }
    let cmp = '';
    if(prevMins!=null){
      const d = mins - prevMins;
      cmp = `<div class="st-tiles one"><div class="st-tile"><small>Frente a la ${wi===0?'semana pasada':'semana anterior'}</small><b>${d===0?'Igual':(d>0?ST_UP:ST_DOWN)+' '+(d>0?'+':'−')+Math.abs(d)+' min'}</b></div></div>`;
    }
    window.__statsShare = `Escuché ${mins.toLocaleString('es')} minutos de música (${range}) en Celestia`;
    main.innerHTML = `
      <div class="stats-header big">${backBtn}<div class="stats-title">Minutos escuchados</div>${shareBtn}</div>
      ${statsHero(range, `Escuchaste <span class="accent-num">${mins.toLocaleString('es')}</span> ${mins===1?'minuto':'minutos'} esta semana.`, '分')}
      ${chart}${extra}${cmp}
    `;
  }
}
function backToStats(){ activeTab='history'; document.getElementById('tabsBar').style.display='none'; render(); }

function groupRecentPlays(){
  const sorted = [...recentPlays].sort((a,b)=>a.ts-b.ts); // orden cronológico ascendente
  const groups = [];
  let cur = null;
  for(const entry of sorted){
    const dayKey = new Date(entry.ts).toDateString();
    if(cur && cur.dayKey===dayKey && cur.sourceKind===entry.sourceKind && cur.sourceName===entry.sourceName){
      cur.count++; cur.trackIds.push(entry.trackId); cur.lastTs = entry.ts;
    } else {
      cur = {dayKey, sourceKind:entry.sourceKind, sourceName:entry.sourceName, count:1, trackIds:[entry.trackId], lastTs:entry.ts};
      groups.push(cur);
    }
  }
  return groups.reverse(); // más reciente primero
}
function recentDayLabel(dayKey){
  const d = new Date(dayKey);
  const today = new Date(); today.setHours(0,0,0,0);
  const yest = new Date(today); yest.setDate(yest.getDate()-1);
  const dd = new Date(d); dd.setHours(0,0,0,0);
  if(dd.getTime()===today.getTime()) return 'Hoy';
  if(dd.getTime()===yest.getTime()) return 'Ayer';
  return dd.toLocaleDateString('es',{weekday:'short', day:'numeric', month:'short', year:'numeric'});
}
function recentGroupClick(g){
  if(g.sourceKind==='Playlist' && g.sourceName==='Tus me gusta') return 'openLiked()';
  if(g.sourceKind==='Playlist'){ const p=playlists.find(p=>p.name===g.sourceName); return p?`openPlaylist('${p.id}')`:''; }
  if(g.sourceKind==='Álbum'){ const idx=getAlbums().findIndex(a=>a.album===g.sourceName); return idx>=0?`openAlbum(${idx})`:''; }
  if(g.sourceKind==='Artista') return `openArtist('${encodeURIComponent(g.sourceName)}')`;
  return '';
}
function renderRecent(main){
  const backBtn = `<button class="stats-back" onclick="activeTab='home';document.getElementById('tabsBar').style.display='';render()">
      <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M15 18l-6-6 6-6"/></svg>
    </button>`;
  const groups = groupRecentPlays();
  if(!groups.length){
    main.innerHTML = `<div class="stats-header">${backBtn}<div class="stats-title">Recientes</div></div>` +
      emptyState(noteIcon,'Aún no hay nada aquí','Cuando termines de escuchar canciones, tu actividad va a aparecer en esta lista.',null);
    return;
  }
  let lastDayKey = null;
  let rows = '';
  groups.forEach(g=>{
    if(g.dayKey!==lastDayKey){
      rows += `<div class="section-title" style="margin-top:20px;">${recentDayLabel(g.dayKey)}</div>`;
      lastDayKey = g.dayKey;
    }
    const coverTrack = tracks.find(t=>t.id===g.trackIds[g.trackIds.length-1]);
    const title = g.sourceName || g.sourceKind;
    const ownerPart = (g.sourceKind==='Playlist')? ' • '+(profile.name||'Tú') : '';
    const subtitle = `Reprodujiste ${g.count} ${g.count===1?'canción':'canciones'} • ${g.sourceKind}${ownerPart}`;
    const clickFn = recentGroupClick(g);
    rows += `<div class="row" ${clickFn?`onclick="${clickFn}"`:''}>
      <div class="art">${coverTrack? trackArt(coverTrack,52) : noteIcon}</div>
      <div class="meta"><div class="t">${escapeHtml(title)}</div><div class="s">${escapeHtml(subtitle)}</div></div>
    </div>`;
  });
  main.innerHTML = `<div class="stats-header">${backBtn}<div class="stats-title">Recientes</div></div>` + rows;
}

function renderAppSettings(main){
  const off = isOfflineMode(), priv = isPrivateSession(), ds = isDataSaver();
  const ic = (d,w=22)=>`<svg width="${w}" height="${w}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round">${d}</svg>`;
  const backBtn = `<button class="stats-back" onclick="activeTab='home';document.getElementById('tabsBar').style.display='';render()">
      <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M15 18l-6-6 6-6"/></svg>
    </button>`;
  const searchBtn = `<button class="stats-back" onclick="toggleSettingsSearch()">${ic('<circle cx="11" cy="11" r="7"/><path d="M21 21l-4.3-4.3"/>')}</button>`;
  const tile = (icon,title,state,on,fn)=>`<div class="set-tile ${on?'on':''}" onclick="${fn}"><div class="ic">${icon}</div><div class="tt">${title}</div><div class="st">${state}</div></div>`;
  const row = (icon,title,sub,fn,extra)=>`<div class="app-settings-row" data-txt="${escapeHtml(artNorm(title+' '+sub))}" ${fn?`onclick="${fn}"`:'style="cursor:default;"'}>${icon}<div style="flex:1;min-width:0;"><div class="t">${title}</div><div class="s">${sub}</div></div>${extra||''}</div>`;
  main.innerHTML = `
    <div class="stats-header big">${backBtn}<div class="stats-title">Configuración<span class="jp">設定</span></div>${searchBtn}</div>
    <div class="set-search" id="setSearch"><input id="setSearchInput" placeholder="Buscar en Configuración" oninput="filterSettings(this.value)"></div>
    <div class="set-tiles">
      ${tile(ic('<path d="M4 20V10M10 20V4M16 20v-8M22 20H2"/>',24),'Ahorro de datos',ds?'Solo con Wi‑Fi':'Desactivado',ds,"toggleMode('celestia:datasaver','Ahorro de datos: las imágenes se buscan solo con Wi‑Fi','Ahorro de datos desactivado')")}
      ${tile(ic('<path d="M2 8.8a15 15 0 0120 0M5 12.5a10 10 0 0114 0M8.5 16a5 5 0 017 0M12 20h.01M3 3l18 18"/>',24),'Modo offline',off?'Activado':'Desactivado',off,"toggleMode('celestia:offline','Modo offline: la app no usará internet','Modo offline desactivado')")}
      ${tile(ic('<path d="M1 1l22 22M10.6 6.1A9.9 9.9 0 0112 6c5 0 9 6 9 6a15 15 0 01-3 3.6M6.6 6.6A15 15 0 003 12s4 6 9 6a9.7 9.7 0 004.4-1.1"/>',24),'Sesión privada',priv?'Activado':'Desactivado',priv,"toggleMode('celestia:private','Sesión privada: no se guarda lo que escuchas','Sesión privada desactivada')")}
    </div>
    <div id="setList">
      ${row(ic('<circle cx="12" cy="8" r="4"/><path d="M4 21c0-4 4-6 8-6s8 2 8 6"/>'),'Cuenta','Nombre de usuario y foto de perfil',"openProfileEdit()")}
      ${row(ic('<path d="M4 21V14M4 10V3M12 21v-9M12 8V3M20 21v-5M20 12V3M1 14h6M9 8h6M17 16h6"/>'),'Reproducción','Ecualizador y crossfade entre canciones',"openEQ()")}
      ${row(ic('<path d="M3 10v4M7 7v10M11 4v16M15 8v8M19 10v4"/>'),'Volumen parejo',normOn()?'Activado · baja las canciones más fuertes para que suenen parecido':'Desactivado',"toggleNorm()",`<span class="set-state ${normOn()?'on':''}">${normOn()?'Sí':'No'}</span>`)}
      ${NATIVE ? row(ic('<path d="M12 2v10M5.6 6.6a8 8 0 1012.8 0"/>'),'Música en segundo plano',nativeBgOk===false?'Android puede cortarla con la pantalla apagada · toca para permitir':'Sin restricciones de batería',"nativeBgAction()",`<span class="set-state ${nativeBgOk?'on':''}">${nativeBgOk===null?'…':(nativeBgOk?'Sí':'Permitir')}</span>`) : ''}
      ${row(ic('<rect x="3" y="3" width="18" height="18" rx="2"/><circle cx="8.5" cy="8.5" r="1.5"/><path d="M21 15l-5-5L5 21"/>'),'Imágenes desde internet','Busca carátulas de álbumes y fotos de artistas al importar. Solo se envían los nombres del artista y del álbum.',"toggleArtOnline()",`<div class="switch ${artOnlineEnabled()?'on':''}"><div class="knob"></div></div>`)}
      ${row(ic('<circle cx="11" cy="11" r="7"/><path d="M21 21l-4.3-4.3"/>'),'Buscar imágenes ahora','Reintenta con toda tu biblioteca, incluso lo que no se encontró antes',"manualArtSearch()")}
      ${row(ic('<path d="M9 18V5l12-2v13M9 9l12-2"/><circle cx="6" cy="18" r="3"/><circle cx="18" cy="16" r="3"/>'),'Letras sincronizadas','Busca la letra de tus canciones al importar. Solo se envían el título y el artista.',"toggleLyricsOnline()",`<div class="switch ${lyricsOnlineEnabled()?'on':''}"><div class="knob"></div></div>`)}
      ${row(ic('<circle cx="11" cy="11" r="7"/><path d="M21 21l-4.3-4.3"/>'),'Buscar letras ahora','Reintenta con toda tu biblioteca, incluso lo que no se encontró antes',"manualLyricsSearch()")}
      ${row(ic('<path d="M12 3v12M7 10l5 5 5-5M4 21h16"/>'),'Copia de seguridad','Guarda tus playlists, me gusta, estadísticas y ajustes en un archivo',"exportBackup()")}
      ${row(ic('<path d="M12 21V9M7 14l5-5 5 5M4 3h16"/>'),'Restaurar copia o importar playlist','Elige un archivo de Celestia. Importa primero tus canciones',"openDataFile()")}
      ${row(ic('<rect x="8" y="8" width="12" height="12" rx="2"/><path d="M16 8V6a2 2 0 00-2-2H6a2 2 0 00-2 2v8a2 2 0 002 2h2"/>'),'Canciones duplicadas','Busca copias repetidas de una misma canción',"openDupes()")}
      ${row(ic('<circle cx="11" cy="11" r="7"/><path d="M21 21l-4.3-4.3M8.5 11.5l2 2 3.5-4"/>'),'Identificar canciones','Completa título, artista y álbum de las canciones con datos dudosos ('+idCandidates().length+')',"identifySongs()")}
      ${row(ic('<path d="M3 6h18M8 6V4h8v2M19 6l-1 14H6L5 6"/>'),'Almacenamiento y datos','Borrar estadísticas de reproducción guardadas en este dispositivo',"confirmClearHistory()")}
      <div class="app-settings-row tone-row" data-txt="${escapeHtml(artNorm('Apariencia tono de grises fondo'))}" style="cursor:default;">${ic('<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>')}<div style="flex:1;min-width:0;"><div class="t">Apariencia</div><div class="s">Tono de grises de toda la app</div></div>
        <div class="tone-pick">${TONES.map(t=>`<button class="tone-sw ${toneNow()===t.id?'on':''}" onclick="setTone('${t.id}')"><i style="background:${t.sw}"></i><span>${t.name}</span></button>`).join('')}</div></div>
      ${NATIVE? row(ic('<path d="M12 3v12M7 10l5 5 5-5M5 21h14"/>'),'Buscar actualizaciones','Revisa si hay una versión nueva de Celestia para instalar',"checkUpdate(true)") : ''}
      ${row(ic('<circle cx="12" cy="12" r="9"/><path d="M12 16v-4M12 8h.01"/>'),'Acerca de y asistencia','Celestia 1.0 (interfaz 2026.12.22-b) — reproductor de música local. Toda tu música y estadísticas se guardan únicamente en este dispositivo. Si activas la búsqueda de imágenes o de letras, solo se consultan nombres de artistas, álbumes y canciones.',null)}
    </div>
  `;
}
function toggleSettingsSearch(){
  const b = document.getElementById('setSearch'); if(!b) return;
  const open = b.classList.toggle('open');
  const inp = document.getElementById('setSearchInput');
  if(open){ setTimeout(()=>inp.focus(), 250); }
  else { inp.value=''; filterSettings(''); inp.blur(); }
}
function filterSettings(v){
  const q = artNorm(v);
  document.querySelectorAll('#setList .app-settings-row').forEach(r=>{ r.style.display = (!q || (r.dataset.txt||'').includes(q)) ? '' : 'none'; });
}
let currentSource = {kind:'Todas las canciones', name:''};
function labelForExpr(expr){
  if(expr.startsWith('auto:')){ const m=AUTO_META[expr.slice(5)]; return {kind:'Playlist', name:m?m.name:''}; }
  if(expr==='luka') return {kind:'Luka', name:'Selección de hoy'};
  if(expr==='lukaq') return {kind:'Selección de Luka', name:''};
  if(expr.startsWith('stage:')){ const sg = (typeof stageById==='function') ? stageById(expr.slice(6)) : null; return {kind:'Stage', name: sg? sg.a+' vs '+sg.b : ''}; }
  if(expr==='liked') return {kind:'Playlist', name:'Tus me gusta'};
  if(expr==='week') return {kind:'Tu semana', name:''};
  if(expr==='following') return {kind:'Siguiendo', name:''};
  if(expr==='podcasts') return {kind:'Podcast', name:''};
  if(expr.startsWith('radio:album:')){ const al=getAlbums()[+expr.slice(12)]; return {kind:'Radio de álbum', name:al?al.album:''}; }
  if(expr.startsWith('radio:artist:')) return {kind:'Radio del artista', name:decodeURIComponent(expr.slice(13))};
  if(expr.startsWith('artist:')) return {kind:'Artista', name:decodeURIComponent(expr.slice(7))};
  if(expr.startsWith('artistpop:')) return {kind:'Artista', name:decodeURIComponent(expr.slice(10))};
  if(expr.startsWith('album:')){ const al=getAlbums()[+expr.slice(6)]; return {kind:'Álbum', name:al?al.album:''}; }
  if(expr.startsWith('playlist:')){ const p=playlists.find(p=>p.id===expr.slice(9)); return {kind:'Playlist', name:p?p.name:''}; }
  return {kind:'Todas las canciones', name:''};
}
function shuffledCopy(arr){
  const a = arr.slice();
  for(let i=a.length-1;i>0;i--){ const j=Math.floor(Math.random()*(i+1)); [a[i],a[j]]=[a[j],a[i]]; }
  return a;
}
function buildQueue(expr){
  const q = buildQueueRaw(expr);
  if(/^(artist:|artistpop:|album:|radio:|stage:)/.test(expr)) return q; // si eliges algo de ese artista a propósito, sí suena
  const blocked = lsGet('celestia:blocked-artists', []).map(x=>akey(x));
  if(!blocked.length) return q;
  return q.filter(t=>!blocked.includes(akey(t.artist)));
}
function buildQueueRaw(expr){
  if(expr==='luka') return window.__lukaQueue || [];
  if(expr.startsWith('stage:')) return (window.__stageQueueId===expr.slice(6) ? window.__stageQueue : null) || [];
  if(expr.startsWith('auto:')) return autoList(expr.slice(5));
  if(expr==='following') return followingTracks();
  if(expr.startsWith('radio:album:')){
    const al = getAlbums()[+expr.slice(12)]; if(!al) return [];
    const ids = new Set(al.tracks.map(t=>t.id));
    return shuffledCopy(al.tracks).concat(shuffledCopy(getArtistTracks(al.artist).filter(t=>!ids.has(t.id))));
  }
  if(expr.startsWith('radio:artist:')){
    const a = decodeURIComponent(expr.slice(13));
    const own = getArtistTracks(a); const ids = new Set(own.map(t=>t.id));
    return shuffledCopy(own).concat(shuffledCopy(musicTracks().filter(t=>!ids.has(t.id))).slice(0,20));
  }
  if(expr==='all') return musicTracks().slice().sort((a,b)=>a.title.localeCompare(b.title,'es',{sensitivity:'base'}));
  if(expr==='liked') return tracks.filter(t=>t.liked);
  if(expr==='week') return topTracksThisWeek(50).map(x=>x.track);
  if(expr==='podcasts') return podcastTracks();
  if(expr.startsWith('artist:')) return getArtistTracks(decodeURIComponent(expr.slice(7)));
  if(expr.startsWith('artistpop:')) return getArtistPopular(decodeURIComponent(expr.slice(10)));
  if(expr.startsWith('album:')) return getAlbums()[+expr.slice(6)].tracks;
  if(expr.startsWith('playlist:')){ const p=playlists.find(p=>p.id===expr.slice(9)); return p? p.trackIds.map(id=>tracks.find(t=>t.id===id)).filter(Boolean):[]; }
  return musicTracks();
}
function playTrack(id, queueExpr){
  window.__curExpr = queueExpr||'all';
  currentSource = labelForExpr(queueExpr||'all');
  currentQueue = buildQueue(queueExpr||'all');
  currentIndex = currentQueue.findIndex(t=>t.id===id);
  if(currentIndex<0){ currentQueue=[tracks.find(t=>t.id===id)]; currentIndex=0; }
  setQueueOriginalOrder();
  if(shuffleOn) reshuffleQueueForToggle(); // si el aleatorio ya estaba activo, la cola arranca revuelta
  loadCurrent(true);
}
let queueOriginalOrder = [];
function setQueueOriginalOrder(){ queueOriginalOrder = currentQueue.map(t=>t.id); }
function reshuffleQueueForToggle(){
  if(!currentQueue.length || currentIndex<0) return;
  const cur = currentQueue[currentIndex];
  if(shuffleOn){
    // aleatorio: se baraja TODA la fila (no solo lo que falta) y la canción actual queda de primera
    const rest = currentQueue.filter((_,k)=>k!==currentIndex);
    currentQueue = [cur].concat(shuffledCopy(rest)); currentIndex = 0;
  } else {
    // al apagarlo se recupera el orden original y se sigue desde la canción actual
    const byId = new Map(); currentQueue.forEach(t=>{ if(!byId.has(t.id)) byId.set(t.id,t); });
    const ordered = [];
    queueOriginalOrder.forEach(id=>{ if(byId.has(id)){ ordered.push(byId.get(id)); byId.delete(id); } });
    byId.forEach(t=>ordered.push(t)); // canciones agregadas después, no estaban en el orden original
    const ix = ordered.findIndex(t=>t.id===cur.id);
    currentQueue = ordered; currentIndex = ix>=0 ? ix : 0;
  }
  if(document.getElementById('overlayQueue').classList.contains('show')) renderQueueList();
}
function loadCurrent(autoplay){
  currentTrack = currentQueue[currentIndex];
  if(!currentTrack) return;
  cancelCrossfade();
  // Paso automático al terminar una canción: si la siguiente ya quedó cargada de antemano, entra sin hueco ni silencio
  let pre = null;
  if(autoplay && window.__lukaWhy==='auto' && nextPrep && nextPrep.track===currentTrack && nextPrep.el!==audio) pre = nextPrep.el;
  nextPrep = null;
  if(pre){
    const old = audio; audio = pre;
    try{ old.pause(); }catch(e){}
  } else {
    audio.src = currentTrack.url;
    audio.currentTime = 0;
  }
  applySpeed(audio);
  lastListenTick = null;
  fetchLyricsNowPlaying(currentTrack);
  playCounted = false;
  if(eqState.enabled || crossfadeState.enabled) ensureEQGraph(); // el audio normal no pasa por Web Audio, así sigue sonando en segundo plano
  const chain = chainFor(audio);
  if(chain) chain.gain.gain.value = 1;
  if(autoplay){ resumeAudioCtx(); safePlay(audio); if(pre && !sleepFadeIv){ clearInterval(fadeInIv); audio.volume = normVol(currentTrack); } else fadeInAudio(audio); } else { clearInterval(fadeInIv); if(!sleepFadeIv) audio.volume = normVol(currentTrack); }
  normSchedule();
  try{ lukaTrackChanged(); }catch(e){} try{ stageMarkNow(); }catch(e){}
  updatePlayerUI();
  renderMini();
  animateTrackChange(window.__trkDir||0); window.__trkDir = 0;
  updateMediaSessionMetadata();
  saveSession();
  if(activeTab==='history') render();
  if(document.getElementById('overlayQueue').classList.contains('show')) renderQueueList();
  lyricsOverlayTrackChanged();
}
function togglePlay(){
  finishCrossfade(); // si se pausa a mitad de un fundido, este termina al instante
  if(!currentTrack){ if(tracks.length){ playTrack(tracks[0].id,'all'); } return; }
  if(audio.paused){ resumeAudioCtx(); safePlay(audio); } else { audio.pause(); }
}
function peekNextTrack(){
  if(!currentQueue.length) return null;
  if(repeatMode===1) return currentTrack;
  if(currentIndex < currentQueue.length-1) return currentQueue[currentIndex+1];
  if(repeatMode===2) return currentQueue[0]; // repetir todo: al terminar la fila vuelve a empezar
  return null;
}
/* Al cambiar de canción a mano, el volumen baja en ~0.1 s antes del cambio y sube al empezar la nueva
   (antes el audio se cortaba en seco: sonaba un "clic" y se sentía brusco). */
let swapPending = null, swapIv = null, fadeInIv = null;
function softSwitch(action){
  if(swapPending){ clearInterval(swapIv); const a = swapPending; swapPending = null; a(); } // un segundo toque rápido: se ejecuta ya el anterior
  if(!isPlaying || crossfading || xf || sleepFadeIv){ action(); return; }
  swapPending = action;
  const el = audio, v0 = el.volume, t0 = performance.now(), D = 110;
  swapIv = setInterval(()=>{
    const k = Math.min(1,(performance.now()-t0)/D);
    el.volume = Math.max(0, v0*(1-k));
    if(k>=1){ clearInterval(swapIv); const a = swapPending; swapPending = null; if(a) a(); }
  }, 16);
}
function fadeInAudio(el){
  clearInterval(fadeInIv);
  if(sleepFadeIv){ return; }
  el.volume = 0;
  const tv = normVol(currentTrack); // volumen parejo: la canción llega a su nivel, no siempre a 1
  const t0 = performance.now(), D = 240;
  fadeInIv = setInterval(()=>{
    const k = Math.min(1,(performance.now()-t0)/D);
    el.volume = k*k*(3-2*k)*tv; // curva suave
    if(k>=1){ clearInterval(fadeInIv); fadeInIv = null; el.volume = tv; }
  }, 16);
}
function nextTrack(){
  if(!currentQueue.length) return;
  window.__lukaWhy = window.__lukaAuto ? 'auto' : (audio.currentTime<30 ? 'skip' : 'manual'); window.__lukaAuto = false;
  softSwitch(()=>{
    cancelCrossfade();
    currentIndex = (currentIndex+1) % currentQueue.length; // con aleatorio la fila ya está barajada, así no se repite ninguna
    window.__trkDir = 1;
    loadCurrent(true);
  });
}
function prevTrack(){
  if(!currentQueue.length) return;
  if(audio.currentTime>3){ cancelCrossfade(); audio.currentTime = 0; return; } // como en cualquier reproductor: primero reinicia la canción, si ya estás al inicio va a la anterior
  softSwitch(()=>{
    cancelCrossfade();
    currentIndex = (currentIndex-1+currentQueue.length) % currentQueue.length;
    window.__trkDir = -1;
    loadCurrent(true);
  });
}

/* ---- Paso sin hueco: la siguiente canción se carga en el segundo reproductor unos segundos antes de que acabe la actual ---- */
let nextPrep = null;
function prepareNextTrack(){
  const nt = peekNextTrack();
  if(!nt || repeatMode===1 || crossfading || xf) return;
  if(nextPrep && nextPrep.track===nt) return;
  const el = otherAudio();
  try{
    el.pause(); el.src = nt.url; el.preload = 'auto'; el.currentTime = 0; applySpeed(el); el.load();
    nextPrep = {track:nt, el};
  }catch(e){ nextPrep = null; }
}
/* si la pantalla de letras está abierta y cambia la canción, se pone la letra de la nueva */
function lyricsOverlayTrackChanged(){
  try{
    const ov = document.getElementById('overlayLyrics');
    if(!ov || !ov.classList.contains('show') || !currentTrack) return;
    const wrap = document.getElementById('lyricsEditWrap');
    if(wrap && wrap.style.display!=='none') return; // si está escribiendo una letra, no se le pisa
    lastCardLrcIdx = -999; lastOverlayLrcIdx = -999;
    openLyrics();
    const sc = ov.querySelector('.lyrics-scroll'); if(sc) sc.scrollTop = 0;
  }catch(e){}
}
/* animación de cambio de canción: portada y textos entran deslizando desde el lado de la dirección */
let lastShownTrackId = null;
function animateTrackChange(dir){
  const id = currentTrack && currentTrack.id;
  if(!id || id===lastShownTrackId){ lastShownTrackId = id; return; }
  const first = lastShownTrackId===null; lastShownTrackId = id;
  if(first) return;
  const cls = dir<0 ? 'trk-in-l' : (dir>0 ? 'trk-in-r' : 'trk-in-0');
  ['playerArt','playerTitle','playerSub','playerAlbum','miniArt','miniTitle','miniSub'].forEach((eid,i)=>{
    const el = document.getElementById(eid); if(!el) return;
    el.classList.remove('trk-in-l','trk-in-r','trk-in-0','trk-fade'); void el.offsetWidth;
    el.style.animationDelay = (i%4===0?0: (i%4)*0.035)+'s';
    el.classList.add(eid==='miniArt' ? 'trk-fade' : cls);
  });
}

/* ---- Crossfade real entre pistas usando dos elementos de audio ---- */
function otherAudio(){ return audio===audioA? audioB: audioA; }
function chainFor(el){ return el===audioA? chainA: chainB; }
let xf = null;
function resetChainGain(c){
  if(!c) return;
  try{ c.gain.gain.cancelScheduledValues(0); }catch(e){}
  try{ c.gain.gain.value = 1; }catch(e){}
}
function cancelCrossfade(){
  if(!xf) return;
  const x = xf; xf = null; clearTimeout(x.to);
  try{ x.incoming.pause(); x.incoming.currentTime = 0; }catch(e){}
  resetChainGain(chainFor(x.outgoing)); resetChainGain(chainFor(x.incoming));
  crossfading = false;
}
function finishCrossfade(){ if(xf) xf.complete(); }
function crossfadeSecondsFor(dur){ return Math.max(1, Math.min(crossfadeState.seconds, (dur||crossfadeState.seconds*2)/2)); }
function startCrossfade(){
  const nextT = peekNextTrack();
  if(!nextT || crossfading || repeatMode===1) return;
  resumeAudioCtx(); // el contexto puede estar suspendido: sin esto el fundido sería silencio
  if(!audioCtx || !chainA || !chainB) return; // sin Web Audio no hay fundido posible: se queda el corte normal
  crossfading = true;
  const outgoing = audio, incoming = otherAudio();
  const oc = chainFor(outgoing), ic = chainFor(incoming);
  incoming.src = nextT.url; incoming.currentTime = 0; applySpeed(incoming);
  if(!sleepFadeIv) incoming.volume = normVol(nextT);
  const remain = isFinite(outgoing.duration) ? Math.max(0.5, outgoing.duration - outgoing.currentTime - 0.3) : 99;
  const dur = Math.min(crossfadeSecondsFor(outgoing.duration), remain);
  // Las rampas de volumen las ejecuta el motor de audio directamente (no un temporizador de JS), así el
  // fundido no se traba ni se corta aunque la app esté en segundo plano o la pantalla apagada.
  const N = 64, down = new Float32Array(N), up = new Float32Array(N);
  for(let i=0;i<N;i++){ const t=i/(N-1); down[i]=Math.cos(t*Math.PI/2); up[i]=Math.sin(t*Math.PI/2); }
  const t0 = audioCtx.currentTime + 0.03;
  try{
    oc.gain.gain.cancelScheduledValues(0); ic.gain.gain.cancelScheduledValues(0);
    oc.gain.gain.setValueAtTime(1, t0);  oc.gain.gain.setValueCurveAtTime(down, t0, dur);
    ic.gain.gain.setValueAtTime(0, 0);   ic.gain.gain.setValueCurveAtTime(up, t0, dur);
  }catch(e){ try{ oc.gain.gain.value=0; ic.gain.gain.value=1; }catch(_){} }
  try{
    const p = incoming.play();
    if(p && p.catch) p.catch(()=>{ if(xf && xf.incoming===incoming){ cancelCrossfade(); } }); // si no pudo arrancar, no se pierde la canción actual
  }catch(e){}
  const complete = ()=>{
    if(!xf) return;
    clearTimeout(xf.to); xf = null;
    outgoing.pause(); outgoing.currentTime = 0;
    resetChainGain(oc); resetChainGain(ic);
    audio = incoming;
    const idx = currentQueue.indexOf(nextT);
    currentIndex = idx>=0? idx : currentIndex;
    currentTrack = nextT;
    lastListenTick = null; playCounted = false;
    fetchLyricsNowPlaying(currentTrack);
    updatePlayerUI(); renderMini(); animateTrackChange(1); updateMediaSessionMetadata(); saveSession(); lyricsOverlayTrackChanged();
    if(activeTab==='history') render();
    if(document.getElementById('overlayQueue').classList.contains('show')) renderQueueList();
    crossfading = false;
    window.__lukaWhy = 'auto';
    try{ lukaTrackChanged(); }catch(e){} try{ stageMarkNow(); }catch(e){}
    try{ stageMarkNow(); }catch(e){}
  };
  xf = {to:setTimeout(complete, dur*1000+120), incoming, outgoing, complete, endAt: performance.now()+dur*1000+120};
}

function onAudioPlay(e){ if(e.target!==audio) return; isPlaying=true; consecutivePlayErrors=0; updatePlayIcons(); if('mediaSession' in navigator) navigator.mediaSession.playbackState='playing'; try{ nMS.state('playing'); nativeFirstPlay(); }catch(err){} }
function onAudioPause(e){ if(e.target!==audio) return; saveSession(); isPlaying=false; updatePlayIcons(); if('mediaSession' in navigator) navigator.mediaSession.playbackState='paused'; try{ nMS.state('paused'); }catch(err){} clearTimeout(listenSaveTimer); saveHistory(); }
function onAudioEnded(e){
  if(e.target!==audio) return;
  if(xf){ finishCrossfade(); return; } // la canción que sale terminó justo al acabar el fundido: la siguiente ya está sonando, no se vuelve a cargar
  if(!playCounted && currentTrack){ playCounted = true; logPlayEvent(currentTrack); if(activeTab==='history'||activeTab==='recent') render(); }
  clearTimeout(listenSaveTimer); saveHistory();
  if(sleepTimerEndOfTrack){
    sleepTimerEndOfTrack = false;
    sleepTimerLabel = '';
    showToast('Reproducción detenida por el temporizador');
    updatePlayIcons();
    return;
  }
  if(repeatMode===1){ audio.currentTime=0; playCounted=false; resumeAudioCtx(); safePlay(audio); return; }
  const nextT = peekNextTrack();
  if(nextT){ window.__lukaAuto = true; nextTrack(); } else { updatePlayIcons(); }
}
let lastListenTick = null;
let playCounted = false;
function onAudioTimeUpdate(e){
  if(e.target!==audio) return;
  saveSessionPos(); // recuerda en qué minuto vas (se reanuda al reabrir la app)
  if(!document.hidden){ // con la app en segundo plano no se toca la interfaz: menos trabajo = menos riesgo de que Android cierre la app
    const pct = (audio.duration && isFinite(audio.duration))? (audio.currentTime/audio.duration*100):0;
    document.getElementById('miniBar').style.width = pct+'%';
    const psb = document.getElementById('pStickBar'); if(psb) psb.style.width = pct+'%';
    if(activeTab==='home') homeTick();
    document.getElementById('seek').value = pct;
    document.getElementById('seek').style.background = `linear-gradient(to right, #fff 0%, #fff ${pct}%, var(--line) ${pct}%, var(--line) 100%)`;
    document.getElementById('curTime').textContent = fmtTime(audio.currentTime);
    document.getElementById('durTime').textContent = fmtTime(audio.duration||0);
    const lyricsSeek = document.getElementById('lyricsSeek');
    if(lyricsSeek){
      lyricsSeek.value = pct;
      lyricsSeek.style.background = `linear-gradient(to right, #fff 0%, #fff ${pct}%, rgba(255,255,255,.3) ${pct}%, rgba(255,255,255,.3) 100%)`;
      document.getElementById('lyricsCurTime').textContent = fmtTime(audio.currentTime);
      document.getElementById('lyricsDurTime').textContent = fmtTime(audio.duration||0);
    }
  }
  if(lastListenTick!=null){
    const delta = audio.currentTime - lastListenTick;
    if(delta>0 && delta<2) addListenSeconds(delta);
  }
  lastListenTick = audio.currentTime;
  // Solo se cuenta como "reproducida" cuando llegó casi al final (90%+),
  // no apenas se selecciona o se toca brevemente la canción.
  if(!playCounted && currentTrack && isFinite(audio.duration) && audio.duration>0 && (audio.currentTime/audio.duration)>=0.9){
    playCounted = true;
    logPlayEvent(currentTrack);
    if(!document.hidden && (activeTab==='history'||activeTab==='recent')) render();
  }
  try{ nMS.pos(); }catch(e){}
  if('mediaSession' in navigator && isFinite(audio.duration)){
    try{ navigator.mediaSession.setPositionState({duration:audio.duration, playbackRate:playbackSpeed, position:audio.currentTime}); }catch(e){}
  }
  if(crossfadeState.enabled && !crossfading && !audio.paused && !sleepTimerEndOfTrack && repeatMode!==1 && isFinite(audio.duration) && audio.duration>2 && (audio.duration-audio.currentTime)<=crossfadeSecondsFor(audio.duration)){
    startCrossfade();
  }
  if(xf && performance.now()>=xf.endAt) finishCrossfade();
  if(!crossfadeState.enabled && !xf && !audio.paused && isFinite(audio.duration) && audio.duration>12 && (audio.duration-audio.currentTime)<=10) prepareNextTrack();
  if(!document.hidden) updateLRCNow();
}

