import { NextRequest, NextResponse } from "next/server";
import { exigirRotinaOuAcesso } from "@/lib/auth/rotas";
import { executarTickReciclador } from "@/lib/reciclador";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET(req: NextRequest) {
  const recusado = await exigirRotinaOuAcesso(req, "dono", { soRotina: true });
  if (recusado) return recusado;

  try {
    const campanhaId = req.nextUrl.searchParams.get("campanhaId") || undefined;
    const limiteRaw = Number(req.nextUrl.searchParams.get("limite"));
    const limite = Number.isFinite(limiteRaw) && limiteRaw > 0 ? limiteRaw : undefined;
    const ignorarJanela = req.nextUrl.searchParams.get("ignorarJanela") === "1";

    const resultado = await executarTickReciclador({
      campanhaId,
      limite,
      ignorarJanela,
    });
    return NextResponse.json({ ok: true, ...resultado, resultado });
  } catch (e) {
    return NextResponse.json(
      { ok: false, erro: e instanceof Error ? e.message : "Erro ao executar tick do Reciclador." },
      { status: 500 },
    );
  }
}

export async function POST(req: NextRequest) {
  const recusado = await exigirRotinaOuAcesso(req, "dono");
  if (recusado) return recusado;

  try {
    const body = await req.json().catch(() => ({}));
    const campanhaId = typeof body.campanhaId === "string" && body.campanhaId.trim() ? body.campanhaId.trim() : undefined;
    const limiteRaw = Number(body.limite);
    const limite = Number.isFinite(limiteRaw) && limiteRaw > 0 ? limiteRaw : undefined;
    const ignorarJanela = body.ignorarJanela === true;

    const resultado = await executarTickReciclador({
      campanhaId,
      limite,
      ignorarJanela,
    });
    return NextResponse.json({ ok: true, ...resultado, resultado });
  } catch (e) {
    return NextResponse.json(
      { ok: false, erro: e instanceof Error ? e.message : "Erro ao executar tick do Reciclador." },
      { status: 500 },
    );
  }
}
