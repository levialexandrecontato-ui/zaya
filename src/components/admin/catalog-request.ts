export async function catalogRequest(body: object) {
  const response = await fetch("/admin/api/commerce", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  const result = await response.json();
  if (!response.ok) throw new Error(result.message || "Não foi possível salvar. Tente novamente.");
  return result;
}
