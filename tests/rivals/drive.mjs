// node drive.mjs hosts arms scenarios trials
import {createHash} from "node:crypto";
import {spawn} from 'node:child_process'; import {existsSync,rmSync,appendFileSync} from 'node:fs';
const [hosts,arms,cases,trials]=process.argv.slice(2).map(s=>s.split(','));
const limit={sol:8,opus:6,haiku:6,flash:12};
const once=k=>new Promise(r=>{const p=spawn('node',['run.mjs',...k],{stdio:['ignore','pipe','pipe']});let o='';p.stdout.on('data',x=>o+=x);p.stderr.on('data',x=>o+=x);p.on('close',c=>r([c,o]))});
await Promise.all(hosts.map(async h=>{const q=[];for(const t of trials)for(const c of cases)for(const a of arms)q.push([h,c,a,t]);
 let done=0,bad=0;
 await Promise.all(Array.from({length:limit[h]},async()=>{while(q.length){const k=q.shift(),n=k.join('-');if(existsSync(`results/${n}.json`)){done++;continue}
  let ok=false;for(let i=0;i<3&&!ok;i++){rmSync(`../iso/${createHash("sha256").update(n).digest("hex").slice(0,12)}`,{recursive:true,force:true});const [c,o]=await once(k);ok=c===0;if(!ok)appendFileSync('failures.log',n+' '+(o.match(/Error: .*/)||[o.slice(-300)])[0]+'\n')}
  ok?done++:bad++}}));console.log(h,'done',done,'failed',bad)}));
