import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import {initialState,applyRpc,tick,query,editPlayer} from "../server/engine.mjs";
const seed=JSON.parse(fs.readFileSync(new URL("../server/seed.json",import.meta.url),"utf8"));
const setup=()=>{
 let n=0,now=1700000000000;
 const id=()=>String(++n).padStart(12,"0")+"-1234-4000-8000-123456789abc";
 const ctx=()=>({id,now}),s=initialState(seed,id,now);
 const users=["a","b","c"].map(id=>({id,admin:false}));
 const call=(u,name,args={})=>applyRpc(s,u,name,args,ctx());
 const advance=(ms)=>{now+=ms;return tick(s,now)};
 const create=(overrides={})=>call(users[0],"create_room",{p_name:"Teste",p_nick:"A",p_team:"Equipe A",p_budget:100,p_size:5,p_seconds:5,p_min:1,p_increment:1,p_extension:0,p_max:3,...overrides});
 return {s,users,call,advance,create,ctx};
};
test("seed: 18 jogadores sem notas ou posições inventadas",()=>{const {s}=setup();assert.equal(s.players.length,18);assert.equal(new Set(s.players.map(p=>p.id)).size,18);assert.ok(s.players.every(p=>p.overall===0&&p.position==="ND"));});
test("três treinadores, lances, reserva de orçamento, encerramento e campeonato com zero overall",()=>{
 const {s,users:[a,b,c],call,advance,create}=setup();const code=create().data,r=s.rooms[0],p_room=r.id;
 call(b,"join_room",{p_code:code,p_nick:"B",p_team:"Equipe B"});call(c,"join_room",{p_code:code,p_nick:"C",p_team:"Equipe C"});
 assert.throws(()=>call(b,"start_auction",{p_room}),/anfitrião/);
 call(b,"toggle_ready",{p_room});call(c,"toggle_ready",{p_room});call(a,"start_auction",{p_room});
 const p_lot=r.current_lot;
 assert.throws(()=>call(a,"place_bid",{p_room,p_lot,p_amount:97}),/orçamento/);
 call(a,"place_bid",{p_room,p_lot,p_amount:4});assert.throws(()=>call(b,"place_bid",{p_room,p_lot,p_amount:4}),/Lance inválido/);
 call(b,"place_bid",{p_room,p_lot,p_amount:5});assert.throws(()=>call(b,"place_bid",{p_room,p_lot,p_amount:6}),/lidera/);
 advance(5000);assert.equal(s.team_players[0].price,5);assert.equal(s.room_members.find(m=>m.user_id==="b").balance,95);
 assert.throws(()=>call(c,"place_bid",{p_room,p_lot,p_amount:6}),/encerrado/);
 for(let i=0;i<20&&r.status==="auction";i++)advance(5000);
 assert.equal(r.status,"lineup");assert.equal(s.team_players.length,15);assert.equal(new Set(s.team_players.map(t=>t.lot)).size,15);
 for(const m of s.room_members){assert.equal(s.team_players.filter(t=>t.member_id===m.id).length,5);assert.ok(m.balance>=0)}
 call(b,"toggle_ready",{p_room});call(c,"toggle_ready",{p_room});call(a,"start_competition",{p_room});
 for(let i=0;i<10&&r.status==="competition";i++)advance(61000);
 assert.equal(r.status,"finished");assert.equal(s.matches.length,3);assert.ok(s.matches.every(m=>m.status==="finished"&&Number.isFinite(m.home_goals)&&Number.isFinite(m.away_goals)));
 assert.equal(s.match_events.length,45);
});
test("controle de sala e administração",()=>{
 const {s,users:[a,b],create,call,ctx}=setup();create();const r=s.rooms[0];
 assert.deepEqual(query(s,b,"rooms"),[]);assert.throws(()=>call(b,"send_message",{p_room:r.id,p_body:"oi"}),/sem acesso/);
 assert.throws(()=>editPlayer(s,b,"update",{overall:99},s.players[0].id,ctx()),/administração/);
 const admin={id:"admin",admin:true};editPlayer(s,admin,"update",{overall:99},s.players[0].id,ctx());assert.equal(s.players[0].overall,99);
 assert.throws(()=>editPlayer(s,admin,"update",{overall:100},s.players[0].id,ctx()),/Overall/);
 assert.throws(()=>create({p_max:16}),/insuficientes/);
});
