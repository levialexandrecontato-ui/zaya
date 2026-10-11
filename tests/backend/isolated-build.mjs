import { createHash } from 'node:crypto';
import { readFile,readdir,rm,cp } from 'node:fs/promises';
import { resolve,join,sep,dirname } from 'node:path';
import assert from 'node:assert/strict';

export async function copyIsolatedSource(root,directory,files) {
  const destination=resolve(directory),boundary=resolve(root,'.infra-temp')+sep;
  assert.ok(destination.startsWith(boundary),'QA copy must remain inside .infra-temp');
  for(const file of files) {
    const target=resolve(destination,file);
    assert.equal(dirname(target),destination,'Only top-level QA copy targets accepted');
    // Overlaying cp leaves deleted source files behind and can invalidate QA.
    if(file==='src' || file==='public') await rm(target,{recursive:true,force:true});
    await cp(resolve(root,file),target,{recursive:true});
  }
}

// Reuse only a production QA build made from exactly the current source/config.
// Environment files are excluded; each runner supplies a local provider explicitly.
export async function sourceFingerprint(root) {
  const digest=createHash('sha256');
  async function walk(directory) {
    const entries=await readdir(directory,{withFileTypes:true});
    for(const entry of entries.sort((a,b)=>a.name.localeCompare(b.name))) {
      const file=join(directory,entry.name);
      if(entry.isDirectory()) await walk(file);
      else {digest.update(file.slice(root.length));digest.update(await readFile(file));}
    }
  }
  await walk(resolve(root,'src'));await walk(resolve(root,'public'));
  for(const file of ['package.json','pnpm-lock.yaml','tsconfig.json','next.config.ts','postcss.config.mjs']) digest.update(await readFile(resolve(root,file)));
  return digest.digest('hex');
}
