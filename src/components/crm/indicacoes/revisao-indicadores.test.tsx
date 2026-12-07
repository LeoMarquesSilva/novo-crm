// @vitest-environment jsdom
import { act, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, expect, test, vi } from "vitest";

import { TooltipProvider } from "@/components/ui/tooltip";
import type { IndicacaoRelatorio } from "@/lib/crm/indicacoes/relatorio";
import type { RevisaoIndicador } from "@/lib/crm/indicacoes/revisao";

// Realtime falso: guarda o callback para o teste simular "outro gestor salvou".
const realtime = vi.hoisted(() => ({ avisar: null as null | (() => void), status: null as null | ((s: string) => void) }));
vi.mock("@/lib/supabase/client", () => ({
  createSupabaseClient: () => {
    const canal = {
      on: (_e: string, _f: unknown, cb: () => void) => {
        realtime.avisar = cb;
        return canal;
      },
      subscribe: (cb: (s: string) => void) => {
        realtime.status = cb;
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
    ...over,
  };
}

const EU: UsuarioRevisao = { appUserId: "eu", nome: "Giancarlo Zotini", area: "Cível", gestor: true };

const rows = [
  indicacao({}),
  indicacao({ dealId: "d2", indicador: { nome: "Henrique", tipo: "Outros parceiros" }, cliente: "ANOBRIL LTDA", status: "Perdido" }),
  indicacao({ dealId: "d3", indicador: { nome: "Lucia Trabalhista", tipo: "Contador" }, areasAnaliseRd: ["Trabalhista"] }),
];

let revisoesNoBanco: RevisaoIndicador[] = [];
const bancoFalso = async (_url: string, init?: RequestInit) => {
  if (init?.method === "PUT") {
    const body = JSON.parse(String(init.body));
    const salva: RevisaoIndicador = {
      id: "minha",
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
    revisoesNoBanco = [salva, ...revisoesNoBanco.filter((r) => r.id !== "minha")];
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
});
afterEach(() => vi.unstubAllGlobals());

function renderAba() {
  render(
    <TooltipProvider>
      <AbaRevisao rows={rows} pessoas={{}} usuario={EU} onAbrirLead={vi.fn()} />
    </TooltipProvider>,
  );
  return userEvent.setup();
}

test("abre na área do gestor com o nome de hoje já arrumado, e a máscara corrige o que se digita", async () => {
  const user = renderAba();

  const pivato = await screen.findByRole("article", { name: "Quem indicou: ANTONIO PIVATO" });
  // a pessoa de Trabalhista não aparece para o gestor do Cível
  expect(screen.queryByRole("article", { name: /Lucia Trabalhista/ })).not.toBeInTheDocument();
  expect(within(pivato).getByRole("combobox", { name: /Nome e sobrenome/ })).toHaveValue("Antonio Pivato");
  expect(within(pivato).getByText("Metalcore")).toBeInTheDocument();

  const henrique = screen.getByRole("article", { name: "Quem indicou: Henrique" });
  const nome = within(henrique).getByRole("combobox", { name: /Nome e sobrenome/ });
  await user.click(within(henrique).getByRole("button", { name: /Salvar/ }));
  expect(within(henrique).getByText("Falta o sobrenome.")).toBeInTheDocument();
  expect(fetchMock).not.toHaveBeenCalledWith("/api/crm/indicacoes/revisoes", expect.objectContaining({ method: "PUT" }));

  await user.clear(nome);
  await user.type(nome, "HENRIQUE de 2SOUZA!");
  expect(nome).toHaveValue("Henrique de Souza");
});

test("salva a revisão e mostra que foi salva", async () => {
  const user = renderAba();
  const pivato = await screen.findByRole("article", { name: "Quem indicou: ANTONIO PIVATO" });

  await user.type(within(pivato).getByRole("textbox", { name: /Consultoria/ }), "p2 consultoria");
  await user.click(within(pivato).getByRole("button", { name: "Salvar" }));

  await waitFor(() => expect(within(pivato).getByText(/Salvo por você/)).toBeInTheDocument());
  const put = fetchMock.mock.calls.find(([, init]) => init?.method === "PUT")!;
  expect(JSON.parse(String(put[1]!.body))).toEqual({
    chave: "antonio pivato|Consultor",
    nomeAtual: "ANTONIO PIVATO",
    tipoAtual: "Consultor",
    dealIds: ["d1"],
    nome: "Antonio Pivato",
    tipo: "Consultor",
    organizacao: "P2 consultoria",
  });
  expect(within(pivato).getByText("Revisada")).toBeInTheDocument();
});

test("o que outro gestor salva chega ao vivo como sugestão, e Usar esta copia para o formulário", async () => {
  const user = renderAba();
  const pivato = await screen.findByRole("article", { name: "Quem indicou: ANTONIO PIVATO" });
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
      organizacao: "P2 Mr Adm",
      autorId: "outro",
      autorNome: "Wagner Armani",
      atualizadoEm: "2026-12-07T13:30:00Z",
    },
  ];
  await act(async () => {
    realtime.avisar?.();
    await new Promise((r) => setTimeout(r, 300));
  });

  await waitFor(() => expect(within(pivato).getByText("Antônio Carlos Pivato")).toBeInTheDocument());
  expect(within(pivato).getByText(/Wagner Armani/)).toBeInTheDocument();

  await user.click(within(pivato).getByRole("button", { name: "Usar esta" }));
  expect(within(pivato).getByRole("combobox", { name: /Nome e sobrenome/ })).toHaveValue("Antônio Carlos Pivato");
  expect(within(pivato).getByRole("textbox", { name: /Consultoria/ })).toHaveValue("P2 Mr Adm");
  expect(within(pivato).getByText("Igual ao seu")).toBeInTheDocument();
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
  const pivato = await screen.findByRole("article", { name: "Quem indicou: ANTONIO PIVATO" });
  const nome = within(pivato).getByRole("combobox", { name: /Nome e sobrenome/ });
  await user.clear(nome);
  await user.type(nome, "henr fra");

  const opcao = await screen.findByRole("option", { name: /Henrique Franco Nascimento/ });
  expect(opcao).toHaveTextContent("Escrito por Ligia Lopes");
  await user.click(opcao);
  expect(nome).toHaveValue("Henrique Franco Nascimento");
});

test("sem a tabela no banco, avisa e não deixa salvar", async () => {
  fetchMock.mockImplementation(async () => new Response(JSON.stringify({ ok: false, migrationPending: true, error: "falta" }), { status: 409 }));
  renderAba();
  expect(await screen.findByText(/ainda não foi criada no banco/)).toBeInTheDocument();
  const pivato = screen.getByRole("article", { name: "Quem indicou: ANTONIO PIVATO" });
  expect(within(pivato).getByRole("button", { name: "Salvar" })).toBeDisabled();
});
