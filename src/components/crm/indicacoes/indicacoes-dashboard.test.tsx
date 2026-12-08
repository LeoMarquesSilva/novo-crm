// @vitest-environment jsdom
import { render, screen, within, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, expect, test, vi } from "vitest";

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn(), push: vi.fn() }), usePathname: () => "/crm/indicacoes", useSearchParams: () => new URLSearchParams() }));
vi.mock("@/lib/supabase/client", () => ({
  createSupabaseClient: () => {
    const canal = { on: () => canal, subscribe: () => canal };
    return { channel: () => canal, removeChannel: async () => undefined };
  },
}));

import { IndicacoesDashboard } from "@/components/crm/indicacoes/indicacoes-dashboard";
import type { UsuarioRevisao } from "@/components/crm/indicacoes/revisao-indicadores";
import type { IndicacaoRelatorio, RelatorioIndicacoes } from "@/lib/crm/indicacoes/relatorio";

vi.setConfig({ testTimeout: 20_000 });

const ADMIN: UsuarioRevisao = { appUserId: "admin-1", nome: "Admin", equipe: null, lider: false };
const GESTOR: UsuarioRevisao = { appUserId: "gestor-1", nome: "Giancarlo Zotini", equipe: "Cível", lider: true };

beforeEach(() => {
  vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ ok: true, eu: "gestor-1", revisoes: [] }), { status: 200 })));
});
afterEach(() => vi.unstubAllGlobals());

function indicacao(over: Partial<IndicacaoRelatorio>): IndicacaoRelatorio {
  return {
    dealId: "d1",
    indicador: { nome: "Antonio Pivato", tipo: "Consultor" },
    cliente: "METALCORE INDUSTRIA LTDA",
    grupo: "Grupo Metalcore",
    dataIndicacao: "2026-03-24",
    status: "Ganho",
    origemRd: "Tipo de Lead = Indicação",
    servicos: ["Reestruturação e Insolvência · Contencioso + Consultivo"],
    fonteServico: "Contrato no SharePoint",
    natureza: "Contencioso + Consultivo",
    instrumento: "Contrato novo",
    resumoObjeto: null,
    assinatura: "Assinado no D4Sign em 01/04/2026",
    documento: null,
    mudancasDepois: null,
    aditivosDepois: [],
    contratosAnterioresPasta: [],
    contratosAnterioresSioe: null,
    rateioSioe: null,
    rateioRd: null,
    inicioCobranca: "2026-04-10",
    modalidade: "mensais",
    recebido: 1000,
    abertoVencido: 0,
    recebidoPorArea: [],
    pastasVios: [],
    repasses: null,
    divergencias: null,
    pendencias: [],
    areasAnaliseRd: [],
    captadorRd: null,
    solicitanteRd: null,
    linkRd: "https://crm.rdstation.com/app/deals/d1",
    pastasSharepoint: [],
    responsavel: { equipe: "Cível", lider: "Giancarlo Zotini", motivo: "Solicitado por Giancarlo Murta Zotini (Cível)" },
    ...over,
  };
}

function relatorio(indicacoes: IndicacaoRelatorio[]): RelatorioIndicacoes {
  return {
    carga: { geradoEm: "2026-12-02T18:05:38Z", carregadoEm: "2026-12-02T18:27:13Z", periodoInicio: "2024-12-02", periodoFim: "2026-12-02", auditoria: null },
    indicacoes,
    repasses: [],
    pessoas: {},
    logosClientes: {},
  };
}

test("no ranking, quem não trouxe cliente mostra o nome do lead e a situação (perdido ou em andamento)", async () => {
  const user = userEvent.setup();
  render(
    <IndicacoesDashboard
      error={null}
      usuario={ADMIN}
      relatorio={relatorio([
        indicacao({}),
        indicacao({ dealId: "p1", indicador: { nome: "Caroline Kherlakian", tipo: "(sem tipo)" }, status: "Perdido", cliente: "ANOBRIL ANODIZAÇÃO LTDA.", grupo: null, recebido: 0, servicos: [] }),
        indicacao({ dealId: "a1", indicador: { nome: "Isabelle", tipo: "(sem tipo)" }, status: "Em andamento", cliente: "PRO COLCHOES MS LTDA", grupo: null, recebido: 0, servicos: [] }),
        indicacao({ dealId: "p2", status: "Perdido", cliente: "DMD ENGENHARIA LTDA.", grupo: null, recebido: 0, servicos: [] }),
      ])}
    />,
  );

  const tabela = screen.getByRole("heading", { name: "Ranking de quem indica" }).closest("section")!.querySelector("table")!;
  // por padrão o ranking mostra só quem trouxe cliente; "Ver todos" traz os demais
  await user.click(screen.getByRole("button", { name: /Ver todos/ }));
  const linha = (nome: string) => within(tabela).getAllByRole("row").find((r) => r.textContent?.includes(nome))!;

  expect(linha("Caroline Kherlakian")).toHaveTextContent("ANOBRIL ANODIZAÇÃO LTDA.");
  expect(linha("Caroline Kherlakian")).toHaveTextContent("Perdido");
  expect(linha("Isabelle")).toHaveTextContent("PRO COLCHOES MS LTDA");
  expect(linha("Isabelle")).toHaveTextContent("Em andamento");
  // quem tem cliente ganho mantém os logos e ganha a contagem do que não virou cliente
  expect(linha("Antonio Pivato")).toHaveTextContent("1 perdida");
  expect(linha("Antonio Pivato")).not.toHaveTextContent("DMD ENGENHARIA");
});

test("gestor de área vê a tela sem repasses e abre na revisão de quem indica", async () => {
  window.localStorage.setItem("crm:tour-revisao-indicacoes:v1:gestor-1", "1");
  const user = userEvent.setup();
  render(
    <IndicacoesDashboard
      error={null}
      usuario={GESTOR}
      verRepasses={false}
      relatorio={relatorio([indicacao({ areasAnaliseRd: ["Cível"] }), indicacao({ dealId: "p1", indicador: { nome: "Wagner Sotello", tipo: "Outros parceiros" }, status: "Perdido", recebido: 0, servicos: [], areasAnaliseRd: ["Cível"] })])}
    />,
  );

  // sem a aba nem o número de repasses
  expect(screen.queryByRole("tab", { name: /Repasses/ })).not.toBeInTheDocument();
  expect(screen.queryByText(/Repasses pagos/)).not.toBeInTheDocument();
  // abre direto na revisão (aba no topo, com quanto falta), sem os filtros e números do relatório
  const abaRevisao = screen.getByRole("tab", { name: /Revisar quem indica/, selected: true });
  await waitFor(() => expect(abaRevisao).toHaveTextContent("2 a fazer"));
  expect(screen.queryByRole("region", { name: "Contexto, busca e filtros" })).not.toBeInTheDocument();
  expect(screen.queryByText("Revise quem indicou os leads da sua equipe")).not.toBeInTheDocument();
  expect(await screen.findByRole("region", { name: "Revisão de Antonio Pivato" })).toBeInTheDocument();
  expect(screen.getByRole("button", { name: /^Wagner Sotello, Outros parceiros/ })).toBeInTheDocument();

  // no ranking, a coluna de repasses some
  await user.click(screen.getByRole("tab", { name: "Quem indica" }));
  const tabela = screen.getByRole("heading", { name: "Ranking de quem indica" }).closest("section")!.querySelector("table")!;
  expect(within(tabela).queryByRole("columnheader", { name: /Repasses/ })).not.toBeInTheDocument();
  expect(within(tabela).getByRole("columnheader", { name: /Honorários/ })).toBeInTheDocument();

  // fora da revisão, um aviso no topo diz quanto falta e leva de volta
  expect(screen.getByText("Revise quem indicou os leads da sua equipe")).toBeInTheDocument();
  expect(screen.getByText("· 2 pessoas faltam", { exact: false })).toBeInTheDocument();
  await user.click(screen.getByRole("button", { name: /Ir para a revisão/ }));
  expect(screen.getByRole("tab", { name: /Revisar quem indica/, selected: true })).toBeInTheDocument();
});

test("admin continua vendo a aba e o número de repasses", () => {
  render(<IndicacoesDashboard error={null} usuario={ADMIN} relatorio={relatorio([indicacao({})])} />);
  expect(screen.queryByText("Revise quem indicou os leads da sua equipe")).not.toBeInTheDocument();
  expect(screen.getByRole("tab", { name: /Repasses/ })).toBeInTheDocument();
  expect(screen.getByText(/Repasses pagos/)).toBeInTheDocument();
  expect(screen.getByRole("tab", { name: "Quem indica", selected: true })).toBeInTheDocument();
});
