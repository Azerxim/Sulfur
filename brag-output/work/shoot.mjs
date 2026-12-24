import{start}from'./serve.mjs';import{connect,page,sleep}from'./cdp.mjs';import{spawn}from'child_process';import fs from'fs'
export async function open(port){const srv=start(port);const dir='/tmp/claude-1000/s/320052732922/scratchpad/chrome-'+port;fs.rmSync(dir,{recursive:true,force:true});const ch=spawn('google-chrome',['--headless=new',`--remote-debugging-port=${port+100}`,'--user-data-dir='+dir,'--no-first-run','--hide-scrollbars','--window-size=1920,1080','about:blank'],{stdio:'ignore'})
 let c;for(let i=0;i<40&&!c;i++){await sleep(200);try{c=await connect(await page(port+100))}catch{}}
 c.on(m=>{if(m.method==='Runtime.exceptionThrown')console.log('EXC',m.params.exceptionDetails.exception?.description?.slice(0,300)??m.params.exceptionDetails.text)})
 await c.send('Runtime.enable');await c.send('Page.enable');await c.send('Emulation.setDeviceMetricsOverride',{width:1920,height:1080,deviceScaleFactor:1,mobile:false});await c.send('Page.navigate',{url:`http://127.0.0.1:${port}/`});await sleep(500);await c.evalJs('READY')
 return{c,seek:t=>c.evalJs(`seek(${t})`),shot:async()=>Buffer.from((await c.send('Page.captureScreenshot',{format:'png'})).data,'base64'),close:()=>{ch.kill();srv.close();srv.closeAllConnections()}}}
if(process.argv[1].endsWith("shoot.mjs")&&process.argv[2]){const ts=process.argv[2].split(',').map(Number),o='/tmp/claude-1000/s/320052732922/scratchpad/stills';fs.mkdirSync(o,{recursive:true});const p=await open(+(process.argv[3]||9800))
 for(const t of ts){await p.seek(t);fs.writeFileSync(`${o}/${t.toFixed(2).padStart(5,'0')}.png`,await p.shot())}
 console.log(await p.c.evalJs('[window.YF,JSON.stringify(window.CROP)]'),'miss',await p.c.evalJs('[...(window.MISS||[])]'),'rf',await p.c.evalJs('window.RF'));p.close();process.exit()}
