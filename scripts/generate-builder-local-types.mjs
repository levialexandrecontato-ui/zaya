// Used only while the remote migration awaits approval. The official CLI will
// replace this output after applying the migration to the official project.
import {readFile,writeFile} from 'node:fs/promises';
import ts from 'typescript';
import {createTestDatabase} from '../tests/backend/database.mjs';
const db=await createTestDatabase();
const type=sql=>sql.endsWith('[]')?type(sql.slice(0,-2))+'[]':sql==='boolean'?'boolean':/^(smallint|integer|bigint|numeric|real|double precision)/.test(sql)?'number':/^(json|jsonb)$/.test(sql)?'Json':sql==='void'?'undefined':'string';
try{
 const tables=(await db.query("select table_name from information_schema.tables where table_schema='public' and table_type='BASE TABLE' order by table_name")).rows;
 let source=`// Generated from the isolated PostgreSQL schema containing the pending Phase 2.5 migration.\n// Replace using pnpm db:types after the official remote migration is authorized/applied.\nexport type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[];\nexport type Database = { public: { Tables: {\n`;
 for(const {table_name:name}of tables){
  const columns=(await db.query("select column_name,data_type,udt_name,is_nullable,column_default from information_schema.columns where table_schema='public' and table_name=$1 order by ordinal_position",[name])).rows;
  const values=columns.map(c=>({name:c.column_name,type:type(c.data_type==='ARRAY'?c.udt_name.slice(1)+'[]':c.data_type)+(c.is_nullable==='YES'?' | null':''),optional:c.is_nullable==='YES'||c.column_default!==null}));
  const relationships=(await db.query(`select con.conname as name,array(select attname from pg_attribute where attrelid=con.conrelid and attnum=any(con.conkey) order by array_position(con.conkey,attnum)) as columns,rc.relname as target,array(select attname from pg_attribute where attrelid=con.confrelid and attnum=any(con.confkey) order by array_position(con.confkey,attnum)) as referenced from pg_constraint con join pg_class rc on rc.oid=con.confrelid where con.conrelid=('public.'||$1)::regclass and con.contype='f' order by con.conname`,[name])).rows;
  source+=JSON.stringify(name)+': {\n';for(const mode of ['Row','Insert','Update'])source+=mode+': { '+values.map(c=>JSON.stringify(c.name)+(mode==='Update'||(mode==='Insert'&&c.optional)?'?':'')+': '+c.type).join('; ')+' };\n';
  source+='Relationships: ['+relationships.map(r=>'{ foreignKeyName: '+JSON.stringify(r.name)+'; columns: '+JSON.stringify(r.columns)+'; isOneToOne: false; referencedRelation: '+JSON.stringify(r.target)+'; referencedColumns: '+JSON.stringify(r.referenced)+' }').join(',')+'];\n};\n';
 }
 source+='}; Views: { [_ in never]: never }; Functions: {\n';
 const functions=(await db.query("select p.proname as name,coalesce(p.proargnames,array[]::text[]) as names,p.proargtypes::oid[] as types,p.pronargdefaults as defaults,format_type(p.prorettype,null) as returns from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='public' and p.proname in ('current_admin_access','catalog_components','commerce_cart','admin_set_product_components','admin_save_product','admin_product_image','admin_product_photo','admin_builder_component','admin_builder_image','admin_product_builder','admin_product_demo','builder_selection','builder_draft','builder_ready') order by p.proname")).rows;
 for(const fn of functions){const args=[];for(let i=0;i<fn.names.length;i++){const sql=(await db.query('select format_type($1::oid,null) as type',[fn.types[i]])).rows[0].type;args.push(JSON.stringify(fn.names[i])+(i>=fn.names.length-fn.defaults?'?':'')+': '+type(sql));}source+=JSON.stringify(fn.name)+': { Args: { '+args.join('; ')+' }; Returns: '+type(fn.returns)+' };\n';}
 const enums=(await db.query("select t.typname as name,array_agg(e.enumlabel order by e.enumsortorder) as values from pg_type t join pg_namespace n on n.oid=t.typnamespace join pg_enum e on e.enumtypid=t.oid where n.nspname='public' group by t.typname")).rows;
 source+='}; Enums: { '+(enums.length?enums.map(e=>JSON.stringify(e.name)+': '+e.values.map(JSON.stringify).join(' | ')).join('; '):'[_ in never]: never')+' }; CompositeTypes: { [_ in never]: never } } };\n';
 source=source.replaceAll('Args: {  }','Args: Record<string, never>');
 const previous=await readFile('src/lib/supabase/database.types.ts','utf8');
 // Keep the official SDK metadata and unchanged schema declarations intact.
 const sections=(text)=>{const ast=ts.createSourceFile('types.ts',text,ts.ScriptTarget.Latest,true);const database=ast.statements.find(n=>ts.isTypeAliasDeclaration(n)&&n.name.text==='Database');const pub=database.type.members.find(n=>n.name.getText(ast)==='public').type;return {ast,tables:pub.members.find(n=>n.name.getText(ast)==='Tables').type,functions:pub.members.find(n=>n.name.getText(ast)==='Functions').type};};
 const oldSections=sections(previous),newSections=sections(source),edits=[];
 for(const [section,names] of [['tables',['builder_components','product_builder_components','product_builder_layouts']],['functions',['admin_product_demo','builder_selection']]]){
  const oldNode=oldSections[section],newNode=newSections[section];
  for(const name of names){const generated=newNode.members.find(n=>n.name.getText(newSections.ast).replaceAll('"','')===name);const existing=oldNode.members.find(n=>n.name.getText(oldSections.ast).replaceAll('"','')===name);const text=generated.getText(newSections.ast);edits.push(existing?{start:existing.getStart(oldSections.ast),end:existing.end,text}:{start:oldNode.end-1,end:oldNode.end-1,text:'\n'+text+'\n'});}
 }
 let merged=previous;for(const e of edits.sort((a,b)=>b.start-a.start))merged=merged.slice(0,e.start)+e.text+merged.slice(e.end);
 merged=merged.replace(/^\/\/.*\r?\n/, '// Official Supabase SDK baseline with locally generated pending interactive-demo additions.\n');
 merged=merged.replace(/[ \t]+(?=\r?$)/gm,'');
 await writeFile('src/lib/supabase/database.types.ts',merged);console.log('Local schema extensions generated: '+tables.length+' public tables; remote application still pending.');
}finally{await db.close();}
