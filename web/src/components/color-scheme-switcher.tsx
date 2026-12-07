import { Monitor, Moon, Sun } from "lucide-react";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { COLOR_SCHEME_LABELS, COLOR_SCHEMES, setColorScheme, useColorScheme, type ColorScheme } from "@/lib/color-scheme";

const ICONS = { system: Monitor, light: Sun, dark: Moon } satisfies Record<ColorScheme, unknown>;

/** Wahl der Darstellung: System, Hell oder Dunkel. */
export function ColorSchemeSwitcher() {
  const scheme = useColorScheme();
  return (
    <ToggleGroup type="single" value={scheme} onValueChange={(v) => v && setColorScheme(v as ColorScheme)} aria-label="Darstellung" className="w-fit">
      {COLOR_SCHEMES.map((option) => {
        const Icon = ICONS[option];
        return (
          <ToggleGroupItem key={option} value={option} className="gap-1.5">
            <Icon className="size-4" aria-hidden />
            {COLOR_SCHEME_LABELS[option]}
          </ToggleGroupItem>
        );
      })}
    </ToggleGroup>
  );
}
