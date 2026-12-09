/**
 * Radix Dialog dismisses on "outside" pointer/focus. Base UI Select renders the list in a
 * portal, so interactions hit nodes that are not descendants of DialogContent — but they must
 * not close the dialog. Walk composedPath because the positioner wrapper has no data-slot.
 */
export function isInteractionFromBaseUiSelectLayer(event: Event): boolean {
  const path =
    typeof event.composedPath === "function" ? event.composedPath() : [];
  for (const node of path) {
    if (!(node instanceof HTMLElement)) continue;
    if (node === document.body || node === document.documentElement) break;

    const slot = node.getAttribute?.("data-slot") ?? "";
    if (
      slot === "select-content" ||
      slot === "select-trigger" ||
      slot === "select-item" ||
      slot === "select-scroll-up-button" ||
      slot === "select-scroll-down-button" ||
      slot === "select-group"
    ) {
      return true;
    }

    if (
      node.getAttribute("role") === "presentation" &&
      node.hasAttribute("data-side") &&
      node.querySelector?.("[data-slot='select-content']")
    ) {
      return true;
    }

    if (node.matches?.('[role="presentation"][data-base-ui-inert]')) {
      return true;
    }
  }
  return false;
}

/** Props para `DialogContent` quando o dialog contém `Select` (Base UI). */
export function dialogSelectOutsideHandlers() {
  return {
    onPointerDownOutside: (event: Event) => {
      if (isInteractionFromBaseUiSelectLayer(event)) event.preventDefault();
    },
    onFocusOutside: (event: Event) => {
      if (isInteractionFromBaseUiSelectLayer(event)) event.preventDefault();
    },
  };
}

/**
 * A lista do Select (Base UI) não entra na pilha de camadas do Radix: com ela aberta, o Esc
 * chega ao Dialog e fechava a janela inteira (teste de usabilidade de 08/12/2026). Enquanto
 * houver uma lista aberta, o Esc é dela.
 */
export function hasOpenBaseUiSelectPopup(doc: Document | null = typeof document === "undefined" ? null : document): boolean {
  if (!doc) return false;
  return Boolean(doc.querySelector('[data-slot="select-content"][data-open]'));
}
