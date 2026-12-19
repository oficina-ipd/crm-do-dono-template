import { NextRequest, NextResponse } from "next/server";
import { exigirRotinaOuAcesso } from "@/lib/auth/rotas";
import { lerSugestoesPilot } from "@/lib/agents/pilot-tick";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/** Sugestões de follow-up pendentes que o Pilot preparou (nada foi enviado). */
export async function GET(req: NextRequest) {
  const recusado = await exigirRotinaOuAcesso(req, "leitura");
  if (recusado) return recusado;
  return NextResponse.json({ ok: true, sugestoes: lerSugestoesPilot().filter((s) => s.status === "pendente") });
}
