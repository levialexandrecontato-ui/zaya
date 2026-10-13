-- Technical reads only. Mutating financial/stock cases run in local fixtures.
begin read only;
do $$
declare t text;r text;uid uuid;sid uuid;n bigint;stage text:='schema';checks jsonb:='[]';
begin
 if current_setting('transaction_read_only')<>'on' then raise exception 'Read only required';end if;
 foreach t in array array['checkout_contracts','payment_receipts','checkout_rate_limits'] loop
  if not exists(select 1 from pg_class c join pg_namespace ns on ns.oid=c.relnamespace where ns.nspname='zaya_private' and c.relname=t and c.relrowsecurity and c.relforcerowsecurity) then raise exception 'Private RLS missing';end if;
  foreach r in array array['anon','authenticated','service_role'] loop
   if has_table_privilege(r,'zaya_private.'||t,'SELECT,INSERT,UPDATE,DELETE,TRUNCATE') then raise exception 'Private grants';end if;
  end loop;
 end loop;
 if not exists(select 1 from public.booking_settings where cart_hold_minutes=15 and checkout_hold_minutes=40 and pix_expiration_minutes=30 and deposit_percentage=50) then raise exception 'Financial settings changed';end if;
 checks:=checks||jsonb_build_array('READ ONLY; private tables FORCE RLS/revoked grants; 15/40/30 and 50% unchanged');
 stage:='anon';execute 'set local role anon';
 foreach t in array array['bookings','payments','payment_attempts'] loop
  begin
   if t='bookings' then select count(*) into n from public.bookings;elsif t='payments' then select count(*) into n from public.payments;else select count(*) into n from public.payment_attempts;end if;
   raise exception 'Private data exposed';exception when insufficient_privilege then null;end;
 end loop;
 execute 'reset role';checks:=checks||jsonb_build_array('Actual anon role cannot read financial tables');
 stage:='common';perform set_config('request.jwt.claims',jsonb_build_object('sub',gen_random_uuid(),'session_id',gen_random_uuid(),'role','authenticated','user_metadata',jsonb_build_object('role','admin'))::text,true);execute 'set local role authenticated';
 if public.current_admin_access() then raise exception 'Forged admin';end if;
 if exists(select 1 from public.bookings) or exists(select 1 from public.payments) or exists(select 1 from public.availability_holds) then raise exception 'Foreign data exposed';end if;
 execute 'reset role';checks:=checks||jsonb_build_array('Authenticated nonadmin/forged metadata cannot read foreign finance/holds or acquire membership');
 stage:='admin';select s.user_id,s.id into uid,sid from auth.sessions s join zaya_private.admin_memberships m on m.user_id=s.user_id join auth.users u on u.id=s.user_id where m.role='admin' and m.is_active and not coalesce(u.is_anonymous,false) and u.deleted_at is null and (u.banned_until is null or u.banned_until<=now()) and (s.not_after is null or s.not_after>now()) order by s.id limit 1;
 if sid is null then checks:=checks||jsonb_build_array('Admin role read pending: no live session; no Auth session manufactured');
 else perform set_config('request.jwt.claims',jsonb_build_object('sub',uid,'session_id',sid,'role','authenticated')::text,true);execute 'set local role authenticated';if not public.current_admin_access() then raise exception 'Admin denied';end if;perform count(*) from public.bookings;execute 'reset role';checks:=checks||jsonb_build_array('Existing live Auth session/UUID admin recognized under READ ONLY; not a browser-login test');end if;
 stage:='commercial';
 if not exists(select 1 from public.products where id='7bf7c927-15f1-4e04-9864-3a5298870c3f' and not is_active) then raise exception 'Product reactivated';end if;
 if not exists(select 1 from public.inventory_items where id='386833d1-aba9-40bc-862f-379ef0d22b12' and internal_code='HM001' and not is_active and status='retired' and resource_kind='aggregate') then raise exception 'HM001 changed';end if;
 checks:=checks||jsonb_build_array('Inactive Homem Aranha/retired HM001 observed; composition/layout/price restoration not claimed');
 perform set_config('zaya.qa_report',jsonb_build_object('passed',true,'checks',checks)::text,true);
exception when others then execute 'reset role';perform set_config('zaya.qa_report',jsonb_build_object('passed',false,'checks',checks,'stage',stage,'sqlstate',sqlstate)::text,true);
end $$;
select (current_setting('zaya.qa_report')::jsonb->>'passed')::boolean as passed,current_setting('zaya.qa_report')::jsonb->'checks' as checks,current_setting('zaya.qa_report')::jsonb->>'stage' as stage,current_setting('zaya.qa_report')::jsonb->>'sqlstate' as sqlstate;
rollback;
