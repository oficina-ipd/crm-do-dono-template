import { NextResponse } from "next/server";
import { modoDemoLocal, segredoConfere } from "@/lib/auth/modo-demo";
import { operadorPodeEntrar, type OperadorDaSessao } from "@/lib/auth/senha/mensagens";
import { buscarOperadorDoUsuario } from "@/lib/auth/senha/supabase";
import { createClient, temSupabase } from "@/lib/supabase/server";

/** leitura: qualquer operador · escrita: dono ou vendedor · dono: só o dono. */
export type Acesso = "leitura" | "escrita" | "dono";

const PAPEIS: Record<Acesso, readonly string[]> = {
  leitura: ["dono", "vendedor", "leitura"],
  escrita: ["dono", "vendedor"],
  dono: ["dono"],
};

function recusa(erro: string, code: string, status: number): NextResponse {
  return NextResponse.json({ ok: false, erro, code }, { status, headers: { "Cache-Control": "no-store" } });
}

async function operadorDaSessao(): Promise<OperadorDaSessao | null> {
  const supabase = await createClient();
  const { data } = await supabase.auth.getUser();
  return data.user ? buscarOperadorDoUsuario(supabase, data.user.id) : null;
}

/**
 * Trava das rotas internas. Devolve a recusa pronta, ou null quando o pedido pode seguir:
 *   const recusado = await exigirAcesso(req, "escrita");
 *   if (recusado) return recusado;
 * Toda rota nova em src/app/api passa por aqui (tests/unit/rotas-acesso.test.ts confere).
 */
export async function exigirAcesso(req: Request, acesso: Acesso): Promise<NextResponse | null> {
  if (modoDemoLocal(req.headers)) return null;
  if (req.headers.get("sec-fetch-site") === "cross-site") return recusa("Pedido recusado. Recarregue a página e tente de novo.", "origem", 403);
  if (!temSupabase()) return recusa("Ligue o Supabase e entre com a sua conta para usar esta parte do CRM.", "sem_supabase", 401);
  let operador: OperadorDaSessao | null;
  try {
    operador = await operadorDaSessao();
  } catch (e) {
    console.error("[acesso] leitura da sessão falhou", e instanceof Error ? e.message : "erro");
    return recusa("Não conseguimos conferir a sua conta agora. Tente de novo.", "indisponivel", 503);
  }
  if (!operador || !operadorPodeEntrar(operador)) return recusa("Entre com a sua conta para continuar. Abra a página de entrada do CRM.", "sem_sessao", 401);
  if (!PAPEIS[acesso].includes(operador.papel)) {
    return recusa(acesso === "dono" ? "Só o dono do CRM pode fazer isto." : "O seu acesso é só de leitura.", "sem_permissao", 403);
  }
  return null;
}

/**
 * Rotas que uma rotina também chama: vale `Authorization: Bearer $CRON_SECRET` ou a conta de um
 * operador. Um GET que executa algo (`soRotina`) não aceita conta: um link clicado não dispara nada.
 */
export async function exigirRotinaOuAcesso(req: Request, acesso: Acesso, opcoes?: { soRotina?: boolean }): Promise<NextResponse | null> {
  const segredo = process.env.CRON_SECRET?.trim();
  const auth = req.headers.get("authorization") ?? "";
  if (segredo && segredoConfere(auth, `Bearer ${segredo}`)) return null;
  if (opcoes?.soRotina && !modoDemoLocal(req.headers)) return recusa("Não autorizado.", "rotina", 401);
  return exigirAcesso(req, acesso);
}
