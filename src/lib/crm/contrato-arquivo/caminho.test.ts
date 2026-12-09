import { describe, expect, it } from "vitest";
import { caminhoDoContrato, prazoDoContrato, prazoRelativo, type CaminhoInput } from "./caminho";

const base: CaminhoInput = {
  stage: "confeccao_contrato",
  bloqueio: null,
  task: null,
  arquivo: null,
  divergencias: null,
  d4sign: { enviado: false, assinado: false },
  permissoes: { pedir: true, anexar: true },
  hojeYmd: "2026-12-08",
};

const status = (input: CaminhoInput) => caminhoDoContrato(input).passos.map((p) => p.status);

describe("caminho do contrato", () => {
  it("sem pedido: o comercial confere os dados e pede o contrato", () => {
    const { passos, proximo } = caminhoDoContrato(base);
    expect(passos.map((p) => p.status)).toEqual(["agora", "depois", "depois", "depois"]);
    expect(proximo).toMatchObject({ quem: "comercial", acao: "pedir", tom: "acao" });

    const semPermissao = caminhoDoContrato({ ...base, permissoes: { pedir: false, anexar: false } }).proximo;
    expect(semPermissao).toMatchObject({ tom: "espera", acao: null, titulo: "Aguardando o pedido do comercial" });
  });

  it("pedido enviado: a equipe de contratos anexa o Word (ou o comercial espera)", () => {
    const input = { ...base, task: { status: "pendente" as const, prazoYmd: "2026-12-10" } };
    expect(status(input)).toEqual(["feito", "agora", "depois", "depois"]);
    expect(caminhoDoContrato(input).proximo).toMatchObject({ quem: "contratos", acao: "anexar" });
    expect(caminhoDoContrato({ ...input, permissoes: { pedir: true, anexar: false } }).proximo).toMatchObject({
      tom: "espera",
      acao: null,
    });
  });

  it("Word anexado: conferir e marcar como pronto; diferenças da IA viram alerta", () => {
    const input = {
      ...base,
      task: { status: "em_revisao" as const, prazoYmd: "2026-12-10" },
      arquivo: { versao: 2 },
      divergencias: 0,
    };
    expect(status(input)).toEqual(["feito", "feito", "agora", "depois"]);
    expect(caminhoDoContrato(input).proximo).toMatchObject({ tom: "acao", acao: "pronto" });

    const comDiferencas = caminhoDoContrato({ ...input, divergencias: 3 }).proximo;
    expect(comDiferencas).toMatchObject({ tom: "alerta", acao: "pronto", titulo: "A IA achou 3 diferenças com o pedido" });
  });

  it("pronto: o comercial envia pela D4Sign; enviado espera as assinaturas; assinado conclui", () => {
    const pronto = {
      ...base,
      stage: "contrato_elaborado",
      task: { status: "concluido" as const, prazoYmd: "2026-12-10" },
      arquivo: { versao: 2 },
      divergencias: 0,
    };
    expect(status(pronto)).toEqual(["feito", "feito", "feito", "agora"]);
    expect(caminhoDoContrato(pronto).proximo).toMatchObject({ quem: "comercial", acao: "assinatura" });

    const enviado = { ...pronto, stage: "contrato_enviado", d4sign: { enviado: true, assinado: false } };
    expect(caminhoDoContrato(enviado).proximo).toMatchObject({ tom: "espera", quem: "assinantes", acao: null });

    const assinado = { ...enviado, stage: "contrato_assinado", d4sign: { enviado: true, assinado: true } };
    expect(status(assinado)).toEqual(["feito", "feito", "feito", "feito"]);
    expect(caminhoDoContrato(assinado).proximo.tom).toBe("feito");
  });

  it("pronto mas ainda em Elaboração do Contrato: a faixa oferece o avanço da etapa", () => {
    const preso = {
      ...base,
      task: { status: "concluido" as const, prazoYmd: "2026-12-10" },
      arquivo: { versao: 1 },
      divergencias: 0,
    };
    expect(caminhoDoContrato(preso).proximo).toMatchObject({ tom: "alerta", quem: "comercial", acao: "avancar" });
    expect(
      caminhoDoContrato({ ...preso, permissoes: { pedir: false, anexar: true } }).proximo.acao,
    ).toBeNull();
  });

  it("lead só de consulta (RD sem conversão, perdido) não tem etapa 'agora' nem botão", () => {
    const { passos, proximo } = caminhoDoContrato({ ...base, bloqueio: "Negociação do RD ainda não convertida." });
    expect(passos.some((p) => p.status === "agora")).toBe(false);
    expect(proximo).toMatchObject({ tom: "info", acao: null, texto: "Negociação do RD ainda não convertida." });
  });

  it("lead antigo sem pedido no CRM explica de onde veio o contrato", () => {
    const { proximo } = caminhoDoContrato({ ...base, stage: "contrato_enviado", arquivo: { versao: 1 } });
    expect(proximo).toMatchObject({ tom: "info", acao: null });
    expect(proximo.texto).toContain("v1");
  });

  it("prazo da equipe de contratos: dias que faltam ou de atraso; some quando pronto", () => {
    const task = { status: "pendente" as const, prazoYmd: "2026-12-10" };
    expect(prazoDoContrato({ task, hojeYmd: "2026-12-08" })).toEqual({ ymd: "2026-12-10", dias: 2, atrasado: false });
    expect(prazoRelativo(prazoDoContrato({ task, hojeYmd: "2026-12-08" })!)).toBe("em 2 dias");
    expect(prazoRelativo(prazoDoContrato({ task, hojeYmd: "2026-12-10" })!)).toBe("vence hoje");
    expect(prazoRelativo(prazoDoContrato({ task, hojeYmd: "2026-12-09" })!)).toBe("vence amanhã");
    expect(prazoRelativo(prazoDoContrato({ task, hojeYmd: "2026-12-11" })!)).toBe("atrasado 1 dia");
    expect(prazoDoContrato({ task: { ...task, status: "concluido" }, hojeYmd: "2026-12-08" })).toBeNull();
    expect(prazoDoContrato({ task: { ...task, prazoYmd: null }, hojeYmd: "2026-12-08" })).toBeNull();
  });
});
