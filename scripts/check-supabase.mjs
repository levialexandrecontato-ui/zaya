import nextEnv from "@next/env";
import { getSupabaseConfig } from "../src/lib/supabase/config.ts";

// Run manually in a terminal. No route, browser UI, database query or account is created.
nextEnv.loadEnvConfig(process.cwd(), true);

try {
  const { url, publishableKey } = getSupabaseConfig();
  const response = await fetch(new URL("/auth/v1/settings", url), {
    headers: { apikey: publishableKey },
    signal: AbortSignal.timeout(10000),
    redirect: "error",
  });
  if (!response.ok) {
    console.error(`Supabase: configuração não confirmada (HTTP ${response.status}). Confira a URL, a chave pública e o estado do projeto.`);
    process.exitCode = 1;
  } else {
    const settings = await response.json();
    if (!settings || typeof settings.external !== "object") {
      throw new Error("Resposta inesperada do serviço de configuração do Supabase.");
    }
    console.log("Supabase: URL acessível e chave pública aceita. Nenhuma tabela, sessão ou registro foi criado.");
  }
} catch (error) {
  // Do not dump response bodies, URLs, request headers or secrets into terminal/CI logs.
  console.error(error instanceof Error && !error.cause ? error.message : "Não foi possível acessar o Supabase. Confira a rede e o estado do projeto.");
  process.exitCode = 1;
}
