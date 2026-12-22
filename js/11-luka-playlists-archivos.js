/* ============ LUKA: selector de música ============
   Todo ocurre dentro de la app (sin internet, sin cuentas): arma una sesión con TU música según lo que más escuchas,
   lo que dejaste olvidado y lo que acabas de agregar, y de vez en cuando opina. No es una IA externa. */
let luka = {fresh:true, sinceSay:0, skips:0, used:{}, lastId:null, lastText:'', prev:null, cur:null, skipTs:[], streak:0, played:0, lastSayAt:0, pauses:0, resumes:0, pausedAt:0};
/* Luka solo escribe: sin voz, sin audio. Cada línea se arma con datos reales de la canción y de tu biblioteca. */
function lukaBuild(){
  const blocked = lsGet('celestia:blocked-artists', []).map(x=>akey(x));
  const mus = musicTracks().filter(t=>!blocked.includes(akey(t.artist)));
  if(mus.length<4){ showToast('Luka necesita algo más de música para elegir'); return null; }
  const now = Date.now(), DAY = 864e5, seenKey = new Set();
  const info = mus.filter(t=>{ const k=trackKey(t); if(seenKey.has(k)) return false; seenKey.add(k); return true; }).map(t=>({t, n:longPlayCount(t), age:(now-(t.addedAt||0))/DAY}));
  const fav = info.filter(x=>x.n>0).sort((a,b)=>b.n-a.n).slice(0, Math.max(6, Math.ceil(info.length*.25)));
  const favIds = new Set(fav.map(x=>x.t.id));
  const forgot = info.filter(x=>x.n===0 && x.age>14);
  const fresh = info.filter(x=>x.age<=14 && !favIds.has(x.t.id));
  const used = new Set();
  const take = (arr, w, ex)=>{
    const pool = arr.filter(x=>!used.has(x.t.id) && (!ex || akey(x.t.artist)!==ex)); if(!pool.length) return null;
    const ws = pool.map(x=>w(x)); let r = Math.random()*ws.reduce((a,b)=>a+b,0), i = 0;
    while(i<pool.length-1 && (r-=ws[i])>0) i++;
    return pool[i];
  };
  const wFav = x=>x.n+1+(x.t.liked?3:0), w1 = x=>1+(x.t.liked?1.5:0);
  const rest = info.filter(x=>!favIds.has(x.t.id));
  const N = Math.min(28, info.length);
  const pattern = ['fav','mid','forgot','fav','fresh','mid','forgot','fav','mid','fresh'];
  const list = [], tags = {};
  let lastArtist = '';
  for(let k=0;k<N;k++){
    let kind = k===0 ? (fav.length?'fav':'mid') : (k===N-1 && fav.length ? 'fav' : pattern[(k-1)%pattern.length]);
    const src = kind==='fav'?fav : kind==='forgot'?forgot : kind==='fresh'?fresh : rest;
    const wk = kind==='fav'?wFav:w1;
    const pick = take(src,wk,lastArtist) || take(rest,w1,lastArtist) || take(info,w1,lastArtist) || take(info,w1,'');
    if(pick) kind = favIds.has(pick.t.id)?'fav' : (pick.n===0&&pick.age>14?'forgot' : (pick.age<=14?'fresh':'mid'));
    if(!pick) break;
    used.add(pick.t.id); lastArtist = akey(pick.t.artist);
    list.push(pick.t); tags[pick.t.id] = kind;
  }
  return list.length ? {list, tags} : null;
}
function lukaIsOn(){ return window.__curExpr==='luka' && !!currentTrack; }
function lukaStart(){
  if(lukaIsOn()){ lukaEnd(); return; }
  const q = lukaBuild(); if(!q) return;
  window.__lukaQueue = q.list; window.__lukaTags = q.tags;
  luka = {fresh:true, sinceSay:0, skips:0, used:{}, lastId:null, lastText:'', prev:null, cur:null, skipTs:[], streak:0, played:0, lastSayAt:0, pauses:0, resumes:0, pausedAt:0};
  if(shuffleOn) toggleShuffle(); // Luka cuida el orden: con aleatorio activo no tendría sentido
  playTrack(q.list[0].id, 'luka');
}
function lukaEnd(){
  window.__curExpr = 'lukaq'; currentSource = labelForExpr('lukaq');
  lukaSyncLock(); lukaRefreshCard();
}
function lukaTrackChanged(){
  lukaSyncLock(); lukaRefreshCard();
  if(window.__lukaWhy!==undefined) window.__lukaWhy = null;   // auto = terminó sola · skip = la saltaste (lo lee la transición sin corte)
  if(window.__curExpr!=='luka'){ luka.lastId = null; return; }
  const t = currentTrack; if(!t || luka.lastId===t.id) return; luka.lastId = t.id;
  luka.played++;
}
/* mientras Luka elige, la fila queda cerrada: la gracia es no saber qué viene */
function queueLocked(){ return lukaIsOn() || (String(window.__curExpr||'').startsWith('stage:') && !!currentTrack); }
function lukaSyncLock(){ try{ document.body.classList.toggle('luka-on', queueLocked()); }catch(e){} }
function lukaLockHit(el){ if(!el||!el.animate) return; try{ el.animate([{transform:'translateX(0)'},{transform:'translateX(-5px)'},{transform:'translateX(5px)'},{transform:'translateX(-3px)'},{transform:'translateX(0)'}],{duration:280,easing:'ease-out'}); }catch(e){} buzz&&buzz(10); }

/* Cambios de texto de la tarjeta: se desvanece, la altura se anima y el texto nuevo aparece (sin saltos) */
function lukaSwap(c, fn){
  if(!c) return;
  (c.__pend || (c.__pend = [])).push(fn);
  c.classList.add('sw'); clearTimeout(c.__lkT1);
  c.__lkT1 = setTimeout(()=>{
    if(!c.isConnected){ c.__pend = []; return; }
    const h0 = c.offsetHeight;
    c.style.height = h0+'px';
    const todo = c.__pend; c.__pend = []; todo.forEach(f=>{ try{ f(); }catch(e){} });
    c.style.height = 'auto'; const h1 = c.offsetHeight;
    if(h0!==h1){
      c.style.height = h0+'px'; void c.offsetHeight; c.style.height = h1+'px';
      clearTimeout(c.__lkT2); c.__lkT2 = setTimeout(()=>{ c.style.height = ''; }, 700);
    } else c.style.height = '';
    c.classList.remove('sw');
  }, 230);
}
function lukaSetSub(text){
  const c = document.getElementById('lukaCard'); if(!c) return;
  lukaSwap(c, ()=>{ const sb = c.querySelector('.lu-sub'); if(sb) sb.textContent = text; });
}
function lukaSubText(){ return lukaIsOn() ? 'En sesión · toca para terminar' : 'Cada canción, una sorpresa'; }
const LUKA_CAT={ar:1.0694,L:{head:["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",[6.93, 0.63, 89.38, 98.74]],eyeL:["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",[15.04, 47.79, 9.88, 17.03]],eyeR:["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",[37.91, 49.21, 17.4, 18.93]],b1:["iVBORw0KGgoAAAANSUhEUgAAACQAAAAjCAYAAAD8BaggAAAEoUlEQVR42sWYXWiWZRjH//fzvlu6rbYlTqa5QIVpFkb2gVKaRoIZIUFkGRTUgR2FnUVU9EEnfZxERx1IBKF0lGnfs0JMZxJUk+EqrZWjzJT8YGxu76+T/y23j8/evbNpNzw8H/f9XNf/+V/XfX08QeMMIJOkEELF9+2SlkpaJalT0gJJLZLqJI1IOihpr6R9krpCCPsTWaUQwqgudACl5PoW4C3gL84fo8AIUCmY+wxYF2UBJSCMpTOMASSYFYCbJT0laa2nT0vqktQt6XtJByQNW1ZZUoekRZJuMIttfq9b0tMhhK7IfGS9JhP5+hlg2F/6C/AkcNUEGG4FHgG+Sxh7BajP66oKBmgCtiZCXgVa8gwClwFzgdXAPcD1QHOB3HpgA3Dc8nYAbVVBAcHHVOALv3gYWJWsKXtNGXgC2F/gM4PAFuDOVK6v5wO7ve5bYEYhKL9UsqLtfqEXmJ8AyXw0AZ8mALqATcCbwOaceTZHZhMzNQEfeX4X0HCeoyc74NmEmXl+Vpdb85rX7AFuLNqZwO1WFpVe4Y+Jsi4H9nr+jXN2dKJoMXAGGAKWRWZyPtMCHAX+BmYm7J09EmBTgM+t9KUEbDkx3z+eX3kWS+LIXZ58PWUm5+xzvObHuCYfU2z++iR2jQA9uQ+LoDZa3j7LyqKQ5Z4YAK6M/lKkCPjBTN6WgCr5nZDzx0bgJHBwDJ+tB3qse2264G0/fDEfoQv8bL3XHgJuHSeMPOS1nxTEuMjSo17zQZyYDvzp8L8woh8nTr2c7KRNwBpgFjANmAEsAF5wKqkkPlkqkNUKnABOA7MF3GHBuxPKQ7VY5ev7gb5cDDqVRHYcCNePFQAT1rd4/QNlSSskIekr5666EMKZwsQXAkke2gJslbRc0t2SrpF0tZf2SPpa0jshhIEqeSsDKs6J90laVpY0y4nx1wh8vBwVQqi4lBiU9LGPuDNDCGG4xpKjYhJ6jaG9LKnVk4dqBWRQozZfZmGjkVmbJ7PCWuqfAZ87ypIakrJiQsMmHC0oWyqSKrUUBD6f8rm5LGnQN1P1H0f0sQsYUfdQJumYb+ZWK9ou0oi64mbozyT9Zuo6/gdAMRR0+vx7JmmHQSzxw5FLCCj62bU+7xfQBhxxQJvj4JddbCRJgG10BTEKLMxCCEccR+okrbNjZpeAnZhGVkuaJukbSX0R7QqH7p9dwWXVWpVJYijmsi+t+/GzEzbTTk9sTLPxRQITM/291tnvKjKkCW6pM/NxoHOsMmQymDEB013CADx8DgkF9fIuYMpkg0oahQBss67t53W0cWe5Do7F+TagIW1/JslMGfBeYqqZhTs7cbL2pJXZlXQfYby+fKz/A4kF2pI265jb9KrNYgQ1I2kWj7rMLOWUlHMmCAnTpfymAO4CDljmT8BNNblEAqreLTRJRfkg0DhBhpYA7yZy3k9aqNKEYoSvVwLdicB+d6mPAZ32gVag2SaZ7Rr7ebc3cfwBbCj61VNzaE9sX3YHsbOglx9yk3DYjV/+H1Ef8BwwK1+X1/x/KO+UadUHLJK0RtJ1khZLmpeTc1LSbkm9kj6UtCeEcKLWP2j/AgvarntCB1GZAAAAAElFTkSuQmCC",[2.36, 23.19, 12.54, 13.25]],b2:["iVBORw0KGgoAAAANSUhEUgAAAA4AAAAOCAYAAAAfSC3RAAABL0lEQVR42oWSvyuGYRSGr/O+GCiUiUUpxaAU+QOQwSCbyGQVFplMZrv/QCaLUixWBoNisGA3+pVf32U5b73Dh1NPz9M5933u85xzAkAtI+Jb7QQWgWlgCHgCboFT4DAi3issapnkKfXa3+1cnaiEyMec2kjAkTqv9qkD6rJ6mrFndawi9auPGdjkF1N3EnOptqHupmO/KkNtUUMt8l1k7CyxC6g3WeZ4Assmaq2ZaCmxB6hf6ovak6BoQqwUB1PxqgBK4AOQ/+0t744i59QFtGfmaEKIrGQ0BW4L4DjBKxHRAKrGVKcAIiIEVhN7gjqsvuaZ+WMc6/m/e7W7cq6ls6Fuqb1qm9qRifcy/qFOUl8fdSM3Q/Uzx3RXW7kHdbbe5Xq7RzJ7nXChbtfGVQL8AOcVmxujDYyXAAAAAElFTkSuQmCC",[14.31, 19.56, 5.01, 5.36]],b3:["iVBORw0KGgoAAAANSUhEUgAAAAgAAAAJCAYAAAAPU20uAAAAnElEQVR42m3PsSrFAQCF8e+vbpRLYZGH4AkkL+QNLFb2+womk0GSlFFGszKYdJXudA0/y39QnPE79Z1OVdjCBV7whFOsNZZ7ePY399gMlyO4wj4OcD2yWVjiAxuNwTY+sVipJtVbtcAEk2EY5tVrtR7m+MLOL8PuyN7D+bh3i0Mc43FkZ2GKu39e3GA6jMrV6qQ6qpbVQzUbhuH7BxJExe7hhZcuAAAAAElFTkSuQmCC",[16.22, 26.97, 2.95, 3.31]],wl1:["iVBORw0KGgoAAAANSUhEUgAAABoAAAAUCAYAAACTQC2+AAABrklEQVR42q3VPWsVQRTG8TM3EYKVihZBa9FCLFKI+AUsFLGwsRFJKXaCla2VIOJLpWAlqJVYiF9BBFOltkghmlJETXZ/NjMwrnt37831wDIsOzP/Oed55mxCioiUUmpxLSLOR8R2RDxLKW1ERGA5IpqUkthrYJLHx/6O77iPo9XcpVgksJ4338Fufkps4yb2lYPtCYiD2EKLpgK0GVxiA5frSpRqzAq6kTdq9EfbyfAdzlXrl7POo6CXPeXqi6ZzmFc4Wes3BJxExLeIWIqIZuRMk/w0ESEirkTEB9zF4ZRSk1IyVT8cw2Z10rHM+uZ9xvUCmaofDuFJJX4zoJkBw3zEpd5y1mScwftq4U7ebBZgneEbrP1z/5Dq2uJitnNdplmAdSV28QirvV2i6hT7cSvfsXmBdXZf8WKaQersjuAefsxpmLoBPB+6Xyk30/J+Ak/xawbDFM1+4+qsnaOr3xrejhimOPFOXrMyV5fvAC/gU49+BbqFA2MdYwxYDLOC2/hSAX/m8WH1L1vo11Jnt4oHlUlanO3e00VgXcOcxusMO/XfQAOGWcfx8i0i4g/nKRt/WG40ggAAAABJRU5ErkJggg==",[1.03, 45.27, 9.0, 7.57]],wl2:["iVBORw0KGgoAAAANSUhEUgAAABUAAAAJCAYAAADdA2d2AAAAu0lEQVR42qXST0oDYQwF8N/3dWwrFFx5ArvtBcSFO4/iwp036QnqHTyE615FulBnnLgwhWHwD3QCjxcS8ngJKRARSzxgg0DFDCX5DHOcY4HlKF+gwQV2TUSs8Ixb0yKS2waPKdils7+i/JIPa08NbtDnyvVEl8f5F+zrRLHx6q/oKg5ZjAmis+Q7rCv2eYv+HydD9D+gTb4vEXGZt7jKgTLxFN8CEbHBFtf5c31+w2c6eE98JNoR3gb97gtoNj3j7v6hAwAAAABJRU5ErkJggg==",[0.88, 60.41, 7.23, 3.47]],wl3:["iVBORw0KGgoAAAANSUhEUgAAAB8AAAAZCAYAAADJ9/UkAAAB50lEQVR42r2WPWsVURCG37lZ0UJDQAlBCNimEwIhYGEpgk0Ckh8gYpn0YiUBi5SBEBJsDSnyDwQ7QbExYGxCjDYWfhRWSXb3sfAcMhxyc/dk9zqw7LC7zDvPmdk5RxqSASPOXwIeps+HIWpRALgBrPLPlsOz4n/QzgMHQbgGPoXEesOgLYI/DmxyaidAGa77ndIntHPAYRAtgcr5AG9jWVolkNCOAhsJbWoxgVdd0t4DPofAVahvP4sJvAbm2tBeBVYG0KZWA8fBP7oo7V1g1wWsGgiXzt8GbuXSXgGWnVgT2soJfwceNaXtOX8WeN+CdguYjKvY939PptRl4LkLdDKgqVLar8CCi100re0M8CGT1pfiJTARVxGwJrW9BDwDjjJp4zeHwPxZQINqewd4lwTNqe06MD6Q1gsD14AXLlDZkDYmtw88aFTbJIHbwMeWtGNR9FzaRHgK+BWCHGd28hc/JrMPCsCaE87p5E3gejats0LSmKRa0nmbPOGbQtI3SUtmthNpzay8yAbVk7QX7v0yr8K7EUnbkmbNbCdMKTOzqs32eBP4ccYQqd0y/wYeZ3dywwSeuLqXSSe/Aabcf9vrUjjO8K2kuf4AT90c6PzUaa5LC0mLkqYl/ZS0bma7kdjM6q7F/wKN2x3qefrdMgAAAABJRU5ErkJggg==",[0.59, 70.82, 10.91, 9.31]],wr1:["iVBORw0KGgoAAAANSUhEUgAAACAAAAANCAYAAADISGwcAAABl0lEQVR42q3Vy2oUURDG8V/NtCiKEkWJqEQNKGTjDRf6Dr6ESx9B1258F1cufAoFCd4FLyS48haVKJKeclMtTTOTjJCCw+luON//1Heq64RtIjPH9Rg1JhHR2iEycxHHcBAruIAFnMEprOJ2RLyKzByVeAdK7MUR7I+I1zM2tojzJXwCV7BU0CUcx2ibfT7D9ZiRwT6cxe+CrOBQCV/G0XpfsHMkJgMnWzS402TmxRI7h6slfhrLBWh2EG974l0MXR0P1nVOX4vMzDkyaGuOnq0xgP5PTEpntSmb9xRgVgaN3Y1O+/AId8uiUYGa3gZil8FdPWzV/DEycxkvy4XdAEwrPIPj6+JWZGbgAW7UWY/ngGTvLLOER3M49gdr+Ib7uNfgAE5OqeTJoC6mgYYZbeEX3uAtNvEcTwv6BR8iYrNb0OBS/dvtQHBWE/mJryX4uECfCvSuivrzdh2za34R0Ta4Wd/71rclto4NPMIL/Kjs1iJia442HlNczIiY9B34jod4jyc1NrEeERtzQEa9uvhXH/PcGfAX01GFgbIBJFcAAAAASUVORK5CYII=",[88.35, 58.83, 11.06, 4.89]],wr2:["iVBORw0KGgoAAAANSUhEUgAAABwAAAATCAYAAACDW21BAAABiElEQVR42q3VPWsUURTG8ZnMggELsbFIYZUmoKBNLLaSkHQWgpVNIF8giF16zQcQCyvBQsQiVRJIGYJdYmcRS0HTKAgSRDOzP4vcwbuX2Z19O81lZu6d/3l5zrlZlmUZ5sK6jNe4kQVDUX+fmUXAJZf2BVtYiPfMDByiyLGOyn/7gZe4m4CLaYGdsO4F0F+UEbjEW9yLzuS1o5PCbgdQhV4A9XARgXvYwf2mDI0KzMO62wCIQWXy7hCPMT8WOKTmTZS6NiujDMAnPB1Z2fge1a0yulXJ/jM8w82hYGwHL+MfpVG0gePM/MQL3BrYUrgSWuK4JX3DLK3/n1CqO339Xqs08uQhDmYIvgjKXk6FUySp7uJdqG18eBxwmUT8oEmxfdIO/fkK50nE1Rjg2umPbeOuiJ4X8RxfpwD/GmmwJ+Dr2MTnIS3SpOQePox1oyQCu4oNnLRMpHigPJlk0OdJxAUe4WiAsmvFnuLaNDdMk7LXsN8Q4W90Z3WX5ugkyl7Fe3wLka/UZfkHc5u0I+MtTsUAAAAASUVORK5CYII=",[85.4, 70.19, 9.73, 7.1]],wr3:["iVBORw0KGgoAAAANSUhEUgAAACIAAAAeCAYAAABJ/8wUAAAB9ElEQVR42r3XPWgUQRiA4fuJKKQwhYKFmDKdBCQgWipYiKS010LFSlBsRMHC0uJELO20ExRSiI1goYggWIhgIf4gaKMgWCS3eSycgY9jz72Ls/fBsns3u8w7M+83P51OCPTTfQVPsZB+z3VmGblCXPE3XmJxpjABYid+okowX3A4lW1rE6AfhmQOawlgmC74jdXwTrdNoOURiBxVeD6f3u2iVxrgDO5ivQYix2a6YBC+7ZUEeRVaXgcRYXL5GnYVlTh1840xQ1EXG+n+FkvFJM7i4Wxo8XBCmG84UkTi1CM5dY/i+0hl4yLDruN0yMBuqXlkCW8mhKmCxFdHZ+gSMAshlTdCZU0S38f2UjD90M23alre5M0z7C2SUegFiS/XeNEE8xErRTIqSZx7ZzWtP9NI/Asn2pB4P95NIXH250KxZSHA7MbjKSTOQIMw1EUlvjOhxDGjnmBPGxJf2sKy8B7LpWDiTHwySTmJN7n8B44X29sEmIP4PGVGVTgXGlYMZh9ebGFZuP3f8tZIPJ+m+NzyJokz8CPMl4LphefrNek7LvKu8GbJnV6ciU8FiGHDMA3xvM1jybGUIf+Cyf/fa/uMdAAfxkicJ7sKh2ZxYFvE65FlYTP4MZjF6bEfTo8PaobmIXYUPyNNkFEX8QlfcS30WvcPzilr58SkfB8AAAAASUVORK5CYII=",[78.76, 79.81, 12.09, 11.2]]}};
function lukaCatHTML(){
  const o={wl1:'100% 100%',wl2:'100% 50%',wl3:'100% 0%',wr1:'0% 100%',wr2:'0% 0%',wr3:'0% 0%',eyeL:'48% 50%',eyeR:'45% 44%'};
  const cls={eyeL:'lu-eye l',eyeR:'lu-eye r',b1:'lu-bub b1',b2:'lu-bub b2',b3:'lu-bub b3',wl1:'lu-w w1',wl2:'lu-w w2',wl3:'lu-w w3',wr1:'lu-w w4',wr2:'lu-w w5',wr3:'lu-w w6',head:''};
  const order=['head','eyeL','eyeR','b1','b2','b3','wl1','wl2','wl3','wr1','wr2','wr3'];
  return order.map(k=>{const [b,p]=LUKA_CAT.L[k];
    return `<img class="${cls[k]}" alt="" draggable="false" src="data:image/png;base64,${b}" style="left:${p[0]}%;top:${p[1]}%;width:${p[2]}%;height:${p[3]}%;${k.startsWith('w')?'--o':'transform-origin'}:${o[k]||'50% 50%'}">`;}).join('');
}
function lukaCardHTML(){
  const on = lukaIsOn();
  const btn = on ? `<span class="lu-eq"><i></i><i></i><i></i></span>` : SP_ICON.play;
  return `<div class="lu-card ${on?'on':''}" id="lukaCard" onclick="lukaStart()">
      <span class="lu-bgjp" aria-hidden="true">月</span>
      <div class="lu-art" aria-hidden="true">${lukaCatHTML()}</div>
      <div class="lu-body">
        <div class="lu-kick">LUKA<span class="jp">選曲家</span></div>
        <div class="lu-line">${on?'Yo me encargo. Tú solo escucha.':'Yo elijo. Tú escuchas.'}</div>
        <div class="lu-row"><button class="lu-btn" aria-label="Luka" onclick="event.stopPropagation();lukaStart()">${btn}</button><span class="lu-sub">${lukaSubText()}</span></div>
      </div>
    </div>`;
}
function lukaRefreshCard(){
  const c = document.getElementById('lukaCard'); if(!c) return;
  const on = lukaIsOn(); if(c.classList.contains('on')===on) return;
  c.classList.toggle('on', on); if(!on) c.classList.remove('say');
  lukaSwap(c, ()=>{
    const ln = c.querySelector('.lu-line'); if(ln) ln.textContent = on ? 'Yo me encargo. Tú solo escucha.' : 'Yo elijo. Tú escuchas.';
    const sb = c.querySelector('.lu-sub'); if(sb) sb.textContent = lukaSubText();
    const bt = c.querySelector('.lu-btn'); if(bt) bt.innerHTML = on ? '<span class="lu-eq"><i></i><i></i><i></i></span>' : SP_ICON.play;
  });
}

/* ============ PLAYLISTS AUTOMÁTICAS ============ */
const AUTO_META = {
  top:       {name:'Más escuchadas',   jp:'人気',   glyph:'多', sub:'Lo que más has puesto, según tu historial'},
  forgotten: {name:'Olvidadas',        jp:'忘れ物', glyph:'忘', sub:'Canciones que no has puesto desde que Celestia lleva la cuenta'},
  'new':     {name:'Nuevas', jp:'新着',   glyph:'新', sub:'Lo último que importaste'}
};
function autoList(kind){
  const mus = musicTracks(), now = Date.now(), DAY = 864e5;
  if(kind==='top'){ const seen=new Set(); return mus.map(t=>({t,n:longPlayCount(t)})).filter(x=>x.n>0).sort((a,b)=>b.n-a.n||(a.t.id===b.t.id?0:(trackPlayCount(b.t.id)-trackPlayCount(a.t.id)))).filter(x=>{const k=trackKey(x.t); if(seen.has(k)) return false; seen.add(k); return true;}).slice(0,50).map(x=>x.t); }
  if(kind==='forgotten') return mus.filter(t=>longPlayCount(t)===0 && (!t.addedAt || now-t.addedAt>14*DAY)).sort((a,b)=>(a.addedAt||0)-(b.addedAt||0)).slice(0,50);
  if(kind==='new') return mus.slice().sort((a,b)=>(b.addedAt||0)-(a.addedAt||0)).slice(0,30);
  return [];
}
function openAuto(kind){ window.__autoKind = kind; activeTab='autoDetail'; document.getElementById('tabsBar').style.display='none'; render(); }
function renderAutoDetail(main){
  const kind = window.__autoKind || 'new', m = AUTO_META[kind] || AUTO_META['new'];
  const list = autoList(kind), expr = 'auto:'+kind;
  const sec = list.reduce((n,t)=>n+(t.duration||0),0);
  const active = window.__curExpr===expr && !!isPlaying;
  const backBtn = `<button class="stats-back" onclick="showTab('playlists')"><svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M15 18l-6-6 6-6"/></svg></button>`;
  const anim = (window.__lastRenderNavigated!==false);
  main.innerHTML = `
    <div class="stats-header big">${backBtn}<div class="stats-title">${m.name}<span class="jp">${m.jp}</span></div><span></span></div>
    <div class="lk-hero">
      <div class="lk-art"><span class="lb-auto-g big">${m.glyph}</span></div>
      <div class="lk-info">
        <div class="lk-kick"><span class="jp0">${m.glyph}</span><span>AUTOMÁTICA</span></div>
        <div class="lk-title">${m.name}</div>
        <div class="lk-sub">${list.length} ${list.length===1?'canción':'canciones'}${sec>0?' · '+fmtDurationTotal(sec):''}</div>
      </div>
    </div>
    <div class="sp-actions lk-actions">
      <div class="pc-count">${m.sub}</div>
      <div style="flex:1"></div>
      <button class="sp-ic" aria-label="Guardar como playlist" onclick="saveAutoAsPlaylist()">${SP_ICON.plus}</button>
      <button class="sp-ic ${shuffleOn?'active-accent':''}" id="plShuffleBtn" onclick="toggleShuffle()">${SP_ICON.shuffle}</button>
      <button class="sp-play ${active?'playing':''}" id="spPlayBtn" data-expr="${expr}" data-state="${active}" onclick="onSpPlay('${expr}')" ${list.length?'':'disabled'}>${active?SP_ICON.pause:SP_ICON.play}</button>
    </div>
    ${list.length ? list.map((t,i)=>trackRow(t,{showAlbum:true, queueExpr:"'"+expr+"'", animStyle: anim?`animation:rowEditIn .38s ease both;animation-delay:${Math.min(i*0.04,0.4)}s;`:''})).join('') : `<div class="lk-empty"><span class="jp0">${m.glyph}</span><p>Todavía no hay canciones aquí.</p></div>`}`;
}
async function saveAutoAsPlaylist(){
  const kind = window.__autoKind || 'new', m = AUTO_META[kind], list = autoList(kind);
  if(!list.length) return;
  let name = m.name, n = 2; while(playlists.some(p=>p.name===name)) name = m.name+' '+(n++);
  playlists.push({id:'pl_'+Date.now(), name, description:m.sub, trackIds:list.map(t=>t.id)});
  await savePlaylists(); showToast('Guardada como playlist: '+name);
}

/* ============ ARCHIVOS: copia de seguridad, compartir e importar playlists ============ */
function trackKey(t){ return artNorm(t.title)+'|'+artNorm(t.artist); }
function keyIndex(){ const m = new Map(); tracks.forEach(t=>{ const k = trackKey(t); if(!m.has(k)) m.set(k,t); }); return m; }
function keyOf(x){ return artNorm(x&&x.t)+'|'+artNorm(x&&x.a); }
const BACKUP_LS = ['miku:eq','celestia:crossfade','celestia:following','celestia:blocked-artists','celestia:artist-notes','celestia:album-manual','celestia:offline','celestia:datasaver','celestia:art-online','celestia:lyrics-online','celestia:haptics'];
function backupLsAllowed(k){ return BACKUP_LS.includes(k) || k.startsWith('celestia:lib-'); }
function safeFileName(x){ return String(x||'').replace(/[\\/:*?"<>|]+/g,' ').replace(/\s+/g,' ').trim().slice(0,60) || 'Celestia'; }
function downloadBlob(blob, name){
  if(NATIVE && capPlug('Share') && capPlug('Filesystem')){
    nativeShareBlob(blob, name).catch(e=>{ if(!/cancel/i.test(String((e&&e.message)||e))) showToast('No se pudo guardar el archivo'); });
    return;
  }
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name;
  document.body.appendChild(a); a.click();
  setTimeout(()=>{ try{ URL.revokeObjectURL(a.href); }catch(e){} a.remove(); }, 4000);
}
async function buildBackup(){
  const ref = new Map(tracks.map(t=>[t.id,{t:t.title,a:t.artist}]));
  const data = {
    app:'celestia-backup', v:1, created:new Date().toISOString(),
    playlists: playlists.map(p=>({id:p.id, name:p.name, description:p.description||'',
      cover: (typeof p.cover==='string' && p.cover.startsWith('data:')) ? p.cover : null,
      tracks:(p.trackIds||[]).map(id=>ref.get(id)).filter(Boolean)})),
    liked: tracks.filter(t=>t.liked && !t.isPodcast).map(t=>({t:t.title,a:t.artist})),
    history: historyWeeks.map(w=>({weekKey:w.weekKey, rangeLabel:w.rangeLabel, totalSeconds:w.totalSeconds||0, daySeconds:w.daySeconds||null, artistPlays:w.artistPlays||{},
      plays:Object.entries(w.plays||{}).map(([id,n])=>{ const r=ref.get(id); return r?{t:r.t,a:r.a,n}:null; }).filter(Boolean)})),
    profile: Object.assign({}, profile),
    months: ensureMonths(),
    ls:{}, artistPhotos:[]
  };
  try{ for(let i=0;i<localStorage.length;i++){ const k = localStorage.key(i); if(k && backupLsAllowed(k)) data.ls[k] = localStorage.getItem(k); } }catch(e){}
  try{ (await idbGetAllArt()).forEach(r=>{ if(r && r.manual && String(r.data).startsWith('data:')) data.artistPhotos.push({key:r.key, data:r.data}); }); }catch(e){}
  return data;
}
async function exportBackup(){
  try{
    const data = await buildBackup();
    const d = new Date(); const stamp = d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0');
    const fname = 'Celestia copia '+stamp+'.json';
    downloadBlob(new Blob([JSON.stringify(data)],{type:'application/json'}), fname);
    showToast(NATIVE ? 'Elige dónde guardar la copia' : 'Copia guardada en Descargas: '+fname);
  }catch(e){ showToast('No se pudo crear la copia de seguridad'); }
}
async function sharePlaylistFile(id){
  const p = playlists.find(x=>x.id===id); if(!p) return;
  const list = (p.trackIds||[]).map(i=>tracks.find(t=>t.id===i)).filter(Boolean);
  if(!list.length){ showToast('La playlist está vacía'); return; }
  const data = {app:'celestia-playlist', v:1, name:p.name, description:p.description||'', created:new Date().toISOString(),
    tracks:list.map(t=>({t:t.title, a:t.artist, al:t.album||''}))};
  const fname = 'Celestia '+safeFileName(p.name)+'.json';
  const file = new File([JSON.stringify(data)], fname, {type:'application/json'});
  try{
    if(navigator.canShare && navigator.canShare({files:[file]})){
      await navigator.share({files:[file], title:p.name, text:'Playlist "'+p.name+'" para Celestia. Ábrela desde Crear > Importar playlist.'});
      return;
    }
  }catch(e){ if(e && e.name==='AbortError') return; }
  downloadBlob(file, fname); if(!NATIVE) showToast('Playlist guardada en Descargas: '+fname);
}
function openDataFile(){ const i = document.getElementById('dataFileInput'); i.value=''; i.click(); }
document.getElementById('dataFileInput').addEventListener('change', async (e)=>{
  const f = e.target.files && e.target.files[0]; e.target.value=''; if(!f) return;
  let d = null;
  try{ d = JSON.parse(await f.text()); }catch(err){}
  if(!d || typeof d!=='object'){ showToast('Ese archivo no es de Celestia'); return; }
  if(d.app==='celestia-playlist') return importPlaylistData(d);
  if(d.app==='celestia-backup') return restoreBackup(d);
  showToast('Ese archivo no es de Celestia');
});
function missingSummary(miss){
  const names = miss.slice(0,8).map(x=>'• '+(x.t||'?')+(x.a?' — '+x.a:'')).join('\n');
  return names + (miss.length>8 ? '\n… y '+(miss.length-8)+' más' : '');
}
async function importPlaylistData(d){
  const idx = keyIndex(), found = [], miss = [];
  (d.tracks||[]).forEach(x=>{ const t = idx.get(keyOf(x)); if(t){ if(!found.includes(t.id)) found.push(t.id); } else miss.push(x); });
  if(!found.length){ await showInfo('Playlist sin canciones', 'Ninguna de las '+((d.tracks||[]).length)+' canciones de esta playlist está en tu biblioteca. Importa primero la música y vuelve a intentarlo.'); return; }
  const base = (d.name && String(d.name).trim()) || 'Playlist importada';
  let name = base, n = 2; while(playlists.some(p=>p.name===name)) name = base+' ('+(n++)+')';
  const pl = {id:'pl_'+Date.now(), name, description:d.description||'', trackIds:found};
  playlists.push(pl); await savePlaylists();
  showToast('Playlist importada: '+found.length+' de '+(d.tracks||[]).length+' canciones');
  openPlaylist(pl.id);
  if(miss.length) setTimeout(()=>showInfo('No están en tu biblioteca ('+miss.length+')', missingSummary(miss)), 400);
}
async function restoreBackup(d){
  const nPl=(d.playlists||[]).length, nLk=(d.liked||[]).length, nH=(d.history||[]).length;
  const when = d.created ? new Date(d.created).toLocaleDateString('es') : '';
  if(!(await askConfirm('¿Restaurar la copia'+(when?' del '+when:'')+'?', {msg:'• '+nPl+' playlist(s)\n• '+nLk+' me gusta\n• '+nH+' semana(s) de estadísticas\n• Perfil y ajustes\n\nSe combina con lo que ya tienes. Solo se recuperan canciones que ya estén importadas en esta app.', ok:'Restaurar'}))) return;
  const idx = keyIndex(); const find = x=>idx.get(keyOf(x));
  let plAdded=0, plMerged=0, found=0, miss=0, likes=0; const idMap = {};
  for(const bp of (d.playlists||[])){
    const ids = [];
    (bp.tracks||[]).forEach(x=>{ const t = find(x); if(t){ if(!ids.includes(t.id)){ ids.push(t.id); found++; } } else miss++; });
    const ex = playlists.find(p=>p.id===bp.id) || playlists.find(p=>p.name===bp.name);
    if(ex){ ids.forEach(id=>{ if(!ex.trackIds.includes(id)) ex.trackIds.push(id); }); if(!ex.cover && bp.cover) ex.cover = bp.cover; idMap[bp.id] = ex.id; plMerged++; }
    else { const np = {id: bp.id || ('pl_'+Date.now()+'_'+plAdded), name:bp.name||'Playlist', description:bp.description||'', trackIds:ids}; if(bp.cover) np.cover = bp.cover; playlists.push(np); idMap[bp.id] = np.id; plAdded++; }
  }
  (d.liked||[]).forEach(x=>{ const t = find(x); if(t && !t.liked){ t.liked = true; idbUpdateTrackFields(t.id,{liked:true}); likes++; } });
  (d.history||[]).forEach(w=>{
    if(!w || !w.weekKey || historyWeeks.some(x=>x.weekKey===w.weekKey)) return;
    const plays = {}; (w.plays||[]).forEach(x=>{ const t = find(x); if(t) plays[t.id] = (plays[t.id]||0) + (x.n||0); });
    historyWeeks.push({weekKey:w.weekKey, rangeLabel:w.rangeLabel||'', plays, artistPlays:w.artistPlays||{}, totalSeconds:w.totalSeconds||0, daySeconds:w.daySeconds||null});
  });
  { const ms = ensureMonths(); Object.entries(d.months||{}).forEach(([k,m])=>{ if(!ms[k] && m && typeof m==='object') ms[k] = m; }); }
  historyWeeks.sort((a,b)=>String(a.weekKey).localeCompare(String(b.weekKey)));
  while(historyWeeks.length>3) historyWeeks.shift();
  if(d.profile && typeof d.profile==='object'){
    const feat = (d.profile.featured||[]).map(i=>idMap[i]).filter(Boolean);
    Object.assign(profile, d.profile, {featured:feat});
  }
  Object.entries(d.ls||{}).forEach(([k,v])=>{ if(backupLsAllowed(k) && typeof v==='string'){ try{ localStorage.setItem(k,v); }catch(e){} } });
  for(const ph of (d.artistPhotos||[])){ if(ph && ph.key && String(ph.data).startsWith('data:')) try{ await idbPutArt(ph.key, ph.data, true); }catch(e){} }
  await savePlaylists(); await saveHistory(); await saveProfileState();
  await showInfo('Copia restaurada', '• Playlists nuevas: '+plAdded+' · combinadas: '+plMerged+'\n• Canciones encontradas en playlists: '+found+(miss?' (faltan '+miss+' que no están importadas)':'')+'\n• Me gusta recuperados: '+likes+'\n\nLa app se va a recargar.');
  if(!window.__noReload) location.reload();
}

/* ============ FUSIÓN ============ */
let fusSel = [];
function fusSources(){
  const src = [];
  const likedN = tracks.filter(t=>t.liked && !t.isPodcast).length;
  if(likedN) src.push({k:'l:', name:'Tus me gusta', sub:likedN+' canciones', kind:'好'});
  playlists.forEach(p=>{ const n=(p.trackIds||[]).filter(id=>tracks.some(t=>t.id===id)).length; if(n) src.push({k:'p:'+p.id, name:p.name, sub:'Playlist · '+n+' canciones', kind:'曲'}); });
  const totals = artistPlayTotals();
  getArtists().slice().sort((a,b)=>(totals[akey(b)]||0)-(totals[akey(a)]||0) || a.localeCompare(b)).slice(0,40).forEach(a=>{ const n=getArtistTracks(a).length; if(n) src.push({k:'a:'+a, name:a, sub:'Artista · '+n+' canciones', kind:'人'}); });
  return src;
}
function fusTracks(k){
  if(k==='l:') return tracks.filter(t=>t.liked && !t.isPodcast);
  if(k.startsWith('p:')){ const p = playlists.find(x=>x.id===k.slice(2)); return p ? (p.trackIds||[]).map(id=>tracks.find(t=>t.id===id)).filter(Boolean) : []; }
  if(k.startsWith('a:')) return getArtistTracks(k.slice(2));
  return [];
}
function openFusion(){ closeOverlay('overlayCreate'); fusSel = []; renderFusion(); document.getElementById('overlayFusion').classList.add('show'); }
function renderFusion(){
  const src = fusSources(), box = document.getElementById('fusList');
  if(src.length<2){ box.innerHTML = '<div class="fus-empty">Necesitas al menos dos playlists o artistas con canciones.</div>'; document.getElementById('fusGo').disabled = true; return; }
  box.innerHTML = src.map(s=>{ const on = fusSel.includes(s.k), ix = fusSel.indexOf(s.k)+1;
    return `<div class="fus-item ${on?'on':''}" data-k="${escapeHtml(s.k)}"><span class="fus-k">${s.kind}</span><div class="fus-t"><b>${escapeHtml(s.name)}</b><span>${escapeHtml(s.sub)}</span></div><span class="fus-ck">${on?ix:''}</span></div>`; }).join('');
  box.querySelectorAll('.fus-item').forEach(el=>el.addEventListener('click',()=>fusToggle(el.dataset.k)));
  document.getElementById('fusGo').disabled = fusSel.length!==2;
}
function fusToggle(k){
  const i = fusSel.indexOf(k);
  if(i>=0) fusSel.splice(i,1); else { fusSel.push(k); if(fusSel.length>2) fusSel.shift(); }
  renderFusion();
}
async function createFusion(){
  if(fusSel.length!==2) return;
  const src = fusSources(); const nameOf = k=>(src.find(s=>s.k===k)||{}).name || '?';
  const A = shuffledCopy(fusTracks(fusSel[0])), B = shuffledCopy(fusTracks(fusSel[1]));
  const out = [], seen = new Set();
  for(let i=0;i<Math.max(A.length,B.length) && out.length<80;i++){
    [A[i],B[i]].forEach(t=>{ if(t && !seen.has(t.id) && out.length<80){ seen.add(t.id); out.push(t.id); } });
  }
  if(!out.length){ showToast('No hay canciones para mezclar'); return; }
  const base = 'Fusión: '+nameOf(fusSel[0])+' + '+nameOf(fusSel[1]);
  let name = base, n = 2; while(playlists.some(p=>p.name===name)) name = base+' ('+(n++)+')';
  const pl = {id:'pl_'+Date.now(), name, description:'Mezcla de '+nameOf(fusSel[0])+' y '+nameOf(fusSel[1]), trackIds:out};
  playlists.push(pl); await savePlaylists();
  closeOverlay('overlayFusion');
  showToast('Fusión creada con '+out.length+' canciones');
  openPlaylist(pl.id);
}

/* ============ DUPLICADAS ============ */
function findDuplicateGroups(){
  const g = new Map();
  musicTracks().forEach(t=>{ const k = trackKey(t); if(k==='|') return; (g.get(k)||g.set(k,[]).get(k)).push(t); });
  const out = [];
  g.forEach(list=>{
    if(list.length<2) return;
    // misma canción: duraciones casi iguales (o desconocidas)
    const base = list[0]; const same = list.filter(t=>!base.duration || !t.duration || Math.abs(base.duration-t.duration)<=3);
    if(same.length>1) out.push(same);
  });
  return out;
}
function openDupes(){ renderDupes(); document.getElementById('overlayDupes').classList.add('show'); }
function renderDupes(){
  const groups = findDuplicateGroups(), box = document.getElementById('dupList');
  if(!groups.length){ box.innerHTML = '<div class="fus-empty">No encontré canciones repetidas. 🌙</div>'; return; }
  box.innerHTML = groups.map(list=>`<div class="dup-g"><div class="dup-h"><b>${escapeHtml(list[0].title)}</b><span>${escapeHtml(list[0].artist||'')}</span></div>`+
    list.map((t,i)=>`<div class="dup-r"><div class="dup-f">${escapeHtml(t.name||t.title)}<small>${fmtTime(t.duration||0)}${i===0?' · se queda':''}</small></div>${i===0?'':`<button class="dup-x" onclick="dupRemove('${jsq(t.id)}')">Quitar</button>`}</div>`).join('')+`</div>`).join('');
}
async function dupRemove(id){ await excludeTrack(id); renderDupes(); }

function openCreateSheet(){ document.getElementById('overlayCreate').classList.add('show'); }
function comingSoon(name){ closeOverlay('overlayCreate'); showToast(name+' — próximamente'); }


