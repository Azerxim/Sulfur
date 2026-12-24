# Derives the 40 s cut (stage-long.html, music-long.mjs) from the 22 s one.
def sub(s,pairs):
    for a,b in pairs:
        assert s.count(a)==1,(s.count(a),a[:80]); s=s.replace(a,b)
    return s
s=open('stage.html').read()
s=sub(s,[
("<div class=sc id=s6>","""<div class=sc id=s7><div class=cap id=g1></div><div class=win id=wH style="width:1136px;height:540px"><iframe id=fH width=1400 height=1240 style="left:-260px;top:-74px"></iframe></div></div>
<div class=sc id=s8><div class=cap id=p1></div><div class=cap id=p2></div><div class=win id=wP style="width:1112px;height:276px"><iframe id=fP width=1400 height=760 style="left:-272px;top:-120px"></iframe></div></div>
<div class=sc id=s9><div class=cap id=k1></div><div class=win id=wK style="width:1400px;height:800px"><iframe id=fK width=1400 height=800></iframe></div></div>
<div class=sc id=s10><div class=cap id=l1></div><div class=cap id=l2></div><div class=win id=wE style="width:1400px;height:800px"><iframe id=fE width=1400 height=800></iframe></div><div class=win id=wL style="width:1400px;height:800px"><iframe id=fL width=1400 height=800></iframe></div><div id=edge style="position:absolute;width:6px;background:#ecc937;top:0;height:1080px"></div></div>
<div class=sc id=s6>"""),
("text('e1',","text('g1','Eight endpoints. Zero *machines.');text('p1','Or unplug a PLC.');text('p2','For ten *seconds.');text('k1','22 modules, one *shortcut.');text('l1','Speaks English.');text('l2','Parle *français.');text('e1',"),
("[['s1',0,4],['s2',4,6],['s3',6,10],['s4',10,16],['s5',16,19],['s6',19,99]]","[['s1',0,4,0],['s2',4,6,0],['s3',6,10,0],['s7',10,14,0],['s4',14,20,4],['s8',20,24,0],['s5',24,28,8],['s9',28,32,0],['s10',32,36,0],['s6',36,99,17]]"),
("fD:t=>M.inject+(t-16.25)*1525}","fD:t=>M.inject+(t-16.25)*1525,fH:t=>M.inject+4300+(t-10)*200,fP:t=>M.inject+2519+Math.max(-20,(t-21.56)*1000),fK:t=>M.inject+4300+(t-28)*200,fE:t=>M.inject+4300+(t-32)*200,fL:t=>M.inject+4300+(t-32)*200}\n SESSION.evP=SESSION.ev.filter(e=>!(e.c==='simulator:status'&&e.t>M.unfreeze&&e.t<M.inject+2000));SESSION.evP.push({t:map.fP(19.7)+1,c:'simulator:status',p:{faults:[{id:'fault-1',until:null}],recording:null}});SESSION.evP=SESSION.evP.map(e=>e.c==='simulator:status'&&e.p.faults.length>1?{...e,p:{...e.p,faults:e.p.faults.map(f=>f.until?{...f,until:f.until-40}:f)}}:e);SESSION.evP.sort((a,b)=>a.t-b.t)"),
(" await Promise.all([...document.images]"," await load('fH',{p:'home',t:map.fH(9.8)});await load('fP',{p:'simulator',tab:'faults',ev:'evP',t:map.fP(19.7)});await load('fK',{p:'home',t:map.fK(27.8)});await load('fE',{p:'home',t:map.fE(31.8)});await load('fL',{p:'home',lang:'fr',theme:'light',t:map.fL(31.8)})\n await Promise.all([...document.images]"),
("const app=async(id,t)=>{const{w,T0}=F[id];await w.__to(map[id](t)-T0)}","""const key=(w,el,k,o={})=>el.dispatchEvent(new w.KeyboardEvent('keydown',{key:k,bubbles:true,...o}))
const type=v=>w=>{const i=w.document.querySelector('[role=combobox]');Object.getOwnPropertyDescriptor(w.HTMLInputElement.prototype,'value').set.call(i,v);i.dispatchEvent(new w.Event('input',{bubbles:true}))}
const ACT={fK:[[28.5,w=>key(w,w,'k',{ctrlKey:true})],...[...'siemens'].map((_,i)=>[29.5+i*.125,type('siemens'.slice(0,i+1))]),[31,w=>key(w,w.document.querySelector('[role=combobox]'),'Enter')]]},done={}
const app=async(id,t)=>{const{w,T0}=F[id];await w.__to(map[id](t)-T0);while(ACT[id]?.[done[id]||0]?.[0]<=t+1e-6){ACT[id][done[id]||0][1](w);done[id]=(done[id]||0)+1;await w.__settle(12);await w.__to(map[id](t)-T0)}}"""),
("SC.forEach(s=>$(s[0]).style.display=s===cur?'block':'none')","t-=cur[3];SC.forEach(s=>$(s[0]).style.display=s===cur?'block':'none')"),
("show('d1',t,16.05,18.78)","show('d1',t,16.05,19.78)"),("q=P(t,18.78,.22,inn),r=F.fD","q=P(t,19.78,.22,inn),r=F.fD"),
(" if(cur[0]==='s6')",""" const lo=cur[1],hi=cur[2]-.22;
 if(cur[0]==='s7'){show('g1',t,10.05,hi);await app('fH',t);const k=P(t,lo,.6),q=P(t,hi,.22,inn),pan=io((t-11)/2.2);$('fH').style.top=(-74-pan*128)+'px';place('wH',148,232+(1-k)*400+q*60,1.43,Math.min(k*2,1)*(1-q))}
 if(cur[0]==='s8'){show('p1',t,20.05,21.72);show('p2',t,22.02,hi);await app('fP',t);const k=P(t,lo,.6),q=P(t,hi,.22,inn);const m=place('wP',98,360+(1-k)*400+q*60,1.55,Math.min(k*2,1)*(1-q));const b=btn('fP',m,'Activate',1);if(t<21.5&&b)keep.p=b;if(keep.p)cursor(t,[1200,1120],keep.p,20.6,21.5,22.6)}
 if(cur[0]==='s9'){show('k1',t,28.05,hi);await app('fK',t);const k=P(t,lo,.6),q=P(t,hi,.22,inn),z=io((t-28.35)/.7)-io((t-30.95)/.6),S=lerp(1.2,1.6,z);place('wK',960-700*S,lerp(232,206,z)+(1-k)*400+q*60,S,Math.min(k*2,1)*(1-q))}
 if(cur[0]==='s10'){show('l1',t,32.05,33.78);show('l2',t,34.02,hi);await app('fE',t);await app('fL',t);const k=P(t,lo,.6),q=P(t,hi,.22,inn),v=io((t-33.6)/.8),y=232+(1-k)*400+q*60,o=Math.min(k*2,1)*(1-q);place('wE',120,y,1.2,o);place('wL',120,y,1.2,o);$('wL').style.clipPath=`inset(0 ${(1-v)*100}% 0 0)`;$('wL').style.boxShadow='none';$('edge').style.opacity=v>0&&v<1?1:0;$('edge').style.top=y+'px';$('edge').style.left=(120+1680*v-3)+'px'}
 if(cur[0]==='s6')"""),
])
open('stage-long.html','w').write(s)
u=open('music.mjs').read()
a=u.index("// 4-16 s: groove");b=u.index("// sidechain, reverb")
u=u[:a]+"""// Long cut: groove 4-28 with two holes (16-18 s stuck note, 21.5-22 s unplugged), light bar 28-32, build, outro at 36 s.
const arp=[0,2,1,3,2,1,3,2],prog=['Dm','Bb','F','C','Dm','Bb','Dm','C','Bb','F','Dm','C','Bb','F','Dm','C'],mute=t=>t>=21.5&&t<22
for(let b=2;b<18;b++){const t=b*2,c=prog[b-2],st=b===8,lite=b===14||b===15,late=b>15,up=b>10?1.15:1;const pl=b===10?1.5:1.95;pad(t,st?1.95:pl,C[c],st?.018:.03*up,st?500:(late?1400:1000))
 for(let i=0;i<8;i++){const x=t+i*.25;if(mute(x)||(b===17&&i>5))continue;pluck(x,st?81:C[c][arp[(i+(b>10?b%2:0))%8]]+12,st?.075:.1,st?0:(i%2?.4:-.4),st?.5:.8+Math.min(b,12)*.04);if(!lite&&(!st||i>5))hat(x+.125,.035+.01*(i%2)+(late?.012:0));if(i%2&&!st&&!lite)bass(x,R[c]);if(b>11&&!lite&&i%4===3)pluck(x+.125,C[c][3]+24,.035,-.2,.8)}
 for(let i=0;i<4;i++){const x=t+i*B;if(mute(x)||(b===17&&i===3))continue;if(st||lite?i===0:true)kick(x,lite?.4:.62);if(i%2&&!st&&!lite)clap(x)}if(st||lite)bass(t,R[c],1.6,.26)}
swell(34.5,1.5,.2)
boom(36,.42);kick(36,.6);clap(36,.12);pad(36,3,[50,57,62,65,69,76],.036,1500);[74,77,81,86,89].forEach((m,i)=>pluck(36+i*.25,m,.1-i*.01,i%2?.5:-.5,1));bass(36,38,2.4,.26)
// effects, in key
click(7);[0,1,2,3,4,5,6].forEach(i=>blip(8+i*.25,[74,77,81,74,77,81,86][i],.045,-.5));click(16);boom(16,.3);add(16,1.9,x=>sin(f(74)*x)*Math.min(1,x*60)*Math.min(1,Math.max(0,(1.9-x)*4)),.022,{rv:.4})
click(21.5);boom(22,.25);click(24.25,.07);blip(25.25,77,.05,.1);blip(26,81,.05,.2);click(28.5,.07);for(let i=0;i<7;i++)add(29.5+i*.125,.04,x=>(sin(1174.7*x)*.5+rnd()*.3)*Math.exp(-x*220),.035,{pan:(i%2-.5)*.3,rv:.2});click(31);blip(31,86,.05);blip(34,81,.05,.3);[9.5,13.5,19.5,23.5,27.5,31.5,5.5].forEach(t=>swell(t,.5,.06));swell(33.6,.4,.05);blip(4.25,86,.05)
"""+u[b:]
u=u.replace("D=22,","D=40,").replace("22 s.","40 s.").replace("(t>=4&&t<12)||(t>=14&&t<18.7)","(t>=4&&t<16)||(t>=18&&t<21.5)||(t>=22&&t<28)||(t>=32&&t<35.5)").replace("/music.wav","/music-long.wav")
open('music-long.mjs','w').write(u)
