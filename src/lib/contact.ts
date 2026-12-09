// Canais públicos da Zaya Fest (mesmos da página de links).
export const WHATSAPP_NUMBER = "5512991665911";
export const SHOPEE_URL = "https://shopee.com.br/zayafest";
export const INSTAGRAM_URL = "https://www.instagram.com/zayafest";

export function whatsappLink(text: string) {
  return `https://wa.me/${WHATSAPP_NUMBER}?text=${encodeURIComponent(text)}`;
}
