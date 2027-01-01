begin;
create schema if not exists sar_family;
revoke all on schema sar_family from public, anon, authenticated;
create table if not exists sar_family.groups (
 id uuid primary key default gen_random_uuid(),
 invite uuid unique default gen_random_uuid(), expires timestamptz default now()+interval '1 day'
);
create table if not exists sar_family.members (
 id uuid primary key default gen_random_uuid(), gid uuid not null references sar_family.groups on delete cascade,
 name text not null check(char_length(name) between 1 and 24), owner boolean not null,
 digest bytea not null unique, unique(gid,name)
);
create table if not exists sar_family.games (
 gid uuid references sar_family.groups on delete cascade, app bigint check(app between 1 and 4294967295),
 title text not null check(char_length(title) between 1 and 150), completed timestamptz,
 primary key(gid,app)
);
create table if not exists sar_family.votes (
 gid uuid not null, app bigint not null, member uuid references sar_family.members on delete cascade,
 note text not null default '' check(char_length(note)<=160), stamp timestamptz default clock_timestamp(),
 primary key(gid,app,member),foreign key(gid,app) references sar_family.games on delete cascade
);
alter table sar_family.groups enable row level security;
alter table sar_family.members enable row level security;
alter table sar_family.games enable row level security;
alter table sar_family.votes enable row level security;
revoke all on all tables in schema sar_family from public, anon, authenticated;
create or replace function public.sar_family_v1(p jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
 op text:=p->>'op'; g uuid; me uuid; admin boolean; ticket text; who text:=btrim(p->>'name');
 aid bigint; rec sar_family.groups%rowtype; items jsonb; people jsonb;
begin
 if octet_length(p::text)>4096 then return '{"error":"invalid"}'; end if;
 if op in ('create','join') then
  if who is null or char_length(who) not between 1 and 24 or who ~ '[[:cntrl:]]' then return '{"error":"name"}'; end if;
  admin:=op='create';
  if admin then
   insert into sar_family.groups default values returning id into g;
  else
   select id into g from sar_family.groups where invite=(p->>'code')::uuid and expires>now() for update;
   if g is null then return '{"error":"invite"}'; end if;
   if (select count(*) from sar_family.members where gid=g)>=6 then return '{"error":"full"}'; end if;
   if exists(select from sar_family.members where gid=g and lower(name)=lower(who)) then return '{"error":"name"}'; end if;
   update sar_family.groups set invite=null where id=g;
  end if;
  ticket:=gen_random_uuid()::text||gen_random_uuid()::text;
  insert into sar_family.members(gid,name,owner,digest) values(g,who,admin,sha256(convert_to(ticket,'UTF8'))) returning id into me;
 else
  select gid into g from sar_family.members where digest=sha256(convert_to(p->>'token','UTF8'));
  if g is null then return '{"error":"session"}'; end if;
  perform 1 from sar_family.groups where id=g for update;
  select id,owner into me,admin from sar_family.members where gid=g and digest=sha256(convert_to(p->>'token','UTF8'));
  if me is null then return '{"error":"session"}'; end if;
  if op='invite' and admin then
   update sar_family.groups set invite=gen_random_uuid(),expires=now()+interval '1 day' where id=g;
  elsif op='kick' and admin then
   delete from sar_family.members where gid=g and id=(p->>'member')::uuid and not owner;
   update sar_family.groups set invite=null where id=g;
  elsif op='leave' then
   if admin then delete from sar_family.groups where id=g;
   else delete from sar_family.members where id=me; end if;
   return '{"left":true}';
  elsif op in ('vote','cancel','done') then
   aid:=(p->>'app')::bigint;
   if op='vote' then
    if exists(select from sar_family.games where gid=g and app=aid and completed is not null) then return '{"error":"done"}'; end if;
    if not exists(select from sar_family.games where gid=g and app=aid) then
     if (select count(*) from sar_family.games where gid=g and completed is null)>=50 then return '{"error":"limit"}'; end if;
     insert into sar_family.games(gid,app,title) values(g,aid,btrim(p->>'title'));
    end if;
    insert into sar_family.votes(gid,app,member,note) values(g,aid,me,coalesce(p->>'note',''))
      on conflict(gid,app,member) do update set note=excluded.note;
   elsif op='cancel' then
    delete from sar_family.votes where gid=g and app=aid and member=me and exists
     (select from sar_family.games where gid=g and app=aid and completed is null);
   else
    update sar_family.games set completed=now() where gid=g and app=aid and completed is null;
   end if;
  elsif op is distinct from 'list' then return '{"error":"invalid"}'; end if;
 end if;
 delete from sar_family.games x where x.gid=g and x.completed is null and not exists
 (select from sar_family.votes v where v.gid=g and v.app=x.app);
 select * into rec from sar_family.groups where id=g;
 select jsonb_agg(jsonb_build_object('id',id,'name',name,'owner',owner) order by owner desc,name)
 into people from sar_family.members where gid=g;
 select jsonb_agg(to_jsonb(t) order by completed nulls first,n desc,app) into items from (
   select x.app::text app,x.title,x.completed,count(m.id) n,
     coalesce(jsonb_agg(jsonb_build_object('id',m.id,'name',m.name,'note',v.note,'at',v.stamp)
       order by v.stamp) filter(where m.id is not null),'[]') votes
   from sar_family.games x left join sar_family.votes v on x.gid=v.gid and x.app=v.app
   left join sar_family.members m on m.id=v.member and m.gid=g
   where x.gid=g group by x.gid,x.app order by x.completed desc nulls first limit 100
 ) t;
 return jsonb_strip_nulls(jsonb_build_object('me',me,'admin',admin,'token',ticket,'members',people,
 'code',case when admin and rec.expires>now() then rec.invite end,'games',coalesce(items,'[]')));
exception when data_exception or integrity_constraint_violation then return '{"error":"invalid"}';
end $$;
revoke all on function public.sar_family_v1(jsonb) from public,authenticated;
grant execute on function public.sar_family_v1(jsonb) to anon;
commit;
