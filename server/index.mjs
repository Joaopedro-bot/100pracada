import express from "express";
import cors from "cors";
import {createServer} from "node:http";
import {Server} from "socket.io";
import {randomUUID,randomBytes,createHash,timingSafeEqual} from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import {fileURLToPath} from "node:url";
import {Store} from "./store.mjs";
import {GameError,applyRpc,tick,query,inRoom,editPlayer} from "./engine.mjs";
const base=path.dirname(fileURLToPath(import.meta.url));
const dataDirectory=process.env.DATA_DIR||path.join(base,"..","data");
const port=Number(process.env.PORT||3000);
const serveSite=process.argv.includes("--site");
const siteRoot=path.join(base,"..","out");
if(serveSite&&!fs.existsSync(path.join(siteRoot,"index.html")))throw new Error("Interface não compilada. Execute npm run build antes de npm start.");
const origins=[`http://localhost:${port}`,`http://127.0.0.1:${port}`,process.env.RENDER_EXTERNAL_URL,...(process.env.FRONTEND_ORIGIN||"").split(",")].map(x=>x?.trim().replace(/\/$/,"")).filter(Boolean);
const seed=JSON.parse(fs.readFileSync(path.join(base,"seed.json"),"utf8"));
const store=new Store(dataDirectory,seed);
const imageDir=path.join(store.directory,"images");fs.mkdirSync(imageDir,{recursive:true,mode:0o700});
const allowedOrigin=origin=>!origin||origins.includes(origin);
const app=express();app.disable("x-powered-by");
app.use(cors({origin:(origin,cb)=>allowedOrigin(origin)?cb(null,true):cb(new GameError("Origem não autorizada",403)),methods:["GET","POST","PATCH","OPTIONS"],allowedHeaders:["Content-Type","Authorization"]}));
app.use(express.json({limit:"80kb"}));
app.use("/api",(_req,res,next)=>{res.setHeader("Cache-Control","no-store");next()});
const http=createServer(app);const io=new Server(http,{cors:{origin:(origin,cb)=>allowedOrigin(origin)?cb(null,true):cb(new Error("Origem não autorizada")),methods:["GET","POST"]},maxHttpBufferSize:8192,allowRequest:(req,cb)=>cb(null,allowedOrigin(req.headers.origin))});
const hash=x=>createHash("sha256").update(x).digest("hex");
const matchesSecret=(a,b)=>typeof a==="string"&&typeof b==="string"&&timingSafeEqual(Buffer.from(hash(a),"hex"),Buffer.from(hash(b),"hex"));
const context=()=>({id:randomUUID,now:Date.now()});
const findSession=token=>typeof token==="string"&&token.length===64?store.state.sessions.find(s=>s.tokenHash===hash(token)&&s.expiresAt>Date.now()):null;
const publicSession=s=>({user:{id:s.userId}});
const actor=s=>({id:s.userId,admin:s.admin===true});
const requireSession=(req,res,next)=>{const authorization=req.headers.authorization||"";const s=findSession(authorization.startsWith("Bearer ")?authorization.slice(7):null);if(!s)return res.status(401).json({error:"Sessão expirada ou inválida"});req.session=s;req.actor=actor(s);next()};
const issue=(admin=false)=>{
 const token=randomBytes(32).toString("hex");
 const userId=admin?"admin:"+hash(process.env.ADMIN_EMAIL.trim().toLowerCase()).slice(0,24):randomUUID();
 const session={userId,admin,tokenHash:hash(token),expiresAt:Date.now()+(admin?12*3600*1000:30*86400*1000)};
 store.transact(s=>{s.sessions=s.sessions.filter(x=>x.expiresAt>Date.now());s.sessions.push(session);return {changed:true}});
 return {token,session:publicSession(session)};
};
const limits=new Map();
function limit(key,max,window){return (req,res,next)=>{const now=Date.now(),k=key+":"+req.ip;let slot=limits.get(k);if(!slot||slot.until<=now){slot={count:0,until:now+window};limits.set(k,slot)}slot.count++;if(slot.count>max)return res.status(429).json({error:"Muitas solicitações. Aguarde e tente novamente."});next()}}
const limitGC=setInterval(()=>{for(const [key,v] of limits)if(v.until<Date.now())limits.delete(key)},60000);limitGC.unref();
const emit=roomId=>{if(roomId)io.to("room:"+roomId).emit("room:update")};
app.get("/health",(_req,res)=>res.json({ok:true}));
app.post("/api/auth/guest",limit("guest",50,3600000),(_req,res)=>res.json(issue()));
app.post("/api/auth/login",limit("login",10,900000),(req,res)=>{
 const email=process.env.ADMIN_EMAIL,password=process.env.ADMIN_PASSWORD;
 if(!email||!password||password.length<12)throw new GameError("Administração não configurada; defina ADMIN_EMAIL e ADMIN_PASSWORD (mínimo 12 caracteres).",503);
 const userEmail=typeof req.body?.email==="string"?req.body.email.trim().toLowerCase():null;
 if(!matchesSecret(userEmail,email.trim().toLowerCase())||!matchesSecret(req.body?.password,password))throw new GameError("E-mail ou senha inválidos",401);
 res.json(issue(true));
});
app.get("/api/auth/session",requireSession,(req,res)=>res.json({session:publicSession(req.session)}));
app.post("/api/auth/logout",requireSession,(req,res)=>{
 const tokenHash=req.session.tokenHash;store.transact(s=>{s.sessions=s.sessions.filter(x=>x.tokenHash!==tokenHash);return {changed:true}});
 io.in("session:"+tokenHash).disconnectSockets(true);res.json({ok:true});
});
app.get("/api/players",requireSession,(req,res)=>res.json({data:query(store.state,req.actor,"players",{order:{key:"name"}})}));
app.get("/api/rooms/:code",requireSession,(req,res)=>{
 const s=store.state,u=req.actor,r=query(s,u,"rooms",{eq:{code:req.params.code.toUpperCase()},single:true});if(!r)return res.json({data:null});
 const id=r.id,byRoom=(table,opts={})=>query(s,u,table,{...opts,eq:{room_id:id}});
 const matches=byRoom("matches"),live=matches.find(m=>m.status==="live");
 const data={room:r,members:byRoom("room_members"),lots:byRoom("room_player_pool",{order:{key:"lot"}}),acquisitions:byRoom("team_players"),bids:byRoom("bids",{order:{key:"id",ascending:false},limit:100}),messages:byRoom("room_messages",{order:{key:"id",ascending:false},limit:50}).reverse(),matches,events:live?query(s,u,"match_events",{eq:{match_id:live.id},order:{key:"minute",ascending:false}}):[]};
 res.json({data});
});
app.post("/api/rpc/:name",requireSession,(req,res)=>{
 const result=store.transact(s=>applyRpc(s,req.actor,req.params.name,req.body||{},context()));
 if(result.changed)emit(result.roomId);res.json({data:result.data});
});
app.post("/api/players",requireSession,(req,res)=>{
 if(req.body?.image_url&&!findImage(req.body.image_url))throw new GameError("Imagem não encontrada");
 const result=store.transact(s=>({data:editPlayer(s,req.actor,"insert",req.body,null,context()),changed:true}));res.status(201).json({data:result.data});
});
app.patch("/api/players/:id",requireSession,(req,res)=>{
 if(req.body?.image_url&&!findImage(req.body.image_url))throw new GameError("Imagem não encontrada");
 const result=store.transact(s=>({data:editPlayer(s,req.actor,"update",req.body,req.params.id,context()),changed:true}));res.json({data:result.data});
});
const imageTypes={"image/jpeg":".jpg","image/png":".png","image/webp":".webp"};
const validKey=k=>typeof k==="string"&&/^[a-f0-9-]{36}$/.test(k);
function findImage(key){if(!validKey(key))return null;for(const [mime,ext] of Object.entries(imageTypes)){const file=path.join(imageDir,key+ext);if(fs.existsSync(file))return {file,mime}}return null}
function imageMagic(buf,mime){
 if(!Buffer.isBuffer(buf)||buf.length<12)return false;
 if(mime==="image/jpeg")return buf[0]===0xff&&buf[1]===0xd8&&buf[2]===0xff;
 if(mime==="image/png")return buf.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10]));
 return mime==="image/webp"&&buf.toString("ascii",0,4)==="RIFF"&&buf.toString("ascii",8,12)==="WEBP";
}
app.post("/api/images/:key",requireSession,express.raw({type:["image/jpeg","image/png","image/webp"],limit:"5mb"}),(req,res)=>{
 if(!req.actor.admin)throw new GameError("Apenas administração",403);
 const key=req.params.key,mime=req.headers["content-type"]?.split(";")[0];
 if(!validKey(key)||!imageTypes[mime]||!imageMagic(req.body,mime))throw new GameError("Imagem inválida ou formato não permitido");
 if(findImage(key))throw new GameError("Imagem já existe",409);
 fs.writeFileSync(path.join(imageDir,key+imageTypes[mime]),req.body,{flag:"wx",mode:0o600});res.status(201).json({data:{path:key}});
});
app.get("/api/images/:key",requireSession,(req,res)=>{
 const image=findImage(req.params.key);if(!image)throw new GameError("Imagem não encontrada",404);
 res.type(image.mime);res.setHeader("X-Content-Type-Options","nosniff");res.sendFile(image.file);
});
io.use((socket,next)=>{const s=findSession(socket.handshake.auth?.token);if(!s)return next(new Error("Sessão inválida"));socket.data.actor=actor(s);socket.data.tokenHash=s.tokenHash;next()});
io.on("connection",socket=>{
 socket.join("session:"+socket.data.tokenHash);
 socket.on("subscribe",rid=>{
  const active=store.state.sessions.find(s=>s.tokenHash===socket.data.tokenHash&&s.expiresAt>Date.now());
  if(!active){socket.disconnect(true);return}
  if(typeof rid!=="string"||!inRoom(store.state,rid,actor(active)))return;
  for(const r of socket.rooms)if(r.startsWith("room:"))socket.leave(r);
  socket.join("room:"+rid);
 });
});
const timer=setInterval(()=>{try{const result=store.transact(s=>{const rooms=tick(s,Date.now());return {changed:rooms.length>0,rooms}});for(const id of result.rooms)emit(id)}catch(e){console.error("Falha no tick:",e.message)}},500);timer.unref();
if(serveSite){app.use(express.static(siteRoot,{index:"index.html",dotfiles:"deny"}));}
app.use((_req,res)=>res.status(404).json({error:"Rota não encontrada"}));
app.use((error,_req,res,_next)=>{const status=error.status>=400&&error.status<600?error.status:500;if(status>=500)console.error(error.message);res.status(status).json({error:status===500?"Erro interno do servidor":error.message})});
http.listen(port,"0.0.0.0",()=>console.log("Liga da Galera API na porta "+port+"; dados em "+store.file));
function shutdown(){clearInterval(timer);io.close(()=>http.close(()=>process.exit(0)));setTimeout(()=>process.exit(0),5000).unref()}
process.on("SIGTERM",shutdown);process.on("SIGINT",shutdown);
