"use client";

import { createPortal } from "react-dom";

/**
 * Renders children into document.body, escaping the page's stacking and
 * overflow contexts. Falls back to null on the server, where there is no
 * document to portal into — createPortal is a no-op there, so no separate
 * mount flag is needed (and no extra render pass spent learning that).
 */
export function ModalPortal({ children }: { children: React.ReactNode }) {
  if (typeof document === "undefined") return null;
  return createPortal(children, document.body);
}