import assert from 'node:assert/strict';
import {readFile,writeFile,mkdir} from 'node:fs/promises';
import nextEnv from '@next/env';
import {createClient} from '@supabase/supabase-js';
import {officialProject,supabaseCli,verifyOfficialProject} from './supabase-project.mjs';
import {getSupabaseConfig} from '../src/lib/supabase/config.ts';
import {assertReadOnlyRemoteProbe} from '../tests/backend/remote-probe-guard.mjs';
const result={project:officialProject,status:'running',checks:[],realOrdersCreated:0,creditsSimulated:0,commercialFixturesCreated:0,stockCreated:0,metaSends:0};
try {
 const sql=await readFile('tests/backend/phase3b-remote.sql','utf8');assertReadOnlyRemoteProbe(sql);
 await verifyOfficialProject({requireLink:true});nextEnv.loadEnvConfig(process.cwd(),true);
 const {url,publishableKey}=getSupabaseConfig();assert.equal(new URL(url).hostname,officialProject.ref+'.supabase.co');
 const client=createClient(url,publishableKey,{auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false}});
 for(const table of ['bookings','payments','payment_attempts'])assert.equal((await client.from(table).select('id').limit(1)).error?.code,'42501');
 result.checks.push('Actual anonymous HTTP denies financial table reads; no mutation RPC dispatched');
 await mkdir('.infra-temp',{recursive:true});await mkdir('test-results',{recursive:true});await writeFile('.infra-temp/phase3b-remote.sql',sql);
 const response=JSON.parse(supabaseCli(['db','query','--linked','--project-ref',officialProject.ref,'--file','.infra-temp/phase3b-remote.sql','--output','json']));
 result.checks.push(...(response.rows?.[0]?.checks||[]));result.failedStage=response.rows?.[0]?.stage;assert.equal(response.rows?.[0]?.passed,true);result.status='passed';
 for(const c of result.checks)console.log('PASS '+c);
}catch(e){result.status='failed';result.error=e.databaseCode||e.name;console.error('Gate 1 remote probes stopped; raw responses suppressed.');process.exitCode=1;}
finally {await writeFile('test-results/phase3b-remote.json',JSON.stringify(result,null,2));}
