import { modoDemoLocal, segredoConfere } from "@/lib/auth/modo-demo";
import type { CrmMcpNivel } from "./niveis";

export type SessaoMcp = { nivel: CrmMcpNivel; nome: string };

/** Públicos no repositório: só valem no modo demo do próprio computador. */
export const TOKENS_DEMO: Record<string, SessaoMcp> = {
  crm_demo_leitura: { nivel: "leitura", nome: "demo-leitura" },
  crm_demo_escrita: { nivel: "escrita", nome: "demo-escrita" },
  crm_demo_admin: { nivel: "admin", nome: "demo-admin" },
};

const TOKENS_PROPRIOS: { env: string; nivel: CrmMcpNivel }[] = [
  { env: "CRM_MCP_TOKEN_ADMIN", nivel: "admin" },
  { env: "CRM_MCP_TOKEN_ESCRITA", nivel: "escrita" },
  { env: "CRM_MCP_TOKEN_LEITURA", nivel: "leitura" },
];

export function tokenRecebido(headers: Headers): string | null {
  const auth = headers.get("authorization") ?? "";
  const raw = auth.startsWith("Bearer ") ? auth.slice(7).trim() : headers.get("x-crm-mcp-token")?.trim();
  return raw || null;
}

export function ehTokenDemo(token: string): boolean {
  return Object.hasOwn(TOKENS_DEMO, token);
}

export function autenticarMcp(headers: Headers): SessaoMcp | null {
  const raw = tokenRecebido(headers);
  if (!raw) return null;
  // Vem antes dos próprios: um token de demonstração copiado para o .env continua sendo público.
  if (ehTokenDemo(raw)) return modoDemoLocal(headers) ? TOKENS_DEMO[raw] : null;
  for (const { env, nivel } of TOKENS_PROPRIOS) {
    const v = process.env[env]?.trim();
    if (v && segredoConfere(raw, v)) return { nivel, nome: nivel };
  }
  return null;
}
