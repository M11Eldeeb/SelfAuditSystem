"use client";

import type { ReactNode } from "react";
import { createPortal } from "react-dom";

/**
 * A window (dialog) drawn at the top of the page, above everything. Inside a moved part of the page (the dashboards are
 * centred with a transform) a "fixed" window would be placed relative to that part instead of the screen - often below
 * the visible area, so it seemed nothing opened.
 */
export function OnTop({ children }: { children: ReactNode }) {
  if (typeof document === "undefined") return null;
  return createPortal(children, document.body);
}
