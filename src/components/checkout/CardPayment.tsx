"use client";
import { Component, useEffect, useRef, useState, type ReactNode } from "react";
import Script from "next/script";
import type { CardArtifact } from "@/lib/checkout/types";
interface Brick { unmount(): Promise<void> }
interface FormData { token: string; payment_method_id: string; installments: number }
interface MercadoPagoConstructor {
  new(key: string, options: { locale: string }): { bricks(): { create(kind: string, container: string, options: { initialization: { amount: number }; callbacks: { onReady(): void; onError(): void; onSubmit(data: FormData, additional: { paymentTypeId: string }): Promise<void> } }): Promise<Brick> } };
}
declare global { interface Window { MercadoPago?: MercadoPagoConstructor } }
let mercadoPago: InstanceType<MercadoPagoConstructor> | undefined;
export function CardPayment({ deposit, submit }: { deposit: number; submit(card: CardArtifact): Promise<void> }) {
  const [loaded, setLoaded] = useState(false), [error, setError] = useState("");
  const submitRef = useRef(submit), hostRef = useRef<HTMLDivElement>(null);
  useEffect(() => { submitRef.current = submit; }, [submit]);
  useEffect(() => {
    if (!loaded || !window.MercadoPago) return;
    const key = process.env.NEXT_PUBLIC_MERCADO_PAGO_PUBLIC_KEY;
    if (!key) return;
    const host = hostRef.current;
    if (!host) return;
    // O Brick escreve num nó criado aqui, fora do controle do React; assim a
    // troca Pix/cartão nunca disputa com o React a remoção desses elementos.
    const container = document.createElement("div");
    container.id = `zaya-card-payment-${Math.random().toString(36).slice(2)}`;
    host.appendChild(container);
    let disposed = false, controller: Brick | undefined;
    let creation: Promise<Brick>;
    try {
      // Uma única instância do SDK por página: recriar a cada troca Pix/cartão
      // podia lançar erro síncrono e derrubar a página inteira.
      mercadoPago ??= new window.MercadoPago(key, { locale: "pt-BR" });
      creation = mercadoPago.bricks().create("cardPayment", container.id, { initialization: { amount: deposit / 100 }, callbacks: {
      onReady() {}, onError() { if (!disposed) setError("Não foi possível carregar o formulário seguro do cartão. Tente novamente."); },
      async onSubmit(data, additional) {
        if (!["credit_card", "debit_card"].includes(additional.paymentTypeId)) throw new Error("Confira o meio de pagamento.");
        // Never send transaction_amount, PAN, CVV or payer supplied by the Brick.
        await submitRef.current({ token: data.token, method: data.payment_method_id, type: additional.paymentTypeId as CardArtifact["type"], installments: data.installments });
      },
    } });
    } catch {
      container.remove();
      queueMicrotask(() => setError("O formulário do cartão está indisponível. Recarregue a página e tente novamente."));
      return;
    }
    void creation.then(value => { if (disposed) void value.unmount(); else controller = value; }).catch(() => { if (!disposed) setError("O formulário do cartão está indisponível. Tente novamente."); });
    return () => {
      disposed = true;
      const done = () => { container.remove(); };
      if (controller) void controller.unmount().catch(() => {}).finally(done); else done();
    };
  }, [loaded, deposit]);
  return <div><Script src="https://sdk.mercadopago.com/js/v2" strategy="afterInteractive" onReady={() => setLoaded(true)} onError={() => setError("Não foi possível carregar o pagamento seguro.")} />
    <p>As parcelas disponíveis serão apresentadas pelo Mercado Pago.</p>
    {!process.env.NEXT_PUBLIC_MERCADO_PAGO_PUBLIC_KEY && <p role="status">O pagamento com cartão ainda não está configurado neste ambiente.</p>}
    {error && <p role="alert">{error}</p>}<div ref={hostRef} />
  </div>;
}
// Qualquer falha do formulário do cartão fica contida aqui, sem derrubar a página.
export class CardPaymentBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  render() { return this.state.failed ? <p role="alert">O formulário do cartão travou. Recarregue a página para tentar de novo, ou pague com Pix.</p> : this.props.children; }
}
