"use client";

import { useState } from "react";
import { FileText, PenLine, Sparkles } from "lucide-react";

import { cn } from "@/lib/utils";

const SELO = {
  sm: { box: "size-6 rounded-(--radius-v2-sm)", icon: "size-3.5" },
  md: { box: "size-8 rounded-(--radius-v2-md)", icon: "size-4" },
  lg: { box: "size-10 rounded-(--radius-v2-lg)", icon: "size-5" },
} as const;
export type SeloTamanho = keyof typeof SELO;

/** Selo da IA: o mesmo ícone (Sparkles) das outras telas com IA, em violeta. */
export function IaSelo({ tamanho = "md", className }: { tamanho?: SeloTamanho; className?: string }) {
  const s = SELO[tamanho];
  return (
    <span
      className={cn("inline-flex shrink-0 items-center justify-center bg-violet-bg text-violet-text ring-1 ring-violet-border", s.box, className)}
      aria-hidden
    >
      <Sparkles className={s.icon} />
    </span>
  );
}

/** Logo oficial da D4Sign (`public/brand/fontes/d4sign.png`); se não carregar, ícone de assinatura. */
export function D4SignLogo({ tamanho = "md", className }: { tamanho?: SeloTamanho; className?: string }) {
  const [falhou, setFalhou] = useState(false);
  const s = SELO[tamanho];
  if (falhou) {
    return (
      <span className={cn("inline-flex shrink-0 items-center justify-center bg-neutral-900 text-white", s.box, className)} aria-hidden>
        <PenLine className={s.icon} />
      </span>
    );
  }
  return (
    // Arquivo local pequeno em public/brand; sem otimização do next/image.
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src="/brand/fontes/d4sign.png"
      alt=""
      className={cn("shrink-0 object-cover", s.box, className)}
      onError={() => setFalhou(true)}
    />
  );
}

/** Ícone do tipo do arquivo pelo nome: Word (azul do Word), PDF (vermelho) ou documento genérico. */
export function ArquivoTipoIcone({
  nome,
  tamanho = "md",
  className,
}: {
  nome: string | null | undefined;
  tamanho?: SeloTamanho;
  className?: string;
}) {
  const ext = (nome ?? "").toLowerCase().split(".").at(-1) ?? "";
  const s = SELO[tamanho];
  const texto = tamanho === "sm" ? "text-[9px]" : tamanho === "md" ? "text-[10px]" : "text-xs";
  if (ext === "docx" || ext === "doc") {
    return (
      <span
        className={cn("inline-flex shrink-0 items-center justify-center bg-[#185ABD] font-bold text-white", s.box, texto, className)}
        aria-label="Word"
        role="img"
      >
        W
      </span>
    );
  }
  if (ext === "pdf") {
    return (
      <span
        className={cn("inline-flex shrink-0 items-center justify-center bg-[#D92D20] font-bold text-white", s.box, texto, className)}
        aria-label="PDF"
        role="img"
      >
        PDF
      </span>
    );
  }
  return (
    <span className={cn("inline-flex shrink-0 items-center justify-center bg-neutral-100 text-neutral-600 ring-1 ring-border", s.box, className)} aria-hidden>
      <FileText className={s.icon} />
    </span>
  );
}
