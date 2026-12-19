import { readdirSync, readFileSync, statSync } from "fs";
import { join, resolve } from "path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

type Operador = { id: string; nome: string; papel: string; tipo: string; ativo: boolean };
const sessao = vi.hoisted(() => ({ operador: null as unknown, falha: false }));

vi.mock("@/lib/supabase/server", () => ({
  temSupabase: () => Boolean(process.env.NEXT_PUBLIC_SUPABASE_URL && process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY),
  createClient: async () => ({ auth: { getUser: async () => ({ data: { user: sessao.operador ? { id: "u1" } : null } }) } }),
}));
vi.mock("@/lib/auth/senha/supabase", () => ({
  buscarOperadorDoUsuario: async () => {
    if (sessao.falha) throw new Error("banco fora");
    return sessao.operador;
  },
}));

import { autenticarMcp } from "@/lib/mcp/autenticar";
import { exigirAcesso, exigirRotinaOuAcesso } from "@/lib/auth/rotas";
import { GET as mcpGet, POST as mcpPost } from "@/app/api/mcp/crm/route";
import { POST as whatsappPost } from "@/app/api/whatsapp/route";
import { GET as llmGet, POST as llmPost } from "@/app/api/agents/llm/route";
import { POST as tickPost } from "@/app/api/reciclador/tick/route";

const DEMOS = ["crm_demo_leitura", "crm_demo_escrita", "crm_demo_admin"];
const LOCAL = "localhost:3000";
const NO_AR = "crm.exemplo.com.br";

const operador = (papel: string, extra: Partial<Operador> = {}): Operador => ({ id: "o1", nome: "Pessoa", papel, tipo: "humano", ativo: true, ...extra });
function pedido(host: string, headers: Record<string, string> = {}, init: { method?: string; body?: unknown } = {}): NextRequest {
  return new NextRequest(`https://${host}/api/teste`, {
    method: init.method ?? (init.body ? "POST" : "GET"),
    headers: { host, ...headers },
    body: init.body ? JSON.stringify(init.body) : undefined,
  });
}
const bearer = (t: string) => ({ authorization: `Bearer ${t}` });
const ligarSupabase = () => {
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://exemplo.supabase.co");
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_ANON_KEY", "chave-ficticia");
};

beforeEach(() => {
  sessao.operador = null;
  sessao.falha = false;
  for (const v of ["NEXT_PUBLIC_SUPABASE_URL", "NEXT_PUBLIC_SUPABASE_ANON_KEY", "SUPABASE_SERVICE_ROLE_KEY", "CRON_SECRET", "CRM_MCP_TOKEN_LEITURA", "CRM_MCP_TOKEN_ESCRITA", "CRM_MCP_TOKEN_ADMIN"]) vi.stubEnv(v, "");
  vi.stubEnv("NODE_ENV", "production");
});
afterEach(() => vi.unstubAllEnvs());

describe("MCP: tokens de demonstração", () => {
  it("recusados no ar, pelos dois cabeçalhos e mesmo com host forjado", () => {
    for (const t of DEMOS) {
      for (const host of [NO_AR, LOCAL]) {
        expect(autenticarMcp(pedido(host, bearer(t)).headers)).toBeNull();
        expect(autenticarMcp(pedido(host, { "x-crm-mcp-token": t }).headers)).toBeNull();
      }
    }
  });

  it("recusados no ar mesmo copiados para a variável do servidor", () => {
    vi.stubEnv("CRM_MCP_TOKEN_ESCRITA", "crm_demo_escrita");
    expect(autenticarMcp(pedido(NO_AR, bearer("crm_demo_escrita")).headers)).toBeNull();
  });

  it("valem no modo demo do computador, cada um no seu nível", () => {
    vi.stubEnv("NODE_ENV", "development");
    expect(DEMOS.map((t) => autenticarMcp(pedido(LOCAL, bearer(t)).headers)?.nivel)).toEqual(["leitura", "escrita", "admin"]);
  });

  it("em desenvolvimento, recusados por túnel ou com banco ligado", () => {
    vi.stubEnv("NODE_ENV", "development");
    expect(autenticarMcp(pedido(NO_AR, bearer("crm_demo_admin")).headers)).toBeNull();
    expect(autenticarMcp(pedido("localhost.exemplo.com", bearer("crm_demo_admin")).headers)).toBeNull();
    expect(autenticarMcp(pedido(LOCAL, { ...bearer("crm_demo_admin"), "x-forwarded-host": NO_AR }).headers)).toBeNull();
    vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "chave-ficticia");
    expect(autenticarMcp(pedido(LOCAL, bearer("crm_demo_admin")).headers)).toBeNull();
  });

  it("token próprio entra no nível certo; errado, vazio ou nome de propriedade não entra", () => {
    vi.stubEnv("CRM_MCP_TOKEN_LEITURA", "token-ficticio-leitura");
    expect(autenticarMcp(pedido(NO_AR, bearer("token-ficticio-leitura")).headers)?.nivel).toBe("leitura");
    for (const t of ["token-ficticio", "", "constructor", "__proto__"]) expect(autenticarMcp(pedido(NO_AR, bearer(t)).headers)).toBeNull();
  });

  it("a rota responde 401 com a dica e não anuncia os tokens no ar", async () => {
    const r = await mcpPost(pedido(NO_AR, bearer("crm_demo_escrita"), { body: { tool: "crm_funil_resumo" } }));
    expect(r.status).toBe(401);
    expect((await r.json()).dica).toMatch(/IMPLEMENTAR/);
    expect(JSON.stringify(await (await mcpGet(pedido(NO_AR))).json())).not.toMatch(/crm_demo_/);
  });
});

describe("rotas internas: conta e papel", () => {
  it("no ar sem Supabase, fecha", async () => {
    expect((await exigirAcesso(pedido(NO_AR), "leitura"))?.status).toBe(401);
    expect((await exigirAcesso(pedido(LOCAL), "leitura"))?.status).toBe(401);
  });

  it("no modo demo do computador, abre", async () => {
    vi.stubEnv("NODE_ENV", "development");
    expect(await exigirAcesso(pedido(LOCAL), "dono")).toBeNull();
  });

  it("cada papel faz só o que pode", async () => {
    ligarSupabase();
    const status = async (papel: string) => {
      sessao.operador = operador(papel);
      const r = [];
      for (const a of ["leitura", "escrita", "dono"] as const) r.push((await exigirAcesso(pedido(NO_AR), a))?.status ?? 200);
      return r;
    };
    expect(await status("dono")).toEqual([200, 200, 200]);
    expect(await status("vendedor")).toEqual([200, 200, 403]);
    expect(await status("leitura")).toEqual([200, 403, 403]);
    expect(await status("bot")).toEqual([401, 401, 401]);
  });

  it("sem conta, inativo, IA, outro site e banco fora do ar são recusados", async () => {
    ligarSupabase();
    expect((await exigirAcesso(pedido(NO_AR), "leitura"))?.status).toBe(401);
    sessao.operador = operador("dono", { ativo: false });
    expect((await exigirAcesso(pedido(NO_AR), "leitura"))?.status).toBe(401);
    sessao.operador = operador("dono", { tipo: "ia" });
    expect((await exigirAcesso(pedido(NO_AR), "leitura"))?.status).toBe(401);
    sessao.operador = operador("dono");
    expect((await exigirAcesso(pedido(NO_AR, { "sec-fetch-site": "cross-site" }), "leitura"))?.status).toBe(403);
    sessao.falha = true;
    const erro = vi.spyOn(console, "error").mockImplementation(() => undefined);
    expect((await exigirAcesso(pedido(NO_AR), "leitura"))?.status).toBe(503);
    erro.mockRestore();
  });

  it("rotina: só com o segredo certo; origem forjada não libera; GET que executa não aceita conta", async () => {
    ligarSupabase();
    vi.stubEnv("CRON_SECRET", "segredo-ficticio");
    expect(await exigirRotinaOuAcesso(pedido(NO_AR, bearer("segredo-ficticio")), "dono", { soRotina: true })).toBeNull();
    expect((await exigirRotinaOuAcesso(pedido(NO_AR, bearer("errado")), "dono"))?.status).toBe(401);
    const forjado = pedido(NO_AR, { origin: `https://${NO_AR}`, referer: `https://${NO_AR}/`, "sec-fetch-site": "same-origin" }, { body: { limite: 1 } });
    expect((await tickPost(forjado)).status).toBe(401);
    sessao.operador = operador("dono");
    expect((await exigirRotinaOuAcesso(pedido(NO_AR), "dono", { soRotina: true }))?.status).toBe(401);
    expect(await exigirRotinaOuAcesso(pedido(NO_AR), "dono")).toBeNull();
  });

  it("enviar WhatsApp e trocar a chave de IA não passam sem conta; vendedor não troca chave", async () => {
    ligarSupabase();
    expect((await whatsappPost(pedido(NO_AR, {}, { body: { action: "send", to: "+550000000000", text: "x" } }))).status).toBe(401);
    expect((await llmPost(pedido(NO_AR, {}, { body: { clear: true } }))).status).toBe(401);
    expect((await llmGet(pedido(NO_AR))).status).toBe(401);
    sessao.operador = operador("vendedor");
    expect((await llmPost(pedido(NO_AR, {}, { body: { clear: true } }))).status).toBe(403);
    expect((await whatsappPost(pedido(NO_AR, {}, { body: { action: "save_key", apiKey: "x" } }))).status).toBe(403);
  });

  it("nenhuma função de rota fica sem trava", () => {
    const raiz = resolve(process.cwd(), "src/app/api");
    const listar = (d: string): string[] => readdirSync(d).flatMap((n) => (statSync(join(d, n)).isDirectory() ? listar(join(d, n)) : n === "route.ts" ? [join(d, n)] : []));
    // Têm proteção própria: entrada e conta, assinatura do webhook, token do MCP.
    const propria = /\/api\/(auth\/|whatsapp\/webhook\/|mcp\/crm\/)/;
    const rotas = listar(raiz).filter((f) => !propria.test(f.replaceAll("\\", "/")));
    expect(rotas.length).toBeGreaterThanOrEqual(10);
    for (const f of rotas) {
      const fonte = readFileSync(f, "utf8");
      const ajudante = /async function (rodar|handleUpdate)\([\s\S]*?\n}/.exec(fonte);
      for (const bloco of fonte.split(/(?=export async function )/).slice(1)) {
        const direto = /await exigir(RotinaOu)?Acesso\(req/.test(bloco);
        const porAjudante = Boolean(ajudante && /await exigir(RotinaOu)?Acesso\(req/.test(ajudante[0]) && bloco.includes(`return ${ajudante[1]}(`));
        expect(direto || porAjudante, `${f}: ${bloco.slice(0, 50)}`).toBe(true);
      }
    }
  });
});
