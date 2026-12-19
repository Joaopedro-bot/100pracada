import fs from "node:fs";
import path from "node:path";
import {randomUUID} from "node:crypto";
import {initialState} from "./engine.mjs";
export class Store {
 constructor(directory,seed){
  this.directory=path.resolve(directory);fs.mkdirSync(this.directory,{recursive:true,mode:0o700});
  this.file=path.join(this.directory,"db.json");
  if(fs.existsSync(this.file)){this.state=JSON.parse(fs.readFileSync(this.file,"utf8"));if(this.state.schema!==1||!Array.isArray(this.state.players)||!Array.isArray(this.state.sessions))throw new Error("db.json inválido; não foi sobrescrito. Restaure um backup.");}
  else {this.state=initialState(seed,randomUUID);this.persist(this.state)}
 }
 persist(value){const tmp=this.file+".tmp";let fd;try{fd=fs.openSync(tmp,"w",0o600);fs.writeFileSync(fd,JSON.stringify(value,null,2)+"\n","utf8");fs.fsyncSync(fd);fs.closeSync(fd);fd=undefined;fs.renameSync(tmp,this.file)}finally{if(fd!==undefined)fs.closeSync(fd)}}
 transact(fn){const draft=structuredClone(this.state);const result=fn(draft);if(result.changed){this.persist(draft);this.state=draft}return result}
}
