# Mapa de Arquivos — Redesign V2 (CRM BP)

> Referência rápida de "onde fica o quê", organizada pelas mesmas áreas do `DESIGN_SYSTEM_V2_CRM_BP.md`. Objetivo: qualquer agente (principalmente os Grok, com escopo estreito) encontra o arquivo certo sem precisar varrer o repositório inteiro. Caminhos relativos a `C:\bkp\doc\new-crm\crm\`.

Levantado por listagem direta do repositório em 14/09/2026. Se a estrutura mudar, atualize este arquivo (não precisa ser exaustivo — só os pontos de entrada mais usados).

---

## Fundação (tokens, fontes, CSS global)

- `src/app/globals.css` — tokens de cor, tipografia, espaçamento, raio, sombra, motion, z-index (CSS custom properties). **Fase 1.**
- `src/app/layout.tsx` — carregamento de fonte (Plus Jakarta Sans) e layout raiz.

## Layout global / AppShell / Sidebar

- `src/components/crm/app-shell.tsx` — shell principal, sidebar, navegação. **Fase 3.**
- `src/components/crm/crm-navigation-progress.tsx` — barra de carregamento no topo durante a troca de página (montada no `AppShell`).
- `src/components/crm/crm-route-loading.tsx` — esqueleto de página usado pelos `loading.tsx` de `src/app/(crm)/crm/**`.
- `src/components/crm/crm-page-header.tsx` — PageHeader (título, breadcrumb, ações).
- `src/components/crm/crm-entity-header.tsx` — EntityHeader da ficha (Fase 4, criado a partir do detalhe do lead).
- `src/components/crm/crm-surface-header.tsx` — header de superfície/card.
- `src/components/crm/sidebar-account-menu.tsx` — menu de conta na sidebar.
- `src/components/crm/crm-notifications-bell.tsx` — sino de notificações.

## Componentes base (shadcn/ui) — `src/components/ui/`

Primitivos usados em todo o produto. Mudança aqui afeta tudo — priorizar na Fase 2.

`button.tsx` · `input.tsx` · `select.tsx` · `dialog.tsx` · `alert-dialog.tsx` · `tabs.tsx` · `table.tsx` · `card.tsx` · `badge.tsx` · `avatar.tsx` · `alert.tsx` · `popover.tsx` · `tooltip.tsx` · `switch.tsx` · `textarea.tsx` · `label.tsx` · `progress.tsx` · `skeleton.tsx` · `date-input-br.tsx` · `time-input-br.tsx` · `calendar-br.tsx`

## Componentes CRM compartilhados — `src/components/crm/` (nível raiz da pasta)

- `crm-select.tsx` — wrapper do Select para o padrão CrmSelect (nunca mostrar UUID cru).
- `crm-user-label.tsx` — CrmUserLabel (avatar + nome).
- `dynamic-form.tsx` — motor de formulário dinâmico usado em vários fluxos.
- `sticky-note.tsx`, `justified-document-text.tsx` — utilitários visuais menores.

## Kanban de Leads / Pipeline

Rota: `src/app/(crm)/crm/leads/page.tsx`

Componentes (`src/components/crm/`):
- `pipeline-board.tsx` (arquivo grande, ~62KB) — board Kanban principal
- `pipeline-board-skeleton.tsx`, `pipeline-kanban-panel-shell.tsx`, `pipeline-kanban-status.tsx`
- `pipeline-lead-card-content.tsx` — conteúdo do card de lead
- `pipeline-stage-panels.tsx` — colunas/etapas
- `leads-pipeline-toolbar.tsx` — toolbar de filtros do pipeline
- `dashboard-etapa-distribution.tsx`, `days-in-stage-panel.tsx`, `kpi-cards.tsx`, `indicator-approval-queue.tsx`

**Agente responsável: Grok — Leads/Kanban.**

## Novo Lead (modal)

`src/components/crm/new-lead-modal/` — `index.ts`, `modal-header.tsx`, `input-field.tsx`, `select-field.tsx`, `searchable-picker.tsx`, `section-card.tsx`, `sticky-footer.tsx`, `tag-selectable.tsx`, `wizard-header.tsx` (cabeçalho + stepper compacto do cadastro em etapas), `form-field.tsx` (label/ajuda/erro com associação acessível), `choice-card.tsx` (opção de rádio em cartão)

Formulário: `src/components/crm/new-demand-form.tsx` (aberto pelo `Dialog` em `src/app/(crm)/crm/leads/page.tsx`). `ModalHeader`/`StickyFooter`/`SectionCard` (variante `card`) continuam em uso no `pipeline-board.tsx`.

Relacionados: `lead-intake-empresa-block.tsx`, `lead-intake-types.ts`, `lead-add-empresa-button.tsx` (em `leads/[id]/`), `escopo-direcionamento-area-picker.tsx`

**Agente responsável: Grok — Leads/Kanban** (é parte do fluxo de entrada de leads).

## Detalhe do Lead (shell) — Fase 4, Grok Leads/Kanban

Rota: `src/app/(crm)/crm/leads/[id]/` — mesma pasta das Propostas/Contratos abaixo, mas
**fronteira de propriedade é por responsabilidade, não por pasta**: o *shell* da ficha
(breadcrumb, EntityHeader sem hero escuro, linha de contexto, navegação das tabs) é
Fase 4/Leads; o *conteúdo* de cada tab de proposta/contrato é Fase 5/Propostas-Contratos
(seção seguinte). Ver §29.4 do documento-fonte.

- `page.tsx` (~34KB) — shell da página de detalhe do lead
- `lead-detail-view.tsx` (~86KB) — view principal do detalhe: EntityHeader, linha de
  contexto (etapa/valor/responsável/atualização), tabs `line`. **Não** o conteúdo interno
  das tabs de proposta/contrato, só o chrome de navegação entre elas.
- `lead-detail-field-editor.tsx`, `lead-notes-tab.tsx`, `lead-d4sign-panel.tsx`, `lead-delete-button.tsx`

**Agente responsável: Grok — Leads/Kanban.**

## Propostas / Contratos (builder) — Fase 5, Grok Propostas/Contratos

Rota: `src/app/(crm)/crm/leads/[id]/` (conteúdo das tabs Proposta/Contrato) — **atenção:
área jurídica sensível.**

- `proposta-document-builder.tsx` (~75KB) — **builder de propostas**
- `proposta-escopo-por-area.tsx` (~53KB), `proposta-escopo-area-coordenacao.tsx` — escopo da proposta
- `gerar-proposta-docx-button.tsx` — geração do documento
- `contrato-document-builder.tsx` (~147KB, o maior arquivo do projeto) — **builder de contratos**
- `contrato-object-panels.tsx` (+ `.test.tsx`) — painéis do objeto contratual
- `contract-billing-onboarding-panel.tsx`

Componentes de apoio em `src/components/crm/`:
- `proposta-brl-currency-input.tsx`, `proposta-investimento-consolidado-form.tsx`, `proposta-investimento-parcelas-fields.tsx`, `proposta-escopo-entry-form.tsx`, `proposal-catalog-admin-panel.tsx`

**Agente responsável: Grok — Propostas/Contratos.** Não reescrever cláusulas, valores, lógica de geração de documento — só migração visual (layout, espaçamento, tipografia, estados de salvamento).

## Contratos (hub / carteira, fora do fluxo do lead)

Rota: `src/app/(crm)/crm/contratos/page.tsx`, `contratos/[id]/`, `contratos/simulacao/`, `contratos/importacao/`

Componentes: `src/components/crm/contracts/` — `contracts-hub.tsx`, `contract-setup-wizard.tsx`, `contract-ai-review.tsx`, `contract-detail-shell.tsx`, `contract-closing-review.tsx`, `contract-closings-tab.tsx`, `contract-portfolio-tab.tsx`, `contract-renewals-tab.tsx`, `contract-responsibles-editor.tsx`, `contract-versions-panel.tsx`, `contract-shares-commissions-editor.tsx`, `contract-components-editor.tsx`, `contract-installments-editor.tsx` (parcelas do preço fechado), `contract-areas-editor.tsx`, `contract-allocations-editor.tsx`, `contract-money-percent-inputs.tsx`, `contract-setup-form-helpers.ts`, `ensure-contract-draft-banner.tsx`, `contract-import-shell.tsx`, `contract-import-review-card.tsx`, `contract-import-group-picker-dialog.tsx`, `contract-hub-orphan-groups.tsx`

Lib: `src/lib/contract-import/` (clip/extract/map/match/persist + `ai-provenance.ts`, `summarize-extraction.ts`, `sioe-rateio.ts`), `src/lib/orqestrai/client-groups.ts`, `src/lib/orqestrai/gestor-atividade.ts`, `src/lib/crm/contract-hub-summary.ts`, `src/lib/crm/contract-hub-coverage.ts`, `src/lib/crm/contract-renewal-date.ts`, `src/modules/contracts/domain/variable-usage-projection.ts`, `src/modules/contracts/domain/installment-schedule.ts`, `src/lib/sioe/` (`client.ts`, `sync-carteira.ts`, `sync-carteira-plan.ts`, `rateios.ts`, `usage.ts`)

Também relevante: `contract-signers-kanban-panel.tsx` (Kanban de signatários, em `src/components/crm/`)

**Agente responsável: Grok — Propostas/Contratos** (mesma área sensível).

## Sócios — Assinar Contratos

Rota: `src/app/(crm)/crm/assinar-contratos/page.tsx`

Componente: `src/components/crm/partner-signatures/partner-signatures-board.tsx` (reusa `d4sign-view-dialog.tsx` e `d4sign-embed-dialog.tsx`)

Lib: `src/lib/d4sign/partner-signatures.ts` (regras puras + helpers de signatário compartilhados com `d4sign-dashboard.tsx`), `src/lib/d4sign/firm-signers.ts`

## Clientes

Rota: `src/app/(crm)/crm/clientes/page.tsx` — carteira agrupada (OrquestrAI + títulos SIOE). Status = `gestor_atividade` (espelho local + overlay ao vivo). **Categoria** = Cliente | Lead (`grupo-categoria.ts`, `origemLinha`; hoje só Cliente). Modal `carteira-grupo-detail-dialog.tsx` (Dialog+Select: `modal={false}` + `dialogSelectOutsideHandlers`; chips de Área clicáveis no modo editar): Áreas = atuação (`responsible_area` ∪ `legal_areas` ∪ SIOE ∪ manual); Categoria = Cliente (não editável); **Origem do Lead**, **Plataforma** (Lead Digital), **Área** (Cross Selling), **Decisor** e **Captador** (solicitante do lead vinculado) no modal; **Quem indicou** = `indication-name-picker.tsx` (base `indicadores` + solicitar aprovação, igual ao Novo Lead). Tabela: `carteira-grupos-table.tsx` (um botão “Copiar link de preenchimento”). Grade pública: `src/app/preencher/carteira/[token]/page.tsx` + `src/components/crm/grupo-intake-public-grid.tsx`. APIs: `POST /api/crm/carteira/intake-links`, `GET|POST /api/public/carteira-intake/[token]`. Helpers: `save-grupo-carteira.ts`, `grupo-areas-atuacao.ts`, `grupo-categoria.ts`, `carteira-grupo-enrichment.ts`, `carteira-grupo-membros.ts`, `grupo-intake-indication.ts`, `grupo-intake-campaign.ts`, `grupo-intake-grid.ts`, `indication-name-options.ts`, `ensure-pending-indicator.ts`, `fetch-grupos-economicos.ts`. Sync persiste `gestor_atividade` / `responsible_area` / `legal_areas` em `src/lib/sioe/sync-carteira.ts`.

## ICP — perfil de cliente ideal

Rota: `src/app/(crm)/crm/icp/page.tsx` (`CrmPageHeader` + `IcpDashboard`; acesso admin ou módulo `icp` liberado em Usuários)

Componentes (`src/components/crm/icp/`): `icp-dashboard.tsx` (abas, Recalcular, estados vazio/erro), `icp-resumo-tab.tsx`, `icp-scope-panels.tsx` (Segmento/Região/Porte/Decisor), `icp-carteira-tab.tsx`, `icp-size-panels.tsx` (maiores/médios/menores e comparativo), `icp-clientes-tab.tsx`, `icp-marketing-tab.tsx`, `icp-comercial-tab.tsx`, `icp-primitives.tsx` (Panel, barras, KPIs, selos de fonte, `IcpInfoTooltip`, logo, ícone LinkedIn), `icp-content.ts` (textos de ajuda `INFO`, fontes, escalas), `icp-format.ts`, `icp-area-icon.tsx`, `icp-clients-csv.ts`, `icp-plano-contas.tsx` (cores dos planos de contas), `icp-plano-contas-panel.tsx` (tipo de contrato: painel e barra por faixa na aba Carteira)

Regra de negócio: `src/modules/icp/{domain,infrastructure}/` (ver zona abaixo). Switch de liberação: `ModuleAccessSwitch` em `user-management-panel.tsx`.

## Indicações

Rota: `src/app/(crm)/crm/indicacoes/page.tsx` (`CrmPageHeader` + `IndicacoesDashboard`; mesmo acesso do ICP)

Componentes (`src/components/crm/indicacoes/`): `indicacoes-dashboard.tsx` (cartão de contexto com fontes e barra de busca/filtros que valem para a tela toda, KPIs, evolução mensal, por tipo, abas Quem indica / Clientes / Serviços / Repasses / Conferência), `indicacao-drawer.tsx` (detalhe do cliente em drawer lateral), `indicacoes-graficos.tsx` (colunas empilhadas por mês, barra de composição, anel), `indicacoes-ui.tsx` (fontes com logo `FONTES`/`FontesDados` — arquivos em `public/brand/fontes/`, tooltips `Ajuda`/`ComDica`/`Rotulo`, `PessoaAvatar`/`Pessoa`/`TipoIcone`, selos de status, assinatura e instrumento, serviços com ícone da área, pilha de logos, `CartaoClicavel`), `indicacoes-ajuda.ts` (todos os textos dos tooltips). Reaproveita `Panel`, `SegmentedTabs` e `FilterChip` de `icp-primitives.tsx` e `ClientLogo`.

Dados: `src/lib/crm/indicacoes/relatorio.ts` (tipos e somatórios), `carregar-relatorio.ts` (lê `relatorio_indicacoes*`, service role) e `fotos-equipe.ts` (foto de cada pessoa pelo nome).

## Envio para assinatura e pós-venda (cadastro, Operações Legais, faturamento)

Envio: `src/components/crm/contracts/send-contract-signature-dialog.tsx` (aberto pelo `pipeline-board.tsx`, `lead-detail-stage-advance.tsx` e `D4SignSendSection` em `contrato-document-builder.tsx`). Cadastro: `src/app/(crm)/crm/leads/[id]/client-onboarding/` (`client-onboarding-tab.tsx`, `client-onboarding-form.tsx`, `ops-legais-review-panel.tsx`); modal dos avanços Aguardando Cadastro → Cadastro de Novo Cliente (`step="cadastro"`) e Cadastro de Novo Cliente → Inclusão no Faturamento (`step="faturamento"`): `src/components/crm/client-onboarding-submit-dialog.tsx` (reusa `ClientOnboardingForm` com `inModal` e `sections`; aberto pelo `pipeline-board.tsx` e pelo `lead-detail-stage-advance.tsx`). Conferência com o VIOS no painel de Operações Legais: `src/lib/crm/client-onboarding/vios-pessoas.ts` e as rotas `onboarding/vios` e `onboarding/vios/sync`. Faturamento: `src/app/(crm)/crm/leads/[id]/contract-billing-onboarding-panel.tsx`. Regras: `src/modules/crm/domain/client-onboarding.ts`, `src/modules/crm/domain/stage-transition-rules.ts`, `src/lib/crm/client-onboarding/*`, `src/lib/crm/contract-inclusion/*`, `src/lib/crm/post-signature/*` (não são trabalho visual).

## Migrar do RD (virada)

Rota: `src/app/(crm)/crm/migracao-rd/page.tsx` (fila + painel Dia da virada) e `migracao-rd/[id]/page.tsx` (formulário do negócio). Componentes: `src/components/crm/rd-migration/` — `rd-migration-queue.tsx`, `rd-migration-form.tsx` (reusa `ConfeccaoReuniaoModalSection`, `DynamicField` e `ClientOnboardingForm`), `rd-migration-status.tsx`. Regras e serviço: `src/lib/crm/rd-migration/*` (não são trabalho visual). Selo "Migrar do RD" no cartão do kanban (`pipeline-lead-card-content.tsx`) e aviso na ficha (`lead-detail-view.tsx`).

## Documentos (due diligence)

Rota: `src/app/(crm)/crm/documentos/page.tsx` + `due-diligence-panel.tsx`, `due-timeline-ui.tsx`

## Administração

Rota: `src/app/(crm)/crm/admin/` — subpastas `campos/`, `clausulas/`, `documentos/`, `integracoes/`, `proposta-escopo/`, `usuarios/`

Componentes (`src/components/crm/`): `field-config-panel.tsx`, `clause-templates-admin-panel.tsx`, `proposal-catalog-admin-panel.tsx`, `user-management-panel.tsx`, `rd-sync-admin-panel.tsx`, `sharepoint-config-panel.tsx`, `whatsapp-due-config-panel.tsx`, `lead-email-config-panel.tsx`, `integracoes-admin-tabs.tsx`, `scope-catalog/`, `scope-import/`, integração D4Sign: `d4sign-dashboard.tsx`, `d4sign-health-panel.tsx`, `d4sign-embed-dialog.tsx`, `d4sign-link-lead-dialog.tsx`, `d4sign-view-dialog.tsx`

## Notificações / Perfil / Login

- Rota: `src/app/(crm)/crm/notifications/`, `src/app/(crm)/crm/perfil/`, `src/app/login/`
- Telas de acesso: `src/app/{login,esqueci-senha,redefinir-senha,trocar-senha}/`, `src/app/auth/confirmar/`; moldura `src/components/auth/auth-panel.tsx`, formulários e peças em `src/components/auth/` (`password-input.tsx`, `password-requirements.tsx`, `auth-styles.ts`); imagens da marca em `public/brand/`

## Zona de regra de negócio — NÃO mexer sem necessidade explícita

- `src/modules/crm/{application,domain,infrastructure}/`
- `src/modules/contracts/{application,domain,infrastructure}/`
- `src/modules/icp/{domain,infrastructure}/`
- `src/lib/`, `src/data/`

Se uma tarefa "só visual" parecer exigir mudança nessas pastas, é sinal de alerta — parar e perguntar ao Lead antes de prosseguir.
