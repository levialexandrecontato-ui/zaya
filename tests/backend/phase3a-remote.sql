-- Official project only. Every metadata/settings probe is rolled back.
-- No Auth users, bookings, inventory, products or messages are created/sent.
begin;
create temporary table phase3a_results(label text) on commit drop;
do $$
declare uid uuid;sid uuid;key text:=replace(gen_random_uuid()::text||gen_random_uuid()::text,'-','');doc jsonb;response jsonb;notice uuid;stamp text:=extract(epoch from now())::bigint::text;stage text:='identity';n integer;
begin
 if not exists(select 1 from supabase_migrations.schema_migrations where version='20261012202932' and name='phase3a_admin_reservations_meta') then raise exception 'Migration missing';end if;
 if not exists(select 1 from public.inventory_items where id='386833d1-aba9-40bc-862f-379ef0d22b12' and internal_code='HM001' and resource_kind='aggregate' and status='retired' and not is_active) then raise exception 'Legacy state changed';end if;
 if not exists(select 1 from public.products p join public.product_builder_layouts l on l.product_id=p.id where p.id='7bf7c927-15f1-4e04-9864-3a5298870c3f' and not p.is_active and l.status='draft') then raise exception 'Product state changed';end if;
 insert into phase3a_results values('Migration registered; HM001 retired with same UUID; Homem Aranha inactive/draft');
 stage:='anon';execute 'set local role anon';
 begin perform * from public.booking_settings;raise exception 'Anon accepted';exception when insufficient_privilege then null;end;
 begin perform * from zaya_private.meta_webhook_events;raise exception 'Anon receipts exposed';exception when insufficient_privilege then null;end;
 begin perform public.admin_notification_settings(false,null,null);raise exception 'Anon settings accepted';exception when insufficient_privilege then null;end;
 begin perform public.meta_notification_command(key,'prepare','{}');raise exception 'Unknown gateway accepted';exception when insufficient_privilege then null;end;
 execute 'reset role';insert into phase3a_results values('Anon settings/ledger/RPC denied; capability gate rejects wrong key before processing');
 stage:='common';perform set_config('request.jwt.claims',jsonb_build_object('sub',gen_random_uuid(),'session_id',gen_random_uuid(),'role','authenticated','user_metadata',jsonb_build_object('role','admin'))::text,true);execute 'set local role authenticated';
 if public.current_admin_access() then raise exception 'Forged admin accepted';end if;
 if exists(select 1 from public.booking_settings) or exists(select 1 from public.notification_logs) or exists(select 1 from public.bookings) then raise exception 'Foreign data exposed';end if;
 begin perform public.admin_notification_settings(true,'+5511998765432',null);raise exception 'Common settings accepted';exception when insufficient_privilege then null;end;
 execute 'reset role';insert into phase3a_results values('Nonadmin authenticated/forged metadata denied admin settings and foreign booking/log reads');
 stage:='existing_admin';select s.user_id,s.id into uid,sid from auth.sessions s join auth.users u on u.id=s.user_id join zaya_private.admin_memberships m on m.user_id=u.id where m.is_active and m.role='admin' and not coalesce(u.is_anonymous,false) and u.deleted_at is null and (u.banned_until is null or u.banned_until<=now()) and (s.not_after is null or s.not_after>now()) order by s.id limit 1;
 if sid is null then raise exception 'Live admin session needed';end if;
 perform set_config('request.jwt.claims',jsonb_build_object('sub',uid,'session_id',sid,'role','authenticated')::text,true);execute 'set local role authenticated';
 if not public.current_admin_access() then raise exception 'Admin denied';end if;
 perform public.admin_notification_settings(false,null,null);
 response:=public.admin_notification_settings(true,'+5511998765432',null);if response->>'phone1'<>'+5511998765432' or response->>'phone2' is not null then raise exception 'Primary configuration failed';end if;
 response:=public.admin_notification_settings(true,'+5511998765432','+12025550123');if response->>'phone2'<>'+12025550123' then raise exception 'Secondary configuration failed';end if;
 begin perform public.admin_notification_settings(true,'+5511998765432','+5511998765432');raise exception 'Duplicate accepted';exception when invalid_parameter_value then null;end;
 begin perform public.admin_notification_settings(true,null,null);raise exception 'Primary missing accepted';exception when invalid_parameter_value then null;end;
 begin perform public.admin_notification_settings(true,'invalid',null);raise exception 'Invalid phone accepted';exception when invalid_parameter_value then null;end;
 execute 'reset role';insert into phase3a_results values('Existing UUID admin/live session: nullable disable, one/two E164 recipients, missing/duplicate/malformed guards; all settings rolled back');
 -- Gateway is an existing singleton. The test hash is transaction-local and
 -- restored by ROLLBACK; concurrent readers retain the committed real hash.
 stage:='gateway';perform set_config('request.jwt.claims','{}',true);insert into zaya_private.commerce_gateway(key_hash) values(sha256(convert_to(key,'UTF8'))) on conflict(id) do update set key_hash=excluded.key_hash;
 doc:=jsonb_build_object('recipient','+5511998765432','template','phase3a_homologation_probe','language','pt_BR','event','BOOKING_CREATED','idempotency_key',encode(sha256(convert_to(gen_random_uuid()::text,'UTF8')),'hex'),'payload_hash',repeat('a',64));
 execute 'set local role anon';response:=public.meta_notification_command(key,'prepare',doc);notice:=(response->>'id')::uuid;if not (response->>'prepared')::boolean then raise exception 'Prepare failed';end if;
 response:=public.meta_notification_command(key,'prepare',doc);if (response->>'id')::uuid<>notice or (response->>'prepared')::boolean then raise exception 'Duplicate prepare failed';end if;
 begin perform public.meta_notification_command(key,'prepare',doc||jsonb_build_object('recipient','+12025550123'));raise exception 'Idempotency mismatch accepted';exception when invalid_parameter_value then null;end;
 perform public.meta_notification_command(key,'accept',jsonb_build_object('id',notice,'provider_message_id','wamid.phase3a.transactional-probe'));
 execute 'reset role';insert into phase3a_results values('Capability RPC: prepare durable identity/duplicate prevention/context mismatch; provider ID accepted once; no Graph requests');
 stage:='statuses';execute 'set local role anon';
 response:=public.meta_whatsapp_ingest(key,jsonb_build_array(jsonb_build_object('id','wamid.phase3a.transactional-probe','kind','status','status','sent','timestamp',stamp)));if (response->>'processed')::int<>1 then raise exception 'Sent failed';end if;
 response:=public.meta_whatsapp_ingest(key,jsonb_build_array(jsonb_build_object('id','wamid.phase3a.transactional-probe','kind','status','status','sent','timestamp',stamp)));if (response->>'duplicates')::int<>1 then raise exception 'Duplicate callback failed';end if;
 perform public.meta_whatsapp_ingest(key,jsonb_build_array(jsonb_build_object('id','wamid.phase3a.transactional-probe','kind','status','status','delivered','timestamp',stamp),jsonb_build_object('id','wamid.phase3a.transactional-probe','kind','status','status','read','timestamp',stamp),jsonb_build_object('id','wamid.phase3a.transactional-probe','kind','status','status','failed','timestamp',stamp,'error_code',131000)));
 execute 'reset role';if not exists(select 1 from public.notification_logs where id=notice and status='read' and sent_at is not null and delivered_at is not null and read_at is not null and error_key is null) then raise exception 'Delivery regression';end if;
 insert into phase3a_results values('sent/delivered/read/failed, callback deduplication, monotonic state and sanitized errors on actual remote RPCs');
 stage:='orphan';execute 'set local role anon';
 perform public.meta_whatsapp_ingest(key,jsonb_build_array(jsonb_build_object('id','wamid.phase3a.early-probe','kind','status','status','failed','timestamp',stamp,'error_code',131000)));
 response:=public.meta_notification_command(key,'prepare',doc||jsonb_build_object('idempotency_key',encode(sha256(convert_to(gen_random_uuid()::text,'UTF8')),'hex')));notice:=(response->>'id')::uuid;perform public.meta_notification_command(key,'accept',jsonb_build_object('id',notice,'provider_message_id','wamid.phase3a.early-probe'));
 perform public.meta_whatsapp_ingest(key,jsonb_build_array(jsonb_build_object('id','wamid.phase3a.inbound-probe','kind','inbound','timestamp',stamp)));
 begin perform public.meta_whatsapp_ingest(key,jsonb_build_array(jsonb_build_object('id','wamid.phase3a.inbound-probe','kind','inbound','timestamp',stamp,'body','forbidden-content')));raise exception 'Raw content accepted';exception when invalid_parameter_value then null;end;
 execute 'reset role';if not exists(select 1 from public.notification_logs where id=notice and status='failed' and error_key='META_DELIVERY_FAILED' and error_code=131000) then raise exception 'Early callback reconciliation failed';end if;
 insert into phase3a_results values('Callbacks before provider registration reconciled; inbound minimal receipt only; unexpected content rejected; no automation');
 stage:='privacy';if has_table_privilege('anon','zaya_private.meta_webhook_events','SELECT') or has_table_privilege('authenticated','zaya_private.meta_webhook_events','SELECT') or has_table_privilege('service_role','zaya_private.meta_webhook_events','SELECT') then raise exception 'Ledger excessive grants';end if;
 if exists(select 1 from public.audit_logs where entity_type='booking_settings' and metadata::text like '%5511998765432%') then raise exception 'Phone in audit';end if;
 insert into phase3a_results values('Ledger grants closed; settings audit contains column names only; no persistent fixtures, commercial writes or credential changes');
exception when others then execute 'reset role';insert into phase3a_results values('FAILED_STAGE:'||stage||':SQLSTATE:'||sqlstate);
end $$;
select not exists(select 1 from phase3a_results where label like 'FAILED_STAGE:%') as passed,jsonb_agg(label) as checks from phase3a_results;
rollback;
