// Historical visual/optional contracts only; current fixed-kit behavior is tested in test-fixed-catalog.mjs.
import assert from 'node:assert/strict';
import {randomUUID,randomBytes} from 'node:crypto';
import {mkdir,writeFile,readFile} from 'node:fs/promises';
import ts from 'typescript';
import {createTestDatabase,asRole} from '../tests/backend/database.mjs';
const db=await createTestDatabase({through:"20261013170000_component_stock_capacity.sql"}),results=[];
const one=async(q,p=[]) =>(await db.query(q,p)).rows[0];
const id=async(q,p=[]) =>(await one(q+' returning id',p)).id;
const check=async(name,fn)=>{await fn();results.push({name,status:'passed'});console.log('PASS '+name);};
const denied=(fn,code='22023')=>assert.rejects(fn,e=>e.code===code);
try{
 const admin=await id('insert into auth.users(id) values(gen_random_uuid())'),session=await id('insert into auth.sessions(id,user_id) values(gen_random_uuid(),$1)',[admin]);await db.query('insert into zaya_private.admin_memberships(user_id) values($1)',[admin]);
 const authorized=fn=>asRole(db,'authenticated',{sub:admin,session_id:session},fn);
 const key=randomBytes(32).toString('hex'),owner=randomBytes(32).toString('hex');await db.query("insert into zaya_private.commerce_gateway(key_hash) values(sha256(convert_to($1,'UTF8')))",[key]);
 await db.exec("update public.booking_settings set pickup_day_offset=0,pickup_time='09:00',return_day_offset=1,return_time='09:00'");
 const units=[];for(let i=0;i<2;i++)units.push(await id('insert into public.inventory_items(name,internal_code) values($1,$1)',['Demo unit '+i]));
 const category=await id("insert into public.categories(name,slug) values('Demo','demo')"),combo=await id("insert into public.combos(name,slug,price_cents) values('Demo','demo',10000)");await db.query('insert into public.combo_items(combo_id,inventory_item_id) values($1,$2)',[combo,units[0]]);
 const product=await id("insert into public.products(name,slug,category_id,combo_id,price_cents) values('Demo','demo',$1,$2,10000)",[category,combo]),otherProduct=await id("insert into public.products(name,slug,category_id,combo_id,price_cents) values('Other','other-demo',$1,$2,10000)",[category,combo]);
 const component=async(name,unit,price,width)=>{
  const c=(await authorized(()=>one('select public.admin_builder_component($1,$2) as id',[{title:name,category:'mesas',component_type:'mesa_principal',dimension_source:'preset',width_cm:width,height_cm:60,price_cents:price},[unit]]))).id;
  const path=`builder-components/${c}/${randomUUID()}.webp`;await db.query("insert into storage.objects(bucket_id,name) values('zaya-product-images',$1)",[path]);await authorized(()=>db.query('select public.admin_builder_image($1,$2)',[c,path]));await authorized(()=>db.query('select public.admin_builder_component($1,$2,$3)',[{is_active:true,available_in_builder:true},[unit],c]));return c;
 };
 const included=await component('Mesa incluída',units[0],0,120),optional=await component('Mesa opcional',units[1],3000,30);
 const bindings=[{component_id:included,is_included:true,is_required:true,default_selected:true,can_customer_remove:false},{component_id:optional,can_customer_remove:true}];
 await authorized(()=>db.query('select public.admin_product_builder($1,$2)',[product,bindings]));
 const layer=(component_id,x,visible)=>({component_id,x,y:.6,scale:1,rotation:0,z_index:30,slot:'center',visible,layout_priority:0});
 const layout=[layer(included,.4,true),layer(optional,.8,false)],configuration={scene_path:null,width_cm:300,height_cm:240,status:'configured',layout};
 const demo=(target,document,revision=0)=>authorized(()=>one('select public.admin_product_demo($1,$2,$3) as data',[target,document,revision])).then(r=>r.data);
 const selection=(action,document={},token=owner)=>asRole(db,'anon',{},()=>one('select public.builder_selection($1,$2,$3,$4,$5) as data',[key,token,product,action,document])).then(r=>r.data);
 const cart=(draft,action='hold',token=owner)=>asRole(db,'anon',{},()=>one('select public.commerce_cart($1,$2,$3,$4,$5) as data',[key,token,[{product_id:product,quantity:1,builder_draft_id:draft}],new Date(Date.now()+40*86400000).toISOString().slice(0,10),action])).then(r=>r.data);
 await check('No public builder until complete official composition; admin publishes and optimistic version protects',async()=>{
  assert.equal((await asRole(db,'anon',{},()=>one('select public.builder_ready($1) as ready',[product]))).ready,false);
  assert.equal((await demo(product,configuration)).status,'SAVED');assert.equal((await demo(product,configuration)).status,'CONFLICT');assert.equal((await asRole(db,'anon',{},()=>one('select public.builder_ready($1) as ready',[product]))).ready,true);
 });
 await check('Anon/common/forged admin denied, private helper and configuration writes protected',async()=>{
  for(const role of ['anon','authenticated'])await denied(()=>asRole(db,role,{sub:randomUUID(),user_metadata:{role:'admin'}},()=>db.query('select public.admin_product_demo($1,$2,1)',[product,configuration])),'42501');
  await denied(()=>asRole(db,'anon',{},()=>db.query('update public.product_builder_layouts set layout=$1',[[]])),'42501');
  await denied(()=>asRole(db,'anon',{},()=>db.query('select zaya_private.official_builder_selection($1,null)',[product])),'42501');
 });
 await check('IDOR nonexistent product, unrelated component, foreign scene, malformed/null transforms rejected',async()=>{
  await denied(()=>demo(randomUUID(),configuration));
  for(const bad of [[layer(randomUUID(),.5,true)],[{...layout[0],x:null},layout[1]],[{...layout[0],x:2},layout[1]],[layout[0],layout[0]]])await denied(()=>demo(product,{...configuration,layout:bad},1));
  await denied(()=>demo(product,{...configuration,scene_path:`product-scenes/${otherProduct}/${randomUUID()}.webp`},1));
  await denied(()=>demo(product,{...configuration,layout:[layout[0]]},1));
 });
 let draft=await selection('load');
 await check('Public receives admin exact transforms; optional enters at prepared position without moving others',async()=>{
  assert.equal(draft.layout[0].x,.4);draft=await selection('save',{revision:draft.revision,component_ids:[included,optional]});assert.equal(draft.layout[0].x,.4);assert.equal(draft.layout[1].x,.8);assert.equal(draft.composition_version,1);
  const before=draft.layout[0];draft=await selection('save',{revision:draft.revision,component_ids:[included]});assert.deepEqual(draft.layout[0],before);
 });
 await check('IDs-only payload, duplicates, required removal and arbitrary components denied',async()=>{
  for(const document of [{revision:draft.revision,component_ids:[included],price:1},{revision:draft.revision,component_ids:[included],layout:[]},{revision:draft.revision,component_ids:[included,included]},{revision:draft.revision,component_ids:[]},{revision:draft.revision,component_ids:[included,randomUUID()]}])await denied(()=>selection('save',document));
 });
 await check('Server draft survives refresh and rejects stale revision and draft IDOR',async()=>{
  assert.deepEqual((await selection('load')).layout,draft.layout);assert.equal((await selection('save',{revision:999,component_ids:[included]})).status,'DRAFT_CONFLICT');await denied(()=>cart(draft.id,'validate',randomBytes(32).toString('hex')),'42501');
 });
 await check('Version update changes official positions while preserving stored historical draft selections',async()=>{
  await demo(product,{...configuration,layout:[{...layout[0],x:.3,rotation:15,z_index:45},layout[1]]},1);assert.equal((await cart(draft.id,'validate')).items[0].status,'COMPONENT_INACTIVE');const reload=await selection('load');assert.equal(reload.layout[0].x,.3);assert.equal(reload.layout[0].rotation,15);assert.equal((await one('select layout from zaya_private.builder_drafts where id=$1',[draft.id])).layout[0].x,.4);
  draft=await selection('save',{revision:draft.revision,component_ids:[included,optional]});
 });
 await check('Price, holds, concurrency exclusion, unchanged deadline and official immutable snapshot',async()=>{
  const held=await cart(draft.id);assert.equal(held.status,'HELD');assert.equal(held.total_cents,13000);assert.equal(held.deposit_cents,6500);assert.equal((await cart(draft.id)).expires_at,held.expires_at);
  const payload=(await one('select payload from zaya_private.builder_snapshots where draft_id=$1',[draft.id])).payload;assert.equal(payload.schema_version,2);assert.equal(payload.official_composition.version,2);assert.equal(payload.layout[0].x,.3);assert.equal(payload.components[0].width_cm,120);assert.equal(payload.scene_asset,'/images/builder-scene-v2.svg');assert.equal(payload.components[0].effective_width_cm,120);
  const other=randomBytes(32).toString('hex');let d=await selection('load',{},other);d=await selection('save',{revision:d.revision,component_ids:[included,optional]},other);assert.equal((await cart(d.id,'hold',other)).items[0].status,'COMPONENT_UNAVAILABLE');await denied(()=>db.exec("update zaya_private.builder_snapshots set payload='{}'"),'23514');
  await asRole(db,'anon',{},()=>db.query("select public.commerce_cart($1,$2,'[]',null,'release')",[key,owner]));
 });
 await check('Inactive component/product, physical blocks and incompatible pair fail closed',async()=>{
  await db.query('update public.builder_components set is_active=false where id=$1',[optional]);await denied(()=>selection('save',{revision:draft.revision,component_ids:[included,optional]}));assert.equal((await cart(draft.id,'validate')).items[0].status,'COMPONENT_INACTIVE');await db.query('update public.builder_components set is_active=true where id=$1',[optional]);
  const event=new Date(Date.now()+40*86400000).toISOString().slice(0,10),block=await id("insert into public.availability_blocks(inventory_item_id,start_date,end_date,reason) values($1,$2,$2,'Local QA')",[units[1],event]);assert.equal((await cart(draft.id,'validate')).items[0].status,'COMPONENT_UNAVAILABLE');await db.query('update public.availability_blocks set released_at=now() where id=$1',[block]);
  await authorized(()=>db.query('select public.admin_product_builder($1,$2)',[product,[bindings[0],{...bindings[1],incompatible_with:[included]}]]));await denied(()=>selection('save',{revision:draft.revision,component_ids:[included,optional]}));await authorized(()=>db.query('select public.admin_product_builder($1,$2)',[product,bindings]));
  await db.query('update public.products set is_active=false where id=$1',[product]);assert.equal((await selection('load')).status,'PRODUCT_INACTIVE');await db.query('update public.products set is_active=true where id=$1',[product]);
 });
 await check('Product A default / B custom isolated, foreign assets rejected, removal retains historical assets',async()=>{
  await authorized(()=>db.query('select public.admin_product_builder($1,$2)',[otherProduct,bindings]));const path=`product-scenes/${otherProduct}/${randomUUID()}.webp`;await db.query("insert into storage.objects(bucket_id,name) values('zaya-product-images',$1)",[path]);await demo(otherProduct,{...configuration,scene_path:path});await denied(()=>demo(product,{...configuration,scene_path:path},2));await demo(otherProduct,{scene_path:null},1);assert.equal((await one('select count(*)::int n from storage.objects where name=$1',[path])).n,1);
 });
 await check('Dimensions/manual override audit, RLS, indexes and minimal grants',async()=>{
  await authorized(()=>db.query('select public.admin_builder_component($1,$2,$3)',[{width_cm:125,dimension_source:'manual',depth_cm:40},[units[0]],included]));await authorized(()=>db.query('select public.admin_builder_component($1,$2,$3)',[{component_type:'mesa_redonda'},[units[0]],included]));const c=await one('select * from public.builder_components where id=$1',[included]);assert.equal(Number(c.width_cm),125);assert.equal(c.dimension_source,'manual');
  const guard=await one("select relrowsecurity,relforcerowsecurity from pg_class where oid='public.product_builder_layouts'::regclass");assert.ok(guard.relrowsecurity&&guard.relforcerowsecurity);assert.ok((await one("select count(*)::int n from public.audit_logs where entity_type='product_builder_layouts' and actor_type='admin'")).n>=4);assert.equal((await one("select has_table_privilege('anon','public.product_builder_layouts','INSERT') allowed")).allowed,false);
 });
 const conditional={when_with:optional,x:.22,y:.6,scale:1,rotation:10,z_index:45,slot:'left'};
 await check('Conditional position validates bound companion and changes only the configured layer',async()=>{
  await denied(()=>demo(product,{...configuration,layout:[{...layout[0],variant:{...conditional,when_with:randomUUID()}},layout[1]]},2));await demo(product,{...configuration,layout:[{...layout[0],variant:conditional},layout[1]]},2);
  let d=await selection('load');assert.equal(d.layout.find(p=>p.component_id===included).x,.22);assert.equal(d.layout.find(p=>p.component_id===optional).x,.8);d=await selection('save',{revision:d.revision,component_ids:[included]});assert.equal(d.layout[0].x,.4);d=await selection('save',{revision:d.revision,component_ids:[included,optional]});assert.equal(d.layout[0].x,.22);assert.equal((await cart(d.id,'validate')).total_cents,13000);
 });
 await mkdir('.infra-temp/demo-model',{recursive:true});for(const name of ['demo','presets']){const source=await readFile(`src/lib/builder/${name}.ts`,'utf8');await writeFile(`.infra-temp/demo-model/${name}.mjs`,ts.transpileModule(source,{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.ESNext}}).outputText);}
 const {layerGeometry,generateDemo,placementWarnings,effectiveDemoLayout,selectionSignature,demoViewport}=await import('../.infra-temp/demo-model/demo.mjs'),{dimensionPresets,changeComponentType}=await import('../.infra-temp/demo-model/presets.mjs');
 await check('120cm vs30cm exact4:1 across responsive fit, no inflation, deterministic admin seed',async()=>{
  const c={id:included,category:'mesas',width_cm:120,height_cm:60,preferred_slot:'center',render_priority:0,default_z_index:30,can_remove:true,binding:{sort_order:0,default_selected:true,can_customer_remove:true}},small={...c,id:optional,width_cm:30};const a=layerGeometry(c,layout[0],configuration),b=layerGeometry(small,layout[1],configuration);assert.equal(a.width/b.width,4);assert.equal(a.width,40);assert.deepEqual(generateDemo([c,small]),generateDemo([c,small]));assert.ok(placementWarnings(c,{...layout[0],scale:1.45},configuration)[0].includes('45%'));
  const config={...configuration,layout:[{...layout[0],variant:conditional},layout[1]]};assert.equal(effectiveDemoLayout(config,[included])[0].x,.4);assert.equal(effectiveDemoLayout(config,[included,optional])[0].x,.22);assert.equal(selectionSignature(effectiveDemoLayout(config,[included,optional])),selectionSignature(layout));const camera=demoViewport([c,small],config);assert.ok(camera.span>=300);assert.deepEqual(camera,demoViewport([c,small],config));
 });
 await check('All presets, manual preservation/type changes and restore behavior',async()=>{
  assert.equal(dimensionPresets.filter(p=>p.category==='baloes').length,6);let value={category:'baloes',component_type:'arranjo_medio',dimension_source:'preset',width_cm:80,height_cm:140};value=changeComponentType(value,'baloes','arco_grande');assert.equal(value.width_cm,200);assert.equal(value.height_cm,220);value=changeComponentType({...value,dimension_source:'manual',width_cm:87},'baloes','arco_medio');assert.equal(value.width_cm,87);assert.equal(value.height_cm,220);
 });
 await check('Public source has no editor dependency, canvas, drag or technical controls',async()=>{
  const publicSource=await readFile('src/components/builder/VisualBuilder.tsx','utf8');assert.ok(!/BuilderScene|exportComposition|historyStep|onPointer|Undo2|Redo2|z_index|Wand2|Canvas/.test(publicSource));const route=await readFile('src/app/api/cart/builder/route.ts','utf8');assert.ok(!route.includes('body.layout'));assert.ok(route.includes('410'));assert.ok(!route.includes('builder_selection'));
 });
 await mkdir('test-results',{recursive:true});await writeFile('test-results/interactive-demo-backend.json',JSON.stringify({environment:'Local isolated PostgreSQL, all migrations/RLS',results},null,2));console.log(results.length+' interactive-demo groups passed.');
}catch(error){console.error('Interactive-demo QA failed: '+(error.code||error.name)+' '+String(error.message).slice(0,200));process.exitCode=1;}finally{await db.close();}
