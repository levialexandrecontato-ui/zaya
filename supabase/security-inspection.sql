-- Read-only. Run ONLY against the independently provisioned Zaya project.
select n.nspname as schema,c.relname as table,c.relrowsecurity as rls,c.relforcerowsecurity as force_rls
from pg_class c join pg_namespace n on n.oid=c.relnamespace
where n.nspname in ('public','zaya_private') and c.relkind='r' order by 1,2;
select schemaname,tablename,policyname,roles,cmd,qual,with_check from pg_policies
where schemaname in ('public','zaya_private','storage') order by 1,2,3;
select table_schema,table_name,grantee,privilege_type from information_schema.role_table_grants
where table_schema in ('public','zaya_private') and grantee in ('anon','authenticated','service_role','PUBLIC') order by 1,2,3,4;
select n.nspname as schema,c.relname as table,con.conname,pg_get_constraintdef(con.oid) as definition
from pg_constraint con join pg_class c on c.oid=con.conrelid join pg_namespace n on n.oid=c.relnamespace
where n.nspname in ('public','zaya_private') order by 1,2,3;
select schemaname,tablename,indexname,indexdef from pg_indexes where schemaname in ('public','zaya_private') order by 1,2,3;
select n.nspname as schema,p.proname,p.prosecdef as security_definer,p.proconfig,p.proacl::text as grants
from pg_proc p join pg_namespace n on n.oid=p.pronamespace
where n.nspname='zaya_private' or (n.nspname='public' and p.proname='current_admin_access') order by 1,2;
select event_object_schema,event_object_table,trigger_name,action_statement from information_schema.triggers
where event_object_schema in ('public','zaya_private') order by 1,2,3;
