// Canais públicos da Zaya Fest (mesmos da página de links).
export const WHATSAPP_NUMBER = "5512991665911";
export const SHOPEE_URL = "https://shopee.com.br/zayafest";
export const INSTAGRAM_URL = "https://www.instagram.com/zayafest";
// Dados da empresa exibidos no rodapé e nas políticas (exigidos para vender online).
export const SUPPORT_EMAIL = "zayafestt@gmail.com";
export const CNPJ = "67.899.125/0001-76";
export const WHATSAPP_DISPLAY = "(12) 99166-5911";

export function whatsappLink(text: string) {
  return `https://wa.me/${WHATSAPP_NUMBER}?text=${encodeURIComponent(text)}`;
}
