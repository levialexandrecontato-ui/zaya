import {spawnSync} from 'node:child_process';
import {mkdirSync,writeFileSync} from 'node:fs';

// Retired visual-contract SQL suites explicitly pin their historical schema.
// Current security/commerce/finance suites run all migrations, including fixed kits.
const files=['test-backend','test-commerce','test-catalog-admin','test-catalog-upload','test-builder','test-builder-images','test-builder-state','test-interactive-demo','test-interactive-demo-compatibility','test-piece-composition','test-component-stock','test-stock-migration-preservation','test-remote-probe-guard','test-phase3a-database','test-phase3a-meta','test-phase3b-database','test-phase3b-provider'];
const historical=new Set(['test-builder','test-interactive-demo','test-interactive-demo-compatibility','test-piece-composition','test-component-stock']);
const results=[];
for(const name of files){
 const args=/meta$|provider$/.test(name)?['--conditions=react-server','--import','./scripts/phase3a-ts-register.mjs']:/upload$|images$/.test(name)?['--conditions=react-server']:[];
 args.push(`scripts/${name}.mjs`);
 const run=spawnSync(process.execPath,args,{encoding:'utf8',timeout:180000,windowsHide:true});
 const groups=(String(run.stdout||'').match(/^PASS /gm)||[]).length||Number(String(run.stdout||'').match(/(\d+) builder (?:image|state) groups passed/)?.[1]||0);
 const result={suite:name,status:run.status===0?'passed':'failed',groups,schema:historical.has(name)?'historical through 20261013170000':'current'};
 results.push(result);console.log(`${result.status.toUpperCase()} ${name}: ${groups} groups (${result.schema})`);
 if(run.status!==0){console.error('Local regression failed; raw output suppressed.');process.exitCode=1;}
}
mkdirSync('test-results',{recursive:true});
writeFileSync('test-results/fixed-catalog-regressions.json',JSON.stringify({results,groups:results.reduce((sum,row)=>sum+row.groups,0)},null,2));
