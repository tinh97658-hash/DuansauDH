import React, { useDeferredValue, useEffect, useMemo, useState } from "react";
import {
  Box,
  Button,
  Checkbox,
  Chip,
  Divider,
  FormControlLabel,
  Popover,
  Stack,
  TextField,
  Typography,
} from "@mui/material";
import { normalizeFilterText } from "../utils/tableColumnFilter";

const MAX_RENDERED_OPTIONS = 200;

export const FilterFunnelIcon = ({ active = false }) => (
  <svg
    width="13"
    height="13"
    viewBox="0 0 20 20"
    fill={active ? "currentColor" : "none"}
    stroke="currentColor"
    strokeWidth="1.7"
    strokeLinecap="round"
    strokeLinejoin="round"
    aria-hidden="true"
    style={{ display: "block" }}
  >
    <path d="M3 4.5h14l-5.5 6.2v4.6l-3 1.4v-6L3 4.5z" />
  </svg>
);

export const TableColumnFilterBar = React.memo(function TableColumnFilterBar({
  columns,
  columnFilter,
}) {
  if (!columnFilter?.hasActiveFilters) return null;

  const colLabelMap = new Map((columns || []).map((c) => [c.key, c.label || c.key]));
  const filterEntries = Object.entries(columnFilter.filters || {});
  const { sort, filteredCount, totalCount } = columnFilter;

  return (
    <Box
      role="region"
      aria-label="Bộ lọc cột đang áp dụng"
      sx={{
        display: "flex",
        alignItems: "center",
        flexWrap: "wrap",
        gap: 0.75,
        px: 1.25,
        py: 0.75,
        bgcolor: "#F4F8FB",
        borderBottom: "1px solid var(--table-border-color, #D7E4EE)",
        "@media print": { display: "none" },
      }}
    >
      <Typography variant="caption" sx={{ color: "#354959", fontWeight: 700, mr: 0.5 }}>
        Đang lọc ({filteredCount}/{totalCount} dòng):
      </Typography>
      {sort ? (
        <Chip
          size="small"
          label={`Sắp xếp: ${colLabelMap.get(sort.key) || sort.key} (${sort.direction === "asc" ? "A→Z" : "Z→A"})`}
          onDelete={() => columnFilter.setColumnSort(sort.key, null)}
          sx={{
            height: 24,
            fontSize: "0.75rem",
            bgcolor: "#E6F2F7",
            color: "#0B4F6C",
            fontWeight: 600,
          }}
        />
      ) : null}
      {filterEntries.map(([key, selectedSet]) => {
        const values = Array.from(selectedSet || []);
        const preview = values.length === 0
          ? "Không chọn"
          : values.length === 1
            ? (values[0] === "__EMPTY__" ? "(Trống)" : values[0])
            : `${values.length} giá trị`;
        return (
          <Chip
            key={key}
            size="small"
            label={`${colLabelMap.get(key) || key}: ${preview}`}
            onDelete={() => columnFilter.clearColumnFilter(key)}
            sx={{
              height: 24,
              fontSize: "0.75rem",
              bgcolor: "#E6F2F7",
              color: "#0B4F6C",
              fontWeight: 600,
            }}
          />
        );
      })}
      <Button
        size="small"
        variant="text"
        onClick={columnFilter.clearAll}
        sx={{
          ml: "auto",
          minHeight: 24,
          py: 0,
          px: 1,
          fontSize: "0.75rem",
          fontWeight: 600,
          textTransform: "none",
          color: "#B42318",
        }}
      >
        Xóa tất cả lọc cột
      </Button>
    </Box>
  );
});

const ColumnFilterPopover = React.memo(function ColumnFilterPopover({
  anchorEl,
  column,
  columnFilter,
  onClose,
}) {
  const open = Boolean(anchorEl && column && columnFilter);
  const [search, setSearch] = useState("");
  const deferredSearch = useDeferredValue(search);
  const [draftSelected, setDraftSelected] = useState(null);

  const options = useMemo(() => {
    if (!open) return [];
    return columnFilter.getColumnOptions(column.key);
  }, [open, column, columnFilter]);

  useEffect(() => {
    if (!open) return;
    setSearch("");
    const existing = columnFilter.filters?.[column.key];
    if (existing instanceof Set) {
      setDraftSelected(new Set(existing));
    } else {
      setDraftSelected(new Set(options.map((opt) => opt.key)));
    }
  }, [open, column, columnFilter, options]);

  const visibleOptions = useMemo(() => {
    const kw = normalizeFilterText(deferredSearch);
    if (!kw) return options;
    return options.filter((opt) => normalizeFilterText(opt.label).includes(kw));
  }, [options, deferredSearch]);

  const displayedOptions = useMemo(
    () => visibleOptions.slice(0, MAX_RENDERED_OPTIONS),
    [visibleOptions],
  );

  if (!open || !draftSelected) return null;

  const currentSortDir = columnFilter.sort?.key === column.key ? columnFilter.sort.direction : null;
  const allVisibleSelected = visibleOptions.length > 0
    && visibleOptions.every((opt) => draftSelected.has(opt.key));
  const someVisibleSelected = !allVisibleSelected
    && visibleOptions.some((opt) => draftSelected.has(opt.key));

  const toggleAllVisible = () => {
    setDraftSelected((prev) => {
      const next = new Set(prev);
      if (allVisibleSelected) {
        for (let i = 0; i < visibleOptions.length; i += 1) {
          next.delete(visibleOptions[i].key);
        }
      } else {
        for (let i = 0; i < visibleOptions.length; i += 1) {
          next.add(visibleOptions[i].key);
        }
      }
      return next;
    });
  };

  const toggleOne = (key) => {
    setDraftSelected((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  };

  const handleApply = () => {
    const allSelected = options.length > 0 && options.every((opt) => draftSelected.has(opt.key));
    if (allSelected) {
      columnFilter.clearColumnFilter(column.key);
    } else {
      columnFilter.setColumnFilter(column.key, new Set(draftSelected));
    }
    onClose();
  };

  const handleClearColumn = () => {
    columnFilter.clearColumnFilter(column.key);
    if (currentSortDir) columnFilter.setColumnSort(column.key, null);
    onClose();
  };

  return (
    <Popover
      open={open}
      anchorEl={anchorEl}
      onClose={onClose}
      anchorOrigin={{ vertical: "bottom", horizontal: "left" }}
      transformOrigin={{ vertical: "top", horizontal: "left" }}
      PaperProps={{
        sx: {
          width: 288,
          maxWidth: "92vw",
          p: 1.25,
          borderRadius: "6px",
          border: "1px solid #CBD5E1",
          boxShadow: "0 10px 28px rgba(15, 23, 42, 0.14)",
        },
      }}
    >
      <Stack spacing={1}>
        <Typography variant="caption" sx={{ fontWeight: 700, color: "#0B3B60", fontSize: "0.78rem" }}>
          Lọc cột: {column.label}
        </Typography>

        <Stack direction="row" spacing={0.75}>
          <Button
            size="small"
            fullWidth
            variant={currentSortDir === "asc" ? "contained" : "outlined"}
            onClick={() => columnFilter.setColumnSort(column.key, "asc")}
            sx={{
              textTransform: "none",
              fontSize: "0.75rem",
              py: 0.4,
              ...(currentSortDir === "asc"
                ? { bgcolor: "var(--primary, #00658A)", "&:hover": { bgcolor: "var(--primary-dark, #004D6B)" } }
                : {}),
            }}
          >
            Sắp xếp A → Z
          </Button>
          <Button
            size="small"
            fullWidth
            variant={currentSortDir === "desc" ? "contained" : "outlined"}
            onClick={() => columnFilter.setColumnSort(column.key, "desc")}
            sx={{
              textTransform: "none",
              fontSize: "0.75rem",
              py: 0.4,
              ...(currentSortDir === "desc"
                ? { bgcolor: "var(--primary, #00658A)", "&:hover": { bgcolor: "var(--primary-dark, #004D6B)" } }
                : {}),
            }}
          >
            Sắp xếp Z → A
          </Button>
        </Stack>

        <TextField
          size="small"
          fullWidth
          autoFocus
          placeholder="Tìm giá trị trong cột..."
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              handleApply();
            }
          }}
          inputProps={{ "aria-label": `Tìm giá trị trong cột ${column.label}` }}
          sx={{
            "& .MuiInputBase-input": { py: 0.65, fontSize: "0.8rem" },
          }}
        />

        <Box sx={{ border: "1px solid #E2E8F0", borderRadius: "4px", bgcolor: "#FAFBFD" }}>
          <Box sx={{ px: 1, py: 0.25, borderBottom: "1px solid #E2E8F0", bgcolor: "#F1F5F9" }}>
            <FormControlLabel
              sx={{ m: 0, width: "100%" }}
              control={
                <Checkbox
                  size="small"
                  checked={allVisibleSelected}
                  indeterminate={someVisibleSelected}
                  onChange={toggleAllVisible}
                  sx={{ p: 0.5 }}
                />
              }
              label={
                <Typography variant="caption" sx={{ fontWeight: 700, color: "#1E293B" }}>
                  {deferredSearch.trim()
                    ? `Chọn tất cả kết quả (${visibleOptions.length})`
                    : `Chọn tất cả (${options.length})`}
                </Typography>
              }
            />
          </Box>

          <Box sx={{ maxHeight: 220, overflowY: "auto", px: 1, py: 0.5 }}>
            {displayedOptions.length === 0 ? (
              <Typography variant="caption" sx={{ color: "#64748B", display: "block", py: 1.5, textAlign: "center" }}>
                Không có giá trị phù hợp.
              </Typography>
            ) : (
              displayedOptions.map((opt) => (
                <FormControlLabel
                  key={opt.key}
                  sx={{
                    m: 0,
                    display: "flex",
                    alignItems: "center",
                    width: "100%",
                    "&:hover": { bgcolor: "#EEF5FA" },
                    borderRadius: "3px",
                  }}
                  control={
                    <Checkbox
                      size="small"
                      checked={draftSelected.has(opt.key)}
                      onChange={() => toggleOne(opt.key)}
                      sx={{ p: 0.4 }}
                    />
                  }
                  label={
                    <Box sx={{ display: "flex", justifyContent: "space-between", alignItems: "center", width: "100%", gap: 1, minWidth: 0 }}>
                      <Typography
                        variant="caption"
                        noWrap
                        title={opt.label}
                        sx={{ color: "#1E293B", fontSize: "0.78rem", maxWidth: 180 }}
                      >
                        {opt.label}
                      </Typography>
                      <Typography variant="caption" sx={{ color: "#64748B", fontSize: "0.72rem", flexShrink: 0 }}>
                        ({opt.count})
                      </Typography>
                    </Box>
                  }
                />
              ))
            )}
            {visibleOptions.length > MAX_RENDERED_OPTIONS ? (
              <Typography variant="caption" sx={{ color: "#64748B", display: "block", pt: 0.5, textAlign: "center" }}>
                Đang hiển thị {MAX_RENDERED_OPTIONS}/{visibleOptions.length} giá trị — gõ từ khóa để thu hẹp.
              </Typography>
            ) : null}
          </Box>
        </Box>

        <Divider />

        <Stack direction="row" justifyContent="space-between" spacing={1}>
          <Button
            size="small"
            color="inherit"
            onClick={handleClearColumn}
            sx={{ textTransform: "none", fontSize: "0.78rem", color: "#475569" }}
          >
            Xóa lọc cột
          </Button>
          <Stack direction="row" spacing={0.75}>
            <Button size="small" variant="outlined" onClick={onClose} sx={{ textTransform: "none", fontSize: "0.78rem" }}>
              Hủy
            </Button>
            <Button
              size="small"
              variant="contained"
              onClick={handleApply}
              sx={{
                textTransform: "none",
                fontSize: "0.78rem",
                bgcolor: "var(--primary, #00658A)",
                "&:hover": { bgcolor: "var(--primary-dark, #004D6B)" },
              }}
            >
              Áp dụng
            </Button>
          </Stack>
        </Stack>
      </Stack>
    </Popover>
  );
});

export default ColumnFilterPopover;
