begin;
-- Lembretes de aniversário/mêsversário ligados para toda cliente que reserva.
-- A cliente pode desligar em "Minha conta"; a escolha vale para todas as reservas dela.
alter table public.profiles add column whatsapp_reminders boolean not null default true;
comment on column public.booking_personalizations.reminders_opt_in is 'Obsoleto: a escolha agora fica em profiles.whatsapp_reminders.';

-- Contexto das mensagens agora traz tema, nome e idade (aviso do admin e lembretes).
create or replace function zaya_private.notification_context(p_key text,p_code text) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare result jsonb;
begin
 if p_key is null or p_key !~ '^[a-f0-9]{64}$' or not exists(select 1 from zaya_private.commerce_gateway where key_hash=sha256(convert_to(p_key,'UTF8'))) then raise exception 'Gateway denied' using errcode='42501';end if;
 if coalesce(p_code,'') !~ '^ZF-[0-9]{6,30}$' then raise exception 'Invalid code' using errcode='22023';end if;
 select jsonb_build_object('booking_id',b.id,'code',b.public_code,'status',b.status,'event_date',b.event_date,'balance_due_date',b.balance_due_date,
  'total_cents',b.total_cents,'deposit_cents',b.deposit_cents,'balance_cents',b.balance_cents,
  'items',(select string_agg(name_snapshot,', ' order by created_at,id) from public.booking_items where booking_id=b.id),
  'customer_name',split_part(p.full_name,' ',1),'customer_full_name',p.full_name,'customer_phone',p.phone_e164,
  'payment_status',coalesce((select status from public.payments where booking_id=b.id and type='deposit' and provider='mercadopago'),'pending'),
  'balance_payment_status',coalesce((select status from public.payments where booking_id=b.id and type='balance' and provider='mercadopago'),'pending'),
  'balance_token',zaya_private.balance_token(p_key,b.id),
  'theme',bp.theme,'honoree',bp.honoree,'honoree_age',bp.honoree_age,'honoree_age_unit',bp.honoree_age_unit,'reminders_opt_in',p.whatsapp_reminders,
  'admin_enabled',s.admin_notification_enabled,'admin_phone_1',s.admin_notification_phone_1,'admin_phone_2',s.admin_notification_phone_2)
 into result from public.bookings b join public.profiles p on p.id=b.customer_id cross join public.booking_settings s left join public.booking_personalizations bp on bp.booking_id=b.id where b.public_code=p_code and s.singleton;
 return result;
end $$;

-- Lembretes do dia. Aniversário: 45 dias antes. Mêsversário (bebês com menos de 1 ano): 10 dias antes.
-- A data da festa é a referência do aniversário; a idade informada diz quantos anos/meses a criança fez.
create or replace function zaya_private.notification_due(p_key text) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare today date:=(now() at time zone 'America/Sao_Paulo')::date; marketing boolean;
begin
 if p_key is null or p_key !~ '^[a-f0-9]{64}$' or not exists(select 1 from zaya_private.commerce_gateway where key_hash=sha256(convert_to(p_key,'UTF8'))) then raise exception 'Gateway denied' using errcode='42501';end if;
 select coalesce(marketing_reminders_enabled,false) into marketing from public.booking_settings where singleton;
 return coalesce((select jsonb_agg(row) from (
  select jsonb_build_object('code',b.public_code,'event',case when b.balance_due_date=today then 'BALANCE_DUE_TODAY' else 'BALANCE_REMINDER' end) as row
  from public.bookings b
  where b.status in ('confirmed','balance_pending') and coalesce(b.balance_cents,0)>0 and b.balance_due_date in (today,today+3)
   and exists(select 1 from public.payments where booking_id=b.id and type='deposit' and provider='mercadopago' and status='paid')
   and not exists(select 1 from public.payments where booking_id=b.id and type='balance' and status in ('paid','processing'))
  union all
  select jsonb_build_object('code',b.public_code,'event','PICKUP_REMINDER')
  from public.bookings b
  where b.status in ('confirmed','balance_pending','fully_paid') and b.event_date=today+1
   and exists(select 1 from public.payments where booking_id=b.id and type='deposit' and provider='mercadopago' and status='paid')
  union all
  -- Aniversário (anual): 45 dias antes, por até 15 anos.
  select jsonb_build_object('code',b.public_code,'event','BIRTHDAY_REMINDER','turning',x.turning,'unit','anos','when',x.day)
  from public.bookings b join public.booking_personalizations bp on bp.booking_id=b.id join public.profiles pr on pr.id=b.customer_id
  cross join lateral (select n as turning,(b.event_date + make_interval(months=>case when bp.honoree_age_unit='meses' then 12-bp.honoree_age else 0 end) + make_interval(years=>n-case when bp.honoree_age_unit='meses' then 1 else bp.honoree_age end))::date as day
   from generate_series(case when bp.honoree_age_unit='meses' then 1 else bp.honoree_age+1 end, case when bp.honoree_age_unit='meses' then 15 else bp.honoree_age+15 end) n) x
  where marketing and pr.whatsapp_reminders and bp.honoree_age is not null and b.status in ('confirmed','balance_pending','fully_paid','completed')
   and exists(select 1 from public.payments where booking_id=b.id and type='deposit' and provider='mercadopago' and status='paid')
   and x.day=today+45
  union all
  -- Mêsversário: 10 dias antes de cada mês, até os 11 meses.
  select jsonb_build_object('code',b.public_code,'event','MONTHSARY_REMINDER','turning',bp.honoree_age+k,'unit','meses','when',(b.event_date + make_interval(months=>k))::date)
  from public.bookings b join public.booking_personalizations bp on bp.booking_id=b.id join public.profiles pr on pr.id=b.customer_id
  cross join lateral generate_series(1,11-bp.honoree_age) k
  where marketing and pr.whatsapp_reminders and bp.honoree_age_unit='meses' and b.status in ('confirmed','balance_pending','fully_paid','completed')
   and exists(select 1 from public.payments where booking_id=b.id and type='deposit' and provider='mercadopago' and status='paid')
   and (b.event_date + make_interval(months=>k))::date=today+10
 ) due),'[]'::jsonb);
end $$;

-- "Minha conta": mostra e troca a opção de lembretes (ação 'reminders').
create or replace function zaya_private.customer_auth_command(p_key text, p_action text, p_document jsonb) returns jsonb
language plpgsql security definer set search_path='' as $$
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
 if p_action in ('session','logout','reminders') then
  if coalesce(p_document->>'session_token','') !~ '^[a-f0-9]{64}$' then raise exception 'Session denied' using errcode='42501';end if;
  select * into session from zaya_private.customer_sessions where token_hash=sha256(convert_to(p_document->>'session_token','UTF8'));
  if session.token_hash is null or session.revoked_at is not null or session.expires_at<=now() then raise exception 'Session denied' using errcode='42501';end if;
  if p_action='logout' then update zaya_private.customer_sessions set revoked_at=now() where token_hash=session.token_hash;return jsonb_build_object('ok',true);end if;
  if p_action='reminders' then
   if coalesce(p_document->>'enabled','') not in ('true','false') then raise exception 'Invalid choice' using errcode='22023';end if;
   update public.profiles set whatsapp_reminders=(p_document->>'enabled')::boolean where id=session.profile_id;
   return jsonb_build_object('ok',true,'reminders',(p_document->>'enabled')::boolean);
  end if;
  return (select jsonb_build_object('name',split_part(p.full_name,' ',1),'reminders',p.whatsapp_reminders,
   'bookings',coalesce((select jsonb_agg(zaya_private.checkout_view(b.id)||case when b.status in ('confirmed','balance_pending','fully_paid') then jsonb_build_object('balance_token',zaya_private.balance_token(p_key,b.id)) else '{}'::jsonb end order by b.event_date desc,b.created_at desc)
     from public.bookings b join zaya_private.checkout_contracts c on c.id=b.id where b.customer_id=p.id and b.status<>'draft'),'[]'::jsonb))
   from public.profiles p where p.id=session.profile_id);
 end if;
 raise exception 'Invalid action' using errcode='22023';
end $$;
commit;
