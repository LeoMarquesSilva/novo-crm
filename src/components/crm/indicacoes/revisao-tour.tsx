"use client";

/* eslint-disable react-hooks/set-state-in-effect -- o tour mede o DOM e posiciona o cartão em efeitos. */

/**
 * Tour da aba "Revisar quem indica": escurece a tela, destaca uma parte de cada vez (`data-tour`)
 * e explica com um cartão (Voltar / Próximo). Mesmo jeito dos tours do ORQESTRAI, nas cores do CRM.
 * Abre sozinho na primeira visita de cada usuário (localStorage) e pelo botão "Ver tour".
 */
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { ArrowLeft, ArrowRight, Compass, X } from "lucide-react";

import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

export type PassoTour = { alvo: string; titulo: string; texto: string };

export const PASSOS_TOUR_REVISAO: PassoTour[] = [
  {
    alvo: "progresso",
    titulo: "Revise quem indicou os seus leads",
    texto:
      "Combinado na reunião dos sócios: cada gestor confere quem indicou os leads da área dele. Aqui você vê quantas pessoas já foram conferidas e quantas você já salvou.",
  },
  {
    alvo: "filtros",
    titulo: "Sua fila e o que falta",
    texto:
      "A lista abre na sua fila: os leads que a sua equipe pediu ou cadastrou no RD. \"A fazer por você\" mostra quem você ainda não salvou e onde há divergência. Dá para buscar uma pessoa ou um cliente.",
  },
  {
    alvo: "lista",
    titulo: "Uma pessoa de cada vez",
    texto: "Clique numa pessoa para revisar. O círculo vazio é quem falta; o visto verde é quem já foi salvo; o alerta laranja é divergência entre gestores.",
  },
  {
    alvo: "leads",
    titulo: "Os leads que ela indicou",
    texto: "Os negócios do RD em que ela aparece como quem indicou, com a situação e as áreas. Clique para ver o detalhe ou abra direto no RD.",
  },
  {
    alvo: "nome",
    titulo: "Nome e sobrenome",
    texto:
      "Escreva nome e sobrenome, sem abreviar; as maiúsculas entram sozinhas. Embaixo aparecem nomes parecidos que já existem (de outro gestor, do RH ou do RD): um clique e o nome está certo, sem criar a mesma pessoa duas vezes.",
  },
  {
    alvo: "tipo-empresa",
    titulo: "Tipo e empresa",
    texto:
      "Escolha o tipo (colaborador, cliente, contador, consultor, fundo…) e escreva a empresa, o escritório ou o fundo, que fica sempre em maiúsculas. Se só souber a empresa, marque \"Só sei a empresa\".",
  },
  {
    alvo: "salvar",
    titulo: "Salvar e ir para a próxima",
    texto: "Salve mesmo quando estiver tudo certo: assim conta como conferido. O CRM já abre a próxima pessoa, e dá para desfazer depois.",
  },
  {
    alvo: "aovivo",
    titulo: "Ao vivo com os outros gestores",
    texto:
      "Quando outro gestor salva, a revisão dele aparece na hora, sem recarregar a página, com o botão \"Usar esta\" para concordar. O \"Ver tour\" mostra este guia de novo.",
  },
];

const chaveVisto = (usuarioId: string) => `crm:tour-revisao-indicacoes:v1:${usuarioId}`;

export function tourRevisaoJaVisto(usuarioId: string): boolean {
  try {
    return window.localStorage.getItem(chaveVisto(usuarioId)) === "1";
  } catch {
    return true;
  }
}

function marcarVisto(usuarioId: string) {
  try {
    window.localStorage.setItem(chaveVisto(usuarioId), "1");
  } catch {
    // sem localStorage o tour só volta a abrir pelo botão
  }
}

const Z_TOUR = 115;

/** Posição do alvo na tela; rola até ele e acompanha rolagem e redimensionamento. */
function useRetanguloDoAlvo(alvo: string | null) {
  const [ret, setRet] = useState<DOMRect | null>(null);

  const medir = useCallback(() => {
    if (!alvo) return setRet(null);
    const el = document.querySelector(`[data-tour="${alvo}"]`);
    const r = el?.getBoundingClientRect();
    setRet(r && r.width > 0 && r.height > 0 ? r : null);
  }, [alvo]);

  useLayoutEffect(() => {
    if (!alvo) return;
    document.querySelector(`[data-tour="${alvo}"]`)?.scrollIntoView?.({ block: "center", behavior: "smooth" });
    medir();
    const t1 = window.setTimeout(medir, 220);
    const t2 = window.setTimeout(medir, 480);
    window.addEventListener("resize", medir);
    window.addEventListener("scroll", medir, true);
    return () => {
      window.clearTimeout(t1);
      window.clearTimeout(t2);
      window.removeEventListener("resize", medir);
      window.removeEventListener("scroll", medir, true);
    };
  }, [alvo, medir]);

  return ret;
}

function Holofote({ ret }: { ret: DOMRect | null }) {
  if (!ret) return <div className="fixed inset-0 bg-brand-navy/70" style={{ zIndex: Z_TOUR }} aria-hidden />;
  const folga = 8;
  const x = Math.max(0, ret.left - folga);
  const y = Math.max(0, ret.top - folga);
  const w = ret.width + folga * 2;
  const h = ret.height + folga * 2;
  return (
    <svg className="pointer-events-auto fixed inset-0 h-full w-full" style={{ zIndex: Z_TOUR }} aria-hidden>
      <defs>
        <mask id="tour-revisao-holofote">
          <rect width="100%" height="100%" fill="white" />
          <rect x={x} y={y} width={w} height={h} rx={12} fill="black" />
        </mask>
      </defs>
      <rect width="100%" height="100%" fill="rgba(22,38,59,0.72)" mask="url(#tour-revisao-holofote)" />
      <rect x={x} y={y} width={w} height={h} rx={12} fill="none" stroke="#D4B070" strokeWidth={2} />
    </svg>
  );
}

export function TourRevisao({
  aberto,
  usuarioId,
  onFechar,
  passos = PASSOS_TOUR_REVISAO,
}: {
  aberto: boolean;
  usuarioId: string;
  onFechar: () => void;
  passos?: PassoTour[];
}) {
  const [i, setI] = useState(0);
  const cartao = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState<{ top: number; left: number } | null>(null);

  // Passo que não está na tela (ex.: sem pessoa na lista) é pulado.
  const visiveis = aberto ? passos.filter((p) => typeof document === "undefined" || document.querySelector(`[data-tour="${p.alvo}"]`)) : [];
  const lista = visiveis.length > 0 ? visiveis : passos;
  const passo = aberto ? lista[Math.min(i, lista.length - 1)] : null;
  const ret = useRetanguloDoAlvo(passo?.alvo ?? null);
  const ultimo = i >= lista.length - 1;

  useEffect(() => {
    if (aberto) setI(0);
  }, [aberto]);

  const fechar = useCallback(() => {
    marcarVisto(usuarioId);
    onFechar();
  }, [onFechar, usuarioId]);
  const proximo = useCallback(() => (ultimo ? fechar() : setI((n) => n + 1)), [ultimo, fechar]);
  const voltar = useCallback(() => setI((n) => Math.max(0, n - 1)), []);

  useEffect(() => {
    if (!aberto) return;
    cartao.current?.focus();
    const tecla = (e: globalThis.KeyboardEvent) => {
      if (e.key === "Escape") fechar();
      else if (e.key === "ArrowRight") proximo();
      else if (e.key === "ArrowLeft") voltar();
    };
    window.addEventListener("keydown", tecla);
    return () => window.removeEventListener("keydown", tecla);
  }, [aberto, fechar, proximo, voltar]);

  // Cartão sem cobrir o destaque: embaixo, em cima, à direita ou à esquerda (o que couber); senão, no canto.
  useLayoutEffect(() => {
    if (!ret) return setPos(null);
    const margem = 16;
    const vaoW = window.innerWidth;
    const vaoH = window.innerHeight;
    const largura = Math.min(380, vaoW - margem * 2);
    const altura = cartao.current?.offsetHeight ?? 240;
    const prende = (v: number, max: number) => Math.max(margem, Math.min(v, max));
    const centroX = prende(ret.left + ret.width / 2 - largura / 2, vaoW - largura - margem);
    const alinhaY = prende(ret.top, vaoH - altura - margem);
    if (ret.bottom + margem + altura <= vaoH - margem) setPos({ top: ret.bottom + margem, left: centroX });
    else if (ret.top - margem - altura >= margem) setPos({ top: ret.top - margem - altura, left: centroX });
    else if (ret.right + margem + largura <= vaoW - margem) setPos({ top: alinhaY, left: ret.right + margem });
    else if (ret.left - margem - largura >= margem) setPos({ top: alinhaY, left: ret.left - margem - largura });
    else setPos({ top: vaoH - altura - margem, left: vaoW - largura - margem });
  }, [ret, i]);

  if (!aberto || !passo) return null;

  return (
    <>
      <Holofote ret={ret} />
      <div
        ref={cartao}
        role="dialog"
        aria-modal="true"
        aria-labelledby="tour-revisao-titulo"
        aria-describedby="tour-revisao-texto"
        tabIndex={-1}
        className={cn(
          "fixed w-[min(380px,calc(100vw-2rem))] rounded-(--radius-v2-2xl) border border-white/10 bg-brand-navy p-5 text-white shadow-(--shadow-v2-lg) outline-none",
          !pos && "left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2",
        )}
        style={{ zIndex: Z_TOUR + 1, ...(pos ? { top: pos.top, left: pos.left } : {}) }}
      >
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <span className="flex size-8 items-center justify-center rounded-(--radius-v2-md) bg-brand-gold/15">
              <Compass className="size-4 text-brand-gold" aria-hidden />
            </span>
            <p className="text-xs font-semibold uppercase tracking-[0.08em] text-white/60">
              Passo {Math.min(i, lista.length - 1) + 1} de {lista.length}
            </p>
          </div>
          <button type="button" onClick={fechar} aria-label="Fechar o tour" className="rounded-(--radius-v2-sm) p-1 text-white/60 hover:bg-white/10 hover:text-white">
            <X className="size-4" aria-hidden />
          </button>
        </div>
        <h2 id="tour-revisao-titulo" className="mt-3 text-base font-semibold leading-6">
          {passo.titulo}
        </h2>
        <p id="tour-revisao-texto" className="mt-1.5 text-sm leading-relaxed text-white/80">
          {passo.texto}
        </p>
        <div className="mt-5 flex items-center justify-between gap-2">
          <button type="button" onClick={fechar} className="text-[13px] font-medium text-white/60 hover:text-white">
            Pular
          </button>
          <div className="flex items-center gap-2">
            {i > 0 && (
              <Button type="button" variant="outline" size="sm" onClick={voltar} className="border-white/25 bg-transparent text-white hover:bg-white/10 hover:text-white">
                <ArrowLeft className="mr-1 size-3.5" aria-hidden /> Voltar
              </Button>
            )}
            <Button type="button" size="sm" onClick={proximo} className="bg-brand-gold text-brand-navy hover:bg-brand-gold/90">
              {ultimo ? "Começar a revisar" : "Próximo"}
              {!ultimo && <ArrowRight className="ml-1 size-3.5" aria-hidden />}
            </Button>
          </div>
        </div>
        <div className="mt-4 flex justify-center gap-1" aria-hidden>
          {lista.map((p, n) => (
            <span key={p.alvo} className={cn("h-1.5 rounded-full transition-all", n === Math.min(i, lista.length - 1) ? "w-5 bg-brand-gold" : "w-1.5 bg-white/25")} />
          ))}
        </div>
      </div>
    </>
  );
}
