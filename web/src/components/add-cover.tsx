import { useRef, useState, type DragEvent } from "react";
import { zodResolver } from "@hookform/resolvers/zod";
import { Controller, useForm, useWatch } from "react-hook-form";
import type { z } from "zod";
import { ImageUp } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardTitle } from "@/components/ui/card";
import { Field, FieldError } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { SearchCover } from "@/components/search-cover";
import { api } from "@/lib/api";
import { uploadForm } from "@/lib/schemas";
import { cn } from "@/lib/utils";

interface Props {
  /** Aktion ausführen; liefert null bei Erfolg, sonst die Fehlermeldung fürs Formular. */
  submit: (fn: () => Promise<unknown>, msg: string) => Promise<string | null>;
}

interface AddCoverProps extends Props {
  act: (fn: () => Promise<unknown>, msg?: string) => Promise<boolean>;
}

function UploadForm({ submit }: Props) {
  const [over, setOver] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const form = useForm<z.input<typeof uploadForm>, unknown, z.output<typeof uploadForm>>({
    resolver: zodResolver(uploadForm),
    defaultValues: { file: undefined, title: "", author: "" },
  });
  const file = useWatch({ control: form.control, name: "file" });
  const fileError = form.formState.errors.file;

  function pick(f: File | undefined) {
    if (!f) return;
    form.setValue("file", f, { shouldValidate: true });
    if (!form.getValues("title")) form.setValue("title", f.name.replace(/\.[^.]+$/, "").replace(/[_-]+/g, " "));
  }

  function drop(e: DragEvent) {
    e.preventDefault();
    setOver(false);
    pick(e.dataTransfer.files[0]);
  }

  async function upload({ file, title, author }: z.output<typeof uploadForm>) {
    const fd = new FormData();
    fd.append("file", file);
    fd.append("title", title);
    fd.append("author", author);
    const err = await submit(() => api("/covers", { method: "POST", body: fd }), "Cover hinzugefügt.");
    if (err) return form.setError("root", { message: err });
    form.reset();
    if (input.current) input.current.value = "";
  }

  return (
    <form onSubmit={(e) => void form.handleSubmit(upload)(e)} noValidate className="grid gap-3">
      <Field data-invalid={!!fileError}>
        <button
          type="button"
          onClick={() => input.current?.click()}
          onDragOver={(e) => {
            e.preventDefault();
            setOver(true);
          }}
          onDragLeave={() => setOver(false)}
          onDrop={drop}
          aria-describedby={fileError ? "file-error" : undefined}
          className={cn(
            "grid cursor-pointer place-items-center gap-1 rounded-lg border-2 border-dashed border-input p-5 text-sm text-muted-foreground transition-colors outline-none",
            "hover:bg-accent focus-visible:ring-[3px] focus-visible:ring-ring/50",
            fileError && "border-destructive",
            over && "border-primary text-primary",
          )}
        >
          <ImageUp className="size-5" />
          <span className="pointer-coarse:hidden">
            Bild hierher ziehen oder <u>auswählen</u>
          </span>
          <span className="hidden pointer-coarse:inline">
            <u>Bild auswählen</u>
          </span>
          {file && <span className="text-foreground">{file.name}</span>}
        </button>
        <label htmlFor="file" className="sr-only">
          Bilddatei
        </label>
        <input ref={input} id="file" type="file" accept="image/*" hidden onChange={(e) => pick(e.target.files?.[0])} />
        <FieldError id="file-error" errors={[fileError]} />
      </Field>
      <div className="grid gap-2 sm:grid-cols-2">
        {(["title", "author"] as const).map((name) => (
          <Controller
            key={name}
            name={name}
            control={form.control}
            render={({ field, fieldState }) => (
              <Field data-invalid={fieldState.invalid} className="content-start">
                <Input
                  {...field}
                  aria-label={name === "title" ? "Titel" : "Autor:in"}
                  placeholder={name === "title" ? "Titel (optional)" : "Autor:in (optional)"}
                  aria-invalid={fieldState.invalid}
                />
                <FieldError errors={[fieldState.error]} />
              </Field>
            )}
          />
        ))}
      </div>
      <FieldError errors={[form.formState.errors.root]} />
      <Button type="submit" disabled={form.formState.isSubmitting} className="w-fit">
        Hochladen
      </Button>
    </form>
  );
}

export function AddCover({ submit, act }: AddCoverProps) {
  const [mode, setMode] = useState("search");
  return (
    <Card>
      <CardTitle>Cover hinzufügen</CardTitle>
      <ToggleGroup type="single" value={mode} onValueChange={(v) => v && setMode(v)} aria-label="Art des Hinzufügens">
        <ToggleGroupItem value="search">Suchen</ToggleGroupItem>
        <ToggleGroupItem value="upload">Bild hochladen</ToggleGroupItem>
      </ToggleGroup>
      {mode === "search" ? <SearchCover act={act} /> : <UploadForm submit={submit} />}
    </Card>
  );
}
