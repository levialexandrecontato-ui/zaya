begin;
-- Pagamento do restante (saldo) pelo cliente: Pix ou cartão via Orders API.
-- Reaproveita payments/payment_attempts/payment_receipts e a reconciliação
-- existente. O acesso fora do navegador original usa um token por reserva,
-- derivado da chave do gateway (só o servidor conhece), nunca armazenado.

create unique index balance_payment on public.payments(booking_id) where provider='mercadopago' and type='balance';

create function zaya_private.balance_token(p_key text,p_booking uuid) returns text language sql immutable security invoker set search_path='' as $$
 select encode(sha256(sha256(convert_to(p_key||':zaya-balance:'||p_booking::text,'UTF8'))),'hex');
$$;
revoke all on function zaya_private.balance_token(text,uuid) from public,anon,authenticated,service_role;

-- O acompanhamento do sinal considera apenas tentativas do sinal.
create or replace function zaya_private.checkout_view(p_booking uuid) returns jsonb language sql stable security definer set search_path='' as $$
 select jsonb_build_object('code',b.public_code,'status',b.status,'event_date',b.event_date,'total_cents',b.total_cents,'deposit_cents',b.deposit_cents,'balance_cents',b.balance_cents,
 'items',(select jsonb_agg(jsonb_build_object('name',name_snapshot,'quantity',quantity,'price_cents',unit_price_cents) order by created_at,id) from public.booking_items where booking_id=b.id),
 'payment_status',coalesce((select status from public.payments where booking_id=b.id and type='deposit' and provider='mercadopago'),'pending'),
 'checkout_expires_at',c.hold_expires_at,'pix_expiration_minutes',c.pix_minutes,'exception',c.exception_key is not null,
 'attempt_in_progress',exists(select 1 from public.payment_attempts a join public.payments p on p.id=a.payment_id where p.booking_id=b.id and p.type='deposit' and a.method is not null and a.status in ('pending','processing')),
 'payment_method',(select a.method from public.payment_attempts a join public.payments p on p.id=a.payment_id where p.booking_id=b.id and p.type='deposit' and a.method is not null order by a.created_at desc,a.id limit 1),
 'balance_payment_status',coalesce((select status from public.payments where booking_id=b.id and type='balance' and provider='mercadopago'),'pending'),
 'balance_attempt_in_progress',exists(select 1 from public.payment_attempts a join public.payments p on p.id=a.payment_id where p.booking_id=b.id and p.type='balance' and a.method is not null and a.status in ('pending','processing')),
 'balance_payment_method',(select a.method from public.payment_attempts a join public.payments p on p.id=a.payment_id where p.booking_id=b.id and p.type='balance' and a.method is not null order by a.created_at desc,a.id limit 1))
 from public.bookings b join zaya_private.checkout_contracts c on c.id=b.id where b.id=p_booking;
$$;
revoke all on function zaya_private.checkout_view(uuid) from public,anon,authenticated,service_role;

do $$ declare definition text; needle text; begin
 definition:=pg_get_functiondef('zaya_private.checkout_command(text,text,text,jsonb)'::regprocedure);

 -- 1. Reconciliação valida o valor do tipo de pagamento (sinal ou restante).
 needle:='amount<>b.deposit_cents or pay.type<>''deposit''';
 if position(needle in definition)=0 then raise exception 'Unexpected reconcile amount guard';end if;
 definition:=replace(definition,needle,'pay.type not in (''deposit'',''balance'') or amount<>(case pay.type when ''deposit'' then b.deposit_cents else b.balance_cents end)');

 -- 2. Restante: crédito quita a reserva; nunca mexe em estoque ou holds.
 needle:=E'  perform 1 from public.inventory_items where id=any(contract.resources) order by id for update;\n  if state=''paid'' then';
 if position(needle in definition)=0 then raise exception 'Unexpected reconcile stock block';end if;
 definition:=replace(definition,needle,$balance$  if pay.type='balance' then
   if state='paid' then
    update public.payment_attempts set status='paid',provider_status=p_document->>'provider_status',provider_status_detail=p_document->>'provider_detail' where id=a.id;
    update public.payments set status='paid',provider_payment_id=p_document->>'payment_id',paid_at=clock_timestamp() where id=pay.id;
    if b.status in ('confirmed','balance_pending') then update public.bookings set status='fully_paid' where id=b.id;
    elsif b.status<>'fully_paid' then update zaya_private.checkout_contracts set exception_key='INVALID_CONTRACT_STATE' where id=b.id;end if;
   elsif state='unpaid_terminal' then
    if a.status not in ('paid','failed','expired','cancelled') then update public.payment_attempts set status='failed',provider_status=p_document->>'provider_status',provider_status_detail=p_document->>'provider_detail' where id=a.id;end if;
    if not exists(select 1 from public.payment_attempts where payment_id=pay.id and id<>a.id and status in ('pending','processing')) then update public.payments set status='failed' where id=pay.id and status<>'paid';end if;
   elsif state='processing' then
    if a.status in ('pending','processing') then update public.payment_attempts set status='processing',provider_status=p_document->>'provider_status',provider_status_detail=p_document->>'provider_detail' where id=a.id;update public.payments set status='processing' where id=pay.id and status in ('pending','processing');end if;
    update zaya_private.checkout_contracts set exception_key=null where id=b.id and exception_key='NETWORK_UNCERTAIN';
   else update zaya_private.checkout_contracts set exception_key='UNKNOWN_STATUS' where id=b.id;
   end if;
   return jsonb_build_object('duplicate',receipt is null,'booking',zaya_private.checkout_view(b.id));
  end if;
  perform 1 from public.inventory_items where id=any(contract.resources) order by id for update;
  if state='paid' then$balance$);

 -- 3. Ações do restante autorizadas pelo token da reserva (sem o cookie do carrinho).
 needle:=E' if p_token is null or p_token !~ ''^[a-f0-9]{64}$'' then raise exception ''Ownership denied'' using errcode=''42501'';end if;';
 if position(needle in definition)=0 then raise exception 'Unexpected ownership block';end if;
 definition:=replace(definition,needle,$balance$ if p_action in ('balance_get','balance_lookup','balance_prepare') then
  if coalesce(p_document->>'code','') !~ '^ZF-[0-9]{6,30}$' or coalesce(p_document->>'balance_token','') !~ '^[a-f0-9]{64}$' then raise exception 'Ownership denied' using errcode='42501';end if;
  select c.* into contract from zaya_private.checkout_contracts c join public.bookings x on x.id=c.id where x.public_code=p_document->>'code';
  if contract.id is null or zaya_private.balance_token(p_key,contract.id)<>p_document->>'balance_token' then raise exception 'Ownership denied' using errcode='42501';end if;
  -- Mesma ordem de locks da reconciliação: carrinho -> reserva -> pagamento -> tentativa.
  select * into cart from zaya_private.commerce_carts where id=contract.cart_id for update;
  select * into strict b from public.bookings where id=contract.id for update;
  if p_action='balance_get' then return zaya_private.checkout_view(b.id);end if;
  if p_action='balance_lookup' then return jsonb_build_object('attempts',(select coalesce(jsonb_agg(jsonb_build_object('attempt_id',id,'order_id',provider_reference)),'[]') from public.payment_attempts where payment_id in(select id from public.payments where booking_id=b.id and type='balance' and provider='mercadopago') and provider_reference is not null and status in ('pending','processing')));end if;
  if coalesce(p_document->>'method','') not in ('pix','card') or coalesce(p_document->>'request_hash','') !~ '^[a-f0-9]{64}$' or coalesce(p_document->>'request_id','') !~ '^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$' then raise exception 'Invalid payment input' using errcode='22023';end if;
  if b.status not in ('confirmed','balance_pending') or coalesce(b.balance_cents,0)<=0 or b.event_date<(now() at time zone 'America/Sao_Paulo')::date
   or not exists(select 1 from public.payments where booking_id=b.id and type='deposit' and provider='mercadopago' and status='paid') then raise exception 'Balance not permitted' using errcode='23514';end if;
  select * into pay from public.payments where booking_id=b.id and provider='mercadopago' and type='balance' for update;
  if pay.status='paid' then raise exception 'Balance already paid' using errcode='23514';end if;
  identifier:=(p_document->>'request_id')::uuid;
  if pay.id is not null then select * into a from public.payment_attempts where payment_id=pay.id and (idempotency_key=identifier::text or status in ('pending','processing')) order by (idempotency_key=identifier::text) desc,created_at desc limit 1 for update;end if;
  if a.id is not null then
   if a.idempotency_key<>identifier::text then return jsonb_build_object('busy',true);end if;
   if a.request_hash<>decode(p_document->>'request_hash','hex') or a.method<>p_document->>'method' then raise exception 'Attempt payload changed' using errcode='22023';end if;
   if a.provider_reference is not null or a.status not in ('pending','processing') or a.dispatch_started_at is not null then return jsonb_build_object('busy',true,'order_id',a.provider_reference,'attempt_id',a.id);end if;
  else
   if contract.exception_key is not null then raise exception 'Unresolved financial exception' using errcode='23514';end if;
   if pay.id is null then insert into public.payments(booking_id,type,amount_cents,provider) values(b.id,'balance',b.balance_cents,'mercadopago') returning * into pay;
   else update public.payments set status='pending' where id=pay.id;end if;
   insert into public.payment_attempts(id,payment_id,provider,idempotency_key,method,request_hash,expires_at) values(identifier,pay.id,'mercadopago',identifier::text,p_document->>'method',decode(p_document->>'request_hash','hex'),now()+make_interval(mins=>contract.pix_minutes+10)) returning * into a;
  end if;
  update public.payment_attempts set dispatch_started_at=now(),dispatch_until=now()+interval '20 seconds' where id=a.id;
  return jsonb_build_object('send',true,'attempt_id',a.id,'amount_cents',pay.amount_cents::text,'email',contract.customer_snapshot->>'email','cpf',contract.customer_snapshot->>'cpf','pix_minutes',contract.pix_minutes);
 end if;
 if p_token is null or p_token !~ '^[a-f0-9]{64}$' then raise exception 'Ownership denied' using errcode='42501';end if;$balance$);

 -- 4. O dono da reserva (mesmo navegador) recebe o token do restante após a confirmação.
 needle:='if p_action=''get'' then return zaya_private.checkout_view(b.id);end if;';
 if position(needle in definition)=0 then raise exception 'Unexpected owner get';end if;
 definition:=replace(definition,needle,'if p_action=''get'' then return zaya_private.checkout_view(b.id)||case when b.status in (''confirmed'',''balance_pending'',''fully_paid'') then jsonb_build_object(''balance_token'',zaya_private.balance_token(p_key,b.id)) else ''{}''::jsonb end;end if;');

 -- 5. Mesmo relógio financeiro do restante do checkout.
 definition:=replace(definition,'now()','zaya_private.checkout_clock()');
 execute definition;
end $$;
commit;
