// @vitest-environment jsdom
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { expect, test, vi } from "vitest";

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn(), push: vi.fn() }), usePathname: () => "/crm/indicacoes", useSearchParams: () => new URLSearchParams() }));

import { IndicacoesDashboard } from "@/components/crm/indicacoes/indicacoes-dashboard";
import type { IndicacaoRelatorio, RelatorioIndicacoes } from "@/lib/crm/indicacoes/relatorio";

vi.setConfig({ testTimeout: 20_000 });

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
