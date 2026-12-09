import "server-only";
import {randomBytes} from "node:crypto";
import {cookies} from "next/headers";
import type {NextRequest} from "next/server";
export async function cartReference(request:NextRequest){const jar=await cookies();let reference=jar.get("zaya-cart")?.value;
 if(!reference || !/^[a-f0-9]{64}$/.test(reference)){reference=randomBytes(32).toString("hex");jar.set("zaya-cart",reference,{httpOnly:true,secure:request.nextUrl.protocol==="https:",sameSite:"strict",path:"/api/cart",maxAge:7200});}return reference;
}
// Novo carrinho (cookie novo): usado quando o prazo interno do carrinho anterior acabou.
export async function renewCartReference(request:NextRequest){const jar=await cookies();const reference=randomBytes(32).toString("hex");
 jar.set("zaya-cart",reference,{httpOnly:true,secure:request.nextUrl.protocol==="https:",sameSite:"strict",path:"/api/cart",maxAge:7200});return reference;
}
