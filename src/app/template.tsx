import { ViewTransition, type ReactNode } from "react";

// Cada página entra e sai com animação: avançar (abrir um kit, ir ao pagamento)
// desliza para a esquerda; voltar desliza para a direita; o resto faz um esmaecer suave.
const motion = { "nav-forward": "nav-forward", "nav-back": "nav-back", default: "page" };

export default function Template({ children }: { children: ReactNode }) {
  return <ViewTransition enter={motion} exit={motion} default="none">{children}</ViewTransition>;
}
