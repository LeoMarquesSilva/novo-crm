"use client";

/**
 * Aba Serviços: planilha dos serviços contratados (contratos lidos no SharePoint) com filtros,
 * valores do SIOE e o painel do grupo. Uma linha por serviço do contrato; também entram as áreas
 * que o grupo pagou sem a área no contrato lido e os grupos sem contrato lido.
 */
import { useMemo, useState, type ReactNode } from "react";
import * as DialogPrimitive from "@radix-ui/react-dialog";
import { CircleCheck, Download, FileSignature, FileWarning, FolderSearch, Layers, Search, TriangleAlert, X } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { saoPauloDateYmd } from "@/lib/format-datetime";
import { cn } from "@/lib/utils";
import { PRACTICE_AREAS, type IcpData, type IcpGroupRow, type IcpServiceNature, type IcpTierKey } from "@/modules/icp/domain/compute";
import { sortedPlans } from "@/modules/icp/domain/plano-contas";
import { IcpAreaBadge } from "./icp-area-icon";
import { csvCell } from "./icp-clients-csv";
import { INFO, SRC, TIER_TONE } from "./icp-content";
import { entryAreaLabel, formatDate, groupName, money, pct } from "./icp-format";
import { CompanyLogo, FilterChip, Panel, SegmentedTabs, focusRing } from "./icp-primitives";
import { GroupServicesDetail, NATURE_BAR, NATURE_LABEL, NATURE_ORDER, activeServices } from "./icp-servicos-panel";
import { SortableHead, nextSort, sortRows, type SortState } from "./icp-sort";

type Kind = "servico" | "sem_contrato_area" | "sem_leitura";

export type ServicoRow = {
  key: string;
  group: IcpGroupRow;
  kind: Kind;
  area: string | null;
  nature: IcpServiceNature | null;
  description: string;
  since: string | null;
  status: "vigente" | "encerrado" | null;
  /** Honorários pagos pelo grupo na área em 12 meses (departamento do SIOE). */
  billedArea: number | null;
};

const KIND_LABEL: Record<Kind, string> = {
  servico: "Serviços do contrato",
  sem_contrato_area: "Áreas pagas sem contrato",
  sem_leitura: "Grupos sem contrato lido",
};

const areaRevenue = (g: IcpGroupRow, area: string) => g.byArea[area]?.revenue ?? 0;

/** Linhas da planilha: serviços do contrato, áreas pagas sem contrato e grupos sem contrato lido. */
export function servicoRows(groups: IcpGroupRow[]): ServicoRow[] {
  const rows: ServicoRow[] = [];
  for (const g of groups) {
    const s = g.services;
    if (s?.status === "lido") {
      s.services.forEach((x, i) =>
        rows.push({
          key: `${g.grupo}|s${i}`,
          group: g,
          kind: "servico",
          area: x.area,
          nature: x.nature,
          description: x.description,
          since: x.since,
          status: x.status,
          billedArea: areaRevenue(g, x.area),
        }),
      );
      const covered = new Set(activeServices(g).map((x) => x.area));
      for (const [area, m] of Object.entries(g.byArea)) {
        if (area === "Outros" || m.revenue <= 0 || covered.has(area)) continue;
        rows.push({
          key: `${g.grupo}|a${area}`,
          group: g,
          kind: "sem_contrato_area",
          area,
          nature: null,
          description: `Pagou ${money(m.revenue)} na área em 12 meses; o contrato lido não cita a área`,
          since: null,
          status: null,
          billedArea: m.revenue,
        });
      }
    } else {
      rows.push({
        key: `${g.grupo}|x`,
        group: g,
        kind: "sem_leitura",
        area: null,
        nature: null,
        description: !s
          ? "Contrato ainda não procurado no SharePoint"
          : s.status === "sem_pasta"
            ? "Pasta do cliente não achada no SharePoint"
            : "Pasta achada, sem contrato legível (escaneado ou fora da pasta)",
        since: null,
        status: null,
        billedArea: null,
      });
    }
  }
  return rows;
}

const fold = (s: string) => s.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase();

type Situacao = "vigentes" | "encerrados" | "todos";
type SortKey = "grupo" | "area" | "natureza" | "desde" | "faturado" | "receita";

type Filters = {
  busca: string;
  areas: Set<string>;
  naturezas: Set<IcpServiceNature>;
  faixas: Set<IcpTierKey>;
  situacao: Situacao;
  kinds: Set<Kind>;
  semFaturamento: boolean;
};

const ALL_KINDS: Kind[] = ["servico", "sem_contrato_area", "sem_leitura"];
const FILTROS_INICIAIS: Filters = {
  busca: "",
  areas: new Set(),
  naturezas: new Set(),
  faixas: new Set(),
  situacao: "vigentes",
  kinds: new Set(ALL_KINDS),
  semFaturamento: false,
};

const toggle = <T,>(set: Set<T>, value: T) => {
  const next = new Set(set);
  if (next.has(value)) next.delete(value);
  else next.add(value);
  return next;
};

function applyFilters(rows: ServicoRow[], f: Filters): ServicoRow[] {
  const q = fold(f.busca.trim());
  return rows.filter((r) => {
    if (!f.kinds.has(r.kind)) return false;
    if (q && !fold(`${r.group.grupo} ${r.description} ${r.area ?? ""}`).includes(q)) return false;
    if (f.faixas.size && !f.faixas.has(r.group.tier)) return false;
    if (f.areas.size && (!r.area || !f.areas.has(r.area))) return false;
    if (f.naturezas.size && (!r.nature || !f.naturezas.has(r.nature))) return false;
    if (r.kind === "servico") {
      if (f.situacao === "vigentes" && r.status !== "vigente") return false;
      if (f.situacao === "encerrados" && r.status !== "encerrado") return false;
      if (f.semFaturamento && (r.status !== "vigente" || (r.billedArea ?? 0) > 0)) return false;
    } else if (f.situacao === "encerrados" || f.semFaturamento) return false;
    return true;
  });
}

const CSV_HEADER = ["Faixa", "Grupo", "Linha", "Área", "Natureza", "Serviço", "Desde", "Situação", "Pago na área em 12 meses", "Receita do grupo em 12 meses"];

function downloadCsv(rows: ServicoRow[]) {
  const lines = rows.map((r) =>
    [
      r.group.tier,
      groupName(r.group.grupo),
      KIND_LABEL[r.kind],
      r.area,
      r.nature ? NATURE_LABEL[r.nature] : null,
      r.description,
      r.since ? formatDate(r.since) : null,
      r.status,
      r.billedArea == null ? null : Math.round(r.billedArea),
      Math.round(r.group.revenue12m),
    ]
      .map(csvCell)
      .join(";"),
  );
  const blob = new Blob(["﻿" + [CSV_HEADER.join(";"), ...lines].join("\r\n")], { type: "text/csv;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = `icp-servicos-${saoPauloDateYmd(new Date())}.csv`;
  link.click();
  URL.revokeObjectURL(url);
}

/** Cartão de indicador que também é filtro. */
function KpiFilter({
  icon: Icon,
  label,
  value,
  hint,
  active,
  onClick,
  tone = "neutral",
}: {
  icon: typeof Layers;
  label: string;
  value: ReactNode;
  hint: string;
  active: boolean;
  onClick: () => void;
  tone?: "neutral" | "warning";
}) {
  return (
    <button
      type="button"
      aria-pressed={active}
      onClick={onClick}
      className={cn(
        "flex min-w-0 flex-col rounded-(--radius-v2-xl) border bg-white p-4 text-left transition-colors",
        active ? "border-interactive-300 ring-2 ring-interactive-100" : "border-border hover:border-border-strong",
        focusRing,
      )}
    >
      <span className={cn("flex items-center gap-2 text-[13px] font-medium text-muted-foreground", tone === "warning" && "text-warning-text")}>
        <Icon className="size-4 shrink-0" aria-hidden />
        {label}
      </span>
      <span className="mt-2 text-2xl font-bold tabular-nums tracking-[-0.02em] text-foreground">{value}</span>
      <span className="mt-1 text-xs leading-snug text-muted-foreground">{hint}</span>
    </button>
  );
}

export function ServicosTab({ data }: { data: IcpData }) {
  const [filters, setFilters] = useState<Filters>(FILTROS_INICIAIS);
  const [sort, setSort] = useState<SortState<SortKey>>({ key: "receita", desc: true });
  const [selected, setSelected] = useState<IcpGroupRow | null>(null);
  const set = (patch: Partial<Filters>) => setFilters((f) => ({ ...f, ...patch }));

  const allRows = useMemo(() => servicoRows(data.groups), [data.groups]);
  const filtered = useMemo(() => applyFilters(allRows, filters), [allRows, filters]);
  const rows = useMemo(
    () =>
      sortRows(filtered, sort, (r, key) => {
        if (key === "grupo") return groupName(r.group.grupo);
        if (key === "area") return r.area;
        if (key === "natureza") return r.nature ? NATURE_ORDER.indexOf(r.nature) : null;
        if (key === "desde") return r.since;
        if (key === "faturado") return r.billedArea;
        return r.group.revenue12m;
      }),
    [filtered, sort],
  );

  // indicadores (escritório todo, sem filtro)
  const totalRevenue = data.groups.reduce((acc, g) => acc + g.revenue12m, 0);
  const read = data.groups.filter((g) => g.services?.status === "lido");
  const readRevenue = read.reduce((acc, g) => acc + g.revenue12m, 0);
  const active = allRows.filter((r) => r.kind === "servico" && r.status === "vigente");
  const missing = allRows.filter((r) => r.kind === "sem_contrato_area");
  const missingValue = missing.reduce((acc, r) => acc + (r.billedArea ?? 0), 0);
  const notBilled = active.filter((r) => (r.billedArea ?? 0) <= 0);
  const unread = data.groups.filter((g) => g.services?.status !== "lido");
  const unreadRevenue = unread.reduce((acc, g) => acc + g.revenue12m, 0);
  const groupsIn = (list: ServicoRow[]) => new Set(list.map((r) => r.group.grupo)).size;

  const onlyKind = (kind: Kind) => filters.kinds.size === 1 && filters.kinds.has(kind);
  const showOnly = (kind: Kind, extra: Partial<Filters> = {}) =>
    set(onlyKind(kind) && !extra.semFaturamento ? { kinds: new Set(ALL_KINDS), semFaturamento: false } : { kinds: new Set([kind]), semFaturamento: false, ...extra });

  // resumo por área (respeita faixa e busca, não a área)
  const byArea = useMemo(() => {
    const base = applyFilters(allRows, { ...filters, areas: new Set(), kinds: new Set(ALL_KINDS), semFaturamento: false, situacao: "vigentes" });
    return PRACTICE_AREAS.map((area) => {
      const services = base.filter((r) => r.kind === "servico" && r.area === area);
      const groups = new Map<string, IcpGroupRow>();
      for (const r of services) groups.set(r.group.grupo, r.group);
      const natures = NATURE_ORDER.map((n) => new Set(services.filter((r) => r.nature === n).map((r) => r.group.grupo)).size);
      return {
        area,
        groups: groups.size,
        revenue: [...groups.values()].reduce((acc, g) => acc + areaRevenue(g, area), 0),
        natures,
        missing: base.filter((r) => r.kind === "sem_contrato_area" && r.area === area).length,
      };
    }).filter((a) => a.groups || a.missing);
  }, [allRows, filters]);
  const maxGroups = Math.max(1, ...byArea.map((a) => a.groups));

  const hasFilters =
    filters.busca || filters.areas.size || filters.naturezas.size || filters.faixas.size || filters.situacao !== "vigentes" || filters.kinds.size !== ALL_KINDS.length || filters.semFaturamento;
  const rowsGroups = groupsIn(rows);
  const rowsBilled = rows.reduce((acc, r) => acc + (r.billedArea ?? 0), 0);

  return (
    <div className="flex flex-col gap-4">
      <section aria-label="Indicadores dos serviços contratados" className="grid gap-3 sm:grid-cols-2 xl:grid-cols-5">
        <KpiFilter
          icon={FileSignature}
          label="Contrato lido"
          value={
            <>
              {read.length}
              <span className="text-sm font-medium text-muted-foreground"> de {data.groups.length} grupos</span>
            </>
          }
          hint={`${pct(totalRevenue > 0 ? readRevenue / totalRevenue : null)} da receita de 12 meses`}
          active={onlyKind("servico") && !filters.semFaturamento}
          onClick={() => showOnly("servico")}
        />
        <KpiFilter
          icon={Layers}
          label="Serviços vigentes"
          value={active.length}
          hint={`em ${groupsIn(active)} grupos; ${(active.length / Math.max(1, groupsIn(active))).toLocaleString("pt-BR", { maximumFractionDigits: 1 })} por grupo`}
          active={onlyKind("servico") && filters.situacao === "vigentes" && !filters.semFaturamento}
          onClick={() => showOnly("servico", { situacao: "vigentes" })}
        />
        <KpiFilter
          icon={TriangleAlert}
          tone="warning"
          label="Áreas pagas sem contrato"
          value={missing.length}
          hint={`${groupsIn(missing)} grupos pagaram ${money(missingValue)} em áreas que o contrato lido não cita`}
          active={onlyKind("sem_contrato_area")}
          onClick={() => showOnly("sem_contrato_area")}
        />
        <KpiFilter
          icon={FileWarning}
          tone="warning"
          label="Contrato sem pagamento na área"
          value={notBilled.length}
          hint="serviços vigentes sem honorário pago na área em 12 meses (êxito, parado ou lançado em outra área)"
          active={filters.semFaturamento}
          onClick={() => set(filters.semFaturamento ? { semFaturamento: false, kinds: new Set(ALL_KINDS) } : { semFaturamento: true, kinds: new Set(["servico"]), situacao: "vigentes" })}
        />
        <KpiFilter
          icon={FolderSearch}
          label="Sem contrato lido"
          value={unread.length}
          hint={`${money(unreadRevenue)} de receita; pasta sem contrato legível ou não achada`}
          active={onlyKind("sem_leitura")}
          onClick={() => showOnly("sem_leitura")}
        />
      </section>

      <Panel
        icon={Layers}
        title="Por área"
        description="Grupos com a área no contrato (serviços vigentes) e quanto pagaram nela em 12 meses. Clique numa área para filtrar a lista."
        info={INFO.servicos}
        sources={[SRC.contratos, SRC.departamento]}
      >
        <ul className="grid gap-2 sm:grid-cols-2 xl:grid-cols-4">
          {byArea.map((a) => {
            const on = filters.areas.has(a.area);
            return (
              <li key={a.area}>
                <button
                  type="button"
                  aria-pressed={on}
                  onClick={() => set({ areas: toggle(filters.areas, a.area) })}
                  className={cn(
                    "flex w-full flex-col gap-2 rounded-(--radius-v2-lg) border px-3 py-2.5 text-left transition-colors",
                    on ? "border-interactive-300 bg-interactive-50" : "border-border bg-white hover:border-border-strong",
                    focusRing,
                  )}
                >
                  <span className="flex items-center gap-2">
                    <IcpAreaBadge area={a.area} size="sm" />
                    <span className="min-w-0 flex-1 truncate text-sm font-medium text-foreground">{a.area}</span>
                    <span className="text-sm font-semibold tabular-nums text-foreground">{a.groups}</span>
                  </span>
                  <span className="flex h-1.5 overflow-hidden rounded-full bg-neutral-100" style={{ width: `${Math.max(6, (a.groups / maxGroups) * 100)}%` }} aria-hidden>
                    {NATURE_ORDER.map((n, i) => (a.natures[i] ? <span key={n} className={NATURE_BAR[n]} style={{ width: `${(a.natures[i] / Math.max(1, a.natures.reduce((x, y) => x + y, 0))) * 100}%` }} /> : null))}
                  </span>
                  <span className="flex items-center justify-between gap-2 text-xs text-muted-foreground">
                    <span className="tabular-nums">{money(a.revenue)} pagos na área</span>
                    {a.missing > 0 && (
                      <span className="inline-flex items-center gap-1 font-medium text-warning-text" title="grupos que pagaram a área sem a área no contrato lido">
                        <TriangleAlert className="size-3" aria-hidden />
                        {a.missing} sem contrato
                      </span>
                    )}
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
        <ul className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted-foreground" aria-label="Natureza do serviço">
          {NATURE_ORDER.map((n) => (
            <li key={n} className="inline-flex items-center gap-1.5">
              <span className={cn("size-2.5 rounded-[3px]", NATURE_BAR[n])} aria-hidden />
              {NATURE_LABEL[n]}
            </li>
          ))}
        </ul>
      </Panel>

      <Panel
        icon={FileSignature}
        title="Serviços contratados"
        description={`${rows.length} ${rows.length === 1 ? "linha" : "linhas"} de ${rowsGroups} ${rowsGroups === 1 ? "grupo" : "grupos"} · ${money(rowsBilled)} pagos nas áreas em 12 meses. Clique numa linha para ver o grupo.`}
        sources={[SRC.contratos, SRC.departamento, SRC.honorarios]}
        action={
          <button
            type="button"
            onClick={() => downloadCsv(rows)}
            className={cn("inline-flex h-8 items-center gap-1.5 rounded-(--radius-v2-md) border border-border bg-white px-3 text-[13px] font-medium text-foreground hover:bg-neutral-50", focusRing)}
          >
            <Download className="size-3.5" aria-hidden />
            Baixar CSV
          </button>
        }
      >
        <div className="mb-4 space-y-3">
          <div className="flex flex-wrap items-center gap-3">
            <div className="relative w-full max-w-sm">
              <Search className="pointer-events-none absolute left-2.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
              <Input
                type="search"
                value={filters.busca}
                onChange={(e) => set({ busca: e.target.value })}
                placeholder="Buscar grupo ou serviço"
                aria-label="Buscar grupo ou serviço"
                className="h-9 pl-8"
              />
            </div>
            <SegmentedTabs
              label="Situação do serviço"
              value={filters.situacao}
              onChange={(situacao) => set({ situacao })}
              options={[
                { key: "vigentes", label: "Vigentes" },
                { key: "encerrados", label: "Encerrados" },
                { key: "todos", label: "Todos" },
              ]}
            />
            {hasFilters ? (
              <button
                type="button"
                onClick={() => setFilters(FILTROS_INICIAIS)}
                className={cn("inline-flex h-8 items-center gap-1 rounded-(--radius-v2-md) px-2 text-[13px] font-medium text-interactive-700 hover:underline", focusRing)}
              >
                <X className="size-3.5" aria-hidden />
                Limpar filtros
              </button>
            ) : null}
          </div>
          <FilterRow label="Mostrar">
            {ALL_KINDS.map((k) => (
              <FilterChip key={k} active={filters.kinds.has(k)} count={allRows.filter((r) => r.kind === k).length} onClick={() => set({ kinds: toggle(filters.kinds, k) })}>
                {KIND_LABEL[k]}
              </FilterChip>
            ))}
          </FilterRow>
          <FilterRow label="Área">
            {PRACTICE_AREAS.filter((a) => allRows.some((r) => r.area === a)).map((a) => (
              <FilterChip key={a} active={filters.areas.has(a)} onClick={() => set({ areas: toggle(filters.areas, a) })}>
                <IcpAreaBadge area={a} size="sm" />
                {a}
              </FilterChip>
            ))}
          </FilterRow>
          <div className="flex flex-wrap gap-x-6 gap-y-3">
            <FilterRow label="Natureza">
              {NATURE_ORDER.map((n) => (
                <FilterChip key={n} active={filters.naturezas.has(n)} onClick={() => set({ naturezas: toggle(filters.naturezas, n) })}>
                  <span className={cn("size-2.5 rounded-[3px]", NATURE_BAR[n])} aria-hidden />
                  {NATURE_LABEL[n]}
                </FilterChip>
              ))}
            </FilterRow>
            <FilterRow label="Faixa">
              {data.tiers.map((t) => (
                <FilterChip key={t.key} active={filters.faixas.has(t.key)} onClick={() => set({ faixas: toggle(filters.faixas, t.key) })}>
                  <span className={cn("inline-flex size-4 items-center justify-center rounded-full text-[10px] font-semibold", TIER_TONE[t.key].badge)}>{t.key}</span>
                  {t.range}
                </FilterChip>
              ))}
            </FilterRow>
          </div>
        </div>

        {rows.length === 0 ? (
          <p className="rounded-(--radius-v2-lg) border border-dashed border-border px-4 py-8 text-center text-sm text-muted-foreground">Nenhuma linha com esses filtros.</p>
        ) : (
          <div className="overflow-x-auto">
            <Table aria-label="Serviços contratados">
              <TableHeader>
                <TableRow className="hover:bg-transparent">
                  <SortableHead label="Grupo" sortKey="grupo" sort={sort} onSort={(k) => setSort((s) => nextSort(s, k))} />
                  <SortableHead label="Área" sortKey="area" sort={sort} onSort={(k) => setSort((s) => nextSort(s, k))} />
                  <SortableHead label="Natureza" sortKey="natureza" sort={sort} onSort={(k) => setSort((s) => nextSort(s, k))} />
                  <TableHead className="text-xs font-medium text-muted-foreground">Serviço</TableHead>
                  <SortableHead label="Desde" sortKey="desde" sort={sort} onSort={(k) => setSort((s) => nextSort(s, k))} />
                  <SortableHead label="Pago na área" sortKey="faturado" sort={sort} onSort={(k) => setSort((s) => nextSort(s, k))} align="right" info={INFO.servicosPagoArea} />
                  <SortableHead label="Receita do grupo" sortKey="receita" sort={sort} onSort={(k) => setSort((s) => nextSort(s, k))} align="right" info={INFO.receita} />
                </TableRow>
              </TableHeader>
              <TableBody>
                {rows.map((r) => (
                  <TableRow
                    key={r.key}
                    className={cn("cursor-pointer align-top", r.kind !== "servico" && "bg-surface-subtle/60", r.status === "encerrado" && "text-muted-foreground")}
                    onClick={() => setSelected(r.group)}
                  >
                    <TableCell className="w-[210px] min-w-[170px] max-w-[230px]">
                      <div className="flex min-w-0 items-center gap-2" title={groupName(r.group.grupo)}>
                        <span className={cn("inline-flex size-5 shrink-0 items-center justify-center rounded-full text-xs font-semibold", TIER_TONE[r.group.tier].badge)} title={`Faixa ${r.group.tier}`}>
                          {r.group.tier}
                        </span>
                        <CompanyLogo group={r.group} size="xs" />
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setSelected(r.group);
                          }}
                          className={cn("truncate text-left text-sm font-medium text-foreground hover:underline", focusRing)}
                        >
                          {groupName(r.group.grupo)}
                        </button>
                      </div>
                    </TableCell>
                    <TableCell>
                      {r.area ? (
                        <span className="flex items-center gap-1.5 whitespace-nowrap text-sm">
                          <IcpAreaBadge area={r.area} size="sm" />
                          {r.area}
                        </span>
                      ) : (
                        <span className="text-muted-foreground">—</span>
                      )}
                    </TableCell>
                    <TableCell className="min-w-[110px] whitespace-normal text-xs">
                      {r.nature ? (
                        <span className="inline-flex items-start gap-1.5">
                          <span className={cn("mt-1 size-2 shrink-0 rounded-[2px]", NATURE_BAR[r.nature])} aria-hidden />
                          {NATURE_LABEL[r.nature]}
                        </span>
                      ) : (
                        "—"
                      )}
                    </TableCell>
                    <TableCell className="min-w-[220px] max-w-[420px] whitespace-normal text-sm leading-5">
                      {r.kind === "sem_contrato_area" ? (
                        <span className="inline-flex items-start gap-1.5 text-warning-text">
                          <TriangleAlert className="mt-0.5 size-3.5 shrink-0" aria-hidden />
                          {r.description}
                        </span>
                      ) : r.kind === "sem_leitura" ? (
                        <span className="text-muted-foreground">{r.description}</span>
                      ) : (
                        <>
                          {r.description}
                          {r.status === "encerrado" && <span className="ml-1.5 rounded-(--radius-v2-sm) bg-neutral-100 px-1.5 py-0.5 text-[11px] font-medium text-neutral-600">encerrado</span>}
                        </>
                      )}
                    </TableCell>
                    <TableCell className="whitespace-nowrap text-sm tabular-nums">{r.since ? formatDate(r.since) : "—"}</TableCell>
                    <TableCell className="whitespace-nowrap text-right text-sm tabular-nums">
                      {r.billedArea == null ? (
                        "—"
                      ) : r.billedArea > 0 ? (
                        money(r.billedArea)
                      ) : (
                        <span className={cn(r.status === "vigente" && "font-medium text-warning-text")} title="nenhum honorário pago na área em 12 meses">
                          R$ 0
                        </span>
                      )}
                    </TableCell>
                    <TableCell className="whitespace-nowrap text-right text-sm tabular-nums">{money(r.group.revenue12m)}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        )}
      </Panel>

      <ServicosGroupSheet group={selected} onClose={() => setSelected(null)} />
    </div>
  );
}

function FilterRow({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label={label}>
      <span className="mr-1 text-xs font-medium text-muted-foreground">{label}</span>
      {children}
    </div>
  );
}

/** Painel lateral do grupo: serviços, honorários por área (com e sem contrato), tipo de contrato e documentos. */
export function ServicosGroupSheet({ group: g, onClose }: { group: IcpGroupRow | null; onClose: () => void }) {
  return (
    <DialogPrimitive.Root open={g != null} onOpenChange={(open) => !open && onClose()}>
      <DialogPrimitive.Portal>
        <DialogPrimitive.Overlay className="fixed inset-0 z-[100] bg-black/40 data-[state=open]:animate-in data-[state=open]:fade-in-0 data-[state=closed]:animate-out data-[state=closed]:fade-out-0" />
        <DialogPrimitive.Content
          className={cn(
            "fixed inset-y-0 right-0 z-[100] flex h-full w-full max-w-[760px] flex-col border-l border-border bg-neutral-50 shadow-(--shadow-v2-lg) outline-none",
            "data-[state=open]:animate-in data-[state=open]:slide-in-from-right data-[state=open]:duration-300 data-[state=closed]:animate-out data-[state=closed]:slide-out-to-right data-[state=closed]:duration-200",
          )}
        >
          {g && <SheetBody group={g} />}
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  );
}

function SheetBody({ group: g }: { group: IcpGroupRow }) {
  const covered = new Set(activeServices(g).map((s) => s.area));
  const areas = Object.entries(g.byArea)
    .filter(([area, m]) => area !== "Outros" && m.revenue > 0)
    .sort((a, b) => b[1].revenue - a[1].revenue);
  const maxArea = Math.max(1, ...areas.map(([, m]) => m.revenue));
  const contractOnly = [...covered].filter((a) => !(g.byArea[a]?.revenue > 0));
  const read = g.services?.status === "lido";

  return (
    <>
      <header className="flex items-start gap-3 border-b border-border bg-white px-5 py-4">
        <CompanyLogo group={g} size="md" />
        <div className="min-w-0 flex-1">
          <DialogPrimitive.Title className="truncate text-xl font-bold leading-7 tracking-tight text-foreground">{groupName(g.grupo)}</DialogPrimitive.Title>
          <DialogPrimitive.Description className="mt-0.5 flex flex-wrap items-center gap-x-2 text-[13px] text-muted-foreground">
            <span className={cn("inline-flex size-5 items-center justify-center rounded-full text-xs font-semibold", TIER_TONE[g.tier].badge)}>{g.tier}</span>
            <span className="tabular-nums">{money(g.revenue12m)} em 12 meses</span>·<span className="tabular-nums">{money(g.monthly)}/mês</span>
            {g.activeFolders > 0 && <>· {g.activeFolders} pastas ativas</>}
          </DialogPrimitive.Description>
        </div>
        <DialogPrimitive.Close className={cn("rounded-(--radius-v2-md) p-1.5 text-muted-foreground hover:bg-neutral-100 hover:text-foreground", focusRing)} aria-label="Fechar">
          <X className="size-5" aria-hidden />
        </DialogPrimitive.Close>
      </header>
      <div className="flex-1 space-y-4 overflow-y-auto p-5">
        <GroupServicesDetail group={g} allDocuments />

        <section className="rounded-(--radius-v2-lg) border border-border bg-white p-3">
          <p className="mb-2 text-xs font-medium text-muted-foreground">Honorários pagos por área em 12 meses × contrato</p>
          {areas.length === 0 ? (
            <p className="text-sm text-muted-foreground">Nenhum honorário por área em 12 meses.</p>
          ) : (
            <ul className="space-y-2">
              {areas.map(([area, m]) => {
                const ok = covered.has(area);
                return (
                  <li key={area} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-1">
                    <span className="flex min-w-0 items-center gap-2 text-sm">
                      <IcpAreaBadge area={area} size="sm" />
                      <span className="truncate font-medium text-foreground">{area}</span>
                      {read &&
                        (ok ? (
                          <span className="inline-flex items-center gap-1 text-xs text-success-text">
                            <CircleCheck className="size-3.5" aria-hidden />
                            no contrato
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 text-xs font-medium text-warning-text">
                            <TriangleAlert className="size-3.5" aria-hidden />
                            sem contrato lido
                          </span>
                        ))}
                    </span>
                    <span className="text-right text-sm font-semibold tabular-nums text-foreground">{money(m.revenue)}</span>
                    <span className="col-span-2 h-1.5 overflow-hidden rounded-full bg-neutral-100">
                      <span className={cn("block h-full rounded-full", ok || !read ? "bg-chart-1" : "bg-warning-text/60")} style={{ width: `${(m.revenue / maxArea) * 100}%` }} />
                    </span>
                  </li>
                );
              })}
            </ul>
          )}
          {read && contractOnly.length > 0 && (
            <p className="mt-3 text-xs text-muted-foreground">
              No contrato e sem pagamento na área em 12 meses: <span className="font-medium text-foreground">{contractOnly.join(", ")}</span>.
            </p>
          )}
        </section>

        <section className="grid gap-3 sm:grid-cols-2">
          <div className="rounded-(--radius-v2-lg) border border-border bg-white p-3">
            <p className="mb-2 text-xs font-medium text-muted-foreground">Tipo de contrato (plano de contas do SIOE)</p>
            <ul className="space-y-1">
              {sortedPlans(g.revenueByPlan).map(([plan, value]) => (
                <li key={plan} className="flex items-center gap-2 text-xs">
                  <span className="min-w-0 flex-1 truncate text-foreground">{plan}</span>
                  <span className="tabular-nums text-muted-foreground">{money(value)}</span>
                </li>
              ))}
            </ul>
          </div>
          <div className="rounded-(--radius-v2-lg) border border-border bg-white p-3">
            <p className="mb-2 text-xs font-medium text-muted-foreground">Relação com o escritório</p>
            <dl className="grid grid-cols-2 gap-x-3 gap-y-2 text-sm">
              <div>
                <dt className="text-xs text-muted-foreground">Entrada</dt>
                <dd className="text-foreground">{g.entryArea ? entryAreaLabel(g.entryArea) : "—"}</dd>
              </div>
              <div>
                <dt className="text-xs text-muted-foreground">1º processo</dt>
                <dd className="tabular-nums text-foreground">{g.firstProcess ? formatDate(g.firstProcess) : "—"}</dd>
              </div>
              <div>
                <dt className="text-xs text-muted-foreground">Horas em 12 meses</dt>
                <dd className="tabular-nums text-foreground">{Math.round(g.hours12m).toLocaleString("pt-BR")} h</dd>
              </div>
              <div>
                <dt className="text-xs text-muted-foreground">Em atraso</dt>
                <dd className={cn("tabular-nums text-foreground", g.overdue > 0 && "font-medium text-warning-text")}>{g.overdue > 0 ? money(g.overdue) : "—"}</dd>
              </div>
            </dl>
          </div>
        </section>
      </div>
    </>
  );
}
