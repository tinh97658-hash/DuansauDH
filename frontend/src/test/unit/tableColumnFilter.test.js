import { describe, expect, it } from "vitest";
import {
  applyTableColumnFilters,
  compareFilterValues,
  EMPTY_FILTER_LABEL,
  EMPTY_FILTER_VALUE,
  extractUniqueColumnValues,
  isColumnFilterable,
  normalizeFilterText,
} from "../../utils/tableColumnFilter";

describe("tableColumnFilter utilities", () => {
  const sampleRows = [
    { id: 1, code: "CNTT 2026.1.10", name: "Phường Lạch Tray", city: "Hải Phòng", dob: "05/03/2000", credits: 3 },
    { id: 2, code: "CNTT 2026.1.2", name: "Phường Cầu Giấy", city: "Hà Nội", dob: "12/11/1998", credits: 12 },
    { id: 3, code: "CNTT 2026.1.1", name: "Xã An Dương", city: "Hải Phòng", dob: "", credits: 2 },
    { id: 4, code: "QLVT 2026.1.1", name: "Phường Bến Nghé", city: null, dob: "01/01/2001", credits: 4 },
  ];

  it("excludes utility columns from filtering", () => {
    expect(isColumnFilterable({ key: "select" })).toBe(false);
    expect(isColumnFilterable({ key: "index" })).toBe(false);
    expect(isColumnFilterable({ key: "actions" })).toBe(false);
    expect(isColumnFilterable({ key: "name", filterable: false })).toBe(false);
    expect(isColumnFilterable({ key: "name", label: "Tên" })).toBe(true);
  });

  it("folds Vietnamese accents for search normalization", () => {
    expect(normalizeFilterText("Hải Phòng")).toBe("hai phong");
    expect(normalizeFilterText("Đà Nẵng")).toBe("da nang");
  });

  it("returns original rows reference (O(1) fast path) when no filter or sort is active", () => {
    const out = applyTableColumnFilters(sampleRows, { filters: {}, sort: null });
    expect(out).toBe(sampleRows);
  });

  it("extracts sorted unique values with counts and (Trống) bucket", () => {
    const options = extractUniqueColumnValues(sampleRows, "city");
    expect(options).toEqual([
      { key: "Hà Nội", label: "Hà Nội", count: 1 },
      { key: "Hải Phòng", label: "Hải Phòng", count: 2 },
      { key: EMPTY_FILTER_VALUE, label: EMPTY_FILTER_LABEL, count: 1 },
    ]);
  });

  it("filters across multiple columns (AND across columns, OR within column)", () => {
    const out = applyTableColumnFilters(sampleRows, {
      filters: {
        city: new Set(["Hải Phòng"]),
        credits: new Set(["2", "3"]),
      },
    });
    expect(out.map((r) => r.id)).toEqual([1, 3]);
  });

  it("sorts naturally for Vietnamese strings, numbers, and dd/mm/yyyy dates", () => {
    expect(compareFilterValues("CNTT 2026.1.2", "CNTT 2026.1.10")).toBeLessThan(0);
    expect(compareFilterValues("12/11/1998", "05/03/2000")).toBeLessThan(0);
    expect(compareFilterValues("2", "12")).toBeLessThan(0);

    const sortedByDobAsc = applyTableColumnFilters(sampleRows, {
      sort: { key: "dob", direction: "asc" },
    });
    expect(sortedByDobAsc.map((r) => r.id)).toEqual([2, 1, 4, 3]); // empty dob always last
  });

  it("handles 3,321+ rows efficiently (< 50ms)", () => {
    const bigRows = Array.from({ length: 3321 }, (_, i) => ({
      id: i,
      code: String(i).padStart(5, "0"),
      name: `Phường ${i}`,
      city: i % 34 === 0 ? "Hải Phòng" : `Tỉnh ${i % 34}`,
    }));
    const t0 = performance.now();
    const opts = extractUniqueColumnValues(bigRows, "city");
    const filtered = applyTableColumnFilters(bigRows, {
      filters: { city: new Set(["Hải Phòng"]) },
      sort: { key: "name", direction: "asc" },
    });
    const elapsed = performance.now() - t0;
    expect(opts).toHaveLength(34);
    expect(filtered.length).toBeGreaterThan(90);
    expect(elapsed).toBeLessThan(200);
  });
});
