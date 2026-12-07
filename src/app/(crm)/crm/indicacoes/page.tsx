import { redirect } from "next/navigation";
import { Handshake } from "lucide-react";

import { CrmPageHeader } from "@/components/crm/crm-page-header";
import { IndicacoesDashboard } from "@/components/crm/indicacoes/indicacoes-dashboard";
import { requireAuth } from "@/lib/auth/server";
import { hasModuleAccess } from "@/lib/auth/module-access";
import { acessoIndicacoes, semRepasses } from "@/lib/crm/indicacoes/acesso";
import { carregarRelatorioIndicacoes } from "@/lib/crm/indicacoes/carregar-relatorio";
import { liderDoUsuario } from "@/lib/crm/indicacoes/responsaveis";
import type { RelatorioIndicacoes } from "@/lib/crm/indicacoes/relatorio";

export const dynamic = "force-dynamic";

/**
 * Quem indicou cada cliente, o que foi contratado e os repasses. Admin e módulo ICP veem tudo; sócio de área
 * vê sem os repasses (tirados aqui, antes de ir para o navegador) e revisa quem indicou os leads da equipe dele.
 */
export default async function IndicacoesPage() {
  const { profile } = await requireAuth("/crm/indicacoes");
  const acesso = acessoIndicacoes({ role: profile.role, nome: profile.full_name, temIcp: await hasModuleAccess(profile, "icp") });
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

  const lider = liderDoUsuario(profile.full_name);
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
        usuario={{ appUserId: profile.id, nome: profile.full_name, equipe: lider?.equipe ?? null, lider: Boolean(lider) }}
      />
    </div>
  );
}
