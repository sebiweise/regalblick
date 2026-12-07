import { useCallback, useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { api, isAppState, type AppState } from "@/lib/api";

const POLL_MS = 30_000;

/** Steht der Fokus gerade in einer Liste, einem Feld, Auswahlmenü oder Dialog? Dann nicht neu zeichnen. */
function userIsBusy(): boolean {
  const focus = document.activeElement;
  if (!focus || focus === document.body) return false;
  return !!focus.closest("[data-poll-guard], input, [role=combobox], [role=listbox], [role=dialog], [role=alertdialog]");
}

/**
 * Zustand vom Server. Lädt alle 30 Sekunden nach, übernimmt Änderungen aber nur, wenn sich etwas
 * geändert hat und niemand gerade etwas bedient; sonst springt der Fokus weg.
 */
export function useAppState() {
  const [state, setState] = useState<AppState | null>(null);
  const [error, setError] = useState<string | null>(null);
  const last = useRef("");

  const apply = useCallback((next: AppState) => {
    last.current = JSON.stringify(next);
    setState(next);
  }, []);

  const load = useCallback(
    async (poll = false) => {
      const next = await api<AppState>("/state");
      if (poll && (JSON.stringify(next) === last.current || userIsBusy())) return;
      apply(next);
      setError(null);
    },
    [apply],
  );

  useEffect(() => {
    load().catch((e: Error) => setError(e.message));
    const timer = setInterval(() => {
      if (!document.hidden) load(true).catch(() => {});
    }, POLL_MS);
    return () => clearInterval(timer);
  }, [load]);

  /** Aktion ausführen, danach den Zustand übernehmen oder neu laden; Meldung oder Fehler als Toast. */
  const act = useCallback(
    async (fn: () => Promise<unknown>, msg?: string): Promise<boolean> => {
      try {
        const result = await fn();
        if (isAppState(result)) apply(result);
        else await load();
        if (msg) toast(msg);
        return true;
      } catch (e) {
        toast.error((e as Error).message);
        await load().catch(() => {});
        return false;
      }
    },
    [apply, load],
  );

  return { state, error, load, act };
}
