import type * as React from "react";
import { Label } from "@/components/ui/label";
import { cn } from "@/lib/utils";

/** Ein Formularfeld: Beschriftung, Eingabe, Hinweis und Fehler (shadcn/ui Field). */
function Field({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      role="group"
      data-slot="field"
      className={cn("group/field grid grid-cols-1 gap-2", className)}
      {...props}
    />
  );
}

function FieldGroup({ className, ...props }: React.ComponentProps<"div">) {
  return <div data-slot="field-group" className={cn("grid grid-cols-1 gap-4", className)} {...props} />;
}

function FieldLabel({ className, ...props }: React.ComponentProps<typeof Label>) {
  return <Label data-slot="field-label" className={cn("group-data-[invalid=true]/field:text-destructive", className)} {...props} />;
}

function FieldDescription({ className, ...props }: React.ComponentProps<"p">) {
  return <p data-slot="field-description" className={cn("text-sm text-muted-foreground", className)} {...props} />;
}

/** Fehlermeldungen eines Feldes; nimmt die `errors` von react-hook-form direkt. */
function FieldError({
  className,
  children,
  errors,
  ...props
}: React.ComponentProps<"p"> & { errors?: ({ message?: string } | undefined)[] }) {
  const messages = [...new Set(errors?.map((e) => e?.message).filter(Boolean))];
  const content = children ?? messages.join(" ");
  if (!content) return null;
  return (
    <p role="alert" data-slot="field-error" className={cn("text-sm text-destructive", className)} {...props}>
      {content}
    </p>
  );
}

export { Field, FieldDescription, FieldError, FieldGroup, FieldLabel };
