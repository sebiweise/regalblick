import { describe, expect, it } from "vitest";
import { displayPatchBody, firstIssue, groupPatchBody, isbnBody, moveBody, openLibraryBody, searchQuery } from "./schemas.js";

const message = (result: { success: boolean; error?: Parameters<typeof firstIssue>[0] }) =>
  result.success ? undefined : firstIssue(result.error!);

describe("schemas", () => {
  it("normalisiert die ISBN und meldet ungültige verständlich", () => {
    expect(isbnBody.parse({ isbn: "978-3-446-26897-0" }).isbn).toBe("9783446268970");
    expect(message(isbnBody.safeParse({ isbn: "123" }))).toBe("Ungültige ISBN (10 oder 13 Stellen).");
    expect(message(isbnBody.safeParse({}))).toBe("ISBN fehlt.");
  });

  it("prüft das Intervall als ganze Minuten zwischen 1 und einer Woche", () => {
    expect(groupPatchBody.parse({ intervalMinutes: "15" }).intervalMinutes).toBe(15);
    expect(message(groupPatchBody.safeParse({ intervalMinutes: 0 }))).toBe("Mindestens 1 Minute.");
    expect(message(groupPatchBody.safeParse({ intervalMinutes: 1.5 }))).toBe("Nur ganze Minuten.");
    expect(groupPatchBody.safeParse({ intervalMinutes: 20000 }).success).toBe(false);
  });

  it("nimmt Schalter nur als echte Wahrheitswerte", () => {
    // Früher wurde "false" zu true
    expect(groupPatchBody.safeParse({ paused: "false" }).success).toBe(false);
    expect(groupPatchBody.parse({ paused: false, coverIds: null })).toEqual({ paused: false, coverIds: null });
  });

  it("kürzt Leerzeichen und begrenzt Namen", () => {
    expect(groupPatchBody.parse({ name: "  Flur  " }).name).toBe("Flur");
    expect(message(groupPatchBody.safeParse({ name: "x".repeat(61) }))).toBe("Name: höchstens 60 Zeichen.");
  });

  it("prüft Drehung und Größe eines Displays", () => {
    expect(displayPatchBody.parse({ rotation: "90" }).rotation).toBe(90);
    expect(displayPatchBody.parse({ rotation: "device" }).rotation).toBe("device");
    expect(displayPatchBody.safeParse({ rotation: 45 }).success).toBe(false);
    expect(message(displayPatchBody.safeParse({ width: 800 }))).toBe("Breite und Höhe nur zusammen angeben.");
    expect(displayPatchBody.parse({ width: null, height: null })).toEqual({ width: null, height: null });
  });

  it("prüft Suchbegriff, Richtung und Cover-ID", () => {
    expect(message(searchQuery.safeParse({ q: " a " }))).toBe("Bitte mindestens zwei Zeichen eingeben.");
    expect(moveBody.safeParse({ direction: "sideways" }).success).toBe(false);
    expect(openLibraryBody.safeParse({ coverId: "../1" }).success).toBe(false);
    expect(openLibraryBody.parse({ coverId: "42", title: " Der Schwarm " })).toEqual({ coverId: 42, title: "Der Schwarm" });
  });

  it("stellt knappen Standardmeldungen den Feldnamen voran", () => {
    expect(message(groupPatchBody.safeParse({ coverIds: "alle" }))).toMatch(/^coverIds: /);
  });
});
