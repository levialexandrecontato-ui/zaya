import { execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { readFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';

const require = createRequire(import.meta.url);
export const officialProject = Object.freeze({
  ref: 'frprtjjqazxbtqdtjvkh', name: 'Zaya Fest', region: 'sa-east-1',
});

export function supabaseCli(args) {
  try {
    const cli = join(dirname(require.resolve('supabase/package.json')), 'dist', 'supabase.js');
    return execFileSync(process.execPath, [cli, ...args], {
      encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'],
      timeout: 60000, maxBuffer: 8 * 1024 * 1024,
    });
  } catch {
    // CLI responses can include sensitive information: never relay raw output.
    throw new Error('CLI Supabase recusou a operação. Confira autenticação/permissões diretamente no terminal. Nenhuma credencial será exibida.');
  }
}

export async function verifyOfficialProject({ requireLink = false } = {}) {
  const projects = JSON.parse(supabaseCli(['projects', 'list', '--output', 'json']));
  if (!Array.isArray(projects)) throw new Error('Resposta inesperada da CLI; operação interrompida.');
  const project = projects.find(p => p.id === officialProject.ref || p.ref === officialProject.ref);
  if (!project) throw new Error('Projeto oficial não está acessível à conta autenticada. Autentique a conta com acesso à Zaya Fest; não use projetos de outro sistema.');
  if ((project.id ?? project.ref) !== officialProject.ref || project.name !== officialProject.name || project.region !== officialProject.region) {
    throw new Error('Identidade ou região do projeto divergente; operação interrompida.');
  }
  if (project.status !== 'ACTIVE_HEALTHY') throw new Error('Projeto oficial ainda não está saudável; operação interrompida.');
  if (requireLink) {
    const linkedRef = await readFile('supabase/.temp/project-ref', 'utf8').catch(() => '');
    if (linkedRef.trim() !== officialProject.ref) throw new Error('CLI não está linked ao projeto oficial; operação interrompida.');
  }
  return officialProject;
}
