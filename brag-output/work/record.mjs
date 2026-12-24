// Records a real session of Sulfur (Electron, isolated profile) through the UI served in headless Chrome.
import http from 'http';import fs from 'fs';import path from 'path';import{spawn}from'child_process';import{connect,page,sleep}from'./cdp.mjs'
const root=path.resolve(import.meta.dirname,'../../out/renderer')
const el=await connect(await page(9777));const log=[];const clients=new Set();const T0=Date.now()
await el.send('Runtime.addBinding',{name:'__evt'})
el.on(m=>{if(m.method==='Runtime.bindingCalled'){const{c,p}=JSON.parse(m.params.payload);log.push({t:Date.now(),k:'e',c,p});clients.forEach(r=>r.write(`data: ${JSON.stringify({c,p})}\n\n`))}})
const subs=new Set(),reads=new Map()
const call=async(c,a,quiet)=>{const t=Date.now();const r=await el.evalJs(`window.sulfur.invoke(${JSON.stringify(c)},...${JSON.stringify(a)}).then(d=>({d}),e=>({e:e.message}))`);log.push({t:Date.now(),k:'i',c,a,r});
 if(/(status|values|points|targets|load|info|state|disabled|rejected|installed|packages|statusChannels|nodeStatus|debug)$/i.test(c))reads.set(c+JSON.stringify(a),[c,a]);return r}
const shim=`window.sulfur={initialPreferences:{language:'en',theme:'dark'},invoke:async(c,...a)=>{const r=await(await fetch('/ipc',{method:'POST',body:JSON.stringify({c,a})})).json();if(r.e)throw new Error(r.e);return r.d},on:(c,f)=>{(window.__l??=[]).push([c,f]);fetch('/sub',{method:'POST',body:c});return()=>{window.__l=window.__l.filter(x=>x[1]!==f)}}};new EventSource('/ev').onmessage=m=>{const{c,p}=JSON.parse(m.data);(window.__l??[]).forEach(([k,f])=>k===c&&f(p))};document.documentElement.dataset.theme='dark'`
const body=q=>new Promise(r=>{let s='';q.on('data',d=>s+=d).on('end',()=>r(s))})
const srv=http.createServer(async(q,r)=>{const u=q.url.split('?')[0]
 if(u==='/ipc'){const{c,a}=JSON.parse(await body(q));return r.end(JSON.stringify(await call(c,a)))}
 if(u==='/sub'){const c=await body(q);if(!subs.has(c)){subs.add(c);await el.evalJs(`void window.sulfur.on(${JSON.stringify(c)},p=>__evt(JSON.stringify({c:${JSON.stringify(c)},p})))`)}return r.end()}
 if(u==='/ev'){r.writeHead(200,{'content-type':'text/event-stream'});clients.add(r);return}
 if(u==='/')return r.writeHead(200,{'content-type':'text/html'}).end(fs.readFileSync(root+'/index.html','utf8').replace(/<meta\s+http-equiv[^>]*>/,'').replace('<head>','<head><script>'+shim+'</script>'))
 const f=path.join(root,u);if(!f.startsWith(root)||!fs.existsSync(f))return r.writeHead(404).end();r.writeHead(200,{'content-type':u.endsWith('.js')?'text/javascript':u.endsWith('.css')?'text/css':'application/octet-stream'}).end(fs.readFileSync(f))}).listen(9780,'127.0.0.1')
const ch=spawn('google-chrome',['--headless=new','--remote-debugging-port=9781','--user-data-dir=/tmp/claude-1000/s/320052732922/scratchpad/chrome-rec','--no-first-run','--window-size=1400,900','http://127.0.0.1:9780/'],{stdio:'ignore'});await sleep(3500)
const b=await connect(await page(9781))
const click=async(t,all)=>{const n=await b.evalJs(`(()=>{const e=[...document.querySelectorAll('button')].filter(b=>!b.disabled&&b.innerText.trim().replace(/\\n.*/s,'')===${JSON.stringify(t)});${all?'e.forEach(x=>x.click())':'e[0]?.click()'};return e.length})()`);console.log(((Date.now()-T0)/1000).toFixed(1),'click',t,n);return n}
const marks={};const mark=n=>marks[n]=Date.now()
const shot=async n=>fs.writeFileSync('/tmp/claude-1000/s/320052732922/scratchpad/run/'+n+'.png',Buffer.from((await b.send('Page.captureScreenshot')).data,'base64'))
let polling=true;const poll=(async()=>{while(polling){for(const[c,a]of[...reads.values()])await call(c,a).catch(()=>{});await sleep(1200)}})()
for(const p of['OPC UA','Simulator','Fault injection (3)','Trends','OPC UA']){await click(p);await sleep(700)}
mark('idle');await sleep(1500)
mark('opcuaStart');await click('Start');await sleep(4500)
await click('Trends');await sleep(400);mark('trends');await click('Record');const t1=Date.now()
for(const p of['Modbus','Siemens S7','MQTT','SNMP','HTTP / REST','CoAP / LwM2M','DNS']){await click(p);await sleep(400);mark('start:'+p);await click('Start');await sleep(400)}
await click('Trends');await sleep(Math.max(0,31000-(Date.now()-t1)))
await click('Simulator');await sleep(400);await click('Fault injection (3)');await sleep(500)
mark('freeze');await click('Activate');await sleep(1000);await click('Trends');await sleep(15000);await shot('r-trends1')
await click('Simulator');await sleep(400);await click('Fault injection (3)');await sleep(300);await click('Stop');mark('unfreeze');await sleep(600)
await click('Flows (1)');await sleep(500);await click('Deploy');await sleep(1300);mark('inject');await call('simulator:flows:inject',['n-1']);await sleep(4000);await shot('r-flow')
await click('Overview');await sleep(1300);await shot('r-home')
polling=false;await poll
fs.writeFileSync(import.meta.dirname+'/session.raw.json',JSON.stringify({marks,log}));console.log(log.length,marks)
b.close();el.close();ch.kill();process.exit()
