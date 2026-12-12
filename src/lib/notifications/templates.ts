import "server-only";

const button = { index: "0", parameterIndex: 1, text: "Ver reserva", baseUrl: "https://zayafest.com.br/admin/reservas/" } as const;
// Exact definitions supplied by the owner from the approved Meta templates.
// Static headers do not require a header component in the Cloud API payload.
export const templateRegistry = {
  zaya_nova_locacao_admin_v2: {
    language: "pt_BR", header: "Nova Locação", event: "BOOKING_CREATED",
    body: ["customer_name", "decoration_name", "event_date", "total_brl", "status", "public_code"], button,
  },
  zaya_locacao_confirmada_admin: {
    language: "pt_BR", header: "Locação confirmada", event: "DEPOSIT_CONFIRMED",
    body: ["customer_name", "decoration_name", "event_date", "total_brl", "deposit_brl", "public_code"], button,
  },
} as const;
export type TemplateName = keyof typeof templateRegistry;
export const publicCodePattern = /^ZF-[0-9]{6,}$/;

export function buildTemplate(template: string, body: readonly string[], suffix: string) {
  if (!Object.hasOwn(templateRegistry, template) || !Array.isArray(body) || typeof suffix !== "string") return null;
  const definition = templateRegistry[template as TemplateName];
  if (body.length !== definition.body.length || body.some(p => typeof p !== "string" || !p.trim() || p.length > 1024 || /[\x00-\x1f\x7f]/.test(p)) || !publicCodePattern.test(suffix) || suffix.length > 80 || body[5] !== suffix) return null;
  return {
    name: template, language: { code: definition.language },
    components: [
      { type: "body", parameters: body.map(text => ({ type: "text", text })) },
      { type: "button", sub_type: "url", index: definition.button.index, parameters: [{ type: "text", text: suffix }] },
    ],
  };
}
