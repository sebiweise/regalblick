import { ChevronLeft, ChevronRight, Pencil, Plus, Trash2 } from "lucide-react";
import { useDialogs } from "@/components/dialogs";
import { Button } from "@/components/ui/button";
import { Card, CardDescription, CardTitle } from "@/components/ui/card";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { api, DEFAULT_GROUP_ID, fmtTime, json, type AppState, type Group } from "@/lib/api";
import { requiredName } from "@shared/schemas";

interface Props {
  state: AppState;
  group: Group;
  onSelect: (groupId: string) => void;
  act: (fn: () => Promise<unknown>, msg?: string) => Promise<boolean>;
}

export function GroupPanel({ state, group, onSelect, act }: Props) {
  const { ask, confirm } = useDialogs();
  const current = state.covers.find((c) => c.id === group.currentId);
  // Ändert sich, sobald sich das Bild der Gruppe ändern könnte; erzwingt dann einen neuen Abruf.
  const version = [group.currentId, group.settings.showCaption, current?.title, current?.author, group.coverCount].join("|");

  async function create() {
    const v = await ask("Neue Gruppe", [{ name: "name", label: "Name", schema: requiredName, placeholder: "z. B. Wohnzimmer" }], "Anlegen");
    if (!v) return;
    let created: Group | undefined;
    const ok = await act(async () => (created = await api<Group>("/groups", json("POST", { name: v.name }))),
      "Gruppe angelegt. Displays ordnest du unter „Displays“ zu.");
    if (ok && created) onSelect(created.id);
  }

  async function rename() {
    const v = await ask("Gruppe umbenennen", [{ name: "name", label: "Name", value: group.name, schema: requiredName }]);
    if (v) await act(() => api(`/groups/${group.id}`, json("PATCH", { name: v.name })), "Gespeichert.");
  }

  async function remove() {
    if (await confirm(`Gruppe „${group.name}“ löschen?`, "Ihre Displays wechseln in die Gruppe „Standard“.", "Löschen")) {
      await act(() => api(`/groups/${group.id}`, { method: "DELETE" }), "Gruppe gelöscht.");
    }
  }

  const nextInfo =
    group.coverCount < 2
      ? "Für eine Rotation braucht die Gruppe mindestens zwei Cover."
      : group.settings.paused
        ? "Rotation ist pausiert."
        : `Nächster Wechsel um ${fmtTime(group.nextChangeAt)}.`;

  return (
    <Card>
      <CardTitle>Gruppe</CardTitle>
      <div className="flex gap-2">
        <Select value={group.id} onValueChange={onSelect}>
          <SelectTrigger className="min-w-0 flex-1" aria-label="Gruppe wählen">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {state.groups.map((g) => (
              <SelectItem key={g.id} value={g.id}>
                {g.name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Button variant="outline" size="icon" onClick={create} title="Neue Gruppe" aria-label="Neue Gruppe">
          <Plus />
        </Button>
        <Button variant="outline" size="icon" onClick={rename} title="Gruppe umbenennen" aria-label="Gruppe umbenennen">
          <Pencil />
        </Button>
        <Button
          variant="destructive"
          size="icon"
          onClick={remove}
          disabled={group.id === DEFAULT_GROUP_ID}
          title="Gruppe löschen"
          aria-label="Gruppe löschen"
        >
          <Trash2 />
        </Button>
      </div>
      <CardDescription>Alle Displays einer Gruppe zeigen dieselben Cover mit denselben Einstellungen.</CardDescription>

      {/* Die Vorschau sieht aus wie das Gerät im Regal: dunkler Rahmen, unten etwas breiter. */}
      <div className="rounded-[18px] bg-[#26241f] p-3.5 pb-7 shadow-[inset_0_0_0_1px_rgb(255_255_255/0.06)] dark:bg-[#0d0c0b] dark:shadow-[inset_0_0_0_1px_rgb(255_255_255/0.1)]">
        <img
          src={`/group/${encodeURIComponent(group.id)}/preview.png?t=${encodeURIComponent(version)}`}
          alt="Aktuelles Bild der Gruppe"
          className="block aspect-[1236/1648] w-full rounded-[3px] bg-[#f2f0ea] object-contain"
        />
      </div>

      <div className="grid grid-cols-2 gap-2">
        <Button variant="outline" onClick={() => act(() => api(`/groups/${group.id}/previous`, { method: "POST" }))}>
          <ChevronLeft /> Zurück
        </Button>
        <Button onClick={() => act(() => api(`/groups/${group.id}/next`, { method: "POST" }))}>
          Weiter <ChevronRight />
        </Button>
      </div>
      <CardDescription>{nextInfo}</CardDescription>
    </Card>
  );
}
