import { recoveryResponse } from "@/lib/admin/recovery-http";
// Historical route remains explicit; it cannot create or modify a customer draft.
export async function POST() {
  return recoveryResponse({message:"A decoração é um combo fechado. Confira suas fotos e o que está incluso na página da decoração."},410);
}
