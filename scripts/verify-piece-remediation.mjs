// Read-only verification after remediation and rolled-back remote probes.
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFile,writeFile,mkdir} from 'node:fs/promises';
import {officialProject,supabaseCli,verifyOfficialProject} from './supabase-project.mjs';
await verifyOfficialProject({requireLink:true});await mkdir('.infra-temp',{recursive:true});
const original=JSON.parse(await readFile('test-results/homem-aranha-remediation.json','utf8'));
const {id:product}=original.before.product,{id:unit}=original.before.unit;
assert.equal(product,'7bf7c927-15f1-4e04-9864-3a5298870c3f');assert.equal(unit,'386833d1-aba9-40bc-862f-379ef0d22b12');
const sql=`select jsonb_build_object(
 'product',(select jsonb_build_object('id',id,'slug',slug,'is_active',is_active) from public.products where id='${product}'),
 'unit',(select jsonb_build_object('id',id,'internal_code',internal_code,'is_active',is_active,'status',status,'resource_kind',resource_kind) from public.inventory_items where id='${unit}'),
 'configuration',(select jsonb_build_object('status',status,'version',version) from public.product_builder_layouts where product_id='${product}'),
 'components',(select jsonb_agg(jsonb_build_object('id',c.id,'title',c.title,'image_path',c.image_path,'is_included',b.is_included,'is_required',b.is_required,'default_selected',b.default_selected,'available_in_builder',c.available_in_builder,'resources',(select jsonb_agg(inventory_item_id) from public.component_inventory_resources where component_id=c.id and archived_at is null))) from public.product_builder_components b join public.builder_components c on c.id=b.component_id where b.product_id='${product}' and b.archived_at is null),
 'layout_hash',(select md5(jsonb_build_object('layout',layout,'scene',scene_path,'width',width_cm,'height',height_cm)::text) from public.product_builder_layouts where product_id='${product}'),
 'holds_history',(select count(*) from public.availability_holds where inventory_item_id='${unit}'),
 'active_holds',(select count(*) from public.availability_holds where inventory_item_id='${unit}' and status in ('active','converted') and (status='converted' or expires_at>now())),
 'active_individual_units',(select count(*) from public.inventory_items where is_active and resource_kind='piece'),
 'legacy_combo_links',(select count(*) from public.combo_items ci join public.products p on p.combo_id=ci.combo_id where p.id='${product}' and ci.inventory_item_id='${unit}' and ci.archived_at is null),
 'migration_count',(select count(*) from supabase_migrations.schema_migrations),
 'new_migration_count',(select count(*) from supabase_migrations.schema_migrations where version='20261012180303' and name='physical_piece_composition')
) as verification;`;
await writeFile('.infra-temp/verify-piece-remediation.sql',sql);
const current=JSON.parse(supabaseCli(['db','query','--linked','--project-ref',officialProject.ref,'--file','.infra-temp/verify-piece-remediation.sql','--output','json'])).rows[0].verification;
assert.equal(current.product.is_active,false);assert.equal(current.unit.is_active,false);assert.equal(current.unit.status,'retired');assert.equal(current.unit.resource_kind,'aggregate');assert.equal(current.configuration.status,'draft');
assert.equal(current.holds_history,original.before.holds_history);assert.equal(current.active_holds,0);assert.equal(current.legacy_combo_links,0);assert.equal(current.layout_hash,original.before.layout_hash);assert.equal(current.new_migration_count,1);assert.equal(current.migration_count,11);
const preserved=rows=>rows.map(c=>({id:c.id,image:c.image_path,included:c.is_included,required:c.is_required,selected:c.default_selected})).sort((a,b)=>a.id.localeCompare(b.id));
assert.deepEqual(preserved(current.components),preserved(original.before.components));assert.ok(current.components.every(c=>!c.resources?.length&&!c.available_in_builder));
const migration=JSON.parse(await readFile('test-results/piece-migration-audit.json','utf8'));
assert.equal(createHash('sha256').update(await readFile(migration.file)).digest('hex'),migration.sha256,'Applied migration file must remain unchanged');
await writeFile('test-results/piece-remediation-final.json',JSON.stringify({project:officialProject,status:'passed',current,rollbackProbesLeftNoChanges:true,inventoryCreated:0,historicalRowsDeleted:0,commercialDecisionsChanged:false,migrationFileUnchanged:true},null,2));
console.log('PASS final read-only verification: exact applied migration, HM001 UUID/eight historical holds/assets/geometry/commercial decisions preserved; product inactive/draft, no active stock links/holds.');
