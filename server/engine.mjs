
export class GameError extends Error {constructor(message,status=400){super(message);this.status=status}}
const fail=(m,s=400)=>{throw new GameError(m,s)};
const int=(v,min,max,label)=>{if(!Number.isInteger(v)||v<min||v>max)fail(label+" inválido");return v};
const str=(v,max,label)=>{if(typeof v!=="string"||!v.trim()||v.trim().length>max)fail(label+" inválido");return v.trim()};
const iso=n=>new Date(n).toISOString();
export const positions=["ND","GOL","ZAG","LD","LE","VOL","MC","MEI","PD","PE","ATA","CA","Universal"];
const styles=["equilibrado","posse","contra","pressao","defesa","direto"];
const mentalities=["defensiva","equilibrada","ofensiva"];
const intensities=["baixa","media","alta"];
export function initialState(seed,id,now=Date.now()){
 return {schema:1,players:seed.map(p=>({...p,id:id(),created_at:iso(now),updated_at:iso(now)})),rooms:[],room_members:[],room_player_pool:[],team_players:[],bids:[],room_messages:[],matches:[],match_events:[],match_tactic_changes:[],admin_audit_logs:[],sessions:[],seq:0};
}
const next=s=>++s.seq;
const member=(s,r,u)=>s.room_members.find(m=>m.room_id===r&&m.user_id===u.id);
export function inRoom(s,r,u){return !!u&&!!member(s,r,u)}
function room(s,rid,u){const r=s.rooms.find(x=>x.id===rid);if(!r||!inRoom(s,rid,u))fail("Sala inexistente ou sem acesso",404);return r}
const getOwned=(s,r,id)=>s.team_players.filter(t=>t.room_id===r.id&&t.member_id===id);
const minReserve=(r,m,owned)=>m.balance-(r.squad_size-owned-1)*r.min_bid;
function requireHost(r,u){if(r.host!==u.id)fail("Apenas o anfitrião pode executar essa ação",403)}
function addMember(s,r,u,args,id,now){const m={id:id(),user_id:u.id,room_id:r.id,name:str(args.p_nick,50,"Apelido"),team_name:str(args.p_team,60,"Equipe"),balance:r.budget,ready:false,tactic:"equilibrado",mentality:"equilibrada",intensity:"media",lineup:[],created_at:iso(now)};s.room_members.push(m);return m}
const pool=(s,r)=>s.room_player_pool.filter(p=>p.room_id===r.id);
const random=(seed)=>{let x=2166136261;for(let i=0;i<seed.length;i++){x^=seed.charCodeAt(i);x=Math.imul(x,16777619)}return (x>>>0)/4294967296};
const shuffle=(a,seed)=>a.map((x,i)=>({x,k:random(seed+":"+i)})).sort((a,b)=>a.k-b.k).map(o=>o.x);
export function applyRpc(s,u,name,a,{now,id}){
 if(!u)fail("Sessão necessária",401);
 if(name==="server_clock")return {data:iso(now),changed:false};
 if(name==="is_admin")return {data:!!u.admin,changed:false};
 if(name==="create_room"){
  const budget=int(a.p_budget,1,100000,"Orçamento"),size=int(a.p_size,2,11,"Elenco"),max=int(a.p_max,2,16,"Participantes"),min=int(a.p_min,1,1000,"Lance mínimo");
  if(budget<size*min)fail("Orçamento insuficiente");
  if(max*size>s.players.filter(p=>p.active).length)fail("Jogadores ativos insuficientes para esta configuração");
  if(s.rooms.filter(r=>r.host===u.id&&["lobby","auction","lineup","competition"].includes(r.status)).length>=5)fail("Limite de salas abertas");
  const r={id:id(),code:id().replaceAll("-","").slice(0,12).toUpperCase(),name:str(a.p_name,80,"Nome da sala"),host:u.id,status:"lobby",budget,squad_size:size,auction_seconds:int(a.p_seconds,5,90,"Tempo"),increment:int(a.p_increment,1,1000,"Incremento"),min_bid:min,extension_seconds:int(a.p_extension,0,15,"Extensão"),max_members:max,current_lot:null,ends_at:null,leader_id:null,high_bid:0,created_at:iso(now)};
  addMember(s,r,u,a,id,now);s.rooms.push(r);return {data:r.code,changed:true,roomId:r.id};
 }
 if(name==="join_room"){
  const code=str(a.p_code,12,"Código").toUpperCase(),r=s.rooms.find(r=>r.code===code);
  if(!r)fail("Sala inexistente",404);
  const m=member(s,r.id,u);if(m)return {data:m.id,changed:false};
  if(r.status!=="lobby")fail("Sala já iniciada");
  if(s.room_members.filter(m=>m.room_id===r.id).length>=r.max_members)fail("Sala cheia");
  return {data:addMember(s,r,u,a,id,now).id,changed:true,roomId:r.id};
 }
 const r=room(s,a.p_room,u),m=member(s,r.id,u),members=s.room_members.filter(x=>x.room_id===r.id);
 switch(name){
 case "toggle_ready":
  if(!["lobby","lineup"].includes(r.status))fail("Etapa encerrada");
  m.ready=!m.ready;break;
 case "send_message":{
  const body=str(a.p_body,300,"Mensagem");
  if(s.room_messages.some(x=>x.member_id===m.id&&Date.parse(x.created_at)>now-750))fail("Aguarde antes de enviar outra mensagem");
  s.room_messages.push({id:next(s),room_id:r.id,member_id:m.id,body,created_at:iso(now)});break;
 }
 case "start_auction":{
  requireHost(r,u);if(r.status!=="lobby")fail("Leilão já iniciado");
  if(members.length<2||members.some(x=>x.user_id!==r.host&&!x.ready))fail("Dois treinadores são necessários; convidados devem estar prontos");
  const available=s.players.filter(p=>p.active);if(available.length<members.length*r.squad_size)fail("Jogadores insuficientes");
  shuffle(available,id()).forEach((p,i)=>s.room_player_pool.push({room_id:r.id,lot:i+1,player_id:p.id,snapshot:structuredClone(p),status:i===0?"active":"pending"}));
  Object.assign(r,{status:"auction",current_lot:1,ends_at:iso(now+r.auction_seconds*1000),leader_id:null,high_bid:0});members.forEach(x=>x.ready=false);break;
 }
 case "place_bid":{
  if(r.status!=="auction"||a.p_lot!==r.current_lot||Date.parse(r.ends_at)<=now)fail("Leilão encerrado");
  if(r.leader_id===m.id)fail("Você já lidera");
  const owned=getOwned(s,r,m.id).length;if(owned>=r.squad_size)fail("Elenco completo");
  const amount=int(a.p_amount,1,100000,"Lance"),minimum=r.high_bid?r.high_bid+r.increment:r.min_bid;
  if(amount<minimum||amount>minReserve(r,m,owned))fail("Lance inválido ou orçamento insuficiente");
  s.bids.push({id:next(s),room_id:r.id,lot:r.current_lot,member_id:m.id,amount,created_at:iso(now)});
  r.leader_id=m.id;r.high_bid=amount;r.ends_at=iso(Math.max(Date.parse(r.ends_at),now+r.extension_seconds*1000));break;
 }
 case "set_tactics":{
  if(!["lineup","competition"].includes(r.status))fail("Etapa inválida");
  if(!styles.includes(a.p_tactic)||!mentalities.includes(a.p_mentality)||!intensities.includes(a.p_intensity))fail("Tática inválida");
  const own=new Set(getOwned(s,r,m.id).map(t=>t.lot)),lineup=a.p_lineup;
  if(!Array.isArray(lineup)||lineup.length!==r.squad_size||new Set(lineup).size!==r.squad_size||lineup.some(l=>!own.has(l)))fail("Escalação inválida");
  Object.assign(m,{tactic:a.p_tactic,mentality:a.p_mentality,intensity:a.p_intensity,lineup:[...lineup]});
  for(const match of s.matches.filter(x=>x.room_id===r.id&&x.status==="live"&&[x.home_id,x.away_id].includes(m.id))){
   s.match_tactic_changes.push({id:next(s),match_id:match.id,member_id:m.id,tactic:m.tactic,mentality:m.mentality,intensity:m.intensity,lineup:[...lineup],changed_at:iso(now)});
  }break;
 }
 case "start_competition":{
  requireHost(r,u);if(r.status!=="lineup"||members.some(x=>x.user_id!==r.host&&!x.ready))fail("Aguarde as equipes");
  for(let i=0;i<members.length;i++)for(let j=i+1;j<members.length;j++)s.matches.push({id:id(),room_id:r.id,home_id:members[i].id,away_id:members[j].id,seed:id(),home_goals:null,away_goals:null,status:"pending",starts_at:null,ends_at:null});
  r.status="competition";break;
 }
 default:fail("Operação inexistente",404);
 }
 return {data:null,changed:true,roomId:r.id};
}
function award(s,r,p,m,price){
 if(getOwned(s,r,m.id).length>=r.squad_size||m.balance<price||s.team_players.some(t=>t.room_id===r.id&&t.lot===p.lot))fail("Inconsistência de elenco");
 s.team_players.push({room_id:r.id,lot:p.lot,member_id:m.id,price});m.balance-=price;p.status="sold";
}
function auctionTick(s,r,now){
 const p=pool(s,r).find(p=>p.lot===r.current_lot),members=s.room_members.filter(m=>m.room_id===r.id);
 if(!p)fail("Lote inexistente");
 if(r.leader_id){const winner=members.find(m=>m.id===r.leader_id);if(!winner)fail("Vencedor inexistente");award(s,r,p,winner,r.high_bid)}else p.status="unsold";
 const nextLot=pool(s,r).find(p=>p.status==="pending");
 if(nextLot&&members.some(m=>getOwned(s,r,m.id).length<r.squad_size)){
  nextLot.status="active";Object.assign(r,{current_lot:nextLot.lot,ends_at:iso(now+r.auction_seconds*1000),leader_id:null,high_bid:0});
 }else{
  for(const m of [...members].sort((a,b)=>b.balance-a.balance||a.id.localeCompare(b.id))){
   while(getOwned(s,r,m.id).length<r.squad_size){const free=pool(s,r).find(p=>["unsold","pending"].includes(p.status));if(!free)fail("Jogadores insuficientes");award(s,r,free,m,r.min_bid)}
   m.lineup=getOwned(s,r,m.id).map(t=>t.lot);m.ready=false;
  }
  Object.assign(r,{status:"lineup",current_lot:null,ends_at:null,leader_id:null,high_bid:0});
 }
}
function power(s,r,m,opp){
 const own=getOwned(s,r,m.id),p=pool(s,r);
 const ratings=own.map(t=>p.find(x=>x.lot===t.lot).snapshot.overall);
 let value=20+ratings.reduce((a,b)=>a+b,0)/Math.max(1,ratings.length);
 const first=p.find(x=>x.lot===m.lineup[0])?.snapshot.position;
 if(first&& !["ND","Universal","GOL"].includes(first))value*=.9;
 if(m.tactic==="pressao")value*=1.09;if(m.tactic==="posse")value*=1.07;if(m.tactic==="defesa")value*=.87;if(m.tactic==="contra"&&opp.mentality==="ofensiva")value*=1.18;return value;
}
function matchTick(s,r,now){
 let m=s.matches.find(x=>x.room_id===r.id&&x.status==="live");
 if(!m){m=s.matches.find(x=>x.room_id===r.id&&x.status==="pending");if(!m){r.status="finished";return true}Object.assign(m,{status:"live",starts_at:iso(now),ends_at:iso(now+60000),home_goals:0,away_goals:0});return true}
 const h=s.room_members.find(x=>x.id===m.home_id),a=s.room_members.find(x=>x.id===m.away_id),hp=power(s,r,h,a),ap=power(s,r,a,h);
 const events=s.match_events.filter(e=>e.match_id===m.id),last=Math.max(0,...events.map(e=>e.minute)),target=Math.min(90,Math.floor((now-Date.parse(m.starts_at))*1.5/6000)*6);
 let changed=false;
 for(let minute=last+6;minute<=target;minute+=6){
  const attacker=random(m.seed+":"+minute+":team")<hp/(hp+ap)?h:a,defender=attacker===h?a:h;
  let chance=.15*(attacker.mentality==="ofensiva"?1.2:attacker.mentality==="defensiva"?.8:1)*(defender.mentality==="defensiva"?.8:defender.mentality==="ofensiva"?1.15:1);
  if(defender.tactic==="defesa")chance*=.85;if(attacker.intensity==="alta")chance*=minute<=48?1.15:.85;
  const r1=random(m.seed+":"+minute+":event"),kind=r1<chance?"goal":r1<.55?"save":"shot";
  const own=getOwned(s,r,attacker.id),lot=own[Math.floor(random(m.seed+":"+minute+":player")*own.length)]?.lot??null;
  s.match_events.push({id:next(s),match_id:m.id,minute,team_id:attacker.id,lot,kind,created_at:iso(now)});
  if(kind==="goal"){if(attacker===h)m.home_goals++;else m.away_goals++}changed=true;
 }
 if(now>=Date.parse(m.ends_at)){m.status="finished";changed=true}return changed;
}
export function tick(s,now){const changed=[];for(const r of s.rooms){
 if(r.status==="auction"&&Date.parse(r.ends_at)<=now){auctionTick(s,r,now);changed.push(r.id)}
 else if(r.status==="competition"&&matchTick(s,r,now))changed.push(r.id);
}return changed}
export function editPlayer(s,u,method,payload,playerId,{id,now}){
 if(!u?.admin)fail("Apenas administração",403);
 if(!payload||typeof payload!=="object"||Array.isArray(payload))fail("Dados inválidos");
 const allowed=["name","overall","position","active","image_url"];if(Object.keys(payload).some(k=>!allowed.includes(k)))fail("Campo inválido");
 const existing=s.players.find(p=>p.id===playerId);
 if(method==="update"&&!existing)fail("Jogador não encontrado",404);
 const p=existing??{id:id(),seed_key:null,nickname:null,overall:0,position:"ND",active:true,image_url:null,created_at:iso(now)};
 const before=existing?structuredClone(existing):null;
 if(method==="insert"||"name" in payload)p.name=str(payload.name,90,"Nome");
 if("overall" in payload)p.overall=int(payload.overall,0,99,"Overall");
 if("position" in payload){if(!positions.includes(payload.position))fail("Posição inválida");p.position=payload.position}
 if("active" in payload){if(typeof payload.active!=="boolean")fail("Status inválido");p.active=payload.active}
 if("image_url" in payload){if(payload.image_url!==null&&(typeof payload.image_url!=="string"||!/^[a-f0-9-]{36}$/.test(payload.image_url)))fail("Imagem inválida");p.image_url=payload.image_url}
 p.updated_at=iso(now);if(!existing)s.players.push(p);
 s.admin_audit_logs.push({id:next(s),actor:u.id,operation:method,player_id:p.id,old_data:before,new_data:structuredClone(p),created_at:iso(now)});
 return p;
}
export function query(s,u,table,opts={}){
 if(!u)fail("Sessão necessária",401);
 const publicTables=["players","rooms","room_members","room_player_pool","team_players","bids","room_messages","matches","match_events","match_tactic_changes"];
 if(!publicTables.includes(table))fail("Recurso não disponível",404);
 let rows=s[table];if(table==="players")rows=rows.filter(p=>p.active||u.admin);
 else if(table==="rooms")rows=rows.filter(r=>inRoom(s,r.id,u));
 else if(table==="match_events"||table==="match_tactic_changes")rows=rows.filter(e=>{const m=s.matches.find(m=>m.id===e.match_id);return m&&inRoom(s,m.room_id,u)});
 else rows=rows.filter(r=>inRoom(s,r.room_id,u));
 const allowedFilters=["id","code","room_id","match_id","user_id","active","lot"];
 if(opts.eq){for(const [key,value] of Object.entries(opts.eq)){if(!allowedFilters.includes(key))fail("Filtro inválido");rows=rows.filter(r=>String(r[key])===String(value))}}
 if(opts.order){const key=opts.order.key;if(!["id","name","lot","minute","created_at"].includes(key))fail("Ordenação inválida");rows=[...rows].sort((a,b)=>{const x=a[key],y=b[key];return (typeof x==="number"&&typeof y==="number"?x-y:String(x).localeCompare(String(y)))*(opts.order.ascending===false?-1:1)})}
 if(opts.limit!==undefined)rows=rows.slice(0,int(opts.limit,1,2000,"Limite"));
 if(table==="matches")rows=rows.map(({seed,...m})=>m);
 if(opts.single)return rows[0]??null;return rows;
}
