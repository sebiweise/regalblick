import { afterEach, describe, expect, it, vi } from "vitest";
import { HttpError, parseIsbn, searchOpenLibrary, searchThumbnail } from "./covers.js";

afterEach(() => vi.unstubAllGlobals());

/** fetch durch eine feste Antwort ersetzen und die aufgerufene URL merken. */
function stubFetch(body: unknown, status = 200) {
  const calls: string[] = [];
  vi.stubGlobal("fetch", async (url: string) => {
    calls.push(url);
    return new Response(JSON.stringify(body), { status });
  });
  return calls;
}

describe("parseIsbn", () => {
  it("erkennt ISBN-10 und ISBN-13 mit Bindestrichen und Leerzeichen", () => {
    expect(parseIsbn("978-3-446-26897-0")).toBe("9783446268970");
    expect(parseIsbn("3 446 26897 x")).toBe("344626897X");
  });

  it("hält Titel und Zahlen anderer Länge nicht für eine ISBN", () => {
    expect(parseIsbn("Der Schwarm")).toBeUndefined();
    expect(parseIsbn("1984")).toBeUndefined();
  });
});

describe("searchOpenLibrary", () => {
  it("sucht per ISBN-Parameter, wenn die Eingabe eine ISBN ist, sonst per Volltext", async () => {
    const calls = stubFetch({ docs: [] });
    await searchOpenLibrary("978-3-446-26897-0");
    await searchOpenLibrary("Frank Schätzing");
    expect(new URL(calls[0]!).searchParams.get("isbn")).toBe("9783446268970");
    expect(new URL(calls[1]!).searchParams.get("q")).toBe("Frank Schätzing");
  });

  it("liefert nur Treffer mit Cover, jedes Cover einmal, Autor:innen gekürzt", async () => {
    stubFetch({
      docs: [
        { title: "Ohne Cover" },
        { title: "Der Schwarm", author_name: ["Frank Schätzing"], cover_i: 42, first_publish_year: 2004 },
        { title: "Der Schwarm (Taschenbuch)", cover_i: 42 },
        { title: "Viele", author_name: ["A", "B", "C", "D"], cover_i: 7 },
        { cover_i: 8 },
      ],
    });
    expect((await searchOpenLibrary("Schwarm")).results).toEqual([
      { coverId: 42, title: "Der Schwarm", author: "Frank Schätzing", year: 2004 },
      { coverId: 7, title: "Viele", author: "A, B, C", year: undefined },
    ]);
  });

  it("fragt die gewünschte Seite ab und schätzt die Seitenzahl aus numFound", async () => {
    const calls = stubFetch({ numFound: 100, docs: [] });
    expect(await searchOpenLibrary("Schwarm", 3)).toEqual({ results: [], page: 3, pages: 5, total: 100 });
    expect(new URL(calls[0]!).searchParams.get("page")).toBe("3");
    expect(new URL(calls[0]!).searchParams.get("limit")).toBe("24");
  });

  it("begrenzt die Seitenzahl und lehnt Seiten dahinter ab", async () => {
    stubFetch({ numFound: 1_000_000, docs: [] });
    expect((await searchOpenLibrary("a b")).pages).toBe(40);
    await expect(searchOpenLibrary("a b", 41)).rejects.toMatchObject({ status: 400 });
  });

  it("lehnt zu kurze Suchbegriffe ab, ohne Open Library zu fragen", async () => {
    const calls = stubFetch({ docs: [] });
    await expect(searchOpenLibrary(" a ")).rejects.toBeInstanceOf(HttpError);
    expect(calls).toHaveLength(0);
  });

  it("meldet einen Fehler von Open Library als 502", async () => {
    stubFetch({}, 503);
    await expect(searchOpenLibrary("Schwarm")).rejects.toMatchObject({ status: 502 });
  });
});

describe("searchThumbnail", () => {
  it("akzeptiert nur positive ganze Cover-IDs", async () => {
    const calls = stubFetch({});
    for (const bad of ["abc", "-1", "0", "1.5", "../x"]) {
      await expect(searchThumbnail(bad)).rejects.toMatchObject({ status: 400 });
    }
    expect(calls).toHaveLength(0);
  });
});
