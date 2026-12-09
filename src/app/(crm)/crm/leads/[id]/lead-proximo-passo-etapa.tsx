"use client";

import { useRouter } from "next/navigation";
import { CalendarDays, Clock, MapPin } from "lucide-react";

import { isEscopoPelasAreasEnabled } from "@/lib/crm/documentos-por-arquivo";
import { proximoPassoDaEtapa } from "@/lib/crm/proximo-passo-etapa";
import { saoPauloDateYmd } from "@/lib/format-datetime";
import { ProximoPassoFaixa, type PessoaFoto } from "./contrato-arquivo-paineis";
import { LeadDetailFieldEditor } from "./lead-detail-field-editor";
import type { LeadDetailData } from "./page";

const CAMPOS_REUNIAO = [
  { key: "local_reuniao", label: "Local", kind: "text", icon: MapPin },
  { key: "data_reuniao", label: "Data", kind: "date", icon: CalendarDays },
  { key: "horario_reuniao", label: "Horário", kind: "time", icon: Clock },
] as const;

/**
 * Faixa "Próximo passo" de Reunião e Proposta Enviada, logo abaixo das etapas (teste de usabilidade
 * de 08/12/2026). Em Reunião traz local, data e horário editáveis ali mesmo; em Proposta Enviada
 * diz que o próximo passo é a resposta do cliente. Outras etapas: nada (a aba da etapa tem a sua).
 */
export function LeadProximoPassoEtapa({
  lead,
  comercial,
  podeEditar,
}: {
  lead: LeadDetailData;
  comercial: PessoaFoto | null;
  /** Comercial/admin num lead criado no CRM (com cadastro inicial). */
  podeEditar: boolean;
}) {
  const router = useRouter();
  const valor = (key: string) => lead.intakeFields.find((field) => field.key === key)?.value ?? "";
  const proximo = proximoPassoDaEtapa({
    etapa: lead.etapa,
    perdido: lead.encerramento === "perdido",
    reuniao: {
      local: valor("local_reuniao"),
      dataYmd: valor("data_reuniao").slice(0, 10),
      horario: valor("horario_reuniao"),
    },
    hojeYmd: saoPauloDateYmd(),
    tempoNaEtapa: lead.lifecycleTimeline.summary.currentEtapaDurationLabel,
    escopoPelasAreas: isEscopoPelasAreasEnabled(),
  });
  if (!proximo) return null;

  return (
    <ProximoPassoFaixa id="lead-proximo-passo" proximo={proximo} prazo={null} comercial={comercial}>
      {lead.etapa === "reuniao" ? (
        <div className="grid gap-2 sm:grid-cols-3">
          {CAMPOS_REUNIAO.map((campo) => (
            <LeadDetailFieldEditor
              key={campo.key}
              leadId={lead.id}
              scope="intake"
              fieldKey={campo.key}
              label={campo.label}
              labelIcon={campo.icon}
              value={valor(campo.key)}
              kind={campo.kind}
              readOnly={!podeEditar}
              onAfterSave={() => router.refresh()}
            />
          ))}
        </div>
      ) : null}
    </ProximoPassoFaixa>
  );
}
