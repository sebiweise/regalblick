import { store, type Group } from "./store.js";

let timer: NodeJS.Timeout | undefined;

/** Nächster fälliger Wechsel über alle Gruppen. */
function earliestChange(): Date | undefined {
  let earliest: Date | undefined;
  for (const g of store.groups) {
    const next = store.nextChangeAt(g);
    if (next && (!earliest || next < earliest)) earliest = next;
  }
  return earliest;
}

/** Plant den nächsten automatischen Wechsel neu, sobald sich etwas ändert. */
function schedule(): void {
  if (timer) clearTimeout(timer);
  timer = undefined;
  const next = earliestChange();
  if (!next) return;
  const delay = Math.max(next.getTime() - Date.now(), 0);
  // setTimeout verträgt max. ~24,8 Tage; danach einfach erneut planen
  timer = setTimeout(
    () => {
      const due = store.groups.filter((g) => {
        const at = store.nextChangeAt(g);
        return at && at.getTime() <= Date.now() + 500;
      });
      if (due.length === 0) return schedule();
      // Jeder Wechsel löst "change" aus → schedule() läuft erneut
      for (const g of due) void store.step(g.id, 1);
    },
    Math.min(delay, 2 ** 31 - 1),
  );
}

export function startRotation(): void {
  store.on("change", schedule);
  schedule();
}

/** Sekunden bis zum nächsten Wechsel der Gruppe – damit das Display genau dann aufwacht. */
export function secondsUntilNextChange(group: Group): number | undefined {
  const next = store.nextChangeAt(group);
  return next ? Math.max(Math.ceil((next.getTime() - Date.now()) / 1000), 0) : undefined;
}
