import type * as React from "react";
import { Toaster as Sonner, type ToasterProps } from "sonner";

// Meldungen unten in der Mitte; sonner kündigt sie Screenreadern über eine Live-Region an.
function Toaster(props: ToasterProps) {
  return (
    <Sonner
      position="bottom-center"
      className="toaster group"
      style={
        {
          "--normal-bg": "var(--foreground)",
          "--normal-text": "var(--background)",
          "--normal-border": "var(--foreground)",
        } as React.CSSProperties
      }
      {...props}
    />
  );
}

export { Toaster };
