import { describe, expect, it } from "vitest";
import { bookKey, cleanTitle, parseBookieExport, parseCsv, sameAuthor, sameTitle } from "./books.js";

const HEADER = "isbn,title,contributors,list_name,is_default,list_created_at,entry_created_at";
const DATES = "True,2026-12-27 15:44:46,2026-12-27 15:44:46";

describe("bookKey", () => {
  it("rechnet ISBN-10 in ISBN-13 um und behält ASINs", () => {
    expect(bookKey("978-3-446-26897-0")).toBe("9783446268970");
    expect(bookKey("0-306-40615-2")).toBe("9780306406157");
    expect(bookKey("b0gfxnwpll")).toBe("B0GFXNWPLL");
    expect(bookKey("")).toBeUndefined();
    expect(bookKey("123")).toBeUndefined();
  });
});

describe("cleanTitle", () => {
  it("entfernt Reihe und Werbetext, aber keine echten Titelteile", () => {
    expect(cleanTitle("Sterne über Nirgendwo: Roman - Die neue Romance der Bestsellerautorin! (Nirgendwo 1)")).toBe("Sterne über Nirgendwo");
    expect(cleanTitle("The Dynasty - Diamonds in the Sky: Roman - Werbung (Dubois Dynasty 1)")).toBe("The Dynasty - Diamonds in the Sky");
    expect(cleanTitle("Der Schwarm: Roman")).toBe("Der Schwarm");
    expect(cleanTitle("Regie: Roman Polanski")).toBe("Regie: Roman Polanski");
    expect(cleanTitle("Sapiens: Eine kurze Geschichte")).toBe("Sapiens: Eine kurze Geschichte");
    expect(cleanTitle("(Ohne Namen)")).toBe("(Ohne Namen)");
  });
});

describe("Vergleich", () => {
  it("ignoriert Schreibweise, Akzente und Reihenfolge der Namen", () => {
    expect(sameTitle("Der Schwarm: Roman", "DER SCHWARM")).toBe(true);
    expect(sameTitle("Der Schwarm", "Der Schwarm 2")).toBe(false);
    expect(sameTitle("!", "?")).toBe(false);
    expect(sameAuthor("Frank Schätzing", "Schätzing, Frank")).toBe(true);
    expect(sameAuthor("Frank Schätzing", "Frank Herbert")).toBe(false);
  });
});

describe("parseCsv", () => {
  it("versteht Anführungszeichen, Kommas und Zeilenumbrüche im Feld", () => {
    expect(parseCsv('a,"b, ""c""\nd"\r\n\r\ne,')).toEqual([["a", 'b, "c"\nd'], ["e", ""]]);
  });
});

describe("parseBookieExport", () => {
  it("fasst ein Buch aus mehreren Listen zusammen und zählt die Listen", () => {
    const csv = [
      `\uFEFF${HEADER}`,
      `B0GFXNWPLL,"Erstes Buch: Roman (Reihe 1)",Autorin Eins,currently_reading,${DATES}`,
      `B0GFXNWPLL,"Erstes Buch: Roman (Reihe 1)",Autorin Eins,Lieblinge,${DATES}`,
      `,Zweites Buch,,Lieblinge,${DATES}`,
      "",
    ].join("\n");
    expect(parseBookieExport(csv)).toEqual({
      books: [
        { isbn: "B0GFXNWPLL", title: "Erstes Buch", author: "Autorin Eins", lists: ["currently_reading", "Lieblinge"] },
        { isbn: undefined, title: "Zweites Buch", author: undefined, lists: ["Lieblinge"] },
      ],
      lists: [
        { name: "currently_reading", count: 1 },
        { name: "Lieblinge", count: 2 },
      ],
    });
  });

  it("lehnt andere Dateien ab", () => {
    expect(() => parseBookieExport("name,preis\nx,1")).toThrow("kein Bibliotheks-Export");
    expect(() => parseBookieExport("")).toThrow("kein Bibliotheks-Export");
  });
});
