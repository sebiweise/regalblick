import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { App } from "@/App";
import { DialogsProvider } from "@/components/dialogs";
import "@/index.css";
import { applyColorScheme } from "@/lib/color-scheme";

// Gewählte Darstellung vor dem ersten Rendern setzen
applyColorScheme();

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <DialogsProvider>
      <App />
    </DialogsProvider>
  </StrictMode>,
);
