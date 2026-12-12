'use strict';
// Martial Games: servidor online (Node.js puro, sem dependências).
// Serve o jogo (index.html na mesma pasta do server.js; também aceita public/index.html) e as salas via WebSocket, na mesma porta.
const vm=require('vm'),http=require('http'),fs=require('fs'),path=require('path'),crypto=require('crypto');
const PORT=+process.env.PORT||3000,CD=+process.env.COUNTDOWN||30,MAX=10;
const HTML_FILE=[path.join(__dirname,'index.html'),path.join(__dirname,'public','index.html')].find(f=>fs.existsSync(f));
const GLUE_FILE=path.join(__dirname,'game-glue.js');
for(const [nome,f] of [['index.html',HTML_FILE],['game-glue.js',GLUE_FILE]])if(!f||!fs.existsSync(f)){console.error('ERRO: arquivo '+nome+' não encontrado ao lado do server.js ('+__dirname+'). Envie '+nome+' para a mesma pasta do server.js.');process.exit(1)}
const MAXROOMS=300,MAXCONN=3000,GUID='258EAFA5-E914-47DA-95CA-C5AB0DC85B11';
const rooms=new Map(),conns=new Set(),rnd=(a,b)=>a+Math.random()*(b-a),SPEED=+process.env.SPEED||1;
const GAME=fs.readFileSync(HTML_FILE,'utf8').match(/<script>([\s\S]*?)<\/script>/)[1],GLUE=fs.readFileSync(GLUE_FILE,'utf8');
const MIR=['it','tr','cd','sig','lv','hl','hs','ht','hr','hp'],shuf=a=>a.map(x=>[Math.random(),x]).sort((p,q)=>p[0]-q[0]).map(x=>x[1]);
const BOTN=['Rafa','Lia','Theo','Nina','Bruno','Kaua','Duda','Igor','Maju','Caio','Bia','Leo','Vini','Ana'];
const srv=http.createServer((q,r)=>{
  if(q.url==='/health'){r.writeHead(200);return r.end('ok')}
  // só o index.html é público; server.js e game-glue.js nunca são enviados ao navegador
  const f=q.url.split('?')[0];if(f!=='/'&&f!=='/index.html'){r.writeHead(404);return r.end('404')}
  fs.readFile(HTML_FILE,(e,d)=>{if(e){r.writeHead(500);return r.end('erro')}r.writeHead(200,{'Content-Type':'text/html; charset=utf-8'});r.end(d)})});
// ---- WebSocket (RFC 6455) mínimo ----
function frame(op,pl){const n=pl.length;let h;if(n<126)h=Buffer.from([128|op,n]);else if(n<65536){h=Buffer.alloc(4);h[0]=128|op;h[1]=126;h.writeUInt16BE(n,2)}else{h=Buffer.alloc(10);h[0]=128|op;h[1]=127;h.writeBigUInt64BE(BigInt(n),2)}return Buffer.concat([h,pl])}
const tx=(c,o)=>{if(!c.sock.destroyed)c.sock.write(frame(1,Buffer.from(JSON.stringify(o))))};
function parse(c){for(;;){const b=c.buf;if(b.length<2)return;const op=b[0]&15,fin=b[0]&128,mk=b[1]&128;let len=b[1]&127,off=2;
  if(len===126){if(b.length<4)return;len=b.readUInt16BE(2);off=4}else if(len===127){if(b.length<10)return;len=Number(b.readBigUInt64BE(2));off=10}
  if(len>65536){c.sock.destroy();return}if(mk)off+=4;if(b.length<off+len)return;
  let pl=Buffer.from(b.slice(off,off+len));if(mk){const m=b.slice(off-4,off);for(let i=0;i<pl.length;i++)pl[i]^=m[i&3]}
  c.buf=b.slice(off+len);
  if(op===8){c.sock.end();return}if(op===9)c.sock.write(frame(10,pl));else if(op===10)c.alive=true;
  else if(op===1&&fin){try{onMsg(c,JSON.parse(pl.toString()))}catch(e){}}}}
srv.on('upgrade',(req,sock)=>{const k=req.headers['sec-websocket-key'];
  if(!k||String(req.headers.upgrade).toLowerCase()!=='websocket'||conns.size>=MAXCONN){sock.destroy();return}
  sock.write('HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: '+crypto.createHash('sha1').update(k+GUID).digest('base64')+'\r\n\r\n');
  const c={sock,id:crypto.randomBytes(4).toString('hex'),buf:Buffer.alloc(0),alive:true,room:null,name:'Jogador',col:0xffffff,mk:0,mc:0xffffff,x:0,y:0,z:0,r:0,mv:0,n:0,w:Date.now(),wi:0};
  conns.add(c);tx(c,{t:'hi',id:c.id});
  sock.on('data',d=>{c.buf=Buffer.concat([c.buf,d]);if(c.buf.length>2e5){sock.destroy();return}parse(c)});
  sock.on('close',()=>drop(c));sock.on('error',()=>sock.destroy())});
setInterval(()=>{for(const c of conns){if(!c.alive){c.sock.destroy();continue}c.alive=false;if(!c.sock.destroyed)c.sock.write(frame(9,Buffer.alloc(0)))}},20000);
// ---- salas ----
const clean=(s,n)=>String(s||'').replace(/[^\p{L}\p{N} _.-]/gu,'').trim().slice(0,n);
const col=v=>Number.isInteger(v)&&v>=0&&v<=0xffffff?v:0xffffff,mkk=v=>Number.isInteger(v)&&v>=0&&v<=7?v:0;
function mkCode(){let c;do c='MG-'+Math.floor(10000+Math.random()*90000);while(rooms.has(c));return c}
const members=r=>[...r.p,...r.bots];
const pub=r=>({t:'room',name:r.name,code:r.code,host:r.host,state:r.state,max:MAX,players:members(r).map(c=>({id:c.id,name:c.name,col:c.col,mk:c.mk,mc:c.mc,x:c.x,y:c.y,z:c.z,r:c.r,bot:!!c.bot}))});
const bcast=(r,o)=>{for(const c of r.p)tx(c,o)};
function setPl(c,m){const p=m.pl||{};c.name=clean(p.name,10)||'Jogador';c.col=col(p.col);c.mk=mkk(p.mk);c.mc=col(p.mc);c.x=rnd(-5,5);c.z=rnd(-5,5);c.y=0;c.r=0;c.mv=0}
function addBots(r){const need=MAX-r.p.length;
  while(r.bots.length>need)r.bots.pop();
  while(r.bots.length<need){const used=new Set(members(r).map(c=>c.name.toLowerCase()));let nm=BOTN.find(n=>!used.has(n.toLowerCase()))||'Bot'+r.bots.length;
    r.bots.push({id:'b'+crypto.randomBytes(3).toString('hex'),name:nm,col:0xeeeeee,mk:0,mc:0xffffff,bot:true,x:rnd(-20,20),y:0,z:rnd(-20,20),r:0,mv:1,tg:null})}}
function delRoom(r){if(r.game)clearInterval(r.game.timer);clearInterval(r.timer);clearTimeout(r.ttl);rooms.delete(r.code);for(const c of r.p){c.room=null;tx(c,{t:'closed'})}}
function drop(c){conns.delete(c);const r=c.room;if(!r)return;c.room=null;r.p=r.p.filter(x=>x!==c);if(r.game){r.game.ctx.__a=c.id;vm.runInContext('netDrop(__a)',r.game.ctx)}
  if(!r.p.length)return delRoom(r);if(r.host===c.id)r.host=r.p[0].id;if(r.state==='countdown')addBots(r);if(!r.game)bcast(r,pub(r))}
function startCd(r){r.state='countdown';r.end=Date.now()+CD*1000;r.last=-1;addBots(r);bcast(r,pub(r));
  r.timer=setInterval(()=>{const left=Math.max(0,Math.ceil((r.end-Date.now())/1000));
    if(left!==r.last){r.last=left;bcast(r,{t:'cd',left})}
    if(Date.now()>=r.end){clearInterval(r.timer);addBots(r);r.state='started';bcast(r,pub(r));
      startGame(r);r.ttl=setTimeout(()=>delRoom(r),3600e3)}},250)}
// ---- partida: o servidor roda o jogo inteiro e manda o estado oficial a todos ----
function makeCtx(){const els=new Map(),ctx2d=new Proxy({},{get:(t,k)=>k in t?t[k]:()=>{},set:(t,k,v)=>{t[k]=v;return true}});
  const mkEl=()=>({style:{},_h:'',k:'h',dataset:{},classList:{toggle(){},contains(){return false}},set innerHTML(v){this._h=String(v);this.k='h'},get innerHTML(){return this._h},set textContent(v){this._h=String(v);this.k='t'},get textContent(){return this._h},addEventListener(){},appendChild(){},querySelectorAll(){return[]},closest(){return null},getContext(){return ctx2d},requestPointerLock(){},value:''});
  const node=()=>({position:{x:0,y:0,z:0,set(x,y,z){this.x=x;this.y=y;this.z=z},copy(){}},rotation:{x:0,y:0,z:0,order:'XYZ',set(x,y,z){this.x=x;this.y=y;this.z=z}},scale:{x:1,y:1,z:1,set(){},setScalar(){}},userData:{},material:{color:{set(){}},emissive:{set(){}},opacity:1},children:[],visible:true,add(){},remove(){},castShadow:0,receiveShadow:0,lookAt(){},image:mkEl(),repeat:{set(){}},needsUpdate:0,intensity:0,shadow:{mapSize:{set(){}},camera:{}},color:{set(){}},emissive:{set(){}},target:null,updateProjectionMatrix(){}});
  const THREE=new Proxy({},{get:(_,k)=>k==='WebGLRenderer'?function(){return{shadowMap:{},setPixelRatio(){},setSize(){},render(){}}}:function(){const n=node();n.target=node();return n}});
  const ctx=vm.createContext({THREE,document:{getElementById:id=>{let e=els.get(id);if(!e){e=mkEl();els.set(id,e)}return e},createElement:()=>mkEl(),pointerLockElement:null},addEventListener(){},setInterval:()=>0,setTimeout:()=>0,clearTimeout(){},requestAnimationFrame(){},innerWidth:1280,innerHeight:720,devicePixelRatio:1,location:{protocol:'http:',host:'x'},navigator:{},console});
  vm.runInContext(GAME,ctx,{timeout:5000});vm.runInContext(GLUE,ctx);return{ctx,els}}
function startGame(r){const {ctx,els}=makeCtx(),roster=shuf(members(r)).map(c=>({id:c.id,name:c.name,col:c.col,mk:c.mk,mc:c.mc,bot:!!c.bot}));
  ctx.__R=roster;vm.runInContext('startOnline(__R)',ctx);
  const g={ctx,els,room:r,last:{},q:0,n:0,t:0,endAt:0};r.game=g;bcast(r,{t:'begin',roster});g.timer=setInterval(()=>tick(g),33)}
function tick(g){const r=g.room;
  try{for(let i=0;i<SPEED;i++){g.t+=33.3;g.ctx.loop(g.t)}}catch(e){console.error('[sim]',e.stack);clearInterval(g.timer);bcast(r,{t:'end'});delRoom(r);return}
  if(++g.n%2)return;
  const o=JSON.parse(vm.runInContext('JSON.stringify({s:netSnapshot(),e:takeEv()})',g.ctx));
  if(o.e.some(x=>x.k==='stage'))g.last={};
  if(o.e.some(x=>x.k==='champ')&&!g.endAt)g.endAt=Date.now()+14000;
  const u={};for(const id of MIR){const e=g.els.get(id);if(!e)continue;const cur={h:e._h,k:e.k,d:e.style.display,b:e.style.background},js=JSON.stringify(cur);if(g.last[id]!==js){g.last[id]=js;u[id]=cur}}
  bcast(r,Object.assign(o.s,{t:'s',q:++g.q,ev:o.e,u}));
  if(g.endAt&&Date.now()>g.endAt){clearInterval(g.timer);bcast(r,{t:'end'});delRoom(r)}}
function onMsg(c,m){
  if(m.t==='create'){if(c.room)return;if(rooms.size>=MAXROOMS)return tx(c,{t:'err',msg:'Servidor cheio. Tente novamente em instantes.'});
    setPl(c,m);const r={code:mkCode(),name:clean(m.name,16)||'SALA',host:c.id,p:[c],bots:[],state:'waiting'};rooms.set(r.code,r);c.room=r;bcast(r,pub(r))}
  else if(m.t==='join'){if(c.room)return;const code=String(m.code||'').trim().toUpperCase(),r=rooms.get(code);
    if(!r)return tx(c,{t:'err',msg:'Sala não encontrada. Confira o código.'});
    if(r.state!=='waiting')return tx(c,{t:'err',msg:'A partida já começou. Não é possível entrar.'});
    if(r.p.length>=MAX)return tx(c,{t:'err',msg:'Sala cheia (10/10).'});
    setPl(c,m);r.p.push(c);c.room=r;bcast(r,pub(r))}
  else if(m.t==='pos'){const r=c.room;if(!r)return;const now=Date.now();if(now-c.w<40)return;c.w=now;
    const f=v=>Math.max(-60,Math.min(60,+v||0));c.x=f(m.x);c.y=Math.max(0,Math.min(5,+m.y||0));c.z=f(m.z);c.r=+m.r||0;c.mv=m.mv?1:0}
  else if(m.t==='start'){const r=c.room;if(!r||r.host!==c.id||r.state!=='waiting')return tx(c,{t:'err',msg:'Só o anfitrião pode iniciar, e só enquanto a sala aguarda.'});startCd(r)}
  else if(m.t==='in'){const g=c.room&&c.room.game;if(!g)return;const now=Date.now();if(now-c.wi<25)return;c.wi=now;const i=m.i||{},n=v=>Math.max(-1,Math.min(1,Math.round(+v||0)));
    g.ctx.__a=c.id;g.ctx.__b={f:n(i.f),s:n(i.s),yw:Math.max(-1e3,Math.min(1e3,+i.yw||0)),j:i.j?1:0,fire:i.fire?1:0,rl:i.rl?1:0};vm.runInContext('netInput(__a,__b)',g.ctx)}
  else if(m.t==='go5'){const g=c.room&&c.room.game;if(!g)return;g.ctx.__a=c.id;vm.runInContext('netGo5(__a)',g.ctx)}
  else if(m.t==='leave'){drop(c);conns.add(c)}}
setInterval(()=>{for(const r of rooms.values()){
  for(const b of r.bots){if(!b.tg||Math.hypot(b.x-b.tg[0],b.z-b.tg[1])<.5||Math.random()<.01)b.tg=[rnd(-22,22),rnd(-22,22)];
    const dx=b.tg[0]-b.x,dz=b.tg[1]-b.z,d=Math.hypot(dx,dz)||1,s=Math.min(2.8*.066,d);b.x+=dx/d*s;b.z+=dz/d*s;b.r=Math.atan2(dx,dz)}
  const all=members(r);if(all.length>1)bcast(r,{t:'pos',p:all.map(c=>[c.id,+c.x.toFixed(2),+c.y.toFixed(2),+c.z.toFixed(2),+c.r.toFixed(2),c.mv])})}},66);
srv.listen(PORT,()=>console.log('Martial Games online em http://localhost:'+PORT));
module.exports={rooms};
