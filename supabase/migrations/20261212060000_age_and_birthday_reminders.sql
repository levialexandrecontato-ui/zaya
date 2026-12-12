begin;
-- Idade do aniversariante, autorização para lembretes e lembretes de aniversário/mêsversário.

alter table public.booking_personalizations
 add column honoree_age smallint check (honoree_age is null or honoree_age between 0 and 120),
 add column honoree_age_unit text check (honoree_age_unit is null or honoree_age_unit in ('anos','meses')),
 add column reminders_opt_in boolean not null default false,
 add constraint booking_personalizations_age_pair check ((honoree_age is null) = (honoree_age_unit is null)),
 add constraint booking_personalizations_months check (honoree_age_unit is distinct from 'meses' or honoree_age between 0 and 11);

-- Liga os lembretes só depois que os modelos de mensagem forem aprovados na Meta.
alter table public.booking_settings add column marketing_reminders_enabled boolean not null default false;

-- Tema, nome, idade e autorização gravados pelo servidor do site logo após criar a reserva.
create function zaya_private.booking_personalization_set(p_key text,p_code text,p_theme text,p_honoree text,p_age smallint,p_age_unit text,p_reminders boolean) returns jsonb
language plpgsql security definer set search_path='' as $$
declare v_booking uuid; v_theme text:=nullif(btrim(regexp_replace(coalesce(p_theme,''),'[\x00-\x1f\x7f]+',' ','g')),''); v_honoree text:=nullif(btrim(regexp_replace(coalesce(p_honoree,''),'[\x00-\x1f\x7f]+',' ','g')),'');
begin
 if p_key is null or p_key !~ '^[a-f0-9]{64}$' or not exists(select 1 from zaya_private.commerce_gateway where key_hash=sha256(convert_to(p_key,'UTF8'))) then raise exception 'Gateway denied' using errcode='42501';end if;
 if coalesce(p_code,'') !~ '^ZF-[0-9]{6,30}$' or v_theme is null or char_length(v_theme) not between 2 and 120 or char_length(coalesce(v_honoree,'')) > 120
  or (p_age is null) <> (p_age_unit is null) or (p_age_unit is not null and p_age_unit not in ('anos','meses'))
  or (p_age is not null and (p_age < 0 or p_age > case when p_age_unit='meses' then 11 else 120 end)) then raise exception 'Invalid personalization' using errcode='22023';end if;
 select id into v_booking from public.bookings where public_code=p_code and status in ('held','awaiting_deposit');
 if v_booking is null then raise exception 'Booking not open' using errcode='22023';end if;
 insert into public.booking_personalizations(booking_id,theme,honoree,honoree_age,honoree_age_unit,reminders_opt_in) values(v_booking,v_theme,v_honoree,p_age,p_age_unit,coalesce(p_reminders,false))
 on conflict (booking_id) do update set theme=excluded.theme,honoree=excluded.honoree,honoree_age=excluded.honoree_age,honoree_age_unit=excluded.honoree_age_unit,reminders_opt_in=excluded.reminders_opt_in,updated_at=now();
 return jsonb_build_object('saved',true);
end $$;
create function public.booking_personalization_set(p_key text,p_code text,p_theme text,p_honoree text,p_age smallint,p_age_unit text,p_reminders boolean) returns jsonb language sql security invoker set search_path='' as $$select zaya_private.booking_personalization_set(p_key,p_code,p_theme,p_honoree,p_age,p_age_unit,p_reminders);$$;
revoke all on function zaya_private.booking_personalization_set(text,text,text,text,smallint,text,boolean),public.booking_personalization_set(text,text,text,text,smallint,text,boolean) from public,anon,authenticated,service_role;
grant execute on function zaya_private.booking_personalization_set(text,text,text,text,smallint,text,boolean),public.booking_personalization_set(text,text,text,text,smallint,text,boolean) to anon;
-- A versão antiga (só tema e nome) continua funcionando durante a troca do site.
create or replace function zaya_private.booking_personalization_set(p_key text,p_code text,p_theme text,p_honoree text) returns jsonb
language sql security definer set search_path='' as $$select zaya_private.booking_personalization_set(p_key,p_code,p_theme,p_honoree,null::smallint,null::text,false);$$;

-- Novos eventos de lembrete no registro de mensagens.
alter table public.notification_logs drop constraint notification_logs_event_type_check;
alter table public.notification_logs add constraint notification_logs_event_type_check check(event_type in ('BOOKING_CREATED','DEPOSIT_CONFIRMED','CUSTOMER_DEPOSIT_CONFIRMED','BALANCE_PAID','PAYMENT_FAILED','BALANCE_REMINDER','BALANCE_DUE_TODAY','PICKUP_REMINDER','BIRTHDAY_REMINDER','MONTHSARY_REMINDER'));
do $$ declare definition text; needle text:='''BALANCE_REMINDER'',''BALANCE_DUE_TODAY'',''PICKUP_REMINDER'')'; begin
 definition:=pg_get_functiondef('zaya_private.meta_notification_command(text,text,jsonb)'::regprocedure);
 if position(needle in definition)=0 then raise exception 'Unexpected notification event guard';end if;
 execute replace(definition,needle,'''BALANCE_REMINDER'',''BALANCE_DUE_TODAY'',''PICKUP_REMINDER'',''BIRTHDAY_REMINDER'',''MONTHSARY_REMINDER'')');
end $$;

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
  'theme',bp.theme,'honoree',bp.honoree,'honoree_age',bp.honoree_age,'honoree_age_unit',bp.honoree_age_unit,'reminders_opt_in',coalesce(bp.reminders_opt_in,false),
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
  from public.bookings b join public.booking_personalizations bp on bp.booking_id=b.id
  cross join lateral (select n as turning,(b.event_date + make_interval(months=>case when bp.honoree_age_unit='meses' then 12-bp.honoree_age else 0 end) + make_interval(years=>n-case when bp.honoree_age_unit='meses' then 1 else bp.honoree_age end))::date as day
   from generate_series(case when bp.honoree_age_unit='meses' then 1 else bp.honoree_age+1 end, case when bp.honoree_age_unit='meses' then 15 else bp.honoree_age+15 end) n) x
  where marketing and bp.reminders_opt_in and bp.honoree_age is not null and b.status in ('confirmed','balance_pending','fully_paid','completed')
   and exists(select 1 from public.payments where booking_id=b.id and type='deposit' and provider='mercadopago' and status='paid')
   and x.day=today+45
  union all
  -- Mêsversário: 10 dias antes de cada mês, até os 11 meses.
  select jsonb_build_object('code',b.public_code,'event','MONTHSARY_REMINDER','turning',bp.honoree_age+k,'unit','meses','when',(b.event_date + make_interval(months=>k))::date)
  from public.bookings b join public.booking_personalizations bp on bp.booking_id=b.id
  cross join lateral generate_series(1,11-bp.honoree_age) k
  where marketing and bp.reminders_opt_in and bp.honoree_age_unit='meses' and b.status in ('confirmed','balance_pending','fully_paid','completed')
   and exists(select 1 from public.payments where booking_id=b.id and type='deposit' and provider='mercadopago' and status='paid')
   and (b.event_date + make_interval(months=>k))::date=today+10
 ) due),'[]'::jsonb);
end $$;
commit;
