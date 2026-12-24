export async function connect(url){const ws=new WebSocket(url);await new Promise(r=>ws.onopen=r);let id=0;const p=new Map(),ev=[];ws.onmessage=m=>{const d=JSON.parse(m.data);if(d.id){const q=p.get(d.id);p.delete(d.id);d.error?q[1](new Error(JSON.stringify(d.error))):q[0](d.result)}else ev.forEach(f=>f(d))};
const send=(method,params={},sessionId)=>new Promise((a,b)=>{p.set(++id,[a,b]);ws.send(JSON.stringify({id,method,params,sessionId}))});
const evalJs=async e=>{const r=await send('Runtime.evaluate',{expression:e,awaitPromise:true,returnByValue:true});if(r.exceptionDetails)throw new Error(r.exceptionDetails.exception?.description??r.exceptionDetails.text);return r.result.value};
return{send,evalJs,on:f=>ev.push(f),close:()=>ws.close()}}
export const page=async port=>(await(await fetch(`http://localhost:${port}/json/list`)).json()).find(t=>t.type==='page').webSocketDebuggerUrl
export const sleep=t=>new Promise(r=>setTimeout(r,t))
