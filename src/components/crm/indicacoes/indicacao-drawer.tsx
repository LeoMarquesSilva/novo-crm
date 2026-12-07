"use client";

/**
 * Detalhe de uma indicação num drawer lateral (DS §24.4: consultar sem perder o contexto da tela).
 * Cabeçalho fixo com o cliente e os números principais; blocos com ajuda "?" em cada termo; rodapé fixo
 * com os links para o RD, o contrato e a pasta no SharePoint.
 */
import type { ReactNode } from "react";
import * as DialogPrimitive from "@radix-ui/react-dialog";
import { Banknote, BriefcaseBusiness, Building2, ExternalLink, FileText, Handshake, HandCoins, History, TriangleAlert, X } from "lucide-react";
import { ClientLogo } from "@/components/crm/client-logo";
import { focusRing } from "@/components/crm/icp/icp-primitives";
import { AreaIconLabel } from "@/lib/crm/area-lucide-icon";
import { ehAreaJuridica, nomeDoCliente, type DocumentoRef, type IndicacaoRelatorio, type PessoaTela } from "@/lib/crm/indicacoes/relatorio";
import { cn } from "@/lib/utils";
import {
  Ajuda,
  AssinaturaPill,
  Barra,
  Bloco,
  Campo,
  ComDica,
  InstrumentoTag,
  Pessoa,
  Servicos,
  StatusPill,
  dataBr,
  money,
  moneyFull,
  pct,
  tipoDoQuadro,
} from "./indicacoes-ui";
import { AJUDA, type ChaveAjuda } from "./indicacoes-ajuda";

const semDivergencia = (v: string | null | undefined) => !v || /^(n[aã]o|ok|bate)/i.test(v);

export function IndicacaoDrawer({
  row,
  pessoas,
  onClose,
  verRepasses = true,
}: {
  row: IndicacaoRelatorio | null;
  pessoas: Record<string, PessoaTela>;
  onClose: () => void;
  /** Gestor de área vê o detalhe sem os repasses. */
  verRepasses?: boolean;
}) {
  return (
    <DialogPrimitive.Root open={row != null} onOpenChange={(open) => !open && onClose()}>
      <DialogPrimitive.Portal>
        <DialogPrimitive.Overlay className="fixed inset-0 z-[100] bg-black/40 data-[state=open]:animate-in data-[state=open]:fade-in-0 data-[state=closed]:animate-out data-[state=closed]:fade-out-0" />
        <DialogPrimitive.Content
          tabIndex={-1}
          // Foco inicial no próprio painel: sem isso o primeiro selo recebe foco e o tooltip dele abre sozinho.
          onOpenAutoFocus={(event) => {
            event.preventDefault();
            (event.currentTarget as HTMLElement | null)?.focus?.();
          }}
          className={cn(
            "fixed inset-y-0 right-0 z-[100] flex h-full w-full max-w-[820px] flex-col border-l border-border bg-neutral-50 shadow-(--shadow-v2-lg) outline-none",
            "data-[state=open]:animate-in data-[state=open]:slide-in-from-right data-[state=open]:duration-300 data-[state=closed]:animate-out data-[state=closed]:slide-out-to-right data-[state=closed]:duration-200",
          )}
        >
          {row && <Conteudo row={row} pessoas={pessoas} verRepasses={verRepasses} />}
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  );
}

function Conteudo({ row, pessoas, verRepasses }: { row: IndicacaoRelatorio; pessoas: Record<string, PessoaTela>; verRepasses: boolean }) {
  const nome = nomeDoCliente(row);
  const ganho = row.status === "Ganho";
  const divergencias = row.divergencias
    ? ([
        ["Objeto RD × contrato", row.divergencias.objetoRdContrato],
        ["Contrato × SIOE", row.divergencias.contratoSioe],
      ] as const).filter(([, v]) => !semDivergencia(v))
    : [];
  const outrasPendencias = row.pendencias.filter((p) => !/diverge$/.test(p));
  const maiorArea = Math.max(1, ...row.recebidoPorArea.map((a) => a.valor));
  const totalAreas = row.recebidoPorArea.reduce((s, a) => s + a.valor, 0);

  return (
    <>
      {/* Cabeçalho */}
      <header className="shrink-0 border-b border-border bg-white px-6 pb-5 pt-5">
        <div className="flex items-start gap-4">
          <ClientLogo name={nome} logoUrl={row.logoUrl} size={40} className="size-12 rounded-(--radius-v2-lg)" />
          <div className="min-w-0 flex-1">
            <DialogPrimitive.Title className="truncate text-xl font-bold leading-7 tracking-tight text-foreground">{nome}</DialogPrimitive.Title>
            <DialogPrimitive.Description className="mt-0.5 truncate text-[13px] text-muted-foreground">{row.cliente}</DialogPrimitive.Description>
            <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
              <StatusPill status={row.status} />
              {ganho && <AssinaturaPill assinatura={row.assinatura} />}
              {ganho && <InstrumentoTag instrumento={row.instrumento} />}
            </div>
          </div>
          <DialogPrimitive.Close
            className={cn("inline-flex size-9 shrink-0 items-center justify-center rounded-(--radius-v2-md) text-muted-foreground transition-colors hover:bg-neutral-100 hover:text-foreground", focusRing)}
            aria-label="Fechar"
          >
            <X className="size-5" aria-hidden />
          </DialogPrimitive.Close>
        </div>

        {ganho && (
          <dl className={cn("mt-5 grid grid-cols-2 gap-px overflow-hidden rounded-(--radius-v2-lg) border border-border bg-border", verRepasses ? "sm:grid-cols-4" : "sm:grid-cols-3")}>
            <Numero
              rotulo="Recebido (contrato)"
              chave={row.recebido > 0 ? "recebidoContrato" : "semCobrancaSioe"}
              valor={row.recebido > 0 ? moneyFull(row.recebido) : "Sem cobrança"}
              destaque={row.recebido > 0}
              sub={row.recebidoCliente != null ? `Cliente inteiro no período: ${moneyFull(row.recebidoCliente)}` : null}
            />
            <Numero
              rotulo="Vencido em aberto"
              chave="vencidoAberto"
              valor={row.abertoVencido > 0 ? moneyFull(row.abertoVencido) : "—"}
              tom={row.abertoVencido > 0 ? "warning" : undefined}
              sub={row.abertoVencidoCliente ? `Cliente inteiro: ${moneyFull(row.abertoVencidoCliente)}` : null}
            />
            {verRepasses && (
              <Numero
                rotulo="Repasses (contrato)"
                chave="repassesPagosSioe"
                valor={row.repasses && row.repasses.pago > 0 ? moneyFull(row.repasses.pago) : "—"}
                sub={
                  row.repasses?.pagoCliente
                    ? `Cliente inteiro: ${moneyFull(row.repasses.pagoCliente)}${row.repasses.parteContrato != null ? ` · contrato = ${pct(row.repasses.parteContrato)} do que o cliente pagou` : ""}`
                    : null
                }
              />
            )}
            <Numero rotulo="Início da cobrança" chave="inicioCobranca" valor={dataBr(row.inicioCobranca)} />
          </dl>
        )}
      </header>

      {/* Corpo */}
      <div className="min-h-0 flex-1 space-y-4 overflow-y-auto px-6 py-5">
        <Bloco titulo="Indicação" icone={Handshake}>
          <div className="grid gap-4 sm:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)_minmax(0,1fr)]">
            <Pessoa
              nome={row.indicador.nome}
              tipo={row.indicador.tipo}
              pessoa={pessoas[row.indicador.nome]}
              tamanho={40}
              sub={
                [row.indicador.tipo, row.indicador.tipoRd && row.indicador.tipoRd !== row.indicador.tipo ? `no RD: ${row.indicador.tipoRd}` : null, row.indicador.grafiaRd ? `escrito no RD: ${row.indicador.grafiaRd}` : null].filter(Boolean).join(" · ") || undefined
              }
            />
            <Campo rotulo="Data da indicação">{dataBr(row.dataIndicacao)}</Campo>
            <Campo rotulo="Origem no RD" chave="origemRd">
              <span className="text-[13px]">{row.origemRd}</span>
            </Campo>
          </div>
          {(row.captadorRd || row.solicitanteRd || (ganho && row.posVenda !== undefined)) && (
            <dl className="mt-4 grid gap-4 border-t border-border pt-3 sm:grid-cols-2">
              {ganho && row.posVenda !== undefined && (
                <Campo rotulo="Pós-venda no RD" chave="posVenda" className="sm:col-span-2">
                  {row.posVenda ? (
                    <>
                      <TrilhaPosVenda posVenda={row.posVenda} />
                      {row.vendaDesmarcada && <p className="mt-1 text-xs text-warning-text">No RD a venda foi desmarcada para o responsável completar os campos; conta como ganha porque já está no pós-venda.</p>}
                    </>
                  ) : (
                    <span className="text-[13px] text-muted-foreground">Cópia no pós-venda não encontrada no RD.</span>
                  )}
                </Campo>
              )}
              {row.captadorRd && <Campo rotulo="Captador (RD)" chave="captadorRd">{row.captadorRd}</Campo>}
              {row.solicitanteRd && <Campo rotulo="Solicitante (RD)" chave="solicitanteRd">{row.solicitanteRd}</Campo>}
            </dl>
          )}
        </Bloco>

        {ganho && (
          <Bloco titulo="Serviço contratado" icone={BriefcaseBusiness} chave="servicoContratado">
            <div className="grid gap-4 sm:grid-cols-[minmax(0,0.9fr)_minmax(0,1.4fr)]">
              <Servicos servicos={row.servicos} />
              <div className="min-w-0">
                <p className="mb-1 flex items-center gap-1 text-xs text-muted-foreground">
                  Objeto do contrato <Ajuda chave="resumoObjeto" />
                </p>
                {row.resumoObjeto ? (
                  <p className="border-l-2 border-brand-gold pl-3 text-[13px] leading-relaxed text-foreground">{row.resumoObjeto}</p>
                ) : (
                  <p className="text-[13px] text-muted-foreground">Objeto não lido no contrato.</p>
                )}
                {row.fonteServico && <p className="mt-2 flex items-center gap-1 text-xs text-muted-foreground">Fonte: {row.fonteServico} <Ajuda chave="fonteServico" /></p>}
              </div>
            </div>
            {row.mudancasDepois && (
              <div className="mt-3 rounded-(--radius-v2-md) border border-info-border bg-info-bg px-3 py-2.5">
                <p className="flex items-center gap-1.5 text-xs font-semibold text-info-text">
                  <History className="size-3.5" aria-hidden />
                  O que mudou depois desta venda
                  <Ajuda chave="mudancasDepois" />
                </p>
                <p className="mt-1 text-[13px] leading-relaxed text-foreground">{row.mudancasDepois}</p>
                <p className="mt-1.5 text-xs text-muted-foreground">As áreas acima são as do contrato desta indicação; este quadro mostra só o que veio depois, em outros documentos da pasta.</p>
              </div>
            )}
          </Bloco>
        )}

        {ganho && (
          <Bloco titulo="Contrato e documentos" icone={FileText} chave="documentos">
            <ol className="relative space-y-3 border-l border-border pl-5">
              {row.contratosAnterioresPasta.map((d, i) => (
                <ItemDocumento key={`a-${i}-${d.nome}-${d.data}`} doc={d} rotulo="Antes da indicação" apagado />
              ))}
              {row.documento ? (
                <ItemDocumento doc={row.documento} rotulo="Documento desta indicação" destaque extra={row.assinatura} />
              ) : (
                <li className="text-[13px] text-muted-foreground">Nenhum contrato achado no SharePoint.</li>
              )}
              {row.aditivosDepois.filter((d, i, todos) => todos.findIndex((x) => x.nome === d.nome && x.data === d.data) === i).map((d, i) => (
                <ItemDocumento key={`p-${i}-${d.nome}-${d.data}`} doc={d} rotulo="Depois da venda (aditivo, alteração ou novo contrato)" />
              ))}
            </ol>
          </Bloco>
        )}

        {ganho && (
          <Bloco titulo="Financeiro (SIOE)" icone={Banknote} chave="financeiroSioe">
            {row.recebidoPorArea.length > 0 ? (
              <ul className="space-y-2.5">
                {row.recebidoPorArea.map((a) => (
                  <li key={a.area} className="grid grid-cols-[minmax(0,1fr)_auto_auto] items-center gap-x-3 gap-y-1">
                    {ehAreaJuridica(a.area) ? (
                      <AreaIconLabel area={a.area} size="xs" nameClassName="text-[13px] font-medium" />
                    ) : (
                      <ComDica dica={AJUDA.areaNaoJuridica} extra={`Lançado no SIOE no departamento ${a.area}.`}>
                        <span className="inline-flex min-w-0 items-center gap-1.5">
                          <span className="inline-flex size-5 shrink-0 items-center justify-center rounded-md bg-neutral-100 ring-1 ring-neutral-200" aria-hidden>
                            <Building2 className="size-3 text-neutral-500" />
                          </span>
                          <span className="truncate text-[13px] font-medium text-neutral-700 underline decoration-neutral-300 decoration-dotted underline-offset-2">{a.area}</span>
                          <span className="shrink-0 text-xs text-muted-foreground">· departamento administrativo</span>
                        </span>
                      </ComDica>
                    )}
                    <span className="text-xs tabular-nums text-muted-foreground">{pct(totalAreas > 0 ? a.valor / totalAreas : null)}</span>
                    <span className="w-20 text-right text-[13px] font-semibold tabular-nums">{money(a.valor)}</span>
                    <Barra valor={a.valor} max={maiorArea} className="col-span-3" />
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-[13px] text-muted-foreground">Nenhum honorário recebido deste contrato no SIOE ainda.</p>
            )}
            <dl className="mt-4 grid gap-3 border-t border-border pt-3 sm:grid-cols-2">
              <Campo rotulo="Rateio faturado (SIOE)" chave="rateioFaturado">
                <span className="text-[13px]">{row.rateioSioe || "Sem cobrança no SIOE"}</span>
              </Campo>
              <Campo rotulo="Modalidade" chave="modalidade">
                <span className="text-[13px] capitalize">{row.modalidade || "—"}</span>
              </Campo>
              {row.contratosAnterioresSioe && (
                <Campo rotulo="Contratos anteriores do grupo (SIOE)" chave="contratosAnterioresSioe">
                  <span className="text-[13px] text-muted-foreground">{row.contratosAnterioresSioe}</span>
                </Campo>
              )}
            </dl>
          </Bloco>
        )}

        {verRepasses && ganho && row.repasses && (
          <Bloco titulo="Repasses" icone={HandCoins}>
            {row.repasses.favorecidos.length === 0 && row.repasses.captadores.length === 0 ? (
              <p className="text-[13px] text-muted-foreground">Nenhuma comissão ligada a este cliente.</p>
            ) : (
              <div className="grid gap-5 sm:grid-cols-2">
                <div className="min-w-0">
                  <p className="mb-2 flex items-center gap-1 text-xs text-muted-foreground">
                    Pagos no SIOE <Ajuda chave="repassesPagosSioe" />
                  </p>
                  {row.repasses.favorecidos.length === 0 ? (
                    <p className="text-[13px] text-muted-foreground">—</p>
                  ) : (
                    <ul className="space-y-2.5">
                      {row.repasses.favorecidos.map((f) => (
                        <li key={f.nome} className="flex items-center justify-between gap-3">
                          <Pessoa
                            nome={f.nome}
                            tipo={tipoDoQuadro(pessoas[f.nome]) ?? "Outros parceiros"}
                            pessoa={pessoas[f.nome]}
                            tamanho={28}
                            dica={pessoas[f.nome]?.colaborador ? AJUDA.repasseInterno : AJUDA.repasseParceiro}
                            sub={!pessoas[f.nome]?.colaborador ? "Parceiro externo" : pessoas[f.nome]?.ativo === false ? "Ex-colaborador do escritório" : "Colaborador do escritório"}
                          />
                          <span className="shrink-0 text-[13px] font-semibold tabular-nums">{money(f.valor)}</span>
                        </li>
                      ))}
                    </ul>
                  )}
                  {row.repasses.aberto > 0 && <p className="mt-2 text-xs text-muted-foreground">+ {moneyFull(row.repasses.aberto)} lançados a pagar</p>}
                </div>
                <div className="min-w-0">
                  <p className="mb-2 flex items-center gap-1 text-xs text-muted-foreground">
                    Captador na planilha da Tesouraria <Ajuda chave="captadorPlanilha" />
                  </p>
                  {row.repasses.captadores.length === 0 ? (
                    <p className="text-[13px] text-muted-foreground">—</p>
                  ) : (
                    <ul className="space-y-2.5">
                      {row.repasses.captadores.map((c, i) => (
                        <li key={`${i}-${c.captador}-${c.percentual}`} className="flex items-center justify-between gap-3">
                          <Pessoa
                            nome={pessoas[c.captador]?.nomeCompleto ?? c.captador}
                            tipo={tipoDoQuadro(pessoas[c.captador]) ?? "Colaborador"}
                            pessoa={pessoas[c.captador]}
                            tamanho={28}
                            dica={AJUDA.captadorPlanilha}
                            sub={`${c.percentual != null ? `${(c.percentual * 100).toLocaleString("pt-BR", { maximumFractionDigits: 1 })}% · ` : ""}${c.meses} ${c.meses === 1 ? "mês" : "meses"} na planilha`}
                          />
                          <span className="shrink-0 text-[13px] font-semibold tabular-nums">{money(c.comissao)}</span>
                        </li>
                      ))}
                    </ul>
                  )}
                  {row.repasses.termoPendente && (
                    <ComDica dica={AJUDA.termoPendente}>
                      <span className="mt-2 inline-flex h-[22px] items-center rounded-full border border-warning-border bg-warning-bg px-2 text-xs font-semibold text-warning-text">Termo de comissão pendente</span>
                    </ComDica>
                  )}
                </div>
              </div>
            )}
          </Bloco>
        )}

        {ganho && (divergencias.length > 0 || outrasPendencias.length > 0) && (
          <section className="rounded-(--radius-v2-xl) border border-warning-border bg-warning-bg">
            <header className="flex items-center gap-2 border-b border-warning-border px-4 py-3 text-sm font-semibold text-warning-text">
              <TriangleAlert className="size-4" aria-hidden />
              Para conferir
              <Ajuda chave="paraConferir" />
            </header>
            <ul className="space-y-2 px-4 py-3.5 text-[13px] leading-relaxed text-foreground">
              {divergencias.map(([rotulo, texto]) => (
                <li key={rotulo}>
                  <span className="font-semibold">{rotulo}:</span> {texto}
                </li>
              ))}
              {outrasPendencias.map((p) => (
                <li key={p}>{p}</li>
              ))}
            </ul>
          </section>
        )}

        {row.pastasVios.length > 0 && (
          <p className="flex flex-wrap items-center gap-1 text-xs text-muted-foreground">
            Pastas no VIOS desde a indicação <Ajuda chave="pastasVios" />: {row.pastasVios.map((p) => `${p.area} ${p.n}`).join(" · ")}
          </p>
        )}
      </div>

      {/* Rodapé */}
      <footer className="flex shrink-0 flex-wrap items-center gap-2 border-t border-border bg-white px-6 py-3">
        <BotaoLink href={row.linkRd}>Negócio no RD</BotaoLink>
        {row.documento?.url && <BotaoLink href={row.documento.url}>Contrato</BotaoLink>}
        {row.pastasSharepoint.map((p, i) => (
          <BotaoLink key={p} href={p}>
            Pasta no SharePoint{row.pastasSharepoint.length > 1 ? ` ${i + 1}` : ""}
          </BotaoLink>
        ))}
        {row.pastasSharepoint.length > 0 && <Ajuda chave="pastasSharepoint" />}
      </footer>
    </>
  );
}

function Numero({ rotulo, chave, valor, destaque, tom, sub }: { rotulo: string; chave: ChaveAjuda; valor: string; destaque?: boolean; tom?: "warning"; sub?: string | null }) {
  return (
    <div className="bg-white px-4 py-3">
      <dt className="flex items-center gap-1 text-xs text-muted-foreground">
        {rotulo}
        <Ajuda chave={chave} />
      </dt>
      <dd className={cn("mt-1 text-base font-semibold tabular-nums text-foreground", destaque && "text-lg font-bold", tom === "warning" && "text-warning-text")}>{valor}</dd>
      {sub && <dd className="mt-0.5 text-[11px] leading-4 text-muted-foreground">{sub}</dd>}
    </div>
  );
}

/** Etapas do funil "Pós-Venda (Onboarding do Cliente)" do RD, na ordem dele (nomes curtos para a trilha). */
const ETAPAS_POS_VENDA: { nome: string; curto: string }[] = [
  { nome: "Aguardando Cadastro", curto: "Aguardando" },
  { nome: "Cadastro de novo cliente", curto: "Cadastro" },
  { nome: "Inclusão no fluxo de faturamento", curto: "Faturamento" },
  { nome: "Boas-Vindas ao Cliente", curto: "Boas-Vindas" },
  { nome: "Reunião de Kick-Off", curto: "Kick-Off" },
  { nome: "Execução do Serviço", curto: "Execução" },
  { nome: "Feedback Inicial", curto: "Feedback" },
  { nome: "Concluído", curto: "Concluído" },
];

/** Onde a venda está no pós-venda do RD: trilha das etapas, a atual destacada (vermelha se o pós-venda foi perdido). */
function TrilhaPosVenda({ posVenda }: { posVenda: NonNullable<IndicacaoRelatorio["posVenda"]> }) {
  const atual = posVenda.passo ? posVenda.passo - 1 : ETAPAS_POS_VENDA.findIndex((e) => e.nome.toLowerCase() === posVenda.etapa.toLowerCase());
  const perdido = posVenda.situacao === "Perdido";
  return (
    <div className="mt-1">
      <ol className="grid grid-cols-8 gap-1" aria-label={`Pós-venda: ${posVenda.etapa}`}>
        {ETAPAS_POS_VENDA.map((e, i) => {
          const feito = i < atual, agora = i === atual;
          return (
            <li key={e.nome} className="min-w-0" aria-current={agora ? "step" : undefined}>
              <span className={cn("block h-1.5 rounded-full", agora ? (perdido ? "bg-danger-text" : "bg-interactive-600") : feito ? "bg-interactive-300" : "bg-neutral-200")} />
              <span className={cn("mt-1 block truncate text-[10px] leading-tight", agora ? (perdido ? "font-semibold text-danger-text" : "font-semibold text-interactive-700") : "text-muted-foreground")}>{e.curto}</span>
            </li>
          );
        })}
      </ol>
      <p className="mt-1.5 text-xs text-muted-foreground">
        {perdido ? <span className="font-medium text-danger-text">Pós-venda encerrado como perdido em {posVenda.etapa}. </span> : <span className="font-medium text-foreground">{posVenda.etapa}. </span>}
        Vendida em {dataBr(posVenda.desde)}.
        {!perdido && (posVenda.passouFinanceiro ? " Já passou do financeiro: rateio e repasses devem estar no SIOE." : " Ainda não passou do financeiro.")}
      </p>
    </div>
  );
}

function ItemDocumento({ doc, rotulo, destaque, apagado, extra }: { doc: DocumentoRef; rotulo: string; destaque?: boolean; apagado?: boolean; extra?: string | null }) {
  return (
    <li className="relative">
      <span
        aria-hidden
        className={cn(
          "absolute -left-[25px] top-1 size-2.5 rounded-full ring-4 ring-white",
          destaque ? "bg-interactive-600" : apagado ? "bg-neutral-300" : "bg-neutral-500",
        )}
      />
      <p className={cn("text-xs", destaque ? "font-semibold text-interactive-700" : "text-muted-foreground")}>{rotulo}</p>
      <p className={cn("mt-0.5 text-[13px] font-medium", apagado ? "text-muted-foreground" : "text-foreground")}>
        {doc.url ? (
          <a href={doc.url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 hover:text-interactive-700 hover:underline">
            {doc.tipo} de {dataBr(doc.data)}
            <ExternalLink className="size-3.5" aria-hidden />
          </a>
        ) : (
          `${doc.tipo} de ${dataBr(doc.data)}`
        )}
      </p>
      <p className="truncate text-xs text-muted-foreground">{doc.nome}</p>
      {extra && <p className="mt-1 text-xs text-muted-foreground">{extra}</p>}
    </li>
  );
}

function BotaoLink({ href, children }: { href: string; children: ReactNode }) {
  return (
    <a
      href={href}
      target="_blank"
      rel="noreferrer"
      className={cn(
        "inline-flex h-8 items-center gap-1.5 rounded-(--radius-v2-md) border border-border bg-white px-3 text-[13px] font-medium text-foreground transition-colors hover:border-border-strong hover:bg-neutral-50",
        focusRing,
      )}
    >
      {children}
      <ExternalLink className="size-3.5 text-muted-foreground" aria-hidden />
    </a>
  );
}
