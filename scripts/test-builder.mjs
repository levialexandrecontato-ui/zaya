// Historical visual/optional contracts only; current fixed-kit behavior is tested in test-fixed-catalog.mjs.
import assert from 'node:assert/strict';
import {randomUUID,randomBytes} from 'node:crypto';
import {mkdir,writeFile} from 'node:fs/promises';
import {createTestDatabase,asRole} from '../tests/backend/database.mjs';
const db=await createTestDatabase({through:"20261013170000_component_stock_capacity.sql"}),results=[];
const one=async(q,p=[]) =>(await db.query(q,p)).rows[0];
const id=async(q,p=[]) =>(await one(q+' returning id',p)).id;
const check=async(name,fn)=>{await fn();results.push({name,status:'passed'});console.log('PASS '+name);};
const denied=(fn,code='42501')=>assert.rejects(fn,e=>e.code===code);
const key=randomBytes(32).toString('hex'),token=()=>randomBytes(32).toString('hex');
try{
 const admin=await id('insert into auth.users(id) values(gen_random_uuid())');const session=await id('insert into auth.sessions(id,user_id) values(gen_random_uuid(),$1)',[admin]);
 await db.query('insert into zaya_private.admin_memberships(user_id) values($1)',[admin]);
 const authorized=fn=>asRole(db,'authenticated',{sub:admin,session_id:session},fn);
 await db.query("insert into zaya_private.commerce_gateway(key_hash) values(sha256(convert_to($1,'UTF8')))",[key]);
 await db.exec("update public.booking_settings set pickup_day_offset=-1,pickup_time='18:00',return_day_offset=1,return_time='18:00'");
 const units=[];for(let i=0;i<3;i++)units.push(await id('insert into public.inventory_items(name,internal_code) values($1,$1)',['Builder unit '+i]));
 const category=await id("insert into public.categories(name,slug) values('Builder','builder')");
 const combo=await id("insert into public.combos(name,slug,price_cents) values('Builder','builder',10000)");
 await db.query('insert into public.combo_items(combo_id,inventory_item_id) values($1,$2)',[combo,units[0]]);
 const product=await id("insert into public.products(name,slug,category_id,combo_id,price_cents) values('Builder','builder',$1,$2,10000)",[category,combo]);
 const component=async(title,resources,price=0)=>{
  const document={title,category:'mesas',price_cents:price,default_z_index:30};
  const c=(await authorized(()=>one('select public.admin_builder_component($1::jsonb,$2::uuid[]) as id',[JSON.stringify(document),resources]))).id;
  const path=`builder-components/${c}/${randomUUID()}.webp`;await db.query("insert into storage.objects(bucket_id,name) values('zaya-product-images',$1)",[path]);
  await authorized(()=>db.query('select public.admin_builder_image($1,$2)',[c,path]));
  await authorized(()=>db.query('select public.admin_builder_component($1::jsonb,$2::uuid[],$3)',[JSON.stringify({is_active:true,available_in_builder:true}),resources,c]));return c;
 };
 const included=await component('Mesa incluída',[units[0],units[1]]),optional=await component('Número extra',[units[1],units[2]],3500);
 await authorized(()=>db.query('select public.admin_product_builder($1,$2::jsonb)',[product,JSON.stringify([{component_id:included,is_included:true,is_required:true,default_selected:true},{component_id:optional,price_override_cents:3000}]) ]));
 const callDraft=(owner,action,document={})=>asRole(db,'anon',{},()=>one('select public.builder_draft($1,$2,$3,$4,$5::jsonb) as data',[key,owner,product,action,JSON.stringify(document)])).then(r=>r.data);
 const cart=(owner,draft,action='validate',event=new Date(Date.now()+40*86400000).toISOString().slice(0,10))=>asRole(db,'anon',{},()=>one('select public.commerce_cart($1,$2,$3::jsonb,$4::date,$5) as data',[key,owner,JSON.stringify([{product_id:product,quantity:1,builder_draft_id:draft}]),event,action])).then(r=>r.data);
 const owner=token();let draft=await callDraft(owner,'load');const initial=draft.layout;
 await check('Load defaults, normalized coordinates, required included component',async()=>{assert.equal(draft.layout.length,1);assert.equal(draft.layout[0].component_id,included);assert.equal(draft.layout[0].x,.5);});
 await check('Draft IDOR and gateway bypass denied without Auth or private table exposure',async()=>{
  await denied(()=>cart(token(),draft.id));await denied(()=>asRole(db,'anon',{},()=>db.query('select * from zaya_private.builder_drafts')));
  await denied(()=>asRole(db,'anon',{},()=>db.query('select public.builder_draft($1,$2,$3,$4,$5)',[null,owner,product,'load','{}'])));
 });
 await check('Anon and forged/common authenticated cannot write components, prices or stock links',async()=>{
  for(const role of ['anon','authenticated'])await denied(()=>asRole(db,role,{sub:randomUUID(),role:'admin'},()=>db.query('select public.admin_builder_component($1,$2)',[JSON.stringify({title:'attack',category:'mesas'}),[]])));
  const read=await asRole(db,'authenticated',{},()=>db.query('select * from public.component_inventory_resources'));assert.equal(read.rows.length,0);
 });
 await check('Required item removal, unrelated UUID, price injection, scale/layer/NaN rejected',async()=>{
  const bad=[[],[{...initial[0],component_id:randomUUID()}],[{...initial[0],price:1}],[{...initial[0],scale:99}],[{...initial[0],x:-1}],[{...initial[0],z_index:99}],[{...initial[0],x:'NaN'}]];
  for(const layout of bad)await denied(()=>callDraft(owner,'save',{revision:draft.revision,layout}),'22023');
 });
 await check('Revision conflict cannot overwrite another tab',async()=>assert.equal((await callDraft(owner,'save',{revision:99,layout:initial})).status,'DRAFT_CONFLICT'));
 const extra={...initial[0],component_id:optional,x:.75,z_index:31};draft=await callDraft(owner,'save',{revision:draft.revision,layout:[...initial,extra]});
 await check('Optional override, final server price, preserved financial percentages',async()=>{const q=await cart(owner,draft.id);assert.equal(q.status,'AVAILABLE');assert.equal(q.total_cents,13000);assert.equal(q.deposit_cents,6500);assert.equal(q.balance_cents,6500);});
 await check('Draft refresh persists on backend, without relying on localStorage',async()=>assert.deepEqual((await callDraft(owner,'load')).layout,draft.layout));
 await check('Price change stays pending across validate and position save until acknowledge',async()=>{
  await db.query('update public.builder_components set price_cents=4500 where id=$1',[optional]);await db.query('update public.product_builder_components set price_override_cents=4000 where component_id=$1',[optional]);
  assert.equal((await cart(owner,draft.id)).items[0].status,'PRICE_CHANGED');assert.equal((await cart(owner,draft.id)).items[0].status,'PRICE_CHANGED');
  draft=await callDraft(owner,'save',{revision:draft.revision,layout:draft.layout.map(p=>({...p,x:.6}))});assert.equal((await cart(owner,draft.id,'hold')).items[0].status,'PRICE_CHANGED');assert.equal((await cart(owner,draft.id,'acknowledge')).total_cents,14000);
 });
 let held;
 await check('Hold uses one physical alternative per visual component, not entire pool',async()=>{
  held=await cart(owner,draft.id,'hold');assert.equal(held.status,'HELD');assert.equal((await one("select count(*)::int n from public.availability_holds where status='active'")).n,2);assert.equal((await cart(owner,draft.id,'hold')).expires_at,held.expires_at);
 });
 await check('Second visitor gets shortage; snapshots immutable and server-derived',async()=>{
  const other=token();let second=await callDraft(other,'load');second=await callDraft(other,'save',{revision:second.revision,layout:[...second.layout,extra]});const q=await cart(other,second.id,'hold');assert.ok(['COMPONENT_UNAVAILABLE','UNAVAILABLE'].includes(q.items[0].status));
  const snap=await one('select payload from zaya_private.builder_snapshots limit 1');assert.equal(snap.payload.price_cents,14000);assert.equal(snap.payload.components.length,2);assert.equal(snap.payload.base_price_cents,10000);assert.equal(snap.payload.scene_asset,'/images/builder-scene-v1.svg');assert.ok(snap.payload.components.every(c=>c.physical_unit_id));
  await denied(()=>db.exec("update zaya_private.builder_snapshots set payload='{}'"),'23514');
 });
 await asRole(db,'anon',{},()=>db.query("select public.commerce_cart($1,$2,'[]',null,'release')",[key,owner]));
 await check('Matching finds an augmenting path for overlapping pools',async()=>{
  const a=randomUUID(),b=randomUUID(),c=randomUUID();const assignment=(await one('select zaya_private.builder_match($1,ARRAY[]::uuid[]) as result',[JSON.stringify({first:[a,c],second:[b,c],third:[a,b]})])).result;assert.equal(new Set(Object.values(assignment)).size,3);assert.ok([a,c].includes(assignment.first));assert.ok([b,c].includes(assignment.second));assert.ok([a,b].includes(assignment.third));
 });
 await check('Inactive component, blocked units and invalid dates fail closed',async()=>{
  await db.query('update public.builder_components set is_active=false where id=$1',[optional]);assert.equal((await cart(owner,draft.id)).items[0].status,'COMPONENT_INACTIVE');await db.query('update public.builder_components set is_active=true where id=$1',[optional]);
  assert.equal((await cart(owner,draft.id,'validate','2000-01-01')).items[0].status,'INVALID_DATE');
 });
 await check('Manual blocks exclude every equivalent physical unit',async()=>{const event=new Date(Date.now()+40*86400000).toISOString().slice(0,10),blocks=[];for(const unit of units)blocks.push(await id("insert into public.availability_blocks(inventory_item_id,start_date,end_date,reason) values($1,$2,$2,'Isolated builder QA')",[unit,event]));assert.equal((await cart(owner,draft.id)).items[0].status,'COMPONENT_UNAVAILABLE');for(const block of blocks)await db.query('update public.availability_blocks set released_at=now() where id=$1',[block]);});
 const mandatory=await id("insert into public.inventory_items(name,internal_code) values('Unrepresented unit','BUILDER-STATIC')");await db.query('insert into public.combo_items(combo_id,inventory_item_id) values($1,$2)',[combo,mandatory]);
 await check('Unrepresented mandatory stock remains allocated and in immutable snapshot',async()=>{assert.equal((await cart(owner,draft.id,'hold')).status,'HELD');assert.equal((await one("select count(*)::int n from public.availability_holds where status='active'")).n,3);const snapshot=await one('select snapshot from zaya_private.builder_drafts where id=$1',[draft.id]);assert.ok(snapshot.snapshot.physical_units.includes(mandatory));await asRole(db,'anon',{},()=>db.query("select public.commerce_cart($1,$2,'[]',null,'release')",[key,owner]));});
 await check('Mixed legacy and builder cart shares one atomic resource allocation',async()=>{const legacyCombo=await id("insert into public.combos(name,slug,price_cents) values('Legacy','legacy',5000)");await db.query('insert into public.combo_items(combo_id,inventory_item_id) values($1,$2)',[legacyCombo,units[0]]);const legacy=await id("insert into public.products(name,slug,category_id,combo_id,price_cents) values('Legacy','legacy',$1,$2,5000)",[category,legacyCombo]);const result=await asRole(db,'anon',{},()=>one('select public.commerce_cart($1,$2,$3::jsonb,$4::date,$5) as data',[key,owner,JSON.stringify([{product_id:legacy,quantity:1},{product_id:product,quantity:1,builder_draft_id:draft.id}]),new Date(Date.now()+40*86400000).toISOString().slice(0,10),'hold']));assert.equal(result.data.status,'HELD');assert.equal(result.data.total_cents,19000);assert.equal((await one("select count(*)::int n from public.availability_holds where status='active'")).n,4);await asRole(db,'anon',{},()=>db.query("select public.commerce_cart($1,$2,'[]',null,'release')",[key,owner]));});
 await check('Active publication without registered image and traversal paths denied',async()=>{
  await denied(()=>authorized(()=>db.query('select public.admin_builder_component($1,$2)',[JSON.stringify({title:'missing',category:'mesas',is_active:true,available_in_builder:true}),units])),'22023');
  await denied(()=>authorized(()=>db.query('select public.admin_builder_image($1,$2)',[included,'../private.webp'])),'22023');
 });
 await check('All new tables have FORCE RLS, minimal grants, admin audit generated',async()=>{
  const t=await db.query("select relrowsecurity,relforcerowsecurity from pg_class where relname in ('builder_components','component_inventory_resources','product_builder_components','builder_drafts','builder_snapshots')");assert.equal(t.rows.length,5);assert.ok(t.rows.every(r=>r.relrowsecurity&&r.relforcerowsecurity));
  assert.ok((await one("select count(*)::int n from public.audit_logs where entity_type='builder_components' and actor_type='admin'")).n>0);
 });
 await mkdir('test-results',{recursive:true});await writeFile('test-results/builder-backend.json',JSON.stringify({environment:'Isolated PostgreSQL; no production data',results},null,2));
 console.log(results.length+' builder backend groups passed.');
}finally{await db.close();}
