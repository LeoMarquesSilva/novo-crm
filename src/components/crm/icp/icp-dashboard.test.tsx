// @vitest-environment jsdom
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, expect, test, vi } from "vitest";

const refresh = vi.fn();

vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh }),
}));

import { IcpDashboard } from "@/components/crm/icp/icp-dashboard";
import { icpFixtureData } from "@/components/crm/icp/icp-test-fixture";

// A tela é grande: na suíte completa (jsdom em paralelo) os cliques passam dos 5 s padrão.
vi.setConfig({ testTimeout: 20_000 });

beforeEach(() => {
  refresh.mockReset();
});

afterEach(() => {
  vi.unstubAllGlobals();
});

test("mostra as abas e o Resumo por padrão", () => {
  render(<IcpDashboard data={icpFixtureData()} error={null} />);

  const tabs = screen.getAllByRole("tab").map((t) => t.textContent);
  for (const label of ["Resumo", "Carteira", "Clientes", "Inadimplência", "Marketing", "Pauta comercial"]) {
    expect(tabs).toContain(label);
  }
  expect(screen.getByRole("tab", { name: "Resumo" })).toHaveAttribute("aria-selected", "true");
  expect(screen.getByText("O cliente ideal em uma frase")).toBeInTheDocument();
  expect(screen.getByRole("button", { name: "Recalcular" })).toBeInTheDocument();
  // O título da página é do CrmPageHeader, não deste componente.
  expect(screen.queryByRole("heading", { level: 1 })).not.toBeInTheDocument();
});

test("na aba Clientes, lista os grupos A e B por padrão e abre o detalhe do grupo", async () => {
  const user = userEvent.setup();
  render(<IcpDashboard data={icpFixtureData()} error={null} />);
  // Só a aba ativa é montada (como no original): a lista não existe antes do clique.
  expect(screen.queryByRole("heading", { name: "Grupos de clientes" })).not.toBeInTheDocument();

  await user.click(screen.getByRole("tab", { name: "Clientes" }));

  expect(screen.getByRole("tab", { name: "Clientes" })).toHaveAttribute("aria-selected", "true");
  expect(screen.getByRole("heading", { name: "Grupos de clientes" })).toBeInTheDocument();
  const alfa = screen.getByRole("button", { name: "Alfa" });
  expect(screen.getByRole("button", { name: "Beta" })).toBeInTheDocument();
  // Faixas C e D ficam fora do filtro padrão.
  expect(screen.queryByRole("button", { name: "Gama" })).not.toBeInTheDocument();
  expect(screen.getByText("2 grupos")).toBeInTheDocument();

  await user.click(alfa);
  expect(alfa).toHaveAttribute("aria-expanded", "true");
  expect(screen.getByText("Sócios administradores")).toBeInTheDocument();
  expect(screen.getByText("Maria da Silva")).toBeInTheDocument();
  expect(screen.getByText("CNPJ 12.345.678/0001-90")).toBeInTheDocument();

  // Ligar a faixa C traz o Gama para a lista.
  await user.click(screen.getByRole("button", { name: /Faixa C/ }));
  expect(screen.getByRole("button", { name: "Gama" })).toBeInTheDocument();
});

test("na aba Serviços, a planilha filtra por indicador, área e busca e abre o painel do grupo", async () => {
  const user = userEvent.setup();
  render(<IcpDashboard data={icpFixtureData()} error={null} />);
  await user.click(screen.getByRole("tab", { name: "Serviços" }));

  // Fixture: só o Alfa tem contrato lido (R$ 250 mil de R$ 388 mil); o Beta não teve a pasta achada; Gama e Delta não foram procurados.
  const kpis = screen.getByRole("region", { name: "Indicadores dos serviços contratados" });
  const lido = within(kpis).getByRole("button", { name: /^Contrato lido/ });
  expect(lido).toHaveTextContent("1 de 4 grupos");
  expect(lido).toHaveTextContent("64% da receita de 12 meses");

  const table = screen.getByRole("table", { name: "Serviços contratados" });
  const bodyRows = () => within(table).getAllByRole("row").slice(1);
  // vigentes do Alfa (Insolvência e Trabalhista) + Cível pago sem contrato (o cível do contrato está encerrado) + 3 grupos sem contrato lido
  expect(bodyRows()).toHaveLength(6);

  await user.click(within(kpis).getByRole("button", { name: /Áreas pagas sem contrato/ }));
  expect(bodyRows()).toHaveLength(1);
  expect(bodyRows()[0]).toHaveTextContent("Cível");
  expect(bodyRows()[0]).toHaveTextContent("o contrato lido não cita a área");

  await user.click(screen.getByRole("button", { name: "Limpar filtros" }));
  await user.click(within(screen.getByRole("group", { name: "Área" })).getByRole("button", { name: /Trabalhista/ }));
  expect(bodyRows()).toHaveLength(1);
  expect(bodyRows()[0]).toHaveTextContent("Defesa em reclamações trabalhistas (até 30 processos)");

  await user.click(screen.getByRole("button", { name: "Limpar filtros" }));
  await user.type(screen.getByRole("searchbox", { name: "Buscar grupo ou serviço" }), "reestrutura");
  expect(bodyRows()).toHaveLength(1);

  await user.click(bodyRows()[0]);
  const sheet = await screen.findByRole("dialog");
  expect(within(sheet).getByRole("heading", { name: "Alfa" })).toBeInTheDocument();
  expect(within(sheet).getByText("Honorários pagos por área em 12 meses × contrato")).toBeInTheDocument();
  expect(within(sheet).getByText("sem contrato lido")).toBeInTheDocument();
  // painel lateral mostra todos os documentos: o de 2025 com link, o de 2022 (sem link) como texto
  expect(within(sheet).getByRole("link", { name: /Contrato de 01\/02\/2025/ })).toHaveAttribute("href", "https://exemplo.sharepoint.com/contrato-alfa.pdf");
  expect(within(sheet).getByText("Contrato de 10/05/2022")).toBeInTheDocument();
});

test("na ficha do grupo, mostra os serviços do contrato, os documentos e a área paga sem contrato", async () => {
  const user = userEvent.setup();
  render(<IcpDashboard data={icpFixtureData()} error={null} />);
  await user.click(screen.getByRole("tab", { name: "Clientes" }));
  await user.click(screen.getByRole("button", { name: "Alfa" }));

  expect(screen.getByText("Defesa em reclamações trabalhistas (até 30 processos)")).toBeInTheDocument();
  expect(screen.getByText("Paga em 12 meses sem a área no contrato lido")).toBeInTheDocument();
  expect(screen.getByRole("link", { name: /Contrato de 01\/02\/2025/ })).toHaveAttribute("href", "https://exemplo.sharepoint.com/contrato-alfa.pdf");
  expect(screen.getByRole("link", { name: "12. ALFA EMBALAGENS" })).toHaveAttribute("href", "https://exemplo.sharepoint.com/alfa");

  await user.click(screen.getByRole("button", { name: "Beta" }));
  expect(screen.getByText("Pasta do cliente não achada em 3. CLIENTES no SharePoint.")).toBeInTheDocument();
});

test("ordena a lista de clientes pelo nome", async () => {
  const user = userEvent.setup();
  render(<IcpDashboard data={icpFixtureData()} error={null} />);
  await user.click(screen.getByRole("tab", { name: "Clientes" }));

  const table = screen.getByRole("table");
  const names = () =>
    within(table)
      .getAllByRole("button", { expanded: false })
      .map((b) => b.textContent);
  expect(names()).toEqual(["Alfa", "Beta"]);

  await user.click(within(table).getByRole("button", { name: /^Grupo/ }));
  expect(names()).toEqual(["Alfa", "Beta"]);
  await user.click(within(table).getByRole("button", { name: /^Grupo/ }));
  expect(names()).toEqual(["Beta", "Alfa"]);
});

test("as demais abas renderizam sem erro", async () => {
  const user = userEvent.setup();
  render(<IcpDashboard data={icpFixtureData()} error={null} />);

  await user.click(screen.getByRole("tab", { name: "Carteira" }));
  expect(screen.getByRole("heading", { name: "Faixas da carteira" })).toBeInTheDocument();
  expect(screen.getByRole("heading", { name: "Quem está em cada bloco" })).toBeInTheDocument();
  const contractPanel = screen.getByRole("heading", { name: "Tipo de contrato" }).closest("section")!;
  // Fixture: Alfa e Delta pagam HONORÁRIOS MENSAIS; Beta, SPOT; Gama, DE ÊXITO.
  const planRows = within(contractPanel).getAllByRole("row").slice(1);
  expect(planRows.map((row) => within(row).getAllByRole("cell")[0].textContent)).toEqual([
    "HONORÁRIOS MENSAIS",
    "HONORÁRIOS SPOT",
    "HONORÁRIOS DE ÊXITO",
  ]);

  // Lista dos blocos: opção "Todos", tipo de contrato por grupo e linha que expande.
  const list = screen.getByRole("heading", { name: "Quem está em cada bloco" }).closest("section")!;
  await user.click(within(list).getByRole("tab", { name: /^Todos \(\d+\)$/ }));
  expect(within(list).getByText(/^Todos os \d+ clientes que pagaram/)).toBeInTheDocument();
  const alfaButton = within(list).getByRole("button", { name: "Alfa" });
  expect(alfaButton).toHaveAttribute("aria-expanded", "false");
  await user.click(alfaButton);
  expect(alfaButton).toHaveAttribute("aria-expanded", "true");
  expect(within(list).getByText("Tipo de contrato (plano de contas)")).toBeInTheDocument();
  expect(within(list).getAllByText("HONORÁRIOS MENSAIS").length).toBeGreaterThan(0);

  await user.click(screen.getByRole("tab", { name: "Marketing" }));
  expect(screen.getByRole("heading", { name: "Quem segue a página no LinkedIn" })).toBeInTheDocument();

  await user.click(screen.getByRole("tab", { name: "Pauta comercial" }));
  expect(screen.getByRole("heading", { name: "Área institucional" })).toBeInTheDocument();
  expect(screen.getAllByText("também em Produtos").length).toBeGreaterThan(0);
});

test("na Carteira, a tabela de faixas tem receita média por hora, a linha do escritório e ordena pelo cabeçalho", async () => {
  const user = userEvent.setup();
  const data = icpFixtureData();
  render(<IcpDashboard data={data} error={null} />);
  await user.click(screen.getByRole("tab", { name: "Carteira" }));

  expect(screen.getByText("Receita média por hora")).toBeInTheDocument();
  const tiersPanel = screen.getByRole("heading", { name: "Faixas da carteira" }).closest("section")!;
  expect(within(tiersPanel).getByText("Escritório todo")).toBeInTheDocument();

  const ticketHeader = within(tiersPanel).getByRole("columnheader", { name: /Ticket\/mês/ });
  await user.click(within(ticketHeader).getByRole("button", { name: "Ticket/mês" }));
  expect(ticketHeader).toHaveAttribute("aria-sort", "ascending");
  const cheapest = [...data.tiers].sort((a, b) => a.avgMonthly - b.avgMonthly)[0];
  const firstRow = within(tiersPanel).getAllByRole("row")[1];
  expect(firstRow).toHaveTextContent(cheapest.range);

  await user.click(within(ticketHeader).getByRole("button", { name: "Ticket/mês" }));
  expect(ticketHeader).toHaveAttribute("aria-sort", "descending");
});

test("a aba Inadimplência mostra o atraso por faixa, quem não pagou em 12 meses e a lista de quem deve", async () => {
  const user = userEvent.setup();
  render(<IcpDashboard data={icpFixtureData()} error={null} />);
  await user.click(screen.getByRole("tab", { name: "Inadimplência" }));

  // Fixture: Alfa (A) deve R$ 7 mil, Gama (C) R$ 20 mil e Ômega, sem pagamento em 12 meses, R$ 15 mil.
  const kpis = screen.getByRole("region", { name: "Indicadores de inadimplência" });
  expect(within(kpis).getByText("R$ 42 mil")).toBeInTheDocument();
  expect(within(kpis).getByText("R$ 15 mil")).toBeInTheDocument();
  const tiersPanel = screen.getByRole("heading", { name: "Atraso por faixa" }).closest("section")!;
  expect(within(tiersPanel).getByText("Pagantes (A a E)")).toBeInTheDocument();
  expect(within(tiersPanel).getByText("Escritório todo")).toBeInTheDocument();
  expect(within(tiersPanel).getAllByText("Sem pagamento em 12 meses").length).toBeGreaterThan(0);
  expect(screen.getByRole("heading", { name: "Tempo de atraso e áreas" })).toBeInTheDocument();

  const list = screen.getByRole("heading", { name: "Quem deve" }).closest("section")!;
  const table = within(list).getByRole("table");
  const names = () =>
    within(table)
      .getAllByRole("row")
      .slice(1)
      .map((row) => within(row).getAllByRole("cell")[0].querySelector("p")?.textContent);
  expect(names()).toEqual(["Gama", "Ômega", "Alfa"]);
  expect(within(table).getByText("Não pagou nada em 12 meses")).toBeInTheDocument();

  await user.click(within(table).getByRole("button", { name: "Grupo" }));
  expect(names()).toEqual(["Alfa", "Gama", "Ômega"]);

  // Desligar o filtro de quem não pagou tira o Ômega da lista.
  await user.click(within(list).getByRole("button", { name: /Sem pagamento em 12 meses/ }));
  expect(names()).toEqual(["Alfa", "Gama"]);
});

test("sem conexão com o ORQESTRAI, a aba Marketing avisa em vez de mostrar painéis vazios", async () => {
  const user = userEvent.setup();
  render(<IcpDashboard data={{ ...icpFixtureData(), marketingAvailable: false }} error={null} />);

  expect(screen.getByText("sem conexão com o ORQESTRAI neste ambiente")).toBeInTheDocument();
  await user.click(screen.getByRole("tab", { name: "Marketing" }));
  expect(screen.getByRole("alert")).toHaveTextContent("Dados de marketing indisponíveis neste ambiente");
});

test("Recalcular faz POST em /api/crm/icp/refresh e atualiza a página", async () => {
  const fetchMock = vi.fn(async () => new Response(JSON.stringify({ ok: true }), { status: 200 }));
  vi.stubGlobal("fetch", fetchMock);
  const user = userEvent.setup();
  render(<IcpDashboard data={icpFixtureData()} error={null} />);

  await user.click(screen.getByRole("button", { name: "Recalcular" }));

  expect(fetchMock).toHaveBeenCalledWith("/api/crm/icp/refresh", { method: "POST", credentials: "include" });
  await waitFor(() => expect(refresh).toHaveBeenCalledTimes(1));
  expect(screen.queryByRole("alert")).not.toBeInTheDocument();
});

test("mostra o erro devolvido pela API ao recalcular", async () => {
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => new Response(JSON.stringify({ ok: false, error: "VIOS fora do ar." }), { status: 502 })),
  );
  const user = userEvent.setup();
  render(<IcpDashboard data={icpFixtureData()} error={null} />);

  await user.click(screen.getByRole("button", { name: "Recalcular" }));

  expect(await screen.findByRole("alert")).toHaveTextContent("VIOS fora do ar.");
  expect(refresh).not.toHaveBeenCalled();
});

test("sem dados, mostra o erro do cálculo e permite tentar de novo", () => {
  render(<IcpDashboard data={null} error="Falha ao consultar o VIOS." />);

  expect(screen.getByText("O ICP não pôde ser calculado.")).toBeInTheDocument();
  expect(screen.getByText("Falha ao consultar o VIOS.")).toBeInTheDocument();
  expect(screen.getByRole("button", { name: "Tentar de novo" })).toBeEnabled();
  expect(screen.queryByRole("tab")).not.toBeInTheDocument();
});
