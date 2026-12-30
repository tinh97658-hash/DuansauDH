import { useCallback, useMemo, useState } from "react";
import { applyTableColumnFilters, extractUniqueColumnValues } from "../utils/tableColumnFilter";

/**
 * Shared React hook for Excel-style column filtering and sorting on any ResizableTable.
 * - Keeps filter/sort state strictly in memory (never writes PII to localStorage/URL).
 * - Preserves referential identity of `rows` when no filter/sort is active.
 */
export default function useTableColumnFilter(rows, { getValue } = {}) {
  const [filters, setFilters] = useState({});
  const [sort, setSort] = useState(null);

  const safeRows = Array.isArray(rows) ? rows : [];

  const filteredRows = useMemo(
    () => applyTableColumnFilters(safeRows, { filters, sort, getValue }),
    [safeRows, filters, sort, getValue],
  );

  const setColumnFilter = useCallback((columnKey, selectedSet) => {
    setFilters((prev) => {
      if (!selectedSet) {
        if (!(columnKey in prev)) return prev;
        const next = { ...prev };
        delete next[columnKey];
        return next;
      }
      return { ...prev, [columnKey]: selectedSet };
    });
  }, []);

  const clearColumnFilter = useCallback((columnKey) => {
    setFilters((prev) => {
      if (!(columnKey in prev)) return prev;
      const next = { ...prev };
      delete next[columnKey];
      return next;
    });
  }, []);

  const setColumnSort = useCallback((columnKey, direction) => {
    setSort((prev) => {
      if (!direction) {
        return prev?.key === columnKey ? null : prev;
      }
      if (prev?.key === columnKey && prev?.direction === direction) {
        return null;
      }
      return { key: columnKey, direction };
    });
  }, []);

  const clearAll = useCallback(() => {
    setFilters({});
    setSort(null);
  }, []);

  /**
   * Computes unique values for `columnKey` on demand, filtered by OTHER active columns
   * (just like Excel cascading AutoFilter).
   */
  const getColumnOptions = useCallback(
    (columnKey) => {
      const otherFilters = {};
      let hasOther = false;
      for (const [key, set] of Object.entries(filters)) {
        if (key !== columnKey && set instanceof Set) {
          otherFilters[key] = set;
          hasOther = true;
        }
      }
      const sourceRows = hasOther
        ? applyTableColumnFilters(safeRows, { filters: otherFilters, getValue })
        : safeRows;
      return extractUniqueColumnValues(sourceRows, columnKey, getValue);
    },
    [safeRows, filters, getValue],
  );

  const activeFilterKeys = useMemo(() => Object.keys(filters), [filters]);
  const hasActiveFilters = activeFilterKeys.length > 0 || Boolean(sort);

  const tableProp = useMemo(
    () => ({
      filters,
      sort,
      totalCount: safeRows.length,
      filteredCount: filteredRows.length,
      hasActiveFilters,
      getColumnOptions,
      setColumnFilter,
      clearColumnFilter,
      setColumnSort,
      clearAll,
    }),
    [
      filters,
      sort,
      safeRows.length,
      filteredRows.length,
      hasActiveFilters,
      getColumnOptions,
      setColumnFilter,
      clearColumnFilter,
      setColumnSort,
      clearAll,
    ],
  );

  return {
    rows: filteredRows,
    filters,
    sort,
    hasActiveFilters,
    clearAll,
    tableProp,
  };
}
