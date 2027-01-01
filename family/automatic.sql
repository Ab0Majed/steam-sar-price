-- Run after setup.sql. Access requires a verified ID in the exact roster.
begin;
create table if not exists sar_family.logins(
 hash bytea primary key, account text not null, challenge text, expires timestamptz not null
);
alter table sar_family.logins enable row level security;
revoke all on sar_family.logins from public,anon,authenticated;
create index if not exists login_expiry on sar_family.logins(expires);
alter table sar_family.groups add column if not exists roster text unique;
alter table sar_family.members add column if not exists account text;
alter table sar_family.members add column if not exists private_key text;
alter table sar_family.members add column if not exists linked_at timestamptz default now();
create index if not exists recent_links on sar_family.members(account,linked_at);
create unique index if not exists roster_member on sar_family.members(gid,account);
create or replace function public.sar_steam_issue(sid text, challenge text) returns text
language plpgsql security definer set search_path='' as $$
declare code text:=gen_random_uuid()::text;
begin
 if sid !~ '^76561[0-9]{12}$' or challenge !~ '^[a-f0-9]{64}$' or challenge is null then raise exception 'invalid'; end if;
 delete from sar_family.logins where expires<=now();
 insert into sar_family.logins values(sha256(convert_to(code,'UTF8')),sid,challenge,now()+interval '90 seconds');
 return code;
end $$;
revoke all on function public.sar_steam_issue(text,text) from public,anon,authenticated;
grant execute on function public.sar_steam_issue(text,text) to service_role;
create or replace function public.sar_family_auto(p jsonb) returns jsonb
language plpgsql security definer set search_path='' as $$
declare
 op text:=p->>'op'; sid text; ids text[]; grp text:=p->>'group'; g uuid; k text; result jsonb;
 login text; who text; keyhash bytea:=sha256(convert_to(p->>'token','UTF8'));
begin
 if octet_length(p::text)>4096 then return '{"error":"invalid"}';end if;
 if op='connect' then
  delete from sar_family.logins where hash=sha256(convert_to(p->>'code','UTF8'))
   and expires>now() and challenge=encode(sha256(convert_to(p->>'verifier','UTF8')),'hex')
   and account=p->>'account' returning account into sid;
  if sid is null then return '{"error":"verify"}';end if;
  login:=gen_random_uuid()::text||gen_random_uuid()::text;
  insert into sar_family.logins values(sha256(convert_to(login,'UTF8')),sid,null,now()+interval '90 days');
  op:='list';
 else
  select account into sid from sar_family.logins where hash=keyhash and expires>now() and challenge is null and account=p->>'account';
  if sid is null then return '{"error":"session"}';end if;
  if op='leave' then delete from sar_family.logins where hash=keyhash;return '{"left":true}';end if;
 end if;
 if op is null or op not in ('list','vote','cancel','done') then return '{"error":"invalid"}';end if;
 select array_agg(distinct x order by x) into ids from jsonb_array_elements_text(p->'roster') x;
 if grp is null or grp !~ '^[1-9][0-9]{0,19}$' or ids is null or cardinality(ids) not between 1 and 6
  or not (sid=any(ids)) or exists(select from unnest(ids) n where n is null or n !~ '^76561[0-9]{12}$')
 then return '{"error":"roster"}';end if;
 if op<>'list' and (p->>'scope') is distinct from encode(sha256(convert_to(grp||':'||array_to_string(ids,','),'UTF8')),'hex') then return '{"error":"changed"}';end if;
 perform pg_advisory_xact_lock(sid::bigint);
 select id into g from sar_family.groups where roster=grp||':'||array_to_string(ids,',');
 if (g is null or not exists(select from sar_family.members where gid=g and account=sid))
   and (select count(*) from sar_family.members where account=sid and linked_at>now()-interval '24 hours')>=12
 then return '{"error":"http429"}';end if;
 if g is null then
  insert into sar_family.groups(roster,invite,expires) values(grp||':'||array_to_string(ids,','),null,null)
  on conflict(roster) do update set invite=null returning id into g;
 end if;
 select private_key into k from sar_family.members where gid=g and account=sid;
 if k is null then
  k:=gen_random_uuid()::text||gen_random_uuid()::text;
  who:=left(coalesce(nullif(btrim(regexp_replace(p->>'name','[[:cntrl:]]','','g')),''),'Steam'),16)||' · '||right(sid,4);
  if exists(select from sar_family.members where gid=g and name=who) then who:='Steam '||sid;end if;
  insert into sar_family.members(gid,name,owner,digest,account,private_key)
   values(g,who,false,sha256(convert_to(k,'UTF8')),sid,k);
 end if;
 result:=public.sar_family_v1(jsonb_build_object('op',op,'token',k,'app',p->>'app','title',p->>'title','note',p->>'note'));
 return result||jsonb_strip_nulls(jsonb_build_object('token',login,'automatic',true,'scope',encode(sha256(convert_to(grp||':'||array_to_string(ids,','),'UTF8')),'hex')));
exception when data_exception or integrity_constraint_violation then return '{"error":"invalid"}';
end $$;
revoke all on function public.sar_family_auto(jsonb) from public,authenticated;
grant execute on function public.sar_family_auto(jsonb) to anon;
commit;
