import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readdir, readFile, stat, mkdir, writeFile } from 'node:fs/promises';

const findings = [];
const buildDirectory = process.argv[2] ?? '.next';
assert.ok(/^(?:\.next|\.infra-temp\/[a-z0-9-]+\/\.next)$/.test(buildDirectory),'Audit build must be local and inside the workspace');
const tracked = execFileSync('git',['ls-files','-z'],{encoding:'utf8'}).split('\0').filter(Boolean);
assert.ok(!tracked.some(f=>/(^|\/)\.env(?:$|\.)/.test(f) && !f.endsWith('.env.example')),'An environment file is tracked');
assert.ok(!tracked.some(f=>/(^|\/)(\.infra-temp|node_modules|\.vercel|\.next)\//.test(f)),'Private/generated files are tracked');
const literals = [
  /sb_secret_[A-Za-z0-9_-]{20,}/g,
  /(?:ghp_|github_pat_|sbp_)[A-Za-z0-9_]{20,}/g,
  /-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----/g,
];
const secretValues = [];
const envNames = [];
for (const file of (await readdir('.')).filter(f=>/^\.env(?:$|\.)/.test(f) && f!=='.env.example')) {
  for (const line of (await readFile(file,'utf8')).split(/\r?\n/)) {
    const match = /^([A-Z][A-Z0-9_]*)\s*=\s*(.*)$/.exec(line);
    if (!match) continue;
    const [,name,raw] = match; envNames.push(name);
    if (name.startsWith('NEXT_PUBLIC_') && name!=='NEXT_PUBLIC_MERCADO_PAGO_PUBLIC_KEY' && /(SECRET|SERVICE_ROLE|PASSWORD|ACCESS_TOKEN|WHATSAPP|MERCADO_PAGO|WEBHOOK)/.test(name)) findings.push(`Public secret variable name in ${file}`);
    if (!name.startsWith('NEXT_PUBLIC_')) {
      const value = raw.replace(/^['"]|['"]$/g,'');
      if (value.length >= 8) secretValues.push(value);
    }
  }
}
for (const [name,value] of Object.entries(process.env)) {
  if (!name.startsWith('NEXT_PUBLIC_') && /(SECRET|SERVICE_ROLE|PASSWORD|TOKEN)/.test(name) && value && value.length>=8) secretValues.push(value);
}
async function collect(dir) {
  try {
    const result = [];
    for (const entry of await readdir(dir,{withFileTypes:true})) {
      const path = `${dir}/${entry.name}`;
      if (entry.isDirectory()) result.push(...await collect(path));
      else if (/\.(?:m?[jt]sx?|json|html|map|sql|md|ya?ml|log|css)$/.test(entry.name)) result.push(path);
    }
    return result;
  } catch(error) { if (error.code==='ENOENT') return []; throw error; }
}
const source = [...new Set([...tracked.filter(f=>/\.(?:m?[jt]sx?|json|sql|md|ya?ml|toml)$/.test(f)),'.env.example','supabase/config.toml',...await collect('src'),...await collect('scripts'),...await collect('tests'),...await collect('supabase/migrations'),...await collect('docs')])];
const browserFiles = [...await collect(buildDirectory+'/static'),...await collect('public'),...(await collect(buildDirectory+'/server/app')).filter(f=>f.endsWith('.html')), ...await collect('out')];
assert.ok(await stat(buildDirectory+'/BUILD_ID').then(()=>true).catch(()=>false),'Run the production build before the secret audit');
const logs = [...await collect(buildDirectory+'/diagnostics'),...await collect('test-results')].filter(f=>f.endsWith('.log'));
const removedFiles = new Set();
for (const file of [...new Set([...source,...browserFiles,...logs])]) {
  const content = await readFile(file,'utf8').catch(error=>{if(error.code==='ENOENT' && tracked.includes(file)) {removedFiles.add(file);return null;}throw error;});
  if (content===null) continue; // git ls-files also includes tracked deletions before commit.
  for (const pattern of literals) {
    pattern.lastIndex = 0;
    if (pattern.test(content)) findings.push(`Credential-like literal in ${file}`);
  }
  // Values are compared in memory and NEVER included in reports or console.
  if (secretValues.some(value=>content.includes(value))) findings.push(`Server environment value detected in ${file}`);
  for (const token of content.matchAll(/eyJ[A-Za-z0-9_-]{20,}\.[A-Za-z0-9_-]{20,}\.[A-Za-z0-9_-]+/g)) {
    try {
      const claims = JSON.parse(Buffer.from(token[0].split('.')[1],'base64url').toString());
      if (claims.role==='service_role') findings.push(`Privileged JWT in ${file}`);
    } catch { /* An unrelated code string is not a credential. */ }
  }
}
assert.deepEqual(findings,[],'Potential credential exposure; see file paths only');
await mkdir('test-results',{recursive:true});
await writeFile('test-results/secret-audit.json',JSON.stringify({status:'passed',buildDirectory,sourceFiles:source.length-removedFiles.size,trackedDeletions:removedFiles.size,browserArtifacts:browserFiles.length,logs:logs.length,environmentNames:[...new Set(envNames)],serverValuesCompared:secretValues.length,findings},null,2));
console.log(`Secret audit passed: ${source.length-removedFiles.size} source files, ${browserFiles.length} public build artifacts, ${logs.length} logs. No values printed.`);
