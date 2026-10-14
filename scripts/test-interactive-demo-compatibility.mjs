// Historical visual/optional contracts only; current fixed-kit behavior is tested in test-fixed-catalog.mjs.
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {randomUUID,randomBytes} from 'node:crypto';
import {createTestDatabase} from '../tests/backend/database.mjs';
const db=await createTestDatabase({through:'20261012014403_phase25_visual_builder.sql'});
const id=async(sql,args=[]) =>(await db.query(sql+' returning id',args)).rows[0].id;
try{
 const category=await id("insert into public.categories(name,slug) values('Compatibility','compatibility')"),product=await id("insert into public.products(name,slug,category_id,price_cents) values('Compatibility','compatibility',$1,10000)",[category]);
 const component=await id("insert into public.builder_components(title,category,default_x,default_y,default_scale,default_z_index) values('Retained component','mesas',.65,.6,1.1,30)");const path=`builder-components/${component}/${randomUUID()}.webp`;await db.query("insert into storage.objects(bucket_id,name) values('zaya-product-images',$1)",[path]);await db.query('update public.builder_components set image_path=$2,is_active=true,available_in_builder=true where id=$1',[component,path]);await db.query('insert into public.product_builder_components(product_id,component_id,is_included,default_selected) values($1,$2,true,true)',[product,component]);
 const key=randomBytes(32).toString('hex'),token=randomBytes(32).toString('hex');await db.query("insert into zaya_private.commerce_gateway(key_hash) values(sha256(convert_to($1,'UTF8')))",[key]);const draft=(await db.query("select public.builder_draft($1,$2,$3,'load') data",[key,token,product])).rows[0].data;
 const payload={schema_version:1,scene_asset:'/images/builder-scene-v1.svg',layout:draft.layout};await db.query("insert into zaya_private.builder_snapshots(draft_id,revision,snapshot_hash,payload) values($1,0,sha256(convert_to($2::jsonb::text,'UTF8')),$2)",[draft.id,payload]);
 await db.exec(await readFile('supabase/migrations/20261012080905_interactive_product_demo.sql','utf8'));
 const config=(await db.query('select * from public.product_builder_layouts where product_id=$1',[product])).rows[0];assert.equal(Number(config.width_cm),600);assert.equal(config.status,'configured');assert.equal(config.layout[0].x,.65);assert.equal(config.layout[0].scale,1.1);
 assert.deepEqual((await db.query('select layout from zaya_private.builder_drafts where id=$1',[draft.id])).rows[0].layout,draft.layout);assert.deepEqual((await db.query('select payload from zaya_private.builder_snapshots where draft_id=$1',[draft.id])).rows[0].payload,payload);assert.equal((await db.query('select dimension_source from public.builder_components where id=$1',[component])).rows[0].dimension_source,'manual');
 console.log('PASS Existing defaults imported with legacy physical area, drafts/snapshots/assets unchanged.');
}catch(error){console.error('Compatibility QA failed: '+error.code+' '+error.message);process.exitCode=1;}finally{await db.close();}
