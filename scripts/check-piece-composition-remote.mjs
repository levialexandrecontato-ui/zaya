import assert from 'node:assert/strict';
import {mkdir,readFile,writeFile} from 'node:fs/promises';
import nextEnv from '@next/env';
import {createClient} from '@supabase/supabase-js';
import {getSupabaseConfig} from '../src/lib/supabase/config.ts';
import {officialProject,supabaseCli,verifyOfficialProject} from './supabase-project.mjs';
import {assertReadOnlyRemoteProbe} from '../tests/backend/remote-probe-guard.mjs';
const sql=await readFile('tests/backend/piece-composition-remote.sql','utf8');assertReadOnlyRemoteProbe(sql);
await verifyOfficialProject({requireLink:true});nextEnv.loadEnvConfig(process.cwd(),true);
const {url,publishableKey}=getSupabaseConfig();assert.equal(new URL(url).hostname,`${officialProject.ref}.supabase.co`);
const client=createClient(url,publishableKey,{auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false}});
const product='7bf7c927-15f1-4e04-9864-3a5298870c3f';
const results={project:officialProject,status:'running',checks:[],inventoryCreated:0,authChanges:0,commercialDecisionsChanged:false,concurrency:'PENDING: no active real physical unit; mutation cases use local isolated fixtures',transport:'Real anonymous SELECT/readonly builder_ready + PostgreSQL BEGIN READ ONLY; no commercial writes'};
await mkdir('.infra-temp',{recursive:true});await mkdir('test-results',{recursive:true});
try {
 assert.deepEqual((await client.from('products').select('id').eq('id',product)).data,[]);
 assert.equal((await client.rpc('builder_ready',{p_product:product})).data,false);
 results.checks.push('Real anonymous reads: inactive Homem Aranha hidden and builder_ready=false; no commercial mutation requests');
 await writeFile('.infra-temp/piece-composition-remote.sql',sql);
 const response=JSON.parse(supabaseCli(['db','query','--linked','--project-ref',officialProject.ref,'--file','.infra-temp/piece-composition-remote.sql','--output','json']));
 const report=response.rows[0].report;for(const key of ['read_only','force_rls','inactive_product','retired_hm001','minimal_grants','physical_guards','audit_trigger'])assert.equal(report[key],true);
 results.observedLayoutStatus=report.layout_status;results.compositionCount=report.composition_count;results.checks.push('READ ONLY metadata: FORCE RLS/minimal grants/physical guards/audit present, product inactive, HM001 retired; no restored draft claimed');results.status='passed';
 for(const check of results.checks)console.log('PASS '+check);
}catch(error){results.status='failed';results.errorCode=error.databaseCode||error.code||error.name;console.error('Remote piece validation failed; raw SQL responses and credentials suppressed.');process.exitCode=1;}
finally{await writeFile('test-results/piece-composition-remote.json',JSON.stringify(results,null,2));}
