import { zodResolver } from "@hookform/resolvers/zod";
import { CheckIcon, DownloadIcon, LoaderCircleIcon } from "lucide-react";
import { useState, type ReactNode } from "react";
import { Controller, useForm } from "react-hook-form";
import type { z } from "zod";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card, CardDescription, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Field, FieldError } from "@/components/ui/field";
import { api, json, type AppState, type MigrationResult } from "@/lib/api";
import { migrationForm } from "@/lib/schemas";

/** Die Übernahme dauert Millisekunden; so lange bleibt die Ladeansicht mindestens stehen, statt nur zu flackern. */
const MIN_LOADING_MS = 900;

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

function backupHint(installation?: string): string {
  switch (installation) {
    case "Home-Assistant-App":
      return "Lege in Home Assistant unter Einstellungen → System → Backups ein Backup an, das die App Regalblick enthält.";
    case "Docker":
      return "Sichere den Datenordner des Containers (das Volume unter /data), zum Beispiel als Kopie oder Archiv.";
    default:
      return "Sichere den Datenordner von Regalblick (DATA_DIR, standardmäßig ./data), zum Beispiel als Kopie.";
  }
}

interface Props {
  state: AppState;
  /** Ergebnis einer abgeschlossenen Übernahme; dann zeigt die Seite die Zusammenfassung */
  result: MigrationResult | null;
  onMigrated: (result: MigrationResult) => void;
  onDone: () => void;
}

/**
 * Seite „Datenübernahme“: erscheint statt der Verwaltung, solange die alte state.json noch nicht in der
 * Datenbank ist. Die Übernahme startet erst, wenn jemand ein Backup bestätigt und auf „Übernahme starten“ drückt.
 */
export function MigrationPage({ state, result, onMigrated, onDone }: Props) {
  const [running, setRunning] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const form = useForm<z.input<typeof migrationForm>, unknown, z.output<typeof migrationForm>>({
    resolver: zodResolver(migrationForm),
    defaultValues: { backupConfirmed: false },
  });
  const confirmError = form.formState.errors.backupConfirmed;

  const start = form.handleSubmit(async (values) => {
    setRunning(true);
    setError(null);
    try {
      const [res] = await Promise.all([
        api<MigrationResult>("/migration", json("POST", values)),
        new Promise((resolve) => setTimeout(resolve, MIN_LOADING_MS)),
      ]);
      onMigrated(res);
    } catch (e) {
      setError(`${(e as Error).message} Es wurde nichts verändert, die state.json ist noch da.`);
    } finally {
      setRunning(false);
    }
  });

  if (result) {
    return (
      <Card className="mx-auto w-full max-w-[640px]" aria-live="polite">
        <CardTitle>Übernahme abgeschlossen</CardTitle>
        <ul className="grid gap-2 text-sm">
          <Done>
            {plural(result.covers, "Inhalt", "Inhalte")}, {plural(result.groups, "Gruppe", "Gruppen")} und{" "}
            {plural(result.displays, "Display", "Displays")} in die Datenbank übernommen
          </Done>
          <Done>Gegenprobe bestanden: alles steht genau so in der Datenbank</Done>
          {result.removedFile && <Done>Alte state.json gelöscht</Done>}
        </ul>
        <div>
          <Button className="h-9 pointer-coarse:h-11" onClick={onDone}>
            Zur Verwaltung
          </Button>
        </div>
      </Card>
    );
  }

  const migration = state.migration?.pending ? state.migration : null;

  if (running) {
    return (
      <Card className="mx-auto w-full max-w-[640px] items-center py-10 text-center" aria-live="polite" aria-busy="true">
        <LoaderCircleIcon className="size-8 animate-spin text-muted-foreground" aria-hidden="true" />
        <CardTitle>Daten werden übernommen …</CardTitle>
        <CardDescription>Bitte die Seite nicht schließen. Das dauert nur einen Moment.</CardDescription>
      </Card>
    );
  }

  return (
    <Card className="mx-auto w-full max-w-[640px]">
      <CardTitle>Datenübernahme</CardTitle>
      <CardDescription>
        Regalblick speichert Cover, Gruppen und Displays ab jetzt in einer Datenbank statt in der Datei state.json.
        {migration && (
          <>
            {" "}
            Deine bisherigen Daten ({plural(migration.covers, "Inhalt", "Inhalte")}, {plural(migration.groups, "Gruppe", "Gruppen")},{" "}
            {plural(migration.displays, "Display", "Displays")}) werden einmalig übernommen.
          </>
        )}{" "}
        Bis dahin zeigen deine Displays weiter ihre Bilder, Änderungen sind aber gesperrt.
      </CardDescription>

      <section className="grid gap-2">
        <h3 className="text-sm font-semibold">1. Backup anlegen</h3>
        <p className="text-sm text-muted-foreground">
          {backupHint(state.server?.installation)} Die Cover-Bilder bleiben, wo sie sind. Zusätzlich kannst du die state.json
          herunterladen; nach der Übernahme wird sie gelöscht.
        </p>
        <div>
          <a href="api/migration/state.json" download className={buttonVariants({ variant: "outline", className: "h-9 pointer-coarse:h-11" })}>
            <DownloadIcon aria-hidden="true" />
            state.json herunterladen
          </a>
        </div>
      </section>

      <form className="grid gap-3" onSubmit={(e) => void start(e)} noValidate>
        <h3 className="text-sm font-semibold">2. Übernahme starten</h3>
        <Field data-invalid={!!confirmError}>
          <label className="flex items-center gap-2 text-sm">
            <Controller
              control={form.control}
              name="backupConfirmed"
              render={({ field }) => (
                <Checkbox
                  checked={field.value}
                  onCheckedChange={(v) => field.onChange(v === true)}
                  onBlur={field.onBlur}
                  ref={field.ref}
                  aria-invalid={!!confirmError}
                  aria-describedby={confirmError ? "backup-error" : undefined}
                />
              )}
            />
            Ich habe ein Backup meiner Daten angelegt.
          </label>
          <FieldError id="backup-error" errors={[confirmError]} />
        </Field>
        <FieldError>{error}</FieldError>
        <div>
          <Button type="submit" className="h-9 pointer-coarse:h-11">
            Übernahme starten
          </Button>
        </div>
      </form>
    </Card>
  );
}

function Done({ children }: { children: ReactNode }) {
  return (
    <li className="flex items-start gap-2">
      <CheckIcon className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
      <span>{children}</span>
    </li>
  );
}
