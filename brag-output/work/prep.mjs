import fs from 'fs';import os from 'os'
const HOST=os.hostname().split('.')[0]
const raw=fs.readFileSync('session.raw.json','utf8').replace(new RegExp(HOST+'[a-z.]*','gi'),'plant-sim').replace(/192\.168\.\d+\.\d+/g,'192.0.2.10')
const {marks,log}=JSON.parse(raw);const inv={},ev=[],rows=new Map()
for(const x of log){
 if(x.k==='i'){ if(x.c==='trends:data'||x.c==='system:adapters')continue
  if(x.c==='system:info'&&x.r.d){x.r.d.interfaces=[{name:'eth0',internal:false,mac:'02:00:00:00:00:01',addresses:[{family:'IPv4',address:'192.0.2.10',netmask:'255.255.255.0',cidr:'192.0.2.10/24',internal:false}]}];x.r.d.platform='Linux'}
  const e={t:x.t,r:x.r};const k=x.c+JSON.stringify(x.a);const L=(inv[k]??=[]);if(!L.length||JSON.stringify(L.at(-1).r)!==JSON.stringify(e.r))L.push(e);(inv[x.c+'*']??=[]).push(e)
 }else{ev.push({t:x.t,c:x.c,p:x.p});if(x.c==='trends:samples')x.p.rows.forEach(r=>rows.set(r.t,r))}}
for(const k in inv)if(k.endsWith('*')){inv[k]=inv[k].filter((e,i,a)=>!i||JSON.stringify(e.r)!==JSON.stringify(a[i-1].r)).slice(0,40)}
const run=ev.find(e=>e.c==='opcua:server:status'&&e.t>=marks.opcuaStart&&JSON.stringify(e.p).includes('"running":true')).t
const fz=ev.find(e=>e.c==='simulator:status'&&e.t>=marks.freeze&&e.p.faults.length).t
// scene 3 : the seven other servers come up on the beat instead of over ~6 s
const names=['modbus','s7','http','mqtt','snmp','dns','coap'];const evA=ev.filter(e=>e.t<=run+7000&&e.c.startsWith('opcua'))
names.forEach((n,i)=>{const e=ev.find(e=>e.c.startsWith(n+':')&&/status/.test(e.c)&&JSON.stringify(e.p).includes('"running":true'));if(!e)return console.log('no event',n);evA.push({...e,t:run+1000+i*250})})
evA.sort((a,b)=>a.t-b.t)
const M={...marks,run,fz}
fs.writeFileSync('session.json',JSON.stringify({marks:M,inv,ev,evA,rows:[...rows.values()].sort((a,b)=>a.t-b.t)}))
console.log(M,ev.length,rows.size,(fz-[...rows.keys()][0])/1000,([...rows.keys()].at(-1)-fz)/1000,Object.values(ev.filter(e=>e.c==='simulator:flows:nodeStatus').map(e=>[(e.t-marks.inject)/1000,JSON.stringify(e.p).slice(0,140)])).slice(0,60).filter((x,i,a)=>i<4||i>a.length-8))
if(new RegExp(HOST+'|192\\.168','i').test(fs.readFileSync('session.json','utf8')))throw 'leak'
