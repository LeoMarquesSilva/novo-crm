"use client";

/**
 * Serviços contratados: o que os contratos de cada grupo cobrem, lidos na pasta do cliente
 * no SharePoint (tabela icp_group_services). Constantes de natureza e o bloco da ficha do
 * grupo (aba Clientes e painel lateral da aba Serviços).
 */
import { ExternalLink, FileSignature, FolderOpen, TriangleAlert } from "lucide-react";
import { cn } from "@/lib/utils";
import type { IcpContractedService, IcpGroupRow, IcpServiceNature } from "@/modules/icp/domain/compute";
import { IcpAreaBadge } from "./icp-area-icon";
import { formatDate, money } from "./icp-format";
import { focusRing } from "./icp-primitives";
export const NATURE_ORDER: IcpServiceNature[] = ["Contencioso", "Contencioso + Consultivo", "Consultivo"];
export const NATURE_BAR: Record<IcpServiceNature, string> = {
  Contencioso: "bg-chart-1",
  "Contencioso + Consultivo": "bg-chart-4",
  Consultivo: "bg-chart-2",
};
export const NATURE_LABEL: Record<IcpServiceNature, string> = {
  Contencioso: "Contencioso",
  "Contencioso + Consultivo": "Contencioso e consultivo",
  Consultivo: "Consultivo",
};

/** Serviços vigentes do grupo; encerrados (distrato, rescisão, substituídos) não contam. */
export function activeServices(g: IcpGroupRow): IcpContractedService[] {
  return g.services?.status === "lido" ? g.services.services.filter((s) => s.status === "vigente") : [];
}

const linkClass = cn(
  "inline-flex max-w-full items-center gap-1 truncate rounded-(--radius-v2-sm) text-interactive-700 underline-offset-2 hover:underline",
  focusRing,
);

/** Bloco da ficha do grupo (aba Clientes): serviços do contrato, documentos e o que não bate com o faturamento. */
export function GroupServicesDetail({ group: g, className, allDocuments = false }: { group: IcpGroupRow; className?: string; allDocuments?: boolean }) {
  const s = g.services;
  const billedAreas = Object.entries(g.byArea)
    .filter(([area, m]) => area !== "Outros" && m.revenue > 0)
    .map(([area]) => area);
  const contractAreas = new Set(activeServices(g).map((x) => x.area));
  const missing = s?.status === "lido" ? billedAreas.filter((a) => !contractAreas.has(a)) : [];
  const services = s?.status === "lido" ? [...s.services].sort((a, b) => Number(a.status === "encerrado") - Number(b.status === "encerrado")) : [];
  const docs = s ? [...s.contracts].sort((a, b) => (b.date ?? "").localeCompare(a.date ?? "")) : [];

  return (
    <div className={cn("min-w-0 rounded-(--radius-v2-lg) border border-border bg-white p-3", className)}>
      <p className="mb-2 flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
        <FileSignature className="size-3.5" aria-hidden />
        Serviços contratados
        <span className="font-normal">· contratos na pasta do cliente no SharePoint</span>
      </p>
      {!s && <p className="text-sm text-muted-foreground">Contrato ainda não procurado no SharePoint.</p>}
      {s?.status === "sem_pasta" && <p className="text-sm text-muted-foreground">Pasta do cliente não achada em 3. CLIENTES no SharePoint.</p>}
      {s?.status === "sem_contrato" && <p className="text-sm text-muted-foreground">Pasta achada, mas sem contrato, aditivo ou proposta assinada com texto legível.</p>}
      {services.length > 0 && (
        <div className="space-y-3">
          <div className="min-w-0">
            <ul className="max-w-4xl space-y-2">
              {services.map((x, i) => (
                <li key={i} className={cn("flex gap-2.5", x.status === "encerrado" && "opacity-60")}>
                  <IcpAreaBadge area={x.area} size="sm" />
                  <div className="min-w-0">
                    <p className="text-sm leading-5 text-foreground">{x.description}</p>
                    <p className="flex flex-wrap items-center gap-x-1.5 text-xs text-muted-foreground">
                      <span>{x.area}</span>
                      <span aria-hidden>·</span>
                      <span className="inline-flex items-center gap-1">
                        <span className={cn("size-2 rounded-[2px]", NATURE_BAR[x.nature])} aria-hidden />
                        {NATURE_LABEL[x.nature]}
                      </span>
                      {x.since && <span>· desde {formatDate(x.since)}</span>}
                      {x.status === "encerrado" && <span className="font-medium text-foreground">· encerrado</span>}
                    </p>
                  </div>
                </li>
              ))}
            </ul>
            {s?.summary && <p className="mt-3 max-w-4xl text-xs leading-5 text-muted-foreground">{s.summary}</p>}
          </div>
          <div className="flex min-w-0 flex-wrap items-start gap-3">
            {missing.length > 0 && (
              <div className="rounded-(--radius-v2-md) border border-warning-border bg-warning-bg px-3 py-2">
                <p className="flex items-center gap-1.5 text-xs font-medium text-warning-text">
                  <TriangleAlert className="size-3.5" aria-hidden />
                  Paga em 12 meses sem a área no contrato lido
                </p>
                <ul className="mt-1.5 flex flex-wrap gap-1.5">
                  {missing.map((a) => (
                    <li key={a} className="inline-flex items-center gap-1.5 text-xs text-foreground">
                      <IcpAreaBadge area={a} size="sm" />
                      {a} <span className="tabular-nums text-muted-foreground">{money(g.byArea[a]?.revenue ?? 0)}</span>
                    </li>
                  ))}
                </ul>
              </div>
            )}
            {s?.pending && (
              <p className="min-w-[16rem] max-w-3xl flex-1 text-xs leading-5 text-muted-foreground">
                <span className="font-medium text-warning-text">A conferir: </span>
                {s.pending}
              </p>
            )}
          </div>
        </div>
      )}
      {(docs.length > 0 || (s?.folders.length ?? 0) > 0) && (
        <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1.5 border-t border-border pt-2.5 text-xs">
          {(allDocuments ? docs : docs.slice(0, 4)).map((d) => {
            const rotulo = (
              <span className="truncate">
                {d.type}
                {d.date && ` de ${formatDate(d.date)}`}
                {!d.signed && " (sem sinal de assinatura)"}
              </span>
            );
            return d.url ? (
              <a key={`${d.name}-${d.date}`} href={d.url} target="_blank" rel="noreferrer" className={linkClass} title={d.name}>
                <ExternalLink className="size-3 shrink-0" aria-hidden />
                {rotulo}
              </a>
            ) : (
              <span key={`${d.name}-${d.date}`} className="inline-flex max-w-full items-center gap-1 truncate text-muted-foreground" title={d.name}>
                {rotulo}
              </span>
            );
          })}
          {!allDocuments && docs.length > 4 && <span className="text-muted-foreground">+{docs.length - 4} documentos</span>}
          {s?.folders.map((f) => (
            <a key={f.url} href={f.url} target="_blank" rel="noreferrer" className={linkClass} title="Abrir a pasta no SharePoint">
              <FolderOpen className="size-3 shrink-0" aria-hidden />
              <span className="truncate">{f.name}</span>
            </a>
          ))}
        </div>
      )}
    </div>
  );
}
