// 120 BPM, D minor, 40 s. Music and effects share one beat grid, one key and one reverb.
import fs from'fs';const SR=48000,D=40,N=SR*D,B=.5;const bus=()=>[new Float32Array(N),new Float32Array(N)]
const dry=bus(),wet=bus(),duck=bus();const f=m=>440*2**((m-69)/12);let sd=7;const rnd=()=>(sd=(sd*16807)%2147483647)/1073741823.5-1
function add(t,len,fn,g,{pan=0,rv=0,to=dry}={}){const s=Math.round(t*SR),n=Math.min(N-s,Math.round(len*SR)),l=Math.cos((pan+1)*Math.PI/4)*g,r=Math.sin((pan+1)*Math.PI/4)*g;for(let i=0;i<n;i++){const v=fn(i/SR,i)*Math.min(1,(n-i)/240);to[0][s+i]+=v*l;to[1][s+i]+=v*r;if(rv){wet[0][s+i]+=v*l*rv;wet[1][s+i]+=v*r*rv}}}
const TAU=2*Math.PI,sin=x=>Math.sin(TAU*x)
const lp=()=>{let a=0,b=0;return(x,c)=>{const k=1-Math.exp(-TAU*c/SR);a+=k*(x-a);b+=k*(a-b);return b}}
const saw=(p,dt)=>{p%=1;let v=2*p-1;if(p<dt){const x=p/dt;v-=x+x-x*x-1}else if(p>1-dt){const x=(p-1)/dt;v-=x*x+x+x+1}return v}
const kick=(t,g=.62)=>add(t,.32,x=>Math.sin(TAU*(48*x+ (110/28)*(1-Math.exp(-28*x))))*Math.exp(-x*9)*Math.min(1,x*900),g)
const hat=(t,g=.05,d=60)=>{let p=0;add(t,.12,x=>{const n=rnd(),h=n-p;p=n;return h*.6*Math.exp(-x*d)},g,{pan:.25,rv:.15})}
const clap=(t,g=.16)=>{const l=lp();let p=0;add(t,.25,x=>{const n=rnd(),y=l(n,3800);const h=y-p;p+=h*.12;return h*(Math.exp(-x*22)+.5*Math.exp(-Math.abs(x-.012)*300))},g,{rv:.5})}
const pluck=(t,m,g=.12,pan=0,br=1)=>{const F=f(m),l=lp();add(t,.6,x=>l(saw(F*x,F/SR)*.6+sin(F*x)*.5,300+3200*br*Math.exp(-x*11))*Math.exp(-x*6.5)*Math.min(1,x*500),g,{pan,rv:.45,to:duck})}
const bass=(t,m,len=.22,g=.3)=>{const F=f(m),l=lp();add(t,len+.05,x=>l(saw(F*x,F/SR)*.5+sin(F*x)*.8,160+520*Math.exp(-x*12))*Math.min(1,x*300)*Math.min(1,Math.max(0,(len+.05-x)*30)),g,{to:duck})}
const pad=(t,len,ms,g=.05,c=900)=>ms.forEach((m,i)=>[-.07,.07].forEach((dt,j)=>{const F=f(m+dt),l=lp();add(t,len+.4,x=>l(saw(F*x+i*.31+j*.5,F/SR),c)*Math.min(1,x/.25)*Math.min(1,Math.max(0,(len+.4-x)/.4)),g,{pan:j?.6:-.6,rv:.5,to:duck})}))
const click=(t,g=.09)=>{add(t,.05,x=>sin(1174.7*x)*Math.exp(-x*160),g,{rv:.2});add(t+.055,.05,x=>sin(880*x)*Math.exp(-x*170),g*.6,{rv:.2})}
const blip=(t,m,g=.05,pan=0)=>add(t,.4,x=>(sin(f(m)*x)+.25*sin(2*f(m)*x))*Math.exp(-x*13)*Math.min(1,x*400),g,{pan,rv:.7})
const swell=(t,len,g=.07)=>{const l=lp();let p=0;add(t,len,x=>{const y=l(rnd(),300+3500*(x/len)**2);p+=(y-p)*.03;return(y-p)*(x/len)**2},g,{rv:.4})}
const boom=(t,g=.4)=>add(t,1.6,x=>Math.sin(TAU*(36.7*x+3*(1-Math.exp(-14*x))))*Math.exp(-x*2.6)*Math.min(1,x*400),g,{rv:.15})
const C={Dm:[62,65,69,72],Bb:[58,62,65,69],F:[60,65,69,72],C:[60,64,67,71]},R={Dm:38,Bb:34,F:41,C:36}
const bar=['','','Dm','Bb','F','Dm','Dm','C','Bb','C']
// 0-2 s: the signal, alive. 2-4 s: it flatlines.
pad(0,2,C.Dm,.022,600);[0,1,2,3,2,1,2,3].forEach((k,i)=>pluck(i*.25,C.Dm[k]+12,.1,i%2?.35:-.35,.7));for(let i=0;i<4;i++)kick(i*B,.3)
boom(2,.42);add(2,2,x=>(sin(f(74)*x)+.2*sin(f(86)*x))*Math.min(1,x*80)*Math.min(1,Math.max(0,(1.95-x)*8)),.045,{rv:.4});pad(2,1.7,[50,57,62],.03,420);[3,3.5].forEach(t=>kick(t,.3));swell(3,1,.16)
// Long cut: groove 4-28 with two holes (16-18 s stuck note, 21.5-22 s unplugged), light bar 28-32, build, outro at 36 s.
const arp=[0,2,1,3,2,1,3,2],prog=['Dm','Bb','F','C','Dm','Bb','Dm','C','Bb','F','Dm','C','Bb','F','Dm','C'],mute=t=>t>=21.5&&t<22
for(let b=2;b<18;b++){const t=b*2,c=prog[b-2],st=b===8,lite=b===14||b===15,late=b>15,up=b>10?1.15:1;const pl=b===10?1.5:1.95;pad(t,st?1.95:pl,C[c],st?.018:.03*up,st?500:(late?1400:1000))
 for(let i=0;i<8;i++){const x=t+i*.25;if(mute(x)||(b===17&&i>5))continue;pluck(x,st?81:C[c][arp[(i+(b>10?b%2:0))%8]]+12,st?.075:.1,st?0:(i%2?.4:-.4),st?.5:.8+Math.min(b,12)*.04);if(!lite&&(!st||i>5))hat(x+.125,.035+.01*(i%2)+(late?.012:0));if(i%2&&!st&&!lite)bass(x,R[c]);if(b>11&&!lite&&i%4===3)pluck(x+.125,C[c][3]+24,.035,-.2,.8)}
 for(let i=0;i<4;i++){const x=t+i*B;if(mute(x)||(b===17&&i===3))continue;if(st||lite?i===0:true)kick(x,lite?.4:.62);if(i%2&&!st&&!lite)clap(x)}if(st||lite)bass(t,R[c],1.6,.26)}
swell(34.5,1.5,.2)
boom(36,.42);kick(36,.6);clap(36,.12);pad(36,3,[50,57,62,65,69,76],.036,1500);[74,77,81,86,89].forEach((m,i)=>pluck(36+i*.25,m,.1-i*.01,i%2?.5:-.5,1));bass(36,38,2.4,.26)
// effects, in key
click(7);[0,1,2,3,4,5,6].forEach(i=>blip(8+i*.25,[74,77,81,74,77,81,86][i],.045,-.5));click(16);boom(16,.3);add(16,1.9,x=>sin(f(74)*x)*Math.min(1,x*60)*Math.min(1,Math.max(0,(1.9-x)*4)),.022,{rv:.4})
click(21.5);boom(22,.25);click(24.25,.07);blip(25.25,77,.05,.1);blip(26,81,.05,.2);click(28.5,.07);for(let i=0;i<7;i++)add(29.5+i*.125,.04,x=>(sin(1174.7*x)*.5+rnd()*.3)*Math.exp(-x*220),.035,{pan:(i%2-.5)*.3,rv:.2});click(31);blip(31,86,.05);blip(34,81,.05,.3);[9.5,13.5,19.5,23.5,27.5,31.5,5.5].forEach(t=>swell(t,.5,.06));swell(33.6,.4,.05);blip(4.25,86,.05)
// sidechain, reverb, master
for(let i=0;i<N;i++){const t=i/SR,groove=(t>=4&&t<16)||(t>=18&&t<21.5)||(t>=22&&t<28)||(t>=32&&t<35.5);const g=groove?1-.45*Math.exp(-(t%B)*9):1;dry[0][i]+=duck[0][i]*g;dry[1][i]+=duck[1][i]*g}
const verb=(x,o)=>{const y=new Float32Array(N);for(const[d,g]of[[1557,.80],[1617,.79],[1491,.81],[1422,.82],[1277,.83],[1356,.82]]){const L=Math.round((d+o)*1.6),b=new Float32Array(L);let p=0,s=0;for(let i=0;i<N;i++){const v=b[p];s=v*.65+s*.35;b[p]=x[i]+s*g;p=(p+1)%L;y[i]+=v*.16}}for(const d of[225,556]){const L=d+o,b=new Float32Array(L);let p=0;for(let i=0;i<N;i++){const v=b[p],z=y[i]-.5*v;b[p]=z;y[i]=v+.5*z;p=(p+1)%L}}return y}
const V=[verb(wet[0],0),verb(wet[1],23)];let pk=0;const o=[0,1].map(c=>{let hp=0;return dry[c].map((v,i)=>{let x=v+V[c][i]*.55;hp+=(x-hp)*.0032;x-=hp;x=Math.tanh(x*1.25);x*=Math.min(1,(D-i/SR)/.8);pk=Math.max(pk,Math.abs(x));return x})})
const b=Buffer.alloc(44+N*4);b.write('RIFF');b.writeUInt32LE(36+N*4,4);b.write('WAVEfmt ',8);b.writeUInt32LE(16,16);b.writeUInt16LE(1,20);b.writeUInt16LE(2,22);b.writeUInt32LE(SR,24);b.writeUInt32LE(SR*4,28);b.writeUInt16LE(4,32);b.writeUInt16LE(16,34);b.write('data',36);b.writeUInt32LE(N*4,40)
for(let i=0;i<N;i++)for(let c=0;c<2;c++)b.writeInt16LE(Math.round(o[c][i]/pk*.89*32767),44+i*4+c*2)
fs.writeFileSync(import.meta.dirname+'/music-long.wav',b);console.log('peak',pk)
