import { createContext, useCallback, useContext, useState, type FormEvent, type ReactNode } from "react";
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
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

export interface Field {
  name: string;
  label: string;
  value?: string;
  required?: boolean;
  placeholder?: string;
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
  /** Ein Dialog für Namen und Texte. Liefert die Werte (getrimmt) oder null bei Abbrechen. */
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

  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const data = new FormData(e.currentTarget);
    closeAsk(Object.fromEntries(askReq!.fields.map((f) => [f.name, String(data.get(f.name) ?? "").trim()])));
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
          {askReq && (
            <form onSubmit={submit} className="grid gap-4">
              <DialogHeader>
                <DialogTitle>{askReq.title}</DialogTitle>
              </DialogHeader>
              {askReq.fields.map((f, i) => (
                <div key={f.name} className="grid gap-2">
                  <Label htmlFor={`ask-${f.name}`}>{f.label}</Label>
                  <Input
                    id={`ask-${f.name}`}
                    name={f.name}
                    defaultValue={f.value ?? ""}
                    placeholder={f.placeholder}
                    required={f.required}
                    // Nur Leerzeichen gilt als leer
                    pattern={f.required ? String.raw`.*\S.*` : undefined}
                    title={f.required ? "Darf nicht leer sein." : undefined}
                    maxLength={200}
                    autoFocus={i === 0}
                    onFocus={(e) => e.currentTarget.select()}
                  />
                </div>
              ))}
              <DialogFooter>
                <DialogClose asChild>
                  <Button type="button" variant="outline">
                    Abbrechen
                  </Button>
                </DialogClose>
                <Button type="submit">{askReq.okLabel}</Button>
              </DialogFooter>
            </form>
          )}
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
