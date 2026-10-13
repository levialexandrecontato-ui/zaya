begin;
create function zaya_private.checkout_clock() returns timestamptz language sql stable security invoker set search_path='' as $$select now();$$;
revoke all on function zaya_private.checkout_clock() from public,anon,authenticated,service_role;
-- LOCAL ONLY until the owner authorizes remote homologation.
-- Existing contracts/payments/attempts/holds remain the source of truth.
alter table public.booking_settings
 add column cart_hold_minutes integer not null default 15 check(cart_hold_minutes between 1 and 60),
 add column checkout_hold_minutes integer not null default 40 check(checkout_hold_minutes between 31 and 180),
 add column pix_expiration_minutes integer not null default 30 check(pix_expiration_minutes between 30 and 120),
 add constraint checkout_time_margin check(checkout_hold_minutes >= pix_expiration_minutes+10);
alter table public.booking_items add column composition_snapshot jsonb;
alter table public.payment_attempts
 add column method text check(method in ('pix','card')),
 add column request_hash bytea check(request_hash is null or octet_length(request_hash)=32),
 add column provider_payment_id text,
 add column provider_status text,
 add column provider_status_detail text,
 add column dispatch_until timestamptz,
 add column dispatch_started_at timestamptz,
 add column retry_after timestamptz;
create unique index phase3b_deposit_payment on public.payments(booking_id) where provider='mercadopago' and type='deposit';
create unique index phase3b_active_attempt on public.payment_attempts(payment_id) where method is not null and status in ('pending','processing');
create unique index phase3b_attempt_payment_ref on public.payment_attempts(provider,provider_payment_id) where provider_payment_id is not null;

create table zaya_private.checkout_contracts (
 id uuid primary key references public.bookings(id) on delete restrict,
 cart_id uuid not null unique references zaya_private.commerce_carts(id) on delete restrict,
 request_hash bytea not null check(octet_length(request_hash)=32),
 customer_snapshot jsonb not null check(jsonb_typeof(customer_snapshot)='object'),
 quote jsonb not null check(jsonb_typeof(quote)='object'),
 resources uuid[] not null,
 hold_started_at timestamptz, hold_expires_at timestamptz,
 pix_minutes integer not null check(pix_minutes>=30), checkout_minutes integer not null,
 exception_key text check(exception_key in ('ORDER_MISMATCH','UNKNOWN_STATUS','LATE_PAYMENT_NO_STOCK','INVALID_CONTRACT_STATE','NETWORK_UNCERTAIN','DUPLICATE_PROVIDER_CREDIT')),
 created_at timestamptz not null default now(),
 check(num_nonnulls(hold_started_at,hold_expires_at) in (0,2)),
 check(hold_expires_at is null or hold_expires_at>hold_started_at)
);
create table zaya_private.payment_receipts (
 id uuid primary key default gen_random_uuid(), attempt_id uuid not null references public.payment_attempts(id) on delete restrict,
 receipt_hash bytea not null unique check(octet_length(receipt_hash)=32),
 provider_order_id text not null, provider_payment_id text not null,
 amount_cents bigint not null, paid_cents bigint not null, state text not null check(state in ('paid','unpaid_terminal','processing','unknown')),
 provider_status text not null, provider_detail text not null,
 created_at timestamptz not null default now()
);
create index payment_receipts_attempt on zaya_private.payment_receipts(attempt_id,created_at);
create table zaya_private.checkout_rate_limits (
 scope_hash bytea not null check(octet_length(scope_hash)=32), window_start timestamptz not null, requests integer not null check(requests>0),
 primary key(scope_hash,window_start)
);
do $$ declare t text; begin
 foreach t in array array['checkout_contracts','payment_receipts','checkout_rate_limits'] loop
 execute format('alter table zaya_private.%I enable row level security',t);
 execute format('alter table zaya_private.%I force row level security',t);
 execute format('revoke all on zaya_private.%I from public,anon,authenticated,service_role',t);
 end loop;
end $$;
create trigger immutable_history before update or delete on zaya_private.payment_receipts for each row execute function zaya_private.append_only();
create trigger prevent_truncate before truncate on zaya_private.payment_receipts for each statement execute function zaya_private.append_only();
create trigger protect_identity before update or delete on zaya_private.checkout_contracts for each row execute function zaya_private.protect_identity();
create trigger prevent_truncate before truncate on zaya_private.checkout_contracts for each statement execute function zaya_private.protect_identity();
create trigger audit_changes after insert or update on zaya_private.checkout_contracts for each row execute function zaya_private.record_audit();

create function zaya_private.checkout_guard() returns trigger language plpgsql security invoker set search_path='' as $$
begin
 if tg_op='UPDATE' and row(new.cart_id,new.request_hash,new.customer_snapshot,new.quote,new.resources,new.pix_minutes,new.checkout_minutes)
 is distinct from row(old.cart_id,old.request_hash,old.customer_snapshot,old.quote,old.resources,old.pix_minutes,old.checkout_minutes) then raise exception 'Checkout contract immutable' using errcode='23514';end if;
 if tg_op='UPDATE' and old.hold_started_at is not null and row(new.hold_started_at,new.hold_expires_at) is distinct from row(old.hold_started_at,old.hold_expires_at) then raise exception 'Checkout deadline immutable' using errcode='23514';end if;
 return new;
end $$;
create trigger contract_immutable before update on zaya_private.checkout_contracts for each row execute function zaya_private.checkout_guard();

-- Keep the old locking/block/exclusion implementation. Allow only the one-time,
-- contract-bound checkout extension, and release only after a terminal reconciliation.
do $$ declare definition text; needle text; replacement text; begin
 definition:=pg_get_functiondef('zaya_private.guard_resource_period()'::regprocedure);
 needle:='row(new.inventory_item_id,new.customer_id,new.session_reference,new.event_date,new.start_at,new.end_at,new.attempt_id,new.expires_at)';
 if position(needle in definition)=0 then raise exception 'Unexpected resource guard schema';end if;
 definition:=replace(definition,needle,'row(new.inventory_item_id,new.customer_id,new.session_reference,new.event_date,new.start_at,new.end_at,new.attempt_id)');
 definition:=replace(definition,'row(old.inventory_item_id,old.customer_id,old.session_reference,old.event_date,old.start_at,old.end_at,old.attempt_id,old.expires_at)','row(old.inventory_item_id,old.customer_id,old.session_reference,old.event_date,old.start_at,old.end_at,old.attempt_id)');
 needle:='if old.status in (''released'',''expired'',''converted'') and new.status<>old.status then';
 replacement:=$guard$if new.expires_at is distinct from old.expires_at and not (old.status='active' and new.status='converted' and old.booking_id=new.booking_id and exists(select 1 from zaya_private.checkout_contracts c where c.id=new.booking_id and c.cart_id=new.session_reference and c.hold_expires_at=new.expires_at and c.hold_started_at is not null and old.expires_at>now())) then raise exception 'Unauthorized hold extension' using errcode='23514';end if;
    if old.booking_id is not null and new.booking_id is distinct from old.booking_id then raise exception 'Booking hold identity immutable' using errcode='23514';end if;
    if old.status='converted' and new.status<>old.status and not(new.status='released' and exists(select 1 from zaya_private.checkout_contracts c join public.payments p on p.booking_id=c.id where c.id=old.booking_id and c.hold_expires_at<=now() and p.type='deposit' and p.provider='mercadopago' and p.status in ('failed','expired','cancelled') and exists(select 1 from zaya_private.payment_receipts r join public.payment_attempts a on a.id=r.attempt_id where a.payment_id=p.id and r.state='unpaid_terminal'))) then raise exception 'Unreconciled checkout cannot release stock' using errcode='23514';end if;
    if old.status in ('released','expired') and new.status<>old.status then$guard$;
 if position(needle in definition)=0 then raise exception 'Unexpected terminal hold guard';end if;
 execute replace(definition,needle,replacement);
end $$;

-- A released site checkout does not remain occupied forever merely because the
-- commercial booking is still awaiting_deposit. Legacy booking semantics unchanged.
create function zaya_private.booking_occupies_stock(p_booking uuid,p_status text) returns boolean language sql stable security definer set search_path='' as $$
 select p_status in ('held','awaiting_deposit','confirmed','balance_pending','fully_paid') and
 (not exists(select 1 from zaya_private.checkout_contracts where id=p_booking) or exists(select 1 from public.availability_holds where booking_id=p_booking and (status='converted' or (status='active' and expires_at>zaya_private.checkout_clock()))));
$$;
do $$ declare signature text; definition text; needle text:='bk.status in (''held'',''awaiting_deposit'',''confirmed'',''balance_pending'',''fully_paid'')';begin
 foreach signature in array array['zaya_private.commerce_cart_base(text,text,jsonb,date,text)','zaya_private.commerce_cart(text,text,jsonb,date,text)','zaya_private.builder_free(uuid,uuid,timestamptz,timestamptz)'] loop
 definition:=pg_get_functiondef(signature::regprocedure);
 if position(needle in definition)=0 then raise exception 'Unexpected availability guard schema: %',signature;end if;
 definition:=replace(definition,needle,'zaya_private.booking_occupies_stock(bk.id,bk.status)');
 definition:=replace(definition,'now()+interval ''15 minutes''','now()+make_interval(mins=>settings.cart_hold_minutes)');
 execute definition;
 end loop;
end $$;

-- Contract-derived selected-item snapshot. Preserve the original trigger and its
-- legacy behavior; the browser never supplies a trusted price or composition.
create or replace function zaya_private.snapshot_booking_item() returns trigger language plpgsql security definer set search_path='' as $$
declare booking_status text; checked jsonb; contract zaya_private.checkout_contracts%rowtype;
begin
 select status into strict booking_status from public.bookings where id=new.booking_id for update;
 if booking_status<>'draft' then raise exception 'Contract items are frozen' using errcode='23514';end if;
 select * into contract from zaya_private.checkout_contracts where id=new.booking_id;
 if contract.id is not null then
  select j into strict checked from jsonb_array_elements(contract.quote->'items') j where j->>'product_id'=new.product_id::text;
  if new.combo_id is not null or new.quantity<>(checked->>'quantity')::integer then raise exception 'Invalid checked item' using errcode='23514';end if;
  new.name_snapshot:=checked->>'name';new.unit_price_cents:=(checked->>'price_cents')::bigint;new.composition_snapshot:=checked->'composition';
 elsif new.product_id is not null then
  select p.name,p.price_cents into strict new.name_snapshot,new.unit_price_cents from public.products p join public.categories c on c.id=p.category_id where p.id=new.product_id and p.is_active and p.deleted_at is null and c.is_active;
  new.composition_snapshot:=null;
 else
  select name,price_cents into strict new.name_snapshot,new.unit_price_cents from public.combos where id=new.combo_id and is_active and archived_at is null;new.composition_snapshot:=null;
 end if;
 return new;
end $$;

-- Late real credits must be recorded even after an earlier terminal provider
-- state. Only a protected, validated paid receipt permits that transition.
do $$ declare definition text; clause text:=$allow$ and not (new.status='paid' and old.status in ('failed','expired','cancelled') and exists(select 1 from zaya_private.payment_receipts r join public.payment_attempts a on a.id=r.attempt_id where r.state='paid' and ((tg_table_name='payment_attempts' and a.id=new.id) or (tg_table_name='payments' and a.payment_id=new.id))))$allow$;begin
 definition:=pg_get_functiondef('zaya_private.freeze_financial_identity()'::regprocedure);
 if position('new.status <> old.status then' in definition)=0 then raise exception 'Unexpected financial guard schema';end if;
 definition:=replace(definition,'new.status <> old.status then','new.status <> old.status'||clause||' then');
 execute definition;
end $$;

create function zaya_private.checkout_view(p_booking uuid) returns jsonb language sql stable security definer set search_path='' as $$
 select jsonb_build_object('code',b.public_code,'status',b.status,'event_date',b.event_date,'total_cents',b.total_cents,'deposit_cents',b.deposit_cents,'balance_cents',b.balance_cents,
 'items',(select jsonb_agg(jsonb_build_object('name',name_snapshot,'quantity',quantity,'price_cents',unit_price_cents) order by created_at,id) from public.booking_items where booking_id=b.id),
 'payment_status',coalesce((select status from public.payments where booking_id=b.id and type='deposit' and provider='mercadopago'),'pending'),
 'checkout_expires_at',c.hold_expires_at,'pix_expiration_minutes',c.pix_minutes,'exception',c.exception_key is not null,
 'attempt_in_progress',exists(select 1 from public.payment_attempts a join public.payments p on p.id=a.payment_id where p.booking_id=b.id and a.method is not null and a.status in ('pending','processing')),
 'payment_method',(select a.method from public.payment_attempts a join public.payments p on p.id=a.payment_id where p.booking_id=b.id and a.method is not null order by a.created_at desc,a.id limit 1))
 from public.bookings b join zaya_private.checkout_contracts c on c.id=b.id where b.id=p_booking;
$$;

create function zaya_private.checkout_command(p_key text,p_token text,p_action text,p_document jsonb) returns jsonb
language plpgsql volatile security definer set search_path='' as $$
#variable_conflict use_column
declare cart zaya_private.commerce_carts%rowtype;contract zaya_private.checkout_contracts%rowtype;b public.bookings%rowtype;pay public.payments%rowtype;a public.payment_attempts%rowtype;
 settings public.booking_settings%rowtype;quote jsonb;quoted jsonb:='[]';item jsonb;customer jsonb;profile uuid;booking uuid;resources uuid[];snapshot jsonb;request_hash bytea;identifier uuid;next_deadline timestamptz;leased boolean;available boolean;receipt uuid;state text;amount bigint;paid bigint;definition text;count_resources integer;
begin
 if p_key is null or p_key !~ '^[a-f0-9]{64}$' or not exists(select 1 from zaya_private.commerce_gateway where key_hash=sha256(convert_to(p_key,'UTF8'))) then raise exception 'Gateway denied' using errcode='42501';end if;
 if p_document is null or jsonb_typeof(p_document)<>'object' or length(p_document::text)>262144 then raise exception 'Invalid checkout document' using errcode='22023';end if;
 if p_action='rate' then
  if coalesce(p_document->>'scope','') !~ '^[a-f0-9]{64}$' then raise exception 'Invalid rate scope' using errcode='22023';end if;
  insert into zaya_private.checkout_rate_limits(scope_hash,window_start,requests) values(decode(p_document->>'scope','hex'),date_trunc('minute',now()),1)
  on conflict(scope_hash,window_start) do update set requests=checkout_rate_limits.requests+1 returning requests into count_resources;
  return jsonb_build_object('allowed',count_resources<=60);
 end if;
 if p_action in ('context','reconcile','issue','attach','dispatch_error') then
  if p_action='context' then
   select * into a from public.payment_attempts where provider='mercadopago' and provider_reference=p_document->>'order_id';
  end if;
  if a.id is null then select * into a from public.payment_attempts where id=(p_document->>'attempt_id')::uuid and provider='mercadopago';end if;
  if a.id is null or a.method is null then return jsonb_build_object('missing',true);end if;
  select * into pay from public.payments where id=a.payment_id;
  select * into contract from zaya_private.checkout_contracts where id=pay.booking_id;
  if p_action='context' then return jsonb_build_object('attempt_id',a.id,'order_id',a.provider_reference,'amount_cents',pay.amount_cents::text);end if;
  -- Same lock ordering for creation, dispatch and webhook: cart -> booking -> attempt -> units.
  select * into cart from zaya_private.commerce_carts where id=contract.cart_id for update;
  select * into strict b from public.bookings where id=contract.id for update;
  select * into strict pay from public.payments where id=pay.id for update;
  select * into strict a from public.payment_attempts where id=a.id for update;
  if p_action='issue' then
   if p_document->>'key' not in ('ORDER_MISMATCH','UNKNOWN_STATUS','NETWORK_UNCERTAIN') then raise exception 'Invalid issue' using errcode='22023';end if;
   update zaya_private.checkout_contracts set exception_key=p_document->>'key' where id=b.id;
   return jsonb_build_object('recorded',true);
  end if;
  if p_action='dispatch_error' then
   update public.payment_attempts set dispatch_until=null,retry_after=now()+make_interval(secs=>least(3600,greatest(5,(p_document->>'retry_seconds')::integer))) where id=a.id;
   update zaya_private.checkout_contracts set exception_key='NETWORK_UNCERTAIN' where id=b.id;
   return jsonb_build_object('recorded',true);
  end if;
  if p_document->>'order_id' !~ '^ORD[a-zA-Z0-9]{10,100}$' or (a.provider_reference is not null and a.provider_reference<>p_document->>'order_id') then raise exception 'Order mapping mismatch' using errcode='22023';end if;
  if p_action='attach' then
   update public.payment_attempts set provider_reference=p_document->>'order_id',dispatch_until=null,retry_after=null where id=a.id and (provider_reference is distinct from p_document->>'order_id' or dispatch_until is not null or retry_after is not null);
   return jsonb_build_object('attached',true);
  end if;
  if p_action<>'reconcile' then raise exception 'Invalid command' using errcode='22023';end if;
  if exists(select 1 from jsonb_object_keys(p_document) k where k not in ('attempt_id','order_id','payment_id','external_reference','amount_cents','paid_cents','state','provider_status','provider_detail','method','method_type')) or exists(select 1 from unnest(array['attempt_id','order_id','payment_id','external_reference','amount_cents','paid_cents','state','provider_status','provider_detail','method','method_type']) k where p_document->>k is null) or coalesce(p_document->>'amount_cents','') !~ '^\d{1,16}$' or coalesce(p_document->>'paid_cents','') !~ '^\d{1,16}$' or coalesce(p_document->>'payment_id','') !~ '^PAY[a-zA-Z0-9]{10,100}$' or coalesce(p_document->>'provider_status','') !~ '^[a-z_]{1,80}$' or coalesce(p_document->>'provider_detail','') !~ '^[a-z_]{1,80}$' then raise exception 'Invalid reconciliation' using errcode='22023';end if;
  amount:=(p_document->>'amount_cents')::bigint;paid:=(p_document->>'paid_cents')::bigint;state:=p_document->>'state';
  if p_document->>'external_reference'<>a.id::text or amount<>pay.amount_cents or amount<>b.deposit_cents or pay.type<>'deposit' or pay.provider<>'mercadopago' or b.deposit_percentage_snapshot<>50 or (a.provider_payment_id is not null and a.provider_payment_id<>p_document->>'payment_id') or (a.method='pix' and (p_document->>'method'<>'pix' or p_document->>'method_type'<>'bank_transfer')) or (a.method='card' and p_document->>'method_type' not in ('credit_card','debit_card')) or (state='paid' and (paid<>amount or p_document->>'provider_status'<>'processed' or p_document->>'provider_detail'<>'accredited')) or (state='unpaid_terminal' and (paid<>0 or p_document->>'provider_status' not in ('failed','expired','canceled'))) then
   update zaya_private.checkout_contracts set exception_key='ORDER_MISMATCH' where id=b.id;return jsonb_build_object('mismatch',true);
  end if;
  if state not in ('paid','unpaid_terminal','processing','unknown') then raise exception 'Unknown normalized state' using errcode='22023';end if;
  update public.payment_attempts set provider_reference=p_document->>'order_id',provider_payment_id=p_document->>'payment_id',dispatch_until=null where id=a.id and (provider_reference is distinct from p_document->>'order_id' or provider_payment_id is distinct from p_document->>'payment_id' or dispatch_until is not null);
  request_hash:=sha256(convert_to((p_document-'attempt_id')::text,'UTF8'));
  insert into zaya_private.payment_receipts(attempt_id,receipt_hash,provider_order_id,provider_payment_id,amount_cents,paid_cents,state,provider_status,provider_detail)
  values(a.id,request_hash,p_document->>'order_id',p_document->>'payment_id',amount,paid,state,p_document->>'provider_status',p_document->>'provider_detail') on conflict(receipt_hash) do nothing returning id into receipt;
  -- Duplicate terminal callbacks may still perform deferred expiry release once the hold deadline passes.
  if pay.status='paid' then
   if state='paid' and pay.provider_payment_id is distinct from p_document->>'payment_id' then update zaya_private.checkout_contracts set exception_key='DUPLICATE_PROVIDER_CREDIT' where id=b.id;end if;
   return jsonb_build_object('duplicate',true,'booking',zaya_private.checkout_view(b.id));
  end if;
  perform 1 from public.inventory_items where id=any(contract.resources) order by id for update;
  if state='paid' then
   update public.payment_attempts set status='paid',provider_status=p_document->>'provider_status',provider_status_detail=p_document->>'provider_detail' where id=a.id;
   update public.payments set status='paid',provider_payment_id=p_document->>'payment_id',paid_at=clock_timestamp() where id=pay.id;
   available:=b.status='awaiting_deposit' and not exists(select 1 from public.inventory_items where id=any(contract.resources) and (not is_active or status<>'available' or resource_kind<>'piece'))
    and not exists(select 1 from public.availability_holds where inventory_item_id=any(contract.resources) and booking_id is distinct from b.id and status in ('active','converted') and (status='converted' or expires_at>now()) and tstzrange(start_at,end_at,'[)') && tstzrange(b.start_at,b.end_at,'[)'))
    and not exists(select 1 from public.availability_blocks where inventory_item_id=any(contract.resources) and released_at is null and tstzrange(coalesce(start_at,start_date::timestamp at time zone 'America/Sao_Paulo'),coalesce(end_at,(end_date+1)::timestamp at time zone 'America/Sao_Paulo'),'[)') && tstzrange(b.start_at,b.end_at,'[)'))
    and not exists(select 1 from public.bookings other join public.booking_items bi on bi.booking_id=other.id left join public.products p on p.id=bi.product_id join public.combo_items ci on ci.combo_id=coalesce(bi.combo_id,p.combo_id) and ci.archived_at is null where other.id<>b.id and zaya_private.booking_occupies_stock(other.id,other.status) and ci.inventory_item_id=any(contract.resources) and (other.start_at is null or tstzrange(other.start_at,other.end_at,'[)') && tstzrange(b.start_at,b.end_at,'[)')));
   if available then
    update public.availability_holds set status='expired',expired_at=clock_timestamp() where inventory_item_id=any(contract.resources) and status='active' and expires_at<=now();
    insert into public.availability_holds(session_reference,inventory_item_id,booking_id,event_date,start_at,end_at,attempt_id,expires_at,status)
    select cart.id,r,b.id,b.event_date,b.start_at,b.end_at,a.id,now()+interval '1 second','converted' from unnest(contract.resources) r
    where not exists(select 1 from public.availability_holds where booking_id=b.id and inventory_item_id=r and status='converted');
    update public.bookings set status='confirmed' where id=b.id;
    update zaya_private.checkout_contracts set exception_key=null where id=b.id;
   else update zaya_private.checkout_contracts set exception_key='LATE_PAYMENT_NO_STOCK' where id=b.id;
   end if;
  elsif state='unpaid_terminal' then
   if a.status not in ('paid','failed','expired','cancelled') then update public.payment_attempts set status='failed',provider_status=p_document->>'provider_status',provider_status_detail=p_document->>'provider_detail' where id=a.id;end if;
   -- An old failed attempt cannot release stock held for a newer valid/uncertain attempt.
   if not exists(select 1 from public.payment_attempts where payment_id=pay.id and id<>a.id and status in ('pending','processing')) then
    update public.payments set status='failed' where id=pay.id and status<>'paid';
    if contract.hold_expires_at<=now() then update public.availability_holds set status='released' where booking_id=b.id and status='converted';end if;
   end if;
  elsif state='processing' then
   if a.status in ('pending','processing') then update public.payment_attempts set status='processing',provider_status=p_document->>'provider_status',provider_status_detail=p_document->>'provider_detail' where id=a.id;update public.payments set status='processing' where id=pay.id and status in ('pending','processing');end if;
   update zaya_private.checkout_contracts set exception_key=null where id=b.id and exception_key='NETWORK_UNCERTAIN';
   -- Ambiguous/provider-in-process payments retain their converted holds past deadline.
  else update zaya_private.checkout_contracts set exception_key='UNKNOWN_STATUS' where id=b.id;
  end if;
  return jsonb_build_object('duplicate',receipt is null,'booking',zaya_private.checkout_view(b.id));
 end if;
 if p_token is null or p_token !~ '^[a-f0-9]{64}$' then raise exception 'Ownership denied' using errcode='42501';end if;
 select * into cart from zaya_private.commerce_carts where session_hash=sha256(convert_to(p_token,'UTF8')) for update;
 if cart.id is null then raise exception 'Ownership denied' using errcode='42501';end if;
 if p_action='offers' then
  if jsonb_typeof(p_document->'items') is distinct from 'array' or jsonb_array_length(p_document->'items')>20 then raise exception 'Invalid offers input' using errcode='22023';end if;
  return jsonb_build_object('offers',(select coalesce(jsonb_agg(jsonb_build_object('product_id',a.addon_product_id,'addon_for',a.product_id,'name',p.name,'price_cents',coalesce(a.price_override_cents,p.price_cents)) order by a.sort_order,a.id),'[]') from public.product_addons a join public.products p on p.id=a.addon_product_id join public.products base on base.id=a.product_id join public.categories c on c.id=p.category_id where a.is_active and a.archived_at is null and p.is_active and p.deleted_at is null and base.is_active and base.deleted_at is null and c.is_active and a.product_id in(select (j->>'product_id')::uuid from jsonb_array_elements(p_document->'items') j) and jsonb_array_length(zaya_private.product_inventory_issues(p.id))=0));
 end if;
 if p_action='create' then
  if cart.expires_at<=now() or jsonb_typeof(p_document->'items') is distinct from 'array' or jsonb_array_length(p_document->'items') not between 1 and 20 or coalesce(p_document->>'date','') !~ '^\d{4}-\d{2}-\d{2}$' or exists(select 1 from jsonb_object_keys(p_document) k where k not in ('items','date','customer')) then raise exception 'Invalid booking input' using errcode='22023';end if;
  customer:=p_document->'customer';
  if jsonb_typeof(customer) is distinct from 'object' or coalesce(customer->>'full_name','') !~ '^.{3,200}$' or coalesce(customer->>'email','') !~ '^[^[:space:]@]+@[^[:space:]@]+[.][^[:space:]@]+$' or coalesce(customer->>'cpf','') !~ '^[0-9]{11}$' or coalesce(customer->>'phone_e164','') !~ '^\+[1-9][0-9]{7,14}$' then raise exception 'Invalid customer' using errcode='22023';end if;
  request_hash:=sha256(convert_to(p_document::text,'UTF8'));
  select * into contract from zaya_private.checkout_contracts where cart_id=cart.id;
  if contract.id is not null then if request_hash<>contract.request_hash then raise exception 'Booking request changed' using errcode='22023';end if;return zaya_private.checkout_view(contract.id);end if;
  select * into strict settings from public.booking_settings where singleton for share;
  if settings.deposit_percentage<>50 then raise exception 'Deposit settings incompatible' using errcode='23514';end if;
  -- Validate optional standalone offers before trusting them as cart items.
  for item in select value from jsonb_array_elements(p_document->'items') loop
   if exists(select 1 from jsonb_object_keys(item) k where k not in ('product_id','quantity','builder_draft_id','addon_for')) then raise exception 'Unexpected price or item field' using errcode='22023';end if;
   if item ? 'addon_for' and not exists(select 1 from public.product_addons x where x.product_id=(item->>'addon_for')::uuid and x.addon_product_id=(item->>'product_id')::uuid and x.is_active and x.archived_at is null and exists(select 1 from jsonb_array_elements(p_document->'items') j where j->>'product_id'=item->>'addon_for' and not(j ? 'addon_for'))) then raise exception 'Invalid addon' using errcode='22023';end if;
  end loop;
  quote:=zaya_private.commerce_cart(p_key,p_token,p_document->'items',(p_document->>'date')::date,'hold');
  if quote->>'status'<>'HELD' then return jsonb_build_object('review',quote);end if;
  for item in select value from jsonb_array_elements(quote->'items') loop
   snapshot:=null;
   if item->>'builder_draft_id' is not null then select d.snapshot into snapshot from zaya_private.builder_drafts d where d.id=(item->>'builder_draft_id')::uuid and d.cart_id=cart.id;end if;
   -- Use current, active relationship override for optional commercial SKUs.
   select j into customer from jsonb_array_elements(p_document->'items') j where j->>'product_id'=item->>'product_id';
   if customer ? 'addon_for' then
    perform 1 from public.product_addons where product_id=(customer->>'addon_for')::uuid and addon_product_id=(item->>'product_id')::uuid for share;
    item:=item||jsonb_build_object('price_cents',coalesce((select price_override_cents from public.product_addons where product_id=(customer->>'addon_for')::uuid and addon_product_id=(item->>'product_id')::uuid and is_active and archived_at is null),(item->>'price_cents')::bigint));
   end if;
   quoted:=quoted||jsonb_build_array(item||jsonb_build_object('composition',snapshot));
  end loop;
  quote:=quote||jsonb_build_object('items',quoted);
  select coalesce(array_agg(inventory_item_id order by inventory_item_id),'{}'::uuid[]) into resources from public.availability_holds where session_reference=cart.id and status='active' and expires_at>now();
  customer:=p_document->'customer';
  -- Contact fields never authorize existing bookings or update an existing profile.
  select id into profile from public.profiles where full_name=customer->>'full_name' and email=customer->>'email' and phone_e164=customer->>'phone_e164' and cpf=customer->>'cpf' and archived_at is null;
  if profile is null then insert into public.profiles(full_name,email,phone_e164,cpf) values(customer->>'full_name',customer->>'email',customer->>'phone_e164',customer->>'cpf') returning id into profile;end if;
  insert into public.bookings(customer_id,source,event_date,start_at,end_at) values(profile,'site',(p_document->>'date')::date,(quote->>'start_at')::timestamptz,(quote->>'end_at')::timestamptz) returning id into booking;
  insert into zaya_private.checkout_contracts(id,cart_id,request_hash,customer_snapshot,quote,resources,pix_minutes,checkout_minutes) values(booking,cart.id,request_hash,customer,quote,resources,settings.pix_expiration_minutes,settings.checkout_hold_minutes);
  for item in select value from jsonb_array_elements(quoted) loop insert into public.booking_items(booking_id,product_id,quantity,name_snapshot,unit_price_cents) values(booking,(item->>'product_id')::uuid,(item->>'quantity')::integer,'derived',0);end loop;
  if customer ? 'address' then
   customer:=customer->'address';insert into public.customer_addresses(customer_id,recipient_name,postal_code,street,number,complement,neighborhood,city,state) values(profile,p_document->'customer'->>'full_name',customer->>'postal_code',customer->>'street',customer->>'number',customer->>'complement',customer->>'neighborhood',customer->>'city',customer->>'state');
  end if;
  update public.availability_holds set booking_id=booking where session_reference=cart.id and status='active' and expires_at>now();
  update public.bookings set status='awaiting_deposit' where id=booking;
  return zaya_private.checkout_view(booking);
 end if;
 select c.* into contract from zaya_private.checkout_contracts c join public.bookings b on b.id=c.id where c.cart_id=cart.id and b.public_code=p_document->>'code';
 if contract.id is null then raise exception 'Ownership denied' using errcode='42501';end if;
 select * into strict b from public.bookings where id=contract.id for update;
 if p_action='get' then return zaya_private.checkout_view(b.id);end if;
 if p_action='lookup' then return jsonb_build_object('attempts',(select coalesce(jsonb_agg(jsonb_build_object('attempt_id',id,'order_id',provider_reference)),'[]') from public.payment_attempts where payment_id in(select id from public.payments where booking_id=b.id and type='deposit' and provider='mercadopago') and provider_reference is not null));end if;
 if p_action<>'prepare' or coalesce(p_document->>'method','') not in ('pix','card') or coalesce(p_document->>'request_hash','') !~ '^[a-f0-9]{64}$' then raise exception 'Invalid payment input' using errcode='22023';end if;
 if b.status<>'awaiting_deposit' or b.deposit_cents<=0 then raise exception 'Payment not permitted' using errcode='23514';end if;
 perform 1 from public.inventory_items where id=any(contract.resources) order by id for update;
 select * into pay from public.payments where booking_id=b.id and provider='mercadopago' and type='deposit' for update;
 if pay.status='paid' then raise exception 'Deposit already paid' using errcode='23514';end if;
 identifier:=(p_document->>'request_id')::uuid;
 if pay.id is not null then select * into a from public.payment_attempts where payment_id=pay.id and (idempotency_key=identifier::text or status in ('pending','processing')) order by (idempotency_key=identifier::text) desc,created_at desc limit 1 for update;end if;
 if a.id is not null then
  if a.idempotency_key<>identifier::text then return jsonb_build_object('busy',true);end if;
  if a.request_hash<>decode(p_document->>'request_hash','hex') or a.method<>p_document->>'method' then raise exception 'Attempt payload changed' using errcode='22023';end if;
  if a.provider_reference is not null or a.status not in ('pending','processing') or a.dispatch_started_at is not null then return jsonb_build_object('busy',true,'order_id',a.provider_reference,'attempt_id',a.id);end if;
 else
  if contract.exception_key is not null then raise exception 'Unresolved financial exception' using errcode='23514';end if;
  -- A new Pix needs its full validity and operational margin. The immutable
  -- checkout deadline cannot accommodate another fresh Pix after dispatch.
  if contract.hold_started_at is not null and p_document->>'method'='pix' then raise exception 'Fresh Pix cannot renew deadline' using errcode='23514';end if;
  if contract.hold_started_at is null then
   if (select count(*) from public.availability_holds where booking_id=b.id and status='active' and expires_at>now() and inventory_item_id=any(contract.resources))<>cardinality(contract.resources) then raise exception 'Cart hold expired' using errcode='23514';end if;
   if exists(select 1 from public.inventory_items where id=any(contract.resources) and (not is_active or status<>'available' or resource_kind<>'piece')) or exists(select 1 from public.booking_items bi join public.products p on p.id=bi.product_id join public.categories c on c.id=p.category_id where bi.booking_id=b.id and (not p.is_active or p.deleted_at is not null or not c.is_active or jsonb_array_length(zaya_private.product_inventory_issues(p.id))>0)) then raise exception 'Checkout composition invalid' using errcode='23514';end if;
   next_deadline:=now()+make_interval(mins=>contract.checkout_minutes);
   update zaya_private.checkout_contracts set hold_started_at=now(),hold_expires_at=next_deadline where id=b.id;
   update public.availability_holds set status='converted',expires_at=next_deadline where booking_id=b.id and status='active' and expires_at>now();
   contract.hold_started_at:=now();contract.hold_expires_at:=next_deadline;
  elsif contract.hold_expires_at<=now() then raise exception 'Checkout hold expired' using errcode='23514';end if;
  if pay.id is null then insert into public.payments(booking_id,type,amount_cents,provider) values(b.id,'deposit',b.deposit_cents,'mercadopago') returning * into pay;
  else update public.payments set status='pending' where id=pay.id;end if;
  insert into public.payment_attempts(id,payment_id,provider,idempotency_key,method,request_hash,expires_at) values(identifier,pay.id,'mercadopago',identifier::text,p_document->>'method',decode(p_document->>'request_hash','hex'),contract.hold_expires_at) returning * into a;
 end if;
 -- A retry does not renew deadlines. Do not issue a new 30-minute Pix outside its original window.
 if contract.hold_expires_at<=now() or (a.method='pix' and now()>contract.hold_expires_at-make_interval(mins=>contract.pix_minutes)) then return jsonb_build_object('busy',true,'attempt_id',a.id,'uncertain',true);end if;
 update public.payment_attempts set dispatch_started_at=now(),dispatch_until=now()+interval '20 seconds' where id=a.id;
 return jsonb_build_object('send',true,'attempt_id',a.id,'amount_cents',pay.amount_cents::text,'email',contract.customer_snapshot->>'email','cpf',contract.customer_snapshot->>'cpf','pix_minutes',contract.pix_minutes);
end $$;
create function public.checkout_command(p_key text,p_token text,p_action text,p_document jsonb) returns jsonb language sql volatile security invoker set search_path='' as $$select zaya_private.checkout_command(p_key,p_token,p_action,p_document);$$;
revoke all on function zaya_private.checkout_command(text,text,text,jsonb),public.checkout_command(text,text,text,jsonb) from public,anon,authenticated,service_role;
grant execute on function zaya_private.checkout_command(text,text,text,jsonb),public.checkout_command(text,text,text,jsonb) to anon;
revoke all on function zaya_private.checkout_guard(),zaya_private.checkout_view(uuid),zaya_private.booking_occupies_stock(uuid,text) from public,anon,authenticated,service_role;
create function zaya_private.admin_checkout_exception(p_code text) returns jsonb language plpgsql stable security definer set search_path='' as $$
declare result jsonb;
begin
 if not zaya_private.is_admin() then raise exception 'Admin denied' using errcode='42501';end if;
 select jsonb_build_object('key',c.exception_key,'hold_expires_at',c.hold_expires_at,'receipts',(select coalesce(jsonb_agg(jsonb_build_object('state',r.state,'amount_cents',r.amount_cents,'paid_cents',r.paid_cents,'created_at',r.created_at) order by r.created_at),'[]') from zaya_private.payment_receipts r join public.payment_attempts a on a.id=r.attempt_id join public.payments p on p.id=a.payment_id where p.booking_id=c.id)) into result from zaya_private.checkout_contracts c join public.bookings b on b.id=c.id where b.public_code=p_code;
 return result;
end $$;
create function public.admin_checkout_exception(p_code text) returns jsonb language sql stable security invoker set search_path='' as $$select zaya_private.admin_checkout_exception(p_code);$$;
revoke all on function public.admin_checkout_exception(text),zaya_private.admin_checkout_exception(text) from public,anon,authenticated,service_role;
grant execute on function public.admin_checkout_exception(text),zaya_private.admin_checkout_exception(text) to authenticated;
-- One internal clock boundary for financial deadlines and physical allocation.
-- Production uses transaction time; disposable tests can substitute only this clock.
do $$ declare signature text; definition text;begin
 foreach signature in array array['zaya_private.checkout_command(text,text,text,jsonb)','zaya_private.guard_resource_period()','zaya_private.commerce_cart_base(text,text,jsonb,date,text)','zaya_private.commerce_cart(text,text,jsonb,date,text)','zaya_private.builder_free(uuid,uuid,timestamptz,timestamptz)'] loop
  definition:=pg_get_functiondef(signature::regprocedure);execute replace(definition,'now()','zaya_private.checkout_clock()');
 end loop;
end $$;
commit;
