import { ExternalLink } from "lucide-react";
import { ColorSchemeSwitcher } from "@/components/color-scheme-switcher";
import type { AppState } from "@/lib/api";
import { CHANGELOG_URL, issueUrl, LICENSE_URL, README_URL, RELEASES_URL, REPO_URL } from "@/lib/project";

const link =
  "inline-flex min-h-9 items-center gap-1.5 self-start rounded-sm underline-offset-4 outline-none pointer-coarse:min-h-11 hover:text-foreground hover:underline focus-visible:ring-2 focus-visible:ring-ring";

function External({ href, children }: { href: string; children: string }) {
  return (
    <a href={href} target="_blank" rel="noopener noreferrer" className={link}>
      {children}
      <ExternalLink className="size-3.5" aria-label="(öffnet GitHub in neuem Tab)" />
    </a>
  );
}

/** Fußzeile: Version, Hilfe und Rückmeldungen über GitHub, Darstellung. */
export function SiteFooter({ server }: { server?: AppState["server"] }) {
  const running = server?.version ? `${server.version}${server.installation ? ` (${server.installation})` : ""}` : undefined;
  return (
    <footer className="mt-auto border-t bg-muted/40">
      <div className="mx-auto grid max-w-[1100px] gap-8 px-4 py-8 text-sm text-muted-foreground sm:grid-cols-2 sm:px-5 lg:grid-cols-[minmax(0,1.5fr)_1fr_1fr_auto]">
        <div className="grid content-start gap-2">
          <p className="font-serif text-base font-semibold text-foreground">Regalblick</p>
          <p>Buchcover, Zitate und Bilder für Kindle und E-Paper im Bücherregal. Open Source unter der MIT-Lizenz.</p>
          {running && <p className="font-mono text-xs tabular-nums">Version {running}</p>}
        </div>
        <nav aria-label="Hilfe und Rückmeldung" className="flex flex-col">
          <p className="font-medium text-foreground">Hilfe</p>
          <External href={README_URL}>Anleitung</External>
          <External href={issueUrl("fehler", running)}>Fehler melden</External>
          <External href={issueUrl("wunsch")}>Wunsch äußern</External>
        </nav>
        <nav aria-label="Projekt" className="flex flex-col">
          <p className="font-medium text-foreground">Projekt</p>
          <External href={REPO_URL}>Quellcode</External>
          <External href={CHANGELOG_URL}>Änderungen</External>
          <External href={RELEASES_URL}>Releases</External>
          <External href={LICENSE_URL}>Lizenz (MIT)</External>
        </nav>
        <div className="grid content-start gap-2">
          <p className="font-medium text-foreground">Darstellung</p>
          <ColorSchemeSwitcher />
        </div>
      </div>
    </footer>
  );
}
