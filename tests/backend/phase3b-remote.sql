-- Gate 1: no bookings, inventory, payment attempts, credits or provider requests.
-- All technical capability/guard probes run in one transaction and ROLLBACK.
begin;
create temporary table phase3b_results(label text) on commit drop;
do $$
declare uid uuid; sid uuid; t text; r text; n integer; response jsonb;
 key text:=replace(gen_random_uuid()::text||gen_random_uuid()::text,'-','');
 token text:=replace(gen_random_uuid()::text||gen_random_uuid()::text,'-','');
 stage text:='migration';
begin
 if not exists(select 1 from supabase_migrations.schema_migrations where version='20261013003835' and name='phase3b_deposit_orders') then raise exception 'Migration absent';end if;
 if not exists(select 1 from public.booking_settings where cart_hold_minutes=15 and checkout_hold_minutes=40 and pix_expiration_minutes=30 and deposit_percentage=50) then raise exception 'Deadlines changed';end if;
 if ((201::bigint*50+50)/100)<>101 or (201-(201::bigint*50+50)/100)<>100 then raise exception 'Rounding';end if;
 if pg_get_functiondef('zaya_private.checkout_clock()'::regprocedure) not like '%SELECT now()%' and pg_get_functiondef('zaya_private.checkout_clock()'::regprocedure) not like '%select now()%' then raise exception 'Clock not production';end if;
 insert into phase3b_results values('Registered migration; central 15/40/30 deadlines; 50% integer half-up and balance; production clock');
 stage:='private_tables';
 foreach t in array array['checkout_contracts','payment_receipts','checkout_rate_limits'] loop
  if not exists(select 1 from pg_class c join pg_namespace s on s.oid=c.relnamespace where s.nspname='zaya_private' and c.relname=t and c.relrowsecurity and c.relforcerowsecurity) then raise exception 'RLS';end if;
  foreach r in array array['anon','authenticated','service_role'] loop
   if has_table_privilege(r,'zaya_private.'||t,'SELECT,INSERT,UPDATE,DELETE,TRUNCATE') then raise exception 'Private grants';end if;
  end loop;
 end loop;
 if not has_function_privilege('anon','public.checkout_command(text,text,text,jsonb)','EXECUTE') or has_function_privilege('authenticated','public.checkout_command(text,text,text,jsonb)','EXECUTE') or has_function_privilege('service_role','public.checkout_command(text,text,text,jsonb)','EXECUTE') then raise exception 'Checkout grants';end if;
 if has_function_privilege('anon','public.admin_checkout_exception(text)','EXECUTE') or not has_function_privilege('authenticated','public.admin_checkout_exception(text)','EXECUTE') or has_function_privilege('service_role','public.admin_checkout_exception(text)','EXECUTE') then raise exception 'Admin grants';end if;
 if has_function_privilege('anon','zaya_private.checkout_view(uuid)','EXECUTE') or has_function_privilege('authenticated','zaya_private.checkout_clock()','EXECUTE') then raise exception 'Helper exposed';end if;
 insert into phase3b_results values('Three private tables FORCE RLS/revoked grants; minimal capability RPC and membership RPC grants; helper execution closed');
 stage:='anon';execute 'set local role anon';
 begin perform public.checkout_command(repeat('0',64),token,'get','{"code":"ZF-999999"}');raise exception 'Gateway accepted';exception when insufficient_privilege then null;end;
 begin perform public.admin_checkout_exception('ZF-999999');raise exception 'Anon admin';exception when insufficient_privilege then null;end;
 foreach t in array array['bookings','payments','payment_attempts','availability_holds'] loop
  begin execute format('select count(*) from public.%I',t) into n;if n<>0 then raise exception 'Anon private data';end if;exception when insufficient_privilege then null;end;
 end loop;
 execute 'reset role';insert into phase3b_results values('Anon wrong capability/private financial reads/admin RPC denied');
 stage:='common_auth';perform set_config('request.jwt.claims',jsonb_build_object('sub',gen_random_uuid(),'session_id',gen_random_uuid(),'role','authenticated','user_metadata',jsonb_build_object('role','admin'))::text,true);execute 'set local role authenticated';
 if public.current_admin_access() then raise exception 'Forged membership';end if;
 begin perform public.admin_checkout_exception('ZF-999999');raise exception 'Common admin RPC';exception when insufficient_privilege then null;end;
 foreach t in array array['bookings','payments','payment_attempts','availability_holds'] loop
  execute format('select count(*) from public.%I',t) into n;if n<>0 then raise exception 'Foreign financial data';end if;
 end loop;
 execute 'reset role';insert into phase3b_results values('Authenticated nonadmin and forged metadata denied admin exception and foreign finance/holds (IDOR)');
 stage:='live_admin';select s.user_id,s.id into uid,sid from auth.sessions s join auth.users u on u.id=s.user_id join zaya_private.admin_memberships m on m.user_id=u.id where m.is_active and m.role='admin' and not coalesce(u.is_anonymous,false) and u.deleted_at is null and (u.banned_until is null or u.banned_until<=now()) and (s.not_after is null or s.not_after>now()) order by s.id limit 1;
 if sid is null then raise exception 'Live admin required';end if;
 perform set_config('request.jwt.claims',jsonb_build_object('sub',uid,'session_id',sid,'role','authenticated')::text,true);execute 'set local role authenticated';
 if not public.current_admin_access() then raise exception 'Real admin denied';end if;
 if public.admin_checkout_exception('ZF-999999') is not null then raise exception 'Unknown code exposed';end if;
 execute 'reset role';insert into phase3b_results values('Existing live Auth session/admin UUID membership recognised server-side; unknown booking exception returns no data');
 stage:='deadlines';
 begin update public.booking_settings set checkout_hold_minutes=35;raise exception 'Margin accepted';exception when check_violation then null;end;
 begin update public.booking_settings set pix_expiration_minutes=15;raise exception 'Pix minimum accepted';exception when check_violation then null;end;
 insert into phase3b_results values('Invalid 35/30 margin and 15-minute Pix rejected by constraints, no settings retained');
 stage:='gateway';perform set_config('request.jwt.claims','{}',true);
 insert into zaya_private.commerce_gateway(key_hash) values(sha256(convert_to(key,'UTF8'))) on conflict(id) do update set key_hash=excluded.key_hash;
 execute 'set local role anon';
 response:=public.commerce_cart(key,token,'[]',null,'validate');
 begin perform public.checkout_command(key,token,'get','{"code":"ZF-999999"}');raise exception 'Foreign booking';exception when insufficient_privilege then null;end;
 begin perform public.checkout_command(key,token,'prepare','{"code":"ZF-999999","method":"pix"}');raise exception 'Invalid prepare';exception when insufficient_privilege then null;end;
 begin perform public.checkout_command(key,token,'create','{"items":[],"date":"2026-12-01","customer":{}}');raise exception 'Empty accepted';exception when invalid_parameter_value then null;end;
 begin perform public.checkout_command(key,token,'create','{"items":[{}],"date":"2026-12-01","customer":{},"total_cents":1}');raise exception 'Price tamper';exception when invalid_parameter_value then null;end;
 response:=public.checkout_command(key,null,'context',jsonb_build_object('order_id','ORDGATE1UNKNOWN','external_reference',gen_random_uuid()));
 if response->>'attempt_id' is not null then raise exception 'Unknown mapped';end if;
 response:=public.checkout_command(key,null,'reconcile',jsonb_build_object('attempt_id',gen_random_uuid()));
 if response->>'missing'<>'true' then raise exception 'Unknown attempt accepted';end if;
 execute 'reset role';insert into phase3b_results values('Capability/ownership, unknown code/Order, invalid prepare/create, browser total tampering and invalid reconciliation rejected; no booking or payment created');
 stage:='historical';
 if not exists(select 1 from public.inventory_items where internal_code='HM001' and id='386833d1-aba9-40bc-862f-379ef0d22b12' and resource_kind='aggregate' and status='retired' and not is_active) then raise exception 'HM001 changed';end if;
 if not exists(select 1 from public.products p join public.product_builder_layouts l on l.product_id=p.id where p.id='7bf7c927-15f1-4e04-9864-3a5298870c3f' and not p.is_active and l.status='draft') then raise exception 'Product changed';end if;
 -- The existing recipient configuration is separate from commercial triggers.
 -- Gate 1 must preserve it, rather than silently turn off a saved admin option.
 if pg_get_functiondef('zaya_private.checkout_command(text,text,text,jsonb)'::regprocedure) like '%meta_notification_command%' then raise exception 'Automatic Meta integration';end if;
 insert into phase3b_results values('HM001 retired/same UUID; Homem Aranha inactive/draft; checkout has no Meta dispatch integration; recipient settings preserved');
exception when others then execute 'reset role';insert into phase3b_results values('FAILED_STAGE:'||stage||':SQLSTATE:'||sqlstate);
end $$;
select not exists(select 1 from phase3b_results where label like 'FAILED_STAGE:%') as passed,jsonb_agg(label) as checks from phase3b_results;
rollback;
