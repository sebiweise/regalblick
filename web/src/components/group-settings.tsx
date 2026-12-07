import { useState, type ReactNode } from "react";
import { Card, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { api, json, type AppState, type Group } from "@/lib/api";

interface Props {
  state: AppState;
  group: Group;
  act: (fn: () => Promise<unknown>, msg?: string) => Promise<boolean>;
}

function SettingRow({ id, label, hint, checked, onChange }: { id: string; label: string; hint?: ReactNode; checked: boolean; onChange: (v: boolean) => void }) {
  return (
    <div className="flex items-start justify-between gap-4">
      <div className="grid gap-1">
        <Label htmlFor={id} className="cursor-pointer">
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
  // Entwurf nur während der Eingabe; sonst gilt der Wert vom Server.
  const [draft, setDraft] = useState<string | null>(null);

  function saveInterval() {
    const value = Number(draft);
    setDraft(null);
    if (draft === null || !Number.isInteger(value) || value === s.intervalMinutes) return;
    void patch({ intervalMinutes: value }, "Intervall gespeichert.");
  }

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
      <div className="flex items-center justify-between gap-4">
        <Label htmlFor="interval">Wechsel alle</Label>
        <div className="flex items-center gap-2">
          <Input
            id="interval"
            type="number"
            min={1}
            max={10080}
            step={1}
            inputMode="numeric"
            className="w-24 text-right"
            value={draft ?? String(s.intervalMinutes)}
            onChange={(e) => setDraft(e.target.value)}
            onBlur={saveInterval}
            onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()}
          />
          <span className="text-sm text-muted-foreground">Minuten</span>
        </div>
      </div>
    </Card>
  );
}
