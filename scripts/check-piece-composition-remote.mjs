import assert from 'node:assert/strict';
import {mkdir,readFile,writeFile} from 'node:fs/promises';
import nextEnv from '@next/env';
import {createClient} from '@supabase/supabase-js';
import {getSupabaseConfig} from '../src/lib/supabase/config.ts';
import {officialProject,supabaseCli,verifyOfficialProject} from './supabase-project.mjs';
await verifyOfficialProject({requireLink:true});nextEnv.loadEnvConfig(process.cwd(),true);
const {url,publishableKey}=getSupabaseConfig();assert.equal(new URL(url).hostname,`${officialProject.ref}.supabase.co`);
const client=createClient(url,publishableKey,{auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false}});
const product='7bf7c927-15f1-4e04-9864-3a5298870c3f';
const results={project:officialProject,status:'running',checks:[],inventoryCreated:0,authChanges:0,commercialDecisionsChanged:false,concurrency:'PENDING by user instruction: no active real physical unit after HM001 retirement',transport:'Real anonymous Data API + PostgreSQL roles using existing live admin session; all probes ROLLBACK'};
await mkdir('.infra-temp',{recursive:true});await mkdir('test-results',{recursive:true});
try {
 assert.deepEqual((await client.from('products').select('id').eq('id',product)).data,[]);
 assert.equal((await client.rpc('builder_ready',{p_product:product})).data,false);
 for(const [rpc,args] of [['admin_composition_check',{p_product:product}],['admin_product_composition',{p_product:product,p_document:{bindings:[],component_resources:[]},p_draft:true}]])assert.equal((await client.rpc(rpc,args)).error?.code,'42501');
 for(const table of ['inventory_items','combo_items','builder_components','component_inventory_resources','product_builder_components','product_builder_layouts'])assert.equal((await client.from(table).update({id:crypto.randomUUID()}).eq('id',crypto.randomUUID())).error?.code,'42501');
 results.checks.push('Real anonymous HTTP: inactive Homem Aranha hidden, builder_ready=false, new admin RPCs and writes on six tables denied');
 const sql=await readFile('tests/backend/piece-composition-remote.sql','utf8');
 assert.ok(!/insert\s+into\s+(?:public\.inventory_items|auth\.|storage\.)|drop\s+(?:table|schema|constraint)/i.test(sql));
 await writeFile('.infra-temp/piece-composition-remote.sql',sql);
 const response=JSON.parse(supabaseCli(['db','query','--linked','--project-ref',officialProject.ref,'--file','.infra-temp/piece-composition-remote.sql','--output','json']));
 results.failedStage=response.rows?.[0]?.checks?.find(c=>c.startsWith('FAILED_STAGE:'));
 assert.equal(response.rows?.[0]?.passed,true);results.checks.push(...response.rows[0].checks);results.status='passed';
 for(const check of results.checks)console.log('PASS '+check);
}catch(error){results.status='failed';results.errorCode=error.databaseCode||error.code||error.name;console.error('Remote piece validation failed; raw SQL responses and credentials suppressed.');process.exitCode=1;}
finally{await writeFile('test-results/piece-composition-remote.json',JSON.stringify(results,null,2));}
