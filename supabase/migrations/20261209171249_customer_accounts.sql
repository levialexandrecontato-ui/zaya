begin;
-- Conta do cliente: criada junto com a primeira reserva (profiles já existe).
-- Login por CPF, e-mail ou WhatsApp + código de 6 dígitos enviado pelo
-- WhatsApp (modelo de autenticação). Sem senha. Códigos e sessões guardados
-- apenas como hash, em tabelas privadas sem acesso pelas APIs.

create table zaya_private.customer_login_codes (
 id uuid primary key default gen_random_uuid(),
 profile_id uuid not null references public.profiles(id) on delete cascade,
 code_hash bytea not null check(octet_length(code_hash)=32),
 expires_at timestamptz not null,
 attempts integer not null default 0 check(attempts between 0 and 10),
 consumed_at timestamptz,
 created_at timestamptz not null default now()
);
create index customer_login_codes_profile on zaya_private.customer_login_codes(profile_id,created_at desc);
create table zaya_private.customer_sessions (
 token_hash bytea primary key check(octet_length(token_hash)=32),
 profile_id uuid not null references public.profiles(id) on delete cascade,
 expires_at timestamptz not null,
 revoked_at timestamptz,
 created_at timestamptz not null default now()
);
create index customer_sessions_profile on zaya_private.customer_sessions(profile_id);
do $$ declare t text; begin
 foreach t in array array['customer_login_codes','customer_sessions'] loop
  execute format('alter table zaya_private.%I enable row level security',t);
  execute format('alter table zaya_private.%I force row level security',t);
  execute format('revoke all on zaya_private.%I from public,anon,authenticated,service_role',t);
 end loop;
end $$;

create function zaya_private.customer_profile_by_identifier(p_kind text,p_value text) returns uuid language sql stable security definer set search_path='' as $$
 select id from public.profiles where archived_at is null and (
  (p_kind='cpf' and cpf=p_value) or (p_kind='email' and email=lower(btrim(p_value))) or (p_kind='phone' and phone_e164=p_value))
  and exists(select 1 from public.bookings b where b.customer_id=profiles.id)
 limit 1;
$$;

create function zaya_private.customer_auth_command(p_key text,p_action text,p_document jsonb) returns jsonb
language plpgsql volatile security definer set search_path='' as $$
declare profile uuid;phone text;first_name text;code zaya_private.customer_login_codes%rowtype;session zaya_private.customer_sessions%rowtype;recent integer;
begin
 if p_key is null or p_key !~ '^[a-f0-9]{64}$' or not exists(select 1 from zaya_private.commerce_gateway where key_hash=sha256(convert_to(p_key,'UTF8'))) then raise exception 'Gateway denied' using errcode='42501';end if;
 if p_document is null or jsonb_typeof(p_document)<>'object' or length(p_document::text)>4096 then raise exception 'Invalid document' using errcode='22023';end if;
 if p_action in ('request','verify') then
  if coalesce(p_document->>'kind','') not in ('cpf','email','phone') or length(coalesce(p_document->>'value',''))not between 5 and 254 then raise exception 'Invalid identifier' using errcode='22023';end if;
  profile:=zaya_private.customer_profile_by_identifier(p_document->>'kind',p_document->>'value');
  if p_action='request' then
   if coalesce(p_document->>'code','') !~ '^[0-9]{6}$' then raise exception 'Invalid code' using errcode='22023';end if;
   if profile is null then return jsonb_build_object('found',false);end if;
   select phone_e164,split_part(full_name,' ',1) into phone,first_name from public.profiles where id=profile;
   if phone is null then return jsonb_build_object('found',false);end if;
   select count(*) into recent from zaya_private.customer_login_codes where profile_id=profile and created_at>now()-interval '15 minutes';
   if recent>=3 then return jsonb_build_object('found',true,'limited',true);end if;
   -- Um novo código invalida os anteriores.
   update zaya_private.customer_login_codes set consumed_at=now() where profile_id=profile and consumed_at is null;
   insert into zaya_private.customer_login_codes(profile_id,code_hash,expires_at) values(profile,sha256(convert_to(p_key||':otp:'||profile::text||':'||(p_document->>'code'),'UTF8')),now()+interval '10 minutes');
   return jsonb_build_object('found',true,'phone',phone);
  end if;
  if coalesce(p_document->>'code','') !~ '^[0-9]{6}$' or coalesce(p_document->>'session_token','') !~ '^[a-f0-9]{64}$' then raise exception 'Invalid code' using errcode='22023';end if;
  if profile is null then return jsonb_build_object('ok',false);end if;
  select * into code from zaya_private.customer_login_codes where profile_id=profile and consumed_at is null and expires_at>now() order by created_at desc limit 1 for update;
  if code.id is null or code.attempts>=5 then return jsonb_build_object('ok',false);end if;
  if code.code_hash<>sha256(convert_to(p_key||':otp:'||profile::text||':'||(p_document->>'code'),'UTF8')) then
   update zaya_private.customer_login_codes set attempts=attempts+1 where id=code.id;
   return jsonb_build_object('ok',false);
  end if;
  update zaya_private.customer_login_codes set consumed_at=now() where id=code.id;
  insert into zaya_private.customer_sessions(token_hash,profile_id,expires_at) values(sha256(convert_to(p_document->>'session_token','UTF8')),profile,now()+interval '30 days');
  return jsonb_build_object('ok',true);
 end if;
 if p_action in ('session','logout') then
  if coalesce(p_document->>'session_token','') !~ '^[a-f0-9]{64}$' then raise exception 'Session denied' using errcode='42501';end if;
  select * into session from zaya_private.customer_sessions where token_hash=sha256(convert_to(p_document->>'session_token','UTF8'));
  if session.token_hash is null or session.revoked_at is not null or session.expires_at<=now() then raise exception 'Session denied' using errcode='42501';end if;
  if p_action='logout' then update zaya_private.customer_sessions set revoked_at=now() where token_hash=session.token_hash;return jsonb_build_object('ok',true);end if;
  return (select jsonb_build_object('name',split_part(p.full_name,' ',1),
   'bookings',coalesce((select jsonb_agg(zaya_private.checkout_view(b.id)||case when b.status in ('confirmed','balance_pending','fully_paid') then jsonb_build_object('balance_token',zaya_private.balance_token(p_key,b.id)) else '{}'::jsonb end order by b.event_date desc,b.created_at desc)
     from public.bookings b join zaya_private.checkout_contracts c on c.id=b.id where b.customer_id=p.id and b.status<>'draft'),'[]'::jsonb))
   from public.profiles p where p.id=session.profile_id);
 end if;
 raise exception 'Invalid action' using errcode='22023';
end $$;
create function public.customer_auth_command(p_key text,p_action text,p_document jsonb) returns jsonb language sql volatile security invoker set search_path='' as $$select zaya_private.customer_auth_command(p_key,p_action,p_document);$$;
revoke all on function zaya_private.customer_auth_command(text,text,jsonb),public.customer_auth_command(text,text,jsonb),zaya_private.customer_profile_by_identifier(text,text) from public,anon,authenticated,service_role;
grant execute on function zaya_private.customer_auth_command(text,text,jsonb),public.customer_auth_command(text,text,jsonb) to anon;
commit;
