import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from "react";
import { zodResolver } from "@hookform/resolvers/zod";
import { Controller, useForm } from "react-hook-form";
import { z } from "zod";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Dialog, DialogClose, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Field as FormField, FieldDescription, FieldError, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";

export interface Field {
  name: string;
  label: string;
  value?: string;
  /** Prüfung des Feldes, meist ein Schema aus @shared/schemas (z. B. requiredName) */
  schema: z.ZodType<string, string>;
  placeholder?: string;
  /** Hinweis unter dem Feld */
  description?: string;
  /** Mehrzeilig, z. B. für Zitate */
  multiline?: boolean;
  /** Für Zahlen: numerische Tastatur auf Touch-Geräten */
  numeric?: boolean;
}

type Values = Record<string, string>;

/** Formular im Dialog: react-hook-form mit dem zod-Schema der Felder, Meldungen direkt am Feld. */
function AskForm({ req, onDone }: { req: AskRequest; onDone: (values: Values) => void }) {
  const schema = useMemo(() => z.object(Object.fromEntries(req.fields.map((f) => [f.name, f.schema]))), [req]);
  const form = useForm<Values>({
    resolver: zodResolver(schema),
    defaultValues: Object.fromEntries(req.fields.map((f) => [f.name, f.value ?? ""])),
    mode: "onTouched",
  });

  return (
    <form onSubmit={form.handleSubmit(onDone)} noValidate className="grid grid-cols-1 gap-4">
      <DialogHeader>
        <DialogTitle>{req.title}</DialogTitle>
      </DialogHeader>
      <FieldGroup>
        {req.fields.map((f, i) => (
          <Controller
            key={f.name}
            name={f.name}
            control={form.control}
            render={({ field, fieldState }) => {
              const describedBy =
                [f.description && `ask-${f.name}-hint`, fieldState.invalid && `ask-${f.name}-error`].filter(Boolean).join(" ") || undefined;
              const common = {
                ...field,
                id: `ask-${f.name}`,
                placeholder: f.placeholder,
                "aria-invalid": fieldState.invalid,
                "aria-describedby": describedBy,
                autoFocus: i === 0,
              };
              return (
                <FormField data-invalid={fieldState.invalid}>
                  <FieldLabel htmlFor={`ask-${f.name}`}>{f.label}</FieldLabel>
                  {f.multiline ? (
                    <Textarea {...common} rows={4} />
                  ) : (
                    <Input {...common} inputMode={f.numeric ? "numeric" : undefined} onFocus={(e) => e.currentTarget.select()} />
                  )}
                  {f.description && <FieldDescription id={`ask-${f.name}-hint`}>{f.description}</FieldDescription>}
                  <FieldError id={`ask-${f.name}-error`} errors={[fieldState.error]} />
                </FormField>
              );
            }}
          />
        ))}
      </FieldGroup>
      <DialogFooter>
        <DialogClose asChild>
          <Button type="button" variant="outline">
            Abbrechen
          </Button>
        </DialogClose>
        <Button type="submit" disabled={form.formState.isSubmitting}>
          {req.okLabel}
        </Button>
      </DialogFooter>
    </form>
  );
}

interface AskRequest {
  title: string;
  fields: Field[];
  okLabel: string;
  resolve: (values: Record<string, string> | null) => void;
}

interface ConfirmRequest {
  title: string;
  description: string;
  action: string;
  resolve: (ok: boolean) => void;
}

interface Dialogs {
  /** Ein Dialog für Namen und Texte. Liefert die geprüften Werte (getrimmt) oder null bei Abbrechen. */
  ask: (title: string, fields: Field[], okLabel?: string) => Promise<Record<string, string> | null>;
  /** Nachfrage vor einer Aktion, die sich nicht rückgängig machen lässt. */
  confirm: (title: string, description: string, action: string) => Promise<boolean>;
}

const DialogsContext = createContext<Dialogs | null>(null);

export function useDialogs(): Dialogs {
  const value = useContext(DialogsContext);
  if (!value) throw new Error("useDialogs außerhalb von DialogsProvider");
  return value;
}

export function DialogsProvider({ children }: { children: ReactNode }) {
  const [askReq, setAskReq] = useState<AskRequest | null>(null);
  const [confirmReq, setConfirmReq] = useState<ConfirmRequest | null>(null);

  const ask = useCallback<Dialogs["ask"]>(
    (title, fields, okLabel = "Sichern") => new Promise((resolve) => setAskReq({ title, fields, okLabel, resolve })),
    [],
  );
  const confirm = useCallback<Dialogs["confirm"]>(
    (title, description, action) => new Promise((resolve) => setConfirmReq({ title, description, action, resolve })),
    [],
  );

  function closeAsk(values: Record<string, string> | null) {
    askReq?.resolve(values);
    setAskReq(null);
  }

  function closeConfirm(ok: boolean) {
    confirmReq?.resolve(ok);
    setConfirmReq(null);
  }

  return (
    <DialogsContext.Provider value={{ ask, confirm }}>
      {children}

      <Dialog open={!!askReq} onOpenChange={(open) => !open && closeAsk(null)}>
        <DialogContent aria-describedby={undefined}>
          {askReq && <AskForm req={askReq} onDone={closeAsk} />}
        </DialogContent>
      </Dialog>

      <AlertDialog open={!!confirmReq} onOpenChange={(open) => !open && closeConfirm(false)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{confirmReq?.title}</AlertDialogTitle>
            <AlertDialogDescription>{confirmReq?.description}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Abbrechen</AlertDialogCancel>
            <AlertDialogAction onClick={() => closeConfirm(true)}>{confirmReq?.action}</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </DialogsContext.Provider>
  );
}
