// Resolve extensionless TypeScript imports for Node's native type stripping in tests.
import { access } from 'node:fs/promises';
export async function resolve(specifier, context, next) {
  if (specifier.startsWith('.') && context.parentURL?.includes('/src/')) {
    const url=new URL(specifier+'.ts',context.parentURL);
    if(await access(url).then(()=>true).catch(()=>false)) return next(url.href,context);
  }
  return next(specifier,context);
}
