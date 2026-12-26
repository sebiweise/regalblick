import { ExternalLink, Pencil, Trash2 } from "lucide-react";
import { useDialogs } from "@/components/dialogs";
import { Button } from "@/components/ui/button";
import { Card, CardDescription, CardTitle } from "@/components/ui/card";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { api, fmtTime, json, type AppState, type Display } from "@/lib/api";
import { requiredName } from "@shared/schemas";

const ROTATIONS: [string, string][] = [["device", "Vom Gerät"], ["0", "0°"], ["90", "90°"], ["180", "180°"], ["270", "270°"]];

interface Props {
  state: AppState;
  act: (fn: () => Promise<unknown>, msg?: string) => Promise<boolean>;
}

function DisplayItem({ d, state, act }: Props & { d: Display }) {
  const { ask } = useDialogs();
  const patch = (body: object, msg: string) => act(() => api(`/displays/${d.id}`, json("PATCH", body)), msg);

  async function rename() {
    const v = await ask("Display umbenennen", [{ name: "name", label: "Name", value: d.name, schema: requiredName }]);
    if (v) await patch({ name: v.name }, "Gespeichert.");
  }

  // Ohne Nachfrage: Ein entferntes Display meldet sich beim nächsten Abruf von selbst wieder.
  const remove = () =>
    act(() => api(`/displays/${d.id}`, { method: "DELETE" }), `„${d.name}“ entfernt. Meldet es sich wieder, erscheint es in „Standard“.`);

  const rotationInfo = d.rotation === "device" ? `vom Gerät (${d.reportedRotation ?? 0}°)` : `${d.rotation}° fest`;

  return (
    <li className="grid grid-cols-1 gap-3 border-t pt-4 first:border-t-0 first:pt-0">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0 pt-1 pointer-coarse:pt-2.5">
          <span className="font-semibold">{d.name}</span> <span className="text-sm text-muted-foreground">{d.id}</span>
        </div>
        <div className="flex shrink-0 gap-1">
          <Button variant="ghost" size="icon-sm" onClick={rename} title="Umbenennen" aria-label={`${d.name} umbenennen`}>
            <Pencil />
          </Button>
          <Button variant="ghost" size="icon-sm" className="text-destructive" onClick={remove} title="Entfernen" aria-label={`${d.name} entfernen`}>
            <Trash2 />
          </Button>
        </div>
      </div>
      <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-3 gap-y-1 text-sm">
        <dt className="text-muted-foreground">Zuletzt</dt>
        <dd>{fmtTime(d.lastSeen)}</dd>
        <dt className="text-muted-foreground">Akku</dt>
        <dd>{d.battery != null ? `${d.battery} %` : "–"}</dd>
        <dt className="text-muted-foreground">Größe</dt>
        <dd>{d.width ? `${d.width} × ${d.height}` : "Standard"}</dd>
        <dt className="text-muted-foreground">Drehung</dt>
        <dd>{rotationInfo}</dd>
      </dl>
      <div className="grid grid-cols-[minmax(0,1fr)_auto] gap-2">
        <Select value={d.groupId} onValueChange={(groupId) => patch({ groupId }, "Gruppe geändert.")}>
          <SelectTrigger aria-label={`Gruppe von ${d.name}`} className="col-span-2">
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
        <Select
          value={String(d.rotation)}
          onValueChange={(v) => patch({ rotation: v === "device" ? "device" : Number(v) }, "Drehung geändert.")}
        >
          <SelectTrigger aria-label={`Drehung von ${d.name}`}>
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {ROTATIONS.map(([v, label]) => (
              <SelectItem key={v} value={v}>
                {label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Button variant="outline" asChild>
          <a href={`display/${d.id}/image.png?preview=1`} target="_blank" rel="noreferrer" aria-label={`Bild von ${d.name} ansehen`}>
            <ExternalLink /> Bild
          </a>
        </Button>
      </div>
    </li>
  );
}

export function DisplaysPanel({ state, act }: Props) {
  // Unter Ingress von Home Assistant wäre location.origin die Adresse von HA, nicht die der Displays
  const base = state.server?.publicUrl ?? location.origin;
  return (
    <Card>
      <CardTitle>Displays</CardTitle>
      {state.displays.length ? (
        <ul id="displays" data-poll-guard className="grid grid-cols-1 gap-4">
          {state.displays.map((d) => (
            <DisplayItem key={d.id} d={d} state={state} act={act} />
          ))}
        </ul>
      ) : (
        <CardDescription>Noch kein Display hat sich gemeldet.</CardDescription>
      )}
      <details className="text-sm">
        <summary className="cursor-pointer text-muted-foreground">Neues Display verbinden</summary>
        <div className="mt-3 grid grid-cols-1 gap-2 text-muted-foreground [&_code]:rounded [&_code]:bg-muted [&_code]:px-1 [&_code]:text-xs [&_code]:break-all [&_code]:text-foreground">
          <p>Ein Display meldet sich beim ersten Abruf selbst an und landet in der Gruppe „Standard“. Die ID wählst du frei (a–z, 0–9, - und _).</p>
          <p><b>Kindle:</b> in <code>config.sh</code> <code>DISPLAY_ID</code> setzen.</p>
          <p><b>Tablet, Smartphone, Browser:</b> <code>{base}/display/&lt;id&gt;</code></p>
          <p><b>PNG</b> (8 Bit Graustufen, z. B. ESPHome): <code>{base}/display/&lt;id&gt;/image.png</code></p>
          <p><b>BMP</b> (1 Bit, z. B. ESP32-E-Paper): <code>{base}/display/&lt;id&gt;/image.bmp</code></p>
          <p>Optional: <code>w</code>/<code>h</code> = Displaygröße, <code>rotate</code> = 0, 90, 180 oder 270, <code>battery</code> = Akku in %.</p>
        </div>
      </details>
    </Card>
  );
}
