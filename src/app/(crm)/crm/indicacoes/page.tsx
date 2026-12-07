import { redirect } from "next/navigation";
import { Handshake } from "lucide-react";

import { CrmPageHeader } from "@/components/crm/crm-page-header";
import { IndicacoesDashboard } from "@/components/crm/indicacoes/indicacoes-dashboard";
import { requireAuth } from "@/lib/auth/server";
import { hasModuleAccess } from "@/lib/auth/module-access";
import { acessoIndicacoes, ehGestorDeArea, semRepasses } from "@/lib/crm/indicacoes/acesso";
import { carregarRelatorioIndicacoes } from "@/lib/crm/indicacoes/carregar-relatorio";
import { areaCanonica } from "@/lib/crm/indicacoes/revisao";
import type { RelatorioIndicacoes } from "@/lib/crm/indicacoes/relatorio";

export const dynamic = "force-dynamic";

/**
 * Quem indicou cada cliente, o que foi contratado e os repasses. Admin e módulo ICP veem tudo;
 * gestor de área vê sem os repasses (tirados aqui, antes de ir para o navegador) e revisa quem indicou.
 */
export default async function IndicacoesPage() {
  const { profile } = await requireAuth("/crm/indicacoes");
  const acesso = acessoIndicacoes({ role: profile.role, area: profile.area, temIcp: await hasModuleAccess(profile, "icp") });
  if (!acesso.ver) {
    redirect("/crm");
  }

  let relatorio: RelatorioIndicacoes | null = null;
  let error: string | null = null;
  try {
    const completo = await carregarRelatorioIndicacoes();
    relatorio = completo && !acesso.repasses ? semRepasses(completo) : completo;
  } catch (err) {
    error = err instanceof Error ? err.message : "Não foi possível carregar o relatório de indicações.";
  }

  const gestor = ehGestorDeArea(profile);
  return (
    <div className="space-y-6">
      <CrmPageHeader
        eyebrow="Comercial"
        title="Indicações"
        description={
          acesso.repasses
            ? "Quem indicou cada cliente, o que foi contratado e quanto rendeu: contrato assinado (SharePoint e D4Sign), honorários e repasses (SIOE e Tesouraria)."
            : "Quem indicou cada cliente, o que foi contratado e quanto rendeu: contrato assinado (SharePoint e D4Sign) e honorários (SIOE)."
        }
        icon={Handshake}
      />
      <IndicacoesDashboard
        relatorio={relatorio}
        error={error}
        verRepasses={acesso.repasses}
        usuario={{ appUserId: profile.id, nome: profile.full_name, area: profile.area ? areaCanonica(profile.area) : null, gestor }}
      />
    </div>
  );
}
