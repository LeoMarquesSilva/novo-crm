"use client";

import { useEffect, useRef, useState, type KeyboardEvent, type MouseEvent, type PointerEvent } from "react";
import { CopyPlus, FileWarning, Loader2, PenLine, Plus, Signature, X } from "lucide-react";

import { CrmUserLabel } from "@/components/crm/crm-user-label";
import { Button } from "@/components/ui/button";
import {
  ajustarAsPaginas,
  limitarNaPagina,
  medidaEmPixels,
  posicionarNoPonto,
  resumoDasPosicoes,
  TAMANHO_PIN,
  vagaLivreNoRodape,
  type MedidaPagina,
  type PosicaoAssinatura,
  type TipoPosicao,
} from "@/lib/crm/contrato-posicoes/posicoes";
import { cn } from "@/lib/utils";

export type SignatarioNoEditor = {
  id: string;
  nome: string;
  legenda: string;
  avatarUrl: string | null;
  /** Posição fixa na lista completa: dá a cor, mesmo se alguém for desmarcado. */
  ordem: number;
};

/** Posição em edição: ligada ao signatário da tela, não ao e-mail (que ainda pode ser corrigido). */
export type PinNoEditor = Omit<PosicaoAssinatura, "email"> & { uid: string; signatarioId: string };

const CORES = ["#2563EB", "#16875D", "#C17A0A", "#7F56D9", "#D92D48", "#0284C7"];

const corDe = (signatario: SignatarioNoEditor) => CORES[signatario.ordem % CORES.length]!;

function iniciais(nome: string): string {
  return nome
    .split(/\s+/)
    .map((parte) => parte[0])
    .filter(Boolean)
    .slice(0, 2)
    .join("")
    .toUpperCase();
}

const NOME_DO_TIPO: Record<TipoPosicao, string> = { assinatura: "Assinatura", rubrica: "Rubrica" };

/** Evento do navegador: o diálogo de envio gravou posições e o cartão da aba precisa recarregar. */
export function eventoDePosicoes(leadId: string): string {
  return `crm:posicoes-assinatura:${leadId}`;
}

export function avisarPosicoesGravadas(leadId: string): void {
  window.dispatchEvent(new Event(eventoDePosicoes(leadId)));
}

export function novoUid(): string {
  return `p-${Math.random().toString(36).slice(2, 10)}`;
}

export function pinsDasPosicoes(posicoes: PosicaoAssinatura[], idDoEmail: (email: string) => string): PinNoEditor[] {
  return posicoes.map(({ email, ...resto }) => ({ ...resto, uid: novoUid(), signatarioId: idDoEmail(email) }));
}

/** Volta para o formato gravado; pin de quem está sem e-mail fica de fora. */
export function posicoesDosPins(pins: PinNoEditor[], emailDoId: (id: string) => string | null): PosicaoAssinatura[] {
  return pins.flatMap((pin) => {
    const email = emailDoId(pin.signatarioId);
    if (!email) return [];
    const { tipo, pagina, x, y, larguraPagina, alturaPagina } = pin;
    return [{ email, tipo, pagina, x, y, larguraPagina, alturaPagina }];
  });
}

/** Quem tem o quê: foto, cor do pin e a contagem (ou "Sem marcação"). */
export function PosicoesResumo({ signatarios, pins }: { signatarios: SignatarioNoEditor[]; pins: PinNoEditor[] }) {
  return (
    <ul className="divide-y divide-border">
      {signatarios.map((s) => {
        const resumo = resumoDasPosicoes(pins.filter((p) => p.signatarioId === s.id));
        return (
          <li key={s.id} className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 py-2 first:pt-0 last:pb-0">
            <span className="flex min-w-0 items-center gap-2">
              <span
                className="size-2.5 shrink-0 rounded-(--radius-v2-full)"
                style={{ backgroundColor: corDe(s) }}
                aria-hidden
              />
              <CrmUserLabel name={s.nome} avatarUrl={s.avatarUrl} size="xs" variant="inline" />
            </span>
            <span className={cn("text-xs tabular-nums", resumo ? "font-semibold text-text-secondary-v2" : "text-muted-foreground")}>
              {resumo ?? "Sem marcação"}
            </span>
          </li>
        );
      })}
    </ul>
  );
}

type PdfDocumento = Awaited<ReturnType<(typeof import("unpdf"))["getDocumentProxy"]>>;
type EstadoPdf =
  | { status: "carregando" }
  | { status: "erro"; mensagem: string }
  | { status: "pronto"; doc: PdfDocumento; paginas: MedidaPagina[] };

function usePdfDaVersao(leadId: string, versionId: string): EstadoPdf {
  const [estado, setEstado] = useState<{ chave: string; valor: EstadoPdf } | null>(null);
  const chave = `${leadId}:${versionId}`;

  useEffect(() => {
    let ativo = true;
    let aberto: PdfDocumento | null = null;
    void (async () => {
      try {
        const res = await fetch(
          `/api/crm/leads/${encodeURIComponent(leadId)}/documents/versions/${encodeURIComponent(versionId)}/download?inline=1`,
          { cache: "no-store" },
        );
        const payload = (await res.json().catch(() => null)) as { ok?: boolean; signedUrl?: string; error?: string } | null;
        if (!res.ok || !payload?.ok || !payload.signedUrl) {
          throw new Error(payload?.error ?? "Não foi possível baixar o contrato.");
        }
        const arquivo = await fetch(payload.signedUrl, { cache: "no-store" });
        if (!arquivo.ok) throw new Error("Não foi possível baixar o contrato.");
        const { getDocumentProxy } = await import("unpdf");
        const doc = await getDocumentProxy(new Uint8Array(await arquivo.arrayBuffer()));
        aberto = doc;
        const paginas: MedidaPagina[] = [];
        for (let n = 1; n <= doc.numPages; n++) {
          const { width, height } = (await doc.getPage(n)).getViewport({ scale: 1 });
          paginas.push(medidaEmPixels(width, height));
        }
        if (ativo) setEstado({ chave: `${leadId}:${versionId}`, valor: { status: "pronto", doc, paginas } });
      } catch (error) {
        console.error("[posicoes] falha ao abrir o PDF", error);
        if (ativo) {
          setEstado({
            chave: `${leadId}:${versionId}`,
            valor: { status: "erro", mensagem: "Não foi possível abrir o PDF do contrato. Feche e tente de novo." },
          });
        }
      }
    })();
    return () => {
      ativo = false;
      void aberto?.loadingTask.destroy();
    };
  }, [leadId, versionId]);

  return estado?.chave === chave ? estado.valor : { status: "carregando" };
}

/** Desenha a página só quando ela chega perto da área visível. */
function PaginaPdf({ doc, numero }: { doc: PdfDocumento; numero: number }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const [visivel, setVisivel] = useState(() => typeof IntersectionObserver === "undefined");
  const [falhou, setFalhou] = useState(false);

  useEffect(() => {
    if (visivel || !ref.current) return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) setVisivel(true);
      },
      { rootMargin: "600px" },
    );
    observer.observe(ref.current);
    return () => observer.disconnect();
  }, [visivel]);

  useEffect(() => {
    if (!visivel) return;
    let cancelado = false;
    let tarefa: { cancel: () => void } | null = null;
    void (async () => {
      try {
        const pagina = await doc.getPage(numero);
        const canvas = ref.current;
        if (cancelado || !canvas) return;
        const viewport = pagina.getViewport({ scale: 2 });
        canvas.width = viewport.width;
        canvas.height = viewport.height;
        const render = pagina.render({ canvas, canvasContext: canvas.getContext("2d")!, viewport });
        tarefa = render;
        await render.promise;
      } catch (error) {
        if (cancelado) return;
        console.error("[posicoes] falha ao desenhar a página", numero, error);
        setFalhou(true);
      }
    })();
    return () => {
      cancelado = true;
      tarefa?.cancel();
    };
  }, [doc, numero, visivel]);

  return (
    <>
      <canvas ref={ref} className="pointer-events-none block h-full w-full" aria-hidden />
      {falhou ? (
        // Página em branco não pode receber pin: o clique para aqui.
        <div
          role="alert"
          className="absolute inset-0 flex cursor-default items-center justify-center bg-white p-6 text-center text-sm text-danger-text"
          onClick={(e) => e.stopPropagation()}
        >
          Não foi possível mostrar esta página. Feche e abra de novo antes de marcar nela.
        </div>
      ) : null}
    </>
  );
}

function Pin({
  pin,
  cor,
  nome,
  onMover,
  onApagar,
}: {
  pin: PinNoEditor;
  cor: string;
  nome: string;
  onMover: (canto: { x: number; y: number }) => void;
  onApagar: () => void;
}) {
  const arrasto = useRef<{ clientX: number; clientY: number; x: number; y: number; escala: number } | null>(null);
  const tamanho = TAMANHO_PIN[pin.tipo];
  const pagina = { largura: pin.larguraPagina, altura: pin.alturaPagina };
  const Icone = pin.tipo === "assinatura" ? Signature : PenLine;
  const primeiroNome = nome.split(/\s+/)[0] ?? nome;

  function comecar(e: PointerEvent<HTMLDivElement>) {
    const largura = e.currentTarget.parentElement?.getBoundingClientRect().width;
    if (!largura) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    arrasto.current = { clientX: e.clientX, clientY: e.clientY, x: pin.x, y: pin.y, escala: pin.larguraPagina / largura };
  }

  function arrastar(e: PointerEvent<HTMLDivElement>) {
    const inicio = arrasto.current;
    if (!inicio) return;
    onMover(
      limitarNaPagina(
        pin.tipo,
        {
          x: inicio.x + (e.clientX - inicio.clientX) * inicio.escala,
          y: inicio.y + (e.clientY - inicio.clientY) * inicio.escala,
        },
        pagina,
      ),
    );
  }

  function teclar(e: KeyboardEvent<HTMLDivElement>) {
    if (e.key === "Delete" || e.key === "Backspace") {
      e.preventDefault();
      onApagar();
      return;
    }
    const passo = e.shiftKey ? 10 : 2;
    const delta = (
      { ArrowLeft: [-passo, 0], ArrowRight: [passo, 0], ArrowUp: [0, -passo], ArrowDown: [0, passo] } as Record<
        string,
        [number, number]
      >
    )[e.key];
    if (!delta) return;
    e.preventDefault();
    onMover(limitarNaPagina(pin.tipo, { x: pin.x + delta[0], y: pin.y + delta[1] }, pagina));
  }

  return (
    <div
      role="group"
      tabIndex={0}
      aria-label={`${NOME_DO_TIPO[pin.tipo]} de ${nome}, página ${pin.pagina}. Setas movem, Delete apaga.`}
      title={`${NOME_DO_TIPO[pin.tipo]} de ${nome}`}
      data-pin={pin.tipo}
      className="absolute flex cursor-grab touch-none select-none items-center justify-center rounded-(--radius-v2-sm) border-2 bg-white/80 text-[11px] font-bold leading-tight shadow-(--shadow-v2-sm) outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-1 active:cursor-grabbing"
      style={{
        left: `${(pin.x / pin.larguraPagina) * 100}%`,
        top: `${(pin.y / pin.alturaPagina) * 100}%`,
        width: `${(tamanho.largura / pin.larguraPagina) * 100}%`,
        height: `${(tamanho.altura / pin.alturaPagina) * 100}%`,
        borderColor: cor,
        color: cor,
      }}
      onPointerDown={comecar}
      onPointerMove={arrastar}
      onPointerUp={() => (arrasto.current = null)}
      onPointerCancel={() => (arrasto.current = null)}
      onClick={(e) => e.stopPropagation()}
      onKeyDown={teclar}
    >
      <span className="flex min-w-0 items-center gap-1 overflow-hidden px-1">
        <Icone className="size-3.5 shrink-0" aria-hidden />
        <span className="truncate">{pin.tipo === "assinatura" ? primeiroNome : iniciais(nome)}</span>
      </span>
      <button
        type="button"
        aria-label={`Apagar ${NOME_DO_TIPO[pin.tipo].toLowerCase()} de ${nome} na página ${pin.pagina}`}
        className="absolute -right-2.5 -top-2.5 flex size-5 items-center justify-center rounded-(--radius-v2-full) text-white shadow-(--shadow-v2-sm)"
        style={{ backgroundColor: cor }}
        onPointerDown={(e) => e.stopPropagation()}
        onKeyDown={(e) => e.stopPropagation()}
        onClick={(e) => {
          e.stopPropagation();
          onApagar();
        }}
      >
        <X className="size-3" aria-hidden />
      </button>
    </div>
  );
}

/**
 * Páginas do PDF do contrato com os pins de assinatura e rubrica: escolhe quem, escolhe o tipo e
 * clica no lugar; arrasta para mover, × apaga.
 */
export function PosicoesEditor({
  leadId,
  versionId,
  signatarios,
  pins,
  onChange,
  onProntoParaSalvar,
}: {
  leadId: string;
  versionId: string;
  signatarios: SignatarioNoEditor[];
  pins: PinNoEditor[];
  onChange: (pins: PinNoEditor[]) => void;
  /** Só dá para salvar com o PDF aberto e nenhuma posição fora das páginas dele. */
  onProntoParaSalvar: (pronto: boolean) => void;
}) {
  const pdf = usePdfDaVersao(leadId, versionId);
  const [escolhido, setEscolhido] = useState("");
  const [tipo, setTipo] = useState<TipoPosicao>("assinatura");
  const ativo = signatarios.find((s) => s.id === escolhido) ?? signatarios[0];
  const ordem = ativo?.ordem ?? 0;
  const paginas = pdf.status === "pronto" ? pdf.paginas : [];
  /** Posições de uma versão com mais páginas que a atual: ninguém as veria. */
  const foraDoArquivo = pdf.status === "pronto" ? pins.filter((p) => p.pagina > pdf.paginas.length) : [];
  const prontoParaSalvar = pdf.status === "pronto" && foraDoArquivo.length === 0;

  useEffect(() => {
    onProntoParaSalvar(prontoParaSalvar);
  }, [prontoParaSalvar, onProntoParaSalvar]);

  useEffect(() => {
    if (pdf.status !== "pronto") return;
    const { posicoes, mudou } = ajustarAsPaginas(pins, pdf.paginas);
    if (mudou) onChange(posicoes);
  }, [pdf, pins, onChange]);

  const rubricaEm = (pagina: number) =>
    pins.some((p) => p.signatarioId === ativo?.id && p.tipo === "rubrica" && p.pagina === pagina);
  const rubricadoEmTodas = paginas.length > 0 && paginas.every((_, i) => rubricaEm(i + 1));

  function novoPin(tipoDoPin: TipoPosicao, pagina: number, medida: MedidaPagina, canto: { x: number; y: number }): PinNoEditor {
    return {
      uid: novoUid(),
      signatarioId: ativo!.id,
      tipo: tipoDoPin,
      pagina,
      ...canto,
      larguraPagina: medida.largura,
      alturaPagina: medida.altura,
    };
  }

  function colocarNoClique(e: MouseEvent<HTMLDivElement>, pagina: number, medida: MedidaPagina) {
    if (!ativo) return;
    const area = e.currentTarget.getBoundingClientRect();
    if (!area.width || !area.height) return;
    const ponto = {
      x: ((e.clientX - area.left) / area.width) * medida.largura,
      y: ((e.clientY - area.top) / area.height) * medida.altura,
    };
    onChange([...pins, novoPin(tipo, pagina, medida, posicionarNoPonto(tipo, ponto, medida))]);
  }

  const rodape = (pagina: number, medida: MedidaPagina) =>
    vagaLivreNoRodape(
      pins.filter((p) => p.pagina === pagina),
      medida,
    );

  /** Atalho sem clicar na página (teclado): rubrica no rodapé, assinatura no centro baixo. */
  function colocarNaPagina(pagina: number, medida: MedidaPagina) {
    if (!ativo) return;
    const canto =
      tipo === "rubrica"
        ? rodape(pagina, medida)
        : posicionarNoPonto(tipo, { x: medida.largura / 2, y: medida.altura * 0.6 + ordem * 90 }, medida);
    onChange([...pins, novoPin(tipo, pagina, medida, canto)]);
  }

  function rubricarTodas() {
    if (!ativo) return;
    if (rubricadoEmTodas) {
      onChange(pins.filter((p) => !(p.signatarioId === ativo.id && p.tipo === "rubrica")));
      return;
    }
    const novas = paginas.flatMap((medida, i) =>
      rubricaEm(i + 1) ? [] : [novoPin("rubrica", i + 1, medida, rodape(i + 1, medida))],
    );
    onChange([...pins, ...novas]);
  }

  if (!ativo) {
    return <p className="text-sm text-muted-foreground">Inclua pelo menos um signatário para marcar as posições.</p>;
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-3 md:flex-row md:gap-4">
      <div className="shrink-0 space-y-3 md:w-64 md:overflow-y-auto md:pr-1">
        <div className="space-y-1.5">
          <p className="text-xs font-semibold text-muted-foreground">Quem assina</p>
          <div role="radiogroup" aria-label="Quem assina" className="flex gap-1.5 overflow-x-auto pb-1 md:flex-col md:overflow-visible md:pb-0">
            {signatarios.map((s) => {
              const marcado = s.id === ativo.id;
              const resumo = resumoDasPosicoes(pins.filter((p) => p.signatarioId === s.id));
              return (
                <button
                  key={s.id}
                  type="button"
                  role="radio"
                  aria-checked={marcado}
                  onClick={() => setEscolhido(s.id)}
                  className={cn(
                    "flex shrink-0 items-center gap-2 rounded-(--radius-v2-md) border px-2.5 py-1.5 text-left transition-colors",
                    marcado ? "border-interactive-300 bg-interactive-50" : "border-border bg-white hover:bg-neutral-50",
                  )}
                >
                  <span className="size-2.5 shrink-0 rounded-(--radius-v2-full)" style={{ backgroundColor: corDe(s) }} aria-hidden />
                  <span className="min-w-0 max-w-48">
                    <CrmUserLabel name={s.nome} avatarUrl={s.avatarUrl} size="xs" variant="inline" />
                    <span className="block truncate text-[11px] text-muted-foreground">{resumo ?? s.legenda}</span>
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        <div className="space-y-1.5">
          <p className="text-xs font-semibold text-muted-foreground">O que marcar</p>
          <div role="radiogroup" aria-label="O que marcar" className="grid grid-cols-2 gap-1 rounded-(--radius-v2-lg) bg-neutral-100 p-1">
            {(["assinatura", "rubrica"] as const).map((opcao) => {
              const Icone = opcao === "assinatura" ? Signature : PenLine;
              return (
                <button
                  key={opcao}
                  type="button"
                  role="radio"
                  aria-checked={tipo === opcao}
                  onClick={() => setTipo(opcao)}
                  className={cn(
                    "flex h-8 items-center justify-center gap-1.5 rounded-(--radius-v2-md) text-xs font-semibold",
                    tipo === opcao ? "bg-white text-foreground shadow-(--shadow-v2-xs)" : "text-muted-foreground hover:text-foreground",
                  )}
                >
                  <Icone className="size-3.5" aria-hidden />
                  {NOME_DO_TIPO[opcao]}
                </button>
              );
            })}
          </div>
        </div>

        <Button
          type="button"
          variant="outline"
          size="sm"
          className="w-full gap-2"
          disabled={pdf.status !== "pronto"}
          onClick={rubricarTodas}
        >
          <CopyPlus className="size-3.5" aria-hidden />
          {rubricadoEmTodas ? "Tirar rubrica de todas as páginas" : "Rubricar todas as páginas"}
        </Button>

        <p className="hidden text-xs text-muted-foreground md:block">
          Clique na página para colocar o pin de <strong className="font-semibold text-foreground">{ativo.nome}</strong>.
          Arraste para mover; o × apaga.
        </p>
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto rounded-(--radius-v2-lg) border border-border bg-neutral-100 p-3 sm:p-4">
        {pdf.status === "carregando" ? (
          <div className="flex items-center justify-center gap-2 py-16 text-sm text-muted-foreground">
            <Loader2 className="size-4 animate-spin" aria-hidden />
            Abrindo o contrato…
          </div>
        ) : pdf.status === "erro" ? (
          <div className="flex items-center justify-center gap-2 py-16 text-sm text-danger-text" role="alert">
            <FileWarning className="size-4 shrink-0" aria-hidden />
            {pdf.mensagem}
          </div>
        ) : (
          <div className="mx-auto max-w-[680px] space-y-4">
            {foraDoArquivo.length > 0 ? (
              <div
                role="alert"
                className="flex flex-wrap items-center justify-between gap-2 rounded-(--radius-v2-md) border border-warning-border bg-warning-bg px-3 py-2.5 text-sm text-warning-text"
              >
                <p>
                  {foraDoArquivo.length === 1 ? "1 posição estava" : `${foraDoArquivo.length} posições estavam`} em página
                  que este arquivo não tem. Apague e marque de novo onde for.
                </p>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => onChange(pins.filter((p) => p.pagina <= pdf.paginas.length))}
                >
                  Apagar essas posições
                </Button>
              </div>
            ) : null}
            {pdf.paginas.map((medida, i) => {
              const numero = i + 1;
              return (
                <figure key={numero} className="space-y-1.5">
                  <figcaption className="flex items-center justify-between gap-2 text-xs text-muted-foreground">
                    <span className="tabular-nums">
                      Página {numero} de {pdf.paginas.length}
                    </span>
                    <button
                      type="button"
                      className="inline-flex items-center gap-1 font-semibold text-interactive-700 hover:underline"
                      onClick={() => colocarNaPagina(numero, medida)}
                    >
                      <Plus className="size-3" aria-hidden />
                      {NOME_DO_TIPO[tipo]} nesta página
                    </button>
                  </figcaption>
                  <div
                    data-pagina={numero}
                    className="relative w-full cursor-crosshair bg-white shadow-(--shadow-v2-sm)"
                    style={{ aspectRatio: `${medida.largura} / ${medida.altura}` }}
                    onClick={(e) => colocarNoClique(e, numero, medida)}
                  >
                    <PaginaPdf doc={pdf.doc} numero={numero} />
                    {pins
                      .filter((p) => p.pagina === numero)
                      .map((pin) => {
                        const dono = signatarios.find((s) => s.id === pin.signatarioId);
                        // Pin de quem saiu da lista não aparece aqui; o envio avisa sobre ele.
                        if (!dono) return null;
                        return (
                          <Pin
                            key={pin.uid}
                            pin={pin}
                            cor={corDe(dono)}
                            nome={dono.nome}
                            onMover={(canto) => onChange(pins.map((p) => (p.uid === pin.uid ? { ...p, ...canto } : p)))}
                            onApagar={() => onChange(pins.filter((p) => p.uid !== pin.uid))}
                          />
                        );
                      })}
                  </div>
                </figure>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
