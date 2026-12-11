"use client";

import { useEffect, useState, type ReactNode } from "react";
import {
  Banknote,
  Building2,
  CheckCircle2,
  ClipboardList,
  FileSignature,
  ListChecks,
  Loader2,
  PenLine,
  Send,
  Sparkles,
  TriangleAlert,
  UserRound,
} from "lucide-react";

import { ArquivoTipoIcone, IaSelo } from "@/components/crm/crm-marcas";
import { CrmSelectContent, CrmSelectItem, CrmSelectValue } from "@/components/crm/crm-select";
import { CrmUserLabel } from "@/components/crm/crm-user-label";
import { Button } from "@/components/ui/button";
import { DateInputBr } from "@/components/ui/date-input-br";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectTrigger } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { AreaIconLabel } from "@/lib/crm/area-lucide-icon";
import type { ContractAdjustmentIndex } from "@/lib/crm/contract-engine/types";
import {
  indiceDeReajuste,
  PEDIDO_REAJUSTE_INDICES,
  PEDIDO_REAJUSTE_PERIODOS,
} from "@/lib/crm/contrato-arquivo/pedido";
import type { PedidoContratoView } from "@/lib/crm/contrato-arquivo/pedido-server";
import { somarDiasUteis } from "@/lib/dias-uteis";
import { formatDateYmdBr, saoPauloDateYmd } from "@/lib/format-datetime";
import { dialogSelectOutsideHandlers } from "@/lib/ui/base-ui-select-dialog";
import { cn } from "@/lib/utils";

export type PedidoForm = PedidoContratoView["defaults"];

/** Prazo sugerido para a equipe de contratos quando o pedido ainda não tem: 2 dias úteis (ANBIMA). */
const PRAZO_SUGERIDO_DIAS_UTEIS = 2;

const OBRIGATORIOS: Array<{ campo: keyof PedidoForm; rotulo: string }> = [
  { campo: "tipoInstrumento", rotulo: "Tipo de instrumento" },
  { campo: "tipoPagamento", rotulo: "Tipo de pagamento" },
  { campo: "valores", rotulo: "Honorários e vencimento" },
  { campo: "vigencia", rotulo: "Vigência" },
  { campo: "reajusteIndice", rotulo: "Índice de reajuste" },
  { campo: "prazo", rotulo: "Prazo para a equipe de contratos" },
];

/** Campos obrigatórios ainda vazios (para o rodapé dizer o que falta). */
export function camposFaltando(form: PedidoForm): string[] {
  return OBRIGATORIOS.filter(({ campo }) => !String(form[campo] ?? "").trim()).map(({ rotulo }) => rotulo);
}

/** Valor do campo é o que a IA trouxe da proposta (some quando a pessoa muda). */
function camposDaProposta(view: PedidoContratoView, form: PedidoForm): Set<keyof PedidoForm> {
  const lida = view.resumo.leituraProposta;
  const set = new Set<keyof PedidoForm>();
  if (!lida) return set;
  const igual = (a: string, b: string) => Boolean(a.trim()) && a.trim() === b.trim();
  if (igual(form.valores, lida.honorarios.join("\n"))) set.add("valores");
  if (igual(form.objeto, lida.objeto)) set.add("objeto");
  if (igual(form.vigencia, lida.vigencia)) set.add("vigencia");
  if (igual(form.tipoPagamento, lida.tipoPagamento)) set.add("tipoPagamento");
  if (igual(form.primeiroVencimento, lida.primeiroVencimento)) set.add("primeiroVencimento");
  if (form.reajusteIndice && form.reajusteIndice === indiceDeReajuste(lida.reajuste)) set.add("reajusteIndice");
  return set;
}

function DaProposta() {
  return (
    <span className="inline-flex items-center gap-1 rounded-(--radius-v2-full) bg-violet-bg px-1.5 py-0.5 text-[11px] font-medium text-violet-text ring-1 ring-violet-border">
      <Sparkles className="size-3" aria-hidden />
      da proposta
    </span>
  );
}

function Campo({
  id,
  label,
  required,
  ia,
  faltando,
  hint,
  wide,
  children,
}: {
  id: string;
  label: string;
  required?: boolean;
  /** Valor atual veio da leitura da proposta pela IA. */
  ia?: boolean;
  /** Obrigatório vazio depois de tentar enviar. */
  faltando?: boolean;
  hint?: string;
  wide?: boolean;
  children: ReactNode;
}) {
  return (
    <div className={cn("min-w-0 space-y-1.5", wide && "sm:col-span-2")}>
      <div className="flex flex-wrap items-center gap-2">
        <Label htmlFor={id} className="text-xs font-semibold text-foreground">
          {label}
          {required ? <span className="text-danger-text"> *</span> : null}
        </Label>
        {ia ? <DaProposta /> : null}
      </div>
      <div className={cn(faltando && "rounded-(--radius-v2-md) ring-2 ring-danger-border")}>{children}</div>
      {faltando ? (
        <p className="text-xs font-medium text-danger-text">Obrigatório.</p>
      ) : hint ? (
        <p className="text-xs text-muted-foreground">{hint}</p>
      ) : null}
    </div>
  );
}

function Secao({
  icone,
  titulo,
  descricao,
  children,
}: {
  icone: ReactNode;
  titulo: string;
  descricao?: string;
  children: ReactNode;
}) {
  return (
    <section className="space-y-4 rounded-(--radius-v2-xl) border border-border bg-white p-4 sm:p-5">
      <header className="flex items-start gap-3">
        <span className="inline-flex size-8 shrink-0 items-center justify-center rounded-(--radius-v2-md) bg-surface-subtle text-muted-foreground ring-1 ring-border">
          {icone}
        </span>
        <div className="min-w-0">
          <h3 className="text-sm font-semibold text-foreground">{titulo}</h3>
          {descricao ? <p className="mt-0.5 text-xs text-muted-foreground">{descricao}</p> : null}
        </div>
      </header>
      <div className="grid gap-4 sm:grid-cols-2">{children}</div>
    </section>
  );
}

function CampoSelect({
  id,
  value,
  options,
  placeholder,
  disabled,
  onChange,
}: {
  id: string;
  value: string;
  options: Array<{ value: string; label: string }>;
  placeholder: string;
  disabled?: boolean;
  onChange: (value: string) => void;
}) {
  const labels = Object.fromEntries(options.map((o) => [o.value, o.label]));
  return (
    <Select modal={false} items={labels} value={value} disabled={disabled} onValueChange={(next) => onChange(next ?? "")}>
      <SelectTrigger id={id} className="h-10 w-full justify-between font-normal">
        <CrmSelectValue value={value} labels={labels} placeholder={placeholder} />
      </SelectTrigger>
      <CrmSelectContent inModal>
        {options.map((option) => (
          <CrmSelectItem key={option.value} value={option.value}>
            {option.label}
          </CrmSelectItem>
        ))}
      </CrmSelectContent>
    </Select>
  );
}

/** Lista com as opções do campo no banco; sem opções, texto livre (o pedido não pode travar pela configuração). */
function CampoSelectOuTexto({
  id,
  value,
  options,
  placeholder,
  disabled,
  onChange,
}: {
  id: string;
  value: string;
  options: string[];
  placeholder: string;
  disabled?: boolean;
  onChange: (value: string) => void;
}) {
  if (options.length === 0) {
    return (
      <Input id={id} value={value} disabled={disabled} placeholder={placeholder} onChange={(e) => onChange(e.target.value)} />
    );
  }
  const all = value && !options.includes(value) ? [value, ...options] : options;
  return (
    <CampoSelect
      id={id}
      value={value}
      options={all.map((option) => ({ value: option, label: option }))}
      placeholder="Selecione"
      disabled={disabled}
      onChange={onChange}
    />
  );
}

/** Pessoa do escritório: foto (ou iniciais) e nome, no botão e na lista. */
function PessoaSelect({
  id,
  value,
  pessoas,
  disabled,
  onChange,
}: {
  id: string;
  value: string;
  pessoas: Array<{ id: string; nome: string; avatarUrl: string | null }>;
  disabled?: boolean;
  onChange: (value: string) => void;
}) {
  const labels = Object.fromEntries(pessoas.map((p) => [p.id, p.nome]));
  const atual = pessoas.find((p) => p.id === value) ?? null;
  return (
    <Select modal={false} items={labels} value={value} disabled={disabled} onValueChange={(next) => onChange(next ?? "")}>
      <SelectTrigger id={id} className="h-10 w-full justify-between font-normal">
        {atual ? (
          <CrmUserLabel name={atual.nome} avatarUrl={atual.avatarUrl} size="xs" variant="inline" nameClassName="font-normal" />
        ) : (
          <span className="text-muted-foreground">Selecione</span>
        )}
      </SelectTrigger>
      <CrmSelectContent inModal>
        {pessoas.map((p) => (
          <CrmSelectItem key={p.id} value={p.id}>
            <CrmUserLabel name={p.nome} avatarUrl={p.avatarUrl} size="xs" variant="inline" nameClassName="font-normal" />
          </CrmSelectItem>
        ))}
      </CrmSelectContent>
    </Select>
  );
}

/**
 * Pedido do contrato à equipe de Societário e Contratos (refeito em 09/12/2026: "o modal está ruim
 * demais"). Uma coluna em seções — serviços e objeto, honorários, contrato, quem assina, para a equipe
 * de contratos —, cada campo que veio da leitura da proposta marcado "da proposta", e o rodapé dizendo
 * o que falta. Aberto pela aba Contrato e pelo avanço de Proposta Enviada (`avancarEtapa`): aí enviar
 * também leva o lead para Elaboração do Contrato.
 */
export function PedidoContratoDialog({
  leadId,
  view,
  open,
  form,
  onFormChange,
  onOpenChange,
  onSent,
  avancarEtapa = false,
}: {
  leadId: string;
  view: PedidoContratoView;
  open: boolean;
  /** Rascunho: fechar e reabrir mantém o que foi digitado. */
  form: PedidoForm;
  onFormChange: (form: PedidoForm) => void;
  onOpenChange: (open: boolean) => void;
  onSent: () => Promise<void> | void;
  /** Lead em Proposta Enviada: enviar o pedido leva para Elaboração do Contrato. */
  avancarEtapa?: boolean;
}) {
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [tentou, setTentou] = useState(false);
  const patch = (next: Partial<PedidoForm>) => onFormChange({ ...form, ...next });
  const r = view.resumo;
  const lida = r.leituraProposta;
  const daProposta = camposDaProposta(view, form);
  const faltando = camposFaltando(form);
  const falta = (campo: keyof PedidoForm) => tentou && !String(form[campo] ?? "").trim();
  const principal = r.contratantes.find((c) => c.principal) ?? r.contratantes[0] ?? null;
  const escopoDasAreas = r.areas.filter((a) => a.textoLivre.trim() || a.investimentoLivre.trim());

  async function submit() {
    setError(null);
    setTentou(true);
    if (faltando.length > 0) return;
    setSending(true);
    try {
      const res = await fetch(`/api/crm/leads/${encodeURIComponent(leadId)}/contrato/pedido`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...form,
          reajustePeriodicidade: form.reajusteIndice === "Sem reajuste" ? null : form.reajustePeriodicidade,
        }),
      });
      const json = (await res.json().catch(() => ({}))) as { ok?: boolean; error?: string };
      if (!res.ok || !json.ok) throw new Error(json.error ?? "Não foi possível enviar o pedido.");
      await onSent();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Não foi possível enviar o pedido.");
    } finally {
      setSending(false);
    }
  }

  const rotuloEnviar = avancarEtapa
    ? "Enviar pedido e ir para Elaboração do Contrato"
    : view.reviewTask
      ? "Atualizar pedido"
      : "Enviar para a equipe de contratos";

  return (
    <Dialog modal={false} open={open} onOpenChange={(next) => !sending && onOpenChange(next)}>
      <DialogContent
        className="flex max-h-[92vh] w-[calc(100vw-1.5rem)] max-w-3xl flex-col gap-0 overflow-hidden p-0"
        {...dialogSelectOutsideHandlers()}
        // Clique fora não fecha: o formulário é longo (Fechar e X continuam).
        onInteractOutside={(event) => event.preventDefault()}
      >
        <DialogHeader className="border-b border-border px-6 py-4 pr-12">
          <DialogTitle className="flex items-center gap-2 text-v2-heading-lg">
            <FileSignature className="size-5 text-interactive-700" aria-hidden />
            Pedido do contrato
          </DialogTitle>
          <DialogDescription>
            {avancarEtapa
              ? "O cliente aceitou a proposta: confira o que a IA trouxe dela, complete o que falta e envie. O lead vai para Elaboração do Contrato e a equipe de Societário e Contratos recebe o pedido."
              : "Confira o que a IA trouxe da proposta, complete o que falta e envie à equipe de Societário e Contratos."}
          </DialogDescription>
        </DialogHeader>

        <div className="min-h-0 flex-1 space-y-4 overflow-y-auto bg-surface-subtle px-4 py-4 sm:px-6">
          {/* Cliente e proposta: só conferência. */}
          <div className="grid gap-3 rounded-(--radius-v2-xl) border border-border bg-white p-4 sm:grid-cols-3">
            <div className="min-w-0">
              <p className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
                <Building2 className="size-3.5" aria-hidden />
                Cliente
              </p>
              {principal ? (
                <>
                  <p className="mt-0.5 truncate text-sm font-semibold text-foreground" title={principal.razaoSocial}>
                    {principal.razaoSocial}
                  </p>
                  <p className="truncate text-xs text-muted-foreground">
                    {[principal.documento, r.contratantes.length > 1 ? `+${r.contratantes.length - 1} contratante(s)` : ""]
                      .filter(Boolean)
                      .join(" · ")}
                  </p>
                </>
              ) : (
                <p className="mt-0.5 text-sm text-warning-text">Sem contratante no cadastro</p>
              )}
            </div>
            <div className="min-w-0">
              <p className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
                <ClipboardList className="size-3.5" aria-hidden />
                Proposta
              </p>
              {r.proposta ? (
                <p className="mt-0.5 flex min-w-0 items-center gap-1.5 text-sm text-foreground">
                  <ArquivoTipoIcone nome={r.proposta.filename} tamanho="sm" />
                  <span className="truncate" title={r.proposta.filename}>
                    v{r.proposta.versionNumber} · {r.proposta.filename}
                  </span>
                </p>
              ) : (
                <p className="mt-0.5 text-sm text-warning-text">Nenhuma anexada</p>
              )}
            </div>
            <div className="min-w-0">
              <p className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
                <UserRound className="size-3.5" aria-hidden />
                Ponto focal
              </p>
              <p className="mt-0.5 truncate text-sm text-foreground">{r.pontoFocal.nome || "—"}</p>
              <p className="truncate text-xs text-muted-foreground">{r.pontoFocal.email || r.pontoFocal.telefone}</p>
            </div>
            {lida ? (
              <p className="flex items-center gap-2 text-xs text-violet-text sm:col-span-3">
                <IaSelo tamanho="sm" />
                <span>
                  A IA leu a proposta e preencheu os campos marcados <strong>da proposta</strong>. Confira antes de enviar.
                </span>
              </p>
            ) : null}
          </div>

          <Secao
            icone={<ListChecks className="size-4" aria-hidden />}
            titulo="Serviços e objeto"
            descricao="O que o escritório vai fazer. O objeto vai para a cláusula do contrato."
          >
            {lida?.servicos.length ? (
              <div className="space-y-2 sm:col-span-2">
                <p className="flex items-center gap-2 text-xs font-semibold text-foreground">
                  Serviços da proposta <DaProposta />
                </p>
                <ul className="grid gap-2 sm:grid-cols-2">
                  {lida.servicos.map((grupo) => (
                    <li key={grupo.area} className="rounded-(--radius-v2-md) border border-border px-3 py-2">
                      <AreaIconLabel area={grupo.area} size="xs" nameClassName="text-xs font-semibold text-foreground" />
                      <ul className="mt-1 list-disc space-y-0.5 pl-4 text-xs text-text-secondary-v2">
                        {grupo.servicos.map((servico) => (
                          <li key={servico}>{servico}</li>
                        ))}
                      </ul>
                    </li>
                  ))}
                </ul>
              </div>
            ) : escopoDasAreas.length ? (
              <div className="space-y-2 sm:col-span-2">
                <p className="text-xs font-semibold text-foreground">Escopo escrito pelas áreas</p>
                {escopoDasAreas.map((a) => (
                  <div key={a.area} className="rounded-(--radius-v2-md) border border-border px-3 py-2">
                    <AreaIconLabel area={a.area} size="xs" nameClassName="text-xs font-semibold text-foreground" />
                    <p className="mt-1 whitespace-pre-wrap text-xs text-text-secondary-v2">{a.textoLivre}</p>
                    {a.investimentoLivre.trim() ? (
                      <p className="mt-1 whitespace-pre-wrap text-xs font-medium text-foreground">{a.investimentoLivre}</p>
                    ) : null}
                  </div>
                ))}
              </div>
            ) : null}
            <Campo id="pedido-objeto" label="Objeto do contrato" ia={daProposta.has("objeto")} wide>
              <Textarea
                id="pedido-objeto"
                rows={3}
                value={form.objeto}
                disabled={sending}
                placeholder="Os serviços contratados, como vão na cláusula de objeto."
                onChange={(e) => patch({ objeto: e.target.value })}
              />
            </Campo>
          </Secao>

          <Secao
            icone={<Banknote className="size-4" aria-hidden />}
            titulo="Honorários"
            descricao="Como e quando o cliente paga."
          >
            <Campo
              id="pedido-valores"
              label="Honorários e vencimento"
              required
              ia={daProposta.has("valores")}
              faltando={falta("valores")}
              wide
            >
              <Textarea
                id="pedido-valores"
                rows={3}
                value={form.valores}
                disabled={sending}
                placeholder="Ex.: mensalidade de R$ 4.200,00, vencimento todo dia 10; êxito de 10% sobre o recuperado."
                onChange={(e) => patch({ valores: e.target.value })}
              />
            </Campo>
            <Campo
              id="pedido-pagamento"
              label="Tipo de pagamento"
              required
              ia={daProposta.has("tipoPagamento")}
              faltando={falta("tipoPagamento")}
            >
              <CampoSelectOuTexto
                id="pedido-pagamento"
                value={form.tipoPagamento}
                options={view.campos.tipoPagamento.options}
                placeholder="Ex.: Fixo mensal"
                disabled={sending}
                onChange={(v) => patch({ tipoPagamento: v })}
              />
            </Campo>
            <Campo id="pedido-vencimento" label="Primeiro vencimento" ia={daProposta.has("primeiroVencimento")}>
              <DateInputBr
                id="pedido-vencimento"
                value={form.primeiroVencimento}
                disabled={sending}
                onChange={(ymd) => patch({ primeiroVencimento: ymd })}
              />
            </Campo>
            <Campo
              id="pedido-reajuste"
              label="Índice de reajuste"
              required
              ia={daProposta.has("reajusteIndice")}
              faltando={falta("reajusteIndice")}
            >
              <CampoSelect
                id="pedido-reajuste"
                value={form.reajusteIndice}
                options={PEDIDO_REAJUSTE_INDICES.map((v) => ({ value: v, label: v }))}
                placeholder="Selecione"
                disabled={sending}
                onChange={(v) => patch({ reajusteIndice: v as ContractAdjustmentIndex })}
              />
            </Campo>
            <Campo id="pedido-periodicidade" label="Periodicidade do reajuste">
              <CampoSelect
                id="pedido-periodicidade"
                value={form.reajusteIndice === "Sem reajuste" ? "" : String(form.reajustePeriodicidade ?? 12)}
                options={PEDIDO_REAJUSTE_PERIODOS.map((m) => ({ value: String(m), label: `A cada ${m} meses` }))}
                placeholder="—"
                disabled={sending || form.reajusteIndice === "Sem reajuste"}
                onChange={(v) => patch({ reajustePeriodicidade: Number(v) || 12 })}
              />
            </Campo>
          </Secao>

          <Secao icone={<FileSignature className="size-4" aria-hidden />} titulo="Contrato">
            <Campo id="pedido-instrumento" label="Tipo de instrumento" required faltando={falta("tipoInstrumento")}>
              <CampoSelectOuTexto
                id="pedido-instrumento"
                value={form.tipoInstrumento}
                options={view.campos.tipoInstrumento.options}
                placeholder="Ex.: Contrato de Prestação de Serviços Advocatícios"
                disabled={sending}
                onChange={(v) => patch({ tipoInstrumento: v })}
              />
            </Campo>
            <Campo id="pedido-vigencia" label="Vigência" required ia={daProposta.has("vigencia")} faltando={falta("vigencia")}>
              <Input
                id="pedido-vigencia"
                value={form.vigencia}
                disabled={sending}
                placeholder="Ex.: 12 meses a partir da assinatura"
                onChange={(e) => patch({ vigencia: e.target.value })}
              />
            </Campo>
          </Secao>

          <Secao
            icone={<PenLine className="size-4" aria-hidden />}
            titulo="Quem assina e quem gere"
            descricao="Quem assina vai para a D4Sign; o gestor acompanha o contrato no escritório."
          >
            <Campo id="pedido-signatario" label="Quem assina pelo cliente">
              <Input
                id="pedido-signatario"
                value={form.signatarioNome}
                disabled={sending}
                placeholder="Nome"
                onChange={(e) => patch({ signatarioNome: e.target.value })}
              />
            </Campo>
            <Campo id="pedido-signatario-email" label="E-mail de quem assina">
              <Input
                id="pedido-signatario-email"
                type="email"
                value={form.signatarioEmail}
                disabled={sending}
                placeholder="nome@empresa.com.br"
                onChange={(e) => patch({ signatarioEmail: e.target.value })}
              />
            </Campo>
            <Campo id="pedido-gestor" label="Gestor do contrato" wide>
              <PessoaSelect
                id="pedido-gestor"
                value={form.gestorContratoId ?? ""}
                pessoas={view.usuarios}
                disabled={sending}
                onChange={(v) => patch({ gestorContratoId: v || null })}
              />
            </Campo>
          </Secao>

          <Secao
            icone={<Send className="size-4" aria-hidden />}
            titulo="Para a equipe de contratos"
            descricao="A equipe de Societário e Contratos recebe o aviso no CRM e por e-mail."
          >
            <Campo
              id="pedido-prazo"
              label="Prazo para montar o contrato"
              required
              faltando={falta("prazo")}
              hint={form.prazo ? `Até ${formatDateYmdBr(form.prazo)}.` : undefined}
            >
              <DateInputBr
                id="pedido-prazo"
                value={form.prazo}
                disabled={sending}
                minYmd={saoPauloDateYmd()}
                onChange={(ymd) => patch({ prazo: ymd })}
              />
            </Campo>
            <Campo id="pedido-observacoes" label="Observações" wide>
              <Textarea
                id="pedido-observacoes"
                rows={3}
                value={form.observacoes}
                disabled={sending}
                placeholder="Cláusulas especiais, condições negociadas, o que mudou desde a proposta…"
                onChange={(e) => patch({ observacoes: e.target.value })}
              />
            </Campo>
          </Secao>
        </div>

        {error ? (
          <p
            role="alert"
            className="flex items-center gap-2 border-t border-danger-border bg-danger-bg px-6 py-2 text-xs font-medium text-danger-text"
          >
            <TriangleAlert className="size-3.5 shrink-0" aria-hidden />
            {error}
          </p>
        ) : null}
        <DialogFooter className="flex-col items-stretch gap-3 border-t border-border px-6 py-4 sm:flex-row sm:items-center sm:justify-between">
          {faltando.length ? (
            <p className={cn("text-xs", tentou ? "font-medium text-danger-text" : "text-muted-foreground")}>
              Falta preencher: {faltando.join(", ")}.
            </p>
          ) : (
            <p className="flex items-center gap-1.5 text-xs font-medium text-success-text">
              <CheckCircle2 className="size-3.5" aria-hidden />
              Tudo pronto para enviar.
            </p>
          )}
          <div className="flex flex-col-reverse gap-2 sm:flex-row">
            <Button type="button" variant="outline" disabled={sending} onClick={() => onOpenChange(false)}>
              Fechar
            </Button>
            <Button type="button" variant="primary" className="gap-2" disabled={sending} onClick={() => void submit()}>
              {sending ? <Loader2 className="size-4 animate-spin" aria-hidden /> : <Send className="size-4" aria-hidden />}
              {rotuloEnviar}
            </Button>
          </div>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/** Rascunho inicial: o que veio do servidor e, sem prazo, a sugestão de 2 dias úteis. */
export function rascunhoInicialDoPedido(view: PedidoContratoView, hoje = saoPauloDateYmd()): PedidoForm {
  return {
    ...view.defaults,
    prazo: view.defaults.prazo || somarDiasUteis(hoje, PRAZO_SUGERIDO_DIAS_UTEIS),
  };
}

/**
 * Pedido do contrato aberto pelo avanço de etapa (botão do topo da ficha ou arrasto no quadro): carrega
 * os dados (GET .../contrato/pedido), guarda o rascunho enquanto aberto e, ao enviar, chama `onDone`.
 */
export function PedidoContratoAvanco({
  leadId,
  open,
  onOpenChange,
  onDone,
}: {
  leadId: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onDone: () => void;
}) {
  const [view, setView] = useState<PedidoContratoView | null>(null);
  const [form, setForm] = useState<PedidoForm | null>(null);
  const [erro, setErro] = useState<string | null>(null);

  useEffect(() => {
    if (!open || view) return;
    let cancelado = false;
    fetch(`/api/crm/leads/${encodeURIComponent(leadId)}/contrato/pedido`, { cache: "no-store" })
      .then((res) => res.json())
      .then((json: { ok?: boolean; error?: string; data?: PedidoContratoView }) => {
        if (cancelado) return;
        if (!json.ok || !json.data) throw new Error(json.error ?? "Não foi possível carregar o pedido.");
        setView(json.data);
        setForm(rascunhoInicialDoPedido(json.data));
      })
      .catch((e: unknown) => {
        if (!cancelado) setErro(e instanceof Error ? e.message : "Não foi possível carregar o pedido.");
      });
    return () => {
      cancelado = true;
    };
  }, [open, view, leadId]);

  if (!open) return null;
  if (!view || !form) {
    return (
      <Dialog modal={false} open onOpenChange={onOpenChange}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <FileSignature className="size-5 text-interactive-700" aria-hidden />
              Pedido do contrato
            </DialogTitle>
            <DialogDescription>Carregando o que a IA leu da proposta…</DialogDescription>
          </DialogHeader>
          {erro ? (
            <p role="alert" className="flex items-center gap-2 text-sm text-danger-text">
              <TriangleAlert className="size-4 shrink-0" aria-hidden />
              {erro}
            </p>
          ) : (
            <p role="status" className="flex items-center gap-2 text-sm text-muted-foreground">
              <Loader2 className="size-4 animate-spin" aria-hidden />
              Carregando…
            </p>
          )}
        </DialogContent>
      </Dialog>
    );
  }
  return (
    <PedidoContratoDialog
      leadId={leadId}
      view={view}
      open={open}
      form={form}
      onFormChange={setForm}
      onOpenChange={onOpenChange}
      avancarEtapa={view.stage === "proposta_enviada"}
      onSent={() => {
        onOpenChange(false);
        setView(null);
        setForm(null);
        onDone();
      }}
    />
  );
}
