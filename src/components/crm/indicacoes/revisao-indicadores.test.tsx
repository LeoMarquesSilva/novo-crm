// @vitest-environment jsdom
import { act, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, expect, test, vi } from "vitest";

import { TooltipProvider } from "@/components/ui/tooltip";
import type { IndicacaoRelatorio } from "@/lib/crm/indicacoes/relatorio";
import type { RevisaoIndicador } from "@/lib/crm/indicacoes/revisao";

// Realtime falso: guarda o callback para o teste simular "outro gestor salvou".
const realtime = vi.hoisted(() => ({ avisar: null as null | (() => void) }));
vi.mock("@/lib/supabase/client", () => ({
  createSupabaseClient: () => {
    const canal = {
      on: (_e: string, _f: unknown, cb: () => void) => {
        realtime.avisar = cb;
        return canal;
      },
      subscribe: (cb: (s: string) => void) => {
        cb("SUBSCRIBED");
        return canal;
      },
    };
    return { channel: () => canal, removeChannel: async () => undefined };
  },
}));

import { AbaRevisao, type UsuarioRevisao } from "./revisao-indicadores";

vi.setConfig({ testTimeout: 20_000 });

function indicacao(over: Partial<IndicacaoRelatorio>): IndicacaoRelatorio {
  return {
    dealId: "d1",
    indicador: { nome: "ANTONIO PIVATO", tipo: "Consultor" },
    cliente: "METALCORE INDUSTRIA LTDA",
    grupo: "Grupo Metalcore",
    dataIndicacao: "2026-03-24",
    status: "Ganho",
    origemRd: "Tipo de Lead = Indicação",
    servicos: [],
    fonteServico: null,
    natureza: null,
    instrumento: null,
    resumoObjeto: null,
    assinatura: null,
    documento: null,
    mudancasDepois: null,
    aditivosDepois: [],
    contratosAnterioresPasta: [],
    contratosAnterioresSioe: null,
    rateioSioe: null,
    rateioRd: null,
    inicioCobranca: null,
    modalidade: null,
    recebido: 0,
    abertoVencido: 0,
    recebidoPorArea: [],
    pastasVios: [],
    repasses: null,
    divergencias: null,
    pendencias: [],
    areasAnaliseRd: ["Cível"],
    captadorRd: null,
    solicitanteRd: null,
    linkRd: "https://crm.rdstation.com/app/deals/d1",
    pastasSharepoint: [],
    responsavel: { equipe: "Cível", lider: "Giancarlo Zotini", motivo: "Solicitado por Giancarlo Murta Zotini (Cível)" },
    ...over,
  };
}

const EU: UsuarioRevisao = { appUserId: "eu", nome: "Giancarlo Zotini", equipe: "Cível", lider: true };
const TOUR_VISTO = "crm:tour-revisao-indicacoes:v1:eu";

const rows = [
  indicacao({}),
  indicacao({ dealId: "d2", indicador: { nome: "Henrique", tipo: "Outros parceiros" }, cliente: "ANOBRIL LTDA", grupo: null, status: "Perdido" }),
  indicacao({
    dealId: "d3",
    indicador: { nome: "Lucia Trabalhista", tipo: "Contador" },
    areasAnaliseRd: ["Cível"],
    responsavel: { equipe: "Trabalhista", lider: "Daniel Pressatto Fernandes", motivo: "Solicitado por Daniel Pressatto Fernandes (Trabalhista)" },
  }),
];

let revisoesNoBanco: RevisaoIndicador[] = [];
const bancoFalso = async (_url: string, init?: RequestInit) => {
  if (init?.method === "PUT") {
    const body = JSON.parse(String(init.body));
    const salva: RevisaoIndicador = {
      id: `minha-${body.chave}`,
      chave: body.chave,
      nomeAtual: body.nomeAtual,
      tipoAtual: body.tipoAtual,
      dealIds: body.dealIds,
      nome: body.nome,
      tipo: body.tipo,
      organizacao: body.organizacao,
      autorId: "eu",
      autorNome: "Giancarlo Zotini",
      atualizadoEm: "2026-12-07T14:00:00Z",
    };
    revisoesNoBanco = [salva, ...revisoesNoBanco.filter((r) => r.id !== salva.id)];
    return new Response(JSON.stringify({ ok: true, revisao: salva }), { status: 200 });
  }
  return new Response(JSON.stringify({ ok: true, eu: "eu", revisoes: revisoesNoBanco }), { status: 200 });
};
const fetchMock = vi.fn(bancoFalso);

beforeEach(() => {
  revisoesNoBanco = [];
  fetchMock.mockReset();
  fetchMock.mockImplementation(bancoFalso);
  vi.stubGlobal("fetch", fetchMock);
  window.localStorage.setItem(TOUR_VISTO, "1");
});
afterEach(() => {
  vi.unstubAllGlobals();
  window.localStorage.clear();
});

function renderAba() {
  render(
    <TooltipProvider>
      <AbaRevisao rows={rows} pessoas={{}} usuario={EU} onAbrirLead={vi.fn()} />
    </TooltipProvider>,
  );
  return userEvent.setup();
}

const painel = (nome: string) => screen.findByRole("region", { name: `Revisão de ${nome}` });
const nomeDe = (p: HTMLElement) => within(p).getByRole("combobox", { name: /Nome e sobrenome/ });

test("abre na área do gestor: lista de quem falta e o painel da primeira pessoa com o nome arrumado", async () => {
  renderAba();

  const lista = await screen.findByRole("list", { name: "Pessoas para revisar" });
  expect(within(lista).getByRole("button", { name: "ANTONIO PIVATO, Consultor, 1 lead, Falta revisar" })).toHaveAttribute("aria-current", "true");
  expect(within(lista).getByRole("button", { name: /^Henrique, Outros parceiros/ })).toBeInTheDocument();
  // lead que é da fila do Daniel não aparece na fila do Gian, mesmo marcado como Cível no RD
  expect(within(lista).queryByRole("button", { name: /Lucia Trabalhista/ })).not.toBeInTheDocument();

  const p = await painel("ANTONIO PIVATO");
  expect(nomeDe(p)).toHaveValue("Antonio Pivato");
  expect(within(p).getByText("Metalcore")).toBeInTheDocument();
  expect(within(p).getByText("1 de 2")).toBeInTheDocument();
  // cada lead mostra de quem é a fila
  expect(within(p).getByText("Giancarlo")).toBeInTheDocument();
});

test("a máscara corrige o nome e a validação pede o sobrenome", async () => {
  const user = renderAba();
  await user.click(await screen.findByRole("button", { name: /^Henrique, Outros parceiros/ }));
  const p = await painel("Henrique");

  await user.click(within(p).getByRole("button", { name: "Salvar" }));
  expect(within(p).getByText("Falta o sobrenome.")).toBeInTheDocument();
  expect(fetchMock).not.toHaveBeenCalledWith("/api/crm/indicacoes/revisoes", expect.objectContaining({ method: "PUT" }));

  await user.clear(nomeDe(p));
  await user.type(nomeDe(p), "HENRIQUE de 2SOUZA!");
  expect(nomeDe(p)).toHaveValue("Henrique de Souza");
});

test("salva com a empresa em maiúsculas e já abre a próxima pessoa", async () => {
  const user = renderAba();
  const p = await painel("ANTONIO PIVATO");

  const empresa = within(p).getByRole("textbox", { name: /Consultoria/ });
  await user.type(empresa, "p2 consultoria");
  expect(empresa).toHaveValue("P2 CONSULTORIA");
  await user.click(within(p).getByRole("button", { name: "Salvar e ir para a próxima" }));

  await painel("Henrique");
  const put = fetchMock.mock.calls.find(([, init]) => init?.method === "PUT")!;
  expect(JSON.parse(String(put[1]!.body))).toEqual({
    chave: "antonio pivato|Consultor",
    nomeAtual: "ANTONIO PIVATO",
    tipoAtual: "Consultor",
    dealIds: ["d1"],
    nome: "Antonio Pivato",
    tipo: "Consultor",
    organizacao: "P2 CONSULTORIA",
  });
  // quem foi salvo continua na lista, com o visto
  expect(screen.getByRole("button", { name: "ANTONIO PIVATO, Consultor, 1 lead, Revisada, salva por você" })).toBeInTheDocument();
  expect(screen.getByRole("tab", { name: "A fazer por você (1)" })).toBeInTheDocument();

  // voltando, mostra que foi salvo e deixa desfazer
  await user.click(screen.getByRole("button", { name: /^ANTONIO PIVATO/ }));
  const deNovo = await painel("ANTONIO PIVATO");
  expect(within(deNovo).getByText(/Salvo por você/)).toBeInTheDocument();
  expect(within(deNovo).getByRole("button", { name: /Desfazer/ })).toBeInTheDocument();
});

test("o que outro gestor salva chega ao vivo como sugestão, e Usar esta copia para o formulário", async () => {
  const user = renderAba();
  const p = await painel("ANTONIO PIVATO");
  expect(screen.getByText("Ao vivo")).toBeInTheDocument();

  revisoesNoBanco = [
    {
      id: "outra",
      chave: "antonio pivato|Consultor",
      nomeAtual: "ANTONIO PIVATO",
      tipoAtual: "Consultor",
      dealIds: ["d1"],
      nome: "Antônio Carlos Pivato",
      tipo: "Consultor",
      organizacao: "P2 MR ADM",
      autorId: "outro",
      autorNome: "Wagner Armani",
      atualizadoEm: "2026-12-07T13:30:00Z",
    },
  ];
  await act(async () => {
    realtime.avisar?.();
    await new Promise((r) => setTimeout(r, 300));
  });

  await waitFor(() => expect(within(p).getByText("Antônio Carlos Pivato")).toBeInTheDocument());
  expect(within(p).getByText(/Wagner Armani/)).toBeInTheDocument();

  await user.click(within(p).getByRole("button", { name: "Usar esta" }));
  expect(nomeDe(p)).toHaveValue("Antônio Carlos Pivato");
  expect(within(p).getByRole("textbox", { name: /Consultoria/ })).toHaveValue("P2 MR ADM");
  expect(within(p).getByText("Igual ao seu")).toBeInTheDocument();
});

test("enquanto digita, sugere o nome que outro gestor já usou", async () => {
  revisoesNoBanco = [
    {
      id: "outra",
      chave: "henrique|Outros parceiros",
      nomeAtual: "Henrique",
      tipoAtual: "Outros parceiros",
      dealIds: ["d2"],
      nome: "Henrique Franco Nascimento",
      tipo: "Colaborador",
      organizacao: null,
      autorId: "outro",
      autorNome: "Ligia Lopes",
      atualizadoEm: "2026-12-07T13:30:00Z",
    },
  ];
  const user = renderAba();
  const p = await painel("ANTONIO PIVATO");
  await user.clear(nomeDe(p));
  await user.type(nomeDe(p), "henr fra");

  const opcao = await screen.findByRole("option", { name: /Henrique Franco Nascimento/ });
  expect(opcao).toHaveTextContent("Escrito por Ligia Lopes");
  await user.click(opcao);
  expect(nomeDe(p)).toHaveValue("Henrique Franco Nascimento");
});

test("sem a tabela no banco, avisa e não deixa salvar", async () => {
  fetchMock.mockImplementation(async () => new Response(JSON.stringify({ ok: false, migrationPending: true, error: "falta" }), { status: 409 }));
  renderAba();
  expect(await screen.findByText(/ainda não foi criada no banco/)).toBeInTheDocument();
  const p = await painel("ANTONIO PIVATO");
  expect(within(p).getByRole("button", { name: "Salvar e ir para a próxima" })).toBeDisabled();
});

test("o tour abre sozinho na primeira visita, avança e não volta depois de fechado", async () => {
  window.localStorage.clear();
  const user = renderAba();

  const tour = await screen.findByRole("dialog", { name: "Revise quem indicou os seus leads" }, { timeout: 3000 });
  expect(tour).toHaveTextContent("Passo 1 de 8");
  await user.click(within(tour).getByRole("button", { name: /Próximo/ }));
  expect(screen.getByRole("dialog", { name: "Sua fila e o que falta" })).toHaveTextContent("Passo 2 de 8");

  await user.click(screen.getByRole("button", { name: "Pular" }));
  expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  expect(window.localStorage.getItem(TOUR_VISTO)).toBe("1");

  // o botão "Ver tour" abre de novo, do começo
  await user.click(screen.getByRole("button", { name: "Ver tour" }));
  expect(await screen.findByRole("dialog", { name: "Revise quem indicou os seus leads" })).toBeInTheDocument();
});

test("embaixo do nome aparecem nomes parecidos prontos para usar com um clique", async () => {
  const linhas = [
    indicacao({ dealId: "r1", indicador: { nome: "RAFAEL SAMPAIO", tipo: "Outros parceiros" }, cliente: "ALFA LTDA", grupo: null }),
    indicacao({ dealId: "r2", indicador: { nome: "Rafael Denaro de Almeida Sampaio", tipo: "Consultor" }, cliente: "BETA LTDA", grupo: null }),
  ];
  render(
    <TooltipProvider>
      <AbaRevisao rows={linhas} pessoas={{}} usuario={EU} onAbrirLead={vi.fn()} />
    </TooltipProvider>,
  );
  const user = userEvent.setup();
  await user.click(await screen.findByRole("button", { name: /^RAFAEL SAMPAIO, Outros parceiros/ }));
  const p = await painel("RAFAEL SAMPAIO");
  expect(nomeDe(p)).toHaveValue("Rafael Sampaio");

  const chip = within(p).getByRole("button", { name: "Usar Rafael Denaro de Almeida Sampaio (outra grafia no RD)" });
  expect(chip).toHaveAttribute("aria-pressed", "false");
  await user.click(chip);
  expect(nomeDe(p)).toHaveValue("Rafael Denaro de Almeida Sampaio");
  expect(chip).toHaveAttribute("aria-pressed", "true");
});

test("a fila mostra a área e o sócio, e quanto falta para você em cada uma", async () => {
  const user = renderAba();
  await painel("ANTONIO PIVATO");

  const fila = screen.getByRole("combobox", { name: "Fila do responsável" });
  expect(fila).toHaveTextContent("Cível");
  expect(fila).toHaveTextContent("Giancarlo Zotini");

  await user.click(fila);
  const civel = await screen.findByRole("option", { name: /^Cível/ });
  expect(civel).toHaveTextContent("Sua fila");
  expect(civel).toHaveTextContent("Giancarlo Zotini");
  expect(civel).toHaveTextContent("2 a fazer");
  expect(screen.getByRole("option", { name: /^Trabalhista/ })).toHaveTextContent("Daniel Pressatto Fernandes");
  expect(screen.getByRole("option", { name: /^Todas as filas/ })).toHaveTextContent("3 a fazer");
});

test("sem ninguém a fazer na fila, a tela oferece o próximo passo", async () => {
  revisoesNoBanco = ["antonio pivato|Consultor", "henrique|Outros parceiros"].map((chave, i) => ({
    id: `m${i}`,
    chave,
    nomeAtual: chave.split("|")[0],
    tipoAtual: chave.split("|")[1],
    dealIds: [i === 0 ? "d1" : "d2"],
    nome: i === 0 ? "Antonio Pivato" : "Henrique Souza",
    tipo: i === 0 ? "Consultor" : "Outros parceiros",
    organizacao: null,
    autorId: "eu",
    autorNome: "Giancarlo Zotini",
    atualizadoEm: "2026-12-07T13:30:00Z",
  }));
  const user = renderAba();

  expect(await screen.findByText("Você já revisou toda a fila de Giancarlo Zotini.")).toBeInTheDocument();
  await user.click(screen.getByRole("button", { name: "Ver todas as filas" }));
  expect(await screen.findByRole("button", { name: /^Lucia Trabalhista/ })).toBeInTheDocument();

  // em outra aba vazia, o botão leva de volta ao "A fazer por você"
  await user.click(screen.getByRole("tab", { name: "Divergentes (0)" }));
  expect(screen.getByText("Ninguém nesta situação.")).toBeInTheDocument();
  await user.click(screen.getByRole("button", { name: "Voltar para A fazer por você" }));
  expect(screen.getByRole("tab", { name: "A fazer por você (0)" })).toHaveAttribute("aria-selected", "true");
});

test("abrir uma pessoa parecida de outra fila avisa e deixa voltar ao A fazer por você", async () => {
  const linhas = [
    ...rows,
    indicacao({
      dealId: "d4",
      indicador: { nome: "Antonio Pivato", tipo: "Contador" },
      cliente: "OUTRA LTDA",
      grupo: null,
      responsavel: { equipe: "Trabalhista", lider: "Daniel Pressatto Fernandes", motivo: "Solicitado por Daniel" },
    }),
  ];
  render(
    <TooltipProvider>
      <AbaRevisao rows={linhas} pessoas={{}} usuario={EU} onAbrirLead={vi.fn()} />
    </TooltipProvider>,
  );
  const user = userEvent.setup();
  const p = await painel("ANTONIO PIVATO");
  await user.click(within(p).getByRole("button", { name: /^Antonio Pivato · Contador/ }));

  await painel("Antonio Pivato");
  expect(screen.getByRole("status")).toHaveTextContent("Abrimos Todas para mostrar “Antonio Pivato”.");
  expect(screen.getByRole("tab", { name: /^Todas/ })).toHaveAttribute("aria-selected", "true");

  await user.click(screen.getByRole("button", { name: "Voltar para A fazer por você" }));
  expect(screen.getByRole("tab", { name: /^A fazer por você/ })).toHaveAttribute("aria-selected", "true");
  expect(screen.getByRole("combobox", { name: "Fila do responsável" })).toHaveTextContent("Cível");
  expect(screen.queryByRole("status")).not.toBeInTheDocument();
});
