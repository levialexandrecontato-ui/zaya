import { verifyOfficialProject } from './supabase-project.mjs';

try {
  const project = await verifyOfficialProject();
  console.log(`Destino confirmado: ${project.name} / ${project.ref} / ${project.region}. Nenhuma alteração remota executada.`);
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
