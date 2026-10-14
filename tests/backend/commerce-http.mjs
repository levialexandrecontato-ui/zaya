import { readFile } from 'node:fs/promises';
import { asRole } from './database.mjs';

// Local HTTP protocol fixture. SQL identifiers come only from this fixed allowlist
// and database metadata. All values are bound; production RLS executes unchanged.
const tables=new Set(['categories','products','product_images','product_addons','inventory_items','combos','combo_items','availability_blocks','availability_holds','bookings','booking_items','booking_settings','audit_logs','builder_components','component_inventory_resources','product_builder_components','product_builder_layouts','profiles','customer_addresses','payments','booking_status_history','notification_logs']);
export function commerceHttp(db,serialize,diagnostics=[]) {
  const uploads=new Map();
  return async function handle(request,response,url,claims) {
    if(!url.pathname.startsWith('/rest/v1/') && !url.pathname.startsWith('/storage/v1/')) return false;
    const send=(status,data)=>{response.statusCode=status;response.end(JSON.stringify(data));};
    const role=claims?'authenticated':'anon';
    const query=(sql,values=[])=>serialize(()=>asRole(db,role,claims||{},()=>db.query(sql,values)));
    const object=url.pathname.match(/^\/storage\/v1\/object\/zaya-product-images\/(.+)$/);
    if(object && request.method==='POST') {
      const chunks=[];for await(const chunk of request) chunks.push(chunk);
      try {const name=decodeURIComponent(object[1]);const row=(await query("insert into storage.objects(bucket_id,name) values('zaya-product-images',$1) returning id",[name])).rows[0];uploads.set(name,{bytes:Buffer.concat(chunks),mime:request.headers['content-type']});send(200,{Id:row.id,Key:'zaya-product-images/'+name});}
      catch {send(403,{message:'Fixture storage denied'});}return true;
    }
    let body;
    if(request.method!=='GET') {let raw='';for await(const chunk of request) raw+=chunk;try{body=JSON.parse(raw||'{}');}catch{body={};}}
    try {
      if(url.pathname.startsWith('/storage/v1/object/public/zaya-product-images/')) {
        response.setHeader('Access-Control-Allow-Origin','*');
        const path=decodeURIComponent(url.pathname.split('/public/zaya-product-images/')[1]);
        const stored=uploads.get(path);response.setHeader('Content-Type',stored?.mime || 'image/webp');response.end(stored?.bytes || await readFile('public/images/marie.webp'));return true;
      }
      const rpc=url.pathname.split('/rest/v1/rpc/')[1];
      if(rpc) {
        const operations={
          current_admin_access:['select public.current_admin_access() as value',[]],
          admin_component_stock_levels:['select public.admin_component_stock_levels() as value',[]],
          admin_component_details:['select public.admin_component_details($1::jsonb,$2::uuid) as value',[JSON.stringify(body.p_document),body.p_id||null]],
          admin_component_save:['select public.admin_component_save($1::jsonb,$2::numeric,$3::boolean,$4::integer,$5::uuid) as value',[JSON.stringify(body.p_document),body.p_quantity,body.p_controlled,body.p_revision,body.p_id||null]],
          admin_component_stock:['select public.admin_component_stock($1::uuid,$2::numeric,$3::boolean,$4::integer) as value',[body.p_component,body.p_quantity,body.p_controlled,body.p_revision]],
          admin_notification_settings:['select public.admin_notification_settings($1,$2,$3) as value',[body.p_enabled,body.p_phone_1??null,body.p_phone_2??null]],
          meta_whatsapp_ingest:['select public.meta_whatsapp_ingest($1,$2::jsonb) as value',[body.p_key,JSON.stringify(body.p_events)]],
          meta_notification_command:['select public.meta_notification_command($1,$2,$3::jsonb) as value',[body.p_key,body.p_action,JSON.stringify(body.p_document)]],
          catalog_components:['select public.catalog_components($1::uuid) as value',[body.p_product]],
          commerce_cart:['select public.commerce_cart($1,$2,$3::jsonb,$4::date,$5) as value',[body.p_gateway_key,body.p_cart_token,JSON.stringify(body.p_items),body.p_event_date||null,body.p_action]],
          checkout_command:['select public.checkout_command($1,$2,$3,$4::jsonb) as value',[body.p_key,body.p_token,body.p_action,JSON.stringify(body.p_document)]],
          admin_checkout_exception:['select public.admin_checkout_exception($1) as value',[body.p_code]],
          builder_selection:['select public.builder_selection($1,$2,$3,$4,$5::jsonb) as value',[body.p_key,body.p_token,body.p_product,body.p_action,JSON.stringify(body.p_document||{})]],
          admin_product_demo:['select public.admin_product_demo($1,$2::jsonb,$3) as value',[body.p_product,JSON.stringify(body.p_document),body.p_revision||0]],
          admin_composition_check:['select public.admin_composition_check($1) as value',[body.p_product]],
          admin_product_composition:['select public.admin_product_composition($1,$2::jsonb,$3) as value',[body.p_product,JSON.stringify(body.p_document),body.p_draft||false]],
          builder_draft:['select public.builder_draft($1,$2,$3,$4,$5::jsonb) as value',[body.p_key,body.p_token,body.p_product,body.p_action,JSON.stringify(body.p_document||{})]],
          builder_ready:['select public.builder_ready($1) as value',[body.p_product]],
          admin_builder_component:['select public.admin_builder_component($1::jsonb,$2::uuid[],$3::uuid) as value',[JSON.stringify(body.p_document),body.p_resources,body.p_id||null]],
          admin_builder_image:['select public.admin_builder_image($1,$2) as value',[body.p_component,body.p_path]],
          admin_product_builder:['select public.admin_product_builder($1,$2::jsonb) as value',[body.p_product,JSON.stringify(body.p_bindings)]],
          admin_save_product:['select public.admin_save_product($1::jsonb,$2::uuid[],$3::uuid) as value',[JSON.stringify(body.p_document),body.p_resources,body.p_product||null]],
          admin_product_image:['select public.admin_product_image($1::uuid,$2) as value',[body.p_image,body.p_action]],
          admin_product_photo:['select public.admin_product_photo($1::uuid,$2,$3::uuid,$4::jsonb) as value',[body.p_product,body.p_action,body.p_image||null,JSON.stringify(body.p_document||{})]],
        };
        if(!operations[rpc]) {send(404,{message:'Fixture RPC unavailable'});return true;}
        const [sql,values]=operations[rpc];const result=await query(sql,values);send(200,result.rows[0].value);return true;
      }
      const table=url.pathname.split('/rest/v1/')[1];
      if(!tables.has(table)) {send(404,{message:'Fixture endpoint unavailable'});return true;}
      const columnMetadata=(await serialize(()=>db.query('select column_name,data_type from information_schema.columns where table_schema=\'public\' and table_name=$1',[table]))).rows;
      const columns=new Set(columnMetadata.map(r=>r.column_name));
      const values=[],where=[];
      const identifier=column=>{if(!columns.has(column)) throw new Error('Fixture column unavailable');return '"'+column+'"';};
      for(const [column,expression] of url.searchParams) {
        if(!columns.has(column)) continue;
        const dot=expression.indexOf('.'),op=expression.slice(0,dot),value=expression.slice(dot+1);
        if(op==='is' && value==='null') where.push(`${identifier(column)} is null`);
        else if(op==='in' && /^\([a-zA-Z0-9_,\-]+\)$/.test(value)) {const list=value.slice(1,-1).split(',');const bound=list.map(v=>{values.push(v);return '$'+values.length;});where.push(`${identifier(column)} in (${bound.join(',')})`);}
        else if(['eq','gt','gte','lt','lte'].includes(op)) {values.push(value);where.push(`${identifier(column)} ${({eq:'=',gt:'>',gte:'>=',lt:'<',lte:'<='})[op]} $${values.length}`);}
      }
      if(table==='availability_holds' && url.searchParams.has('or')) where.push("(status='converted' or (status='active' and expires_at>now()))");
      const filter=where.length?' where '+where.join(' and '):'';
      const single=(request.headers.accept||'').includes('vnd.pgrst.object');
      let rows;
      if(request.method==='GET') {
        let order='';const parts=url.searchParams.get('order')?.split(',');if(parts?.length) order=' order by '+parts.map(value=>{const [column,direction]=value.split('.');return identifier(column)+(direction==='desc'?' desc':' asc');}).join(',');
        const limit=Math.max(0,Math.min(5000,Number(url.searchParams.get('limit')||1000)));
        const nested=table==='products' && url.searchParams.get('select')?.includes('product_images(');
        const select=nested?"p.*,(select coalesce(jsonb_agg(to_jsonb(i)),'[]'::jsonb) from public.product_images i where i.product_id=p.id) as product_images":table==='product_builder_components'&&url.searchParams.get('select')?.includes('builder_components(')?"p.*,(select to_jsonb(c) from public.builder_components c where c.id=p.component_id) as builder_components":'p.*';
        const offset=Math.max(0,Math.min(500000,Number(url.searchParams.get('offset')||0)));
        rows=(await query(`select ${select} from public.${table} p${filter}${order} limit ${limit} offset ${offset}`,values)).rows;
      } else {
        const keys=Object.keys(body);keys.forEach(identifier);
        if(!keys.length) {send(400,{message:'Empty fixture mutation'});return true;}
        if(request.method==='POST') {const arguments_=keys.map((key,index)=>'$'+(index+1)).join(',');rows=(await query(`insert into public.${table}(${keys.map(identifier).join(',')}) values(${arguments_}) returning *`,keys.map(key=>body[key]))).rows;}
        else if(request.method==='PATCH') {const bindings=keys.map(key=>{values.push(body[key]);return `${identifier(key)}=$${values.length}`;});rows=(await query(`update public.${table} set ${bindings.join(',')}${filter} returning *`,values)).rows;}
        else {send(405,{message:'Fixture method denied'});return true;}
      }
      // PostgREST exposes PostgreSQL DATE as YYYY-MM-DD, not a midnight UTC instant.
      // PGlite's JavaScript Date parser would otherwise shift local dates by one day.
      for(const row of rows)for(const column of columnMetadata.filter(c=>c.data_type==='date'))if(row[column.column_name]!=null){const value=row[column.column_name];row[column.column_name]=(value instanceof Date?value.toISOString():String(value)).slice(0,10);}
      if(single && rows.length!==1) send(406,{code:'PGRST116',message:'Expected one row',details:`The result contains ${rows.length} rows`});else send(request.method==='POST'?201:200,single?rows[0]:rows);
      return true;
    } catch(error) {diagnostics.push({path:url.pathname,code:error.code||'fixture_error'});const safe=['DUPLICATE_INVENTORY_RESOURCE','MISSING_INVENTORY_RESOURCE','INVALID_INVENTORY_RESOURCE','INCLUDED_NOT_SELECTED','INCLUDED_ADDITIONAL_PRICE','NON_STOCK_RESOURCE','VISUAL_PRICE_NOT_ZERO','INVALID_STOCK_QUANTITY','INVALID_COMPONENT_QUANTITY','INSUFFICIENT_COMPONENT_STOCK','STOCK_REVISION_CONFLICT','STOCK_COMMITTED','STOCK_CONTROL_REQUIRED','STOCK_MANAGED_IN_COMPONENTS','RETIRED_UNIT_IMMUTABLE'];send(error.code==='42501'?403:400,{code:error.code||'fixture_error',message:safe.includes(error.message)||/^STOCK_REDUCTION_BLOCKED:\d+$/.test(error.message)?error.message:'Fixture SQL rejected'});return true;}
  };
}
