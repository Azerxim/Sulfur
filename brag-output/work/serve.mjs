import http from 'http';import fs from 'fs';import path from 'path'
const here=import.meta.dirname,root=path.resolve(here,'../../out/renderer')
const css='<style>*,*::before,*::after{transition:none!important;animation:none!important;caret-color:transparent!important}html,body{overflow:hidden}*::-webkit-scrollbar{display:none}</style>'
export const start=port=>http.createServer((q,r)=>{const u=decodeURIComponent(q.url.split('?')[0]);const type=u.endsWith('js')?'text/javascript':u.endsWith('.css')?'text/css':u.endsWith('.json')?'application/json':u.endsWith('.png')?'image/png':'text/html'
 if(u==='/app')return r.writeHead(200,{'content-type':'text/html'}).end(fs.readFileSync(root+'/index.html','utf8').replace(/<meta\s+http-equiv[^>]*>/,'').replace('<head>','<head><script src="/mock.js"></script>'+css))
 const f=u.startsWith('/assets/')?path.join(root,u):path.join(here,u==='/'?(process.env.STAGE||'stage.html'):u);if(![root,here].some(d=>f.startsWith(d))||!fs.existsSync(f))return r.writeHead(404).end()
 r.writeHead(200,{'content-type':type,'cache-control':'no-store'}).end(fs.readFileSync(f))}).listen(port,'127.0.0.1')
