import "server-only";
import { graphConfig } from "./meta";
// Código de login pelo modelo de autenticação aprovado (zaya_login_otp).
// O código não é registrado em logs nem no banco em texto puro.
export async function sendLoginCode(recipient: string, code: string): Promise<boolean> {
  const config = graphConfig();
  if (!config || !/^\+[1-9][0-9]{7,14}$/.test(recipient) || !/^[0-9]{6}$/.test(code)) return false;
  const template = { name: "zaya_login_otp", language: { code: "pt_BR" }, components: [
    { type: "body", parameters: [{ type: "text", text: code }] },
    { type: "button", sub_type: "url", index: "0", parameters: [{ type: "text", text: code }] },
  ] };
  try {
    const response = await fetch(`https://graph.facebook.com/${config.version}/${config.phoneId}/messages`, {
      method: "POST", headers: { Authorization: `Bearer ${config.token}`, "Content-Type": "application/json" }, redirect: "error", cache: "no-store", signal: AbortSignal.timeout(10000),
      body: JSON.stringify({ messaging_product: "whatsapp", recipient_type: "individual", to: recipient.slice(1), type: "template", template }),
    });
    return response.ok;
  } catch { return false; }
}
