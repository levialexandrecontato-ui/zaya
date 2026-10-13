"use client";
import { useEffect, useRef, useState } from "react";
import Script from "next/script";
import type { CardArtifact } from "@/lib/checkout/types";
interface Brick { unmount(): Promise<void> }
interface FormData { token: string; payment_method_id: string; installments: number }
interface MercadoPagoConstructor {
  new(key: string, options: { locale: string }): { bricks(): { create(kind: string, container: string, options: { initialization: { amount: number }; callbacks: { onReady(): void; onError(): void; onSubmit(data: FormData, additional: { paymentTypeId: string }): Promise<void> } }): Promise<Brick> } };
}
declare global { interface Window { MercadoPago?: MercadoPagoConstructor } }
export function CardPayment({ deposit, submit }: { deposit: number; submit(card: CardArtifact): Promise<void> }) {
  const [loaded, setLoaded] = useState(false), [error, setError] = useState("");
  const submitRef = useRef(submit);
  useEffect(() => { submitRef.current = submit; }, [submit]);
  useEffect(() => {
    if (!loaded || !window.MercadoPago) return;
    const key = process.env.NEXT_PUBLIC_MERCADO_PAGO_PUBLIC_KEY;
    if (!key) return;
    let disposed = false, controller: Brick | undefined;
    const mp = new window.MercadoPago(key, { locale: "pt-BR" });
    void mp.bricks().create("cardPayment", "zaya-card-payment", { initialization: { amount: deposit / 100 }, callbacks: {
      onReady() {}, onError() { if (!disposed) setError("Não foi possível carregar o formulário seguro do cartão. Tente novamente."); },
      async onSubmit(data, additional) {
        if (!["credit_card", "debit_card"].includes(additional.paymentTypeId)) throw new Error("Confira o meio de pagamento.");
        // Never send transaction_amount, PAN, CVV or payer supplied by the Brick.
        await submitRef.current({ token: data.token, method: data.payment_method_id, type: additional.paymentTypeId as CardArtifact["type"], installments: data.installments });
      },
    } }).then(value => { if (disposed) void value.unmount(); else controller = value; }).catch(() => { if (!disposed) setError("O formulário do cartão está indisponível. Tente novamente."); });
    return () => { disposed = true; if (controller) void controller.unmount().catch(() => {}); };
  }, [loaded, deposit]);
  return <div><Script src="https://sdk.mercadopago.com/js/v2" strategy="afterInteractive" onReady={() => setLoaded(true)} onError={() => setError("Não foi possível carregar o pagamento seguro.")} />
    <p>As parcelas disponíveis serão apresentadas pelo Mercado Pago.</p>
    {!process.env.NEXT_PUBLIC_MERCADO_PAGO_PUBLIC_KEY && <p role="status">O pagamento com cartão ainda não está configurado neste ambiente.</p>}
    {error && <p role="alert">{error}</p>}<div id="zaya-card-payment" />
  </div>;
}
