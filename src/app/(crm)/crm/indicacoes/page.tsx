import { redirect } from "next/navigation";
import { Handshake } from "lucide-react";

import { CrmPageHeader } from "@/components/crm/crm-page-header";
import { IndicacoesDashboard } from "@/components/crm/indicacoes/indicacoes-dashboard";
import { requireAuth } from "@/lib/auth/server";
import { hasModuleAccess } from "@/lib/auth/module-access";
import { carregarRelatorioIndicacoes } from "@/lib/crm/indicacoes/carregar-relatorio";
import type { RelatorioIndicacoes } from "@/lib/crm/indicacoes/relatorio";

export const dynamic = "force-dynamic";

/** Quem indicou cada cliente, o que foi contratado e os repasses. Mesmo acesso do ICP (admin ou módulo ICP). */
export default async function IndicacoesPage() {
  const { profile } = await requireAuth("/crm/indicacoes");
  if (!(await hasModuleAccess(profile, "icp"))) {
    redirect("/crm");
  }

  let relatorio: RelatorioIndicacoes | null = null;
  let error: string | null = null;
  try {
    relatorio = await carregarRelatorioIndicacoes();
  } catch (err) {
    error = err instanceof Error ? err.message : "Não foi possível carregar o relatório de indicações.";
  }

  return (
    <div className="space-y-6">
      <CrmPageHeader
        eyebrow="Comercial"
        title="Indicações"
        description="Quem indicou cada cliente, o que foi contratado e quanto rendeu: contrato assinado (SharePoint e D4Sign), honorários e repasses (SIOE e Tesouraria)."
        icon={Handshake}
      />
      <IndicacoesDashboard relatorio={relatorio} error={error} />
    </div>
  );
}
