import { describe, expect, it } from "vitest";
import { matchesQuery, pageNumbers, paginate } from "./paging.js";

const list = Array.from({ length: 50 }, (_, i) => i + 1);

describe("paginate", () => {
  it("schneidet die gewünschte Seite aus", () => {
    expect(paginate(list, 2, 20)).toEqual({ items: list.slice(20, 40), page: 2, pageSize: 20, pages: 3, total: 50 });
  });

  it("landet hinter dem Ende auf der letzten Seite und bei leerer Liste auf Seite 1", () => {
    expect(paginate(list, 99, 20).page).toBe(3);
    expect(paginate([], 3)).toMatchObject({ items: [], page: 1, pages: 1, total: 0 });
  });

  it("begrenzt die Seitengröße", () => {
    expect(paginate(list, 1, 1000).pageSize).toBe(100);
    expect(paginate(list, 1, 0).pageSize).toBe(1);
  });
});

describe("matchesQuery", () => {
  it("findet ohne Akzente und mit mehreren Wörtern in beliebigen Feldern", () => {
    expect(matchesQuery("schatzing schwarm", "Der Schwarm", "Frank Schätzing")).toBe(true);
    expect(matchesQuery("schwarm kafka", "Der Schwarm", "Frank Schätzing")).toBe(false);
    expect(matchesQuery("  ", "egal")).toBe(true);
  });
});

describe("pageNumbers", () => {
  it("zeigt Anfang, Ende und Nachbarn, Lücken als gap", () => {
    expect(pageNumbers(5, 10)).toEqual([1, "gap", 4, 5, 6, "gap", 10]);
    expect(pageNumbers(1, 3)).toEqual([1, 2, 3]);
    // Eine einzelne fehlende Seite wird gezeigt statt „…“
    expect(pageNumbers(4, 7)).toEqual([1, 2, 3, 4, 5, 6, 7]);
    expect(pageNumbers(1, 1)).toEqual([1]);
  });
});
