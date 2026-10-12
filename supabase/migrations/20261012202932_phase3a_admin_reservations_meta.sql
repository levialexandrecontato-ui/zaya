begin;
-- Local Phase 3A only: read-only reservation UI needs no booking schema change.
create index bookings_admin_created on public.bookings(created_at desc,id);
alter table public.booking_settings
 add column admin_notification_enabled boolean not null default false,
 add column admin_notification_phone_1 text check(admin_notification_phone_1 ~ '^\+[1-9][0-9]{7,14}$'),
 add column admin_notification_phone_2 text check(admin_notification_phone_2 ~ '^\+[1-9][0-9]{7,14}$'),
 add constraint notification_primary_required check(not admin_notification_enabled or admin_notification_phone_1 is not null),
 add constraint notification_secondary_requires_primary check(admin_notification_phone_2 is null or admin_notification_phone_1 is not null),
 add constraint notification_distinct_phones check(admin_notification_phone_2 is null or admin_notification_phone_2<>admin_notification_phone_1);

create function public.admin_notification_settings(p_enabled boolean,p_phone_1 text,p_phone_2 text default null) returns jsonb
language plpgsql security invoker set search_path='' as $$
declare result jsonb;
begin
 if not zaya_private.is_admin() then raise exception 'Admin denied' using errcode='42501';end if;
 if p_enabled is null or (p_phone_1 is not null and p_phone_1 !~ '^\+[1-9][0-9]{7,14}$') or (p_phone_2 is not null and p_phone_2 !~ '^\+[1-9][0-9]{7,14}$') or (p_enabled and p_phone_1 is null) or (p_phone_2 is not null and (p_phone_1 is null or p_phone_1=p_phone_2)) then raise exception 'Invalid notification recipients' using errcode='22023';end if;
 update public.booking_settings set admin_notification_enabled=p_enabled,admin_notification_phone_1=p_phone_1,admin_notification_phone_2=p_phone_2,updated_by=auth.uid() where singleton
 returning jsonb_build_object('enabled',admin_notification_enabled,'phone1',admin_notification_phone_1,'phone2',admin_notification_phone_2) into result;
 if result is null then raise exception 'Settings unavailable' using errcode='22023';end if;return result;
end $$;
revoke all on function public.admin_notification_settings(boolean,text,text) from public,anon,authenticated,service_role;
grant execute on function public.admin_notification_settings(boolean,text,text) to authenticated;

-- Reuse notification_logs. Admin recipients need not be customer profiles.
alter table public.notification_logs
 alter column customer_id drop not null,
 add column provider text check(length(provider) between 1 and 100),
 add column recipient_e164 text check(recipient_e164 ~ '^\+[1-9][0-9]{7,14}$'),
 add column language_code text check(language_code ~ '^[a-z]{2}(_[A-Z]{2})?$'),
 add column event_type text check(event_type in ('BOOKING_CREATED','DEPOSIT_CONFIRMED')),
 add column idempotency_key text unique check(idempotency_key ~ '^[a-f0-9]{64}$'),
 add column payload_hash text check(payload_hash ~ '^[a-f0-9]{64}$'),
 add column accepted_at timestamptz,
 add column delivered_at timestamptz,
 add column read_at timestamptz,
 add column failed_at timestamptz,
 add column error_key text check(error_key in ('GRAPH_API_ERROR','TIMEOUT','NETWORK_ERROR','INVALID_PROVIDER_RESPONSE','META_DELIVERY_FAILED')),
 add column error_code integer check(error_code>=0),
 add column updated_at timestamptz not null default now(),
 add constraint notification_meta_recipient check(provider is distinct from 'meta_whatsapp' or (channel='whatsapp' and recipient_e164 is not null and language_code is not null and event_type is not null and idempotency_key is not null and payload_hash is not null)),
 add constraint notification_customer_or_admin_recipient check(customer_id is not null or (provider is not distinct from 'meta_whatsapp' and recipient_e164 is not null));
alter table public.notification_logs drop constraint notification_logs_status_check;
alter table public.notification_logs add constraint notification_logs_status_check check(status in ('pending','sent','delivered','read','failed','cancelled'));
create unique index notification_meta_provider_id on public.notification_logs(provider,provider_reference) where provider='meta_whatsapp' and provider_reference is not null;
create trigger touch_updated_at before update on public.notification_logs for each row execute function zaya_private.touch_updated_at();

create function zaya_private.guard_meta_log() returns trigger language plpgsql security invoker set search_path='' as $$
begin
 if old.provider='meta_whatsapp' then
  if (to_jsonb(new)-array['status','provider_reference','accepted_at','sent_at','delivered_at','read_at','failed_at','error_key','error_code','updated_at']) is distinct from (to_jsonb(old)-array['status','provider_reference','accepted_at','sent_at','delivered_at','read_at','failed_at','error_key','error_code','updated_at']) or (old.provider_reference is not null and new.provider_reference is distinct from old.provider_reference) then raise exception 'Message identity is immutable' using errcode='23514';end if;
  if (old.status in ('read','cancelled') and new.status<>old.status) or (old.status='delivered' and new.status not in ('delivered','read')) or (old.status='failed' and new.status in ('pending','sent')) then raise exception 'Delivery status cannot regress' using errcode='23514';end if;
 end if;return new;
end $$;
revoke all on function zaya_private.guard_meta_log() from public,anon,authenticated,service_role;
grant execute on function zaya_private.guard_meta_log() to service_role;
create trigger meta_identity before update on public.notification_logs for each row execute function zaya_private.guard_meta_log();

-- Durable minimal receipts: no raw webhook, message content, contacts or tokens.
create table zaya_private.meta_webhook_events (
 id uuid primary key default gen_random_uuid(),
 event_fingerprint bytea not null unique check(octet_length(event_fingerprint)=32),
 provider_message_id text not null check(length(provider_message_id) between 1 and 512 and provider_message_id ~ '^[A-Za-z0-9_.:/+=-]+$'),
 kind text not null check(kind in ('status','inbound')),
 status text check(status in ('sent','delivered','read','failed')),
 event_at timestamptz not null check(isfinite(event_at)),
 error_code integer check(error_code>=0),
 notification_id uuid references public.notification_logs(id) on delete restrict,
 created_at timestamptz not null default now(),
 check((kind='status' and status is not null) or (kind='inbound' and status is null))
);
alter table zaya_private.meta_webhook_events enable row level security;
alter table zaya_private.meta_webhook_events force row level security;
revoke all on table zaya_private.meta_webhook_events from public,anon,authenticated,service_role;
create index meta_events_message_time on zaya_private.meta_webhook_events(provider_message_id,event_at);
create index meta_events_notification on zaya_private.meta_webhook_events(notification_id) where notification_id is not null;
create trigger protect_identity before update or delete on zaya_private.meta_webhook_events for each row execute function zaya_private.protect_identity();
create trigger prevent_truncate before truncate on zaya_private.meta_webhook_events for each statement execute function zaya_private.protect_identity();
create function zaya_private.guard_meta_event() returns trigger language plpgsql security invoker set search_path='' as $$
begin
 if (to_jsonb(new)-'notification_id') is distinct from (to_jsonb(old)-'notification_id') or (old.notification_id is not null and new.notification_id is distinct from old.notification_id) then raise exception 'Receipt is immutable' using errcode='23514';end if;return new;
end $$;
revoke all on function zaya_private.guard_meta_event() from public,anon,authenticated,service_role;
create trigger immutable_receipt before update on zaya_private.meta_webhook_events for each row execute function zaya_private.guard_meta_event();

create function zaya_private.apply_meta_status(p_message text,p_status text,p_at timestamptz,p_error integer) returns uuid
language plpgsql security definer set search_path='' as $$
declare target public.notification_logs%rowtype;
begin
 select * into target from public.notification_logs where provider='meta_whatsapp' and provider_reference=p_message for update;
 if target.id is null then return null;end if;
 update public.notification_logs set
  status=case when target.status='cancelled' then target.status when p_status='read' then 'read' when p_status='delivered' and target.status<>'read' then 'delivered' when p_status='sent' and target.status='pending' then 'sent' when p_status='failed' and target.status not in ('delivered','read') then 'failed' else target.status end,
  sent_at=case when p_status='sent' then least(sent_at,p_at) else sent_at end,
  delivered_at=case when p_status='delivered' then least(delivered_at,p_at) else delivered_at end,
  read_at=case when p_status='read' then least(read_at,p_at) else read_at end,
  failed_at=case when p_status='failed' then least(failed_at,p_at) else failed_at end,
  error_key=case when p_status in ('delivered','read') then null when p_status='failed' and target.status not in ('delivered','read','cancelled') then 'META_DELIVERY_FAILED' else error_key end,
  error_code=case when p_status in ('delivered','read') then null when p_status='failed' and target.status not in ('delivered','read','cancelled') then p_error else error_code end
 where id=target.id;return target.id;
end $$;
revoke all on function zaya_private.apply_meta_status(text,text,timestamptz,integer) from public,anon,authenticated,service_role;

create function zaya_private.meta_whatsapp_ingest(p_key text,p_events jsonb) returns jsonb
language plpgsql security definer set search_path='' as $$
declare event jsonb;fingerprint bytea;message text;kind text;status text;event_at timestamptz;error_code integer;notification uuid;new_id uuid;processed integer:=0;duplicates integer:=0;
begin
 if p_key is null or length(p_key)<>64 or not exists(select 1 from zaya_private.commerce_gateway where key_hash=sha256(convert_to(p_key,'UTF8'))) then raise exception 'Gateway denied' using errcode='42501';end if;
 if p_events is null or jsonb_typeof(p_events)<>'array' or jsonb_array_length(p_events)>100 then raise exception 'Invalid receipts' using errcode='22023';end if;
 for event in select value from jsonb_array_elements(p_events) loop
  if jsonb_typeof(event)<>'object' or exists(select 1 from jsonb_object_keys(event) k where k not in ('id','kind','status','timestamp','error_code')) then raise exception 'Invalid receipt' using errcode='22023';end if;
  message:=event->>'id';kind:=event->>'kind';status:=event->>'status';
  if length(coalesce(message,'')) not between 1 and 512 or coalesce(message,'') !~ '^[A-Za-z0-9_.:/+=-]+$' or coalesce(kind,'') not in ('status','inbound') or (kind='status' and coalesce(status,'') not in ('sent','delivered','read','failed')) or (kind='inbound' and status is not null) or coalesce(event->>'timestamp','') !~ '^[0-9]{1,12}$' then raise exception 'Invalid receipt' using errcode='22023';end if;
  event_at:=to_timestamp((event->>'timestamp')::bigint);
  if event_at<'2015-01-01'::timestamptz or event_at>now()+interval '1 day' then raise exception 'Invalid receipt timestamp' using errcode='22023';end if;
  error_code:=null;if event ? 'error_code' and event->>'error_code' is not null then
   if jsonb_typeof(event->'error_code')<>'number' or (event->>'error_code') !~ '^[0-9]{1,10}$' or (event->>'error_code')::bigint>2147483647 then raise exception 'Invalid error code' using errcode='22023';end if;error_code:=(event->>'error_code')::integer;
  end if;
  fingerprint:=sha256(convert_to(kind||'|'||message||'|'||coalesce(status,'')||'|'||(extract(epoch from event_at)::bigint)::text,'UTF8'));new_id:=null;
  insert into zaya_private.meta_webhook_events(event_fingerprint,provider_message_id,kind,status,event_at,error_code) values(fingerprint,message,kind,status,event_at,error_code) on conflict(event_fingerprint) do nothing returning id into new_id;
  if new_id is null then duplicates:=duplicates+1;continue;end if;
  if kind='status' then notification:=zaya_private.apply_meta_status(message,status,event_at,error_code);update zaya_private.meta_webhook_events set notification_id=notification where id=new_id;end if;
  processed:=processed+1;
 end loop;
 return jsonb_build_object('processed',processed,'duplicates',duplicates);
end $$;
create function public.meta_whatsapp_ingest(p_key text,p_events jsonb) returns jsonb language sql security invoker set search_path='' as $$select zaya_private.meta_whatsapp_ingest(p_key,p_events);$$;
revoke all on function zaya_private.meta_whatsapp_ingest(text,jsonb),public.meta_whatsapp_ingest(text,jsonb) from public,anon,authenticated,service_role;
grant execute on function zaya_private.meta_whatsapp_ingest(text,jsonb),public.meta_whatsapp_ingest(text,jsonb) to anon,authenticated;

-- Metadata only. No network call, booking/payment mutation or business trigger.
create function zaya_private.meta_notification_command(p_key text,p_action text,p_document jsonb) returns jsonb
language plpgsql security definer set search_path='' as $$
declare target public.notification_logs%rowtype;booking uuid;recipient text;inserted uuid;receipt record;
begin
 if p_key is null or length(p_key)<>64 or not exists(select 1 from zaya_private.commerce_gateway where key_hash=sha256(convert_to(p_key,'UTF8'))) then raise exception 'Gateway denied' using errcode='42501';end if;
 if p_document is null or jsonb_typeof(p_document)<>'object' then raise exception 'Invalid notification' using errcode='22023';end if;
 if p_action='prepare' then
  if exists(select 1 from jsonb_object_keys(p_document) k where k not in ('booking_id','recipient','template','language','event','idempotency_key','payload_hash')) or coalesce(p_document->>'recipient','') !~ '^\+[1-9][0-9]{7,14}$' or coalesce(p_document->>'template','') !~ '^[a-z0-9_]{1,100}$' or coalesce(p_document->>'language','') !~ '^[a-z]{2}(_[A-Z]{2})?$' or coalesce(p_document->>'event','') not in ('BOOKING_CREATED','DEPOSIT_CONFIRMED') or coalesce(p_document->>'idempotency_key','') !~ '^[a-f0-9]{64}$' or coalesce(p_document->>'payload_hash','') !~ '^[a-f0-9]{64}$' then raise exception 'Invalid notification' using errcode='22023';end if;
  if p_document->>'booking_id' is not null then
   if p_document->>'booking_id' !~ '^[a-f0-9-]{36}$' then raise exception 'Invalid booking' using errcode='22023';end if;booking:=(p_document->>'booking_id')::uuid;
   if not exists(select 1 from public.bookings where id=booking) then raise exception 'Unknown booking' using errcode='22023';end if;
  end if;
  recipient:=p_document->>'recipient';
  insert into public.notification_logs(customer_id,booking_id,channel,template_key,destination_masked,provider,recipient_e164,language_code,event_type,idempotency_key,payload_hash)
  values((select customer_id from public.bookings where id=booking),booking,'whatsapp',p_document->>'template','+** *** '||right(recipient,4),'meta_whatsapp',recipient,p_document->>'language',p_document->>'event',p_document->>'idempotency_key',p_document->>'payload_hash') on conflict(idempotency_key) do nothing returning id into inserted;
  select * into strict target from public.notification_logs where idempotency_key=p_document->>'idempotency_key' for update;
  if target.provider is distinct from 'meta_whatsapp' or target.recipient_e164 is distinct from recipient or target.template_key is distinct from p_document->>'template' or target.language_code is distinct from p_document->>'language' or target.event_type is distinct from p_document->>'event' or target.booking_id is distinct from booking or target.payload_hash is distinct from p_document->>'payload_hash' then raise exception 'Idempotency mismatch' using errcode='22023';end if;
  return jsonb_build_object('id',target.id,'prepared',inserted is not null,'providerMessageId',target.provider_reference,'status',target.status);
 elsif p_action in ('accept','fail') then
  if exists(select 1 from jsonb_object_keys(p_document) k where k not in ('id','provider_message_id','error_key','error_code')) or coalesce(p_document->>'id','') !~ '^[a-f0-9-]{36}$' then raise exception 'Invalid notification' using errcode='22023';end if;
  select * into target from public.notification_logs where id=(p_document->>'id')::uuid and provider='meta_whatsapp' for update;if target.id is null then raise exception 'Unknown notification' using errcode='22023';end if;
  if p_action='accept' then
   if length(coalesce(p_document->>'provider_message_id','')) not between 1 and 512 or coalesce(p_document->>'provider_message_id','') !~ '^[A-Za-z0-9_.:/+=-]+$' then raise exception 'Invalid provider id' using errcode='22023';end if;
   update public.notification_logs set provider_reference=p_document->>'provider_message_id',accepted_at=coalesce(accepted_at,clock_timestamp()) where id=target.id;
   for receipt in select * from zaya_private.meta_webhook_events where provider_message_id=p_document->>'provider_message_id' and kind='status' order by event_at,id loop
    perform zaya_private.apply_meta_status(receipt.provider_message_id,receipt.status,receipt.event_at,receipt.error_code);update zaya_private.meta_webhook_events set notification_id=target.id where id=receipt.id and notification_id is null;
   end loop;
  else
   if coalesce(p_document->>'error_key','') not in ('GRAPH_API_ERROR','TIMEOUT','NETWORK_ERROR','INVALID_PROVIDER_RESPONSE') or (p_document->>'error_code' is not null and (coalesce(p_document->>'error_code','') !~ '^[0-9]{1,10}$' or (p_document->>'error_code')::bigint>2147483647)) then raise exception 'Invalid sanitized error' using errcode='22023';end if;
   update public.notification_logs set status='failed',failed_at=clock_timestamp(),error_key=p_document->>'error_key',error_code=(p_document->>'error_code')::integer where id=target.id and status='pending' and provider_reference is null;
  end if;
  return jsonb_build_object('id',target.id);
 else raise exception 'Invalid notification action' using errcode='22023';end if;
end $$;
create function public.meta_notification_command(p_key text,p_action text,p_document jsonb) returns jsonb language sql security invoker set search_path='' as $$select zaya_private.meta_notification_command(p_key,p_action,p_document);$$;
revoke all on function zaya_private.meta_notification_command(text,text,jsonb),public.meta_notification_command(text,text,jsonb) from public,anon,authenticated,service_role;
grant execute on function zaya_private.meta_notification_command(text,text,jsonb),public.meta_notification_command(text,text,jsonb) to anon,authenticated;
commit;
