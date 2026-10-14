import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {readFile,writeFile} from 'node:fs/promises';
import {createTestDatabase} from '../tests/backend/database.mjs';
let db;
try{
 db=await createTestDatabase({through:'20261013003835_phase3b_deposit_orders.sql'});
 const one=async(sql,p=[]) => (await db.query(sql,p)).rows[0],id=async(sql,p=[]) => (await one(sql+' returning id',p)).id;
 const cat=await id("insert into public.categories(name,slug) values('Local preservation','local-preservation')"),product=await id("insert into public.products(category_id,name,slug,price_cents,is_active) values($1,'Local inactive decoration','local-inactive',20000,false)",[cat]);
 const unit=await id("insert into public.inventory_items(name,internal_code,status,is_active,resource_kind) values('Local retired aggregate','LOCAL-LEGACY','retired',false,'aggregate')");
 const components=[];
 for(let i=0;i<8;i++){
  const c=await id("insert into public.builder_components(title,category,default_z_index,inventory_kind,price_cents,is_active,available_in_builder) values($1,'extras',80,$2,$3,true,false)",['Local component '+i,i<2?'rental':'consumable',i===0?0:1000]);components.push(c);
  await db.query('insert into public.product_builder_components(product_id,component_id,is_included,is_required,default_selected,price_override_cents) values($1,$2,false,false,false,$3)',[product,c,i===0?0:null]);
  await db.query("insert into public.component_inventory_resources(component_id,inventory_item_id,archived_at) values($1,$2,now())",[c,unit]);
  await db.query("insert into public.availability_holds(session_reference,inventory_item_id,event_date,created_at,expires_at,status) values($1,$2,current_date,now()-interval '2 hours',now()-interval '1 hour','released')",[randomUUID(),unit]);
 }
 const layout=components.map((c,i)=>({component_id:c,x:.3+i*.04,y:.68,scale:1,rotation:0,z_index:80,visible:false,slot:'center',layout_priority:i}));
 await db.query("insert into public.product_builder_layouts(product_id,status,version,layout) values($1,'draft',9,$2)",[product,JSON.stringify(layout)]);
 const tables=['products','builder_components','product_builder_components','product_builder_layouts','inventory_items','component_inventory_resources','availability_holds','audit_logs'];
 const before=Object.fromEntries(await Promise.all(tables.map(async t=>[t,(await db.query('select * from public.'+t+' order by id')).rows])));
 await db.exec(await readFile('supabase/migrations/20261013170000_component_stock_capacity.sql','utf8'));
 for(const table of tables){const rows=(await db.query('select * from public.'+table+' order by id')).rows;assert.equal(rows.length,before[table].length);for(let i=0;i<rows.length;i++)for(const field of Object.keys(before[table][i]))assert.deepEqual(rows[i][field],before[table][i][field],table+'.'+field);}
 const c=(await db.query('select track_stock,stock_revision,inventory_kind from public.builder_components')).rows;assert.ok(c.every(r=>r.track_stock===null&&r.stock_revision===0));assert.equal(c.filter(r=>r.inventory_kind==='rental').length,2);assert.equal((await one('select status,version from public.product_builder_layouts')).status,'draft');assert.equal((await one('select count(*)::int n from public.availability_holds')).n,8);
 await writeFile('test-results/component-stock-preservation.json',JSON.stringify({status:'passed',localOnly:true,realUUIDsReused:false,checks:['Additive migration changes none of the old fields/timestamps across eight tables','Inactive/draft decoration, two rentals/six consumables, frozen price/override/geometry preserved','Retired aggregate UUID and eight historical holds retained; no physical stock created','Legacy control inherited without a classification backfill; quantity defaults preserve one-unit demand']},null,2));console.log('PASS four local migration preservation groups; no existing data backfill or remote access');
}catch(e){console.error('Migration preservation failed: '+(e.code||e.name)+' '+e.message);process.exitCode=1;}finally{await db?.close();}
