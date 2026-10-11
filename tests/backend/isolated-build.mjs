import { createHash } from 'node:crypto';
import { readFile,readdir } from 'node:fs/promises';
import { resolve,join } from 'node:path';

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
