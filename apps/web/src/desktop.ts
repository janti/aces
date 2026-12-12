/**
 * The desktop shell (apps/desktop, Electron) exposes `window.acesDesktop` from its
 * preload script. In a browser it is absent, and desktop-only controls stay hidden.
 */

export interface DesktopBridge {
  quit(): void;
}

export function desktopBridge(host: unknown = globalThis): DesktopBridge | undefined {
  const bridge: unknown =
    typeof host === "object" && host !== null
      ? (host as { acesDesktop?: unknown }).acesDesktop
      : undefined;
  return typeof bridge === "object" &&
    bridge !== null &&
    typeof (bridge as { quit?: unknown }).quit === "function"
    ? (bridge as DesktopBridge)
    : undefined;
}
