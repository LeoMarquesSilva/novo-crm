"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { CrmSessionProvider } from "@/components/crm/crm-session-context";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { AnimatePresence, motion } from "framer-motion";
import {
  ArrowRightLeft,
  BookOpenText,
  BookText,
  BriefcaseBusiness,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronsUpDown,
  Crosshair,
  FileText,
  Handshake,
  LayoutDashboard,
  Layers,
  MessageCircle,
  Menu,
  PenLine,
  Presentation,
  Search,
  ShieldCheck,
  Star,
  Users,
  X,
  type LucideIcon,
} from "lucide-react";

import { CrmNavigationProgress } from "@/components/crm/crm-navigation-progress";
import { CrmNotificationsBell } from "@/components/crm/crm-notifications-bell";
import { NotificationToaster } from "@/components/crm/notifications/notification-toaster";
import { CrmNotificationsProvider } from "@/components/crm/notifications/notifications-provider";
import type { CrmSessionUser } from "@/components/crm/crm-session-user";
import { GlobalLeadSearch } from "@/components/crm/global-lead-search";
import { SidebarAccountMenu } from "@/components/crm/sidebar-account-menu";
import { Button } from "@/components/ui/button";
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { normalizeSidebarFavoriteHrefs } from "@/lib/crm/sidebar-route-aliases";
import { cn } from "@/lib/utils";

type SidebarItem = {
  href: string;
  label: string;
  description: string;
  icon: LucideIcon;
};

type SidebarGroup = {
  id: string;
  title: string;
  items: SidebarItem[];
};

const STORAGE_KEYS = {
  favorites: "crm.sidebar.favorites.v1",
  groups: "crm.sidebar.groups.v2",
  collapsed: "crm.sidebar.collapsed.v1",
};

const mainItems: SidebarItem[] = [
  {
    href: "/crm",
    label: "Dashboard",
    description: "Visão executiva",
    icon: LayoutDashboard,
  },
  {
    href: "/crm/leads",
    label: "Leads",
    description: "Pipeline e oportunidades",
    icon: BriefcaseBusiness,
  },
  {
    href: "/crm/migracao-rd",
    label: "Migrar do RD",
    description: "Negócios do RD para a virada",
    icon: ArrowRightLeft,
  },
  {
    href: "/crm/due-diligence",
    label: "Due diligence",
    description: "Prazos, fases e atrasos",
    icon: Presentation,
  },
  {
    href: "/crm/clientes",
    label: "Clientes",
    description: "Base de relacionamento",
    icon: Users,
  },
  {
    href: "/crm/contratos",
    label: "Contratos",
    description: "Monitoramento jurídico",
    icon: FileText,
  },
  {
    href: "/crm/icp",
    label: "ICP",
    description: "Perfil de cliente ideal",
    icon: Crosshair,
  },
  {
    href: "/crm/indicacoes",
    label: "Indicações",
    description: "Quem indicou, serviços e repasses",
    icon: Handshake,
  },
];

const partnerItems: SidebarItem[] = [
  {
    href: "/crm/assinar-contratos",
    label: "Assinar Contratos",
    description: "Contratos D4Sign pendentes de assinatura dos sócios",
    icon: PenLine,
  },
];

const adminItems: SidebarItem[] = [
  {
    href: "/crm/admin/usuarios",
    label: "Usuários",
    description: "Perfis e acesso",
    icon: ShieldCheck,
  },
  {
    href: "/crm/admin/campos",
    label: "Campos",
    description: "Regras do pipeline",
    icon: Layers,
  },
  {
    href: "/crm/admin/modelo-proposta",
    label: "Modelo da proposta",
    description: "Template e campos do DOCX",
    icon: FileText,
  },
  {
    href: "/crm/admin/proposta-escopo",
    label: "Catálogo de Escopos",
    description: "Modelos de escopo e investimento",
    icon: BookOpenText,
  },
  {
    href: "/crm/admin/integracoes",
    label: "Integrações",
    description: "RD, WhatsApp e serviços",
    icon: MessageCircle,
  },
  {
    href: "/crm/admin/clausulas",
    label: "Cláusulas",
    description: "Modelos para contratos",
    icon: BookText,
  },
];

/** Dashboard é `/crm`; não usar prefixo, senão `/crm/leads` acende o item errado. */
function isNavLinkActive(pathname: string | null, href: string) {
  if (!pathname) return false;
  if (href === "/crm") {
    return pathname === "/crm";
  }
  return pathname === href || pathname.startsWith(`${href}/`);
}

function readStringArray(key: string): string[] {
  if (typeof window === "undefined") return [];
  try {
    const parsed = JSON.parse(window.localStorage.getItem(key) ?? "[]") as unknown;
    if (!Array.isArray(parsed)) return [];
    return normalizeSidebarFavoriteHrefs(
      parsed.filter((x): x is string => typeof x === "string"),
    );
  } catch {
    return [];
  }
}

function readGroupState(): Record<string, boolean> {
  if (typeof window === "undefined") return {};
  try {
    const parsed = JSON.parse(window.localStorage.getItem(STORAGE_KEYS.groups) ?? "{}") as unknown;
    return parsed && typeof parsed === "object" && !Array.isArray(parsed)
      ? (parsed as Record<string, boolean>)
      : {};
  } catch {
    return {};
  }
}

/** Padrão do CRM: sidebar recolhida (72px, §14.2). Só expande se o usuário clicar em expandir. */
function readCollapsedPreference(): boolean {
  if (typeof window === "undefined") return true;
  try {
    const raw = window.localStorage.getItem(STORAGE_KEYS.collapsed);
    if (raw === null) return true;
    return raw !== "false";
  } catch {
    return true;
  }
}

function SidebarNavItem({
  item,
  active,
  collapsed,
  compact,
  favorite,
  onToggleFavorite,
}: {
  item: SidebarItem;
  active: boolean;
  collapsed: boolean;
  compact?: boolean;
  favorite: boolean;
  onToggleFavorite: (href: string) => void;
}) {
  const Icon = item.icon;

  return (
    <Link
      href={item.href}
      title={collapsed ? item.label : undefined}
      className={cn(
        // Design System V2 (§14.2): item ativo usa fundo interactive-50 + texto/ícone
        // interactive-700, sem quadrado navy ao redor do ícone e sem sombra. Barra lateral
        // de 2px opcional via before:.
        "group/nav-item relative flex items-center rounded-(--radius-v2-lg) border border-transparent px-3 py-2.5 text-[13px] transition-colors duration-150 before:absolute before:inset-y-1.5 before:left-0 before:w-0.5 before:rounded-full before:bg-interactive-700 before:opacity-0 before:transition-opacity",
        collapsed ? "justify-center" : "gap-3",
        compact && "py-2",
        active
          ? "bg-interactive-50 text-interactive-700 before:opacity-100"
          : "text-muted-foreground hover:bg-surface-hover hover:text-foreground",
      )}
    >
      <span
        className={cn(
          "flex size-8 shrink-0 items-center justify-center rounded-(--radius-v2-md) transition-colors",
          active ? "text-interactive-700" : "text-muted-foreground",
        )}
      >
        <Icon className="size-4" strokeWidth={1.9} />
      </span>

      {!collapsed ? (
        <>
          <span className="min-w-0 flex-1">
            <span className="block truncate font-semibold tracking-[-0.01em]">{item.label}</span>
            {!compact ? (
              <span className="mt-0.5 block truncate text-xs leading-tight text-muted-foreground">
                {item.description}
              </span>
            ) : null}
          </span>
          {!compact ? (
            <Tooltip>
              <TooltipTrigger asChild>
                <button
                  type="button"
                  aria-label={favorite ? "Remover dos favoritos" : "Adicionar aos favoritos"}
                  onClick={(event) => {
                    event.preventDefault();
                    event.stopPropagation();
                    onToggleFavorite(item.href);
                  }}
                  className={cn(
                    "flex size-7 shrink-0 items-center justify-center rounded-lg text-slate-300 opacity-0 transition-all duration-150 hover:bg-slate-100 hover:text-accent-yellow-dark group-hover/nav-item:opacity-100",
                    favorite && "text-accent-yellow-dark opacity-100",
                  )}
                >
                  <Star className={cn("size-3.5", favorite && "fill-current")} strokeWidth={1.9} />
                </button>
              </TooltipTrigger>
              <TooltipContent side="right" className="w-auto rounded-(--radius-v2-md) bg-brand-navy px-2 py-1 text-xs text-white">
                {favorite ? "Remover dos favoritos" : "Adicionar aos favoritos"}
              </TooltipContent>
            </Tooltip>
          ) : null}
        </>
      ) : null}
    </Link>
  );
}

function SidebarSection({
  group,
  pathname,
  collapsed,
  compact,
  favorites,
  search,
  open,
  onToggleOpen,
  onToggleFavorite,
}: {
  group: SidebarGroup;
  pathname: string | null;
  collapsed: boolean;
  compact?: boolean;
  favorites: string[];
  search: string;
  open: boolean;
  onToggleOpen: (id: string) => void;
  onToggleFavorite: (href: string) => void;
}) {
  const normalizedSearch = search.trim().toLowerCase();
  const visibleItems = normalizedSearch
    ? group.items.filter((item) =>
        [item.label, item.description].join(" ").toLowerCase().includes(normalizedSearch),
      )
    : group.items;

  if (visibleItems.length === 0) return null;

  const hasActiveItem = visibleItems.some((item) => isNavLinkActive(pathname, item.href));
  const isCollapsible = group.id === "admin";
  const forceOpen = Boolean(normalizedSearch) || !isCollapsible;
  const showItems = open || forceOpen;

  return (
    <section className="space-y-1.5">
      {!collapsed ? (
        isCollapsible ? (
          <button
            type="button"
            onClick={() => onToggleOpen(group.id)}
            aria-expanded={showItems}
            className={cn(
              "flex w-full items-center justify-between rounded-xl border border-transparent px-2 py-1.5 text-xs font-bold uppercase tracking-[0.16em] text-muted-foreground transition-colors hover:border-slate-200 hover:bg-white/70 hover:text-slate-600",
              hasActiveItem && !open && "text-slate-600",
            )}
          >
            <span>{group.title}</span>
            <ChevronDown
              className={cn("size-3.5 transition-transform duration-150", showItems ? "rotate-0" : "-rotate-90")}
              strokeWidth={2}
            />
          </button>
        ) : (
          <p className="px-2 py-1.5 text-xs font-bold uppercase tracking-[0.16em] text-muted-foreground">
            {group.title}
          </p>
        )
      ) : null}

      <AnimatePresence initial={false}>
        {showItems ? (
          <motion.div
            key={group.id}
            initial={isCollapsible ? { height: 0, opacity: 0 } : false}
            animate={{ height: "auto", opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={{ duration: 0.16, ease: "easeOut" }}
            className="overflow-hidden"
          >
            <div className="space-y-1">
              {visibleItems.map((item) => (
                <SidebarNavItem
                  key={item.href}
                  item={item}
                  active={isNavLinkActive(pathname, item.href)}
                  collapsed={collapsed}
                  compact={compact}
                  favorite={favorites.includes(item.href)}
                  onToggleFavorite={onToggleFavorite}
                />
              ))}
            </div>
          </motion.div>
        ) : null}
      </AnimatePresence>
    </section>
  );
}

export function AppShell({
  children,
  sessionUser,
}: {
  children: React.ReactNode;
  sessionUser: CrmSessionUser;
}) {
  const pathname = usePathname();
  const [collapsed, setCollapsed] = useState(true);
  const [hoverExpanded, setHoverExpanded] = useState(false);
  const hoverLeaveTimerRef = useRef<number | null>(null);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [leadSearchOpen, setLeadSearchOpen] = useState(false);
  const [search, setSearch] = useState("");
  const [favorites, setFavorites] = useState<string[]>([]);
  const [openGroups, setOpenGroups] = useState<Record<string, boolean>>({
    commercial: true,
    admin: false,
  });
  const [hydratedStorage, setHydratedStorage] = useState(false);

  // Sócio vê só "Assinar Contratos" (o proxy redireciona as outras páginas).
  const partnerOnly = sessionUser.partnerOnly;
  const showAdminNav = sessionUser.role === "admin" && !partnerOnly;
  const showPartnerNav = sessionUser.canAccessPartnerSignatures || partnerOnly;
  const canViewDueDiligence =
    sessionUser.role === "admin" || sessionUser.role === "comercial";
  const canAccessIcp = sessionUser.canAccessIcp;
  const canAccessIndicacoes = sessionUser.canAccessIndicacoes;
  const workspaceLabel = sessionUser.area?.trim() || "Workspace corporativo";
  const isPinnedExpanded = !collapsed;
  const isHoverOverlay = collapsed && hoverExpanded;
  const isVisuallyExpanded = isPinnedExpanded || hoverExpanded;
  const navCollapsed = !isVisuallyExpanded;
  const navCompact = isHoverOverlay;

  const groups = useMemo<SidebarGroup[]>(
    () => [
      ...(partnerOnly
        ? []
        : [
            {
              id: "commercial",
              title: "Comercial",
              items: mainItems.filter(
                (item) =>
                  (canViewDueDiligence || item.href !== "/crm/due-diligence") &&
                  (canAccessIcp || item.href !== "/crm/icp") &&
                  // Indicações: admin, módulo ICP ou gestor de área (este sem os repasses).
                  (canAccessIndicacoes || item.href !== "/crm/indicacoes"),
              ),
            },
          ]),
      ...(showPartnerNav ? [{ id: "partners", title: "Sócios", items: partnerItems }] : []),
      ...(showAdminNav ? [{ id: "admin", title: "Configurações", items: adminItems }] : []),
    ],
    [partnerOnly, canViewDueDiligence, canAccessIcp, canAccessIndicacoes, showPartnerNav, showAdminNav],
  );

  const allItems = useMemo(() => groups.flatMap((group) => group.items), [groups]);
  const favoriteItems = favorites
    .map((href) => allItems.find((item) => item.href === href))
    .filter((item): item is SidebarItem => Boolean(item));
  const onAdminRoute =
    showAdminNav && pathname
      ? adminItems.some((item) => isNavLinkActive(pathname, item.href))
      : false;

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setFavorites(readStringArray(STORAGE_KEYS.favorites));
      setOpenGroups((current) => ({ ...current, ...readGroupState() }));
      setCollapsed(readCollapsedPreference());
      setHydratedStorage(true);
    }, 0);

    return () => window.clearTimeout(timer);
  }, []);

  useEffect(() => {
    if (!showAdminNav || !pathname) return;
    const onAdminRoute = adminItems.some((item) => isNavLinkActive(pathname, item.href));
    if (!onAdminRoute) return;
    // setState roda num callback assíncrono (não sincronamente no corpo do
    // effect) para evitar o cascading-render que o lint acusa — mesmo padrão
    // já usado no effect de hidratação do localStorage logo acima.
    const timer = window.setTimeout(() => {
      setOpenGroups((current) => (current.admin ? current : { ...current, admin: true }));
    }, 0);
    return () => window.clearTimeout(timer);
  }, [pathname, showAdminNav]);

  useEffect(() => {
    if (!hydratedStorage) return;
    window.localStorage.setItem(STORAGE_KEYS.favorites, JSON.stringify(favorites));
  }, [favorites, hydratedStorage]);

  useEffect(() => {
    if (!hydratedStorage) return;
    window.localStorage.setItem(STORAGE_KEYS.groups, JSON.stringify(openGroups));
  }, [openGroups, hydratedStorage]);

  useEffect(() => {
    if (!hydratedStorage) return;
    window.localStorage.setItem(STORAGE_KEYS.collapsed, collapsed ? "true" : "false");
  }, [collapsed, hydratedStorage]);

  function toggleFavorite(href: string) {
    setFavorites((current) =>
      current.includes(href) ? current.filter((item) => item !== href) : [href, ...current],
    );
  }

  function toggleGroup(id: string) {
    setOpenGroups((current) => ({ ...current, [id]: !current[id] }));
  }

  function handleSidebarPointerEnter() {
    if (hoverLeaveTimerRef.current !== null) {
      window.clearTimeout(hoverLeaveTimerRef.current);
      hoverLeaveTimerRef.current = null;
    }
    if (collapsed) {
      setHoverExpanded(true);
    }
  }

  function handleSidebarPointerLeave() {
    hoverLeaveTimerRef.current = window.setTimeout(() => {
      setHoverExpanded(false);
      hoverLeaveTimerRef.current = null;
    }, 120);
  }

  useEffect(() => {
    return () => {
      if (hoverLeaveTimerRef.current !== null) {
        window.clearTimeout(hoverLeaveTimerRef.current);
      }
    };
  }, []);

  useEffect(() => {
    if (partnerOnly) return;
    function openSearchFromKeyboard(event: KeyboardEvent) {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        setLeadSearchOpen(true);
      }
    }

    window.addEventListener("keydown", openSearchFromKeyboard);
    return () => window.removeEventListener("keydown", openSearchFromKeyboard);
  }, [partnerOnly]);

  return (
    <TooltipProvider delayDuration={220} skipDelayDuration={80}>
      <CrmNotificationsProvider>
      <div className="relative min-h-dvh w-full max-w-full overflow-x-hidden bg-[#f8f9fb]">
        <CrmNavigationProgress />
        {/* Design System V2 (§14.3): header mobile entre 56px e 60px (py-2.5 + botão de 40px = 60px). */}
        <div className="sticky top-0 z-(--z-navigation) flex items-center justify-between border-b border-[#e6e9ef] bg-[#f8f9fb]/95 px-4 py-2.5 shadow-[0_1px_2px_rgba(16,31,46,0.03)] lg:hidden">
          <button
            type="button"
            onClick={() => setMobileOpen(true)}
            className="flex size-10 items-center justify-center rounded-(--radius-v2-lg) border border-[#e1e5eb] bg-white text-foreground"
            aria-label="Abrir menu lateral"
          >
            <Menu className="size-5" strokeWidth={2} />
          </button>
          <div className="min-w-0 text-center">
            <p className="truncate text-sm font-bold tracking-[-0.02em] text-foreground">Bismarchi | Pires</p>
            <p className="truncate text-xs text-slate-500">{workspaceLabel}</p>
          </div>
          <div className="flex items-center gap-1">
            {partnerOnly ? null : (
              <button
                type="button"
                onClick={() => setLeadSearchOpen(true)}
                className="flex size-10 items-center justify-center rounded-(--radius-v2-lg) text-muted-foreground transition-colors hover:bg-white hover:text-foreground"
                aria-label="Pesquisar leads"
              >
                <Search className="size-4.5" strokeWidth={1.9} />
              </button>
            )}
            <CrmNotificationsBell />
          </div>
        </div>

        <AnimatePresence>
          {mobileOpen ? (
            <>
              <motion.button
                type="button"
                aria-label="Fechar menu lateral"
                className="fixed inset-0 z-(--z-navigation-overlay) bg-brand-navy/25 lg:hidden"
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                transition={{ duration: 0.16 }}
                onClick={() => setMobileOpen(false)}
              />
              <motion.aside
                className="fixed inset-y-0 left-0 z-(--z-drawer) flex w-[min(88vw,320px)] flex-col border-r border-[#e6e9ef] bg-[#f3f5f8] p-4 shadow-[18px_0_45px_rgba(16,31,46,0.14)] lg:hidden"
                initial={{ x: "-100%" }}
                animate={{ x: 0 }}
                exit={{ x: "-100%" }}
                transition={{ duration: 0.2, ease: "easeOut" }}
                // Fecha ao escolher uma página: o carregamento aparece na hora, sem o menu por cima.
                onClick={(event) => {
                  if (event.target instanceof Element && event.target.closest("a[href]")) {
                    setMobileOpen(false);
                  }
                }}
              >
                <div className="mb-4 flex items-center gap-3">
                  <div className="flex size-10 shrink-0 items-center justify-center rounded-(--radius-v2-2xl) bg-[linear-gradient(135deg,#101F2E_0%,#24615b_58%,#C8A96B_100%)] text-sm font-black tracking-[-0.05em] text-white">
                    BP
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-bold tracking-[-0.02em] text-foreground">
                      Bismarchi | Pires
                    </p>
                    <p className="truncate text-xs font-medium text-slate-500">{workspaceLabel}</p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setMobileOpen(false)}
                    className="flex size-9 items-center justify-center rounded-(--radius-v2-lg) border border-[#e1e5eb] bg-white text-slate-500"
                    aria-label="Fechar menu lateral"
                  >
                    <X className="size-4" strokeWidth={2} />
                  </button>
                </div>

                <div className="mb-4">
                  <div className="flex h-9 items-center gap-2 rounded-(--radius-v2-md) border border-[#e1e5eb] bg-white px-3">
                    <Search className="size-4 shrink-0 text-muted-foreground" strokeWidth={1.9} />
                    <input
                      value={search}
                      onChange={(event) => setSearch(event.target.value)}
                      placeholder="Buscar..."
                      className="min-w-0 flex-1 bg-transparent text-[13px] font-medium text-foreground outline-none placeholder:text-text-placeholder-v2"
                    />
                  </div>
                </div>

                <nav className="crm-scrollbar min-h-0 flex-1 space-y-4 overflow-y-auto overflow-x-hidden pb-4">
                  {favoriteItems.length > 0 ? (
                    <section className="space-y-1.5">
                      <p className="px-2 py-1.5 text-xs font-bold uppercase tracking-[0.16em] text-muted-foreground">
                        Favoritos
                      </p>
                      <div className="space-y-1">
                        {favoriteItems.map((item) => (
                          <SidebarNavItem
                            key={item.href}
                            item={item}
                            active={isNavLinkActive(pathname, item.href)}
                            collapsed={false}
                            favorite
                            onToggleFavorite={toggleFavorite}
                          />
                        ))}
                      </div>
                    </section>
                  ) : null}
                  {groups.map((group) => (
                    <SidebarSection
                      key={group.id}
                      group={group}
                      pathname={pathname}
                      collapsed={false}
                      favorites={favorites}
                      search={search}
                      open={group.id === "admin" && onAdminRoute ? true : (openGroups[group.id] ?? true)}
                      onToggleOpen={toggleGroup}
                      onToggleFavorite={toggleFavorite}
                    />
                  ))}
                </nav>
                <SidebarAccountMenu sessionUser={sessionUser} collapsed={false} />
              </motion.aside>
            </>
          ) : null}
        </AnimatePresence>

        <aside
          className={cn(
            // Design System V2 (§14.2): sidebar recolhida 72px, expandida 248px.
            "fixed left-0 top-0 hidden h-dvh max-h-dvh flex-col overflow-x-hidden border-r border-[#e6e9ef] bg-[#f3f5f8] transition-[width,box-shadow] duration-200 lg:flex",
            isVisuallyExpanded ? "w-[248px]" : "w-[72px]",
            isHoverOverlay
              ? "z-(--z-navigation-overlay) shadow-[24px_0_60px_rgba(16,31,46,0.16)]"
              : "z-(--z-navigation) shadow-[18px_0_45px_rgba(16,31,46,0.045)]",
          )}
          onMouseEnter={handleSidebarPointerEnter}
          onMouseLeave={handleSidebarPointerLeave}
        >
          <div className="flex min-h-0 flex-1 flex-col px-3 py-4">
            <div className={cn("mb-3 flex items-center gap-3 px-1", navCollapsed && "justify-center")}>
              <div className="flex size-10 shrink-0 items-center justify-center rounded-(--radius-v2-2xl) bg-[linear-gradient(135deg,#101F2E_0%,#24615b_58%,#C8A96B_100%)] text-sm font-black tracking-[-0.05em] text-white shadow-[0_12px_24px_rgba(16,31,46,0.16)]">
                BP
              </div>
              {isVisuallyExpanded ? (
                <>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-[14px] font-bold tracking-[-0.02em] text-foreground">
                      Bismarchi | Pires
                    </p>
                    <p className="truncate text-xs font-medium text-slate-500">{workspaceLabel}</p>
                  </div>
                  {!navCompact ? (
                    <button
                      type="button"
                      className="flex size-7 shrink-0 items-center justify-center rounded-(--radius-v2-md) text-muted-foreground transition-colors hover:bg-white hover:text-foreground"
                      aria-label="Trocar workspace"
                    >
                      <ChevronsUpDown className="size-3.5" strokeWidth={2} />
                    </button>
                  ) : null}
                </>
              ) : null}
            </div>

            <nav className="crm-scrollbar min-h-0 flex-1 space-y-4 overflow-y-auto overflow-x-hidden px-1 pb-3">
              {isVisuallyExpanded && favoriteItems.length > 0 ? (
                <section className="space-y-1.5">
                  <p className="px-2 py-1.5 text-xs font-bold uppercase tracking-[0.16em] text-muted-foreground">
                    Favoritos
                  </p>
                  <motion.div layout className="space-y-1">
                    {favoriteItems.map((item) => (
                      <SidebarNavItem
                        key={item.href}
                        item={item}
                        active={isNavLinkActive(pathname, item.href)}
                        collapsed={navCollapsed}
                        compact={navCompact}
                        favorite
                        onToggleFavorite={toggleFavorite}
                      />
                    ))}
                  </motion.div>
                </section>
              ) : null}

              {groups.map((group) => (
                <SidebarSection
                  key={group.id}
                  group={group}
                  pathname={pathname}
                  collapsed={navCollapsed}
                  compact={navCompact}
                  favorites={favorites}
                  search={search}
                  open={group.id === "admin" && onAdminRoute ? true : (openGroups[group.id] ?? true)}
                  onToggleOpen={toggleGroup}
                  onToggleFavorite={toggleFavorite}
                />
              ))}
            </nav>

            <div className={cn("flex border-t border-[#e6e9ef] pt-3", navCollapsed ? "justify-center" : "justify-end")}>
              <Button
                type="button"
                variant="ghost"
                size={navCollapsed ? "icon" : "sm"}
                onClick={() => {
                  setCollapsed((prev) => !prev);
                  setHoverExpanded(false);
                }}
                aria-label={collapsed ? "Fixar menu lateral expandido" : "Recolher menu lateral"}
                className="border-[#e1e5eb] bg-white text-slate-500 hover:text-foreground"
              >
                {collapsed ? <ChevronRight className="size-4" /> : <ChevronLeft className="size-4" />}
                {isPinnedExpanded ? <span className="ml-1.5">Recolher</span> : null}
              </Button>
            </div>
          </div>
        </aside>

        <div
          className={cn(
            "relative z-10 min-h-dvh w-full min-w-0 transition-[padding] duration-200 ease-out",
            collapsed ? "lg:pl-[72px]" : "lg:pl-[248px]",
          )}
        >
          <header className="sticky top-0 z-(--z-navigation) hidden h-16 items-center justify-between gap-5 border-b border-[#e6e9ef] bg-[#f8f9fb]/95 px-6 shadow-[0_1px_2px_rgba(16,31,46,0.03)] backdrop-blur-xl lg:flex">
            {partnerOnly ? (
              <div />
            ) : (
              <button
                type="button"
                onClick={() => setLeadSearchOpen(true)}
                className="group/search flex h-10 w-full max-w-[420px] items-center gap-2.5 rounded-(--radius-v2-lg) border border-[#e1e5eb] bg-white px-3.5 text-left shadow-[0_1px_2px_rgba(16,31,46,0.03)] transition-colors hover:border-slate-300 focus-visible:outline focus-visible:ring-3 focus-visible:ring-primary/20"
                aria-label="Pesquisar leads"
              >
                <Search className="size-4 shrink-0 text-muted-foreground transition-colors group-hover/search:text-slate-600" strokeWidth={1.9} />
                <span className="min-w-0 flex-1 truncate text-[13px] font-medium text-muted-foreground">
                  Pesquisar leads…
                </span>
                <kbd className="rounded-(--radius-v2-sm) border border-slate-200 bg-[#f8f9fb] px-1.5 py-0.5 text-xs font-semibold text-muted-foreground">
                  Ctrl K
                </kbd>
              </button>
            )}
            <div className="flex shrink-0 items-center gap-2">
              <CrmNotificationsBell />
              <SidebarAccountMenu sessionUser={sessionUser} collapsed={false} placement="header" />
            </div>
          </header>
          <main className="min-h-dvh min-w-0 px-4 py-5 sm:px-6 lg:min-h-[calc(100dvh-4rem)] lg:py-6">
            <CrmSessionProvider sessionUser={sessionUser}>{children}</CrmSessionProvider>
          </main>
        </div>
        <GlobalLeadSearch open={leadSearchOpen} onOpenChange={setLeadSearchOpen} />
        <NotificationToaster />
      </div>
      </CrmNotificationsProvider>
    </TooltipProvider>
  );
}
