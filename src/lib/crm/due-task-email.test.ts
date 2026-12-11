import { afterEach, describe, expect, it, vi } from "vitest";

import { buildDueCompilacaoEmail, buildDueRevisaoEmail, prazoDaDueTexto } from "./due-task-email";

const LINK = "https://crm.example.com/crm/leads/op-1?tab=due#due-compilacao";
const LINK_REVISAO = "https://crm.example.com/crm/leads/op-1?tab=due#due-revisao";

const AREAS = [
  { area: "Cível", entregue: true, detalhe: "planilha anexada" },
  { area: "Trabalhista", entregue: true, detalhe: "sem processos ativos" },
];

afterEach(() => vi.unstubAllEnvs());

describe("prazoDaDueTexto", () => {
  it("data e horário do cadastro em Brasília", () => {
    expect(prazoDaDueTexto("2026-10-26", "18:00:00")).toBe("26/10/2026 às 18:00");
    expect(prazoDaDueTexto("2026-10-26", "9:05")).toBe("26/10/2026 às 09:05");
  });

  it("sem horário (ou 'a definir') fica só a data; sem data, vazio", () => {
    expect(prazoDaDueTexto("2026-10-26", null)).toBe("26/10/2026");
    expect(prazoDaDueTexto("2026-10-26", "A definir")).toBe("26/10/2026");
    expect(prazoDaDueTexto(null, "18:00")).toBe("");
    expect(prazoDaDueTexto("", "")).toBe("");
  });
});

describe("buildDueCompilacaoEmail", () => {
  it("botão principal aponta para a compilação na ficha do lead", () => {
    const { html } = buildDueCompilacaoEmail({ cliente: "LE BLOG LTDA", areas: AREAS, prazo: null, link: LINK });
    expect(html).toContain(`href="${LINK}"`);
    expect(html).toContain("Abrir a compilação no CRM");
    expect(html).not.toContain("Abrir no CRM<");
  });

  it("assunto e corpo com o cliente, as áreas e o que cada uma entregou", () => {
    const { subject, html } = buildDueCompilacaoEmail({
      cliente: "LE BLOG LTDA",
      areas: AREAS,
      prazo: "26/10/2026 às 18:00",
      link: LINK,
    });
    expect(subject).toBe("DUE pronta para compilação · LE BLOG LTDA");
    expect(html).toContain("DUE pronta para compilação");
    expect(html).toContain("LE BLOG LTDA");
    expect(html).toContain("As 2 áreas concluíram o levantamento.");
    expect(html).toContain("Entregas das áreas · 2/2");
    expect(html).toContain("Cível");
    expect(html).toContain("planilha anexada");
    expect(html).toContain("sem processos ativos");
    expect(html).toContain("Prazo da due diligence");
    expect(html).toContain("26/10/2026 às 18:00");
  });

  it("identidade do escritório: cabeçalho navy, fio dourado, logo pela URL pública e rodapé", () => {
    vi.stubEnv("NEXT_PUBLIC_APP_URL", "https://crm.example.com/");
    const { html } = buildDueCompilacaoEmail({ cliente: "X", areas: AREAS, prazo: null, link: LINK });
    expect(html).toContain("background:#101F2E");
    expect(html).toContain("background:#D5B170");
    expect(html).toContain('src="https://crm.example.com/brand/logo-bismarchi-pires-claro.png"');
    expect(html).toContain("Bismarchi | Pires Sociedade de Advogados");
    expect(html).toContain("E-mail automático do CRM");
  });

  it("sem prazo, a faixa mostra só o cliente", () => {
    const { html } = buildDueCompilacaoEmail({ cliente: "X", areas: AREAS, prazo: "", link: LINK });
    expect(html).not.toContain("Prazo da due diligence");
  });

  it("lead movido à mão com área pendente: não diz que todas entregaram", () => {
    const { html } = buildDueCompilacaoEmail({
      cliente: "X",
      areas: [AREAS[0]!, { area: "Tributário", entregue: false, detalhe: "" }],
      prazo: null,
      link: LINK,
    });
    expect(html).toContain("1 de 2 áreas entregaram o levantamento.");
    expect(html).toContain("levantamento pendente");
    expect(html).not.toContain("concluíram o levantamento");
  });

  it("escapa o texto do banco (cliente, área, detalhe, prazo e link)", () => {
    const { subject, html } = buildDueCompilacaoEmail({
      cliente: "<script>alert(1)</script>\nACME & Cia",
      areas: [{ area: '<img src=x onerror="alert(1)">', entregue: true, detalhe: "<b>planilha</b>" }],
      prazo: "<i>amanhã</i>",
      link: 'https://crm.example.com/"><script>alert(2)</script>',
    });
    expect(html).not.toMatch(/<script/i);
    expect(html).not.toContain("<img src=x");
    expect(html).not.toContain("<b>planilha</b>");
    expect(html).not.toContain("<i>amanhã</i>");
    expect(html).toContain("&lt;script&gt;alert(1)&lt;/script&gt; ACME &amp; Cia");
    expect(html).toContain("&lt;img src=x onerror=&quot;alert(1)&quot;&gt;");
    expect(html).toContain('href="https://crm.example.com/&quot;&gt;&lt;script&gt;alert(2)&lt;/script&gt;"');
    expect(subject).toBe("DUE pronta para compilação · <script>alert(1)</script> ACME & Cia");
    expect(subject).not.toContain("\n");
  });

  it("sem cliente nem áreas: assunto sem sufixo e aviso de lista vazia", () => {
    const { subject, html } = buildDueCompilacaoEmail({ cliente: "  ", areas: [], prazo: null, link: LINK });
    expect(subject).toBe("DUE pronta para compilação");
    expect(html).toContain("Não informado");
    expect(html).toContain("O levantamento foi concluído.");
    expect(html).toContain("Nenhuma área registrada no levantamento.");
  });

  it("sem link (CRM sem endereço público) não monta botão vazio", () => {
    const { html } = buildDueCompilacaoEmail({ cliente: "X", areas: AREAS, prazo: null, link: "" });
    expect(html).not.toContain("Abrir a compilação no CRM");
    expect(html).not.toContain('href=""');
  });
});

describe("buildDueRevisaoEmail", () => {
  it("ciclo 1: pronta para revisão, com a área, o prazo e o botão da revisão", () => {
    const { subject, html } = buildDueRevisaoEmail({
      cliente: "LE BLOG LTDA",
      area: "Cível",
      ciclo: 1,
      prazo: "27/10/2026 às 12:42",
      link: LINK_REVISAO,
    });
    expect(subject).toBe("Revisar DUE · Cível · LE BLOG LTDA");
    expect(html).toContain("DUE pronta para revisão");
    expect(html).toContain("Confira a parte de Cível.");
    expect(html).toContain("Prazo da revisão");
    expect(html).toContain("27/10/2026 às 12:42");
    expect(html).toContain(`href="${LINK_REVISAO}"`);
    expect(html).toContain("Abrir a revisão no CRM");
  });

  it("ciclo 2 em diante: DUE de volta para revisão", () => {
    const { subject, html } = buildDueRevisaoEmail({
      cliente: "LE BLOG LTDA",
      area: "Trabalhista",
      ciclo: 2,
      prazo: null,
      link: LINK_REVISAO,
    });
    expect(subject).toBe("DUE de volta para revisão · Trabalhista · LE BLOG LTDA");
    expect(html).toContain("DUE de volta para revisão");
    expect(html).toContain("(ciclo 2)");
    expect(html).not.toContain("Prazo da revisão");
  });

  it("escapa cliente e área", () => {
    const { html } = buildDueRevisaoEmail({
      cliente: "<script>x</script>",
      area: "Cível & <b>Cia</b>",
      ciclo: 1,
      prazo: null,
      link: LINK_REVISAO,
    });
    expect(html).not.toMatch(/<script/i);
    expect(html).not.toContain("<b>Cia</b>");
    expect(html).toContain("Cível &amp; &lt;b&gt;Cia&lt;/b&gt;");
  });
});
