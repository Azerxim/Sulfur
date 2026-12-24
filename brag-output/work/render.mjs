import{open}from'./shoot.mjs';import fs from'fs';const[,,a,b,port]=process.argv;const F=process.env.FR;process.argv.length=2
const p=await open(+port);for(let i=a*30;i<b*30;i++){await p.seek(i/30);fs.writeFileSync(`${F}/${String(i).padStart(4,'0')}.png`,await p.shot())}p.close();process.exit()
