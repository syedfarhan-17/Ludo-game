'use strict';
const L = window.LudoLogic;
// Low-end device pehchano (kam RAM / kam cores) -> halka mode on
(function(){
  const mem = navigator.deviceMemory || 4;
  const cores = navigator.hardwareConcurrency || 8;
  if (mem <= 2 || cores <= 4) document.body.classList.add('low-end');
})();
const $ = s => document.querySelector(s);
const $$ = s => [...document.querySelectorAll(s)];

let mode = 'ai';            // 'ai' | 'pass' | 'online'
let state = null;
let animating = false;
let soundOn = true;
let aiTimer = null;
let setupCount = 2;
let setupQuick = false;
let setupTeam = false;
let onlineQuick = false;
let onlineTeam = false;
let aiDifficulty = 'normal';
let setupStake = 100;
let setupRule = 'normal';
let nextMagicSix = false;
let tournamentRound = 0; // 0 = tournament nahi, 1..3 rounds
let room = null;            // {code, playerId, isHost, myIdx}
let pollTimer = null;
let lastDefs = null;

/* ---------- helpers ---------- */
function show(id){ $$('.screen').forEach(s=>s.classList.remove('active')); const el=$(id); el.classList.add('active'); document.body.classList.toggle('in-game',id==='#screen-game'); el.scrollTop=0; window.scrollTo(0,0); }
let toastTimer=null;
function toast(msg){ const t=$('#toast'); t.textContent=msg; t.classList.remove('hidden');
  clearTimeout(toastTimer); toastTimer=setTimeout(()=>t.classList.add('hidden'),3200); }
function colorsFor(n){ return n===2?[0,2]:n===3?[0,1,2]:[0,1,2,3]; }

let audioCtx=null;
function beep(freq,dur=0.09,type='sine',vol=0.12){
  if(!soundOn) return;
  try{
    const AC=window.AudioContext||window.webkitAudioContext; if(!AC) return; audioCtx = audioCtx || new AC(); if(audioCtx.state==='suspended'&&audioCtx.resume){const pr=audioCtx.resume(); if(pr&&pr.catch)pr.catch(()=>{});}
    const o=audioCtx.createOscillator(), g=audioCtx.createGain();
    o.type=type; o.frequency.value=freq;
    g.gain.setValueAtTime(vol,audioCtx.currentTime);
    g.gain.exponentialRampToValueAtTime(0.001,audioCtx.currentTime+dur);
    o.connect(g).connect(audioCtx.destination); o.start(); o.stop(audioCtx.currentTime+dur);
  }catch(e){}
}
function noiseBurst(dur=0.05,vol=0.1,freq=1800){
  if(!soundOn) return;
  try{
    const AC=window.AudioContext||window.webkitAudioContext; if(!AC) return; audioCtx = audioCtx || new AC(); if(audioCtx.state==='suspended'&&audioCtx.resume){const pr=audioCtx.resume(); if(pr&&pr.catch)pr.catch(()=>{});}
    const len=audioCtx.sampleRate*dur, buf=audioCtx.createBuffer(1,len,audioCtx.sampleRate);
    const d=buf.getChannelData(0);
    for(let i=0;i<len;i++) d[i]=(Math.random()*2-1)*(1-i/len);
    const src=audioCtx.createBufferSource(); src.buffer=buf;
    const f=audioCtx.createBiquadFilter(); f.type='bandpass'; f.frequency.value=freq;
    const g=audioCtx.createGain(); g.gain.value=vol;
    src.connect(f).connect(g).connect(audioCtx.destination); src.start();
  }catch(e){}
}
function vibrate(pattern){ try{ if(typeof profile!=='undefined' && profile && profile.settings && profile.settings.vibrate===false) return; if(navigator.vibrate) navigator.vibrate(pattern); }catch(e){} }
function safeSnd(fn){ return function(){ try{ return fn.apply(null,arguments); }catch(e){} }; }
const snd = {
  tap:()=>beep(520,.05,'triangle',.06),
  click:()=>beep(660,.06,'triangle',.08),
  roll:()=>{ [0,90,190,300].forEach((t,i)=>setTimeout(()=>noiseBurst(.06,.13,1400+i*350),t)); },
  step:()=>{ noiseBurst(.035,.09,900); beep(340,.04,'triangle',.05); },
  out:()=>{beep(523,.1);setTimeout(()=>beep(784,.14),100); vibrate(35);},
  capture:()=>{ noiseBurst(.16,.18,500); beep(880,.12,'sawtooth',.1);
    setTimeout(()=>beep(220,.22,'sawtooth',.1),110); vibrate([60,40,90]); },
  home:()=>{[523,659,784].forEach((f,i)=>setTimeout(()=>beep(f,.14),i*110)); vibrate(50);},
  six:()=>{ beep(1047,.16,'triangle',.13); vibrate(45); },
  win:()=>{[523,659,784,1047,784,1047].forEach((f,i)=>setTimeout(()=>beep(f,.22,'triangle',.14),i*160));
    vibrate([80,60,80,60,160]);}
};
Object.keys(snd).forEach(k=>{ snd[k]=safeSnd(snd[k]); });

/* ---------- profile / coins / leaderboard ---------- */
const AVATARS=['🦁','🐯','🦅','👑','😎','🤖','🐺','🔥','🐲','⚡'];
const LEVELS=['Rookie','Player','Pro','Champion','Legend','Ludo King'];
let profile=null;
let entryPaid=false, gameCounted=false;
function loadProfile(){
  try{ profile=JSON.parse(localStorage.getItem('ludo-profile')||'null'); }catch(e){ profile=null; }
  if(!profile){
    profile={name:localStorage.getItem('ludo-name')||'Farhan',avatar:'🦁',coins:1000,
      wins:0,games:0,captures:0,tokensHome:0,lastDaily:''};
  }
  profile.theme=profile.theme||'neon';
  profile.diceSkin=profile.diceSkin||'classic';
  profile.ownedThemes=profile.ownedThemes||['neon'];
  profile.ownedDice=profile.ownedDice||['classic'];
  if(profile.magicShield===undefined) profile.magicShield=1;
  if(profile.magicDice===undefined) profile.magicDice=1;
  if(!profile.playerId) profile.playerId='FA-'+Math.floor(100000+Math.random()*900000);
  profile.ownedTokens=profile.ownedTokens||['classic'];
  profile.tokenSkin=profile.tokenSkin||'classic';
  profile.ownedModels=profile.ownedModels||[];      /* v5.16 shop 3D models */
  if(profile.equippedModel===undefined) profile.equippedModel=null;
  profile.ownedBoards=profile.ownedBoards||[];      /* v5.17 shop 3D boards */
  if(profile.equippedBoard===undefined) profile.equippedBoard=null;
  profile.ownedBubbles=profile.ownedBubbles||['classic'];
  profile.bubble=profile.bubble||'classic';
  profile.giftsReceived=profile.giftsReceived||[];
  profile.ownedFrames=profile.ownedFrames||['classic'];
  profile.frame=profile.frame||'classic';
  profile.passClaimed=profile.passClaimed||[];
  if(profile.leaguePoints===undefined) profile.leaguePoints=(profile.wins||0)*30;
  L.rolloverSeason(profile);
  saveProfile();
  return profile;
}
function saveProfile(){ localStorage.setItem('ludo-profile',JSON.stringify(profile)); localStorage.setItem('ludo-name',profile.name); }
function levelOf(){ const lv=1+Math.floor(profile.wins/5); return {lv,title:LEVELS[Math.min(lv-1,LEVELS.length-1)]}; }
function addCoins(n,why){
  profile.coins=Math.max(0,profile.coins+n); saveProfile(); refreshProfileUI();
  if(why) toast((n>=0?'🪙 +':'🪙 ')+n+' coins — '+why);
}
function leagueOf(){
  const li=L.leagueFor(profile?(profile.leaguePoints||0):0);
  return {name:li.tier.name,icon:li.tier.icon,id:li.tier.id,points:li.points,
    progress:li.progress,next:li.next,pointsToNext:li.pointsToNext,
    season:profile?(profile.leagueSeason||''):''};
}
function leagueHtml(){
  const li=leagueOf();
  const nextTxt=li.next?('Agli league '+li.next.icon+' '+li.next.name+' for '+li.pointsToNext+' points aur')
                       :'Sab se oonchi league — Legend! 👑';
  return `<div class="league-head"><span class="league-badge">${li.icon}</span>
    <div class="league-meta"><b>${li.name} League</b>
    <small>Season ${escapeHtml(li.season)} · ${li.points} season points (local)</small></div></div>
    <div class="m-progress league-progress"><i style="width:${li.progress}%"></i></div>
    <small class="league-next">${nextTxt} · Win +30, loss +8 points. Global leaderboard is live online.</small>`;
}
function refreshProfileUI(){
  if(!profile) return;
  const {lv,title}=levelOf();
  const avatarHtml = profile.photo ? `<img src="${profile.photo}" alt="">` : profile.avatar;
  $('#menu-avatar').innerHTML=avatarHtml;
  const frameCls='avatar'+(lv>=4?' frame-4':lv===3?' frame-3':lv===2?' frame-2':'');
  $('#menu-avatar').className=frameCls;
  $('#profile-avatar').className=frameCls+' big';
  $('#menu-name').textContent=profile.name;
  $('#menu-level').textContent='Level '+lv+' · '+title;
  $('#menu-coins').textContent=profile.coins; const g=$('#menu-gems'); if(g) g.textContent=(profile.magicShield||0)+(profile.magicDice||0);
  $('#profile-avatar').innerHTML=avatarHtml;
  $('#profile-name-show').textContent=profile.name;
  $('#profile-level').textContent='Level '+lv+' · '+title+' · wins to next level '+(5-(profile.wins%5))+' more wins';
  $('#profile-coins').textContent=profile.coins;
  const today=new Date().toDateString();
  const dailyBtn=$('#btn-daily');
  dailyBtn.disabled = profile.lastDaily===today;
  dailyBtn.style.opacity = profile.lastDaily===today ? .45 : 1;
  dailyBtn.textContent = profile.lastDaily===today ? '🎁 Daily Bonus claimed — come back tomorrow' : '🎁  Daily Bonus +200';
  $('#profile-stats').innerHTML=
    `<div class="stat-box"><b>${profile.games}</b><span>GAMES</span></div>
     <div class="stat-box"><b>${profile.wins}</b><span>JEET 🏆</span></div>
     <div class="stat-box"><b>${profile.captures}</b><span>GOTIYAN MARI ⚔️</span></div>
     <div class="stat-box"><b>${profile.tokensHome}</b><span>GOTIYAN GHAR 🏠</span></div>
     <div class="stat-box"><b>${L.winRate(profile.wins,profile.games)}%</b><span>WIN RATE 📊</span></div>
     <div class="stat-box"><b>${leagueOf().icon} ${profile.leaguePoints||0}</b><span>${leagueOf().name.toUpperCase()} LEAGUE POINTS</span></div>`;
  $$('#avatar-row button').forEach(b=>b.classList.toggle('on',b.textContent===profile.avatar));
  const league=leagueOf();
  $('#menu-level').textContent='Lv. '+lv+' · '+league.icon+' '+league.name;
  const xp=$('#menu-xp-fill'); if(xp) xp.style.width=Math.max(8,(profile.wins%5)*20)+'%';
  const winRate=profile.games?Math.round(profile.wins/profile.games*100):0;
  const royal=Math.floor(profile.wins/10);
  const extra=$('#profile-extra');
  if(extra) extra.innerHTML=
    `<span class="league-pill">${league.icon} ${league.name} League</span>`+
    `<span class="league-pill" style="background:linear-gradient(90deg,#7b4bd8,#3d5af1)">🏅 ${league.points} season points</span>`+
    `<span class="league-pill" style="background:linear-gradient(90deg,#ec407a,#d81b60)">👑 Royal Level ${royal}</span>`+
    `<p class="hint" style="margin-top:10px">ID: <b>${profile.playerId}</b> · Win ka rate: <b>${winRate}%</b> · Season ${escapeHtml(league.season)} (local league)</p>`;
  const pid=$('#profile-id'); if(pid) pid.textContent='ID: '+profile.playerId;
  const pl=$('#profile-league'); if(pl) pl.innerHTML=leagueHtml();
  const strip=$('#btn-league-strip');
  if(strip) strip.innerHTML=`<span class="league-badge">${league.icon}</span>
    <span class="league-strip-meta"><b>${league.name} League</b>
    <span class="m-progress league-progress"><i style="width:${league.progress}%"></i></span></span>
    <span class="league-strip-pts">${league.points} pts${league.next?' · agli '+league.pointsToNext+' aur':''}</span>`;
  const gl=$('#gift-list');
  if(gl) gl.innerHTML=profile.giftsReceived.length
    ? profile.giftsReceived.slice(-8).reverse().map(g=>`<div class="lb-row"><span style="font-size:24px">${g.icon}</span><span>${escapeHtml(g.from)} ne bheja</span><b style="margin-left:auto">🪙 ${g.coins}</b></div>`).join('')
    : '<p class="hint">Abhi koi tohfa nahi mila — friendon ko bulao, tohfay ayenge!</p>';
}
function loadBoard(){
  try{ return JSON.parse(localStorage.getItem('ludo-leaderboard')||'[]'); }catch(e){ return []; }
}
function recordResult(){
  // Is mobile ki leaderboard: har human player ka record
  let board=loadBoard();
  state.players.forEach((p,i)=>{
    if(p.type==='ai') return;
    let e=board.find(x=>x.name.toLowerCase()===p.name.toLowerCase());
    if(!e){ e={name:p.name,avatar:i===myPlayerIndex()?profile.avatar:'🎲',wins:0,games:0}; board.push(e); }
    e.games++;
    const isWinner = (state.team && state.winningTeam!==null && state.winningTeam!==undefined)
      ? (i%2===state.winningTeam) : state.winner===i;
    if(isWinner) e.wins++;
    if(i===myPlayerIndex()){ e.avatar=profile.avatar; e.coins=profile.coins; }
  });
  localStorage.setItem('ludo-leaderboard',JSON.stringify(board));
}
function myPlayerIndex(){
  if(mode==='online') return room?room.myIdx:0;
  return 0; // offline mein profile player hamesha pehla hai
}
function renderLeaderboard(){
  const rl=$('#ranking-league'); if(rl) rl.innerHTML=leagueHtml();
  const lt=$('#league-tiers');
  if(lt){
    const cur=leagueOf().id;
    lt.innerHTML=L.LEAGUES.map(t=>
      `<div class="lb-row${t.id===cur?' me':''}"><span class="lb-rank">${t.icon}</span>
       <span>${t.name} League${t.id===cur?' — tum yahan ho':''}</span>
       <span class="lb-meta"><b>${t.min}+</b> season points</span></div>`).join('');
  }
  let board=loadBoard();
  if(!board.find(x=>x.name.toLowerCase()===profile.name.toLowerCase()))
    board.push({name:profile.name,avatar:profile.avatar,wins:profile.wins,games:profile.games,coins:profile.coins});
  board.sort((a,b)=>b.wins-a.wins||(b.coins||0)-(a.coins||0));
  const medals=['🥇','🥈','🥉'];
  $('#leaderboard-list').innerHTML=board.map((e,i)=>
    `<div class="lb-row${e.name.toLowerCase()===profile.name.toLowerCase()?' me':''}">
       <span class="lb-rank">${medals[i]||(i+1)}</span>
       <span class="avatar" style="width:40px;height:40px;font-size:22px">${e.avatar||'🎲'}</span>
       <span>${escapeHtml(e.name)}</span>
       <span class="lb-meta">🏆 ${e.wins} win · ${e.games} games<br><b>🪙 ${e.coins!==undefined?e.coins:'—'}</b></span>
     </div>`).join('') || '<p class="hint">Abhi koi game nahi khela — pehla match play!</p>';
}

/* ---------- chat ---------- */
let chatSeen=0, chatOpen=false;
const QUICK_CHAT=['😀','😂','🔥','👏 Acha move!','🎲 6 chahiye!','😅 Meri token mat maro','⚔️ Badla lunga!','🍀 Good luck!','🏆 Win meri hai!'];
const AI_REPLIES=['😂','🔥','👀 Dekhte hain!','🎲 Meri turn ane do','😎','⚔️ Sambhal ke!'];
const EMOTES=['😀','😂','🔥','😎','😅','👏','🏆','🎲'];
function showEmote(e){
  const el=$('#emote-float');
  el.textContent=e; el.classList.remove('hidden');
  el.style.animation='none'; void el.offsetWidth; el.style.animation='';
  setTimeout(()=>el.classList.add('hidden'),1550);
}
function addChatMsg(name,text,mine){
  const wrap=$('#chat-messages');
  const d=document.createElement('div');
  d.className='chat-msg'+(mine?' me':'');
  if(mine&&profile){ const bs=BUBBLE_SKINS.find(b=>b.id===profile.bubble); if(bs&&bs.id!=='classic'){ d.style.background=bs.gradient; d.style.color='#fff'; } }
  const isEmote=EMOTES.includes(text.trim());
  if(text.startsWith('data:audio')){
    d.innerHTML=`<b>${escapeHtml(name)}</b>🎤 Voice note<audio controls src="${text}"></audio>`;
    wrap.appendChild(d); wrap.scrollTop=wrap.scrollHeight; return;
  }
  d.innerHTML=`<b>${escapeHtml(name)}</b>`+(isEmote?`<span class="emote-big">${escapeHtml(text)}</span>`:escapeHtml(text));
  if(isEmote) showEmote(text.trim());
  wrap.appendChild(d);
  while(wrap.children.length>60) wrap.removeChild(wrap.firstChild);
  wrap.scrollTop=wrap.scrollHeight;
  if(!chatOpen && !mine) $('#chat-badge').classList.remove('hidden');
}
async function sendChat(text){
  text=String(text||'').trim().slice(0,80);
  if(!text) return;
  addChatMsg(profile.name,text,true);
  snd.click();
  if(mode==='online' && room){
    try{ await api('/api/chat','POST',{code:room.code,playerId:room.playerId,text}); }catch(e){}
  } else if(mode==='ai' && Math.random()<0.55){
    setTimeout(()=>addChatMsg('Computer 🤖',AI_REPLIES[Math.floor(Math.random()*AI_REPLIES.length)],false),900+Math.random()*900);
  }
}
function applyRemoteChat(chat){
  if(!Array.isArray(chat)) return;
  chat.slice(chatSeen).forEach(m=>{
    if(room && m.playerId===room.playerId) return; // apna message pehle hi dikha diya
    addChatMsg(m.name,m.text,false);
  });
  chatSeen=chat.length;
}

/* ---------- themes & dice shop ---------- */
const THEMES=[
  {id:'neon', name:'Neon Arena', desc:'Asli neon look', price:0, swatch:'linear-gradient(135deg,#ff2e63,#00e5ff)', icon:'⚡'},
  {id:'royal',name:'Royal Gold', desc:'Sunehra shahi board', price:500, swatch:'linear-gradient(135deg,#ffd600,#6d28d9)', icon:'👑'},
  {id:'ice',  name:'Ice Blue', desc:'Thanda barfeela board', price:800, swatch:'linear-gradient(135deg,#81d4fa,#01579b)', icon:'❄️'},
  {id:'fire', name:'Fire Red', desc:'Aag wala board', price:1000, swatch:'linear-gradient(135deg,#ff9100,#d50000)', icon:'🔥'},
  {id:'disco',name:'Disco Night',desc:'Nachta hua board',price:1200,swatch:'linear-gradient(135deg,#ff00ff,#00e5ff)',icon:'🪩'},
  {id:'egypt',name:'Egypt Pyramid',desc:'Firaun wala board',price:1500,swatch:'linear-gradient(135deg,#ffab00,#6d4c00)',icon:'🏺'},
  {id:'candy',name:'Candy Land',desc:'Meetha gulabi board',price:1200,swatch:'linear-gradient(135deg,#ff69b4,#ba68c8)',icon:'🍬'},
  {id:'pirate',name:'Pirate Sea',desc:'Samundari daku board',price:1500,swatch:'linear-gradient(135deg,#00bfa5,#004d40)',icon:'🏴‍☠️'}
];
const DICE_SKINS=[
  {id:'classic',name:'Classic Safed',desc:'Asli dice',price:0,swatch:'linear-gradient(145deg,#fff,#cfd4ff)',icon:'⚄'},
  {id:'gold',name:'Gold Dice',desc:'Sunehra dice',price:600,swatch:'linear-gradient(145deg,#ffe082,#ffb300)',icon:'⚄'},
  {id:'neon',name:'Neon Pink Dice',desc:'Chamakta pink',price:800,swatch:'linear-gradient(145deg,#ff2e63,#7c3aed)',icon:'⚄'},
  {id:'ice',name:'Ice Dice',desc:'Barfeela neela',price:800,swatch:'linear-gradient(145deg,#b3e5fc,#0288d1)',icon:'⚄'},
  {id:'fire',name:'Fire Dice',desc:'Aag wala dice',price:1000,swatch:'linear-gradient(145deg,#ff9100,#d50000)',icon:'⚄'}
];

/* ---------- 120 skins catalog (latest style) ---------- */
const SKIN_PALETTES=[
 ['#00e5ff','#7c4dff'],['#ff2e63','#ff9100'],['#00e676','#00b0ff'],['#d500f9','#651fff'],
 ['#ffd600','#ff6d00'],['#18ffff','#2962ff'],['#ff4081','#7c4dff'],['#69f0ae','#00bfa5'],
 ['#ffea00','#76ff03'],['#40c4ff','#e040fb'],['#ff6e40','#d50000'],['#b388ff','#448aff'],
 ['#64ffda','#00b8d4'],['#ea80fc','#8c9eff'],['#ffff00','#ff3d00'],['#76ff03','#00e5ff'],
 ['#f50057','#651fff'],['#00b0ff','#00e676'],['#ff9100','#ff1744'],['#7c4dff','#00e5ff'],
 ['#c6ff00','#00bfa5'],['#ff80ab','#ea80fc'],['#82b1ff','#b9f6ca'],['#ffe57f','#ff8a65'],
 ['#a7ffeb','#84ffff'],['#ccff90','#69f0ae'],['#ff8a80','#ea80fc'],['#8c9eff','#18ffff'],
 ['#ffd180','#ff80ab'],['#b9f6ca','#ffff8d']
];
const SKIN_STYLES=['Hologram','Cyber Neon','Aurora Glass','Galaxy','Chrome 3D','Crystal','Plasma','Carbon Fiber','Rainbow Foil','Laser','Quantum','Nebula','Prism','Titanium','Emerald Tech','Ruby Glow','Sapphire','Amethyst','Solar Flare','Ocean Wave','Volcano','Ice Crystal','Golden Matrix','Violet Storm','Mint Fresh','Sunset','Midnight','Electric','Diamond','Royal Velvet'];
const grad=i=>`linear-gradient(135deg,${SKIN_PALETTES[i%30][0]},${SKIN_PALETTES[i%30][1]})`;
SKIN_STYLES.forEach((name,i)=>{
  if(i>=8) THEMES.push({id:'theme-'+i,name:name+' Board',desc:'Latest style board theme',price:600+i*60,swatch:grad(i),icon:'🎨',gradient:grad(i)});
  if(i>=5) DICE_SKINS.push({id:'dice-'+i,name:name+' Dice',desc:'3D chamakta dice',price:500+i*55,swatch:grad(i+7),icon:'⚄',gradient:grad(i+7)});
});
const TOKEN_ICONS=['⭐','👑','🔥','💎','⚡','🚀','🦁','🐉','🦄','👽','🤖','🎩','🍀','🌙','☀️','❄️','🌈','💀','🎯','🏆','💥','🛡️','⚔️','🔮','🎲'];
const TOKEN_SKINS=TOKEN_ICONS.map((icon,i)=>({id:i===0?'classic':'token-'+i,name:SKIN_STYLES[i]+' Token',price:i===0?0:350+i*50,icon,gradient:grad(i+3)}));
const BUBBLE_SKINS=SKIN_STYLES.slice(0,20).map((name,i)=>({id:i===0?'classic':'bubble-'+i,name:name+' Bubble',price:i===0?0:300+i*45,icon:'💬',gradient:grad(i+11)}));
const FRAME_SKINS=SKIN_STYLES.slice(0,15).map((name,i)=>({id:i===0?'classic':'frame-'+i,name:name+' Frame',price:i===0?0:400+i*60,icon:'🖼️',gradient:grad(i+5),color:SKIN_PALETTES[(i+5)%30][0]}));
const TOTAL_SKINS=THEMES.length+DICE_SKINS.length+TOKEN_SKINS.length+BUBBLE_SKINS.length+FRAME_SKINS.length;

/* ---------- v5.16 shop 3D token models ----------
   Purchase -> owned save; equip -> player ki saari gotiyan board par wahi
   model (offline + online apni gotiyan). Unequip -> default icon gotiyan
   (Mauve 🌸 Matcha 🍀 Butter 🦋 Lavender 🪻) wapas. */
const TOKEN_MODELS=[
  {id:'crown',   name:'Royal Crown',       icon:'👑', price:2500, img:'assets/token-shop-crown.webp'},
  {id:'diamond', name:'Crystal Diamond',   icon:'💎', price:2200, img:'assets/token-shop-diamond.webp'},
  {id:'robot',   name:'Cute Robot',        icon:'🤖', price:1500, img:'assets/token-shop-robot.webp'},
  {id:'dragon',  name:'Dragon',            icon:'🐉', price:3000, img:'assets/token-shop-dragon.webp'},
  {id:'unicorn', name:'Unicorn',           icon:'🦄', price:2000, img:'assets/token-shop-unicorn.webp'},
  {id:'rocket',  name:'Rocket',            icon:'🚀', price:1500, img:'assets/token-shop-rocket.webp'},
  {id:'cat',     name:'Cat',               icon:'🐱', price:1200, img:'assets/token-shop-cat.webp'},
  {id:'treasure',name:'Treasure Chest',    icon:'💰', price:2800, img:'assets/token-shop-treasure.webp'},
  {id:'fairy',   name:'Fairy Princess',    icon:'🧚', price:2600, img:'assets/token-shop-fairy.webp'},
  {id:'holo',    name:'Holographic Glass', icon:'🌈', price:1800, img:'assets/token-shop-holo.webp'}
];
/* v5.24 asal 3D icon images (emoji nahi) */
const COLOR_ICON_IMG=['assets/token-mauve.webp','assets/token-matcha.webp','assets/token-butter.webp','assets/token-lavender.webp'];
const iconImg=(ci,cls)=>`<img class="${cls||'color-icon-img'}" src="${COLOR_ICON_IMG[ci]}" alt="">`;
function equippedModel(){
  if(!profile||!profile.equippedModel) return null;
  if(!(profile.ownedModels||[]).includes(profile.equippedModel)) return null;
  return TOKEN_MODELS.find(m=>m.id===profile.equippedModel)||null;
}

/* ---------- v5.17 shop 3D board skins ----------
   Purchase -> owned save; equip -> game mein board ka frame/background
   wahi board skin (15x15 grid aur gotiyan saaf rehti hain).
   Unequip -> default pastel board wapas. */
const BOARD_SKINS=[
  {id:'holo',     name:'Holographic Pastel',icon:'🌸', price:2000, img:'assets/board-shop-holo.webp',     frame:'#e58bb5', glow:'rgba(229,139,181,.75)'},
  {id:'royal',    name:'Royal Palace',      icon:'👑', price:3000, img:'assets/board-shop-royal.webp',    frame:'#d4a017', glow:'rgba(212,160,23,.8)'},
  {id:'crystal',  name:'Crystal Cave',      icon:'💎', price:2800, img:'assets/board-shop-crystal.webp',  frame:'#9b7ed9', glow:'rgba(155,126,217,.8)'},
  {id:'dream',    name:'Dream Clouds',      icon:'☁️', price:1800, img:'assets/board-shop-dream.webp',    frame:'#8fc7e8', glow:'rgba(143,199,232,.8)'},
  {id:'candy',    name:'Candy Land',        icon:'🍭', price:1600, img:'assets/board-shop-candy.webp',    frame:'#ff7eb6', glow:'rgba(255,126,182,.8)'},
  {id:'luxury',   name:'Luxury Cream',      icon:'✨', price:2400, img:'assets/board-shop-luxury.webp',   frame:'#c9a86a', glow:'rgba(201,168,106,.8)'},
  {id:'neon',     name:'Neon Arena',        icon:'🌈', price:2200, img:'assets/board-shop-neon.webp',     frame:'#7c4dff', glow:'rgba(124,77,255,.85)'},
  {id:'islands',  name:'Floating Islands',  icon:'🏝️', price:2600, img:'assets/board-shop-islands.webp',  frame:'#5fb8a6', glow:'rgba(95,184,166,.8)'},
  {id:'butterfly',name:'Butterfly Garden',  icon:'🦋', price:1900, img:'assets/board-shop-butterfly.webp',frame:'#dfb84a', glow:'rgba(223,184,74,.8)'},
  {id:'aurora',   name:'Aurora Night',      icon:'🌌', price:2900, img:'assets/board-shop-aurora.webp',   frame:'#4a6fd4', glow:'rgba(74,111,212,.85)'}
];
function equippedBoard(){
  if(!profile||!profile.equippedBoard) return null;
  if(!(profile.ownedBoards||[]).includes(profile.equippedBoard)) return null;
  return BOARD_SKINS.find(b=>b.id===profile.equippedBoard)||null;
}
function applyBoardSkin(){
  const wrap=$('#board-wrap'); if(!wrap) return;
  const bs=equippedBoard();
  wrap.classList.toggle('board-skinned',!!bs);
  if(bs){
    wrap.dataset.boardSkin=bs.id;
    wrap.style.setProperty('--board-frame',bs.frame);
    wrap.style.setProperty('--board-glow',bs.glow);
    wrap.style.setProperty('--board-img',`url('${bs.img}')`);
  }else{
    delete wrap.dataset.boardSkin;
    wrap.style.removeProperty('--board-frame');
    wrap.style.removeProperty('--board-glow');
    wrap.style.removeProperty('--board-img');
  }
}

function applyLook(){
  document.body.dataset.theme=profile.theme;
  const theme=THEMES.find(t=>t.id===profile.theme);
  document.body.style.background=''; /* v5.7: shop theme lobby background override nahi karega */
  const dice=$('#dice');
  dice.className='dice'+(profile.diceSkin!=='classic'?' skin-'+profile.diceSkin:'');
  const ds=DICE_SKINS.find(d=>d.id===profile.diceSkin);
  dice.style.background=ds&&ds.gradient?ds.gradient:'';
  const fr=FRAME_SKINS.find(f=>f.id===profile.frame);
  ['#menu-avatar','#profile-avatar'].forEach(sel=>{
    const el=$(sel); if(el) el.style.boxShadow=fr&&fr.id!=='classic'?`0 0 0 4px ${fr.color},0 0 18px ${fr.color}`:'';
  });
  applyBoardSkin(); /* v5.17 equipped board skin game mein show */
}
function renderShop(){
  $('#shop-coins').textContent=profile.coins;
  const row=(item,kind)=>{
    const owned=(kind==='theme'?profile.ownedThemes:profile.ownedDice).includes(item.id);
    const equipped=(kind==='theme'?profile.theme:profile.diceSkin)===item.id;
    const btn=equipped?'<button class="shop-buy equipped">✔ Equipped</button>'
      :owned?`<button class="shop-buy owned" data-shop="${kind}:${item.id}">Equip</button>`
      :`<button class="shop-buy" data-shop="${kind}:${item.id}">🪙 ${item.price}</button>`;
    return `<div class="shop-row"><div class="shop-swatch" style="background:${item.swatch}">${item.icon}</div>
      <div class="shop-meta"><b>${item.name}</b><small>${item.desc}</small></div>${btn}</div>`;
  };
  $('#theme-list').innerHTML=THEMES.map(t=>row(t,'theme')).join('');
  $('#dice-list').innerHTML=DICE_SKINS.map(d=>row(d,'dice')).join('')+
    `<div class="shop-row"><div class="shop-swatch" style="background:linear-gradient(135deg,#00e5ff,#2979ff)">🛡️</div>
      <div class="shop-meta"><b>Magic Shield</b><small>Aik dafa token marne se bachaye · your paas ${profile.magicShield}</small></div>
      <button class="shop-buy" data-magic="shield">🪙 300</button></div>
     <div class="shop-row"><div class="shop-swatch" style="background:linear-gradient(135deg,#ffd600,#ff8f00)">👑</div>
      <div class="shop-meta"><b>VIP Membership</b><small>${profile.vip?'VIP active hai — daily double bonus!':'Daily ka bonus double + sunehra naam'}</small></div>
      <button class="shop-buy ${profile.vip?'equipped':''}" data-magic="vip">${profile.vip?'✔ VIP':'🪙 5000'}</button></div>
     <div class="shop-row"><div class="shop-swatch" style="background:linear-gradient(135deg,#ffd600,#ff2e63)">🎲</div>
      <div class="shop-meta"><b>Magic Dice 6</b><small>Agla dice pakka 6 (offline) · your paas ${profile.magicDice}</small></div>
      <button class="shop-buy" data-magic="dice">🪙 500</button></div>`;
  const TOKENS=TOKEN_SKINS;
  const BUBBLES=BUBBLE_SKINS; const FRAMES=FRAME_SKINS;
  const skinRow=(item,kind)=>{
    const owned=(kind==='token'?profile.ownedTokens:kind==='bubble'?profile.ownedBubbles:profile.ownedFrames).includes(item.id);
    const equipped=(kind==='token'?profile.tokenSkin:kind==='bubble'?profile.bubble:profile.frame)===item.id;
    const btn=equipped?'<button class="shop-buy equipped">✔ Equipped</button>'
      :owned?`<button class="shop-buy owned" data-skin="${kind}:${item.id}">Equip</button>`
      :`<button class="shop-buy" data-skin="${kind}:${item.id}">🪙 ${item.price}</button>`;
    return `<div class="shop-row"><div class="shop-swatch" style="background:${item.gradient||'#eef3fa'}">${item.icon}</div>
      <div class="shop-meta"><b>${item.name}</b><small>${kind==='token'?'Your token par nishan':kind==='bubble'?'Chat ka rang':'Profile photo ka frame'}</small></div>${btn}</div>`;
  };
  $('#token-list').innerHTML=TOKENS.map(t=>skinRow(t,'token')).join('');
  $('#bubble-list').innerHTML=BUBBLES.map(t=>skinRow(t,'bubble')).join('');
  $('#frame-list').innerHTML=FRAMES.map(t=>skinRow(t,'frame')).join('');
  /* v5.16 3D models: default icon gotiyan + 10 purchasable models */
  const modelRow=(m)=>{
    if(!m){ /* default */
      const eq=!equippedModel();
      return `<div class="shop-row model-row"><div class="shop-swatch model-swatch icon-grid"><img src="assets/token-mauve.webp"><img src="assets/token-matcha.webp"><img src="assets/token-lavender.webp"><img src="assets/token-butter.webp"></div>
        <div class="shop-meta"><b>Icon Gotiyan (Default)</b><small>Har khane ki apni icon goti</small></div>
        ${eq?'<button class="shop-buy equipped">✔ Equipped</button>':'<button class="shop-buy owned" data-model="default">Equip</button>'}</div>`;
    }
    const owned=(profile.ownedModels||[]).includes(m.id);
    const eq=profile.equippedModel===m.id&&owned;
    const btn=eq?`<button class="shop-buy equipped" data-model="unequip">✔ Equipped · Unequip</button>`
      :owned?`<button class="shop-buy owned" data-model="${m.id}">Equip</button>`
      :`<button class="shop-buy" data-model="${m.id}">🪙 ${m.price}</button>`;
    return `<div class="shop-row model-row"><div class="shop-swatch model-swatch"><img src="${m.img}" alt="${m.name}"></div>
      <div class="shop-meta"><b>${m.icon} ${m.name}</b><small>3D model gotiyan — equip karne par tumhari gotiyan yehi hongi</small></div>${btn}</div>`;
  };
  const ml=$('#model-list');
  if(ml) ml.innerHTML=modelRow(null)+TOKEN_MODELS.map(modelRow).join('');
  $$('[data-model]').forEach(b=>b.addEventListener('click',()=>{
    const id=b.dataset.model;
    if(id==='default'||id==='unequip'){
      profile.equippedModel=null;
      toast('🌸 Default icon gotiyan lag gayin');
    }else{
      const m=TOKEN_MODELS.find(x=>x.id===id); if(!m) return;
      profile.ownedModels=profile.ownedModels||[];
      if(!profile.ownedModels.includes(id)){
        if(profile.coins<m.price){ toast('🪙 Not enough coins — pehle match win kar earn!'); beep(200,.25,'sawtooth',.1); return; }
        profile.coins-=m.price; profile.ownedModels.push(id);
        toast('🎉 '+m.icon+' '+m.name+' purchased!');
      }
      profile.equippedModel=id;
      toast(m.icon+' '+m.name+' equipped — ab tumhari gotiyan yehi hain!');
    }
    saveProfile(); refreshProfileUI(); renderShop(); if(state) render(); snd.home();
  }));
  /* v5.17 3D boards: default pastel + 10 purchasable board skins */
  const boardRow=(b)=>{
    if(!b){
      const eq=!equippedBoard();
      return `<div class="shop-row model-row"><div class="shop-swatch model-swatch icon-grid"><img src="assets/token-mauve.webp"><img src="assets/token-matcha.webp"><img src="assets/token-lavender.webp"><img src="assets/token-butter.webp"></div>
        <div class="shop-meta"><b>Pastel Board (Default)</b><small>Har khane ke rang wala asal board</small></div>
        ${eq?'<button class="shop-buy equipped">✔ Equipped</button>':'<button class="shop-buy owned" data-board="default">Equip</button>'}</div>`;
    }
    const owned=(profile.ownedBoards||[]).includes(b.id);
    const eq=profile.equippedBoard===b.id&&owned;
    const btn=eq?`<button class="shop-buy equipped" data-board="unequip">✔ Equipped · Unequip</button>`
      :owned?`<button class="shop-buy owned" data-board="${b.id}">Equip</button>`
      :`<button class="shop-buy" data-board="${b.id}">🪙 ${b.price}</button>`;
    return `<div class="shop-row model-row"><div class="shop-swatch model-swatch board-swatch"><img src="${b.img}" alt="${b.name}"></div>
      <div class="shop-meta"><b>${b.icon} ${b.name}</b><small>3D board — equip karne par game mein yehi board dikhega</small></div>${btn}</div>`;
  };
  const bl=$('#board-list');
  if(bl) bl.innerHTML=boardRow(null)+BOARD_SKINS.map(boardRow).join('');
  $$('[data-board]').forEach(b=>b.addEventListener('click',()=>{
    const id=b.dataset.board;
    if(id==='default'||id==='unequip'){
      profile.equippedBoard=null;
      toast('🌸 Default pastel board lag gaya');
    }else{
      const bs=BOARD_SKINS.find(x=>x.id===id); if(!bs) return;
      profile.ownedBoards=profile.ownedBoards||[];
      if(!profile.ownedBoards.includes(id)){
        if(profile.coins<bs.price){ toast('🪙 Not enough coins — pehle match win kar earn!'); beep(200,.25,'sawtooth',.1); return; }
        profile.coins-=bs.price; profile.ownedBoards.push(id);
        toast('🎉 '+bs.icon+' '+bs.name+' board purchased!');
      }
      profile.equippedBoard=id;
      toast(bs.icon+' '+bs.name+' board equipped — game mein yehi board dikhega!');
    }
    saveProfile(); applyBoardSkin(); refreshProfileUI(); renderShop(); snd.home();
  }));
  $$('[data-skin]').forEach(b=>b.addEventListener('click',()=>{
    const [kind,id]=b.dataset.skin.split(':');
    const item=(kind==='token'?TOKENS:kind==='bubble'?BUBBLES:FRAMES).find(x=>x.id===id);
    const ownedList=kind==='token'?profile.ownedTokens:kind==='bubble'?profile.ownedBubbles:profile.ownedFrames;
    if(!ownedList.includes(id)){
      if(profile.coins<item.price){ toast('🪙 Not enough coins'); return; }
      profile.coins-=item.price; ownedList.push(id); toast('🎉 '+item.name+' purchased!');
    }
    if(kind==='token') profile.tokenSkin=id; else if(kind==='bubble') profile.bubble=id; else profile.frame=id;
    applyLook();
    saveProfile(); refreshProfileUI(); renderShop(); snd.home();
  }));
  $$('[data-magic]').forEach(b=>b.addEventListener('click',()=>{
    const kind=b.dataset.magic, price=kind==='shield'?300:kind==='vip'?5000:500;
    if(kind==='vip'&&profile.vip) return;
    if(profile.coins<price){ toast('🪙 Not enough coins'); return; }
    profile.coins-=price;
    if(kind==='shield') profile.magicShield++; else if(kind==='vip') profile.vip=true; else profile.magicDice++;
    saveProfile(); refreshProfileUI(); renderShop(); snd.home();
    toast(kind==='shield'?'🛡️ Shield mil gaya!':kind==='vip'?'👑 VIP ban gaye! Daily double bonus milega':'🎲 Magic Dice mil gaya!');
  }));
  $$('[data-shop]').forEach(b=>b.addEventListener('click',()=>{
    const [kind,id]=b.dataset.shop.split(':');
    const item=(kind==='theme'?THEMES:DICE_SKINS).find(x=>x.id===id);
    const ownedList=kind==='theme'?profile.ownedThemes:profile.ownedDice;
    if(!ownedList.includes(id)){
      if(profile.coins<item.price){ toast('🪙 Not enough coins — pehle match win kar earn!'); beep(200,.25,'sawtooth',.1); return; }
      profile.coins-=item.price; ownedList.push(id);
      toast('🎉 '+item.name+' purchased!');
      snd.home();
    } else snd.click();
    if(kind==='theme') profile.theme=id; else profile.diceSkin=id;
    saveProfile(); applyLook(); refreshProfileUI(); renderShop();
  }));
}

/* ---------- board build ---------- */
function buildBoard(){
  const board=$('#board'); board.innerHTML='';
  const trackIdx={}; L.TRACK.forEach((c,i)=>trackIdx[c[0]+','+c[1]]=i);
  const homeMap={}; L.HOME.forEach((cells,ci)=>cells.slice(0,5).forEach(c=>homeMap[c[0]+','+c[1]]=ci));
  const starts={0:0,13:1,26:2,39:3};
  /* v5.17 safe khane: 4 star bhi rang ke mutabiq icon wale
     (8 Mauve 🌸, 21 Matcha 🍀, 34 Butter 🦋, 47 Lavender 🪻) */
  const stars={8:0,21:1,34:2,47:3};
  for(let y=0;y<15;y++) for(let x=0;x<15;x++){
    const d=document.createElement('div'); d.className='cell';
    const key=x+','+y;
    if(x>=6&&x<=8&&y>=6&&y<=8){ d.style.background='transparent'; d.style.border='none'; }
    else if(key in homeMap){ d.classList.add('home-'+L.COLORS[homeMap[key]].key); }
    else if(key in trackIdx){
      const i=trackIdx[key]; d.classList.add('track');
      /* v5.17: 8 safe khanon (4 start + 4 star) par gotiyon wala
         icon, har aik apne rang ke mutabiq saaf dikhe */
      if(i in starts){
        const c=L.COLORS[starts[i]];
        d.classList.add('start-'+c.key,'safe-cell','safe-start','safe-'+c.key);
        d.title='Safe · '+c.name+' '+c.icon;
        d.innerHTML=iconImg(starts[i],'safe-icon-img')+'<span class="safe-star-badge">★</span>';
      }
      else if(i in stars){
        const c=L.COLORS[stars[i]];
        d.classList.add('safe-cell','safe-star','safe-'+c.key);
        d.title='Safe · '+c.name+' '+c.icon;
        d.innerHTML=iconImg(stars[i],'safe-icon-img')+'<span class="safe-star-badge">★</span>';
      }
    }
    else if(x<6&&y<6) d.classList.add('yard-pink');
    else if(x>8&&y<6) d.classList.add('yard-green');
    else if(x>8&&y>8) d.classList.add('yard-yellow');
    else if(x<6&&y>8) d.classList.add('yard-cyan');
    board.appendChild(d);
  }
  // center
  const center=document.createElement('div'); center.className='board-center';
  center.style.cssText='position:absolute;left:40%;top:40%;width:20%;height:20%;z-index:2;'+
    'background:conic-gradient(from 45deg,#ecc95e 0 25%,#a988e0 0 50%,#e58bb5 0 75%,#97bd6d 0);'+
    'display:flex;align-items:center;justify-content:center;font-size:clamp(14px,4vw,24px);color:#fff;'+
    'text-shadow:0 0 8px #000;border:2px solid rgba(255,255,255,.5)';
  center.textContent='🏆'; board.appendChild(center);
  // yard boxes + slots
  const yardPos=[[4,4],[64,4],[64,64],[4,64]];
  yardPos.forEach((p,ci)=>{
    const box=document.createElement('div'); box.className='yard-box yard-box-'+L.COLORS[ci].key;
    box.style.left=p[0]+'%'; box.style.top=p[1]+'%'; box.style.width='32%'; box.style.height='32%';
    box.style.borderColor=L.COLORS[ci].hex; box.innerHTML=iconImg(ci,'yard-icon-img'); board.appendChild(box);
    L.BASE[ci].forEach(b=>{
      const slot=document.createElement('div'); slot.className='yard-slot yard-slot-'+L.COLORS[ci].key; slot.innerHTML='<span class="yard-slot-star">★</span>';
      slot.style.left=((b[0]+0.5)/15*100)+'%'; slot.style.top=((b[1]+0.5)/15*100)+'%';
      slot.style.width='5.8%'; slot.style.aspectRatio='1'; slot.style.borderColor=L.COLORS[ci].hex;
      board.appendChild(slot);
    });
  });
}

/* ---------- rendering ---------- */
function isMyTurn(){
  if(!state || state.phase==='over') return false;
  const cur=state.players[state.turn];
  if(mode==='online') return state.turn===room.myIdx;
  return cur.type==='human';
}
/* v5.0 rich board image ke cells par token mapping (picture ke asal cell centers) */
const BOARD_X=[9.2,14.8,20.4,26,31.6,37.2,43.3,50,56.7,62.8,68.4,74,79.6,85.2,90.8];
const BOARD_Y=[8.2,13.9,19.5,25.1,30.7,36.3,43.5,50,56.5,63.7,69.3,74.9,80.5,86.1,91.8];
function boardAxis(centers,v){
  const lo=Math.max(0,Math.min(14,Math.floor(v))), hi=Math.min(14,lo+1), f=Math.max(0,Math.min(1,v-lo));
  return centers[lo]+(centers[hi]-centers[lo])*f;
}
function movableTokens(){
  if(!state || state.phase!=='move' || animating || !isMyTurn()) return [];
  return L.legalMoves(state,state.turn,state.dice);
}
function render(overrides){
  if(!state) return;
  // players bar
  const bar=$('#players-bar'); bar.innerHTML='';
  const CLASSIC=['#c97b9c','#7fa653','#dfb84a','#9b7ed9']; /* v5.6 pastel */
  const FACES=['','⚀','⚁','⚂','⚃','⚄','⚅'];
  state.players.forEach((p,i)=>{
    const chip=document.createElement('div');
    const isTurn=state.turn===i&&state.phase!=='over';
    chip.className='pchip'+(isTurn?' turn':'');
    const home=p.tokens.filter(t=>t===56).length;
    const col=CLASSIC[p.color]||L.COLORS[p.color].hex;
    const av=iconImg(p.color,'pavatar-img');
    const face=(isTurn&&state.dice)?FACES[state.dice]:'⚄';
    chip.innerHTML=`<span class="pavatar" style="background:${col}">${av}</span>
      <span class="pmeta"><span class="nm"><span class="color-icon" title="${L.COLORS[p.color].name}">${iconImg(p.color,'color-icon-img')}</span> ${escapeHtml(p.name)}${state.team?' · Team '+(i%2+1):''}</span><small>${'🏠'.repeat(home)||'&nbsp;'}</small></span>
      <span class="mini-dice${isTurn?' live':''}" title="Dice" style="background:linear-gradient(145deg,${col},${col}cc);${p.color===2?'color:#4a2c00;':''}">${face}</span>`;
    const md=chip.querySelector('.mini-dice');
    if(isTurn&&isMyTurn()&&state.phase==='roll'){ md.style.cursor='pointer'; md.addEventListener('click',()=>doRoll()); }
    bar.appendChild(chip);
  });
  // tokens
  const wrap=$('#tokens'); wrap.innerHTML='';
  const movable=movableTokens();
  const groups={};
  const items=[];
  state.players.forEach((p,pi)=>{
    p.tokens.forEach((pos,ti)=>{
      const usePos = overrides && overrides[pi+'_'+ti]!==undefined ? overrides[pi+'_'+ti] : pos;
      const xy=L.tokenXY(p.color,ti,usePos);
      const key=xy[0]+','+xy[1];
      groups[key]=(groups[key]||0)+1;
      items.push({p,pi,ti,xy,key,idxInGroup:groups[key]-1});
    });
  });
  items.forEach(it=>{
    const n=groups[it.key];
    const off=n>1 ? (it.idxInGroup-(n-1)/2)*1.7 : 0;
    const el=document.createElement('div');
    el.className='token token-c'+it.p.color+(it.pi===state.turn&&movable.includes(it.ti)?' movable':'');
    if(profile && it.pi===myPlayerIndex()){
      const ts=TOKEN_SKINS.find(t=>t.id===profile.tokenSkin); el.dataset.icon=ts&&ts.id!=='classic'?ts.icon:'';
      /* v5.16 equipped 3D model: meri saari gotiyan wahi model
         (online mein bhi sirf meri gotiyan; baqion ki default) */
      const em=equippedModel();
      if(em){ el.classList.add('token-model'); el.style.backgroundImage=`url('${em.img}')`; el.dataset.icon=''; }
    }
    el.dataset.pi=it.pi; el.dataset.ti=it.ti;
    el.style.left=((it.xy[0]+0.5)/15*100+off)+'%';
    el.style.top=((it.xy[1]+0.5)/15*100+(n>1?off*0.6:0))+'%';
    if(n>1) el.style.width='4.3%';
    if(it.pi===state.turn&&movable.includes(it.ti)){
      el.addEventListener('click',()=>moveToken(it.ti));
    }
    wrap.appendChild(el);
  });
  // dice + roll button
  showDice(state.dice);
  $('#shield-count').textContent=profile?profile.magicShield:0;
  $('#magic-count').textContent=profile?profile.magicDice:0;
  $('#btn-shield').disabled=!(profile&&profile.magicShield>0&&isMyTurn()&&!(state.shields&&state.shields[myPlayerIndex()]));
  $('#btn-magic-dice').disabled=!(profile&&profile.magicDice>0&&isMyTurn()&&state.phase==='roll'&&mode!=='online');
  const btn=$('#btn-roll');
  btn.disabled = !(state.phase==='roll' && isMyTurn() && !animating);
  btn.textContent = state.phase==='move' && isMyTurn() ? '👆 GOTI CHUNO' : '🎲 ROLL DICE';
}
function escapeHtml(s){ return String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c])); }
function setMsg(m){ $('#turn-msg').textContent=m; }
function turnMsg(){
  if(!state) return;
  if(state.phase==='over'){ setMsg('🏆 '+state.players[state.winner].name+' won!'); return; }
  const cur=state.players[state.turn];
  if(mode==='online' && state.turn!==room.myIdx) setMsg('⏳ '+cur.name+"'s turn…");
  else if(cur.type==='ai') setMsg('🤖 '+cur.name+' soch raha hai…');
  else if(state.phase==='move') setMsg(cur.name+': '+state.dice+' aya — chamakti token dabao 👆');
  else setMsg(cur.name+' ki turn — dice ghumao 🎲');
}
const PIPS={1:[5],2:[1,9],3:[1,5,9],4:[1,3,7,9],5:[1,3,5,7,9],6:[1,3,4,6,7,9]};
function showDice(n){
  const pips=$('#dice .pips');
  if(!pips.children.length){ for(let i=0;i<9;i++){ const d=document.createElement('div'); d.className='pip'; pips.appendChild(d);} }
  [...pips.children].forEach((d,i)=>d.classList.toggle('on', !!n && PIPS[n].includes(i+1)));
}

/* ---------- game flow ---------- */
function chargeEntry(){
  if(entryPaid){ gameCounted=false; $('#chat-messages').innerHTML=''; chatSeen=0; return; }
  entryPaid=true; gameCounted=false;
  $('#chat-messages').innerHTML=''; chatSeen=0;
  if(mode==='pass'){ toast('👨‍👩‍👧‍👦 Friendson wala match — entry free, win par +100 bonus'); return; }
  const stake=mode==='online'?100:setupStake;
  if(profile.coins>=stake) addCoins(-stake,'match entry 🥉🥈🥇');
  else toast('🪙 Not enough coins — ye match free khel lo, win par coins milenge');
}
function startGame(defs, gameMode, quick, team){
  mode=gameMode; lastDefs=defs;
  entryPaid=tournamentRound>0; // tournament ki entry aik hi dafa
  state=L.newGame(defs,{tokensPerPlayer:quick?2:4,team:!!team,rule:setupRule});
  if(team) setTimeout(()=>toast('🤝 Team 2v2 — samne wala tumhara partner hai, us ki token nahi maregi!'),400);
  chargeEntry();
  if(quick) setTimeout(()=>toast('⚡ Quick Mode — sirf 2 tokens, fast match!'),400);
  $('#win-overlay').classList.add('hidden');
  show('#screen-game');
  render(); turnMsg();
  scheduleAI();
}
function scheduleAI(){
  clearTimeout(aiTimer);
  if(!state || state.phase==='over' || animating) return;
  const cur=state.players[state.turn];
  if(cur.type!=='ai') return;
  aiTimer=setTimeout(()=>{
    if(state.phase==='roll') doRoll();
    else if(state.phase==='move'){
      const moves=L.legalMoves(state,state.turn,state.dice);
      if(moves.length){
        let choice;
        if(aiDifficulty==='easy') choice=moves[Math.floor(Math.random()*moves.length)];
        else if(aiDifficulty==='normal' && Math.random()<0.3) choice=moves[Math.floor(Math.random()*moves.length)];
        else choice=L.aiChoose(state,moves);
        moveToken(choice);
      }
    }
  }, 850);
}
async function doRoll(){
  if(animating || !state || state.phase!=='roll') return;
  let serverDice=null;
  if(mode==='online' && room){
    try{ const r=await api('/api/roll','POST',{code:room.code,playerId:room.playerId}); serverDice=r.dice; }
    catch(e){ /* server na mile to local dice, game ruke nahi */ }
  }
  animating=true; render();
  const diceEl=$('#dice'); diceEl.classList.remove('rolling'); void diceEl.offsetWidth; diceEl.classList.add('rolling');
  snd.roll();
  let ticks=0;
  const iv=setInterval(()=>{ showDice(1+Math.floor(Math.random()*6)); if(++ticks>=6) clearInterval(iv); },70);
  setTimeout(()=>{
    animating=false;
    const curName=state.players[state.turn].name;
    const forced=nextMagicSix?6:(serverDice||undefined); nextMagicSix=false;
    const res=L.rollDice(state,forced);
    showDice(res.dice);
    if(res.forfeit){ setMsg('🚫 '+curName+' ke teen 6! Turn zabt.'); beep(200,.3,'sawtooth',.1); }
    else if(res.noMove){ setMsg(curName+' ko '+res.dice+' aya — koi chaal nahi 😅'); }
    else { turnMsg(); if(res.dice===6) snd.six(); }
    render(); pushOnline(); saveResume(); startTurnTimer();
    if(res.forfeit||res.noMove){ setTimeout(()=>{ turnMsg(); scheduleAI(); },1100); }
    else scheduleAI();
  },470);
}
function moveToken(ti){
  if(animating || !state || state.phase!=='move') return;
  const pi=state.turn, p=state.players[pi];
  const from=p.tokens[ti], dice=state.dice;
  const to=from<0?0:from+dice;
  animating=true; render();
  // step-by-step animation
  const path=[];
  if(from<0) path.push(0);
  else for(let s=from+1;s<=to;s++) path.push(s);
  let i=0;
  const stepFn=()=>{
    if(i<path.length){
      render({[pi+'_'+ti]:path[i]});
      const hopEl=document.querySelectorAll('#tokens .token');
      hopEl.forEach(el=>{ if(el.dataset.pi==pi && el.dataset.ti==ti) el.classList.add('hop'); });
      snd.step(); i++;
      setTimeout(stepFn, from<0?260:175);
      return;
    }
    const res=L.applyMove(state,ti);
    animating=false;
    render(); pushOnline();
    if(pi===myPlayerIndex() && mode!=='pass'){
      if(res.captured.length){ profile.captures+=res.captured.length; addCoins(10*res.captured.length,'token mari ⚔️'); missionProgress('capture',res.captured.length); }
      if(res.finished){ profile.tokensHome++; addCoins(20,'token home 🏠'); }
      saveProfile();
    } else if(pi===myPlayerIndex()){
      if(res.captured.length) profile.captures+=res.captured.length;
      if(res.finished) profile.tokensHome++;
      saveProfile();
    }
    if(res.arrowJump){ snd.out(); setMsg('➡️ '+p.name+' ko Arrow jump mila, +6!'); }
    else if(res.shieldUsed){ snd.home(); setMsg('🛡️ Shield ne token bacha li!'); }
    else if(res.captured.length){ snd.capture(); setMsg('⚔️ '+p.name+' ne token maar di! Extra turn 🔁'); }
    else if(res.finished && !res.won){ snd.home(); setMsg('🏠 '+p.name+' ki token home! Extra turn 🔁'); }
    else if(from<0){ snd.out(); setMsg('🚀 '+p.name+' ki token bahar! Extra turn 🔁'); }
    else if(res.extraTurn){ setMsg('🎲 '+p.name+' ko 6 aya — extra turn 🔁'); }
    else turnMsg();
    saveResume(); startTurnTimer();
    if(res.won){ showWin(); return; }
    setTimeout(()=>{ turnMsg(); scheduleAI(); }, res.captured.length||res.finished?1200:350);
  };
  stepFn();
}
function showWin(){
  const w=state.players[state.winner];
  const teamWin = state.team && state.winningTeam!==null && state.winningTeam!==undefined;
  if(!gameCounted){
    gameCounted=true;
    profile.games++;
    const iWon = teamWin ? (myPlayerIndex()%2===state.winningTeam) : state.winner===myPlayerIndex();
    if(iWon){
      profile.wins++;
      addCoins(mode==='pass'?100:Math.round((mode==='online'?100:setupStake)*2.5),'match wina 🏆');
    } else {
      saveProfile(); refreshProfileUI();
      toast('😅 Haar gaye — agli dafa badla! Coins: 🪙'+profile.coins);
    }
    const leagueBefore=leagueOf().id;
    profile.leaguePoints=(profile.leaguePoints||0)+L.leaguePointsForResult(iWon);
    saveProfile(); refreshProfileUI();
    if(leagueOf().id!==leagueBefore)
      setTimeout(()=>toast('🎉 League promotion! Ab tum '+leagueOf().icon+' '+leagueOf().name+' League mein ho!'),1200);
    recordResult();
    checkBadges();
    missionProgress('play',1);
    if(iWon) missionProgress('win',1);
    clearResume(); stopTurnTimer();
    syncGlobalLeaderboard();
    if(tournamentRound>0){
      if(iWon && tournamentRound<3){
        tournamentRound++;
        setTimeout(()=>toast('🏟️ Tournament Round '+tournamentRound+' — agla match start karo!'),600);
      } else if(iWon && tournamentRound===3){
        tournamentRound=0; profile.tournamentWon=true; saveProfile(); checkBadges(); addCoins(1500,'TOURNAMENT CHAMPION 🏆');
      } else if(!iWon){
        tournamentRound=0; toast('🏟️ Tournament finished — agli dafa phir koshish!');
      }
    }
  }
  $('#win-name').textContent = teamWin
    ? '🏆 Team '+(state.winningTeam+1)+' Win Gayi!'
    : '🏆 '+w.name+' Win Gaya!';
  $('#win-name').style.color=L.COLORS[w.color].hex;
  const iWonFinal = teamWin ? (myPlayerIndex()%2===state.winningTeam) : state.winner===myPlayerIndex();
  $('#win-sub').textContent = iWonFinal ? 'Congratulations champion! 🎉' : 'Agli dafa badla lena! 💪';
  $('#win-overlay').classList.remove('hidden');
  snd.win();
  const conf=$('#confetti'); conf.innerHTML='';
  const cols=['#ff2e63','#ffd600','#00e676','#00e5ff','#b388ff'];
  const confettiCount = document.body.classList.contains('low-end') ? 24 : 70;
  for(let i=0;i<confettiCount;i++){
    const d=document.createElement('div'); d.className='confetti-piece';
    d.style.left=Math.random()*100+'%';
    d.style.background=cols[i%cols.length];
    d.style.animationDuration=(2.2+Math.random()*2)+'s';
    d.style.animationDelay=(Math.random()*0.8)+'s';
    conf.appendChild(d);
  }
}

/* ---------- offline setup ---------- */
function openSetup(gameMode){
  mode=gameMode;
  $('#difficulty-wrap').style.display = gameMode==='ai' ? '' : 'none';
  $('#setup-title').textContent = gameMode==='ai' ? '🤖 Play vs Computer' : '👨‍👩‍👧‍👦 Friendson with';
  renderNameFields();
  show('#screen-setup');
}
function renderNameFields(){
  const wrap=$('#name-fields'); wrap.innerHTML='';
  const cols=colorsFor(setupCount);
  const saved=localStorage.getItem('ludo-name')||'Farhan';
  cols.forEach((c,i)=>{
    const row=document.createElement('div'); row.className='name-row';
    const isAI = mode==='ai' && i>0;
    row.innerHTML=`<span class="dot color-dot" title="${L.COLORS[c].name}" style="background:${L.COLORS[c].hex}">${L.COLORS[c].icon}</span>`+
      (isAI
        ? `<input class="inp" value="Computer ${i}" disabled>`
        : `<input class="inp" id="name-${i}" maxlength="14" value="${escapeHtml(i===0?saved:'Player '+(i+1))}">`);
    wrap.appendChild(row);
  });
}
$('#seg-count').addEventListener('click',e=>{
  const b=e.target.closest('button'); if(!b) return;
  setupCount=+b.dataset.n;
  $$('#seg-count button').forEach(x=>x.classList.toggle('on',x===b));
  snd.click(); renderNameFields();
});
$('#btn-start-offline').addEventListener('click',()=>{
  if(setupTeam && setupCount!==4){ setupCount=4; renderNameFields(); toast('🤝 Team mode mein 4 players hote hain — naam check kar lo'); return; }
  const cols=colorsFor(setupCount);
  const defs=cols.map((c,i)=>{
    const isAI=mode==='ai'&&i>0;
    const name=isAI?('Computer '+i):($('#name-'+i).value.trim()||('Player '+(i+1)));
    if(i===0) localStorage.setItem('ludo-name',name);
    return {color:c,name,type:isAI?'ai':'human'};
  });
  snd.click(); startGame(defs,mode,setupQuick,setupTeam);
});
$('#seg-mode').addEventListener('click',e=>{
  const b=e.target.closest('button'); if(!b) return;
  setupQuick=b.dataset.mode==='quick';
  setupTeam=b.dataset.mode==='team';
  if(setupTeam){ setupCount=4; $$('#seg-count button').forEach(x=>x.classList.toggle('on',+x.dataset.n===4)); renderNameFields(); }
  $$('#seg-mode button').forEach(x=>x.classList.toggle('on',x===b));
  snd.click();
});
$('#seg-online-mode').addEventListener('click',e=>{
  const b=e.target.closest('button'); if(!b) return;
  onlineQuick=b.dataset.mode==='quick';
  onlineTeam=b.dataset.mode==='team';
  $$('#seg-online-mode button').forEach(x=>x.classList.toggle('on',x===b));
  snd.click();
});

/* ---------- online ---------- */
function serverBase(){
  if(location.protocol.startsWith('http')) return '';
  let s=localStorage.getItem('ludo-server')||'https://samreen-ludo.onrender.com';
  if(false){
    s=s.replace(/\/$/,'');
    if(s && s!=='https:') localStorage.setItem('ludo-server',s);
  }
  return s;
}
async function api(path,method='GET',body){
  const base=serverBase();
  if(base===null || (base==='' && !location.protocol.startsWith('http'))) throw new Error('Server link nahi mila');
  const r=await fetch(base+path,{method,headers:{'Content-Type':'application/json'},
    body:body?JSON.stringify(body):undefined});
  const data=await r.json().catch(()=>({}));
  if(!r.ok) throw new Error(data.error||'Server error');
  return data;
}
function onlineName(){
  const n=$('#online-name').value.trim()||localStorage.getItem('ludo-name')||'Farhan';
  localStorage.setItem('ludo-name',n); return n;
}
async function createRoom(){
  try{
    const data=await api('/api/create','POST',{name:onlineName(),password:$('#room-password').value.trim()});
    room={code:data.code,playerId:data.playerId,isHost:true,myIdx:0};
    enterLobby();
  }catch(e){ toast('❌ '+e.message+' — server chal raha hai?'); }
}
async function joinRoom(){
  const code=$('#online-code').value.trim().toUpperCase();
  if(code.length<4){ toast('Room code likho pehle'); return; }
  try{
    const data=await api('/api/join','POST',{code,name:onlineName(),password:$('#join-password').value.trim()});
    room={code:data.code,playerId:data.playerId,isHost:false,myIdx:data.index};
    enterLobby();
  }catch(e){ toast('❌ '+e.message); }
}
function enterLobby(){
  try{ localStorage.setItem('ludo-room-session',JSON.stringify(room)); }catch(e){}
  $('#online-join-card').classList.add('hidden');
  $('#online-lobby-card').classList.remove('hidden');
  $('#lobby-code').textContent=room.code;
  show('#screen-online');
  startPolling();
}
function leaveRoom(){
  stopPolling(); room=null;
  localStorage.removeItem('ludo-room-session');
  $('#online-join-card').classList.remove('hidden');
  $('#online-lobby-card').classList.add('hidden');
  show('#screen-menu');
}
function startPolling(){ stopPolling(); poll(); pollTimer=setInterval(poll,1200); }
function stopPolling(){ if(pollTimer) clearInterval(pollTimer); pollTimer=null; }
async function poll(){
  if(!room) return;
  try{
    const data=await api('/api/room?code='+room.code);
    room.myIdx=data.players.findIndex(p=>p.id===room.playerId);
    if(data.chat) applyRemoteChat(data.chat);
    if(data.started && data.state){
      if(!state || mode!=='online' || !$('#screen-game').classList.contains('active')){
        applyRemoteState(data.state,true);
        show('#screen-game');
      } else if(data.state.version>(state?state.version:-1) && !animating){
        applyRemoteState(data.state,false);
      }
    } else {
      renderLobby(data.players);
    }
  }catch(e){ /* chup chaap retry */ }
}
function renderLobby(players){
  const wrap=$('#lobby-players'); wrap.innerHTML='';
  const cols=colorsFor(Math.max(2,players.length));
  players.forEach((p,i)=>{
    const d=document.createElement('div'); d.className='lobby-player';
    d.innerHTML=`<span class="dot" style="background:${L.COLORS[cols[i]!==undefined?cols[i]:i].hex}"></span>
      ${escapeHtml(p.name)} ${p.id===room.playerId?'(tum)':''} ${i===0?'👑':''}`;
    wrap.appendChild(d);
  });
  const canStart=room.isHost && players.length>=2;
  $('#btn-start-online').classList.toggle('hidden',!canStart);
  $('#lobby-hint').textContent = players.length<2
    ? 'Friendson ka intezar hai… code bhej do: '+room.code
    : (room.isHost ? players.length+' players tayyar hain — game start karo!' : 'Host ke game start karne ka intezar hai…');
  room._players=players;
}
async function startOnline(){
  const players=room._players||[];
  if(players.length<2){ toast('Kam az kam 2 players chahiye'); return; }
  if(onlineTeam && players.length!==4){ toast('🤝 Team 2v2 for 4 players chahiye — abhi '+players.length+' hain'); return; }
  const cols=colorsFor(players.length);
  const defs=players.map((p,i)=>({id:p.id,color:cols[i],name:p.name,type:i===room.myIdx?'human':'remote'}));
  mode='online'; lastDefs=defs;
  entryPaid=false;
  state=L.newGame(defs,{tokensPerPlayer:onlineQuick?2:4,team:onlineTeam});
  chargeEntry();
  try{ await api('/api/state','POST',{code:room.code,playerId:room.playerId,state,started:true}); }
  catch(e){ toast('❌ '+e.message); return; }
  $('#win-overlay').classList.add('hidden');
  show('#screen-game'); render(); turnMsg();
}
function applyRemoteState(remote,first){
  mode='online';
  if(first && remote.phase!=='over'){ entryPaid=false; }
  state=remote;
  if(first && !(room&&room.spectator)) chargeEntry();
  state.players.forEach((p,i)=>{ p.type = (room&&room.spectator) ? 'remote' : (i===room.myIdx ? 'human' : 'remote'); });
  lastDefs=state.players.map(p=>({id:p.id,color:p.color,name:p.name,type:p.type}));
  render(); turnMsg();
  if(state.phase==='over') showWin();
}
async function pushOnline(){
  if(mode!=='online'||!room||!state) return;
  try{ await api('/api/state','POST',{code:room.code,playerId:room.playerId,state}); }catch(e){}
}

/* ---------- wiring ---------- */
$('#btn-vs-computer').addEventListener('click',()=>{openSetup('ai');snd.click();});
$('#btn-pass-play').addEventListener('click',()=>{openSetup('pass');snd.click();});
function openOnlineRoom(){
  snd.click();
  $('#online-name').value=localStorage.getItem('ludo-name')||'';
  show('#screen-online');
}
$('#btn-online').addEventListener('click',()=>{
  /* v5.7 PLAY = Classic match (4 tokens) */
  snd.click(); setupRule='normal';
  $$('#seg-rule button').forEach(x=>x.classList.toggle('on',x.dataset.rule==='normal'));
  openSetup('ai');
  const segBtn=document.querySelector('#seg-mode button[data-mode="classic"]');
  if(segBtn) segBtn.click();
});
$('#btn-how').addEventListener('click',()=>{snd.click();show('#screen-rules');});
$$('[data-back]').forEach(b=>b.addEventListener('click',()=>{snd.click();show('#screen-menu');}));
$('#btn-create-room').addEventListener('click',createRoom);
$('#btn-join-room').addEventListener('click',joinRoom);
$('#btn-start-online').addEventListener('click',startOnline);
$('#btn-leave-room').addEventListener('click',leaveRoom);
$('#btn-roll').addEventListener('click',()=>{ if(isMyTurn()&&state.phase==='roll') doRoll(); });
$('#btn-quit').addEventListener('click',()=>{
  clearTimeout(aiTimer); stopTurnTimer(); saveResume();
  if(mode==='online') leaveRoom(); else show('#screen-menu');
});
$('#btn-sound').addEventListener('click',e=>{
  soundOn=!soundOn; e.target.textContent=soundOn?'🔊':'🔇'; if(soundOn) snd.click();
});
$('#btn-rematch').addEventListener('click',async()=>{
  $('#win-overlay').classList.add('hidden');
  if(mode==='online'){
    if(!room.isHost){ toast('Host dobara game start karega'); return; }
    const oldVersion=state?state.version:0;
    const wasQuick=state&&state.quick;
    entryPaid=false;
    state=L.newGame(lastDefs,{tokensPerPlayer:wasQuick?2:4,team:!!(state&&state.team)}); state.version=oldVersion+1;
    chargeEntry();
    render(); turnMsg(); pushOnline();
  } else if(lastDefs){
    startGame(lastDefs,mode,state&&state.quick,state&&state.team);
  }
});
$('#btn-win-menu').addEventListener('click',()=>{
  $('#win-overlay').classList.add('hidden');
  if(mode==='online') leaveRoom(); else show('#screen-menu');
});


/* ---------- turn timer (30s, pass-and-play mein band) ---------- */
let turnTimer=null, turnDeadline=0;
function stopTurnTimer(){ if(turnTimer) clearInterval(turnTimer); turnTimer=null; $('#timer-wrap').classList.add('hidden'); }
function startTurnTimer(){
  stopTurnTimer();
  if(!state || state.phase==='over' || mode==='pass' || !isMyTurn()) return;
  if(profile.settings && profile.settings.timer===false) return;
  turnDeadline=Date.now()+30000;
  $('#timer-wrap').classList.remove('hidden');
  turnTimer=setInterval(()=>{
    const left=turnDeadline-Date.now();
    $('#timer-bar').style.width=Math.max(0,left/300)+'%';
    if(left<=0){
      stopTurnTimer();
      if(!state || animating) return;
      toast('⏰ Time finished — chaal khud chal di');
      if(state.phase==='roll' && isMyTurn()) doRoll();
      else if(state.phase==='move' && isMyTurn()){
        const mv=L.legalMoves(state,state.turn,state.dice);
        if(mv.length) moveToken(mv[0]);
      }
    }
  },250);
}

/* ---------- save / resume (offline) ---------- */
function saveResume(){
  if(mode==='online' || !state || state.phase==='over') return;
  try{ localStorage.setItem('ludo-resume',JSON.stringify({mode,defs:lastDefs,state,quick:!!state.quick,diff:aiDifficulty})); }catch(e){}
  refreshResumeBtn();
}
function clearResume(){ localStorage.removeItem('ludo-resume'); refreshResumeBtn(); }
function refreshResumeBtn(){
  const has=!!localStorage.getItem('ludo-resume');
  $('#btn-resume').classList.toggle('hidden',!has);
}

/* ---------- missions + lucky spin ---------- */
const MISSIONS=[
  {id:'capture',icon:'⚔️',text:'Today 3 tokens maro',target:3,reward:300},
  {id:'win',icon:'🏆',text:'Today 1 match win',target:1,reward:250},
  {id:'play',icon:'🎲',text:'Today 2 match play',target:2,reward:150}
];
function missionState(){
  const today=new Date().toDateString();
  let m=null;
  try{ m=JSON.parse(localStorage.getItem('ludo-missions')||'null'); }catch(e){}
  if(!m || m.day!==today) m={day:today,progress:{},claimed:{}};
  return m;
}
function missionProgress(id,n){
  const m=missionState();
  m.progress[id]=(m.progress[id]||0)+n;
  localStorage.setItem('ludo-missions',JSON.stringify(m));
}
function renderRewards(){
  $('#rewards-coins').textContent=profile.coins;
  const m=missionState();
  $('#mission-list').innerHTML=MISSIONS.map(mi=>{
    const prog=Math.min(mi.target,m.progress[mi.id]||0);
    const done=prog>=mi.target, claimed=m.claimed[mi.id];
    const btn=claimed?'<button class="shop-buy equipped">✔ Claimed</button>'
      :done?`<button class="shop-buy" data-mission="${mi.id}">🪙 ${mi.reward} lo</button>`
      :`<button class="shop-buy owned" disabled>🪙 ${mi.reward}</button>`;
    return `<div class="mission-row"><span style="font-size:28px">${mi.icon}</span>
      <div class="m-meta"><b>${mi.text}</b><small>${prog}/${mi.target} ho gaya</small>
      <div class="m-progress"><i style="width:${prog/mi.target*100}%"></i></div></div>${btn}</div>`;
  }).join('');
  $$('[data-mission]').forEach(b=>b.addEventListener('click',()=>{
    const mi=MISSIONS.find(x=>x.id===b.dataset.mission);
    const mm=missionState();
    if(mm.claimed[mi.id]) return;
    mm.claimed[mi.id]=true;
    localStorage.setItem('ludo-missions',JSON.stringify(mm));
    addCoins(mi.reward,'mission poora 🎯'); snd.home(); renderRewards();
  }));
  renderBadges(); renderStreak();
  const today=new Date().toDateString();
  const spun=localStorage.getItem('ludo-spin-day')===today;
  $('#btn-spin').disabled=spun;
  $('#btn-spin').style.opacity=spun?.45:1;
  $('#spin-hint').textContent=spun?'Today ka spin ho gaya — kal phir ana 🎡':'50 se 1000 coins tak win sakte ho!';
}
const SPIN_PRIZES=[50,200,100,500,75,1000,150,300];
let spinAngle=0;
function doSpin(){
  const today=new Date().toDateString();
  if(localStorage.getItem('ludo-spin-day')===today){ toast('🎡 Today ka spin ho gaya'); return; }
  localStorage.setItem('ludo-spin-day',today);
  const idx=Math.floor(Math.random()*SPIN_PRIZES.length);
  spinAngle+=1440+(360-idx*45-22);
  $('#spin-wheel').style.transform='rotate('+spinAngle+'deg)';
  snd.roll(); vibrate(60);
  setTimeout(()=>{ addCoins(SPIN_PRIZES[idx],'lucky spin 🎡'); snd.home(); renderRewards(); },3300);
  renderRewards();
}

/* ---------- random match + whatsapp invite + global leaderboard ---------- */
async function randomMatch(){
  try{
    toast('🎯 Player dhund raha hun…');
    const data=await api('/api/quickmatch','POST',{name:profile.name});
    room={code:data.code,playerId:data.playerId,isHost:data.index===0,myIdx:data.index};
    enterLobby();
    $('#lobby-hint').textContent=data.matched?'Player mil gaya! Host game start karega…':'Dusre player ka intezar hai…';
  }catch(e){ toast('❌ '+e.message+' — online server lagna baqi hai'); }
}
async function syncGlobalLeaderboard(){
  if(!location.protocol.startsWith('http') && !localStorage.getItem('ludo-server')) return;
  try{ await api('/api/leaderboard','POST',{name:profile.name,wins:profile.wins,coins:profile.coins,avatar:profile.avatar}); }catch(e){}
}

/* ---------- tournament (computer against 3 rounds) ---------- */
function startTournament(){
  if(profile.coins<300){ toast('🪙 Tournament entry 300 coins hai — pehle earn!'); return; }
  addCoins(-300,'tournament entry 🏟️');
  tournamentRound=1;
  toast('🏟️ Tournament Round 1 — win aur agay barho! Champion ko 🪙1500');
  const defs=[{color:0,name:profile.name,type:'human'},{color:2,name:'Computer 1',type:'ai'}];
  aiDifficulty='hard';
  entryPaid=true; // entry tournament wali hi hai, match wali nahi kategi
  mode='ai'; lastDefs=defs;
  state=L.newGame(defs,{tokensPerPlayer:2});
  gameCounted=false; $('#chat-messages').innerHTML='';
  $('#win-overlay').classList.add('hidden');
  show('#screen-game'); render(); turnMsg(); scheduleAI(); startTurnTimer();
}


/* ---------- friends / badges / streak / photo / share / urdu ---------- */
function loadFriends(){ try{ return JSON.parse(localStorage.getItem('ludo-friends')||'[]'); }catch(e){ return []; } }
function saveFriends(f){ localStorage.setItem('ludo-friends',JSON.stringify(f)); }
function renderFriends(){
  const friends=loadFriends();
  $('#friend-list').innerHTML = friends.length ? friends.map((f,i)=>
    `<div class="lb-row"><span class="avatar" style="width:42px;height:42px;font-size:22px">${escapeHtml(f.avatar||'🎲')}</span>
      <span>${escapeHtml(f.name)}<br><small style="color:#b9b3e6">Gift mile: 🪙${f.gifted||0}</small></span>
      <span style="margin-left:auto;display:flex;gap:7px">
        <button class="shop-buy owned" data-gift="${i}">🎁 50</button>
        <button class="shop-buy" data-invite="${i}">💬 Bulao</button>
        <button class="shop-buy owned" data-remove="${i}">✕</button>
      </span></div>`).join('')
    : '<p class="hint">Abhi koi friend add nahi — upar naam likh kar Add karo 👥</p>';
  $$('[data-gift]').forEach(b=>b.addEventListener('click',()=>{
    const f=loadFriends(), friend=f[+b.dataset.gift];
    if(profile.coins<50){ toast('🪙 Not enough coins'); return; }
    profile.coins-=50; friend.gifted=(friend.gifted||0)+50;
    saveProfile(); saveFriends(f); refreshProfileUI(); renderFriends();
    toast('🎁 '+friend.name+' ko 🪙50 gift bhej diye'); snd.home();
  }));
  $$('[data-invite]').forEach(b=>b.addEventListener('click',()=>{
    const friend=loadFriends()[+b.dataset.invite];
    const code=room?(' Room code: '+room.code):'';
    const text=encodeURIComponent('🎲 '+friend.name+', Ludo Neon Arena play mere sath!'+code);
    window.open('https://wa.me/?text='+text,'_blank');
  }));
  $$('[data-remove]').forEach(b=>b.addEventListener('click',()=>{
    const f=loadFriends(); f.splice(+b.dataset.remove,1); saveFriends(f); renderFriends();
  }));
}
const BADGES=[
  {id:'first-win',icon:'🥇',name:'Pehli Win',desc:'1 match win',test:()=>profile.wins>=1},
  {id:'wins-10',icon:'👑',name:'10 Win Wala',desc:'10 match win',test:()=>profile.wins>=10},
  {id:'capture-10',icon:'⚔️',name:'Token Maar',desc:'10 tokens maro',test:()=>profile.captures>=10},
  {id:'capture-50',icon:'🔥',name:'Qaatil',desc:'50 tokens maro',test:()=>profile.captures>=50},
  {id:'home-20',icon:'🏠',name:'Home Wala',desc:'20 tokens home pohnchao',test:()=>profile.tokensHome>=20},
  {id:'coins-5000',icon:'💰',name:'Ameer',desc:'5000 coins jama karo',test:()=>profile.coins>=5000},
  {id:'games-25',icon:'🎲',name:'Pakka Khiladi',desc:'25 match play',test:()=>profile.games>=25},
  {id:'streak-7',icon:'📅',name:'Daily Wala',desc:'7 din lagatar ao',test:()=>(profile.streak||0)>=7},
  {id:'tournament',icon:'🏟️',name:'Tournament Champion',desc:'Tournament win',test:()=>!!profile.tournamentWon}
];
function checkBadges(){
  profile.badges=profile.badges||[];
  BADGES.forEach(b=>{
    if(!profile.badges.includes(b.id) && b.test()){
      profile.badges.push(b.id);
      setTimeout(()=>toast('🏅 Naya badge mila: '+b.icon+' '+b.name+'!'),900);
      snd.home();
    }
  });
  saveProfile();
}
function renderBadges(){
  profile.badges=profile.badges||[];
  $('#badge-list').innerHTML=BADGES.map(b=>{
    const got=profile.badges.includes(b.id);
    return `<div class="badge-row${got?'':' locked'}"><span class="b-icon">${b.icon}</span>
      <span><b>${b.name}</b><small>${b.desc}</small></span>
      <span style="margin-left:auto">${got?'✔':'🔒'}</span></div>`;
  }).join('');
}
function updateStreak(){
  const today=new Date(); today.setHours(0,0,0,0);
  const last=profile.lastSeenDay?new Date(profile.lastSeenDay):null;
  if(last) last.setHours(0,0,0,0);
  const diff=last?Math.round((today-last)/86400000):null;
  if(diff===1) profile.streak=(profile.streak||0)+1;
  else if(diff!==0) profile.streak=1;
  profile.lastSeenDay=today.toISOString();
  saveProfile();
}
function renderStreak(){
  const today=new Date().toDateString();
  const claimed=profile.streakClaimedDay===today;
  const reward=Math.min(350,50*(profile.streak||1));
  $('#streak-box').innerHTML=
    `<div class="mission-row"><span style="font-size:30px">🔥</span>
      <div class="m-meta"><b>${profile.streak||1} din lagatar!</b><small>Daily ao, bonus barhta jayega</small></div>
      ${claimed?'<button class="shop-buy equipped">✔ Claimed</button>'
        :`<button class="shop-buy" id="btn-streak">🪙 ${reward} lo</button>`}</div>`;
  const btn=$('#btn-streak');
  if(btn) btn.addEventListener('click',()=>{
    profile.streakClaimedDay=today;
    addCoins(reward,'streak bonus 🔥'); snd.home(); renderRewards();
  });
}
function shareWinCard(){
  const c=document.createElement('canvas'); c.width=800; c.height=800;
  const x=c.getContext('2d');
  const g=x.createLinearGradient(0,0,800,800);
  g.addColorStop(0,'#1a0b4a'); g.addColorStop(.55,'#3b0f63'); g.addColorStop(1,'#07031a');
  x.fillStyle=g; x.fillRect(0,0,800,800);
  x.strokeStyle='#ffd600'; x.lineWidth=10; x.strokeRect(24,24,752,752);
  x.textAlign='center';
  x.font='150px serif'; x.fillText('🏆',400,250);
  x.fillStyle='#00e5ff'; x.font='900 58px sans-serif'; x.fillText('LUDO NEON ARENA',400,360);
  x.fillStyle='#ffffff'; x.font='900 72px sans-serif';
  x.fillText(profile.name+' JEET GAYA!',400,470);
  const lv=levelOf();
  x.fillStyle='#ffd600'; x.font='700 42px sans-serif';
  x.fillText('Level '+lv.lv+' · '+lv.title+'   🪙 '+profile.coins,400,560);
  x.fillStyle='#b9b3e6'; x.font='36px sans-serif';
  x.fillText('🏆 '+profile.wins+' win   ⚔️ '+profile.captures+' tokens mari',400,640);
  x.fillText('Tum bhi play aur mujhe harao! 🎲',400,720);
  c.toBlob(async blob=>{
    const file=new File([blob],'ludo-win.png',{type:'image/png'});
    if(navigator.canShare && navigator.canShare({files:[file]})){
      try{ await navigator.share({files:[file],title:'Ludo Royal'}); return; }catch(e){}
    }
    const a=document.createElement('a');
    a.href=URL.createObjectURL(blob); a.download='ludo-win.png'; a.click();
    toast('📸 Win ka card download ho gaya — WhatsApp par bhej do!');
  },'image/png');
}
/* Urdu / Roman toggle (main screens) */
const I18N={
  'btn-vs-computer':['🤖 &nbsp;VS COMPUTER','🤖 &nbsp;کمپیوٹر کے خلاف'],
  'btn-pass-play':['👥 &nbsp;PASS &amp; PLAY','👨‍👩‍👧‍👦 &nbsp;دوستوں کے ساتھ (ایک موبائل)'],
  'btn-online':['<span class="play-circle">▶</span><span class="play-word">PLAY</span><span class="play-spark">✦</span>','<span class="play-circle">▶</span><span class="play-word">کھیلیں</span><span class="play-spark">✦</span>'],
  'btn-random':['🎯 &nbsp;Random Match (online)','🎯 &nbsp;رینڈم میچ (آن لائن)'],
  'btn-rewards':['🎡 &nbsp;Missions &amp; Lucky Spin','🎡 &nbsp;مشن اور لکی اسپن'],
  'btn-leaderboard':['👑<b>LEADERBOARD</b><small>Top Players</small>','👑<b>رینکنگ</b><small>Top Players</small>'],
  'btn-shop':['🎁<b>SHOP</b><small>Special Offers</small>','🎁<b>دکان</b><small>Special Offers</small>'],
  'btn-friends':['👥 &nbsp;Friends','👥 &nbsp;دوست'],
  'btn-how':['📜 &nbsp;Rules','📜 &nbsp;قوانین'],
  'btn-roll':['🎲 ROLL DICE','🎲 ڈائس گھماؤ']
};
function applyLang(){
  const urdu=profile.lang==='ur';
  document.body.dir=urdu?'rtl':'ltr';
  $('#btn-lang').textContent=urdu?'Roman':'اردو';
  Object.entries(I18N).forEach(([id,texts])=>{
    const el=document.getElementById(id);
    if(el && !(id==='btn-roll' && state && state.phase==='move')) el.innerHTML=texts[urdu?1:0];
  });
}


/* ---------- settings / tutorial / presence / reconnect ---------- */
function applySettings(){
  profile.settings=profile.settings||{sound:true,vibrate:true,timer:true};
  soundOn=profile.settings.sound!==false;
  $('#btn-sound').textContent=soundOn?'🔊':'🔇';
  const setBtn=(id,on)=>{ const b=$(id); b.textContent=on?'ON':'OFF'; b.className='shop-buy'+(on?' equipped':' owned'); };
  setBtn('#set-sound',soundOn);
  setBtn('#set-vibrate',profile.settings.vibrate!==false);
  setBtn('#set-timer',profile.settings.timer!==false);
}
const TUT=[
  {icon:'🎲',title:'Khush Amdeed!',text:'Ludo Neon Arena mein swagat hai! Dice ghumao, 6 aye to token bahar niklegi.'},
  {icon:'⚔️',title:'Token Maro',text:'Dusri token wale khane par pohncho to wo mar jayegi. Star ⭐ wale khane safe hain.'},
  {icon:'🏠',title:'Home Pohnchao',text:'Apni saari tokens exact number se home pohnchao aur win jao. 6, capture ya home par extra turn milega!'},
  {icon:'🪙',title:'Coins Kamao',text:'Win par coins, daily missions aur lucky spin. Coins se themes aur dice khareedo. Ab play!'}
];
let tutStep=0;
function showTutorial(step){
  tutStep=step||0;
  const t=TUT[tutStep];
  $('#tut-icon').textContent=t.icon;
  $('#tut-title').textContent=t.title;
  $('#tut-text').textContent=t.text;
  $('#tut-dots').textContent=TUT.map((_,i)=>i===tutStep?'●':'○').join('');
  $('#btn-tut-next').textContent=tutStep===TUT.length-1?'🎲 Khelna Start Karo':'Agay →';
  $('#tutorial').classList.remove('hidden');
}
function hideTutorial(){
  $('#tutorial').classList.add('hidden');
  localStorage.setItem('ludo-tutorial-seen','1');
}
let presenceTimer=null;
async function refreshPresence(){
  if(!location.protocol.startsWith('http') && !localStorage.getItem('ludo-server')) return;
  try{
    const data=await api('/api/presence','POST',{name:profile.name});
    const online=new Set((data.online||[]).map(n=>n.toLowerCase()));
    $$('#friend-list .lb-row').forEach(row=>{
      const nameEl=row.querySelector('span:nth-child(2)');
      if(!nameEl) return;
      const fname=nameEl.textContent.split('Gift')[0].trim().toLowerCase();
      let dot=row.querySelector('.online-dot');
      if(!dot){ dot=document.createElement('span'); dot.className='online-dot'; nameEl.prepend(dot); }
      dot.textContent=online.has(fname)?'🟢 ':'⚪ ';
    });
  }catch(e){}
}
async function tryReconnect(){
  let saved=null;
  try{ saved=JSON.parse(localStorage.getItem('ludo-room-session')||'null'); }catch(e){}
  if(!saved || !saved.code) return;
  try{
    const data=await api('/api/rejoin','POST',{code:saved.code,playerId:saved.playerId});
    room={code:saved.code,playerId:saved.playerId,isHost:data.index===0,myIdx:data.index};
    toast('🔌 Back usi match mein ghus gaye!');
    enterLobby();
  }catch(e){ localStorage.removeItem('ludo-room-session'); }
}


/* ---------- snakes & ladders ---------- */
const SNAKES={99:54,95:75,92:88,87:24,64:60,62:19,56:53,49:11,47:26,16:6};
const LADDERS={2:38,7:14,8:31,15:34,21:42,28:84,36:44,51:67,71:91,80:100};
let snakesPos=[0,0], snakesTurn=0, snakesBusy=false;
function buildSnakes(){
  const board=$('#snakes-board'); board.innerHTML='';
  for(let row=9;row>=0;row--){
    const cols=row%2===0?[...Array(10).keys()]:[...Array(10).keys()].reverse();
    cols.forEach(col=>{
      const n=row*10+col+1;
      const d=document.createElement('div');
      d.className='snake-cell'+((row+col)%2?' alt':'');
      d.id='snake-cell-'+n;
      d.innerHTML=n+(SNAKES[n]?'<span class="mark">🐍</span>':LADDERS[n]?'<span class="mark">🪜</span>':'');
      board.appendChild(d);
    });
  }
  drawSnakesTokens();
}
function drawSnakesTokens(){
  $$('.snake-token').forEach(e=>e.remove());
  snakesPos.forEach((pos,i)=>{
    if(pos<1) return;
    const cell=document.getElementById('snake-cell-'+pos);
    if(!cell) return;
    const t=document.createElement('div');
    t.className='snake-token';
    t.style.background=i===0?'#ff2e63':'#00e5ff';
    t.style.left=i===0?'8%':'34%'; t.style.top='18%';
    cell.appendChild(t);
  });
}
function snakesMove(who,dice){
  let pos=snakesPos[who]+dice;
  if(pos>100) pos=snakesPos[who];
  let note='';
  if(SNAKES[pos]){ note='🐍 Saanp ne kaata! '+pos+' se '+SNAKES[pos]; pos=SNAKES[pos]; }
  else if(LADDERS[pos]){ note='🪜 Seerhi mili! '+pos+' se '+LADDERS[pos]; pos=LADDERS[pos]; }
  snakesPos[who]=pos;
  drawSnakesTokens();
  return note;
}
async function snakesRoll(){
  if(snakesBusy) return;
  snakesBusy=true;
  snd.roll();
  const diceEl=$('#snakes-dice');
  const pips=diceEl.querySelector('.pips');
  if(!pips.children.length){ for(let i=0;i<9;i++){ const d=document.createElement('div'); d.className='pip'; pips.appendChild(d);} }
  let ticks=0;
  const iv=setInterval(()=>{
    const n=1+Math.floor(Math.random()*6);
    [...pips.children].forEach((d,i)=>d.classList.toggle('on',PIPS[n].includes(i+1)));
    if(++ticks>=6) clearInterval(iv);
  },70);
  await new Promise(r=>setTimeout(r,480));
  const dice=1+Math.floor(Math.random()*6);
  [...pips.children].forEach((d,i)=>d.classList.toggle('on',PIPS[dice].includes(i+1)));
  const note=snakesMove(snakesTurn,dice);
  const who=snakesTurn===0?'Tum':'Computer';
  $('#snakes-msg').textContent=who+' ko '+dice+' aya. '+(note||'Ab '+snakesPos[snakesTurn]+' par ho.');
  if(snakesPos[snakesTurn]===100){
    if(snakesTurn===0){ addCoins(200,'Snakes wina 🐍'); snd.win(); $('#snakes-msg').textContent='🏆 Tum win gaye! +200 coins'; }
    else $('#snakes-msg').textContent='😅 Computer won — dobara play!';
    snakesPos=[0,0]; snakesTurn=0; snakesBusy=false;
    setTimeout(buildSnakes,1600);
    return;
  }
  if(dice!==6) snakesTurn=1-snakesTurn;
  else $('#snakes-msg').textContent+=' 6 aya, extra turn! 🔁';
  snakesBusy=false;
  if(snakesTurn===1) setTimeout(snakesRoll,900);
}


/* ---------- club / domino / voice ---------- */
let clubName=localStorage.getItem('ludo-club')||'';
function renderClubMessages(list){
  const wrap=$('#club-messages'); wrap.innerHTML='';
  (list||[]).forEach(m=>{
    const d=document.createElement('div');
    d.className='chat-msg'+(m.name===profile.name?' me':'');
    if(m.name===profile.name){ const bs=BUBBLE_SKINS.find(b=>b.id===profile.bubble); if(bs&&bs.id!=='classic'){ d.style.background=bs.gradient; d.style.color='#fff'; } }
    d.innerHTML=`<b>${escapeHtml(m.name)}</b>${escapeHtml(m.text)}`;
    wrap.appendChild(d);
  });
  wrap.scrollTop=wrap.scrollHeight;
}
async function clubSync(text){
  if(!clubName){ toast('Pehle club ka naam likho'); return; }
  localStorage.setItem('ludo-club',clubName);
  try{
    const data=await api('/api/club','POST',{club:clubName,name:profile.name,text:text||''});
    renderClubMessages(data.messages);
  }catch(e){
    const key='ludo-club-msgs-'+clubName.toLowerCase();
    let list=[]; try{ list=JSON.parse(localStorage.getItem(key)||'[]'); }catch(err){}
    if(text){ list.push({name:profile.name,text}); localStorage.setItem(key,JSON.stringify(list.slice(-60))); }
    renderClubMessages(list);
  }
}
/* domino vs computer */
let domHand=[], domCpu=[], domPile=[], domBoard=[], domEnds=null, domBusy=false;
function dominoStart(){
  const tiles=[];
  for(let a=0;a<=6;a++) for(let b=a;b<=6;b++) tiles.push([a,b]);
  tiles.sort(()=>Math.random()-.5);
  domHand=tiles.slice(0,7); domCpu=tiles.slice(7,14); domPile=tiles.slice(14);
  domBoard=[]; domEnds=null; domBusy=false;
  $('#domino-msg').textContent='Your turn — koi tile tap karo!';
  renderDomino();
}
function renderDomino(){
  $('#domino-board').innerHTML=domBoard.length
    ? domBoard.map(t=>`<span class="domino-tile">${t[0]}|${t[1]}</span>`).join('')
    : '<span class="hint">Board khali hai</span>';
  $('#domino-hand').innerHTML=domHand.map((t,i)=>{
    const playable=!domEnds||t.includes(domEnds[0])||t.includes(domEnds[1]);
    return `<button class="domino-tile ${playable?'playable':''}" data-dom="${i}" ${playable?'':'disabled'}>${t[0]}|${t[1]}</button>`;
  }).join('')||'<span class="hint">Tiles finished!</span>';
  $$('[data-dom]').forEach(b=>b.addEventListener('click',()=>dominoPlay(+b.dataset.dom)));
}
function dominoPlace(tile){
  if(!domEnds){ domBoard=[tile]; domEnds=[tile[0],tile[1]]; return; }
  if(tile.includes(domEnds[1])){
    const t=tile[0]===domEnds[1]?tile:[tile[1],tile[0]];
    domBoard.push(t); domEnds[1]=t[1];
  }else{
    const t=tile[1]===domEnds[0]?tile:[tile[1],tile[0]];
    domBoard.unshift(t); domEnds[0]=t[0];
  }
}
function dominoEnd(winner){
  if(winner==='me'){ addCoins(250,'Domino wina 🁢'); snd.win(); $('#domino-msg').textContent='🏆 Tum win gaye! +250 coins'; }
  else if(winner==='cpu') $('#domino-msg').textContent='😅 Computer won — dobara play!';
  else $('#domino-msg').textContent='🤝 Barabar! Dono band ho gaye.';
  setTimeout(dominoStart,2200);
}
function dominoCpuTurn(){
  const idx=domCpu.findIndex(t=>!domEnds||t.includes(domEnds[0])||t.includes(domEnds[1]));
  if(idx>=0){
    const tile=domCpu.splice(idx,1)[0];
    dominoPlace(tile);
    $('#domino-msg').textContent='Computer ne '+tile[0]+'|'+tile[1]+' lagayi. Your turn!';
    snd.tap();
    if(!domCpu.length){ renderDomino(); dominoEnd('cpu'); return; }
  }else if(domPile.length){
    domCpu.push(domPile.pop());
    $('#domino-msg').textContent='Computer ne tile uthayi. Your turn!';
    setTimeout(dominoCpuTurn,700); renderDomino(); return;
  }else{
    const myPlay=domHand.some(t=>t.includes(domEnds[0])||t.includes(domEnds[1]));
    if(!myPlay && !domPile.length){ renderDomino(); dominoEnd('draw'); return; }
    $('#domino-msg').textContent='Computer band hai — tum play!';
  }
  domBusy=false; renderDomino();
}
function dominoPlay(i){
  if(domBusy) return;
  const tile=domHand.splice(i,1)[0];
  dominoPlace(tile); snd.out();
  if(!domHand.length){ renderDomino(); dominoEnd('me'); return; }
  domBusy=true; renderDomino();
  $('#domino-msg').textContent='Computer soch raha hai…';
  setTimeout(dominoCpuTurn,800);
}
/* voice note recording */
let recorder=null, recChunks=[];
async function toggleVoice(){
  const btn=$('#btn-voice');
  if(recorder && recorder.state==='recording'){ recorder.stop(); return; }
  try{
    const stream=await navigator.mediaDevices.getUserMedia({audio:true});
    recChunks=[];
    recorder=new MediaRecorder(stream);
    recorder.ondataavailable=e=>{ if(e.data.size) recChunks.push(e.data); };
    recorder.onstop=()=>{
      stream.getTracks().forEach(t=>t.stop());
      btn.classList.remove('recording'); btn.textContent='🎤';
      const blob=new Blob(recChunks,{type:recorder.mimeType||'audio/webm'});
      if(blob.size>280000){ toast('Voice note boht lamba hai — chhota rakho'); return; }
      const reader=new FileReader();
      reader.onload=()=>sendChat(String(reader.result));
      reader.readAsDataURL(blob);
    };
    recorder.start();
    btn.classList.add('recording'); btn.textContent='⏹️';
    toast('🎤 Recording… rokne for phir dabao (max 10 second)');
    setTimeout(()=>{ if(recorder&&recorder.state==='recording') recorder.stop(); },10000);
  }catch(e){ toast('🎤 Mic ki ijazat nahi mili — Settings mein allow karo'); }
}


/* ---------- events / collection ---------- */
function renderEvents(){
  const league=leagueOf();
  const m=missionState();
  const doneCount=MISSIONS.filter(mi=>(m.progress[mi.id]||0)>=mi.target).length;
  const today=new Date().toDateString();
  const spun=localStorage.getItem('ludo-spin-day')===today;
  const dailyDone=profile.lastDaily===today;
  const ev=[
    ['linear-gradient(90deg,#ec407a,#d81b60)','🎉 Season '+league.season+' — League Race',
     league.icon+' '+league.name+' League · '+league.points+' season points'+(league.next?'. Agli league for '+league.pointsToNext+' points aur!':' — sab se oonchi league!'),'leaderboard','League dekho'],
    ['linear-gradient(90deg,#7b4bd8,#3d5af1)','🎯 Today ke Missions',
     doneCount+'/'+MISSIONS.length+' mission poore. '+MISSIONS.map(mi=>mi.icon+' '+Math.min(mi.target,m.progress[mi.id]||0)+'/'+mi.target).join(' · '),'rewards','Missions kholo'],
    ['linear-gradient(90deg,#ff7043,#e53935)','🔥 Daily streak',
     (profile.streak||1)+' din lagatar! '+(profile.streakClaimedDay===today?'Today ka streak bonus mil gaya.':'Today ka streak bonus lena baqi hai.'),'rewards','Streak bonus lo'],
    ['linear-gradient(90deg,#26c6da,#039be5)','🎡 Lucky Spin + Daily Bonus',
     (spun?'Today ka spin ho gaya — kal phir.':'Today ka free spin baqi hai!')+' '+(dailyDone?'Daily bonus mil gaya.':'Daily bonus +'+(profile.vip?400:200)+' baqi hai.'),'rewards','Spin karo'],
    ['linear-gradient(90deg,#ffb300,#fb8c00)','🏟️ Tournament',
     '3 rounds win aur 🪙1500 prize pao. Entry sirf 🪙300.','tournament','Tournament play']
  ];
  $('#events-list').innerHTML=ev.map(e=>
    `<div class="event-card" style="background:${e[0]}"><b>${e[1]}</b><p>${e[2]}</p>
     <button class="shop-buy owned" data-event-go="${e[3]}" style="margin-top:10px">${e[4]}</button></div>`).join('');
  $$('[data-event-go]').forEach(b=>b.addEventListener('click',()=>{
    snd.click();
    const go=b.dataset.eventGo;
    if(go==='rewards'){ renderRewards(); show('#screen-rewards'); }
    else if(go==='leaderboard'){ renderLeaderboard(); show('#screen-leaderboard'); }
    else if(go==='tournament') startTournament();
  }));
}
function renderCollection(){
  const group=(title,icon,catalog,owned,equipped)=>{
    const mine=catalog.filter(x=>owned.includes(x.id));
    return `<label class="lbl">${icon} ${title} — ${mine.length}/${catalog.length}</label>`+
      (mine.length?mine.map(x=>
        `<div class="lb-row${x.id===equipped?' me':''}"><span class="shop-swatch coll-swatch" style="background:${x.swatch||x.gradient||'#eef3fa'}">${x.icon||icon}</span>
         <span>${escapeHtml(x.name)}</span>
         <span class="lb-meta">${x.id===equipped?'<b>✔ Equipped</b>':'Khareeda hua'}</span></div>`).join('')
        :'<p class="hint">Abhi kuch nahi — shop se khareedo</p>');
  };
  const items=[
    ['🏅','Badges',(profile.badges||[]).length+' mile'],
    ['🎁','Tohfay',(profile.giftsReceived||[]).length+' mile'],
    ['🛡️','Shields',profile.magicShield+' paas hain'],
    ['👑','VIP',profile.vip?'Active hai':'Nahi liya']
  ];
  $('#collection-list').innerHTML=
    group('Board Themes','🎨',THEMES,profile.ownedThemes,profile.theme)+
    group('Dice','🎲',DICE_SKINS,profile.ownedDice,profile.diceSkin)+
    group('Tokenyan (Tokens)','♟️',TOKEN_SKINS,profile.ownedTokens,profile.tokenSkin)+
    group('Chat Bubbles','💬',BUBBLE_SKINS,profile.ownedBubbles,profile.bubble)+
    group('Profile Frames','🖼️',FRAME_SKINS,profile.ownedFrames,profile.frame)+
    '<div class="coll-grid" style="margin-top:12px">'+items.map(i=>
      `<div class="coll-item"><div class="ci">${i[0]}</div><b>${i[1]}</b><small>${i[2]}</small></div>`).join('')+'</div>'+
    '<p class="hint" style="margin-top:12px">Shop se nayi cheezein khareedo, collection barhao!</p>';
}

/* ---------- jackaroo (basic) ---------- */
let jack=null;
const JACK_NAMES=['Tum','Dushman 1','Friends (Computer)','Dushman 2'];
const JACK_COLS=['#e53935','#43a047','#fdd835','#1e88e5'];
function jackDeck(){
  const vals=['A','2','3','4','5','6','7','8','9','10','J','Q','K'];
  const deck=[];
  ['♠','♥','♦','♣'].forEach(s=>vals.forEach(v=>deck.push({v,s})));
  return deck.sort(()=>Math.random()-.5);
}
function jackStart(){
  jack={deck:jackDeck(),hands:[[],[],[],[]],pos:[[-1,-1,-1,-1],[-1,-1,-1,-1],[-1,-1,-1,-1],[-1,-1,-1,-1]],turn:0,selCard:null,over:false};
  for(let i=0;i<4;i++) for(let j=0;j<4;j++) jack.hands[i].push(jack.deck.pop());
  $('#jack-msg').textContent='Your turn — card chuno!';
  renderJack();
}
function jackCardValue(c){ return c.v==='A'?1:c.v==='J'?0:c.v==='Q'?12:c.v==='K'?13:+c.v; }
function renderJack(){
  if(!jack) return;
  $('#jack-board').innerHTML=jack.pos.map((seat,si)=>
    `<div class="jack-seat ${jack.turn===si?'turn':''}"><b style="color:${JACK_COLS[si]}">${JACK_NAMES[si]}</b>`+
    seat.map((pos,mi)=>`<button class="jack-marble" data-jack="${si}:${mi}" title="${pos<0?'home mein':pos>=40?'finished':'qadam '+pos}" style="background:${pos>=40?'#ffd600':JACK_COLS[si]};opacity:${pos<0?.45:1}"></button>`).join('')+
    `<div class="hint">${seat.filter(p=>p>=40).length}/4 finished</div></div>`).join('');
  $('#jack-hand').innerHTML=jack.hands[0].map((c,i)=>
    `<button class="jack-card ${(c.s==='♥'||c.s==='♦')?'red':''} ${jack.selCard===i?'sel':''}" data-jcard="${i}">${c.v}<br>${c.s}</button>`).join('');
  $$('[data-jcard]').forEach(b=>b.addEventListener('click',()=>{
    if(jack.turn!==0||jack.over) return;
    jack.selCard=+b.dataset.jcard; snd.click(); renderJack();
    $('#jack-msg').textContent='Ab apni ya friend ki token tap karo';
  }));
  $$('[data-jack]').forEach(b=>b.addEventListener('click',()=>{
    if(jack.turn!==0||jack.selCard===null||jack.over) return;
    const [si,mi]=b.dataset.jack.split(':').map(Number);
    if(si!==0&&si!==2){ toast('Apni ya friend ki token chuno'); return; }
    jackPlay(0,jack.selCard,si,mi);
  }));
}
function jackPlay(player,cardIdx,seat,marble){
  const card=jack.hands[player][cardIdx];
  if(!card) return false;
  const pos=jack.pos[seat][marble];
  if(pos>=40){ if(player===0) toast('Ye token finished ho chuki'); return false; }
  if(card.v==='J'){
    // jagah badlo: sab se agay wale dushman se
    if(pos<0){ if(player===0) toast('J for token bahar honi chahiye'); return false; }
    let best=null;
    [1,3].forEach(si=>jack.pos[si].forEach((p,mi)=>{ if(p>=0&&p<40&&(!best||p>best.p)) best={si,mi,p}; }));
    if(!best){ if(player===0) toast('Badalne for dushman bahar nahi'); return false; }
    jack.pos[best.si][best.mi]=pos; jack.pos[seat][marble]=best.p;
    $('#jack-msg').textContent=JACK_NAMES[player]+' ne J se jagah badal li! 🔀';
  }else if(pos<0){
    if(card.v!=='A'&&card.v!=='K'){ if(player===0) toast('Token bahar nikalne for A ya K chahiye'); return false; }
    jack.pos[seat][marble]=0;
    $('#jack-msg').textContent=JACK_NAMES[player]+' ki token bahar ayi!';
  }else{
    jack.pos[seat][marble]=Math.min(40,pos+jackCardValue(card));
    $('#jack-msg').textContent=JACK_NAMES[player]+' ne '+card.v+' chalaya';
    // capture: dushman usi qadam par ho to home wapas
    [1,3].forEach(si=>{ if(si!==seat) jack.pos[si]=jack.pos[si].map(p=>p===jack.pos[seat][marble]&&p<40?-1:p); });
  }
  jack.hands[player].splice(cardIdx,1);
  if(jack.deck.length) jack.hands[player].push(jack.deck.pop());
  jack.selCard=null; snd.tap();
  const teamDone=[0,2].every(si=>jack.pos[si].every(p=>p>=40));
  const enemyDone=[1,3].every(si=>jack.pos[si].every(p=>p>=40));
  if(teamDone||enemyDone){
    jack.over=true;
    if(teamDone){ addCoins(400,'Jackaroo wina 🃏'); snd.win(); $('#jack-msg').textContent='🏆 Your team won! +400 coins'; }
    else $('#jack-msg').textContent='😅 Dushman team won — dobara play!';
    renderJack(); return true;
  }
  jack.turn=(jack.turn+1)%4;
  renderJack();
  if(jack.turn!==0) setTimeout(jackAi,850);
  return true;
}
function jackAi(){
  if(!jack||jack.over||jack.turn===0) return;
  const player=jack.turn;
  const seats=player%2===0?[0,2]:[1,3];
  // pehle bahar nikalo, phir sab se agay wali chalao
  for(let ci=0;ci<jack.hands[player].length;ci++){
    const c=jack.hands[player][ci];
    if(c.v==='A'||c.v==='K'){
      for(const si of seats){ const mi=jack.pos[si].indexOf(-1);
        if(mi>=0){ jackPlay(player,ci,si,mi); return; } }
    }
  }
  let best=null;
  jack.hands[player].forEach((c,ci)=>{
    if(c.v==='J') return;
    seats.forEach(si=>jack.pos[si].forEach((p,mi)=>{
      if(p>=0&&p<40&&(!best||p>best.p)) best={ci,si,mi,p};
    }));
  });
  if(best){ jackPlay(player,best.ci,best.si,best.mi); return; }
  // koi chaal nahi: card phenk kar turn agay
  jack.hands[player].splice(0,1);
  if(jack.deck.length) jack.hands[player].push(jack.deck.pop());
  $('#jack-msg').textContent=JACK_NAMES[player]+' ki koi chaal nahi bani';
  jack.turn=(jack.turn+1)%4; renderJack();
  if(jack.turn!==0) setTimeout(jackAi,850);
}

/* ---------- carrom ---------- */
let carrom=null;
function carromReset(){
  const coins=[];
  const cx=320,cy=320;
  coins.push({x:cx,y:cy,vx:0,vy:0,r:17,type:'queen',color:'#e53935',score:50,pocket:false});
  for(let i=0;i<6;i++){
    const a=i*Math.PI/3;
    coins.push({x:cx+Math.cos(a)*44,y:cy+Math.sin(a)*44,vx:0,vy:0,r:16,type:'white',color:'#fff8e1',score:10,pocket:false});
    const a2=a+Math.PI/6;
    coins.push({x:cx+Math.cos(a2)*80,y:cy+Math.sin(a2)*80,vx:0,vy:0,r:16,type:'black',color:'#263238',score:20,pocket:false});
  }
  carrom={coins,striker:{x:cx,y:545,vx:0,vy:0,r:21},score:0,pocketed:0,moving:false,shots:0};
  drawCarrom(); carromMsg();
}
function carromMsg(){
  $('#carrom-msg').textContent='Score: '+carrom.score+' · Pocket: '+carrom.pocketed+'/6 · Shots: '+carrom.shots;
}
function drawCarrom(){
  const cv=$('#carrom-canvas'); if(!cv||!carrom) return;
  const ctx=cv.getContext('2d');
  ctx.fillStyle='#f3d9a4'; ctx.fillRect(0,0,640,640);
  ctx.strokeStyle='#8d5a2b'; ctx.lineWidth=10; ctx.strokeRect(14,14,612,612);
  ctx.strokeStyle='rgba(141,90,43,.55)'; ctx.lineWidth=3;
  ctx.beginPath(); ctx.arc(320,320,92,0,7); ctx.stroke();
  ctx.beginPath(); ctx.arc(320,320,30,0,7); ctx.stroke();
  [[44,44],[596,44],[44,596],[596,596]].forEach(([x,y])=>{
    ctx.fillStyle='#3e2723'; ctx.beginPath(); ctx.arc(x,y,34,0,7); ctx.fill();
  });
  ctx.strokeStyle='rgba(229,57,53,.6)'; ctx.lineWidth=4;
  ctx.beginPath(); ctx.moveTo(120,545); ctx.lineTo(520,545); ctx.stroke();
  carrom.coins.forEach(c=>{
    if(c.pocket) return;
    ctx.fillStyle=c.color; ctx.beginPath(); ctx.arc(c.x,c.y,c.r,0,7); ctx.fill();
    ctx.strokeStyle='rgba(0,0,0,.35)'; ctx.lineWidth=2; ctx.stroke();
    ctx.fillStyle='rgba(255,255,255,.75)'; ctx.beginPath(); ctx.arc(c.x-5,c.y-6,5,0,7); ctx.fill();
  });
  const st=carrom.striker;
  ctx.fillStyle='#fff'; ctx.beginPath(); ctx.arc(st.x,st.y,st.r,0,7); ctx.fill();
  ctx.strokeStyle='#e53935'; ctx.lineWidth=4; ctx.stroke();
  ctx.fillStyle='#e53935'; ctx.beginPath(); ctx.arc(st.x,st.y,6,0,7); ctx.fill();
}
function carromShoot(){
  if(!carrom||carrom.moving) return;
  const aim=+$('#carrom-aim').value, power=+$('#carrom-power').value;
  const ang=-Math.PI/2+aim*Math.PI/180;
  const speed=4+power/100*13;
  carrom.striker.x=320; carrom.striker.y=545;
  carrom.striker.vx=Math.cos(ang)*speed; carrom.striker.vy=Math.sin(ang)*speed;
  carrom.moving=true; carrom.shots++; snd.roll();
  const pockets=[[44,44],[596,44],[44,596],[596,596]];
  const step=()=>{
    const balls=[carrom.striker,...carrom.coins.filter(c=>!c.pocket)];
    balls.forEach(b=>{
      b.x+=b.vx; b.y+=b.vy; b.vx*=.985; b.vy*=.985;
      if(b.x<14+b.r){b.x=14+b.r;b.vx*=-.8;} if(b.x>626-b.r){b.x=626-b.r;b.vx*=-.8;}
      if(b.y<14+b.r){b.y=14+b.r;b.vy*=-.8;} if(b.y>626-b.r){b.y=626-b.r;b.vy*=-.8;}
    });
    for(let i=0;i<balls.length;i++) for(let j=i+1;j<balls.length;j++){
      const a=balls[i],b=balls[j],dx=b.x-a.x,dy=b.y-a.y,dist=Math.hypot(dx,dy),min=a.r+b.r;
      if(dist>0&&dist<min){
        const nx=dx/dist,ny=dy/dist,overlap=(min-dist)/2;
        a.x-=nx*overlap;a.y-=ny*overlap;b.x+=nx*overlap;b.y+=ny*overlap;
        const dvx=b.vx-a.vx,dvy=b.vy-a.vy,dot=dvx*nx+dvy*ny;
        if(dot<0){ a.vx+=dot*nx;a.vy+=dot*ny;b.vx-=dot*nx;b.vy-=dot*ny; snd.tap(); }
      }
    }
    carrom.coins.forEach(c=>{
      if(c.pocket) return;
      pockets.forEach(([px,py])=>{
        if(Math.hypot(c.x-px,c.y-py)<36){
          c.pocket=true; carrom.pocketed++; carrom.score+=c.score;
          toast('🎯 Pocket! +'+c.score+' score'); snd.home();
        }
      });
    });
    drawCarrom(); carromMsg();
    const moving=balls.some(b=>Math.hypot(b.vx,b.vy)>.25);
    if(moving) requestAnimationFrame(step);
    else{
      carrom.moving=false;
      carrom.striker.x=320; carrom.striker.y=545; carrom.striker.vx=0; carrom.striker.vy=0;
      drawCarrom();
      if(carrom.pocketed>=6){
        addCoins(300,'Carrom wina 🎯'); snd.win();
        $('#carrom-msg').textContent='🏆 Win gaye! Score '+carrom.score+' · +300 coins';
      }
    }
  };
  requestAnimationFrame(step);
}


/* ---------- ludo pass + gift shop ---------- */
const PASS_TIERS=Array.from({length:20},(_,i)=>({
  level:i+1, xp:(i+1)*20,
  free:{icon:['🪙','🛡️','🎲','🪙','💎'][i%5],label:['100 coins','Magic Shield','Magic Dice','250 coins','5 gems (magic)'][i%5]},
  premium:{icon:['👑','🎨','♟️','💬','🖼️'][i%5],label:['VIP din','Khas theme','Khas token','Khas bubble','Khas frame'][i%5]}
}));
const GIFT_CATALOG=[
 ['🌹','Gulab',50],['🍫','Chocolate',100],['🧸','Teddy',200],['🚗','Car',500],
 ['✈️','Jahaz',1000],['🏰','Mehal',2000],['💎','Heera',3000],['👑','Ttoday',5000]
];
function passXp(){ return profile.wins*10+profile.games*2+profile.captures; }
function renderPass(){
  const xp=passXp();
  const lvl=Math.min(20,Math.floor(xp/20));
  $('#pass-head').innerHTML=`<div class="event-card" style="background:linear-gradient(90deg,#7b4bd8,#ec407a);margin:0">
    <b>🎫 Pass Level ${lvl} / 20</b><p>XP: ${xp} · Agla level ${Math.max(0,(lvl+1)*20-xp)} XP par</p></div>`;
  $('#pass-fill').style.width=(lvl/20*100)+'%';
  $('#pass-list').innerHTML=PASS_TIERS.map(t=>{
    const unlocked=xp>=t.xp, claimed=profile.passClaimed.includes(t.level);
    const btn=claimed?'<button class="shop-buy equipped">✔ Claimed</button>'
      :unlocked?`<button class="shop-buy owned" data-pass="${t.level}">Claim</button>`
      :`<button class="shop-buy" disabled style="opacity:.45">🔒 ${t.xp} XP</button>`;
    return `<div class="shop-row"><div class="shop-swatch" style="background:${grad(t.level)}">${t.level}</div>
      <div class="shop-meta"><b>Level ${t.level}</b><small>Free: ${t.free.icon} ${t.free.label} · Premium: ${t.premium.icon} ${t.premium.label} 🔒</small></div>${btn}</div>`;
  }).join('');
  $$('[data-pass]').forEach(b=>b.addEventListener('click',()=>{
    const lvl=+b.dataset.pass;
    if(profile.passClaimed.includes(lvl)) return;
    profile.passClaimed.push(lvl);
    const kind=(lvl-1)%5;
    if(kind===0) profile.coins+=100;
    else if(kind===1) profile.magicShield++;
    else if(kind===2) profile.magicDice++;
    else if(kind===3) profile.coins+=250;
    else { profile.magicShield+=2; profile.magicDice+=3; }
    saveProfile(); refreshProfileUI(); renderPass(); snd.win();
    toast('🎫 Pass prize mil gaya!');
  }));
  $('#gift-shop').innerHTML=GIFT_CATALOG.map((g,i)=>
    `<div class="shop-row"><div class="shop-swatch" style="background:${grad(i+9)}">${g[0]}</div>
     <div class="shop-meta"><b>${g[1]}</b><small>Friends ko bhejne for</small></div>
     <button class="shop-buy" data-gift="${i}">🪙 ${g[2]}</button></div>`).join('');
  $$('[data-gift]').forEach(b=>b.addEventListener('click',()=>{
    const g=GIFT_CATALOG[+b.dataset.gift];
    if(profile.coins<g[2]){ toast('🪙 Not enough coins'); return; }
    profile.coins-=g[2];
    profile.giftsReceived.push({icon:g[0],from:'Gift Shop (khud for)',coins:g[2]});
    saveProfile(); refreshProfileUI(); renderPass(); snd.home();
    toast(g[0]+' '+g[1]+' mil gaya — profile mein dekho!');
  }));
}

/* profile / leaderboard / chat wiring */
$('#btn-profile').addEventListener('click',()=>{
  snd.click(); $('#profile-name').value=profile.name; refreshProfileUI(); show('#screen-profile');
});
$('#btn-leaderboard').addEventListener('click',()=>{ renderLeaderboard(); show('#screen-leaderboard'); snd.click(); });
$('#btn-shop').addEventListener('click',()=>{ renderShop(); show('#screen-shop'); snd.click(); });
$('#btn-save-profile').addEventListener('click',()=>{
  const n=$('#profile-name').value.trim();
  if(n) profile.name=n;
  saveProfile(); refreshProfileUI(); snd.out(); toast('✅ Profile save ho gaya, '+profile.name+'!');
});
$('#btn-daily').addEventListener('click',()=>{
  const today=new Date().toDateString();
  if(profile.lastDaily===today){ toast('🎁 Today ka bonus mil chuka — kal phir ana'); return; }
  profile.lastDaily=today; addCoins(profile.vip?400:200,profile.vip?'VIP daily bonus 👑':'daily bonus 🎁'); snd.home();
});
$('#btn-chat').addEventListener('click',()=>{
  chatOpen=true; $('#chat-panel').classList.remove('hidden'); $('#chat-badge').classList.add('hidden');
  $('#chat-messages').scrollTop=$('#chat-messages').scrollHeight;
});
$('#btn-chat-close').addEventListener('click',()=>{ chatOpen=false; $('#chat-panel').classList.add('hidden'); });
$('#btn-chat2').addEventListener('click',()=>{ $('#btn-chat').click(); });
$('#btn-emoji').addEventListener('click',()=>{ $('#btn-chat').click(); toast('😀 Emoji chuno — chat mein bhej do'); });
$('#btn-undo').addEventListener('click',()=>toast('↩️ Undo magic Shield se hota hai'));
$('#btn-chat-send').addEventListener('click',()=>{
  const inp=$('#chat-input'); sendChat(inp.value); inp.value='';
});
$('#chat-input').addEventListener('keydown',e=>{ if(e.key==='Enter') $('#btn-chat-send').click(); });

$('#btn-random').addEventListener('click',()=>{ snd.click(); randomMatch(); });
$('#btn-rewards').addEventListener('click',()=>{ snd.click(); renderRewards(); show('#screen-rewards'); });
$('#btn-spin').addEventListener('click',doSpin);
$('#btn-tournament').addEventListener('click',()=>{ snd.click(); startTournament(); });
  const th=$('#btn-tournament-home'); if(th) th.addEventListener('click',()=>{ snd.click(); startTournament(); });
  const ds=$('#btn-daily-side'); if(ds) ds.addEventListener('click',()=>{ snd.click(); renderRewards(); show('#screen-rewards'); });
  const ss=$('#btn-spin-side'); if(ss) ss.addEventListener('click',()=>{ snd.click(); renderRewards(); show('#screen-rewards'); });
$('#btn-resume').addEventListener('click',()=>{
  try{
    const saved=JSON.parse(localStorage.getItem('ludo-resume'));
    if(!saved) return;
    mode=saved.mode; lastDefs=saved.defs; state=saved.state; aiDifficulty=saved.diff||'normal';
    entryPaid=true; gameCounted=false;
    $('#win-overlay').classList.add('hidden');
    show('#screen-game'); render(); turnMsg(); scheduleAI(); startTurnTimer();
    toast('▶️ Wahi se start jahan chhoda tha!');
  }catch(e){ toast('Save nahi mila'); }
});
$('#btn-whatsapp').addEventListener('click',()=>{
  if(!room) return;
  const text=encodeURIComponent('🎲 Ludo Neon Arena play mere sath! Room code: '+room.code);
  window.open('https://wa.me/?text='+text,'_blank');
});
$('#seg-difficulty').addEventListener('click',e=>{
  const b=e.target.closest('button'); if(!b) return;
  aiDifficulty=b.dataset.diff;
  $$('#seg-difficulty button').forEach(x=>x.classList.toggle('on',x===b));
  snd.click();
});
$('#btn-friends').addEventListener('click',()=>{ snd.click(); renderFriends(); show('#screen-friends'); refreshPresence(); });
$$('[data-modecard]').forEach(b=>b.addEventListener('click',()=>{
  const m=b.dataset.modecard; snd.click();
  if(m==='private'){ openOnlineRoom(); return; } /* Private orb = online room create/join */
  if(m==='classic'||m==='quick'||m==='team'){
    setupRule='normal';
    $$('#seg-rule button').forEach(x=>x.classList.toggle('on',x.dataset.rule==='normal'));
    window._presetMode=m;
  }else{ /* master */
    setupRule=m;
    $$('#seg-rule button').forEach(x=>x.classList.toggle('on',x.dataset.rule===m));
  }
  openSetup('ai');
  const segMode=(m==='master')?'classic':m;
  const segBtn=document.querySelector('#seg-mode button[data-mode="'+segMode+'"]');
  if(segBtn) segBtn.click();
}));
$('#btn-snakes').addEventListener('click',()=>{ snd.click(); snakesPos=[0,0]; snakesTurn=0; buildSnakes(); show('#screen-snakes'); });
$('#btn-events').addEventListener('click',()=>{ snd.click(); renderEvents(); show('#screen-events'); });
$('#btn-league-strip').addEventListener('click',()=>{ snd.click(); renderLeaderboard(); show('#screen-leaderboard'); });
const _collShop=$('#btn-collection-shop');
if(_collShop) _collShop.addEventListener('click',()=>{ snd.click(); renderShop(); show('#screen-shop'); });
const _evBanner=$('#event-banner');
if(_evBanner) _evBanner.addEventListener('click',()=>{ snd.click(); renderEvents(); show('#screen-events'); });
$('#btn-pass').addEventListener('click',()=>{ snd.click(); renderPass(); show('#screen-pass'); });
$('#btn-collection').addEventListener('click',()=>{ snd.click(); renderCollection(); show('#screen-collection'); });
$('#btn-jackaroo').addEventListener('click',()=>{ snd.click(); show('#screen-jackaroo'); if(!jack) jackStart(); });
$('#btn-jack-start').addEventListener('click',()=>{ snd.click(); jackStart(); });
$('#btn-carrom').addEventListener('click',()=>{ snd.click(); show('#screen-carrom'); if(!carrom) carromReset(); else drawCarrom(); });
$('#btn-carrom-shoot').addEventListener('click',carromShoot);
$('#btn-carrom-reset').addEventListener('click',()=>{ snd.click(); carromReset(); });
$('#btn-domino').addEventListener('click',()=>{ snd.click(); dominoStart(); show('#screen-domino'); });
$('#btn-domino-draw').addEventListener('click',()=>{
  if(domBusy) return;
  if(domPile.length){ domHand.push(domPile.pop()); renderDomino(); $('#domino-msg').textContent='Tile utha li — ab play ya pass karo'; }
  else{ domBusy=true; $('#domino-msg').textContent='Pass! Computer ki turn…'; setTimeout(dominoCpuTurn,700); }
});
$('#btn-club').addEventListener('click',()=>{ snd.click(); $('#club-name').value=clubName; show('#screen-club'); if(clubName) clubSync(''); });
$('#btn-club-join').addEventListener('click',()=>{
  clubName=$('#club-name').value.trim();
  if(!clubName){ toast('Club ka naam likho'); return; }
  snd.home(); toast('🏠 '+clubName+' mein khush amdeed!'); clubSync('');
});
$('#btn-club-send').addEventListener('click',()=>{
  const v=$('#club-input').value.trim(); if(!v) return;
  $('#club-input').value=''; clubSync(v);
});
$('#btn-voice').addEventListener('click',toggleVoice);
$('#btn-snakes-roll').addEventListener('click',()=>{ if(snakesTurn===0) snakesRoll(); });
$('#seg-stakes').addEventListener('click',e=>{
  const b=e.target.closest('button'); if(!b) return;
  setupStake=+b.dataset.stake;
  $$('#seg-stakes button').forEach(x=>x.classList.toggle('on',x===b)); snd.click();
});
$('#seg-rule').addEventListener('click',e=>{
  const b=e.target.closest('button'); if(!b) return;
  setupRule=b.dataset.rule;
  $$('#seg-rule button').forEach(x=>x.classList.toggle('on',x===b)); snd.click();
});
$('#btn-shield').addEventListener('click',()=>{
  if(!state||profile.magicShield<1) return;
  profile.magicShield--; state.shields[myPlayerIndex()]=true;
  saveProfile(); render(); pushOnline(); snd.home();
  toast('🛡️ Shield lag gaya — agli dafa token nahi maregi!');
});
$('#btn-magic-dice').addEventListener('click',()=>{
  if(profile.magicDice<1||nextMagicSix) return;
  profile.magicDice--; nextMagicSix=true;
  saveProfile(); render(); snd.out();
  toast('🎲 Magic Dice tayyar — ab dice ghumao, pakka 6 ayega!');
});
$$('#bottom-nav button').forEach(b=>b.addEventListener('click',()=>{
  snd.click();
  const nav=b.dataset.nav;
  if(nav==='home') show('#screen-menu');
  else if(nav==='friends'){ renderFriends(); show('#screen-friends'); refreshPresence(); }
  else if(nav==='leaderboard'){ renderLeaderboard(); show('#screen-leaderboard'); }
  else if(nav==='shop'){ renderShop(); show('#screen-shop'); }
  else if(nav==='profile'){ $('#profile-name').value=profile.name; refreshProfileUI(); show('#screen-profile'); }
}));
const EVENTS=['🎉 Daily Missions + Lucky Spin — earn coins daily!','🏟️ Tournament win, 🪙1500 prize!','🤝 Team 2v2 — friend with mil kar win!','👑 Master Mode — pehle token maro, phir home jao!'];
let eventIdx=0;
setInterval(()=>{ eventIdx=(eventIdx+1)%EVENTS.length; const el=$('#event-banner'); if(el) el.textContent=EVENTS[eventIdx]; },5000);
$('#btn-settings').addEventListener('click',()=>{ snd.click(); applySettings(); show('#screen-settings'); });
const _mailBtn=$('#btn-mail'); if(_mailBtn) _mailBtn.addEventListener('click',()=>{ snd.click(); renderRewards(); show('#screen-rewards'); });
['#btn-coins-pill','#btn-gems-pill'].forEach(sel=>{ const el=$(sel); if(el) el.addEventListener('click',()=>{ snd.click(); renderShop(); show('#screen-shop'); }); });
[['#set-sound','sound'],['#set-vibrate','vibrate'],['#set-timer','timer']].forEach(([id,key])=>{
  $(id).addEventListener('click',()=>{
    profile.settings=profile.settings||{sound:true,vibrate:true,timer:true};
    profile.settings[key]=profile.settings[key]===false?true:false;
    saveProfile(); applySettings(); snd.click();
    if(key==='timer' && profile.settings.timer===false) stopTurnTimer();
  });
});
$('#btn-tutorial').addEventListener('click',()=>showTutorial(0));
$('#btn-tut-next').addEventListener('click',()=>{
  snd.click();
  if(tutStep<TUT.length-1) showTutorial(tutStep+1); else hideTutorial();
});
$('#btn-tut-skip').addEventListener('click',hideTutorial);
$('#btn-add-friend').addEventListener('click',()=>{
  const name=$('#friend-name').value.trim();
  if(!name){ toast('Enter friend name'); return; }
  const f=loadFriends();
  if(f.some(x=>x.name.toLowerCase()===name.toLowerCase())){ toast('Ye friend pehle se hai'); return; }
  f.push({name,avatar:AVATARS[Math.floor(Math.random()*AVATARS.length)],gifted:0});
  saveFriends(f); $('#friend-name').value=''; renderFriends(); snd.out();
  toast('👥 '+name+' friend ban gaya!');
});
$('#photo-input').addEventListener('change',e=>{
  const file=e.target.files[0]; if(!file) return;
  const img=new Image();
  img.onload=()=>{
    const c=document.createElement('canvas'); c.width=c.height=160;
    const x=c.getContext('2d');
    const side=Math.min(img.width,img.height);
    x.drawImage(img,(img.width-side)/2,(img.height-side)/2,side,side,0,0,160,160);
    profile.photo=c.toDataURL('image/jpeg',0.82);
    saveProfile(); refreshProfileUI(); toast('📷 Photo lag gayi!');
    URL.revokeObjectURL(img.src);
  };
  img.src=URL.createObjectURL(file);
});
$('#btn-share-card').addEventListener('click',shareWinCard);
$('#btn-lang').addEventListener('click',()=>{
  profile.lang=profile.lang==='ur'?'roman':'ur';
  saveProfile(); applyLang(); snd.click();
});
(function(){
  const splash=document.getElementById('splash');
  if(splash){
    const hide=()=>{ splash.classList.add('gone'); setTimeout(()=>splash.remove(),700); };
    splash.addEventListener('click',hide);
    splash.addEventListener('touchend',hide,{passive:true});
    setTimeout(hide,1200);
  }
})();
loadProfile();
applySettings();
updateStreak();
/* v5.10: tutorial auto-overlay band - pehli screen par click rokta tha */
tryReconnect();
checkBadges();
applyLang();
refreshResumeBtn();
AVATARS.forEach(a=>{
  const b=document.createElement('button'); b.textContent=a;
  b.addEventListener('click',()=>{ profile.avatar=a; profile.photo=''; saveProfile(); refreshProfileUI(); snd.click(); });
  $('#avatar-row').appendChild(b);
});
QUICK_CHAT.forEach(q=>{
  const b=document.createElement('button'); b.textContent=q;
  b.addEventListener('click',()=>sendChat(q));
  $('#chat-quick').appendChild(b);
});
refreshProfileUI();
applyLook();
buildBoard();
showDice(6);

/* Live update check: server par nayi version aye to game khud bata de */
(function liveUpdateCheck(){
  const APP_VERSION='5.25';
  const base=(localStorage.getItem('ludo-server')||'https://samreen-ludo.onrender.com').replace(/\/$/,'');
  const url=(base||'')+'/version.json';
  if(!base && !location.protocol.startsWith('http')) return;
  if(typeof fetch!=='function') return;
  fetch(url,{cache:'no-store'}).then(r=>r.json()).then(v=>{
    if(v && v.version && v.version!==APP_VERSION){
      toast('🔄 New update v'+v.version+' available — Annony se nayi APK lo');
    }
  }).catch(()=>{});
  setInterval(()=>{
    if(typeof fetch!=='function') return;
  fetch(url,{cache:'no-store'}).then(r=>r.json()).then(v=>{
      if(v && v.version && v.version!==APP_VERSION) toast('🔄 New update v'+v.version+' aa gaya hai');
    }).catch(()=>{});
  },120000);
})();

/* ---------- v4.5 latest design: swipe navigation + spectator ---------- */
const NAV_TABS=[['home','#screen-menu'],['friends','#screen-friends'],['leaderboard','#screen-leaderboard'],['shop','#screen-shop'],['profile','#screen-profile']];
function navGo(nav,dir){
  const b=document.querySelector('#bottom-nav button[data-nav="'+nav+'"]');
  if(b) b.click();
  const scr=document.querySelector('.screen.active');
  if(scr && dir){ scr.classList.remove('slide-left','slide-right'); void scr.offsetWidth; scr.classList.add(dir>0?'slide-left':'slide-right'); }
}
function syncNavActive(){
  const active=document.querySelector('.screen.active');
  const id=active?('#'+active.id):'';
  $$('#bottom-nav button').forEach(b=>{
    const t=NAV_TABS.find(x=>x[0]===b.dataset.nav);
    b.classList.toggle('nav-active', !!(t&&t[1]===id));
  });
}
setInterval(syncNavActive,600); syncNavActive();

/* ---------- v5.1 Holographic lobby pages: Ludo <-> Games ---------- */
let lobbyPage=0;
function setLobbyPage(n){
  const prevPage=lobbyPage;
  lobbyPage=Math.max(0,Math.min(1,n));
  /* v5.13: transform slider khatam - pages display se switch hote hain.
     Transformed track MuMu WebView mein hit-testing tod raha tha:
     sirf fixed arrows chalte thay, andar wale buttons nahi. */
  document.querySelectorAll('.lobby-page').forEach((pg,i)=>{
    const on=i===lobbyPage;
    pg.classList.toggle('page-on',on);
    if(on && prevPage!==lobbyPage){
      pg.classList.remove('page-in-left','page-in-right'); void pg.offsetWidth;
      pg.classList.add(lobbyPage>prevPage?'page-in-left':'page-in-right');
    }
  });
  document.querySelectorAll('.lobby-dots span').forEach(d=>d.classList.toggle('on',+d.dataset.dot===lobbyPage));
  const prev=document.getElementById('lobby-prev'),next=document.getElementById('lobby-next');
  if(prev) prev.classList.toggle('dim',lobbyPage===0);
  if(next) next.classList.toggle('dim',lobbyPage===1);
  snd.click();
}
const _lp=document.getElementById('lobby-prev'),_ln=document.getElementById('lobby-next');
if(_lp) _lp.addEventListener('click',()=>setLobbyPage(lobbyPage-1));
if(_ln) _ln.addEventListener('click',()=>setLobbyPage(lobbyPage+1));
document.querySelectorAll('.lobby-dots span').forEach(d=>d.addEventListener('click',()=>setLobbyPage(+d.dataset.dot)));
setLobbyPage(0);
(function swipeSystem(){
  let sx=0,sy=0,down=false;
  const start=(x,y)=>{sx=x;sy=y;down=true;};
  const end=(x,y)=>{
    if(!down) return; down=false;
    const dx=x-sx, dy=y-sy;
    if(Math.abs(dx)<60 || Math.abs(dx)<Math.abs(dy)*1.6) return;
    const active=document.querySelector('.screen.active');
    if(!active || active.id==='screen-game') return; /* match ke doran tab swipe band */
    if(active.id==='screen-menu'){ setLobbyPage(lobbyPage+(dx<0?1:-1)); return; }
    const idx=NAV_TABS.findIndex(t=>t[1]==='#'+active.id);
    if(idx<0) return;
    const next=dx<0?idx+1:idx-1;
    if(next<0||next>=NAV_TABS.length) return;
    snd.click(); navGo(NAV_TABS[next][0], dx<0?1:-1);
  };
  document.addEventListener('touchstart',e=>{const t=e.changedTouches[0];start(t.clientX,t.clientY);},{passive:true});
  document.addEventListener('touchend',e=>{const t=e.changedTouches[0];end(t.clientX,t.clientY);},{passive:true});
  document.addEventListener('mousedown',e=>start(e.clientX,e.clientY));
  document.addEventListener('mouseup',e=>end(e.clientX,e.clientY));
})();
async function watchRoom(){
  const code=$('#online-code').value.trim().toUpperCase();
  if(code.length<4){ toast('Enter a room code first'); return; }
  try{
    const data=await api('/api/room?code='+code);
    room={code,spectator:true,isHost:false,myIdx:-1,playerId:'spectator-'+Math.random().toString(36).slice(2,8)};
    toast('👁️ Spectator mode — watching room '+code);
    if(data.started && data.state){ applyRemoteState(data.state,true); show('#screen-game'); }
    else { enterLobby(); $('#lobby-hint').textContent='👁️ Spectator — waiting for the game to start…'; }
    startPolling();
  }catch(e){ toast('❌ '+e.message); }
}
const _watchBtn=$('#btn-watch-room'); if(_watchBtn) _watchBtn.addEventListener('click',watchRoom);

/* v5.13: tapFix hata diya - buttons seedha click hote hain. */
