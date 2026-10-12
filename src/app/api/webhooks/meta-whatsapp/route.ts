import { receiveWebhook, verifyWebhook } from "@/lib/notifications/webhook";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export function GET(request: Request) { return verifyWebhook(request); }
export function POST(request: Request) { return receiveWebhook(request); }
