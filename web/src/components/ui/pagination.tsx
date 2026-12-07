import { ChevronLeft, ChevronRight, MoreHorizontal } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { pageNumbers } from "@shared/paging";

interface PaginationProps {
  page: number;
  pages: number;
  onPageChange: (page: number) => void;
  /** Wofür geblättert wird, für Vorleser, z. B. „Suchergebnisse“ */
  label: string;
  disabled?: boolean;
  className?: string;
}

/**
 * Seitennavigation im Stil von shadcn/ui Pagination, mit Knöpfen statt Links (die Oberfläche hat keine Routen).
 * Auf schmalen Bildschirmen nur Zurück, „Seite x von y“ und Weiter.
 */
function Pagination({ page, pages, onPageChange, label, disabled, className }: PaginationProps) {
  if (pages <= 1) return null;
  const go = (p: number) => !disabled && p !== page && p >= 1 && p <= pages && onPageChange(p);

  return (
    <nav aria-label={`Seiten: ${label}`} data-slot="pagination" className={cn("flex items-center justify-center gap-1", className)}>
      <Button variant="ghost" onClick={() => go(page - 1)} disabled={disabled || page <= 1} aria-label="Vorherige Seite" className="px-2.5">
        <ChevronLeft />
        <span className="hidden sm:inline">Zurück</span>
      </Button>
      <ul className="hidden items-center gap-1 sm:flex">
        {pageNumbers(page, pages).map((p, i) =>
          p === "gap" ? (
            <li key={`gap-${i}`} aria-hidden className="flex size-9 items-center justify-center text-muted-foreground">
              <MoreHorizontal className="size-4" />
            </li>
          ) : (
            <li key={p}>
              <Button
                variant={p === page ? "outline" : "ghost"}
                size="icon"
                onClick={() => go(p)}
                disabled={disabled}
                aria-current={p === page ? "page" : undefined}
                aria-label={`Seite ${p}`}
              >
                {p}
              </Button>
            </li>
          ),
        )}
      </ul>
      <span className="px-2 text-sm text-muted-foreground sm:hidden" aria-live="polite">
        Seite {page} von {pages}
      </span>
      <Button variant="ghost" onClick={() => go(page + 1)} disabled={disabled || page >= pages} aria-label="Nächste Seite" className="px-2.5">
        <span className="hidden sm:inline">Weiter</span>
        <ChevronRight />
      </Button>
    </nav>
  );
}

export { Pagination };
