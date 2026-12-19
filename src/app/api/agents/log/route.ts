import { NextRequest, NextResponse } from "next/server";
import { exigirRotinaOuAcesso } from "@/lib/auth/rotas";
import { lerLogAgentes } from "@/lib/agents/log";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET(req: NextRequest) {
  const recusado = await exigirRotinaOuAcesso(req, "leitura");
  if (recusado) return recusado;
  const limite = Number(req.nextUrl.searchParams.get("limite"));
  return NextResponse.json({ ok: true, decisoes: lerLogAgentes(Number.isFinite(limite) && limite > 0 ? limite : 100) });
}
