"use client";

import { useCallback, useEffect, useState, type ReactNode } from "react";
import { Loader2, Signature, TriangleAlert } from "lucide-react";

import {
  eventoDePosicoes,
  pinsDasPosicoes,
  PosicoesEditor,
  PosicoesResumo,
  posicoesDosPins,
  type PinNoEditor,
  type SignatarioNoEditor,
} from "@/components/crm/contracts/posicoes-editor";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import type { PosicoesView } from "@/lib/crm/contrato-posicoes/posicoes-server";
import { Cartao, CartaoIcone } from "./contrato-arquivo-paineis";

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** Na aba, os e-mails identificam os signatários; quem foi marcado e saiu das sugestões continua na lista. */
function signatariosDaView(view: PosicoesView, extras: string[]): SignatarioNoEditor[] {
  const lista: SignatarioNoEditor[] = view.signatarios.map((s, ordem) => ({
    id: s.email,
    nome: s.nome,
    legenda: s.grupo === "contratada" ? "Contratada · sócio" : "Contratante · cliente",
    avatarUrl: s.avatarUrl,
    ordem,
  }));
  for (const email of [...(view.gravadas?.pins.map((p) => p.email) ?? []), ...extras]) {
    if (!lista.some((s) => s.id === email)) {
      lista.push({ id: email, nome: email, legenda: "Contratante · cliente", avatarUrl: null, ordem: lista.length });
    }
  }
  return lista;
}

/**
 * Aba Contrato: "Onde cada um assina". Mostra o que já foi marcado sobre o PDF anexado e abre as
 * páginas para colocar, mover e apagar os pins. As posições vão para a D4Sign no envio.
 */
export function ContratoPosicoesCard({
  leadId,
  versaoId,
  anexarPdf,
}: {
  leadId: string;
  /** Versão mais nova do arquivo: quando muda, o cartão recarrega. */
  versaoId: string;
  /** Botão de anexar o PDF (aparece quando o contrato atual é um Word). */
  anexarPdf?: ReactNode;
}) {
  const [view, setView] = useState<PosicoesView | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [aberto, setAberto] = useState(false);
  const [pins, setPins] = useState<PinNoEditor[]>([]);
  const [alterado, setAlterado] = useState(false);
  const [extras, setExtras] = useState<string[]>([]);
  const [novoEmail, setNovoEmail] = useState("");
  const [salvando, setSalvando] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [editorPronto, setEditorPronto] = useState(false);

  const url = `/api/crm/leads/${encodeURIComponent(leadId)}/contrato/posicoes`;

  const load = useCallback(async () => {
    try {
      const res = await fetch(url, { cache: "no-store" });
      const json = (await res.json().catch(() => null)) as { ok?: boolean; error?: string; data?: PosicoesView } | null;
      if (!res.ok || !json?.ok || !json.data) throw new Error(json?.error ?? "Não foi possível carregar as posições.");
      setLoadError(null);
      setView(json.data);
    } catch (e) {
      setLoadError(e instanceof Error ? e.message : "Não foi possível carregar as posições.");
    }
  }, [url]);

  useEffect(() => {
    const timer = window.setTimeout(() => void load(), 0);
    return () => window.clearTimeout(timer);
  }, [load, versaoId]);

  useEffect(() => {
    const recarregar = () => void load();
    window.addEventListener(eventoDePosicoes(leadId), recarregar);
    return () => window.removeEventListener(eventoDePosicoes(leadId), recarregar);
  }, [leadId, load]);

  const arquivo = view?.arquivo ?? null;
  const signatarios = view ? signatariosDaView(view, extras) : [];
  const gravadas = view?.gravadas?.pins ?? [];
  const desatualizadas = Boolean(arquivo && gravadas.length > 0 && view?.gravadas?.versionId !== arquivo.versionId);

  function abrir() {
    setPins(pinsDasPosicoes(gravadas, (email) => email));
    // Posições de outra versão: abrir e salvar confirma que valem para o arquivo atual.
    setAlterado(desatualizadas);
    setSaveError(null);
    setEditorPronto(false);
    setAberto(true);
  }

  function adicionarCliente() {
    const email = novoEmail.trim().toLowerCase();
    if (!EMAIL_RE.test(email)) {
      setSaveError("Informe um e-mail válido de quem assina pelo cliente.");
      return;
    }
    setSaveError(null);
    setExtras((prev) => (prev.includes(email) ? prev : [...prev, email]));
    setNovoEmail("");
  }

  async function salvar() {
    if (!arquivo) return;
    setSalvando(true);
    setSaveError(null);
    try {
      const res = await fetch(url, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ versionId: arquivo.versionId, pins: posicoesDosPins(pins, (id) => id) }),
      });
      const json = (await res.json().catch(() => null)) as { ok?: boolean; error?: string; code?: string } | null;
      if (!res.ok || !json?.ok) {
        // O arquivo mudou: carrega o novo no editor, com as posições para conferir.
        if (json?.code === "POSICOES_DESATUALIZADAS") {
          await load();
          setSaveError("O arquivo do contrato mudou. Confira as posições no arquivo novo e salve de novo.");
          return;
        }
        setSaveError(json?.error ?? "Não foi possível salvar as posições.");
        return;
      }
      await load();
      setAberto(false);
    } catch {
      setSaveError("Erro de conexão ao salvar. Tente de novo.");
    } finally {
      setSalvando(false);
    }
  }

  // Sem arquivo que vá para a D4Sign (ex.: contrato gerado pelo montador antigo), o cartão some.
  if (view && !arquivo) return null;

  return (
    <Cartao
      icone={<CartaoIcone icon={Signature} />}
      titulo="Onde cada um assina"
      aside={
        arquivo?.pdf ? (
          <Button type="button" size="sm" variant="outline" className="gap-2" onClick={abrir}>
            <Signature className="size-4" aria-hidden />
            {gravadas.length > 0 ? "Ajustar posições" : "Marcar no contrato"}
          </Button>
        ) : null
      }
    >
      {loadError ? (
        <div className="flex flex-wrap items-center gap-2 text-sm text-danger-text" role="alert">
          <TriangleAlert className="size-4" aria-hidden />
          {loadError}
          <Button type="button" variant="outline" size="sm" onClick={() => void load()}>
            Tentar novamente
          </Button>
        </div>
      ) : !arquivo ? (
        <p className="flex items-center gap-2 text-sm text-muted-foreground">
          <Loader2 className="size-4 animate-spin" aria-hidden />
          Carregando…
        </p>
      ) : !arquivo.pdf ? (
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <p className="text-sm text-muted-foreground">
            Para escolher o lugar das assinaturas e rubricas, o contrato precisa estar em PDF: no Word, use{" "}
            <strong className="font-semibold text-foreground">Salvar como PDF</strong> e anexe. Em Word, a D4Sign muda a
            paginação e o pin cairia no lugar errado.
          </p>
          {anexarPdf}
        </div>
      ) : desatualizadas ? (
        <p className="flex items-start gap-2 rounded-(--radius-v2-md) border border-warning-border bg-warning-bg px-3 py-2 text-sm text-warning-text">
          <TriangleAlert className="mt-0.5 size-4 shrink-0" aria-hidden />
          O arquivo mudou depois que as posições foram marcadas. Abra, confira em cada página e salve de novo.
        </p>
      ) : gravadas.length > 0 ? (
        <PosicoesResumo signatarios={signatarios} pins={pinsDasPosicoes(gravadas, (email) => email)} />
      ) : (
        <p className="text-sm text-muted-foreground">
          Nada marcado ainda. Escolha nas páginas onde vão a rubrica e a assinatura de cada um. Sem marcação, a D4Sign
          reúne as assinaturas na folha que ela acrescenta no fim.
        </p>
      )}

      {arquivo ? (
        <Dialog
          open={aberto}
          onOpenChange={(next) => {
            // Com alterações, só os botões do rodapé fecham: um clique fora não pode jogar tudo fora.
            if (!next && (salvando || alterado)) return;
            setAberto(next);
          }}
        >
          <DialogContent className="flex h-[92dvh] w-[calc(100%-1rem)] flex-col gap-3 p-4 sm:max-w-5xl sm:p-5">
            <DialogHeader>
              <DialogTitle>Onde cada um assina</DialogTitle>
              <DialogDescription>
                Versão {arquivo.versionNumber} do contrato. As posições vão para a D4Sign na hora do envio.
              </DialogDescription>
            </DialogHeader>

            <div className="flex items-center gap-2">
              <Input
                type="email"
                value={novoEmail}
                onChange={(e) => setNovoEmail(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") adicionarCliente();
                }}
                placeholder="Mais alguém do cliente assina? E-mail"
                aria-label="E-mail de mais alguém que assina pelo cliente"
                className="h-9 min-w-0 sm:w-80"
              />
              <Button type="button" variant="outline" size="sm" onClick={adicionarCliente}>
                Adicionar
              </Button>
            </div>

            <PosicoesEditor
              leadId={leadId}
              versionId={arquivo.versionId}
              signatarios={signatarios}
              pins={pins}
              onChange={(next) => {
                setPins(next);
                setAlterado(true);
              }}
              onProntoParaSalvar={setEditorPronto}
            />

            {saveError ? (
              <p className="text-sm text-danger-text" role="alert">
                {saveError}
              </p>
            ) : null}
            <DialogFooter className="flex-row justify-end gap-2">
              <Button type="button" variant="outline" disabled={salvando} onClick={() => setAberto(false)}>
                {alterado ? "Descartar alterações" : "Fechar"}
              </Button>
              <Button
                type="button"
                className="gap-2"
                disabled={salvando || !alterado || !editorPronto}
                onClick={() => void salvar()}
              >
                {salvando ? <Loader2 className="size-4 animate-spin" aria-hidden /> : null}
                Salvar posições
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      ) : null}
    </Cartao>
  );
}
