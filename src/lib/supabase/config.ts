export function getSupabaseConfig() {
  // Static property access is required for Next.js to substitute public browser variables.
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const publishableKey = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;

  if (!url || !publishableKey) {
    throw new Error("Configure NEXT_PUBLIC_SUPABASE_URL e NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY antes de utilizar o Supabase.");
  }

  let parsedUrl: URL;
  try {
    parsedUrl = new URL(url);
  } catch {
    throw new Error("NEXT_PUBLIC_SUPABASE_URL deve conter uma URL válida.");
  }
  if (parsedUrl.protocol !== "https:" && !(parsedUrl.protocol === "http:" && ["localhost", "127.0.0.1"].includes(parsedUrl.hostname))) {
    throw new Error("Use uma URL HTTPS para o Supabase remoto.");
  }
  if (parsedUrl.username || parsedUrl.password || parsedUrl.search || parsedUrl.hash) {
    throw new Error("NEXT_PUBLIC_SUPABASE_URL deve conter somente a URL base do projeto.");
  }
  if (!publishableKey.startsWith("sb_publishable_") || publishableKey.includes("example")) {
    throw new Error("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY deve ser uma chave publishable real. Não utilize secret ou service_role.");
  }
  if (parsedUrl.hostname === "your-project.supabase.co") {
    throw new Error("Substitua os valores fictícios do .env.example pelos dados do projeto.");
  }

  return { url: parsedUrl.origin, publishableKey };
}
