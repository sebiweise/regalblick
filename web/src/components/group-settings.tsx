import type { ReactNode } from "react";
import { zodResolver } from "@hookform/resolvers/zod";
import { useForm } from "react-hook-form";
import type { z } from "zod";
import { Card, CardTitle } from "@/components/ui/card";
import { Field, FieldError } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { api, json, type AppState, type Group } from "@/lib/api";
import { intervalForm } from "@/lib/schemas";
import { MAX_INTERVAL_MINUTES } from "@shared/schemas";

interface Props {
  state: AppState;
  group: Group;
  act: (fn: () => Promise<unknown>, msg?: string) => Promise<boolean>;
}

function SettingRow({ id, label, hint, checked, onChange }: { id: string; label: string; hint?: ReactNode; checked: boolean; onChange: (v: boolean) => void }) {
  return (
    <div className="flex items-start justify-between gap-4">
      <div className="grid min-w-0 gap-0.5">
        <Label htmlFor={id} className="min-h-5 cursor-pointer">
          {label}
        </Label>
        {hint && <p className="text-sm text-muted-foreground">{hint}</p>}
      </div>
      <Switch id={id} checked={checked} onCheckedChange={onChange} />
    </div>
  );
}

export function GroupSettings({ state, group, act }: Props) {
  const s = group.settings;
  const patch = (body: object, msg?: string) => act(() => api(`/groups/${group.id}`, json("PATCH", body)), msg);
  // values: der Wert vom Server gilt, solange niemand tippt (keepDirtyValues)
  const form = useForm<z.input<typeof intervalForm>, unknown, z.output<typeof intervalForm>>({
    resolver: zodResolver(intervalForm),
    values: { intervalMinutes: s.intervalMinutes },
    resetOptions: { keepDirtyValues: true },
    mode: "onChange",
  });
  const intervalError = form.formState.errors.intervalMinutes;

  const saveInterval = form.handleSubmit(async ({ intervalMinutes }) => {
    if (intervalMinutes === s.intervalMinutes) return form.reset({ intervalMinutes });
    if (await patch({ intervalMinutes }, "Intervall gespeichert.")) form.reset({ intervalMinutes });
  });

  return (
    <Card>
      <CardTitle>Einstellungen der Gruppe</CardTitle>
      <SettingRow
        id="allCovers"
        label="Alle Cover zeigen"
        hint={
          group.coverIds
            ? `${group.coverCount} von ${state.covers.length} Cover ausgewählt. Bei den Covern per Häkchen ändern.`
            : "Auch neu hinzugefügte Cover erscheinen automatisch."
        }
        checked={!group.coverIds}
        onChange={(all) =>
          patch(
            { coverIds: all ? null : state.covers.map((c) => c.id) },
            all ? "Die Gruppe zeigt alle Cover." : "Jetzt bei den Covern abwählen, was die Gruppe nicht zeigen soll.",
          )
        }
      />
      <SettingRow id="paused" label="Rotation pausieren" checked={s.paused} onChange={(v) => patch({ paused: v })} />
      <SettingRow id="shuffle" label="Zufällige Reihenfolge" checked={s.shuffle} onChange={(v) => patch({ shuffle: v })} />
      <SettingRow id="caption" label="Titel und Autor:in einblenden" checked={s.showCaption} onChange={(v) => patch({ showCaption: v })} />
      <Field data-invalid={!!intervalError}>
        <div className="flex items-center justify-between gap-4">
          <Label htmlFor="interval">Wechsel alle</Label>
          <div className="flex items-center gap-2">
            <Input
              id="interval"
              type="number"
              min={1}
              max={MAX_INTERVAL_MINUTES}
              step={1}
              inputMode="numeric"
              className="w-24 text-right"
              aria-invalid={!!intervalError}
              aria-describedby={intervalError ? "interval-error" : undefined}
              {...form.register("intervalMinutes", { onBlur: () => void saveInterval() })}
              onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()}
            />
            <span className="text-sm text-muted-foreground">Minuten</span>
          </div>
        </div>
        <FieldError id="interval-error" className="text-right" errors={[intervalError]} />
      </Field>
    </Card>
  );
}
