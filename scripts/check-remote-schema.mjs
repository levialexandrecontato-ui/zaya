import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import { createTestDatabase } from '../tests/backend/database.mjs';
import { officialProject, supabaseCli, verifyOfficialProject } from './supabase-project.mjs';

// Catalog metadata only: no customer data, Auth credentials or API keys queried.
const query = `select jsonb_build_object(
 'tables',(select jsonb_agg(x order by schema, name) from (select n.nspname as schema,c.relname as name,c.relrowsecurity as rls,c.relforcerowsecurity as force_rls from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname in ('public','zaya_private') and c.relkind='r') x),
 'columns',(select jsonb_agg(x order by schema,table_name,position) from (select n.nspname as schema,c.relname as table_name,a.attnum as position,a.attname as name,format_type(a.atttypid,a.atttypmod) as type,a.attnotnull as not_null,a.attgenerated as generated,pg_get_expr(d.adbin,d.adrelid) as expression from pg_attribute a join pg_class c on c.oid=a.attrelid join pg_namespace n on n.oid=c.relnamespace left join pg_attrdef d on d.adrelid=a.attrelid and d.adnum=a.attnum where n.nspname in ('public','zaya_private') and c.relkind='r' and a.attnum>0 and not a.attisdropped) x),
 'constraints',(select jsonb_agg(x order by schema,table_name,name) from (select n.nspname as schema,c.relname as table_name,con.conname as name,con.contype as type,pg_get_constraintdef(con.oid) as definition from pg_constraint con join pg_class c on c.oid=con.conrelid join pg_namespace n on n.oid=c.relnamespace where n.nspname in ('public','zaya_private') and con.contype <> 'n') x),
 'indexes',(select jsonb_agg(x order by schemaname,tablename,indexname) from (select schemaname,tablename,indexname,indexdef from pg_indexes where schemaname in ('public','zaya_private')) x),
 'triggers',(select jsonb_agg(x order by schema,table_name,name) from (select n.nspname as schema,c.relname as table_name,t.tgname as name,t.tgenabled as enabled,pg_get_triggerdef(t.oid) as definition from pg_trigger t join pg_class c on c.oid=t.tgrelid join pg_namespace n on n.oid=c.relnamespace where n.nspname in ('public','zaya_private') and not t.tgisinternal) x),
 'functions',(select jsonb_agg(x order by schema,name) from (select n.nspname as schema,p.proname as name,pg_get_function_identity_arguments(p.oid) as arguments,pg_get_function_result(p.oid) as result,p.prosecdef as definer,p.provolatile as volatility,p.proconfig as config,p.prosrc as body,l.lanname as language,has_function_privilege('anon',p.oid,'EXECUTE') as anon_execute,has_function_privilege('authenticated',p.oid,'EXECUTE') as authenticated_execute,has_function_privilege('service_role',p.oid,'EXECUTE') as service_execute from pg_proc p join pg_namespace n on n.oid=p.pronamespace join pg_language l on l.oid=p.prolang where n.nspname='zaya_private' or (n.nspname='public' and p.proname in ('current_admin_access','catalog_components','commerce_cart','admin_set_product_components','admin_save_product','admin_product_image','admin_product_photo','admin_builder_component','admin_builder_image','admin_product_builder','builder_selection','builder_draft','builder_ready','admin_product_demo','admin_composition_check','admin_product_composition','admin_notification_settings','meta_whatsapp_ingest','meta_notification_command','checkout_command','admin_checkout_exception'))) x),
 'enums',(select coalesce(jsonb_agg(x order by schema,name,position),'[]'::jsonb) from (select n.nspname as schema,t.typname as name,e.enumlabel as label,e.enumsortorder as position from pg_type t join pg_namespace n on n.oid=t.typnamespace join pg_enum e on e.enumtypid=t.oid where n.nspname in ('public','zaya_private')) x),
 'policies',(select jsonb_agg(x order by schemaname,tablename,policyname) from (select schemaname,tablename,policyname,roles,cmd,qual,with_check from pg_policies where schemaname in ('public','zaya_private') or (schemaname='storage' and policyname like 'zaya_product_images_%')) x),
 'grants',(select jsonb_agg(x order by table_schema,table_name,grantee,privilege_type) from (select table_schema,table_name,grantee,privilege_type from information_schema.role_table_grants where table_schema in ('public','zaya_private') and grantee in ('anon','authenticated','service_role','PUBLIC')) x),
 'settings',(select jsonb_agg(x) from (select singleton,deposit_percentage,balance_due_days,cancellation_days,nonpayment_refund_percentage_of_deposit,nonpayment_retention_percentage_of_deposit,customer_self_cancellation_enabled,business_timezone from public.booking_settings) x),
 'storage',(select jsonb_agg(x) from (select id,name,public,file_size_limit,allowed_mime_types from storage.buckets where id='zaya-product-images') x),
 'future_functions_public_execute',coalesce((select exists(select 1 from aclexplode(d.defaclacl) a where a.grantee=0 and a.privilege_type='EXECUTE') from pg_default_acl d where d.defaclnamespace=0 and d.defaclobjtype='f' and d.defaclrole=(select oid from pg_roles where rolname='postgres')),true)
) as catalog;`;

await verifyOfficialProject({requireLink:true});
await mkdir('.infra-temp',{recursive:true});
await mkdir('test-results',{recursive:true});
await writeFile('.infra-temp/remote-schema-query.sql',query);
const response = JSON.parse(supabaseCli(['db','query','--linked','--project-ref',officialProject.ref,'--file','.infra-temp/remote-schema-query.sql','--output','json']));
const remote = response.rows?.[0]?.catalog;
assert.ok(remote,'Remote catalog unavailable');
const baseline = process.argv.includes('--phase3a-baseline');
const phase3bBaseline = process.argv.includes('--phase3b-baseline');
const db = await createTestDatabase(baseline ? { through: '20261012180303_physical_piece_composition.sql' } : phase3bBaseline ? { through: '20261012202932_phase3a_admin_reservations_meta.sql' } : {});
try {
  const local = (await db.query(query)).rows[0].catalog;
  // PG18 represents NOT NULL in pg_constraint; PG17 uses pg_attribute. We compare
  // NOT NULL through the columns array and all other constraints separately.
  const normalize = value => typeof value==='string' ? value.replace(/\s+/g,' ').trim() : Array.isArray(value) ? value.map(normalize) : value && typeof value==='object' ? Object.fromEntries(Object.entries(value).map(([key,v])=>[key,normalize(v)])) : value;
  const comparisons = Object.keys(local).map(section=>{
    try { assert.deepEqual(normalize(remote[section]),normalize(local[section])); return {section,status:'passed'}; }
    catch { return {section,status:'failed'}; }
  });
  await writeFile(baseline ? 'test-results/phase3a-baseline-schema.json' : phase3bBaseline ? 'test-results/phase3b-baseline-schema.json' : 'test-results/remote-schema.json',JSON.stringify({project:officialProject,comparisons,remote,local},null,2));
  comparisons.forEach(result=>console.log(`${result.status.toUpperCase()} remote/local ${result.section}`));
  assert.ok(comparisons.every(result=>result.status==='passed'),'Remote/local schema mismatch; inspect catalog report, not customer data');
  assert.equal(remote.tables.filter(t=>t.schema==='public').length,24);
  assert.ok(remote.tables.every(t=>t.rls && t.force_rls));
  assert.equal(remote.future_functions_public_execute,false);
  console.log(`Remote schema verified: 24 public tables, ${remote.constraints.length} constraints (NOT NULL compared separately), ${remote.indexes.length} indexes, ${remote.triggers.length} triggers, ${remote.functions.length} functions, ${remote.policies.length} policies including Storage.`);
} finally { await db.close(); }
