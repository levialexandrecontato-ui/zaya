begin;
-- Aviso de retirada: na véspera da festa (o cliente retira no dia da festa, horário a combinar).

alter table public.notification_logs drop constraint notification_logs_event_type_check;
alter table public.notification_logs add constraint notification_logs_event_type_check check(event_type in ('BOOKING_CREATED','DEPOSIT_CONFIRMED','CUSTOMER_DEPOSIT_CONFIRMED','BALANCE_PAID','PAYMENT_FAILED','BALANCE_REMINDER','BALANCE_DUE_TODAY','PICKUP_REMINDER'));

do $$ declare definition text; needle text:='''BALANCE_REMINDER'',''BALANCE_DUE_TODAY'')'; begin
 definition:=pg_get_functiondef('zaya_private.meta_notification_command(text,text,jsonb)'::regprocedure);
 if position(needle in definition)=0 then raise exception 'Unexpected notification event guard';end if;
 execute replace(definition,needle,'''BALANCE_REMINDER'',''BALANCE_DUE_TODAY'',''PICKUP_REMINDER'')');
end $$;

create or replace function zaya_private.notification_due(p_key text) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare today date:=(now() at time zone 'America/Sao_Paulo')::date;
begin
 if p_key is null or p_key !~ '^[a-f0-9]{64}$' or not exists(select 1 from zaya_private.commerce_gateway where key_hash=sha256(convert_to(p_key,'UTF8'))) then raise exception 'Gateway denied' using errcode='42501';end if;
 return coalesce((select jsonb_agg(row) from (
  select jsonb_build_object('code',b.public_code,'event',case when b.balance_due_date=today then 'BALANCE_DUE_TODAY' else 'BALANCE_REMINDER' end) as row
  from public.bookings b
  where b.status in ('confirmed','balance_pending') and coalesce(b.balance_cents,0)>0 and b.balance_due_date in (today,today+3)
   and exists(select 1 from public.payments where booking_id=b.id and type='deposit' and provider='mercadopago' and status='paid')
   and not exists(select 1 from public.payments where booking_id=b.id and type='balance' and status in ('paid','processing'))
  union all
  -- Festa amanhã com o sinal pago: aviso de retirada com endereço.
  select jsonb_build_object('code',b.public_code,'event','PICKUP_REMINDER')
  from public.bookings b
  where b.status in ('confirmed','balance_pending','fully_paid') and b.event_date=today+1
   and exists(select 1 from public.payments where booking_id=b.id and type='deposit' and provider='mercadopago' and status='paid')
 ) due),'[]'::jsonb);
end $$;
commit;
