import assert from 'node:assert/strict';
import {mkdir,writeFile} from 'node:fs/promises';
import {randomUUID} from 'node:crypto';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {createRequire} from 'node:module';
import {dirname,join} from 'node:path';
import {officialProject,verifyOfficialProject} from './supabase-project.mjs';

// Authorized operational check. Reuses one real unit briefly; both transactions
// ROLLBACK. No technical inventory item or hold history is retained in production.
await verifyOfficialProject({requireLink:true});
await mkdir('.infra-temp',{recursive:true});await mkdir('test-results',{recursive:true});
const require=createRequire(import.meta.url),run=promisify(execFile);
const cli=join(dirname(require.resolve('supabase/package.json')),'dist','supabase.js');
async function query(file,sql){
 await writeFile(file,sql);
 try{const {stdout}=await run(process.execPath,[cli,'db','query','--linked','--project-ref',officialProject.ref,'--file',file,'--output','json'],{encoding:'utf8',timeout:60000,maxBuffer:1024*1024,windowsHide:true});return JSON.parse(stdout).rows;}
 catch{throw new Error('Concurrent probe failed; raw CLI output and credentials suppressed.');}
}
const chosen=(await query('.infra-temp/builder-race-select.sql',`select i.id,d::date as event from public.inventory_items i cross join generate_series(current_date+40,current_date+180,interval '1 day') d
 where i.is_active and i.status='available' and zaya_private.builder_free(i.id,gen_random_uuid(),d::date::timestamp at time zone 'UTC',(d::date::timestamp+interval '2 hours') at time zone 'UTC') order by d,i.id limit 1;`))[0];
assert.ok(chosen,'A free real unit is required; none will be created');
const sessions=[randomUUID(),randomUUID()],label='phase25_'+randomUUID().replaceAll('-','');
const hold=session=>`insert into public.availability_holds(session_reference,inventory_item_id,event_date,start_at,end_at,expires_at) values('${session}','${chosen.id}','${chosen.event}'::date,'${chosen.event}'::date::timestamp at time zone 'UTC',('${chosen.event}'::date::timestamp+interval '2 hours') at time zone 'UTC',now()+interval '1 minute');`;
const a=query('.infra-temp/builder-race-a.sql',`begin;set local application_name='${label}';
 select id from public.inventory_items where id='${chosen.id}' for update;
 ${hold(sessions[0])}
 select pg_sleep(12);
 rollback;select true as rolled_back;`);
// Consume a failure immediately while waiting for the server-side barrier.
let aError;a.catch(error=>{aError=error;});
let ready=false;
try{
 for(let attempt=0;attempt<8;attempt++){
  if(aError)throw aError;
  const rows=await query('.infra-temp/builder-race-barrier.sql',`select exists(select 1 from pg_stat_activity where application_name='${label}' and wait_event='PgSleep') as ready;`);
  if(rows[0]?.ready){ready=true;break;}
 }
 assert.ok(ready,'First connection must be holding the unit before the second starts');
 const b=await query('.infra-temp/builder-race-b.sql',`begin;
 do $$declare started timestamptz;blocked boolean:=false;begin
  begin perform 1 from public.inventory_items where id='${chosen.id}' for update nowait;
   exception when lock_not_available then blocked:=true;end;
  if not blocked then raise exception 'PHASE25_RACE: occupied unit was not locked';end if;
  started:=clock_timestamp();
  perform 1 from public.inventory_items where id='${chosen.id}' for update;
  if clock_timestamp()-started<interval '200 milliseconds' then raise exception 'PHASE25_RACE: second connection did not wait';end if;
  ${hold(sessions[1])}
  begin ${hold(randomUUID())}
   raise exception 'PHASE25_RACE: overlapping hold accepted';exception when exclusion_violation then null;end;
 end $$;
 rollback;select true as waited_and_exclusion_passed;`);
 assert.equal(b[0]?.waited_and_exclusion_passed,true);
 assert.equal((await a)[0]?.rolled_back,true);
 const remaining=await query('.infra-temp/builder-race-verify.sql',`select count(*)::integer as remaining from public.availability_holds where session_reference in ('${sessions[0]}','${sessions[1]}');`);
 assert.equal(remaining[0]?.remaining,0);
 await writeFile('test-results/builder-concurrency-remote.json',JSON.stringify({project:officialProject,status:'passed',connections:2,checks:['Connection A locks a real available unit and inserts a temporary hold','Connection B NOWAIT is denied while A is active','Blocking allocation waits for A rollback before succeeding','Actual GiST exclusion rejects overlapping holds','Both transactions roll back; no fixture inventory or hold history remains'],persistedFixtureRows:0,limitations:['Tests the shared database locking/exclusion primitives with two real connections; rollback permits the second allocation after the first releases','No permanent commercial data, Auth users, memberships or Storage files created']},null,2));
 console.log('Concorrência remota passou: duas conexões, espera real e exclusão de sobreposição; zero holds de teste persistidos.');
}finally{await a.catch(()=>undefined);}
