-- Phase 1 only. No public booking, payment or refund endpoints.
begin;
create schema zaya_private;
revoke all on schema zaya_private from public, anon, authenticated, service_role;

create table zaya_private.admin_memberships (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null unique references auth.users(id) on delete restrict,
  role text not null default 'admin' check (role = 'admin'),
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.profiles (
  id uuid primary key default gen_random_uuid(),
  auth_user_id uuid unique references auth.users(id) on delete restrict,
  full_name text not null check (length(btrim(full_name)) between 1 and 200),
  email text unique check (email = lower(btrim(email)) and email ~ '^[^[:space:]@]+@[^[:space:]@]+[.][^[:space:]@]+$'),
  phone_e164 text unique check (phone_e164 ~ '^\+[1-9][0-9]{7,14}$'),
  cpf text unique check (cpf ~ '^[0-9]{11}$'),
  archived_at timestamptz,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
create table public.customer_addresses (
  id uuid primary key default gen_random_uuid(),
  customer_id uuid not null references public.profiles(id) on delete restrict,
  label text, recipient_name text not null, postal_code text not null check (postal_code ~ '^[0-9]{8}$'),
  street text not null, number text not null, complement text, neighborhood text not null, city text not null,
  state text not null check (state in ('AC','AL','AP','AM','BA','CE','DF','ES','GO','MA','MT','MS','MG','PA','PB','PR','PE','PI','RJ','RN','RS','RO','RR','SC','SP','SE','TO')),
  archived_at timestamptz,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
create table public.categories (
  id uuid primary key default gen_random_uuid(), name text not null check (btrim(name) <> ''),
  slug text not null unique check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'), description text,
  image_path text check (image_path !~ '(^https?://|(^|/)\.\.(/|$))'),
  sort_order integer not null default 0 check (sort_order >= 0), is_active boolean not null default true,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
create table public.products (
  id uuid primary key default gen_random_uuid(),
  category_id uuid not null references public.categories(id) on delete restrict,
  name text not null check (btrim(name) <> ''), slug text not null unique check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'), description text,
  price_cents bigint not null check (price_cents between 0 and 1000000000000),
  is_featured boolean not null default false, is_active boolean not null default true,
  sort_order integer not null default 0 check (sort_order >= 0), deleted_at timestamptz,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
  check (deleted_at is null or not is_active)
);
create table public.product_images (
  id uuid primary key default gen_random_uuid(), product_id uuid not null references public.products(id) on delete restrict,
  storage_path text not null check (length(storage_path) > 0 and storage_path !~ '(^https?://|(^|/)\.\.(/|$))'),
  alt_text text not null check (btrim(alt_text) <> ''), sort_order integer not null default 0 check (sort_order >= 0),
  is_primary boolean not null default false, archived_at timestamptz, created_at timestamptz not null default now()
);
create unique index product_images_primary on public.product_images(product_id) where is_primary and archived_at is null;
create table public.inventory_items (
  id uuid primary key default gen_random_uuid(), name text not null check (btrim(name) <> ''),
  internal_code text not null unique check (btrim(internal_code) <> ''),
  status text not null default 'available' check (status in ('available','maintenance','broken','retired')),
  notes text, is_active boolean not null default true,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
create table public.combos (
  id uuid primary key default gen_random_uuid(), name text not null check (btrim(name) <> ''),
  slug text not null unique check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'), description text,
  price_cents bigint not null check (price_cents between 0 and 1000000000000),
  is_active boolean not null default true, is_featured boolean not null default false, archived_at timestamptz,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
  check (archived_at is null or not is_active)
);
create table public.combo_items (
  id uuid primary key default gen_random_uuid(), combo_id uuid not null references public.combos(id) on delete restrict,
  inventory_item_id uuid not null references public.inventory_items(id) on delete restrict,
  -- One record is ONE physical unit, not a pool of interchangeable stock.
  quantity integer not null default 1 check (quantity = 1), archived_at timestamptz, created_at timestamptz not null default now(),
  unique(combo_id, inventory_item_id)
);

create table public.booking_settings (
  id uuid primary key default gen_random_uuid(), singleton boolean not null default true unique check (singleton),
  deposit_percentage integer not null check (deposit_percentage between 0 and 100),
  balance_due_days integer not null check (balance_due_days between 0 and 365),
  cancellation_days integer not null check (cancellation_days between 0 and 365),
  nonpayment_refund_percentage_of_deposit integer not null check (nonpayment_refund_percentage_of_deposit between 0 and 100),
  nonpayment_retention_percentage_of_deposit integer not null check (nonpayment_retention_percentage_of_deposit between 0 and 100),
  customer_self_cancellation_enabled boolean not null,
  business_timezone text not null default 'America/Sao_Paulo' check (business_timezone = 'America/Sao_Paulo'),
  updated_by uuid references auth.users(id) on delete restrict,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
  check (nonpayment_refund_percentage_of_deposit + nonpayment_retention_percentage_of_deposit = 100)
);
insert into public.booking_settings(deposit_percentage,balance_due_days,cancellation_days,nonpayment_refund_percentage_of_deposit,nonpayment_retention_percentage_of_deposit,customer_self_cancellation_enabled)
values (50,10,10,50,50,true);
create sequence zaya_private.booking_public_code_seq as bigint no cycle;
create function zaya_private.next_booking_code() returns text language sql volatile security invoker set search_path = '' as $$
  select 'ZF-' || lpad(n::text, greatest(6,length(n::text)), '0') from (select nextval('zaya_private.booking_public_code_seq') as n) s;
$$;
create table public.bookings (
  id uuid primary key default gen_random_uuid(), public_code text not null unique default zaya_private.next_booking_code() check (public_code ~ '^ZF-[0-9]{6,}$'),
  customer_id uuid not null references public.profiles(id) on delete restrict,
  source text not null check (source in ('site','whatsapp','admin')),
  status text not null default 'draft' check (status in ('draft','held','awaiting_deposit','confirmed','balance_pending','fully_paid','cancelled_by_customer','cancelled_for_nonpayment','cancelled_by_admin','completed')),
  event_date date not null check (isfinite(event_date)),
  total_cents bigint not null default 0 check (total_cents between 0 and 1000000000000000),
  deposit_percentage_snapshot integer not null check (deposit_percentage_snapshot between 0 and 100),
  cancellation_days_snapshot integer not null check (cancellation_days_snapshot between 0 and 365),
  balance_due_days_snapshot integer not null check (balance_due_days_snapshot between 0 and 365),
  default_retention_percentage_snapshot integer not null check (default_retention_percentage_snapshot between 0 and 100),
  nonpayment_refund_percentage_snapshot integer not null check (nonpayment_refund_percentage_snapshot between 0 and 100),
  customer_self_cancellation_enabled_snapshot boolean not null,
  business_timezone_snapshot text not null check (business_timezone_snapshot = 'America/Sao_Paulo'),
  -- Round once, deterministically, in cents. No floating point.
  deposit_cents bigint generated always as ((total_cents * deposit_percentage_snapshot + 50) / 100) stored,
  balance_cents bigint generated always as (total_cents - ((total_cents * deposit_percentage_snapshot + 50) / 100)) stored,
  balance_due_date date generated always as (event_date - balance_due_days_snapshot) stored,
  cancellation_deadline date generated always as (event_date - cancellation_days_snapshot) stored,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
  confirmed_at timestamptz, cancelled_at timestamptz,
  check (default_retention_percentage_snapshot + nonpayment_refund_percentage_snapshot = 100)
);
create table public.booking_items (
  id uuid primary key default gen_random_uuid(), booking_id uuid not null references public.bookings(id) on delete restrict,
  product_id uuid references public.products(id) on delete restrict, combo_id uuid references public.combos(id) on delete restrict,
  name_snapshot text not null check (btrim(name_snapshot) <> ''), unit_price_cents bigint not null check (unit_price_cents between 0 and 1000000000000),
  quantity integer not null check (quantity between 1 and 1000),
  total_cents bigint generated always as (unit_price_cents * quantity::bigint) stored,
  created_at timestamptz not null default now(), check (num_nonnulls(product_id,combo_id) = 1)
);
create table public.booking_status_history (
  id uuid primary key default gen_random_uuid(), booking_id uuid not null references public.bookings(id) on delete restrict,
  from_status text, to_status text not null,
  reason text check (length(reason) <= 500), actor_type text not null check (actor_type in ('admin','system','customer')),
  actor_id uuid references auth.users(id) on delete restrict, created_at timestamptz not null default now(),
  check (from_status is null or from_status in ('draft','held','awaiting_deposit','confirmed','balance_pending','fully_paid','cancelled_by_customer','cancelled_for_nonpayment','cancelled_by_admin','completed')),
  check (to_status in ('draft','held','awaiting_deposit','confirmed','balance_pending','fully_paid','cancelled_by_customer','cancelled_for_nonpayment','cancelled_by_admin','completed'))
);
create table public.availability_holds (
  id uuid primary key default gen_random_uuid(), customer_id uuid references public.profiles(id) on delete restrict,
  -- Random opaque UUID, never an Auth token or a cookie secret.
  session_reference uuid, inventory_item_id uuid not null references public.inventory_items(id) on delete restrict,
  booking_id uuid references public.bookings(id) on delete restrict,
  event_date date not null check (isfinite(event_date)), expires_at timestamptz not null,
  status text not null default 'active' check (status in ('active','converted','expired','released')),
  created_at timestamptz not null default now(), expired_at timestamptz,
  check (num_nonnulls(customer_id,session_reference) = 1), check (expires_at > created_at),
  check (status <> 'converted' or booking_id is not null)
);
-- Expiry alone never frees stock. Future backend must release under a transaction/lock.
create unique index availability_holds_exclusive on public.availability_holds(inventory_item_id,event_date) where status in ('active','converted');
create table public.availability_blocks (
  id uuid primary key default gen_random_uuid(), inventory_item_id uuid not null references public.inventory_items(id) on delete restrict,
  start_date date not null check (isfinite(start_date)), end_date date not null check (isfinite(end_date)),
  reason text not null check (length(btrim(reason)) between 1 and 500),
  created_by uuid references auth.users(id) on delete restrict, released_at timestamptz,
  created_at timestamptz not null default now(), check (end_date >= start_date)
);
create table public.payments (
  id uuid primary key default gen_random_uuid(), booking_id uuid not null references public.bookings(id) on delete restrict,
  type text not null check (type in ('deposit','balance','other')), amount_cents bigint not null check (amount_cents between 0 and 1000000000000000),
  status text not null default 'pending' check (status in ('pending','processing','paid','failed','expired','cancelled','partially_refunded','refunded')),
  provider text not null check (length(btrim(provider)) between 1 and 100), provider_payment_id text,
  paid_at timestamptz, created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
  unique(provider,provider_payment_id), unique(id,booking_id)
);
create table public.payment_attempts (
  id uuid primary key default gen_random_uuid(), payment_id uuid not null references public.payments(id) on delete restrict,
  provider text not null, provider_reference text,
  status text not null default 'pending' check (status in ('pending','processing','paid','failed','expired','cancelled')),
  idempotency_key text not null unique check (length(btrim(idempotency_key)) between 1 and 200),
  created_at timestamptz not null default now(), updated_at timestamptz not null default now(), expires_at timestamptz,
  check (expires_at is null or expires_at > created_at), unique(provider,provider_reference)
);
create table public.refunds (
  id uuid primary key default gen_random_uuid(), payment_id uuid not null, booking_id uuid not null references public.bookings(id) on delete restrict,
  amount_cents bigint not null check (amount_cents between 0 and 1000000000000000),
  reason text not null check (length(btrim(reason)) between 1 and 500),
  status text not null default 'pending' check (status in ('pending','processing','completed','failed')),
  provider_refund_id text unique, created_at timestamptz not null default now(), updated_at timestamptz not null default now(), completed_at timestamptz,
  foreign key(payment_id,booking_id) references public.payments(id,booking_id) on delete restrict
);
create table public.notification_logs (
  id uuid primary key default gen_random_uuid(), customer_id uuid not null references public.profiles(id) on delete restrict,
  booking_id uuid references public.bookings(id) on delete restrict,
  channel text not null check (channel in ('whatsapp','email','sms')),
  template_key text not null check (template_key ~ '^[a-z0-9_]{1,100}$'),
  destination_masked text not null check (length(destination_masked) between 3 and 100 and destination_masked like '%***%' and destination_masked !~ '[0-9]{5,}'),
  status text not null default 'pending' check (status in ('pending','sent','failed','cancelled')),
  provider_reference text, created_at timestamptz not null default now(), sent_at timestamptz
);
create table public.audit_logs (
  id uuid primary key default gen_random_uuid(), actor_type text not null check (actor_type in ('admin','system','customer')),
  actor_id uuid references auth.users(id) on delete restrict,
  action text not null check (action in ('INSERT','UPDATE')), entity_type text not null, entity_id uuid not null,
  -- Deliberately no arbitrary JSON payload. Only the operation and column NAMES.
  metadata jsonb not null check (jsonb_typeof(metadata) = 'object' and metadata - 'changed_columns' = '{}'::jsonb and jsonb_typeof(metadata->'changed_columns') = 'array'),
  created_at timestamptz not null default now()
);

create index customer_addresses_customer on public.customer_addresses(customer_id);
create index products_category on public.products(category_id);
create index product_images_product on public.product_images(product_id,sort_order);
create index combo_items_inventory on public.combo_items(inventory_item_id);
create index bookings_customer on public.bookings(customer_id);
create index bookings_event_date on public.bookings(event_date);
create index bookings_status_date on public.bookings(status,event_date);
create index booking_items_booking on public.booking_items(booking_id);
create index booking_items_product on public.booking_items(product_id) where product_id is not null;
create index booking_items_combo on public.booking_items(combo_id) where combo_id is not null;
create index booking_status_history_booking on public.booking_status_history(booking_id,created_at);
create index availability_holds_customer on public.availability_holds(customer_id) where customer_id is not null;
create index availability_holds_booking on public.availability_holds(booking_id) where booking_id is not null;
create index availability_holds_expiry on public.availability_holds(expires_at) where status = 'active';
create index availability_blocks_period on public.availability_blocks(inventory_item_id,start_date,end_date) where released_at is null;
create index availability_blocks_actor on public.availability_blocks(created_by) where created_by is not null;
create index payments_booking on public.payments(booking_id);
create index payment_attempts_payment on public.payment_attempts(payment_id);
create index refunds_payment_booking on public.refunds(payment_id,booking_id);
create index refunds_booking on public.refunds(booking_id);
create index notification_logs_customer on public.notification_logs(customer_id,created_at);
create index notification_logs_booking on public.notification_logs(booking_id) where booking_id is not null;
create index audit_logs_entity on public.audit_logs(entity_type,entity_id,created_at);
create index audit_logs_actor on public.audit_logs(actor_id,created_at) where actor_id is not null;
create index booking_status_history_actor on public.booking_status_history(actor_id) where actor_id is not null;
create index booking_settings_actor on public.booking_settings(updated_by) where updated_by is not null;
commit;
