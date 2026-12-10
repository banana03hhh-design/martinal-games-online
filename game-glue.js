// Cola entre o servidor e o código do jogo (rodando sem gráficos, dentro de um vm).
say=function(t,ms){ev({k:'say',t:t,ms:ms})};
flash=function(){ev({k:'flash'})};
snd=function(){};
const _E=E;E=function(p,w){const was=p.al;_E(p,w);if(was&&!p.al)ev({k:'out',i:p.i})};
const _ss=startStage;startStage=function(n){_ss(n);ev({k:'stage',n:n,al:P.map(function(p){return p.al?1:0})})};
const _ch=champ;champ=function(w){_ch(w);ev({k:'champ',i:w.i})};
function takeEv(){const e=EV;EV=[];return e}
function startOnline(R){S.champ=null;EV=[];P.forEach(function(p){sc.remove(p.m)});P=[];
  R.forEach(function(q,i){const bot=!!q.bot,p={i:i,id:q.id,you:!bot,name:q.name,col:q.col,al:true,sk:rr(.8,.97),sp:rr(5.2,6.8),iq:rr(.45,.85),ph:rr(0,6),vy:0,h:0,st:'idle',spd:0,lx:0,lz:0,qs:0,tb:0,inp:bot?null:{f:0,s:0,yw:0,j:0,fire:0,rl:0}};
    p.m=mk(q.col,q.name,q.mk?{m:q.mk,c:q.mc}:null);sc.add(p.m);P.push(p)});
  S.mode='game';startStage(0)}
function netInput(id,i){const p=P.find(function(q){return q.id==id});if(p&&p.you)p.inp={f:i.f,s:i.s,yw:i.yw,j:i.j,fire:i.fire,rl:i.rl}}
function netGo5(id){const p=P.find(function(q){return q.id==id});if(p&&S.n==4&&S.st.go)S.st.go(p)}
function netDrop(id){const p=P.find(function(q){return q.id==id});if(p){p.you=false;p.inp=null}}
function netSnapshot(){const st=S.st,w={},n=S.n;
  if(n==0)w.g=st.g?1:0;
  else if(n==1){w.mt=st.mt.map(function(q){return[q.id,+q.x.toFixed(2),+q.z.toFixed(2),+q.a.toFixed(3),q.w,+q.sx.toFixed(2),+q.sz.toFixed(2)]});w.bl=st.bl.map(function(b){return[+b.m.position.x.toFixed(2),+b.m.position.z.toFixed(2),+b.m.rotation.y.toFixed(2)]})}
  else if(n==2){w.lab=st.lab;w.sh=st.shown}
  else if(n==3)w.th=+st.th.toFixed(3);
  else if(n==4){w.wr=+st.wh.rotation.y.toFixed(3);w.m=st.mode;w.cur=P.indexOf(st.f[st.tn])}
  return{in:+Math.max(0,S.intro||0).toFixed(2),cd:+Math.max(0,S.cd||0).toFixed(2),wt:+Math.max(0,S.wait||0).toFixed(2),n:n,w:w,
    p:P.map(function(p){const m=p.m.position;return[+m.x.toFixed(2),+(p.h||0).toFixed(2),+m.z.toFixed(2),+p.m.rotation.y.toFixed(2),p.al?1:0,p.win?1:0,p.spd>.6?1:0,p.hp==null?100:Math.round(p.hp),p.am||0,+(p.rl>0?p.rl:0).toFixed(1),p.aim?1:0,p.m.visible?1:0]})}}
