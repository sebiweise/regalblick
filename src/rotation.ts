import { store } from "./store.js";

let timer: NodeJS.Timeout | undefined;

/** Plant den nächsten automatischen Wechsel neu, sobald sich etwas ändert. */
function schedule(): void {
  if (timer) clearTimeout(timer);
  timer = undefined;
  const next = store.nextChangeAt;
  if (!next) return;
  const delay = Math.max(next.getTime() - Date.now(), 0);
  // setTimeout verträgt max. ~24,8 Tage; danach einfach erneut planen
  timer = setTimeout(
    () => {
      if (store.nextChangeAt && store.nextChangeAt.getTime() <= Date.now() + 500) {
        void store.step(1); // löst "change" aus → schedule() läuft erneut
      } else {
        schedule();
      }
    },
    Math.min(delay, 2 ** 31 - 1),
  );
}

export function startRotation(): void {
  store.on("change", schedule);
  schedule();
}

/** Sekunden bis zum nächsten Wechsel – damit der Kindle genau dann aufwacht. */
export function secondsUntilNextChange(): number | undefined {
  const next = store.nextChangeAt;
  return next ? Math.max(Math.ceil((next.getTime() - Date.now()) / 1000), 0) : undefined;
}
