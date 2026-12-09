begin;
-- Mensagens automáticas do WhatsApp para cliente e admin.
-- Reaproveita notification_logs/meta_notification_command (idempotência por chave).

alter table public.notification_logs drop constraint notification_logs_event_type_check;
alter table public.notification_logs add constraint notification_logs_event_type_check check(event_type in ('BOOKING_CREATED','DEPOSIT_CONFIRMED','CUSTOMER_DEPOSIT_CONFIRMED','BALANCE_PAID','PAYMENT_FAILED','BALANCE_REMINDER','BALANCE_DUE_TODAY'));

do $$ declare definition text; needle text:='coalesce(p_document->>''event'','''') not in (''BOOKING_CREATED'',''DEPOSIT_CONFIRMED'')'; begin
 definition:=pg_get_functiondef('zaya_private.meta_notification_command(text,text,jsonb)'::regprocedure);
 if position(needle in definition)=0 then raise exception 'Unexpected notification event guard';end if;
 execute replace(definition,needle,'coalesce(p_document->>''event'','''') not in (''BOOKING_CREATED'',''DEPOSIT_CONFIRMED'',''CUSTOMER_DEPOSIT_CONFIRMED'',''BALANCE_PAID'',''PAYMENT_FAILED'',''BALANCE_REMINDER'',''BALANCE_DUE_TODAY'')');
end $$;

-- Dados mínimos para montar as mensagens de uma reserva (somente servidor).
create function zaya_private.notification_context(p_key text,p_code text) returns jsonb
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
  'admin_enabled',s.admin_notification_enabled,'admin_phone_1',s.admin_notification_phone_1,'admin_phone_2',s.admin_notification_phone_2)
 into result from public.bookings b join public.profiles p on p.id=b.customer_id cross join public.booking_settings s where b.public_code=p_code and s.singleton;
 return result;
end $$;

-- Reservas que recebem lembrete do restante hoje (horário de Jacareí).
create function zaya_private.notification_due(p_key text) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare today date:=(now() at time zone 'America/Sao_Paulo')::date;
begin
 if p_key is null or p_key !~ '^[a-f0-9]{64}$' or not exists(select 1 from zaya_private.commerce_gateway where key_hash=sha256(convert_to(p_key,'UTF8'))) then raise exception 'Gateway denied' using errcode='42501';end if;
 return coalesce((select jsonb_agg(jsonb_build_object('code',b.public_code,'event',case when b.balance_due_date=today then 'BALANCE_DUE_TODAY' else 'BALANCE_REMINDER' end))
  from public.bookings b
  where b.status in ('confirmed','balance_pending') and coalesce(b.balance_cents,0)>0 and b.balance_due_date in (today,today+3)
   and exists(select 1 from public.payments where booking_id=b.id and type='deposit' and provider='mercadopago' and status='paid')
   and not exists(select 1 from public.payments where booking_id=b.id and type='balance' and status in ('paid','processing'))),'[]'::jsonb);
end $$;

create function public.notification_context(p_key text,p_code text) returns jsonb language sql stable security invoker set search_path='' as $$select zaya_private.notification_context(p_key,p_code);$$;
create function public.notification_due(p_key text) returns jsonb language sql stable security invoker set search_path='' as $$select zaya_private.notification_due(p_key);$$;
revoke all on function zaya_private.notification_context(text,text),zaya_private.notification_due(text),public.notification_context(text,text),public.notification_due(text) from public,anon,authenticated,service_role;
grant execute on function zaya_private.notification_context(text,text),zaya_private.notification_due(text),public.notification_context(text,text),public.notification_due(text) to anon;
commit;
