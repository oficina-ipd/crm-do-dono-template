import { createHash, timingSafeEqual } from "crypto";

const HOSTS_LOCAIS = new Set(["localhost", "127.0.0.1", "[::1]"]);

function hostLocal(valor: string): boolean {
  return HOSTS_LOCAIS.has(valor.trim().toLowerCase().replace(/:\d+$/, ""));
}

/**
 * Modo demo no próprio computador: `npm run dev`, aberto por localhost e sem banco ligado.
 * É o único caso em que as rotas respondem sem login e aceitam os tokens de demonstração.
 * Servidor publicado nunca entra aqui.
 */
export function modoDemoLocal(headers: Headers): boolean {
  if (process.env.NODE_ENV !== "development") return false;
  if (process.env.NEXT_PUBLIC_SUPABASE_URL?.trim() || process.env.SUPABASE_SERVICE_ROLE_KEY?.trim()) return false;
  const host = headers.get("host");
  if (!host || !hostLocal(host)) return false;
  const repassado = headers.get("x-forwarded-host");
  return !repassado || repassado.split(",").every(hostLocal);
}

/** Compara segredos sem revelar, pelo tempo de resposta, quantos caracteres bateram. */
export function segredoConfere(recebido: string, esperado: string): boolean {
  const h = (v: string) => createHash("sha256").update(v).digest();
  return timingSafeEqual(h(recebido), h(esperado));
}
