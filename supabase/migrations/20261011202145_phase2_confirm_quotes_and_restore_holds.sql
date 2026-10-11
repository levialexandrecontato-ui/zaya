begin;
-- Price changes require explicit acknowledgement; automatic refresh never accepts them.
-- Restore existing allocations with their original expiry and UUIDs.
create or replace function zaya_private.commerce_cart(p_gateway_key text,p_cart_token text,p_items jsonb,p_event_date date,p_action text)
returns jsonb language plpgsql volatile security definer set search_path = '' as $$
#variable_conflict use_column
declare cart zaya_private.commerce_carts%rowtype; settings public.booking_settings%rowtype;
  from_at timestamptz; to_at timestamptz; row_item jsonb; item_id uuid; qty integer;
  selected_product public.products%rowtype; c_active boolean; co_active boolean; resources uuid[]:=array[]::uuid[]; item_resources uuid[];
  result jsonb:='[]'::jsonb; new_prices jsonb:='{}'::jsonb; status text; valid boolean:=true;
  amount bigint:=0; attempt uuid; held_count integer; deadline timestamptz;
begin
  -- No Auth claim can confer this capability. Only our server's dedicated gateway key does.
  if p_gateway_key is null or length(p_gateway_key)<>64 or not exists(
    select 1 from zaya_private.commerce_gateway where key_hash=sha256(convert_to(p_gateway_key,'UTF8'))
  ) then raise exception 'Gateway denied' using errcode='42501'; end if;
  if p_cart_token is null or p_cart_token !~ '^[a-f0-9]{64}$' or p_action not in ('inspect','validate','acknowledge','hold','release')
    or p_items is null or jsonb_typeof(p_items)<>'array' or jsonb_array_length(p_items)>20 then
    raise exception 'Invalid cart' using errcode='22023'; end if;
  insert into zaya_private.commerce_carts(session_hash) values(sha256(convert_to(p_cart_token,'UTF8')))
    on conflict(session_hash) do nothing;
  select * into strict cart from zaya_private.commerce_carts where session_hash=sha256(convert_to(p_cart_token,'UTF8')) for update;
  if cart.expires_at<=now() then return jsonb_build_object('status','SESSION_EXPIRED','items','[]'::jsonb); end if;
  if p_action='release' then
    perform 1 from public.inventory_items where id in (select inventory_item_id from public.availability_holds where session_reference=cart.id and status='active') order by id for update;
    update public.availability_holds set status='released' where session_reference=cart.id and status='active';
    return jsonb_build_object('status','RELEASED','items','[]'::jsonb);
  end if;
  select * into strict settings from public.booking_settings where singleton for share;
  if p_event_date is not null and isfinite(p_event_date) and p_event_date >= (now() at time zone settings.business_timezone)::date
      and p_event_date <= (now() at time zone settings.business_timezone)::date+730 and settings.pickup_day_offset is not null then
    from_at:=((p_event_date+settings.pickup_day_offset)+settings.pickup_time) at time zone settings.business_timezone;
    to_at:=((p_event_date+settings.return_day_offset)+settings.return_time) at time zone settings.business_timezone;
  end if;
  -- Validate shape before casting and lock products/compositions in deterministic UUID order.
  for row_item in select value from jsonb_array_elements(p_items) loop
    if jsonb_typeof(row_item)<>'object' or row_item->>'product_id' !~ '^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$'
      or row_item->>'product_id' is null or row_item->>'quantity' !~ '^[1-9][0-9]?$' or row_item->>'quantity' is null then
      raise exception 'Invalid item' using errcode='22023'; end if;
  end loop;
  if exists(select 1 from jsonb_array_elements(p_items) j group by j->>'product_id' having count(*)>1) then
    raise exception 'Duplicate product' using errcode='22023'; end if;
  perform 1 from public.products where id in (select (j->>'product_id')::uuid from jsonb_array_elements(p_items) j) order by id for share;
  perform 1 from public.categories where id in (select category_id from public.products where id in (select (j->>'product_id')::uuid from jsonb_array_elements(p_items) j)) order by id for share;
  perform 1 from public.combos where id in (select combo_id from public.products where id in (select (j->>'product_id')::uuid from jsonb_array_elements(p_items) j)) order by id for share;
  perform 1 from public.combo_items where combo_id in (select combo_id from public.products where id in (select (j->>'product_id')::uuid from jsonb_array_elements(p_items) j)) order by id for share;
  select coalesce(array_agg(distinct ci.inventory_item_id order by ci.inventory_item_id),array[]::uuid[]) into resources
    from public.products p join public.combo_items ci on ci.combo_id=p.combo_id and ci.archived_at is null
    where p.id in (select (j->>'product_id')::uuid from jsonb_array_elements(p_items) j);
  perform 1 from public.inventory_items where id=any(resources) or id in (select inventory_item_id from public.availability_holds where session_reference=cart.id and status='active') order by id for update;
  -- Expire on the same locks used to allocate; never update the original period or extend expiry.
  update public.availability_holds set status='expired',expired_at=clock_timestamp()
    where inventory_item_id=any(resources) and status='active' and expires_at<=now();
  for row_item in select value from jsonb_array_elements(p_items) loop
    item_id:=(row_item->>'product_id')::uuid; qty:=(row_item->>'quantity')::integer;
    select * into selected_product from public.products where id=item_id;
    select is_active into c_active from public.categories where id=selected_product.category_id;
    select is_active and archived_at is null into co_active from public.combos where id=selected_product.combo_id;
    select coalesce(array_agg(inventory_item_id),array[]::uuid[]) into item_resources from public.combo_items where combo_id=selected_product.combo_id and archived_at is null;
    status:='AVAILABLE';
    if selected_product.id is null or not selected_product.is_active or selected_product.deleted_at is not null or not coalesce(c_active,false) then status:='PRODUCT_INACTIVE';
    elsif p_event_date is null or not isfinite(p_event_date) or p_event_date<(now() at time zone settings.business_timezone)::date
      or p_event_date>(now() at time zone settings.business_timezone)::date+730 then status:='INVALID_DATE';
    elsif settings.pickup_day_offset is null then status:='PERIOD_NOT_CONFIGURED';
    elsif from_at<=now() then status:='INVALID_DATE';
    elsif not coalesce(co_active,false) or cardinality(item_resources)=0 then status:='UNAVAILABLE';
    elsif qty<>1 or exists(select 1 from public.inventory_items i where i.id=any(item_resources) and (not i.is_active or i.status<>'available'))
      or exists(select 1 from public.products pp join public.combo_items ci on ci.combo_id=pp.combo_id and ci.archived_at is null
        where pp.id in (select (j->>'product_id')::uuid from jsonb_array_elements(p_items) j)
        and ci.inventory_item_id=any(item_resources) group by ci.inventory_item_id having count(*)>1) then status:='INSUFFICIENT_AVAILABILITY';
    elsif exists(select 1 from public.availability_holds h where h.inventory_item_id=any(item_resources) and h.status in ('active','converted')
      and (h.status='converted' or h.expires_at>now()) and h.session_reference is distinct from cart.id
      and tstzrange(h.start_at,h.end_at,'[)') && tstzrange(from_at,to_at,'[)'))
      or exists(select 1 from public.availability_blocks b where b.inventory_item_id=any(item_resources) and b.released_at is null
        and tstzrange(coalesce(b.start_at,b.start_date::timestamp at time zone settings.business_timezone),coalesce(b.end_at,(b.end_date+1)::timestamp at time zone settings.business_timezone),'[)') && tstzrange(from_at,to_at,'[)'))
      or exists(select 1 from public.bookings bk join public.booking_items bi on bi.booking_id=bk.id
        left join public.products bp on bp.id=bi.product_id join public.combo_items ci on ci.combo_id=coalesce(bi.combo_id,bp.combo_id)
        where bk.status in ('held','awaiting_deposit','confirmed','balance_pending','fully_paid') and ci.inventory_item_id=any(item_resources)
        -- Unknown legacy booked interval fails closed, never invent a pickup/return.
        and (bk.start_at is null or tstzrange(bk.start_at,bk.end_at,'[)') && tstzrange(from_at,to_at,'[)'))) then status:='UNAVAILABLE';
    elsif p_action not in ('inspect','acknowledge') and cart.prices ? item_id::text and (cart.prices->>item_id::text)::bigint<>selected_product.price_cents then status:='PRICE_CHANGED';
    end if;
    if status<>'AVAILABLE' then valid:=false; end if;
    if selected_product.id is not null then new_prices:=new_prices||jsonb_build_object(item_id::text,selected_product.price_cents); amount:=amount+selected_product.price_cents*qty; end if;
    result:=result||jsonb_build_array(jsonb_build_object('product_id',item_id,'name',coalesce(selected_product.name,'Decoração indisponível'),'slug',selected_product.slug,
      'quantity',qty,'price_cents',selected_product.price_cents,'status',status,'image_path',(select storage_path from public.product_images where product_id=selected_product.id and archived_at is null order by is_primary desc,sort_order limit 1)));
  end loop;
  -- A failed hold cannot acknowledge a changed price implicitly.
  if p_action='acknowledge' then
    update zaya_private.commerce_carts set prices=new_prices where id=cart.id;
  elsif p_action='validate' then
    update zaya_private.commerce_carts set prices=coalesce((
      select jsonb_object_agg(e.key,coalesce(cart.prices->e.key,e.value)) from jsonb_each(new_prices) e
    ),'{}'::jsonb) where id=cart.id;
  end if;
  if p_action='hold' and valid and jsonb_array_length(p_items)>0 then
    if cart.hold_deadline is not null and cart.hold_deadline<=now() then return jsonb_build_object('status','HOLD_EXPIRED','items',result); end if;
    deadline:=coalesce(cart.hold_deadline,least(now()+interval '15 minutes',cart.expires_at));
    -- Repeat the same request without extending the deadline or allocating new identities.
    select count(*) into held_count from public.availability_holds where session_reference=cart.id and status='active'
      and start_at=from_at and end_at=to_at and inventory_item_id=any(resources);
    if held_count<>cardinality(resources) or exists(select 1 from public.availability_holds where session_reference=cart.id and status='active' and (start_at<>from_at or end_at<>to_at or not(inventory_item_id=any(resources)))) then
      update public.availability_holds set status='released' where session_reference=cart.id and status='active';
      attempt:=gen_random_uuid();
      insert into public.availability_holds(session_reference,inventory_item_id,event_date,start_at,end_at,attempt_id,expires_at)
        select cart.id,r,p_event_date,from_at,to_at,attempt,deadline from unnest(resources) r;
    end if;
    update zaya_private.commerce_carts set hold_deadline=deadline,prices=new_prices where id=cart.id;
  end if;
  if valid and jsonb_array_length(p_items)>0 and p_action in ('validate','inspect','acknowledge') and cart.hold_deadline>now() then
    select count(*) into held_count from public.availability_holds where session_reference=cart.id and status='active'
      and start_at=from_at and end_at=to_at and inventory_item_id=any(resources);
    if held_count=cardinality(resources) and not exists(select 1 from public.availability_holds where session_reference=cart.id and status='active' and (start_at<>from_at or end_at<>to_at or not(inventory_item_id=any(resources)))) then
      deadline:=cart.hold_deadline;
    end if;
  end if;
  return jsonb_build_object('status',case when not valid then 'NEEDS_REVIEW' when jsonb_array_length(p_items)=0 then 'EMPTY' when deadline is not null then 'HELD' else 'AVAILABLE' end,
    'items',result,'total_cents',amount,'deposit_percentage',settings.deposit_percentage,
    'deposit_cents',(amount*settings.deposit_percentage+50)/100,'balance_cents',amount-(amount*settings.deposit_percentage+50)/100,
    'start_at',from_at,'end_at',to_at,'expires_at',deadline);
end $$;

commit;
