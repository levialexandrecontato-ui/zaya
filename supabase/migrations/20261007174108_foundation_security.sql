begin;
-- This schema MUST NOT be added to Supabase's exposed schemas.
create function zaya_private.is_admin() returns boolean
language sql stable security definer set search_path = '' as $$
  select auth.uid() is not null and exists (
    select 1 from zaya_private.admin_memberships m
    join auth.users u on u.id = m.user_id
    join auth.sessions s on s.user_id = u.id
    where m.user_id = (select auth.uid()) and m.is_active and m.role = 'admin'
      and not coalesce(u.is_anonymous,false)
      and u.deleted_at is null and (u.banned_until is null or u.banned_until <= now())
      and s.id = ((select auth.jwt()->>'session_id')::uuid)
      and (s.not_after is null or s.not_after > now())
  );
$$;
create function public.current_admin_access() returns boolean
language sql stable security invoker set search_path = '' as $$ select zaya_private.is_admin(); $$;

create function zaya_private.protect_identity() returns trigger
language plpgsql security invoker set search_path = '' as $$
begin
  if tg_op in ('DELETE','TRUNCATE') then
    raise exception 'Permanent records cannot be deleted; archive instead' using errcode = '23514';
  end if;
  if new.id is distinct from old.id or new.created_at is distinct from old.created_at then
    raise exception 'Identity and creation timestamp are immutable' using errcode = '23514';
  end if;
  return new;
end;
$$;
create function zaya_private.touch_updated_at() returns trigger
language plpgsql security invoker set search_path = '' as $$
begin new.updated_at := clock_timestamp(); return new; end;
$$;
create function zaya_private.append_only() returns trigger
language plpgsql security invoker set search_path = '' as $$
begin raise exception 'Historical records are append-only' using errcode = '23514'; end;
$$;

create function zaya_private.snapshot_booking() returns trigger
language plpgsql security invoker set search_path = '' as $$
declare settings public.booking_settings%rowtype;
begin
  if tg_op = 'INSERT' then
    select * into strict settings from public.booking_settings where singleton;
    -- Inputs are derived from DB, never accepted as commercial truth.
    new.total_cents := 0;
    new.status := 'draft';
    new.deposit_percentage_snapshot := settings.deposit_percentage;
    new.cancellation_days_snapshot := settings.cancellation_days;
    new.balance_due_days_snapshot := settings.balance_due_days;
    new.default_retention_percentage_snapshot := settings.nonpayment_retention_percentage_of_deposit;
    new.nonpayment_refund_percentage_snapshot := settings.nonpayment_refund_percentage_of_deposit;
    new.customer_self_cancellation_enabled_snapshot := settings.customer_self_cancellation_enabled;
    new.business_timezone_snapshot := settings.business_timezone;
    new.confirmed_at := null; new.cancelled_at := null;
  else
    if row(new.public_code,new.customer_id,new.source,new.event_date,
      new.deposit_percentage_snapshot,new.cancellation_days_snapshot,new.balance_due_days_snapshot,
      new.default_retention_percentage_snapshot,new.nonpayment_refund_percentage_snapshot,
      new.customer_self_cancellation_enabled_snapshot,new.business_timezone_snapshot)
      is distinct from row(old.public_code,old.customer_id,old.source,old.event_date,
      old.deposit_percentage_snapshot,old.cancellation_days_snapshot,old.balance_due_days_snapshot,
      old.default_retention_percentage_snapshot,old.nonpayment_refund_percentage_snapshot,
      old.customer_self_cancellation_enabled_snapshot,old.business_timezone_snapshot) then
      raise exception 'Booking contract is immutable' using errcode = '23514';
    end if;
    if new.total_cents is distinct from old.total_cents and (pg_trigger_depth() < 2 or old.status <> 'draft') then
      raise exception 'Total is derived exclusively from draft booking items' using errcode = '23514';
    end if;
    if old.status in ('cancelled_by_customer','cancelled_for_nonpayment','cancelled_by_admin','completed') and new.status <> old.status then
      raise exception 'Terminal bookings cannot be reused' using errcode = '23514';
    end if;
    if new.status = 'draft' and old.status <> 'draft' then
      raise exception 'A contract cannot return to draft' using errcode = '23514';
    end if;
    new.confirmed_at := old.confirmed_at;
    new.cancelled_at := old.cancelled_at;
    if new.status in ('confirmed','balance_pending','fully_paid','completed') and new.confirmed_at is null then new.confirmed_at := clock_timestamp(); end if;
    if new.status like 'cancelled_%' and new.cancelled_at is null then new.cancelled_at := clock_timestamp(); end if;
  end if;
  return new;
end;
$$;
create trigger booking_contract before insert or update on public.bookings for each row execute function zaya_private.snapshot_booking();
create function zaya_private.snapshot_booking_item() returns trigger
language plpgsql security invoker set search_path = '' as $$
declare booking_status text;
begin
  -- Locks parent before reading catalog; serializes concurrent item additions/state changes.
  select status into strict booking_status from public.bookings where id = new.booking_id for update;
  if booking_status <> 'draft' then raise exception 'Contract items are frozen' using errcode = '23514'; end if;
  if num_nonnulls(new.product_id,new.combo_id) <> 1 then raise exception 'Select exactly one commercial item' using errcode = '23514'; end if;
  if new.product_id is not null then
    select p.name,p.price_cents into strict new.name_snapshot,new.unit_price_cents
      from public.products p join public.categories c on c.id = p.category_id
      where p.id = new.product_id and p.is_active and p.deleted_at is null and c.is_active;
  else
    select name,price_cents into strict new.name_snapshot,new.unit_price_cents
      from public.combos where id = new.combo_id and is_active and archived_at is null;
  end if;
  return new;
end;
$$;
create function zaya_private.recalculate_draft_total() returns trigger
language plpgsql security invoker set search_path = '' as $$
begin
  update public.bookings set total_cents = (select coalesce(sum(total_cents),0) from public.booking_items where booking_id = new.booking_id)
    where id = new.booking_id;
  return new;
end;
$$;
create trigger booking_item_snapshot before insert on public.booking_items for each row execute function zaya_private.snapshot_booking_item();
create trigger booking_item_total after insert on public.booking_items for each row execute function zaya_private.recalculate_draft_total();
create function zaya_private.freeze_financial_identity() returns trigger
language plpgsql security invoker set search_path = '' as $$
declare fields text[]; column_name text;
begin
  fields := case tg_table_name
    when 'payments' then array['booking_id','type','amount_cents','provider']
    when 'payment_attempts' then array['payment_id','provider','idempotency_key']
    when 'refunds' then array['payment_id','booking_id','amount_cents','reason'] end;
  foreach column_name in array fields loop
    if to_jsonb(new)->column_name is distinct from to_jsonb(old)->column_name then
      raise exception 'Financial identity is immutable' using errcode = '23514';
    end if;
  end loop;
  fields := case tg_table_name
    when 'payments' then array['provider_payment_id']
    when 'payment_attempts' then array['provider_reference']
    when 'refunds' then array['provider_refund_id'] end;
  foreach column_name in array fields loop
    if to_jsonb(old)->column_name <> 'null'::jsonb and to_jsonb(new)->column_name is distinct from to_jsonb(old)->column_name then
      raise exception 'Provider reference cannot be replaced' using errcode = '23514';
    end if;
  end loop;
  if old.status in ('expired','cancelled','refunded','completed') and new.status <> old.status then
    raise exception 'Terminal operations cannot be reused' using errcode = '23514';
  end if;
  if tg_table_name = 'payment_attempts' and old.status in ('paid','failed') and new.status <> old.status then
    raise exception 'A finished attempt requires a new identity for a new operation' using errcode = '23514';
  end if;
  if tg_table_name = 'refunds' and old.status = 'failed' and new.status <> old.status then
    raise exception 'A failed refund cannot be reused' using errcode = '23514';
  end if;
  return new;
end;
$$;

-- Only column NAMES are logged; never row values, claims, CPF, passwords or tokens.
create function zaya_private.record_audit() returns trigger
language plpgsql security definer set search_path = '' as $$
declare changed jsonb; actor uuid := auth.uid();
begin
  select coalesce(jsonb_agg(k order by k),'[]'::jsonb) into changed
    from jsonb_object_keys(to_jsonb(new)) k
    where tg_op = 'INSERT' or to_jsonb(new)->k is distinct from to_jsonb(old)->k;
  insert into public.audit_logs(actor_type,actor_id,action,entity_type,entity_id,metadata)
    values (case when zaya_private.is_admin() then 'admin' when actor is null then 'system' else 'customer' end,
      actor,tg_op,tg_table_name,new.id,jsonb_build_object('changed_columns',changed));
  return new;
end;
$$;
create function zaya_private.record_booking_status() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'INSERT' or new.status is distinct from old.status then
    insert into public.booking_status_history(booking_id,from_status,to_status,reason,actor_type,actor_id)
      values (new.id,case when tg_op = 'INSERT' then null else old.status end,new.status,
        case when tg_op = 'INSERT' then 'initial_state' else 'status_transition' end,
        case when zaya_private.is_admin() then 'admin' when auth.uid() is null then 'system' else 'customer' end,auth.uid());
  end if;
  return new;
end;
$$;
create trigger booking_status_log after insert or update on public.bookings for each row execute function zaya_private.record_booking_status();

do $$
declare t text;
begin
  foreach t in array array['profiles','customer_addresses','categories','products','product_images','inventory_items','combos','combo_items','booking_settings','bookings','booking_items','booking_status_history','availability_holds','availability_blocks','payments','payment_attempts','refunds','notification_logs','audit_logs'] loop
    execute format('alter table public.%I enable row level security',t);
    execute format('alter table public.%I force row level security',t);
    execute format('revoke all on table public.%I from public,anon,authenticated,service_role',t);
    execute format('grant select on public.%I to authenticated',t);
    execute format('grant select on public.%I to service_role',t);
    execute format('create policy admin_read on public.%I for select to authenticated using ((select zaya_private.is_admin()))',t);
    execute format('create trigger protect_identity before update or delete on public.%I for each row execute function zaya_private.protect_identity()',t);
    execute format('create trigger prevent_truncate before truncate on public.%I for each statement execute function zaya_private.protect_identity()',t);
    if t not in ('audit_logs','booking_status_history','booking_items') then
      execute format('grant insert,update on public.%I to service_role',t);
    elsif t = 'booking_items' then
      execute format('grant insert on public.%I to service_role',t);
    end if;
    if t not in ('audit_logs','booking_status_history') then
      execute format('create trigger audit_changes after insert or update on public.%I for each row execute function zaya_private.record_audit()',t);
    end if;
    if t in ('profiles','customer_addresses','categories','products','inventory_items','combos','booking_settings','bookings','payments','payment_attempts','refunds') then
      execute format('create trigger touch_updated_at before update on public.%I for each row execute function zaya_private.touch_updated_at()',t);
    end if;
  end loop;
  foreach t in array array['booking_items','booking_status_history','audit_logs'] loop
    execute format('create trigger immutable_history before update on public.%I for each row execute function zaya_private.append_only()',t);
  end loop;
  foreach t in array array['payments','payment_attempts','refunds'] loop
    execute format('create trigger financial_identity before update on public.%I for each row execute function zaya_private.freeze_financial_identity()',t);
  end loop;
end;
$$;
alter table zaya_private.admin_memberships enable row level security;
alter table zaya_private.admin_memberships force row level security;
revoke all on table zaya_private.admin_memberships from public,anon,authenticated,service_role;
create trigger protect_identity before update or delete on zaya_private.admin_memberships for each row execute function zaya_private.protect_identity();
create trigger prevent_truncate before truncate on zaya_private.admin_memberships for each statement execute function zaya_private.protect_identity();
create trigger touch_updated_at before update on zaya_private.admin_memberships for each row execute function zaya_private.touch_updated_at();
create trigger audit_changes after insert or update on zaya_private.admin_memberships for each row execute function zaya_private.record_audit();

create policy customer_read on public.profiles for select to authenticated using (auth_user_id = (select auth.uid()));
create policy customer_read on public.customer_addresses for select to authenticated using (customer_id in (select id from public.profiles where auth_user_id = (select auth.uid())));
create policy customer_read on public.bookings for select to authenticated using (customer_id in (select id from public.profiles where auth_user_id = (select auth.uid())));
create policy customer_read on public.booking_items for select to authenticated using (booking_id in (select b.id from public.bookings b join public.profiles p on p.id = b.customer_id where p.auth_user_id = (select auth.uid())));
create policy customer_read on public.payments for select to authenticated using (booking_id in (select b.id from public.bookings b join public.profiles p on p.id = b.customer_id where p.auth_user_id = (select auth.uid())));
create policy customer_read on public.refunds for select to authenticated using (booking_id in (select b.id from public.bookings b join public.profiles p on p.id = b.customer_id where p.auth_user_id = (select auth.uid())));

grant select on public.categories,public.products,public.product_images,public.combos to anon;
create policy catalog_read on public.categories for select to anon,authenticated using (is_active);
create policy catalog_read on public.products for select to anon,authenticated using (is_active and deleted_at is null and category_id in (select id from public.categories where is_active));
create policy catalog_read on public.product_images for select to anon,authenticated using (archived_at is null and product_id in (select id from public.products where is_active and deleted_at is null));
create policy catalog_read on public.combos for select to anon,authenticated using (is_active and archived_at is null);

revoke all on all functions in schema zaya_private from public,anon,authenticated,service_role;
revoke all on function public.current_admin_access() from public,anon,authenticated,service_role;
revoke all on all sequences in schema zaya_private from public,anon,authenticated,service_role;
grant usage on schema zaya_private to authenticated,service_role;
grant execute on function zaya_private.is_admin() to authenticated;
grant execute on function public.current_admin_access() to authenticated;
grant execute on function zaya_private.next_booking_code() to service_role;
grant usage on sequence zaya_private.booking_public_code_seq to service_role;
-- Future objects start closed; each future migration must grant explicitly.
alter default privileges in schema zaya_private revoke all on tables from public,anon,authenticated,service_role;
alter default privileges in schema zaya_private revoke execute on functions from public,anon,authenticated,service_role;
alter default privileges in schema public revoke all on tables from public,anon,authenticated,service_role;
alter default privileges in schema public revoke all on sequences from public,anon,authenticated,service_role;
alter default privileges in schema public revoke execute on functions from public,anon,authenticated,service_role;
commit;
