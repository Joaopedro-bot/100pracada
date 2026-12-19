import {io} from "socket.io-client";
import type {Player,State} from "./types";
type Session={user:{id:string}};
type ApiError={message:string;status?:number};
type Result<T>={data:T|null;error:ApiError|null};
type AuthResult={data:{session:Session|null};error:ApiError|null};
const BASE=(process.env.NEXT_PUBLIC_API_URL||(process.env.NODE_ENV==="development"?"http://localhost:4000":"")).replace(/\/+$/,"");
const TOKEN="liga.auth.v1",GUEST="liga.guest.v1";
const getToken=()=>typeof window==="undefined"?null:localStorage.getItem(TOKEN);
const listeners=new Set<(event:string,session:Session|null)=>void>();
const publish=(event:string,s:Session|null)=>{listeners.forEach(fn=>fn(event,s))};
function headers(json=true){const h:Record<string,string>={};const t=getToken();if(t)h.Authorization="Bearer "+t;if(json)h["Content-Type"]="application/json";return h}
async function request<T>(route:string,method="GET",body?:unknown):Promise<Result<T>>{
 try{
  const response=await fetch(BASE+"/api"+route,{method,headers:headers(),body:body===undefined?undefined:JSON.stringify(body),cache:"no-store"});
  const data=await response.json();
  return response.ok?{data:data as T,error:null}:{data:null,error:{message:data.error||"Falha na API",status:response.status}};
 }catch{return {data:null,error:{message:"Não foi possível conectar ao servidor do jogo."}}}
}
async function authStart(route:string,body?:unknown,guest=false):Promise<AuthResult>{
 const result=await request<{token:string;session:Session}>(route,"POST",body);
 if(result.error||!result.data)return {data:{session:null},error:result.error};
 localStorage.setItem(TOKEN,result.data.token);if(guest)localStorage.setItem(GUEST,result.data.token);publish("SIGNED_IN",result.data.session);
 return {data:{session:result.data.session},error:null};
}
export const db=BASE?{
 auth:{
  async getSession():Promise<AuthResult>{if(!getToken())return {data:{session:null},error:null};const r=await request<{session:Session}>("/auth/session");if(r.error?.status===401){localStorage.removeItem(TOKEN);return {data:{session:null},error:null}}return {data:{session:r.data?.session??null},error:r.error}},
  signInAnonymously:()=>authStart("/auth/guest",{},true),
  signInWithPassword:(body:{email:string;password:string})=>authStart("/auth/login",body),
  async signOut(){const current=getToken(),guest=localStorage.getItem(GUEST);const r=await request<{ok:boolean}>("/auth/logout","POST",{});if(r.error&&r.error.status!==401)return r;if(guest&&guest!==current)localStorage.setItem(TOKEN,guest);else{localStorage.removeItem(TOKEN);localStorage.removeItem(GUEST)}publish("SIGNED_OUT",null);return r},
  onAuthStateChange(fn:(event:string,s:Session|null)=>void){listeners.add(fn);return {data:{subscription:{unsubscribe:()=>{listeners.delete(fn)}}}}},
 },
 async rpc(name:string,args:Record<string,unknown>={}):Promise<Result<unknown>>{const r=await request<{data:unknown}>("/rpc/"+encodeURIComponent(name),"POST",args);return {data:r.data?.data??null,error:r.error}},
 async listPlayers():Promise<Result<Player[]>>{const r=await request<{data:Player[]}>("/players");return {data:r.data?.data??null,error:r.error}},
 async roomState(code:string):Promise<Result<State>>{const r=await request<{data:State|null}>("/rooms/"+encodeURIComponent(code));return {data:r.data?.data??null,error:r.error}},
 async savePlayer(id:string|null,payload:Partial<Player>):Promise<Result<Player>>{const r=await request<{data:Player}>(id?"/players/"+encodeURIComponent(id):"/players",id?"PATCH":"POST",payload);return {data:r.data?.data??null,error:r.error}},
 async uploadImage(key:string,file:File):Promise<Result<{path:string}>>{try{const response=await fetch(BASE+"/api/images/"+encodeURIComponent(key),{method:"POST",headers:{...headers(false),"Content-Type":file.type},body:file});const data=await response.json();return response.ok?{data:data.data,error:null}:{data:null,error:{message:data.error||"Falha no upload",status:response.status}}}catch{return {data:null,error:{message:"Não foi possível enviar a imagem."}}}},
 async imageUrl(key:string):Promise<string|null>{try{const response=await fetch(BASE+"/api/images/"+encodeURIComponent(key),{headers:headers(false),cache:"no-store"});if(!response.ok)return null;return URL.createObjectURL(await response.blob())}catch{return null}},
 subscribeRoom(id:string,onUpdate:()=>void){const socket=io(BASE,{auth:cb=>cb({token:getToken()}),autoConnect:false});socket.on("connect",()=>{socket.emit("subscribe",id);onUpdate()});socket.on("room:update",onUpdate);socket.connect();return()=>{socket.disconnect()}}
}:null;
