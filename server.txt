// Ludo Neon Arena - online room server (sirf Node, koi package nahi chahiye)
// Chalao: node server.js   ->  http://localhost:3000
const http = require('http');
const fs = require('fs');
const path = require('path');

const PORT = process.env.PORT || 3000;
const WWW = path.join(__dirname, 'www');
const rooms = new Map(); // code -> {code, players:[{id,name}], state, started, touched}
let waiting = null; // random match queue
let globalBoard = []; // global leaderboard (server memory)
const presence = new Map(); // name -> lastSeen (dost online)
const clubs = new Map(); // club name -> messages (Adda)

const MIME = { '.html':'text/html', '.js':'text/javascript', '.css':'text/css',
  '.json':'application/json', '.png':'image/png', '.svg':'image/svg+xml', '.ico':'image/x-icon' };

function send(res, code, body, type='application/json'){
  res.writeHead(code, { 'Content-Type': type,
    'Access-Control-Allow-Origin':'*',
    'Access-Control-Allow-Headers':'Content-Type',
    'Access-Control-Allow-Methods':'GET,POST,OPTIONS' });
  res.end(typeof body === 'string' || Buffer.isBuffer(body) ? body : JSON.stringify(body));
}
function readBody(req){
  return new Promise(resolve=>{
    let d=''; req.on('data',c=>{ d+=c; if(d.length>1e6) req.destroy(); });
    req.on('end',()=>{ try{ resolve(JSON.parse(d||'{}')); }catch(e){ resolve({}); } });
  });
}
function newCode(){
  const chars='ABCDEFGHJKMNPQRSTUVWXYZ23456789';
  let code;
  do { code=[...Array(5)].map(()=>chars[Math.floor(Math.random()*chars.length)]).join(''); }
  while(rooms.has(code));
  return code;
}
const uid = () => Math.random().toString(36).slice(2,10);

// Purane rooms saaf karo (3 ghante se khamosh)
setInterval(()=>{
  const now=Date.now();
  for(const [code,r] of rooms) if(now-r.touched > 3*3600*1000) rooms.delete(code);
}, 600000);

const server = http.createServer(async (req,res)=>{
  const url = new URL(req.url, 'http://x');
  if(req.method==='OPTIONS') return send(res,204,'');

  if(url.pathname==='/api/create' && req.method==='POST'){
    const {name,password} = await readBody(req);
    const code=newCode(), playerId=uid();
    rooms.set(code,{ code, players:[{id:playerId,name:String(name||'Player').slice(0,14)}],
      state:null, started:false, chat:[], password:String(password||'').slice(0,20), touched:Date.now() });
    return send(res,200,{code,playerId,index:0});
  }
  if(url.pathname==='/api/join' && req.method==='POST'){
    const {code,name,password} = await readBody(req);
    const room=rooms.get(String(code||'').toUpperCase());
    if(!room) return send(res,404,{error:'Room nahi mila — code check karo'});
    if(room.password && room.password!==String(password||'')) return send(res,403,{error:'Room password ghalat hai 🔒'});
    if(room.started) return send(res,409,{error:'Game shuru ho chuka hai'});
    if(room.players.length>=4) return send(res,409,{error:'Room full hai (4 players)'});
    const playerId=uid();
    room.players.push({id:playerId,name:String(name||'Player').slice(0,14)});
    room.touched=Date.now();
    return send(res,200,{code:room.code,playerId,index:room.players.length-1});
  }
  if(url.pathname==='/api/room' && req.method==='GET'){
    const room=rooms.get(String(url.searchParams.get('code')||'').toUpperCase());
    if(!room) return send(res,404,{error:'Room nahi mila'});
    room.touched=Date.now();
    return send(res,200,{code:room.code,players:room.players,started:room.started,state:room.state,chat:room.chat||[]});
  }
  if(url.pathname==='/api/chat' && req.method==='POST'){
    const {code,playerId,text} = await readBody(req);
    const room=rooms.get(String(code||'').toUpperCase());
    if(!room) return send(res,404,{error:'Room nahi mila'});
    const player=room.players.find(p=>p.id===playerId);
    if(!player) return send(res,403,{error:'Tum is room mein nahi ho'});
    const raw=String(text||'');
    const clean=raw.startsWith('data:audio')?raw.slice(0,400000):raw.trim().slice(0,80);
    if(!clean) return send(res,400,{error:'Khali message'});
    room.chat=room.chat||[];
    room.chat.push({playerId,name:player.name,text:clean,at:Date.now()});
    if(room.chat.length>100) room.chat=room.chat.slice(-100);
    room.touched=Date.now();
    return send(res,200,{ok:true,chat:room.chat});
  }
  if(url.pathname==='/api/state' && req.method==='POST'){
    const {code,playerId,state,started} = await readBody(req);
    const room=rooms.get(String(code||'').toUpperCase());
    if(!room) return send(res,404,{error:'Room nahi mila'});
    if(!room.players.some(p=>p.id===playerId)) return send(res,403,{error:'Tum is room mein nahi ho'});
    if(started && room.players[0].id!==playerId) return send(res,403,{error:'Sirf host game shuru kar sakta hai'});
    if(state && (!room.state || state.version>=room.state.version)) room.state=state;
    if(started) room.started=true;
    room.touched=Date.now();
    return send(res,200,{ok:true,version:room.state?room.state.version:0});
  }
  if(url.pathname==='/api/quickmatch' && req.method==='POST'){
    const {name} = await readBody(req);
    const clean=String(name||'Player').slice(0,14);
    // Queue mein koi intezar kar raha hai to usi room mein bhej do
    if(waiting && Date.now()-waiting.at < 120000 && rooms.has(waiting.code)){
      const room=rooms.get(waiting.code); waiting=null;
      if(!room.started && room.players.length<2){
        const playerId=uid();
        room.players.push({id:playerId,name:clean});
        room.touched=Date.now();
        return send(res,200,{code:room.code,playerId,index:1,matched:true});
      }
    }
    const code=newCode(), playerId=uid();
    rooms.set(code,{ code, players:[{id:playerId,name:clean}],
      state:null, started:false, chat:[], touched:Date.now() });
    waiting={code,at:Date.now()};
    return send(res,200,{code,playerId,index:0,matched:false});
  }
  if(url.pathname==='/api/leaderboard' && req.method==='POST'){
    const {name,wins,coins,avatar} = await readBody(req);
    const clean=String(name||'Player').slice(0,14);
    let e=globalBoard.find(x=>x.name.toLowerCase()===clean.toLowerCase());
    if(!e){ e={name:clean}; globalBoard.push(e); }
    e.wins=Math.max(e.wins||0, +wins||0);
    e.coins=+coins||0;
    e.avatar=String(avatar||'🎲').slice(0,4);
    globalBoard.sort((a,b)=>b.wins-a.wins||b.coins-a.coins);
    globalBoard=globalBoard.slice(0,100);
    return send(res,200,{ok:true,board:globalBoard.slice(0,20)});
  }
  if(url.pathname==='/api/leaderboard' && req.method==='GET'){
    return send(res,200,{board:globalBoard.slice(0,20)});
  }
  if(url.pathname==='/api/presence' && req.method==='POST'){
    const {name} = await readBody(req);
    const clean=String(name||'Player').slice(0,14);
    presence.set(clean.toLowerCase(),{name:clean,at:Date.now()});
    const online=[...presence.values()].filter(x=>Date.now()-x.at<45000).map(x=>x.name);
    return send(res,200,{online});
  }
  if(url.pathname==='/api/roll' && req.method==='POST'){
    // Anti-cheat: dice server ghumata hai, player nahi
    const {code,playerId} = await readBody(req);
    const room=rooms.get(String(code||'').toUpperCase());
    if(!room) return send(res,404,{error:'Room nahi mila'});
    if(!room.players.some(p=>p.id===playerId)) return send(res,403,{error:'Tum is room mein nahi ho'});
    if(room.state && room.state.phase==='move') return send(res,409,{error:'Pehle chaal chalo'});
    const dice=1+Math.floor(Math.random()*6);
    room.lastRoll={playerId,dice,at:Date.now()};
    room.touched=Date.now();
    return send(res,200,{dice});
  }
  if(url.pathname==='/api/rejoin' && req.method==='POST'){
    // Reconnect: net kata ho to wapas usi match mein
    const {code,playerId} = await readBody(req);
    const room=rooms.get(String(code||'').toUpperCase());
    if(!room) return send(res,404,{error:'Room khatam ho gaya'});
    const idx=room.players.findIndex(p=>p.id===playerId);
    if(idx<0) return send(res,403,{error:'Tum is room mein nahi thay'});
    room.touched=Date.now();
    return send(res,200,{code:room.code,index:idx,players:room.players,started:room.started,state:room.state,chat:room.chat||[]});
  }
  if(url.pathname==='/api/club' && req.method==='POST'){
    const {club,name,text} = await readBody(req);
    const key=String(club||'Adda').slice(0,24).toLowerCase();
    if(!clubs.has(key)) clubs.set(key,[]);
    const list=clubs.get(key);
    if(text) list.push({name:String(name||'Player').slice(0,14),text:String(text).slice(0,300),at:Date.now()});
    while(list.length>60) list.shift();
    return send(res,200,{club:key,messages:list});
  }
  if(url.pathname.startsWith('/api/')) return send(res,404,{error:'Not found'});

  // Static files (game)
  let file = url.pathname==='/' ? '/index.html' : url.pathname;
  file = path.normalize(path.join(WWW,file));
  if(!file.startsWith(WWW)) return send(res,403,'Forbidden','text/plain');
  fs.readFile(file,(err,data)=>{
    if(err) return send(res,404,'Not found','text/plain');
    send(res,200,data,MIME[path.extname(file)]||'application/octet-stream');
  });
});

server.listen(PORT,()=>console.log('🎲 Ludo Neon Arena server: http://localhost:'+PORT));
