import assert from "node:assert/strict";
import {spawn} from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import net from "node:net";
import {io} from "socket.io-client";
const pause=ms=>new Promise(r=>setTimeout(r,ms));
const port=await new Promise((resolve,reject)=>{const server=net.createServer();server.on("error",reject);server.listen(0,"127.0.0.1",()=>{const port=server.address().port;server.close(()=>resolve(port))})});
const folder=fs.mkdtempSync(path.join(os.tmpdir(),"liga-site-")),origin="http://127.0.0.1:"+port;
const child=spawn(process.execPath,["server/index.mjs","--site"],{env:{...process.env,PORT:String(port),DATA_DIR:folder},stdio:["ignore","pipe","pipe"]});
let log="",socket;
child.stdout.on("data",d=>log+=d);child.stderr.on("data",d=>log+=d);
try{
 let ready=false;for(let i=0;i<100;i++){try{if((await fetch(origin+"/health")).ok){ready=true;break}}catch{}await pause(100)}assert.ok(ready,log);
 const homepage=await fetch(origin+"/?s=DEMO");assert.equal(homepage.status,200);const html=await homepage.text();assert.match(html,/Liga da Galera/i);
 const asset=html.match(/src="(\/_next\/static\/[^"]+\.js)"/)?.[1];assert.ok(asset,"JS asset missing");assert.equal((await fetch(origin+asset)).status,200);
 const guest=await fetch(origin+"/api/auth/guest",{method:"POST",headers:{Origin:origin,"Content-Type":"application/json"},body:"{}"});assert.equal(guest.status,200);const {token}=await guest.json();
 const players=await fetch(origin+"/api/players",{headers:{Authorization:"Bearer "+token,Origin:origin}});assert.equal(players.status,200);assert.equal((await players.json()).data.length,18);
 socket=io(origin,{auth:{token},extraHeaders:{Origin:origin},autoConnect:false});
 await new Promise((resolve,reject)=>{const timer=setTimeout(()=>reject(Error("Socket não conectou")),5000);socket.on("connect",()=>{clearTimeout(timer);resolve()});socket.on("connect_error",e=>{clearTimeout(timer);reject(e)});socket.connect()});
 console.log("OK: página, JS, API e Socket.IO no mesmo endereço");
}finally{socket?.disconnect();if(child.exitCode===null){child.kill("SIGTERM");await Promise.race([new Promise(r=>child.once("exit",r)),pause(3000)]);if(child.exitCode===null)child.kill("SIGKILL")}fs.rmSync(folder,{recursive:true,force:true})}
