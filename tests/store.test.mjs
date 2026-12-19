import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import {Store} from "../server/store.mjs";
test("db.json mantém dados após recriação e não publica transação falha",()=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),"liga-store-"));try{
  const seed=[{name:"Teste",overall:0,position:"ND",active:true,image_url:null}];const store=new Store(dir,seed),id=store.state.players[0].id;
  store.transact(s=>{s.players[0].overall=75;return {changed:true}});
  assert.throws(()=>store.transact(s=>{s.players[0].overall=99;throw Error("falha")}),/falha/);
  const restored=new Store(dir,seed);assert.equal(restored.state.players[0].id,id);assert.equal(restored.state.players[0].overall,75);
 }finally{fs.rmSync(dir,{recursive:true,force:true})}
});
