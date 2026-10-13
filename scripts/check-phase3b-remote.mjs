import assert from 'node:assert/strict';
import {readFile,writeFile,mkdir} from 'node:fs/promises';
import nextEnv from '@next/env';
import {createClient} from '@supabase/supabase-js';
import {officialProject,supabaseCli,verifyOfficialProject} from './supabase-project.mjs';
import {getSupabaseConfig} from '../src/lib/supabase/config.ts';
const result={project:officialProject,status:'running',checks:[],realOrdersCreated:0,creditsSimulated:0,commercialFixturesCreated:0,stockCreated:0,metaSends:0};
try {
 await verifyOfficialProject({requireLink:true});nextEnv.loadEnvConfig(process.cwd(),true);
 const {url,publishableKey}=getSupabaseConfig();assert.equal(new URL(url).hostname,officialProject.ref+'.supabase.co');
 const client=createClient(url,publishableKey,{auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false}});
 assert.equal((await client.rpc('checkout_command',{p_key:'0'.repeat(64),p_token:null,p_action:'context',p_document:{}})).error?.code,'42501');
 assert.equal((await client.rpc('admin_checkout_exception',{p_code:'ZF-999999'})).error?.code,'42501');
 for(const table of ['bookings','payments','payment_attempts'])assert.equal((await client.from(table).select('id').limit(1)).error?.code,'42501');
 result.checks.push('Actual anonymous HTTP denies financial tables, wrong gateway and admin exception RPC');
 const sql=await readFile('tests/backend/phase3b-remote.sql','utf8');
 assert.ok(sql.trim().endsWith('rollback;'));assert.ok(!/insert\s+into\s+(?:public\.(?:bookings|profiles|inventory_items|payments|payment_attempts)|auth\.|storage\.)|drop\s+(?:table|schema)/i.test(sql));
 await mkdir('.infra-temp',{recursive:true});await mkdir('test-results',{recursive:true});await writeFile('.infra-temp/phase3b-remote.sql',sql);
 const response=JSON.parse(supabaseCli(['db','query','--linked','--project-ref',officialProject.ref,'--file','.infra-temp/phase3b-remote.sql','--output','json']));
 result.checks.push(...(response.rows?.[0]?.checks||[]));assert.equal(response.rows?.[0]?.passed,true);result.status='passed';
 for(const c of result.checks)console.log('PASS '+c);
}catch(e){result.status='failed';result.error=e.databaseCode||e.name;console.error('Gate 1 remote probes stopped; raw responses suppressed.');process.exitCode=1;}
finally {await writeFile('test-results/phase3b-remote.json',JSON.stringify(result,null,2));}
