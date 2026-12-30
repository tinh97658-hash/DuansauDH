/**
 * Pure, high-performance, PII-safe Excel-style column filtering & sorting utilities.
 * - Zero persistence (no localStorage/sessionStorage/URL writes) to protect Level 4 PII.
 * - Single-pass filtering with O(1) Set lookups and hoisted Vietnamese Intl.Collator.
 */

export const EMPTY_FILTER_VALUE = "__EMPTY__";
export const EMPTY_FILTER_LABEL = "(Trống)";

const VI_COLLATOR = new Intl.Collator("vi", { numeric: true, sensitivity: "base" });
const ISO_DATE_RE = /^(\d{4})-(\d{2})-(\d{2})(?:[T\s].*)?$/;
const DMY_DATE_RE = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/;
const NUM_RE = /^-?\d+(?:[.,]\d+)?$/;

const NON_FILTERABLE_KEYS = new Set([
  "select",
  "checkbox",
  "stt",
  "index",
  "actions",
  "action",
  "thaoTac",
]);

export function isColumnFilterable(column) {
  if (!column || !column.key) return false;
  if (column.filterable === false) return false;
  if (column.padding === "checkbox") return false;
  if (NON_FILTERABLE_KEYS.has(column.key)) return false;
  return true;
}

export function normalizeFilterText(value) {
  return String(value ?? "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/g, "d")
    .replace(/Đ/g, "D")
    .toLowerCase()
    .trim();
}

export function toFilterCellValue(raw) {
  if (raw === null || raw === undefined) return { key: EMPTY_FILTER_VALUE, label: EMPTY_FILTER_LABEL };
  if (typeof raw === "boolean") {
    const label = raw ? "Có" : "Không";
    return { key: label, label };
  }
  const text = String(raw).trim();
  if (!text || text === "—" || text === "-") {
    return { key: EMPTY_FILTER_VALUE, label: EMPTY_FILTER_LABEL };
  }
  return { key: text, label: text };
}

function toSortableScalar(value) {
  if (value === EMPTY_FILTER_VALUE || value === null || value === undefined) return null;
  const text = String(value).trim();
  if (!text) return null;

  const iso = ISO_DATE_RE.exec(text);
  if (iso) {
    return { kind: "date", num: Number(`${iso[1]}${iso[2]}${iso[3]}`) };
  }
  const dmy = DMY_DATE_RE.exec(text);
  if (dmy) {
    const dd = dmy[1].padStart(2, "0");
    const mm = dmy[2].padStart(2, "0");
    return { kind: "date", num: Number(`${dmy[3]}${mm}${dd}`) };
  }
  if (NUM_RE.test(text)) {
    const num = Number(text.replace(",", "."));
    if (Number.isFinite(num)) return { kind: "number", num };
  }
  return { kind: "string", text };
}

export function compareFilterValues(a, b) {
  const sa = toSortableScalar(a);
  const sb = toSortableScalar(b);
  if (!sa && !sb) return 0;
  if (!sa) return 1; // Always push empty values to bottom
  if (!sb) return -1;
  if (sa.kind === sb.kind && (sa.kind === "date" || sa.kind === "number")) {
    return sa.num - sb.num;
  }
  return VI_COLLATOR.compare(String(a), String(b));
}

export function resolveRowColumnValue(row, columnKey, getValue) {
  const raw = typeof getValue === "function" ? getValue(row, columnKey) : row?.[columnKey];
  return toFilterCellValue(raw);
}

/**
 * Extracts sorted unique values with occurrence counts for a single column.
 * Called lazily ONLY when the user opens that column's filter popover.
 */
export function extractUniqueColumnValues(rows, columnKey, getValue) {
  if (!Array.isArray(rows) || rows.length === 0) return [];
  const counts = new Map();
  for (let i = 0; i < rows.length; i += 1) {
    const { key, label } = resolveRowColumnValue(rows[i], columnKey, getValue);
    const prev = counts.get(key);
    if (prev) {
      prev.count += 1;
    } else {
      counts.set(key, { key, label, count: 1 });
    }
  }
  return Array.from(counts.values()).sort((a, b) => compareFilterValues(a.key, b.key));
}

/**
 * Applies active column filters (AND across columns, OR within a column) and optional sort.
 * Returns the original `rows` reference when no filters or sort are active (O(1) fast path).
 */
export function applyTableColumnFilters(rows, { filters, sort, getValue } = {}) {
  if (!Array.isArray(rows) || rows.length === 0) return rows || [];

  const activeEntries = [];
  if (filters && typeof filters === "object") {
    for (const [colKey, selectedSet] of Object.entries(filters)) {
      if (selectedSet instanceof Set) {
        activeEntries.push([colKey, selectedSet]);
      }
    }
  }

  const hasSort = Boolean(sort && sort.key && (sort.direction === "asc" || sort.direction === "desc"));
  if (activeEntries.length === 0 && !hasSort) {
    return rows;
  }

  let result = rows;
  if (activeEntries.length > 0) {
    const filtered = [];
    for (let i = 0; i < rows.length; i += 1) {
      const row = rows[i];
      let keep = true;
      for (let j = 0; j < activeEntries.length; j += 1) {
        const [colKey, allowedSet] = activeEntries[j];
        const { key } = resolveRowColumnValue(row, colKey, getValue);
        if (!allowedSet.has(key)) {
          keep = false;
          break;
        }
      }
      if (keep) filtered.push(row);
    }
    result = filtered;
  } else {
    result = rows.slice();
  }

  if (hasSort && result.length > 1) {
    const dir = sort.direction === "desc" ? -1 : 1;
    const sortKey = sort.key;
    result.sort((a, b) => {
      const va = resolveRowColumnValue(a, sortKey, getValue).key;
      const vb = resolveRowColumnValue(b, sortKey, getValue).key;
      if (va === EMPTY_FILTER_VALUE && vb === EMPTY_FILTER_VALUE) return 0;
      if (va === EMPTY_FILTER_VALUE) return 1;
      if (vb === EMPTY_FILTER_VALUE) return -1;
      return compareFilterValues(va, vb) * dir;
    });
  }

  return result;
}
