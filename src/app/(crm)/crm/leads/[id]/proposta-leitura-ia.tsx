"use client";

import type { ReactNode } from "react";
import {
  Banknote,
  Building2,
  CalendarDays,
  CheckCircle2,
  Clock,
  FileText,
  ListChecks,
  Wallet,
  Loader2,
  Percent,
  ReceiptText,
  RefreshCw,
  TriangleAlert,
} from "lucide-react";

import { IaSelo } from "@/components/crm/crm-marcas";
import { Button } from "@/components/ui/button";
import { summarizeImportedComponents } from "@/lib/contract-import/summarize-extraction";
import { AreaIconLabel } from "@/lib/crm/area-lucide-icon";
import { partesClienteDaLeitura, type ContratoLeituraIa } from "@/lib/crm/contrato-arquivo/leitura-ia-view";
import { PROPOSTA_TRIBUTACAO_LABELS, TRIBUTACAO_ENGLOBANDO, TRIBUTACAO_LIQUIDO } from "@/lib/crm/proposta-tributacao";
import { formatDateTimeMinutesBr, formatDateYmdBr } from "@/lib/format-datetime";
import { servicosPorArea } from "@/lib/crm/proposta-arquivo/detalhes-proposta";

export type PreenchimentoDaLeitura = { preenchidos: string[]; mantidos: string[] };

function Linha({ icone, rotulo, children }: { icone: ReactNode; rotulo: string; children: ReactNode }) {
  return (
    <div className="flex items-start gap-3 border-t border-border py-2.5 first:border-t-0">
      <span className="mt-0.5 inline-flex size-7 shrink-0 items-center justify-center rounded-(--radius-v2-md) bg-surface-subtle text-muted-foreground">
        {icone}
      </span>
      <div className="min-w-0 flex-1">
        <p className="text-xs font-medium text-muted-foreground">{rotulo}</p>
        <div className="mt-0.5 text-sm text-foreground">{children}</div>
      </div>
    </div>
  );
}

const naoAchou = <span className="text-muted-foreground">Não achou na proposta</span>;

/**
 * Leitura da proposta pela IA na aba Proposta (09/12/2026): o que ela achou no arquivo e o que já foi
 * para os campos do lead. A mesma leitura alimenta o pedido do contrato.
 */
export function PropostaLeituraIa({
  leitura,
  lendo,
  erro,
  preenchimento,
  podeLer,
  onLer,
}: {
  leitura: ContratoLeituraIa | null;
  lendo: boolean;
  erro: string | null;
  /** Resultado da última leitura feita nesta tela (o que foi preenchido agora). */
  preenchimento: PreenchimentoDaLeitura | null;
  podeLer: boolean;
  onLer: () => void;
}) {
  const extraction = leitura?.status === "read" ? leitura.extraction : null;
  const detalhes = leitura?.status === "read" ? (leitura.detalhesProposta ?? null) : null;
  const servicos = detalhes ? servicosPorArea(detalhes) : [];
  const objeto = detalhes?.objeto?.trim() || extraction?.extras?.objectText?.trim() || "";
  const partes = extraction ? partesClienteDaLeitura(extraction) : [];
  const honorarios = extraction ? summarizeImportedComponents(extraction) : [];
  const tributacao =
    extraction?.taxMode === "included"
      ? PROPOSTA_TRIBUTACAO_LABELS[TRIBUTACAO_ENGLOBANDO]
      : extraction?.taxMode === "added"
        ? PROPOSTA_TRIBUTACAO_LABELS[TRIBUTACAO_LIQUIDO]
        : null;
  const vencimento = extraction?.firstInvoiceAt ? formatDateYmdBr(extraction.firstInvoiceAt.slice(0, 10)) : "";

  return (
    <section className="rounded-(--radius-v2-xl) border border-border bg-white">
      <header className="flex flex-wrap items-center gap-3 border-b border-border px-4 py-3">
        <IaSelo tamanho="sm" />
        <div className="min-w-0 flex-1">
          <h3 className="text-sm font-semibold text-foreground">O que a IA leu da proposta</h3>
          <p className="text-xs text-muted-foreground">
            Vai para os campos do lead e para o pedido do contrato. O que alguém já preencheu à mão não muda.
          </p>
        </div>
        {podeLer && leitura && !lendo ? (
          <Button
            type="button"
            size="sm"
            variant="ghost"
            className="h-8 gap-1.5 text-xs"
            title={leitura.readAt ? `Lido em ${formatDateTimeMinutesBr(leitura.readAt)}` : undefined}
            onClick={onLer}
          >
            <RefreshCw className="size-3.5" aria-hidden />
            Ler de novo
          </Button>
        ) : null}
      </header>

      <div className="px-4 py-3">
        {lendo ? (
          <p role="status" className="flex items-center gap-2 py-2 text-sm text-muted-foreground">
            <Loader2 className="size-4 animate-spin" aria-hidden />
            A IA está lendo a proposta… leva até um minuto.
          </p>
        ) : erro ? (
          <p role="alert" className="flex items-center gap-2 py-2 text-sm text-danger-text">
            <TriangleAlert className="size-4 shrink-0" aria-hidden />
            {erro}
          </p>
        ) : !leitura ? (
          <div className="flex flex-wrap items-center gap-3 py-2">
            <p className="text-sm text-muted-foreground">A proposta ainda não foi lida pela IA.</p>
            {podeLer ? (
              <Button type="button" size="sm" variant="outline" className="gap-1.5" onClick={onLer}>
                Ler agora
              </Button>
            ) : null}
          </div>
        ) : leitura.status !== "read" ? (
          <p role="alert" className="flex items-center gap-2 py-2 text-sm text-warning-text">
            <TriangleAlert className="size-4 shrink-0" aria-hidden />
            {leitura.message}
          </p>
        ) : (
          <>
            {preenchimento?.preenchidos.length ? (
              <p
                role="status"
                className="mb-3 flex items-start gap-2 rounded-(--radius-v2-md) border border-success-border bg-success-bg px-3 py-2 text-sm text-success-text"
              >
                <CheckCircle2 className="mt-0.5 size-4 shrink-0" aria-hidden />
                <span>
                  Preenchido agora: <strong>{preenchimento.preenchidos.join(", ")}</strong>.
                  {preenchimento.mantidos.length
                    ? ` Já tinham valor e ficaram como estavam: ${preenchimento.mantidos.join(", ")}.`
                    : ""}
                </span>
              </p>
            ) : null}
            <Linha icone={<Building2 className="size-3.5" />} rotulo="Cliente">
              {partes.length
                ? partes.map((parte) => (
                    <span key={`${parte.razaoSocial}-${parte.documento}`} className="block">
                      <span className="font-medium">{parte.razaoSocial}</span>
                      {parte.documento ? <span className="text-muted-foreground"> · {parte.documento}</span> : null}
                    </span>
                  ))
                : naoAchou}
            </Linha>
            {servicos.length ? (
              <Linha icone={<ListChecks className="size-3.5" />} rotulo="Serviços">
                <span className="grid gap-2 sm:grid-cols-2">
                  {servicos.map((grupo) => (
                    <span key={grupo.area} className="block rounded-(--radius-v2-md) border border-border px-2.5 py-1.5">
                      <AreaIconLabel area={grupo.area} size="xs" nameClassName="text-xs font-semibold" />
                      <span className="mt-1 block space-y-0.5 text-xs text-text-secondary-v2">
                        {grupo.servicos.map((servico) => (
                          <span key={servico} className="block">
                            • {servico}
                          </span>
                        ))}
                      </span>
                    </span>
                  ))}
                </span>
              </Linha>
            ) : (
            <Linha icone={<FileText className="size-3.5" />} rotulo="Áreas">
              {extraction!.areas.length ? (
                <span className="flex flex-wrap gap-x-3 gap-y-1">
                  {extraction!.areas.map((area) => (
                    <AreaIconLabel key={area.areaKey} area={area.areaKey} size="xs" />
                  ))}
                </span>
              ) : (
                naoAchou
              )}
            </Linha>
            )}
            <Linha icone={<Banknote className="size-3.5" />} rotulo="Honorários">
              {honorarios.length ? honorarios.map((linha) => <span key={linha} className="block">{linha}</span>) : naoAchou}
            </Linha>
            <Linha icone={<ReceiptText className="size-3.5" />} rotulo="Objeto">
              {objeto || naoAchou}
            </Linha>
            <div className="grid sm:grid-cols-3 sm:gap-4">
              <Linha icone={<Percent className="size-3.5" />} rotulo="Tributação">
                {tributacao ?? naoAchou}
              </Linha>
              <Linha icone={<RefreshCw className="size-3.5" />} rotulo="Reajuste">
                {extraction!.adjustmentIndex?.trim() || naoAchou}
              </Linha>
              <Linha icone={<CalendarDays className="size-3.5" />} rotulo="1º vencimento">
                {vencimento || naoAchou}
              </Linha>
              <Linha icone={<Clock className="size-3.5" />} rotulo="Vigência">
                {detalhes?.vigencia?.trim() || naoAchou}
              </Linha>
              <Linha icone={<Wallet className="size-3.5" />} rotulo="Pagamento">
                {detalhes?.tipoPagamento?.trim() || naoAchou}
              </Linha>
            </div>
            <p className="mt-2 text-xs text-muted-foreground">
              A IA só ajuda: confira e corrija nos dados da proposta abaixo.
              {leitura.readAt ? ` Lido em ${formatDateTimeMinutesBr(leitura.readAt)}.` : ""}
            </p>
          </>
        )}
      </div>
    </section>
  );
}
