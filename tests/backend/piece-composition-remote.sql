-- Publication and physical mutation cases belong in local PGlite fixtures.
begin read only;
select jsonb_build_object(
 'read_only',current_setting('transaction_read_only')='on',
 'force_rls',not exists(select 1 from pg_class c join pg_namespace ns on ns.oid=c.relnamespace where ns.nspname='public' and c.relname in ('products','inventory_items','combo_items','builder_components','component_inventory_resources','product_builder_components','product_builder_layouts') and (not c.relrowsecurity or not c.relforcerowsecurity)),
 'inactive_product',exists(select 1 from public.products where id='7bf7c927-15f1-4e04-9864-3a5298870c3f' and not is_active),
 'retired_hm001',exists(select 1 from public.inventory_items where id='386833d1-aba9-40bc-862f-379ef0d22b12' and internal_code='HM001' and not is_active and status='retired' and resource_kind='aggregate'),
 'minimal_grants',not has_function_privilege('anon','public.admin_composition_check(uuid)','EXECUTE') and not has_function_privilege('anon','public.admin_product_composition(uuid,jsonb,boolean)','EXECUTE') and not has_function_privilege('authenticated','zaya_private.product_inventory_issues(uuid)','EXECUTE'),
 'physical_guards',exists(select 1 from pg_trigger where tgname='physical_composition_guard' and not tgisinternal and tgenabled='O') and exists(select 1 from pg_trigger where tgname='aggregate_identity' and not tgisinternal and tgenabled='O'),
 'audit_trigger',exists(select 1 from pg_trigger where tgrelid='public.builder_components'::regclass and tgname='audit_changes' and tgenabled='O'),
 'layout_status',(select status from public.product_builder_layouts where product_id='7bf7c927-15f1-4e04-9864-3a5298870c3f'),
 'composition_count',(select count(*) from public.product_builder_components where product_id='7bf7c927-15f1-4e04-9864-3a5298870c3f' and archived_at is null)
) as report;
rollback;
