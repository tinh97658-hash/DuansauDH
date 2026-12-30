import React, { useEffect, useRef, useState } from "react";
import { Box, IconButton, Table, TableCell, TableHead, TableRow } from "@mui/material";
import { useAppearanceSettings } from "../context/AppearanceSettings";
import FloatingTableScrollbar from './FloatingTableScrollbar';
import ColumnFilterPopover, { FilterFunnelIcon, TableColumnFilterBar } from "./ColumnFilterPopover";
import { isColumnFilterable } from "../utils/tableColumnFilter";

export default function ResizableTable({ columns, storageKey, children, freezeThrough, className, "aria-label": ariaLabel, sx = {}, columnFilter = null }) {
  const [filterAnchor, setFilterAnchor] = useState(null);
  const [filterColumn, setFilterColumn] = useState(null);
  const textScale = (useAppearanceSettings()?.fontSize || 100) / 100;
  const [widths, setWidths] = useState(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(storageKey) || "{}");
      return saved && typeof saved === "object" ? saved : {};
    } catch { return {}; }
  });
  const drag = useRef(null);
  const wrapperRef = useRef(null);
  const tableRef = useRef(null);
  const [availableWidth, setAvailableWidth] = useState(0);
  const [preview, setPreview] = useState(null);
  const baseWidthOf = (column) => textScale * Math.max(column.minWidth || 60, Math.min(1000,
    Number.isFinite(widths[column.key]) ? widths[column.key] : column.width || column.minWidth || 120));
  const baseWidth = columns.reduce((sum, column) => sum + baseWidthOf(column), 0);
  const stretchableColumns = columns.filter(column => column.stretch !== false);
  const flexibleColumns = stretchableColumns.filter(column => !Number.isFinite(widths[column.key]));
  const stretchKeys = new Set((flexibleColumns.length ? flexibleColumns : stretchableColumns).map(column => column.key));
  const extraWidth = Math.max(0, availableWidth - baseWidth) / (stretchKeys.size || 1);
  const printExtraWidth = Math.max(0, availableWidth - baseWidth / textScale) / (stretchKeys.size || 1);
  const widthOf = column => baseWidthOf(column) + (stretchKeys.has(column.key) ? extraWidth : 0);
  const setWidth = (column, width) => setWidths((previous) => ({
    ...previous, [column.key]: Math.max(column.minWidth || 60, Math.min(1000, width / textScale)),
  }));
  const frozenIndex = columns.findIndex((column) => column.key === freezeThrough);
  const frozenStyles = {};
  let frozenLeft = 0;
  for (let index = 0; index <= frozenIndex; index += 1) {
    const cell = `:nth-of-type(${index + 1}):not([colspan])`;
    frozenStyles[`& > thead > tr > th${cell}`] = {
      position: "sticky", left: frozenLeft, zIndex: 4, bgcolor: "var(--table-header-bg, #EDF4FA)",
      ...(index === frozenIndex ? { borderRight: "1px solid var(--table-border-color, #D7E4EE)", boxShadow: "none" } : {}),
    };
    frozenStyles[`& > tbody > tr > td${cell}`] = {
      position: "sticky", left: frozenLeft, zIndex: 2, bgcolor: "var(--surface-bg, #fff)",
      ...(index === frozenIndex ? { borderRight: "1px solid var(--table-border-color, #D7E4EE)", boxShadow: "none" } : {}),
    };
    frozenStyles[`& > tbody > tr:hover > td${cell}`] = { bgcolor: "var(--table-hover-bg, #F5FAFE)" };
    frozenStyles[`& > tbody > tr.Mui-selected > td${cell}`] = { bgcolor: "#EDF4FA" };
    frozenLeft += widthOf(columns[index]);
  }
  const stopDrag = () => { drag.current = null; setPreview(null); };
  const autoFit = (column, index) => {
    const measure = document.createElement("span");
    Object.assign(measure.style, { position: "fixed", visibility: "hidden", whiteSpace: "pre", width: "max-content" });
    document.body.appendChild(measure);
    let width = column.minWidth || 60;
    try {
      for (const row of tableRef.current.rows) {
        const cell = row.cells[index];
        if (!cell || cell.colSpan !== 1) continue;
        const style = window.getComputedStyle(cell);
        measure.style.font = style.font;
        measure.textContent = cell.textContent.trim();
        const contentWidth = measure.textContent ? measure.getBoundingClientRect().width : cell.scrollWidth;
        width = Math.max(width, contentWidth + (parseFloat(style.paddingLeft) || 0) + (parseFloat(style.paddingRight) || 0) + 16);
      }
    } finally { measure.remove(); }
    setWidth(column, Math.ceil(width));
  };

  useEffect(() => {
    try { localStorage.setItem(storageKey, JSON.stringify(widths)); } catch { /* Storage may be disabled. */ }
  }, [storageKey, widths]);

  useEffect(() => {
    const container = wrapperRef.current?.parentElement;
    if (!container) return undefined;
    const measure = () => {
      const style = window.getComputedStyle(container);
      setAvailableWidth(Math.max(0, container.clientWidth - (parseFloat(style.paddingLeft) || 0) - (parseFloat(style.paddingRight) || 0)));
    };
    measure();
    if (typeof ResizeObserver !== "undefined") {
      const observer = new ResizeObserver(measure);
      observer.observe(container);
      return () => observer.disconnect();
    }
    window.addEventListener("resize", measure);
    return () => window.removeEventListener("resize", measure);
  }, []);

  return <Box ref={wrapperRef} sx={{ position: "relative", width: "100%", minWidth: baseWidth, "@media print": { minWidth: baseWidth / textScale } }}>
    <TableColumnFilterBar columns={columns} columnFilter={columnFilter} />
    <Table ref={tableRef} size="small" stickyHeader className={className} aria-label={ariaLabel} sx={{
    tableLayout: "fixed", width: columns.reduce((sum, column) => sum + widthOf(column), 0),
    // Collapsed borders leave seams when cells stick at different scroll offsets.
    ...(frozenIndex >= 0 ? { borderCollapse: "separate", borderSpacing: 0 } : {}),
    "& td, & th": { whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" },
    "& td .MuiTypography-root": { whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" },
    ...frozenStyles,
    ...sx,
    "@media print": {
      width: Math.max(availableWidth, baseWidth / textScale),
      "& col": { width: "var(--app-column-print-width) !important" },
      "& th, & td": { position: "static", left: "auto", boxShadow: "none" },
    },
  }}>
    <colgroup>{columns.map((column) => <col key={column.key} className={column.className} style={{
      width: widthOf(column),
      "--app-column-print-width": `${baseWidthOf(column) / textScale + (stretchKeys.has(column.key) ? printExtraWidth : 0)}px`,
    }} />)}</colgroup>
    <TableHead><TableRow>
      {columns.map((column, index) => {
        const showFilter = Boolean(columnFilter && isColumnFilterable(column));
        const isFiltered = showFilter && Boolean(columnFilter.filters?.[column.key]);
        const sortDir = showFilter && columnFilter.sort?.key === column.key ? columnFilter.sort.direction : null;
        const isActive = isFiltered || Boolean(sortDir);
        return <TableCell key={column.key} align={column.align || "left"} padding={column.padding || "normal"}>
          {showFilter ? (
            <Box sx={{
              display: "inline-flex",
              alignItems: "center",
              justifyContent: column.align === "right" ? "flex-end" : column.align === "center" ? "center" : "space-between",
              gap: 0.5,
              width: "100%",
              pr: 0.75,
              minWidth: 0,
            }}>
              <Box component="span" sx={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", minWidth: 0 }}>
                {column.header ?? column.label}
              </Box>
              <IconButton
                size="small"
                aria-label={`Lọc cột ${column.label}`}
                aria-haspopup="dialog"
                aria-expanded={Boolean(filterAnchor && filterColumn?.key === column.key)}
                title={isActive ? `Đang lọc/sắp xếp cột ${column.label}` : `Lọc / sắp xếp cột ${column.label}`}
                onClick={(event) => {
                  event.stopPropagation();
                  setFilterAnchor(event.currentTarget);
                  setFilterColumn(column);
                }}
                sx={{
                  p: 0.25,
                  ml: column.align === "left" || !column.align ? "auto" : 0,
                  flexShrink: 0,
                  borderRadius: "4px",
                  color: isActive ? "#00658A" : "#64748B",
                  bgcolor: isActive ? "#DCEEF6" : "transparent",
                  opacity: isActive ? 1 : 0.7,
                  "&:hover": { opacity: 1, bgcolor: "#E2EEF5", color: "#00658A" },
                  "@media print": { display: "none" },
                }}
              >
                <FilterFunnelIcon active={isActive} />
              </IconButton>
            </Box>
          ) : (column.header ?? column.label)}
        <Box
          role="slider" aria-orientation="horizontal" tabIndex={0}
          aria-label={`Độ rộng cột ${column.label}`}
          aria-valuemin={(column.minWidth || 60) * textScale} aria-valuemax={1000 * textScale} aria-valuenow={widthOf(column)}
          title="Kéo mép cột để đổi độ rộng; nháy đúp để vừa nội dung"
          onPointerDown={(event) => {
            if (event.button !== 0) return;
            event.preventDefault();
            const left = columns.slice(0, index).reduce((sum, item) => sum + widthOf(item), 0);
            drag.current = { key: column.key, x: event.clientX, width: widthOf(column), pending: widthOf(column), left };
            setPreview({ left: left + widthOf(column), width: widthOf(column) });
            event.currentTarget.setPointerCapture(event.pointerId);
          }}
          onPointerMove={(event) => {
            if (drag.current?.key === column.key) {
              const pending = Math.max((column.minWidth || 60) * textScale, Math.min(1000 * textScale, drag.current.width + event.clientX - drag.current.x));
              drag.current.pending = pending;
              setPreview({ left: drag.current.left + pending, width: pending });
            }
          }}
          onPointerUp={() => {
            if (drag.current?.key === column.key) setWidth(column, drag.current.pending);
            stopDrag();
          }}
          onPointerCancel={stopDrag}
          onLostPointerCapture={stopDrag}
          onDoubleClick={() => autoFit(column, index)}
          onKeyDown={(event) => {
            if (event.key === "ArrowLeft" || event.key === "ArrowRight") {
              event.preventDefault();
              setWidth(column, widthOf(column) + (event.key === "ArrowRight" ? 10 : -10));
            }
          }}
          sx={{
            position: "absolute", top: 0, right: 0, bottom: 0, width: 9,
            cursor: "col-resize", touchAction: "none", userSelect: "none",
            "&::after": { content: '""', position: "absolute", top: 0, bottom: 0, right: 0, width: 2, bgcolor: "#00658A", opacity: 0 },
            "&:hover::after, &:focus-visible::after": { opacity: 1 },
            "&:focus-visible": { outline: "none" },
          }}
        />
      </TableCell>;
      })}
    </TableRow></TableHead>
    {children}
  </Table>
    {columnFilter ? (
      <ColumnFilterPopover
        anchorEl={filterAnchor}
        column={filterColumn}
        columnFilter={columnFilter}
        onClose={() => {
          setFilterAnchor(null);
          setFilterColumn(null);
        }}
      />
    ) : null}
    {preview && <Box aria-hidden="true" sx={{
      position: "absolute", top: 0, bottom: 0, left: preview.left - 1,
      borderLeft: "1px dashed #00658A", zIndex: 5, pointerEvents: "none",
    }}><Box sx={{
      position: "absolute", top: 2, right: 5, px: 0.75, py: 0.25,
      bgcolor: "#173E75", color: "white", borderRadius: "3px", fontSize: 11, whiteSpace: "nowrap",
    }}>{Math.round(preview.width)} px</Box></Box>}
    <FloatingTableScrollbar wrapperRef={wrapperRef} tableRef={tableRef} label={ariaLabel}/>
  </Box>;
}
