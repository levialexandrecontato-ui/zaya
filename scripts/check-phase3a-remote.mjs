import assert from 'node:assert/strict';
import {readFile,writeFile,mkdir} from 'node:fs/promises';
import nextEnv from '@next/env';
import {createClient} from '@supabase/supabase-js';
import {officialProject,supabaseCli,verifyOfficialProject} from './supabase-project.mjs';
import {getSupabaseConfig} from '../src/lib/supabase/config.ts';
const result={project:officialProject,status:'running',checks:[],mode:'Remote SQL roles and capability probes in ROLLBACK + actual anonymous HTTP; no Meta sends or permanent fixtures'};
try {
 await verifyOfficialProject({requireLink:true});nextEnv.loadEnvConfig(process.cwd(),true);const {url,publishableKey}=getSupabaseConfig();assert.equal(new URL(url).hostname,officialProject.ref+'.supabase.co');
 const client=createClient(url,publishableKey,{auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false}});
 for(const table of ['booking_settings','notification_logs','bookings'])assert.equal((await client.from(table).select('id').limit(1)).error?.code,'42501');
 assert.equal((await client.rpc('admin_notification_settings',{p_enabled:false,p_phone_1:null,p_phone_2:null})).error?.code,'42501');
 assert.equal((await client.rpc('meta_whatsapp_ingest',{p_key:'wrong',p_events:[]})).error?.code,'42501');
 assert.equal((await client.from('products').select('id').eq('id','7bf7c927-15f1-4e04-9864-3a5298870c3f')).data.length,0);
 assert.equal((await client.rpc('builder_ready',{p_product:'7bf7c927-15f1-4e04-9864-3a5298870c3f'})).data,false);
 result.checks.push('Actual anonymous Data API: private tables/settings/RPC denied; inactive product hidden and builder unavailable');
 const sql=await readFile('tests/backend/phase3a-remote.sql','utf8');assert.ok(sql.trim().endsWith('rollback;'));assert.ok(!/insert\s+into\s+(?:public\.(?:inventory_items|bookings|products)|auth\.|storage\.)|drop\s+(?:table|schema)/i.test(sql));
 await mkdir('.infra-temp',{recursive:true});await mkdir('test-results',{recursive:true});await writeFile('.infra-temp/phase3a-remote.sql',sql);
 const response=JSON.parse(supabaseCli(['db','query','--linked','--project-ref',officialProject.ref,'--file','.infra-temp/phase3a-remote.sql','--output','json']));
 result.checks.push(...(response.rows?.[0]?.checks||[]));assert.equal(response.rows?.[0]?.passed,true);result.status='passed';result.checks.forEach(c=>console.log('PASS '+c));
}catch(error){result.status='failed';result.error=error.databaseCode||error.code||error.name;console.error('Phase 3A remote validation stopped; raw response/credentials suppressed.');process.exitCode=1;}
finally {await writeFile('test-results/phase3a-remote.json',JSON.stringify(result,null,2));}
