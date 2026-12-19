
create extension if not exists pgcrypto;
create table public.user_roles (user_id uuid primary key references auth.users(id) on delete cascade, role text not null check (role='admin'));
create table public.players (
 id uuid primary key default gen_random_uuid(), seed_key text unique, name text not null check(length(trim(name)) between 1 and 90),
 nickname text, overall int not null default 0 check(overall between 0 and 99),
 position text not null default 'ND' check(position in ('ND','GOL','ZAG','LD','LE','VOL','MC','MEI','PD','PE','ATA','CA','Universal')),
 secondary_positions text[] not null default '{}', image_url text, shirt_number int check(shirt_number between 1 and 99),
 description text, active boolean not null default true, pace int check(pace between 0 and 99), finishing int check(finishing between 0 and 99),
 passing int check(passing between 0 and 99), dribbling int check(dribbling between 0 and 99), defense int check(defense between 0 and 99),
 physical int check(physical between 0 and 99), reflexes int check(reflexes between 0 and 99), stamina int check(stamina between 0 and 99),
 created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
create table public.admin_audit_logs(id bigint generated always as identity primary key, actor uuid, operation text not null, player_id uuid, old_data jsonb, new_data jsonb, created_at timestamptz not null default now());
create table public.rooms(
 id uuid primary key default gen_random_uuid(), code text not null unique, name text not null check(length(trim(name)) between 1 and 80),
 host uuid not null references auth.users, status text not null default 'lobby' check(status in ('lobby','auction','lineup','competition','finished','cancelled')),
 budget int not null check(budget between 1 and 100000), squad_size int not null check(squad_size between 2 and 11),
 auction_seconds int not null check(auction_seconds between 5 and 90), increment int not null check(increment between 1 and 1000),
 min_bid int not null check(min_bid between 1 and 1000), extension_seconds int not null default 0 check(extension_seconds between 0 and 15),
 max_members int not null check(max_members between 2 and 16), current_lot int, ends_at timestamptz,
 leader_id uuid, high_bid int not null default 0, created_at timestamptz not null default now(),
 check(budget >= squad_size * min_bid)
);
create table public.room_members(
 id uuid primary key default gen_random_uuid(), room_id uuid not null references public.rooms on delete cascade, user_id uuid not null references auth.users,
 name text not null check(length(trim(name)) between 1 and 50), team_name text not null check(length(trim(team_name)) between 1 and 60),
 balance int not null check(balance >= 0), ready boolean not null default false, tactic text not null default 'equilibrado' check(tactic in ('equilibrado','posse','contra','pressao','defesa','direto')),
 mentality text not null default 'equilibrada' check(mentality in ('defensiva','equilibrada','ofensiva')), intensity text not null default 'media' check(intensity in ('baixa','media','alta')),
 lineup jsonb not null default '[]', created_at timestamptz not null default now(), unique(room_id,user_id), unique(room_id,id)
);
create table public.room_player_pool(
 room_id uuid not null references public.rooms on delete cascade, lot int not null, player_id uuid not null references public.players,
 snapshot jsonb not null, status text not null default 'pending' check(status in ('pending','active','sold','unsold')),
 primary key(room_id,lot),unique(room_id,player_id)
);
create table public.bids(
 id bigint generated always as identity primary key, room_id uuid not null, lot int not null,
 member_id uuid not null, amount int not null check(amount > 0), created_at timestamptz not null default now(),
 foreign key(room_id,lot) references public.room_player_pool(room_id,lot), foreign key(room_id,member_id) references public.room_members(room_id,id)
);
create table public.team_players(
 room_id uuid not null, lot int not null, member_id uuid not null, price int not null check(price>0),
 primary key(room_id,lot), foreign key(room_id,lot) references public.room_player_pool(room_id,lot),
 foreign key(room_id,member_id) references public.room_members(room_id,id)
);
create table public.room_messages(id bigint generated always as identity primary key, room_id uuid not null references public.rooms on delete cascade,
 member_id uuid not null, body text not null check(length(trim(body)) between 1 and 300), created_at timestamptz not null default now(),
 foreign key(room_id,member_id) references public.room_members(room_id,id));
create table public.matches(
 id uuid primary key default gen_random_uuid(), room_id uuid not null references public.rooms on delete cascade,
 home_id uuid not null, away_id uuid not null, seed uuid not null default gen_random_uuid(),
 home_goals int, away_goals int, starts_at timestamptz, ends_at timestamptz,
 status text not null default 'pending' check(status in ('pending','live','finished')),
 foreign key(room_id,home_id) references public.room_members(room_id,id), foreign key(room_id,away_id) references public.room_members(room_id,id),
 unique(room_id,home_id,away_id), check(home_id<>away_id)
);
create table public.match_events(
 id bigint generated always as identity primary key, match_id uuid not null references public.matches on delete cascade,
 minute int not null check(minute between 1 and 90), team_id uuid not null references public.room_members, lot int,
 kind text not null check(kind in ('goal','shot','save')), created_at timestamptz not null default now()
);
create table public.match_tactic_changes(id bigint generated always as identity primary key, match_id uuid not null references public.matches, member_id uuid not null references public.room_members, tactic text not null, mentality text not null, intensity text not null, changed_at timestamptz not null default now());
create index bids_room_lot_idx on public.bids(room_id,lot,id desc);
create index team_players_member_idx on public.team_players(room_id,member_id);
create index matches_room_idx on public.matches(room_id,status);
create index messages_room_idx on public.room_messages(room_id,id desc);
create index members_user_idx on public.room_members(user_id);
create index events_match_idx on public.match_events(match_id,minute);
create or replace function public.is_admin() returns boolean language sql stable security definer set search_path='' as $$
 select exists(select 1 from public.user_roles where user_id=auth.uid()) and coalesce(auth.jwt()->>'is_anonymous','false')='false'
$$;
create or replace function public.in_room(r uuid) returns boolean language sql stable security definer set search_path='' as $$
 select exists(select 1 from public.room_members where room_id=r and user_id=auth.uid())
$$;
create or replace function public.audit_player() returns trigger language plpgsql security definer set search_path='' as $$
 begin
 if tg_op='UPDATE' then new.updated_at=now(); end if;
 if tg_op='INSERT' then insert into public.admin_audit_logs(actor,operation,player_id,new_data) values(auth.uid(),tg_op,new.id,to_jsonb(new));
 elsif tg_op='UPDATE' then insert into public.admin_audit_logs(actor,operation,player_id,old_data,new_data) values(auth.uid(),tg_op,new.id,to_jsonb(old),to_jsonb(new));
 else insert into public.admin_audit_logs(actor,operation,player_id,old_data) values(auth.uid(),tg_op,old.id,to_jsonb(old)); return old; end if;
 return new;
 end $$;
create trigger audit_player before insert or update or delete on public.players for each row execute function public.audit_player();
alter table public.user_roles enable row level security;
alter table public.players enable row level security;
alter table public.admin_audit_logs enable row level security;
alter table public.rooms enable row level security;
alter table public.room_members enable row level security;
alter table public.room_player_pool enable row level security;
alter table public.bids enable row level security;
alter table public.team_players enable row level security;
alter table public.room_messages enable row level security;
alter table public.matches enable row level security;
alter table public.match_events enable row level security;
alter table public.match_tactic_changes enable row level security;
create policy players_read on public.players for select to authenticated using(active or public.is_admin());
create policy players_create on public.players for insert to authenticated with check(public.is_admin());
create policy players_edit on public.players for update to authenticated using(public.is_admin()) with check(public.is_admin());
create policy audit_read on public.admin_audit_logs for select to authenticated using(public.is_admin());
create policy rooms_read on public.rooms for select to authenticated using(public.in_room(id) or public.is_admin());
create policy members_read on public.room_members for select to authenticated using(public.in_room(room_id));
create policy pool_read on public.room_player_pool for select to authenticated using(public.in_room(room_id));
create policy bids_read on public.bids for select to authenticated using(public.in_room(room_id));
create policy teams_read on public.team_players for select to authenticated using(public.in_room(room_id));
create policy chat_read on public.room_messages for select to authenticated using(public.in_room(room_id));
create policy matches_read on public.matches for select to authenticated using(public.in_room(room_id));
create policy events_read on public.match_events for select to authenticated using(exists(select 1 from public.matches m where m.id=match_id and public.in_room(m.room_id)));
create policy changes_read on public.match_tactic_changes for select to authenticated using(exists(select 1 from public.matches m where m.id=match_id and public.in_room(m.room_id)));
revoke all on public.user_roles,public.rooms,public.room_members,public.room_player_pool,public.bids,public.team_players,public.room_messages,public.matches,public.match_events,public.match_tactic_changes,public.players,public.admin_audit_logs from anon,authenticated;
grant select on public.rooms,public.room_members,public.room_player_pool,public.bids,public.team_players,public.room_messages,public.matches,public.match_events,public.match_tactic_changes,public.players,public.admin_audit_logs to authenticated;
grant insert,update on public.players to authenticated;
create or replace function public.create_room(p_name text,p_nick text,p_team text,p_budget int,p_size int,p_seconds int,p_min int,p_increment int,p_extension int,p_max int)
returns text language plpgsql security definer set search_path='' as $$
declare r public.rooms; c text;
begin
 if auth.uid() is null then raise exception 'Sessão necessária'; end if;
 if p_max*p_size>(select count(*) from public.players where active) then raise exception 'Jogadores ativos insuficientes para esta configuração'; end if;
 c=upper(substr(replace(gen_random_uuid()::text,'-',''),1,12));
 insert into public.rooms(code,name,host,budget,squad_size,auction_seconds,min_bid,increment,extension_seconds,max_members)
 values(c,p_name,auth.uid(),p_budget,p_size,p_seconds,p_min,p_increment,p_extension,p_max) returning * into r;
 insert into public.room_members(room_id,user_id,name,team_name,balance) values(r.id,auth.uid(),p_nick,p_team,r.budget);
 return c;
end $$;
create or replace function public.join_room(p_code text,p_nick text,p_team text) returns uuid language plpgsql security definer set search_path='' as $$
declare r public.rooms; mid uuid;
begin
 if auth.uid() is null then raise exception 'Sessão necessária'; end if;
 select * into r from public.rooms where code=upper(trim(p_code)) for update;
 if not found then raise exception 'Sala inexistente'; end if;
 select id into mid from public.room_members where room_id=r.id and user_id=auth.uid();
 if found then return mid; end if;
 if r.status<>'lobby' then raise exception 'Sala já iniciada'; end if;
 if (select count(*) from public.room_members where room_id=r.id)>=r.max_members then raise exception 'Sala cheia'; end if;
 insert into public.room_members(room_id,user_id,name,team_name,balance) values(r.id,auth.uid(),p_nick,p_team,r.budget) returning id into mid;
 return mid;
end $$;
create or replace function public.toggle_ready(p_room uuid) returns void language plpgsql security definer set search_path='' as $$
begin
 perform 1 from public.rooms where id=p_room and status in ('lobby','lineup') for update;
 if not found then raise exception 'Etapa encerrada'; end if;
 update public.room_members set ready=not ready where room_id=p_room and user_id=auth.uid();
 if not found then raise exception 'Sem acesso'; end if;
end $$;
create or replace function public.send_message(p_room uuid,p_body text) returns void language plpgsql security definer set search_path='' as $$
declare mid uuid;
begin
 select id into mid from public.room_members where room_id=p_room and user_id=auth.uid() for update;
 if not found then raise exception 'Sem acesso'; end if;
 if exists(select 1 from public.room_messages where member_id=mid and created_at>clock_timestamp()-interval '750 milliseconds') then raise exception 'Aguarde antes de enviar outra mensagem'; end if;
 insert into public.room_messages(room_id,member_id,body) values(p_room,mid,trim(p_body));
end $$;
create or replace function public.start_auction(p_room uuid) returns void language plpgsql security definer set search_path='' as $$
declare r public.rooms; n int;
begin
 select * into r from public.rooms where id=p_room for update;
 if not found or auth.uid() is distinct from r.host or r.status<>'lobby' then raise exception 'Apenas o anfitrião pode iniciar'; end if;
 select count(*) into n from public.room_members where room_id=r.id;
 if n<2 or exists(select 1 from public.room_members where room_id=r.id and not ready and user_id<>r.host) then raise exception 'São necessários ao menos dois treinadores; convidados devem estar prontos'; end if;
 if n*r.squad_size>(select count(*) from public.players where active) then raise exception 'Jogadores insuficientes'; end if;
 insert into public.room_player_pool(room_id,lot,player_id,snapshot)
 select r.id,row_number() over(order by x.random_order)::int,x.id,to_jsonb(x)-'random_order' from (select p.*,random() as random_order from public.players p where active) x;
 update public.room_player_pool set status='active' where room_id=r.id and lot=1;
 update public.rooms set status='auction',current_lot=1,ends_at=clock_timestamp()+make_interval(secs=>r.auction_seconds) where id=r.id;
 update public.room_members set ready=false where room_id=r.id;
end $$;
create or replace function public.place_bid(p_room uuid,p_lot int,p_amount int) returns void language plpgsql security definer set search_path='' as $$
declare r public.rooms; m public.room_members; slots int;
begin
 select * into r from public.rooms where id=p_room for update;
 if not found or r.status<>'auction' or r.current_lot<>p_lot or r.ends_at<=clock_timestamp() then raise exception 'Leilão encerrado'; end if;
 select * into m from public.room_members where room_id=p_room and user_id=auth.uid();
 if not found then raise exception 'Sem acesso'; end if;
 if m.id=r.leader_id then raise exception 'Você já lidera'; end if;
 select r.squad_size-count(*) into slots from public.team_players where room_id=r.id and member_id=m.id;
 if slots<=0 then raise exception 'Elenco completo'; end if;
 if p_amount<(case when r.high_bid=0 then r.min_bid else r.high_bid+r.increment end) or p_amount>m.balance-(slots-1)*r.min_bid then raise exception 'Lance inválido ou orçamento insuficiente'; end if;
 insert into public.bids(room_id,lot,member_id,amount) values(r.id,p_lot,m.id,p_amount);
 update public.rooms set leader_id=m.id,high_bid=p_amount,ends_at=greatest(ends_at,clock_timestamp()+make_interval(secs=>r.extension_seconds)) where id=r.id;
end $$;
create or replace function public.advance_auction(p_room uuid) returns void language plpgsql security definer set search_path='' as $$
declare r public.rooms; m public.room_members; next_lot int; owned int;
begin
 select * into r from public.rooms where id=p_room for update;
 if not found or r.status<>'auction' or r.ends_at>clock_timestamp() then return; end if;
 if r.leader_id is not null then
  insert into public.team_players(room_id,lot,member_id,price) values(r.id,r.current_lot,r.leader_id,r.high_bid);
  update public.room_members set balance=balance-r.high_bid where id=r.leader_id;
  update public.room_player_pool set status='sold' where room_id=r.id and lot=r.current_lot;
 else update public.room_player_pool set status='unsold' where room_id=r.id and lot=r.current_lot; end if;
 select min(lot) into next_lot from public.room_player_pool where room_id=r.id and status='pending';
 if next_lot is not null and (select count(*) from public.team_players where room_id=r.id)<(select count(*)*r.squad_size from public.room_members where room_id=r.id) then
  update public.room_player_pool set status='active' where room_id=r.id and lot=next_lot;
  update public.rooms set current_lot=next_lot,ends_at=clock_timestamp()+make_interval(secs=>r.auction_seconds),leader_id=null,high_bid=0 where id=r.id;
 else
  -- Distribuição final transparente, ao preço mínimo e em ordem de saldo e ID.
  for m in select * from public.room_members where room_id=r.id order by balance desc,id loop
   select count(*) into owned from public.team_players where room_id=r.id and member_id=m.id;
   while owned<r.squad_size loop
    select min(lot) into next_lot from public.room_player_pool where room_id=r.id and status in ('unsold','pending');
    if next_lot is null then raise exception 'Pool insuficiente'; end if;
    insert into public.team_players values(r.id,next_lot,m.id,r.min_bid);
    update public.room_members set balance=balance-r.min_bid where id=m.id;
    update public.room_player_pool set status='sold' where room_id=r.id and lot=next_lot;
    owned=owned+1;
   end loop;
  end loop;
  update public.rooms set status='lineup',current_lot=null,ends_at=null,leader_id=null,high_bid=0 where id=r.id;
 end if;
end $$;
create or replace function public.set_tactics(p_room uuid,p_tactic text,p_mentality text,p_intensity text,p_lineup jsonb)
returns void language plpgsql security definer set search_path='' as $$
declare m public.room_members; r public.rooms;
begin
 select * into r from public.rooms where id=p_room and status in ('lineup','competition') for update;
 if not found then raise exception 'Etapa inválida'; end if;
 select * into m from public.room_members where room_id=p_room and user_id=auth.uid();
 if not found then raise exception 'Sem acesso'; end if;
 if jsonb_typeof(p_lineup)<>'array' or jsonb_array_length(p_lineup)<>r.squad_size then raise exception 'Escalação incompleta'; end if;
 if (select count(distinct value::int) from jsonb_array_elements_text(p_lineup))<>r.squad_size or
 exists(select 1 from jsonb_array_elements_text(p_lineup) e where not exists(select 1 from public.team_players t where t.room_id=p_room and t.member_id=m.id and t.lot=e.value::int)) then raise exception 'Escalação inválida'; end if;
 update public.room_members set tactic=p_tactic,mentality=p_mentality,intensity=p_intensity,lineup=p_lineup where id=m.id;
 insert into public.match_tactic_changes(match_id,member_id,tactic,mentality,intensity) select id,m.id,p_tactic,p_mentality,p_intensity from public.matches where room_id=r.id and status='live' and m.id in (home_id,away_id);
end $$;
create or replace function public.start_competition(p_room uuid) returns void language plpgsql security definer set search_path='' as $$
declare r public.rooms;
begin
 select * into r from public.rooms where id=p_room for update;
 if not found or auth.uid() is distinct from r.host or r.status<>'lineup' then raise exception 'Apenas anfitrião'; end if;
 if exists(select 1 from public.room_members where room_id=r.id and not ready and user_id<>r.host) then raise exception 'Aguarde as equipes'; end if;
 insert into public.matches(room_id,home_id,away_id) select r.id,a.id,b.id from public.room_members a join public.room_members b on a.room_id=b.room_id and a.id<b.id where a.room_id=r.id;
 update public.rooms set status='competition' where id=r.id;
end $$;
create or replace function public.advance_competition(p_room uuid) returns void language plpgsql security definer set search_path='' as $$
declare r public.rooms; m public.matches; h public.room_members; a public.room_members; minute int; prev int; x float; y float; power_h float; power_a float; attacking uuid; chosen int; g1 int; g2 int; event_kind text; chance float; attack_factor float; defense_factor float;
begin
 select * into r from public.rooms where id=p_room for update;
 if not found or r.status<>'competition' then return; end if;
 select * into m from public.matches where room_id=r.id and status='live' limit 1;
 if not found then
  select * into m from public.matches where room_id=r.id and status='pending' order by id limit 1;
  if not found then update public.rooms set status='finished' where id=r.id; return; end if;
  update public.matches set status='live',starts_at=clock_timestamp(),ends_at=clock_timestamp()+interval '60 seconds',home_goals=0,away_goals=0 where id=m.id;
  return;
 end if;
 select * into h from public.room_members where id=m.home_id;
 select * into a from public.room_members where id=m.away_id;
 -- Media de overall com piso neutro: preserva o zero cadastrado.
 select 20+coalesce(avg((p.snapshot->>'overall')::int),0) into power_h from public.team_players t join public.room_player_pool p using(room_id,lot) where t.member_id=h.id;
 select 20+coalesce(avg((p.snapshot->>'overall')::int),0) into power_a from public.team_players t join public.room_player_pool p using(room_id,lot) where t.member_id=a.id;
 power_h=power_h*(case h.tactic when 'pressao' then 1.09 when 'posse' then 1.07 when 'defesa' then 0.87 when 'contra' then case when a.mentality='ofensiva' then 1.18 else 0.99 end else 1 end);
 power_a=power_a*(case a.tactic when 'pressao' then 1.09 when 'posse' then 1.07 when 'defesa' then 0.87 when 'contra' then case when h.mentality='ofensiva' then 1.18 else 0.99 end else 1 end);
 select coalesce(max(e.minute),0) into prev from public.match_events e where e.match_id=m.id;
 -- Eventos são gerados a cada bloco de 6 minutos; exatamente uma linha marca cada bloco.
 for minute in (prev+6)..least(90,floor(extract(epoch from (clock_timestamp()-m.starts_at))*1.5/6)::int*6) by 6 loop
  x=(('x'||substr(md5(m.seed::text||':'||minute||':team'),1,8))::bit(32)::bigint)::float/4294967296.0;
  y=(('x'||substr(md5(m.seed::text||':'||minute||':event'),1,8))::bit(32)::bigint)::float/4294967296.0;
  attacking=case when x<power_h/(power_h+power_a) then h.id else a.id end;
  if attacking=h.id then
   attack_factor=case h.mentality when 'ofensiva' then 1.2 when 'defensiva' then 0.8 else 1 end;
   defense_factor=case a.mentality when 'defensiva' then 0.8 when 'ofensiva' then 1.15 else 1 end;
   if a.tactic='defesa' then defense_factor=defense_factor*0.85; end if;
   if h.intensity='alta' then attack_factor=attack_factor*(case when minute<=48 then 1.15 else .85 end); end if;
  else
   attack_factor=case a.mentality when 'ofensiva' then 1.2 when 'defensiva' then 0.8 else 1 end;
   defense_factor=case h.mentality when 'defensiva' then 0.8 when 'ofensiva' then 1.15 else 1 end;
   if h.tactic='defesa' then defense_factor=defense_factor*0.85; end if;
   if a.intensity='alta' then attack_factor=attack_factor*(case when minute<=48 then 1.15 else .85 end); end if;
  end if;
  chance=0.15*attack_factor*defense_factor;
  event_kind=case when y<chance then 'goal' when y<0.55 then 'save' else 'shot' end;
  select lot into chosen from public.team_players where member_id=attacking order by md5(m.seed::text||minute||lot) limit 1;
  insert into public.match_events(match_id,minute,team_id,lot,kind) values(m.id,minute,attacking,chosen,event_kind);
 end loop;
 select count(*) filter(where team_id=h.id and kind='goal'),count(*) filter(where team_id=a.id and kind='goal') into g1,g2 from public.match_events where match_id=m.id;
 update public.matches set home_goals=g1,away_goals=g2,status=case when clock_timestamp()>=m.ends_at then 'finished' else 'live' end where id=m.id;
end $$;
create or replace function public.tick_rooms() returns void language plpgsql security definer set search_path='' as $$
declare rid uuid;
begin
 for rid in select id from public.rooms where status='auction' and ends_at<=clock_timestamp() loop
  begin perform public.advance_auction(rid); exception when others then raise warning 'Leilão %: %',rid,sqlerrm; end;
 end loop;
 for rid in select id from public.rooms where status='competition' loop
  begin perform public.advance_competition(rid); exception when others then raise warning 'Campeonato %: %',rid,sqlerrm; end;
 end loop;
end $$;
-- Apenas a API autorizada é executável por participantes. O cron roda sob a função de banco.
revoke execute on function public.audit_player(),public.advance_auction(uuid),public.advance_competition(uuid),public.tick_rooms() from public,anon,authenticated;
revoke execute on function public.is_admin(),public.in_room(uuid),public.create_room(text,text,text,int,int,int,int,int,int,int),public.join_room(text,text,text),public.toggle_ready(uuid),public.send_message(uuid,text),public.start_auction(uuid),public.place_bid(uuid,int,int),public.set_tactics(uuid,text,text,text,jsonb),public.start_competition(uuid) from public,anon;
grant execute on function public.is_admin(),public.in_room(uuid),public.create_room(text,text,text,int,int,int,int,int,int,int),public.join_room(text,text,text),public.toggle_ready(uuid),public.send_message(uuid,text),public.start_auction(uuid),public.place_bid(uuid,int,int),public.set_tactics(uuid,text,text,text,jsonb),public.start_competition(uuid) to authenticated;
alter publication supabase_realtime add table public.rooms,public.room_members,public.room_player_pool,public.bids,public.team_players,public.room_messages,public.matches,public.match_events;
-- Imagens privadas, acessíveis apenas a sessões autenticadas.
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types) values('player-images','player-images',false,5242880,array['image/jpeg','image/png','image/webp']) on conflict(id) do nothing;
create policy player_images_read on storage.objects for select to authenticated using(bucket_id='player-images');
create policy player_images_insert on storage.objects for insert to authenticated with check(bucket_id='player-images' and public.is_admin());
create policy player_images_update on storage.objects for update to authenticated using(bucket_id='player-images' and public.is_admin()) with check(bucket_id='player-images' and public.is_admin());
create policy player_images_delete on storage.objects for delete to authenticated using(bucket_id='player-images' and public.is_admin());

create function public.server_clock() returns timestamptz language sql volatile set search_path='' as $$ select clock_timestamp() $$;
revoke execute on function public.server_clock() from public,anon;
grant execute on function public.server_clock() to authenticated;
