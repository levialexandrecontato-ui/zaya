export const passwordGuidance = "Use de 12 a 256 caracteres, com letras maiúsculas, minúsculas, número e símbolo.";

export function validateNewPassword(password: unknown, confirmation: unknown): string | null {
  if (typeof password !== "string" || typeof confirmation !== "string") return "Preencha os dois campos de senha.";
  if (password !== confirmation) return "As senhas não coincidem. Confira os dois campos.";
  if (password.length < 12 || password.length > 256 || !/[a-z]/.test(password) || !/[A-Z]/.test(password) || !/[0-9]/.test(password) || !/[!@#$%^&*()_+\-=\[\]{};':"\\|<>?,./`~]/.test(password)) {
    return passwordGuidance;
  }
  return null;
}
