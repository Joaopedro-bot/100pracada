export function maxBid(balance,slots,minimum){return slots>0?Math.max(0,balance-(slots-1)*minimum):0}
export function standings(members,matches){
 const rows=members.map(m=>({id:m.id,name:m.team_name,games:0,w:0,d:0,l:0,gf:0,ga:0,points:0}));
 for(const m of matches){if(m.status!=="finished")continue;const h=rows.find(r=>r.id===m.home_id),a=rows.find(r=>r.id===m.away_id);if(!h||!a)continue;h.games++;a.games++;h.gf+=m.home_goals;h.ga+=m.away_goals;a.gf+=m.away_goals;a.ga+=m.home_goals;if(m.home_goals===m.away_goals){h.d++;a.d++;h.points++;a.points++}else if(m.home_goals>m.away_goals){h.w++;a.l++;h.points+=3}else{a.w++;h.l++;a.points+=3}}
 return rows.sort((a,b)=>b.points-a.points||b.w-a.w||(b.gf-b.ga)-(a.gf-a.ga)||b.gf-a.gf||a.id.localeCompare(b.id))
}