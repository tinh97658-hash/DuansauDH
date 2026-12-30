import { usePermissions } from "../features/accounts/usePermissions";
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import axios from "axios";
import { toast } from "react-toastify";
import "react-toastify/dist/ReactToastify.css";
import {
  Alert, Box, Button, Checkbox, Chip,
  FormControl, FormControlLabel, IconButton, MenuItem, Paper, Select, Skeleton, Stack,
  Switch, TableBody, TableCell, TableContainer, TableRow, TextField,
  Tooltip, Typography, ListSubheader,
} from "@mui/material";
import { ArrowUpTrayIcon, PencilSquareIcon, PlusIcon, TrashIcon } from "./AppIcons";
import CatalogImportDialog from "./CatalogImportDialog";
import { API_BASE_URL } from "../config/http";
import FeatureLayout from "./FeatureLayout";
import PageExportBoundary from "./PageExportBoundary";
import AppDialog from "./AppDialog";
import DateField from "./DateField";
import ConfirmDialog from "./ConfirmDialog";
import { personNameParts } from "../utils/personName";
import FilterSearchField from "./FilterSearchField";
import ResizableTable from "./ResizableTable";
import useTableColumnFilter from "../hooks/useTableColumnFilter";
import ListPagination from "./ListPagination";
import { alphabeticalOptionGroups } from "../utils/optionGroups";
import { tableReport } from "../utils/reportExport";
import InlineReportExport from "./InlineReportExport";

const buildEmptyForm = (parent, fields, sortable, activeField = "active") => {
  const form = { code: "", name: "", [activeField]: true };
  if (sortable) form.sortOrder = 0;
  if (parent) form[parent.field] = "";
  for (const f of fields) {
    if (f.type === "number") form[f.key] = f.defaultValue ?? 0;
    else if (f.type === "checkbox" || f.type === "boolean") form[f.key] = Boolean(f.defaultValue ?? false);
    else form[f.key] = f.defaultValue ?? "";
  }
  return form;
};


const compactFieldLabelSx = {
  display: "block",
  mb: "5px",
  color: "#435b72",
  fontSize: "11px",
  fontWeight: 700,
  lineHeight: "15px",
  textTransform: "uppercase",
};

const compactControlSx = {
  "& .MuiOutlinedInput-root": {
    height: 40,
    borderRadius: "4px",
    backgroundColor: "#fff",
    color: "#1c2936",
    fontSize: "13px",
    fontWeight: 500,
    "& fieldset": { borderColor: "#c5d1db" },
    "&:hover fieldset": { borderColor: "#8fa6b9" },
    "&.Mui-focused fieldset": { borderColor: "var(--primary, #00658A)", borderWidth: "1.5px" },
  },
  "& .MuiOutlinedInput-input": {
    height: "auto",
    padding: "9px 11px",
    lineHeight: "20px",
  },
  "& .MuiSelect-select": {
    minHeight: "0!important",
    padding: "9px 32px 9px 11px!important",
    lineHeight: "20px",
  },
};

const CompactField = ({ label, htmlFor, helper, error = false, children, sx }) => (
  <Box sx={{ minWidth: 0, ...sx }}>
    {label && <Typography component="label" htmlFor={htmlFor} sx={compactFieldLabelSx}>{label}</Typography>}
    {children}
    {helper && (
      <Typography sx={{ mt: "4px", color: error ? "error.main" : "#607486", fontSize: "10.5px", fontWeight: 500, lineHeight: "14px" }}>
        {helper}
      </Typography>
    )}
  </Box>
);

// MUI 5.8 Select injects role="option" into every child. Keep group headings
// presentational and skip them in MenuList keyboard focus.
const AlphabeticalHeader = ({ children }) => (
  <ListSubheader role="presentation" sx={{ color: "#173b5d", fontWeight: 700, lineHeight: "32px", bgcolor: "#f5f8fb" }}>{children}</ListSubheader>
);

const EMPTY_FIELDS = [];
const EmbeddedCatalog = ({ children, title, exportConfig }) => <PageExportBoundary title={title} config={exportConfig}>{children}</PageExportBoundary>;

const CatalogManager = ({
  title, group, desc, endpoint, itemName, nameLabel = "Tên", codeLabel = "Mã",
  sortable = true, parent = null, parentBeforeName = false, fields = EMPTY_FIELDS, editOnDoubleClick = false,
  showEditAction = true, showDeleteAction = false, showSortColumn = sortable,
  showCode = true, showIndex = true, splitPersonName = false,
  getNameParts = personNameParts,
  inlineEdit = false,
  activeField = "active",
  baseEndpoint = null,
  validate = null,
  activeSwitchAriaLabel = null,
  activeStatusLabel = null,
  showStatusBadge = true,
  showStatus = true,
  addButtonLabel = null,
  embedded = false,
  bulkImportEndpoint = null,
  bulkImportBatchSize = 300,
}) => {
  const Layout = embedded ? EmbeddedCatalog : FeatureLayout;
  const apiBase = baseEndpoint || endpoint.split("?")[0];
  const [rows, setRows] = useState([]);
  const [options, setOptions] = useState([]);
  const [fieldOptions, setFieldOptions] = useState({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const { can } = usePermissions();
  const isAdmin = can("catalog.manage");
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(0);
  const [pageSize, setPageSize] = useState(25);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [importOpen, setImportOpen] = useState(false);
  const [editingId, setEditingId] = useState(null);
  const [form, setForm] = useState(buildEmptyForm(parent, fields, sortable, activeField));
  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState(null);
  const [inlineCell, setInlineCell] = useState(null);
  const inlineRef = useRef(null);
  const [inlineSaving, setInlineSaving] = useState(false);

  const startInlineEdit = (row, key) => {
    if (!isAdmin || inlineRef.current || saving) return;
    const cell = { id: row.id, key, value: row[key] || "", original: row[key] || "", error: "" };
    inlineRef.current = cell;
    setInlineCell(cell);
  };
  const cancelInlineEdit = () => {
    if (inlineRef.current?.pending) return;
    inlineRef.current = null;
    setInlineCell(null);
  };
  const saveInlineEdit = async () => {
    const cell = inlineRef.current;
    if (!cell || cell.pending) return;
    const value = cell.value.trim();
    if (!value) {
      const next = { ...cell, error: `Vui lòng nhập ${cell.key === "code" ? codeLabel.toLowerCase() : nameLabel.toLowerCase()}.` };
      inlineRef.current = next; setInlineCell(next); return;
    }
    if (value === cell.original) { cancelInlineEdit(); return; }
    inlineRef.current = { ...cell, pending: true };
    setInlineSaving(true);
    try {
      const { data } = await axios.put(`${API_BASE_URL}${apiBase}/${cell.id}`, { [cell.key]: value }, { withCredentials: true });
      setRows((previous) => previous.map((row) => row.id === cell.id ? { ...row, [cell.key]: data?.[cell.key] ?? value } : row));
      inlineRef.current = null; setInlineCell(null);
    } catch (failure) {
      const next = { ...cell, error: failure.response?.data?.message || `Không thể lưu ${itemName}.` };
      inlineRef.current = next; setInlineCell(next);
    } finally { setInlineSaving(false); }
  };
  const renderEditableCell = (row, key, label, content) => {
    if (!inlineEdit || !isAdmin) return content;
    if (inlineCell?.id === row.id && inlineCell.key === key) return <TextField
      autoFocus fullWidth size="small" value={inlineCell.value} disabled={inlineSaving}
      inputProps={{ "aria-label": label }} error={!!inlineCell.error} helperText={inlineCell.error || ""}
      sx={{
        "& .MuiOutlinedInput-root": { borderRadius: 0, backgroundColor: "transparent", font: "inherit", color: "inherit" },
        "& .MuiOutlinedInput-notchedOutline": { border: "0 !important" },
        "& .MuiOutlinedInput-input": { padding: "0 !important", height: "auto", font: "inherit" },
        "& .MuiFormHelperText-root": { mx: 0 },
      }}
      onChange={(event) => { const next = { ...inlineRef.current, value: event.target.value, error: "" }; inlineRef.current = next; setInlineCell(next); }}
      onBlur={saveInlineEdit}
      onKeyDown={(event) => {
        if (event.key === "Enter") { event.preventDefault(); saveInlineEdit(); }
        if (event.key === "Escape") { event.preventDefault(); event.stopPropagation(); cancelInlineEdit(); }
      }}
    />;
    return <Box component="button" type="button" aria-label={`Sửa ${label.toLowerCase()} ${row.code || row.name}`}
      onDoubleClick={() => startInlineEdit(row, key)} disabled={inlineSaving}
      sx={{ display: "block", width: "100%", border: 0, p: 0, background: "transparent", color: "inherit", font: "inherit", textAlign: "left", cursor: "text" }}>
      {content}
    </Box>;
  };

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const { data } = await axios.get(`${API_BASE_URL}${endpoint}`, { withCredentials: true });
      setRows(Array.isArray(data) ? data : data.data || []);
      setError("");
    } catch (requestError) {
      setError(requestError.response?.data?.message || "Không thể tải dữ liệu danh mục");
    } finally {
      setLoading(false);
    }
  }, [endpoint]);

  useEffect(() => {
    load();
  }, [load]);


  useEffect(() => {
    if (!parent) { setOptions([]); return; }
    let mounted = true;
    axios.get(`${API_BASE_URL}${parent.endpoint}`, { withCredentials: true })
      .then(({ data }) => {
        if (!mounted) return;
        const list = Array.isArray(data) ? data : data.data || [];
        setOptions(list.map((item) => ({
          value: item.id,
          label: parent.optionLabel ? parent.optionLabel(item) : item.name,
          raw: item,
        })));
      })
      .catch(() => mounted && setOptions([]));
    return () => { mounted = false; };
  }, [parent]);

  useEffect(() => {
    const dynamicFields = fields.filter((f) => f.type === "select" && f.optionsEndpoint);
    if (dynamicFields.length === 0) { setFieldOptions({}); return; }
    let mounted = true;
    Promise.all(dynamicFields.map(async (f) => {
      try {
        const { data } = await axios.get(`${API_BASE_URL}${f.optionsEndpoint}`, { withCredentials: true });
        const list = Array.isArray(data) ? data : data.data || [];
        return [f.key, list.map((item) => (
          typeof item === "string" ? { value: item, label: item, raw: item } : { value: item.id, label: (f.optionLabel ? f.optionLabel(item) : item.name), raw: item }
        ))];
      } catch {
        return [f.key, []];
      }
    })).then((entries) => mounted && setFieldOptions(Object.fromEntries(entries)))
      .catch(() => mounted && setFieldOptions({}));
    return () => { mounted = false; };
  }, [fields]);

  const tableFields = fields.filter((f) => f.showInTable !== false);

  const filtered = useMemo(() => {
    const keyword = search.trim().toLowerCase();
    if (!keyword) return rows;
    const haystacks = (row) => [
      showCode ? row.code : "", row.name, splitPersonName ? Object.values(getNameParts(row)).join(' ') : '',
      ...tableFields.map((f) => f.searchValue ? f.searchValue(row, fieldOptions[f.key]) : row[f.key]),
      parent ? (parent.display ? parent.display(row) : row[parent.field]) : "",
    ];
    return rows.filter((row) => haystacks(row).some((v) => String(v ?? "").toLowerCase().includes(keyword)));
  }, [rows, search, parent, tableFields, showCode, fieldOptions, splitPersonName, getNameParts]);
  const getCatalogColumnValue = useCallback((row, key) => {
    if (key === "code") return row.code;
    if (key === "name") return row.name;
    if (key === "lastName") return getNameParts(row).familyAndMiddle;
    if (key === "firstName") return getNameParts(row).givenName;
    if (key === "sortOrder") return row.sortOrder;
    if (key === "status") {
      return activeStatusLabel
        ? activeStatusLabel(Boolean(row[activeField]), row)
        : row[activeField] ? "Đang hoạt động" : "Đã ẩn";
    }
    if (parent && key === `parent:${parent.field}`) {
      return parent.display ? parent.display(row) : row[parent.field];
    }
    if (key.startsWith("field:")) {
      const fk = key.slice(6);
      const f = tableFields.find((item) => item.key === fk);
      return f ? displayFieldValue(row, f, fieldOptions) : row[fk];
    }
    return row[key];
  }, [parent, tableFields, fieldOptions, getNameParts, activeField, activeStatusLabel]);

  const { rows: columnFilteredRows, tableProp: columnFilterProp } = useTableColumnFilter(filtered, {
    getValue: getCatalogColumnValue,
  });
  const currentPage = Math.min(page, Math.max(0, Math.ceil(columnFilteredRows.length / pageSize) - 1));
  const visibleRows = columnFilteredRows.slice(currentPage * pageSize, (currentPage + 1) * pageSize);

  const showActions = isAdmin && (showEditAction || showDeleteAction);
  const parentColumn = parent && { key: `parent:${parent.field}`, label: parent.columnLabel || parent.label, width: 220, minWidth: 100 };
  const columns = [
    ...(showIndex ? [{ key: "index", label: "STT", width: 60, minWidth: 50 }] : []),
    ...(showCode ? [{ key: "code", label: codeLabel, width: 150, minWidth: 80 }] : []),
    ...(parent && parentBeforeName ? [parentColumn] : []),
    ...(splitPersonName ? [
      { key: "lastName", label: "Họ đệm", width: 180, minWidth: 100 },
      { key: "firstName", label: "Tên", width: 100, minWidth: 70 },
    ] : [{ key: "name", label: nameLabel, width: 240, minWidth: 100 }]),
    ...(parent && !parentBeforeName ? [parentColumn] : []),
    ...tableFields.map(field => ({ key: `field:${field.key}`, label: field.label, align: field.align || "left", width: field.width || 180, minWidth: field.minWidth || 80 })),
    ...(showSortColumn ? [{ key: "sortOrder", label: "Thứ tự", align: "center", width: 90, minWidth: 70 }] : []),
    ...(showStatus ? [{ key: "status", label: "Trạng thái", align: "center", width: activeStatusLabel && showStatusBadge ? 200 : 110, minWidth: 100 }] : []),
    ...(showActions ? [{ key: "actions", label: "Thao tác", align: "center", width: 110, minWidth: 90 }] : []),
  ];
  const colSpan = columns.length;
  const columnStorageKey = `system-catalog-columns:${endpoint}`;

  const openAdd = () => { setEditingId(null); setForm(buildEmptyForm(parent, fields, sortable, activeField)); setDialogOpen(true); };
  const openEdit = (row) => {
    if (inlineEdit) { startInlineEdit(row, "name"); return; }
    const next = { code: row.code, name: row.name, [activeField]: Boolean(row[activeField]) };
    if (sortable) next.sortOrder = row.sortOrder ?? 0;
    if (parent) next[parent.field] = row[parent.field] || "";
    for (const f of fields) {
      if (f.type === "number") next[f.key] = row[f.key] ?? (f.defaultValue ?? 0);
      else if (f.type === "checkbox" || f.type === "boolean") next[f.key] = Boolean(row[f.key]);
      else next[f.key] = row[f.key] ?? (f.defaultValue ?? "");
    }
    setEditingId(row.id);
    setForm(next);
    setDialogOpen(true);
  };
  const closeDialog = () => { setDialogOpen(false); setSaving(false); };

  const setField = (key) => (event) => setForm((prev) => ({ ...prev, [key]: event.target.value }));
  const setParentField = (event) => setForm((prev) => ({
    ...prev,
    [parent.field]: event.target.value,
    ...(parent.resetFields || []).reduce((values, key) => ({ ...values, [key]: "" }), {}),
  }));

  const submit = async () => {
    if (typeof validate === "function") {
      const valErr = validate(form);
      if (valErr) return toast.error(valErr);
    }
    if (showCode && !form.code?.trim()) return toast.error(`Vui lòng nhập ${codeLabel.toLowerCase()}`);
    if (!form.name?.trim()) return toast.error(`Vui lòng nhập ${nameLabel.toLowerCase()}`);
    const body = { name: form.name.trim(), [activeField]: Boolean(form[activeField]) };
    if (showCode) body.code = form.code.trim();
    if (sortable) body.sortOrder = Number(form.sortOrder || 0);
    if (parent) {
      const value = form[parent.field];
      if (parent.optional) {
        body[parent.field] = value || null;
      } else {
        if (!value) return toast.error(`Vui lòng chọn ${parent.label}`);
        body[parent.field] = value;
      }
    }
    for (const f of fields) {
      const raw = form[f.key];
      if (f.type === "checkbox" || f.type === "boolean") {
        body[f.key] = Boolean(raw);
      } else if (f.type === "number") {
        const num = raw === "" || raw === null || raw === undefined ? (f.allowNull ? null : (f.defaultValue ?? 0)) : Number(raw);
        body[f.key] = num;
      } else if (f.type !== "custom") {
        const value = String(raw ?? "").trim();
        if ((f.required || (f.requiredOnCreate && !editingId)) && !value) return toast.error(`Vui lòng ${f.type === "select" ? "chọn" : "nhập"} ${f.label}`);
        if (f.type === "email" && value && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value)) return toast.error(`${f.label} không hợp lệ`);
        body[f.key] = value || null;
      }
    }
    setSaving(true);
    try {
      if (editingId) {
        await axios.put(`${API_BASE_URL}${apiBase}/${editingId}`, body, { withCredentials: true });
        toast.success(`Cập nhật ${itemName} thành công`);
      } else {
        await axios.post(`${API_BASE_URL}${apiBase}`, body, { withCredentials: true });
        toast.success(`Thêm ${itemName} thành công`);
      }
      closeDialog();
      load();
    } catch (requestError) {
      toast.error(requestError.response?.data?.message || `Không thể lưu ${itemName}`);
    } finally {
      setSaving(false);
    }
  };

  const toggleActive = async (row) => {
    if (!isAdmin) return;
    const nextVal = !row[activeField];
    try {
      await axios.put(`${API_BASE_URL}${apiBase}/${row.id}`, { [activeField]: nextVal }, { withCredentials: true });
      setRows((prev) => prev.map((item) => (item.id === row.id ? { ...item, [activeField]: nextVal } : item)));
    } catch (requestError) {
      toast.error(requestError.response?.data?.message || "Không thể cập nhật trạng thái");
    }
  };

  const confirmDelete = async () => {
    setSaving(true);
    try {
      await axios.delete(`${API_BASE_URL}${apiBase}/${deleting.id}`, { withCredentials: true });
      toast.success(`Xóa ${itemName} thành công`);
      setDeleting(null);
      load();
    } catch (requestError) {
      toast.error(requestError.response?.data?.message || `Không thể xóa ${itemName}`);
    } finally {
      setSaving(false);
    }
  };

  const renderFieldValue = (row, f) => {
    if (f.render) return f.render(row, fieldOptions[f.key]);
    if (f.display) return f.display(row, fieldOptions[f.key]);
    if (f.type === "checkbox" || f.type === "boolean") {
      return row[f.key] ? (
        <Chip size="small" label="Có" color="primary" variant="outlined" />
      ) : (
        <Chip size="small" label="Không" variant="outlined" />
      );
    }
    if (f.type === "select" && (fieldOptions[f.key] || Array.isArray(f.options))) {
      const selectOptions = fieldOptions[f.key] || f.options;
      const opt = selectOptions.find((o) => (typeof o === "object" ? o.value === row[f.key] : o === row[f.key]));
      if (opt) return typeof opt === "object" ? opt.label : opt;
    }
    if (f.type === "multiline") {
      const text = String(row[f.key] ?? "");
      return text.length > 40 ? `${text.slice(0, 40)}…` : text;
    }
    return row[f.key] ?? "-";
  };

  return (
    <Layout title={title} group={group} desc={desc} exportConfig={{ disabled: loading || !!error,
      getReport: () => tableReport(title, columns, columnFilteredRows, (row, column) => {
        if (column.key === "lastName") return getNameParts(row).familyAndMiddle;
        if (column.key === "firstName") return getNameParts(row).givenName;
        if (column.key === "status") {
          const isActive = Boolean(row[activeField]);
          return typeof activeStatusLabel === "function"
            ? activeStatusLabel(isActive, row)
            : isActive ? (activeStatusLabel || "Đang sử dụng") : "Ngừng sử dụng";
        }
        if (column.key.startsWith("parent:")) return parent.display ? parent.display(row) : row[parent.field];
        if (column.key.startsWith("field:")) {
          const field = tableFields.find(field => `field:${field.key}` === column.key);
          return field.type === "multiline" ? row[field.key] : renderFieldValue(row, field);
        }
        return row[column.key];
      }, [["Tìm kiếm", search || "Tất cả"], ["Phạm vi", `${columnFilteredRows.length} bản ghi phù hợp bộ lọc`]]) }}>
      <Paper
        variant="outlined"
        sx={{
          p: 1.5,
          mb: 1.5,
          bgcolor: "var(--surface-bg, #FFFFFF)",
          borderColor: "var(--border-light, #CBD5E1)",
          borderRadius: "var(--control-radius, 4px)",
          boxShadow: "none",
        }}
      >
        <Stack direction={{ xs: "column", sm: "row" }} spacing={1.5} useFlexGap alignItems="flex-end" sx={{ flexWrap: "wrap" }}>
          <FilterSearchField
            placeholder={showCode ? `Tìm theo ${codeLabel.toLowerCase()} hoặc ${nameLabel.toLowerCase()}...` : `Tìm theo ${nameLabel.toLowerCase()}...`}
            value={search}
            onChange={(event) => { setSearch(event.target.value); setPage(0); }}
            sx={{ minWidth: { xs: 0, sm: 240 }, maxWidth: { sm: 420 }, width: { xs: "100%", sm: "auto" }, flexGrow: 1 }}
          />
          <Box sx={{ display: "flex", alignItems: "center", gap: 1, ml: { sm: "auto" }, flexWrap: "wrap", width: { xs: "100%", sm: "auto" } }}>
            {isAdmin && (
              <>
                <Button
                  variant="outlined"
                  startIcon={<ArrowUpTrayIcon />}
                  onClick={() => setImportOpen(true)}
                  sx={{
                    height: 36,
                    px: 1.75,
                    width: { xs: "100%", sm: "auto" },
                    flexShrink: 0,
                    borderRadius: "var(--control-radius, 4px)",
                    textTransform: "none",
                    fontWeight: 600,
                    whiteSpace: "nowrap",
                  }}
                >
                  Import Excel
                </Button>
                <Button
                  variant="contained"
                  startIcon={<PlusIcon />}
                  onClick={openAdd}
                  sx={{
                    height: 36,
                    px: 2,
                    width: { xs: "100%", sm: "auto" },
                    flexShrink: 0,
                    bgcolor: "var(--primary, #00658A)",
                    borderRadius: "var(--control-radius, 4px)",
                    boxShadow: "none",
                    textTransform: "none",
                    fontWeight: 600,
                    whiteSpace: "nowrap",
                    "&:hover": { bgcolor: "var(--primary-dark, #004D6B)", boxShadow: "none" },
                  }}
                >
                  {addButtonLabel || "Thêm mới"}
                </Button>
              </>
            )}
            <InlineReportExport />
          </Box>
        </Stack>
      </Paper>

      {error && <Alert severity="error" sx={{ mb: 2 }}>{error}</Alert>}

      <TableContainer component={Paper} variant="outlined">
        <ResizableTable key={columnStorageKey} columns={columns} storageKey={columnStorageKey} aria-label={title} columnFilter={columnFilterProp}>
          <TableBody>
            {loading ? (
              Array.from({ length: 5 }).map((_, rowIndex) => (
                <TableRow key={`skeleton-${rowIndex}`} aria-busy="true">
                  {columns.map((col) => (
                    <TableCell key={col.key}><Skeleton variant="text" height={20} width={col.key === "index" ? 24 : "80%"} /></TableCell>
                  ))}
                </TableRow>
              ))
            ) : columnFilteredRows.length === 0 ? (
              <TableRow><TableCell colSpan={colSpan} align="center" sx={{ py: 4, color: "text.secondary" }}>Chưa có dữ liệu.</TableCell></TableRow>
            ) : visibleRows.map((row, index) => (
              <TableRow key={row.id} hover onDoubleClick={isAdmin && editOnDoubleClick && !inlineEdit ? () => openEdit(row) : undefined}
                sx={isAdmin && editOnDoubleClick ? { cursor: "pointer" } : undefined}>
                {showIndex && <TableCell>{currentPage * pageSize + index + 1}</TableCell>}
                {showCode && <TableCell>{renderEditableCell(row, "code", codeLabel, <Typography variant="body2" sx={{ fontFamily: "inherit" }}>{row.code}</Typography>)}</TableCell>}
                {parent && parentBeforeName && <TableCell>{parent.display ? parent.display(row) : row[parent.field]}</TableCell>}
                {splitPersonName ? <><TableCell>{getNameParts(row).familyAndMiddle}</TableCell><TableCell>{getNameParts(row).givenName}</TableCell></> : <TableCell>{renderEditableCell(row, "name", nameLabel, row.name)}</TableCell>}
                {parent && !parentBeforeName && <TableCell>{parent.display ? parent.display(row) : row[parent.field]}</TableCell>}
                {tableFields.map((f) => <TableCell key={f.key} align={f.align || "left"}>{renderFieldValue(row, f)}</TableCell>)}
                {showSortColumn && <TableCell align="center">{row.sortOrder}</TableCell>}
                {showStatus && <TableCell align="center" onDoubleClick={(event) => event.stopPropagation()}>
                  {showStatusBadge && activeStatusLabel && (
                    <Chip
                      size="small"
                      label={activeStatusLabel(Boolean(row[activeField]), row)}
                      color={row[activeField] ? "success" : "default"}
                      sx={{ mr: 1 }}
                    />
                  )}
                  <Tooltip title={row[activeField] ? "Đang hoạt động" : "Đã ẩn"}>
                    <span>
                      <Switch
                        size="small"
                        disabled={!isAdmin}
                        checked={Boolean(row[activeField])}
                        onChange={() => toggleActive(row)}
                        inputProps={{
                          "aria-label": typeof activeSwitchAriaLabel === "function"
                            ? activeSwitchAriaLabel(Boolean(row[activeField]), row)
                            : `${row[activeField] ? "Vô hiệu hóa" : "Kích hoạt"} ${itemName} ${row.code || row.name}`,
                        }}
                      />
                    </span>
                  </Tooltip>
                </TableCell>}
                {showActions && (
                  <TableCell align="center" onDoubleClick={(event) => event.stopPropagation()}>
                    {showEditAction && <Tooltip title={inlineEdit ? "" : "Sửa"}><IconButton aria-label="Sửa" size="small" color="primary" onClick={inlineEdit ? undefined : () => openEdit(row)} onDoubleClick={inlineEdit ? () => openEdit(row) : undefined}><PencilSquareIcon fontSize="small" /></IconButton></Tooltip>}
                    {showDeleteAction && <Tooltip title="Xóa"><IconButton aria-label="Xóa" size="small" color="error" onClick={() => setDeleting(row)}><TrashIcon fontSize="small" /></IconButton></Tooltip>}
                  </TableCell>
                )}
              </TableRow>
            ))}
          </TableBody>
        </ResizableTable>
      </TableContainer>
      <ListPagination count={columnFilteredRows.length} page={currentPage} pageSize={pageSize}
        pageSizeOptions={[25, 50, 100]}
        onPageChange={setPage}
        onPageSizeChange={(nextSize) => { setPageSize(nextSize); setPage(0); }} />

      <CatalogImportDialog
        open={importOpen}
        onClose={() => setImportOpen(false)}
        title={title}
        itemName={itemName}
        apiBase={apiBase}
        bulkImportEndpoint={bulkImportEndpoint}
        bulkImportBatchSize={bulkImportBatchSize}
        showCode={showCode}
        codeLabel={codeLabel}
        nameLabel={nameLabel}
        splitPersonName={splitPersonName}
        activeField={activeField}
        parent={parent}
        parentOptions={options}
        fields={fields}
        fieldOptions={fieldOptions}
        sortable={sortable}
        existingRows={rows}
        validate={validate}
        onImported={load}
      />

      <AppDialog
        open={dialogOpen}
        onClose={closeDialog}
        maxWidth="sm"
        title={editingId ? `SỬA ${itemName.toUpperCase()}` : `THÊM ${itemName.toUpperCase()} MỚI`}
        confirmText={saving ? "Đang lưu..." : "Lưu"}
        onConfirm={submit}
        saving={saving}
      >
        <Stack spacing="14px">
          <Box sx={{ p: 1.75, border: "1px solid #d7e1e8", borderRadius: "6px", backgroundColor: "#fbfcfd" }}>
            <Stack spacing="13px">
              <Box sx={{ display: "grid", gridTemplateColumns: { xs: "1fr", sm: showCode ? "minmax(0, calc(160px * var(--app-text-scale, 1))) minmax(0, 1fr)" : "1fr" }, gap: 1.5 }}>
                {showCode && <CompactField label={codeLabel.toUpperCase()} htmlFor="catalog-code">
                  <TextField id="catalog-code" value={form.code} onChange={setField("code")} inputProps={{ "aria-label": codeLabel }} fullWidth size="small" sx={compactControlSx} />
                </CompactField>}
                <CompactField label={nameLabel.toUpperCase()} htmlFor="catalog-name">
                  <TextField id="catalog-name" value={form.name} onChange={setField("name")} inputProps={{ "aria-label": nameLabel }} fullWidth size="small" sx={compactControlSx} />
                </CompactField>
              </Box>
              {parent && (
                <CompactField label={parent.label.toUpperCase()} htmlFor="catalog-parent">
                  <FormControl fullWidth size="small" sx={compactControlSx}>
                    <Select id="catalog-parent" value={form[parent.field]} inputProps={{ "aria-label": parent.label }} onChange={setParentField}>
                      {parent.optional && <MenuItem value="">(Không)</MenuItem>}
                      {options.map((opt) => <MenuItem key={opt.value} value={opt.value}>{opt.label}</MenuItem>)}
                    </Select>
                  </FormControl>
                </CompactField>
              )}
              {fields.filter((f) => f.showInForm !== false).map((f) => {
                if (f.type === "checkbox" || f.type === "boolean") {
                  return (
                    <FormControlLabel
                      key={f.key}
                      control={
                        <Checkbox
                          checked={Boolean(form[f.key])}
                          onChange={(event) => setForm((prev) => ({ ...prev, [f.key]: event.target.checked }))}
                          color="primary"
                          size="small"
                        />
                      }
                      label={<Typography sx={{ fontSize: "13px", fontWeight: 600, color: "#223548" }}>{f.label}</Typography>}
                    />
                  );
                }
                if (f.type === "date") return <CompactField key={f.key} label={f.label} htmlFor={`catalog-${f.key}`}>
                  <DateField id={`catalog-${f.key}`} value={form[f.key]} onChange={setField(f.key)} fullWidth size="small" inputProps={{ "aria-label": f.label }} sx={compactControlSx} />
                </CompactField>;
                if (f.type === "number") {
                  return (
                    <CompactField key={f.key} label={f.label.toUpperCase()} htmlFor={`catalog-${f.key}`}>
                      <TextField key={f.key} id={`catalog-${f.key}`} type="number" value={form[f.key]} onChange={setField(f.key)} fullWidth size="small"
                        inputProps={{ min: f.min ?? 0, step: f.step ?? 1, "aria-label": f.label }} sx={compactControlSx} />
                    </CompactField>
                  );
                }
                if (f.type === "multiline") {
                  return (
                    <CompactField key={f.key} label={f.label.toUpperCase()} htmlFor={`catalog-${f.key}`}>
                      <TextField key={f.key} id={`catalog-${f.key}`} value={form[f.key]} onChange={setField(f.key)} fullWidth size="small" multiline minRows={3} inputProps={{ "aria-label": f.label }}
                        sx={{
                          ...compactControlSx,
                          "& .MuiOutlinedInput-root": {
                            ...compactControlSx["& .MuiOutlinedInput-root"],
                            height: "auto",
                            minHeight: 80,
                          },
                        }} />
                    </CompactField>
                  );
                }
                if (f.type === "select" && (f.optionsEndpoint || Array.isArray(f.options))) {
                  const selectOptions = (fieldOptions[f.key] || f.options || [])
                    .filter((option) => !f.filterOption || f.filterOption(option?.raw ?? option, form));
                  const groupedOptions = f.alphabeticalGroups ? alphabeticalOptionGroups([
                    ...selectOptions.map((option) => typeof option === "object" ? option : { value: option, label: option }),
                    ...(f.allowEmpty !== false ? [{ value: "", label: "(Không có)" }] : []),
                  ]) : null;
                  return (
                    <CompactField key={f.key} label={f.label.toUpperCase()} htmlFor={`catalog-${f.key}`}
                      helper={typeof f.helper === "function" ? f.helper(form, rows.find((row) => row.id === editingId)) : f.helper}>
                      <FormControl key={f.key} fullWidth size="small" sx={compactControlSx}>
                        <Select
                          id={`catalog-${f.key}`}
                          value={form[f.key] ?? ""}
                          onChange={setField(f.key)}
                          inputProps={{ "aria-label": f.label }}
                        >
                          {groupedOptions ? groupedOptions.flatMap((group) => [
                            <AlphabeticalHeader key={`heading:${group.label}`} disabled>{group.label}</AlphabeticalHeader>,
                            ...group.items.map((option) => <MenuItem key={`option:${option.value}`} value={option.value} sx={{ pl: 3.5, fontWeight: 400 }}>{option.label}</MenuItem>),
                          ]) : [
                          f.allowEmpty !== false && <MenuItem key="empty" value=""><em>(Không có)</em></MenuItem>,
                          ...selectOptions.map((opt) => {
                            const val = typeof opt === "object" ? opt.value : opt;
                            const lbl = typeof opt === "object" ? opt.label : opt;
                            return <MenuItem key={val} value={val}>{lbl}</MenuItem>;
                          })]}
                        </Select>
                      </FormControl>
                    </CompactField>
                  );
                }
                return (
                  <CompactField key={f.key} label={f.label.toUpperCase()} htmlFor={`catalog-${f.key}`}>
                    <TextField key={f.key} id={`catalog-${f.key}`} type={f.type === "email" ? "email" : f.type === "tel" ? "tel" : "text"} value={form[f.key]} onChange={setField(f.key)} fullWidth size="small" inputProps={{ "aria-label": f.label }} sx={compactControlSx} />
                  </CompactField>
                );
              })}
              {sortable && (
                <CompactField label="THỨ TỰ HIỂN THỊ" htmlFor="catalog-sort">
                  <TextField id="catalog-sort" type="number" value={form.sortOrder} onChange={setField("sortOrder")} fullWidth size="small" inputProps={{ min: 0, "aria-label": "Thứ tự hiển thị" }} sx={compactControlSx} />
                </CompactField>
              )}
            </Stack>
          </Box>

          {showStatus && <Box sx={{ display: "flex", alignItems: "center", justifyContent: "space-between", px: 0.5 }}>
            <Typography sx={{ color: "#435b72", fontSize: "12px", fontWeight: 700, textTransform: "uppercase" }}>Trạng thái hoạt động</Typography>
            <Switch checked={Boolean(form[activeField])} onChange={(event) => setForm((prev) => ({ ...prev, [activeField]: event.target.checked }))} />
          </Box>}
        </Stack>
      </AppDialog>

      <ConfirmDialog
        open={Boolean(deleting)}
        onClose={() => setDeleting(null)}
        onConfirm={confirmDelete}
        title="XÁC NHẬN XÓA"
        confirmText="Xóa"
        severity="error"
        loading={saving}
        content={`Bạn có chắc muốn xóa ${itemName} ${deleting?.name || ""}${showCode && deleting?.code ? ` (mã ${deleting?.code})` : ""} không?`}
      />

  </Layout>
  );
};

export default CatalogManager;
