import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import net from "node:net";
import {spawn} from "node:child_process";
import {io} from "socket.io-client";
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
const availablePort=()=>new Promise((resolve,reject)=>{const s=net.createServer();s.on("error",reject);s.listen(0,"127.0.0.1",()=>{const port=s.address().port;s.close(()=>resolve(port))})});
test("API: três sessões, sala privada, socket e leilão sem host conectado",{timeout:30000},async()=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),"liga-api-"));const port=await availablePort(),base="http://127.0.0.1:"+port;let log="",socket;
 const child=spawn(process.execPath,["server/index.mjs"],{env:{...process.env,PORT:String(port),DATA_DIR:dir,ADMIN_EMAIL:"admin@example.invalid",ADMIN_PASSWORD:"test-password-long"},stdio:["ignore","pipe","pipe"]});
 child.stdout.on("data",d=>log+=d);child.stderr.on("data",d=>log+=d);
 const request=async(route,token,body,method=body===undefined?"GET":"POST")=>{const response=await fetch(base+route,{method,headers:{...(token?{Authorization:"Bearer "+token}:{}),"Content-Type":"application/json"},body:body===undefined?undefined:JSON.stringify(body)});return {status:response.status,body:await response.json()}};
 try{
  let healthy=false;for(let i=0;i<100;i++){try{healthy=(await fetch(base+"/health")).ok;if(healthy)break}catch{}await sleep(100)}assert.ok(healthy,log);
  const tokens=[];for(let i=0;i<4;i++){const res=await request("/api/auth/guest",null,{});assert.equal(res.status,200);tokens.push(res.body.token)}
  const [a,b,c,d]=tokens;
  const players=await request("/api/players",a);assert.equal(players.body.data.length,18);
  const rpc=async(u,name,args)=>request("/api/rpc/"+name,u,args);
  const created=await rpc(a,"create_room",{p_name:"Teste",p_nick:"A",p_team:"A",p_budget:100,p_size:2,p_seconds:5,p_min:1,p_increment:1,p_extension:0,p_max:3});assert.equal(created.status,200);
  const code=created.body.data,room=(await request("/api/rooms/"+code,a)).body.data.room,p_room=room.id;
  assert.equal((await request("/api/rooms/"+code,d)).body.data,null);
  assert.equal((await rpc(b,"join_room",{p_code:code,p_nick:"B",p_team:"B"})).status,200);
  assert.equal((await rpc(c,"join_room",{p_code:code,p_nick:"C",p_team:"C"})).status,200);
  socket=io(base,{auth:{token:b},autoConnect:false});
  await new Promise((resolve,reject)=>{const timer=setTimeout(()=>reject(Error("Socket não conectou")),5000);socket.on("connect",()=>{clearTimeout(timer);socket.emit("subscribe",p_room);resolve()});socket.on("connect_error",reject);socket.connect()});
  await sleep(200);
  const update=new Promise((resolve,reject)=>{const t=setTimeout(()=>reject(Error("Sem notificação Socket.IO")),5000);socket.once("room:update",()=>{clearTimeout(t);resolve()})});
  assert.equal((await rpc(b,"toggle_ready",{p_room})).status,200);await update;
  await rpc(c,"toggle_ready",{p_room});await rpc(a,"start_auction",{p_room});
  const state=(await request("/api/rooms/"+code,b)).body.data;const p_lot=state.room.current_lot;
  const concurrent=await Promise.all([rpc(a,"place_bid",{p_room,p_lot,p_amount:5}),rpc(c,"place_bid",{p_room,p_lot,p_amount:5})]);assert.deepEqual(concurrent.map(r=>r.status).sort(),[200,400]);
  const nonAdmin=await request("/api/players/"+players.body.data[0].id,b,{overall:99},"PATCH");assert.equal(nonAdmin.status,403);
  await sleep(5800);
  const after=(await request("/api/rooms/"+code,c)).body.data;assert.equal(after.acquisitions.length,1);assert.equal(after.acquisitions[0].price,5);assert.notEqual(after.room.current_lot,p_lot);
  const persisted=JSON.parse(fs.readFileSync(path.join(dir,"db.json"),"utf8"));assert.equal(persisted.team_players.length,1);
 }finally{socket?.disconnect();if(child.exitCode===null){child.kill("SIGTERM");await Promise.race([new Promise(r=>child.once("exit",r)),sleep(3000)]);if(child.exitCode===null)child.kill("SIGKILL")}fs.rmSync(dir,{recursive:true,force:true})}
});
