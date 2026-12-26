import { useState } from "react";
import { toast } from "sonner";
import { AddCover } from "@/components/add-cover";
import { CoverList } from "@/components/cover-list";
import { DisplaysPanel } from "@/components/displays-panel";
import { GroupPanel } from "@/components/group-panel";
import { GroupSettings } from "@/components/group-settings";
import { MigrationPage } from "@/components/migration-page";
import { SiteFooter } from "@/components/site-footer";
import { Toaster } from "@/components/ui/sonner";
import { useAppState } from "@/hooks/use-app-state";
import { DEFAULT_GROUP_ID, type MigrationResult } from "@/lib/api";

const GROUP_KEY = "regalblick.group";

export function App() {
  const { state, error, load, act } = useAppState();
  const [groupId, setGroupId] = useState(() => localStorage.getItem(GROUP_KEY) || DEFAULT_GROUP_ID);
  // Ergebnis der Datenübernahme, bis jemand „Zur Verwaltung“ drückt
  const [migrated, setMigrated] = useState<MigrationResult | null>(null);

  function selectGroup(id: string) {
    setGroupId(id);
    localStorage.setItem(GROUP_KEY, id);
  }

  /** Für Formulare: Fehler stehen am Formular, Erfolg als Toast. */
  async function submit(fn: () => Promise<unknown>, msg: string): Promise<string | null> {
    try {
      await fn();
      await load();
      toast(msg);
      return null;
    } catch (e) {
      return (e as Error).message;
    }
  }

  const group = state?.groups.find((g) => g.id === groupId) ?? state?.groups[0];

  return (
    <>
      <header className="mx-auto w-full max-w-[1100px] px-4 pt-5 pb-2 sm:px-5">
        <h1 className="font-serif text-[26px] leading-tight font-semibold">Regalblick</h1>
      </header>
      {!state || !group ? (
        <p className="mx-auto w-full max-w-[1100px] px-4 py-10 sm:px-5 text-muted-foreground">{error ?? "Lädt …"}</p>
      ) : state.migration?.pending || migrated ? (
        <main className="mx-auto w-full max-w-[1100px] px-4 pt-3 pb-10 sm:px-5">
          <MigrationPage
            state={state}
            result={migrated}
            onMigrated={(result) => {
              setMigrated(result);
              void load();
            }}
            onDone={() => setMigrated(null)}
          />
        </main>
      ) : (
        <main className="mx-auto grid w-full max-w-[1100px] grid-cols-1 gap-5 px-4 pt-3 pb-10 sm:px-5 md:grid-cols-[300px_minmax(0,1fr)] lg:grid-cols-[360px_minmax(0,1fr)]">
          <div className="grid min-w-0 grid-cols-1 content-start gap-5">
            <GroupPanel state={state} group={group} onSelect={selectGroup} act={act} />
            <GroupSettings state={state} group={group} act={act} />
            <DisplaysPanel state={state} act={act} />
          </div>
          <div className="grid min-w-0 grid-cols-1 content-start gap-5">
            <AddCover submit={submit} act={act} state={state} />
            <CoverList state={state} group={group} act={act} />
          </div>
        </main>
      )}
      <SiteFooter server={state?.server} />
      <Toaster />
    </>
  );
}
