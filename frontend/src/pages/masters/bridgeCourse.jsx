import DateField from "../../components/DateField";
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import axios from "axios";
import { toast } from "react-toastify";
import "react-toastify/dist/ReactToastify.css";
import {
  Alert, Box, Button, Chip, CircularProgress,
  FormControl, IconButton, MenuItem, Paper, Select, Stack, TableBody,
  TableCell, TableContainer, TableRow, TextField, Tooltip, Typography,
} from "@mui/material";
import { ArrowUpTrayIcon, PencilSquareIcon, PlusIcon, TrashIcon } from "../../components/AppIcons";
import BridgeCourseImportDialog from "../../features/masters/BridgeCourseImportDialog";
import FeatureLayout from "../../components/FeatureLayout";
import InlineReportExport from "../../components/InlineReportExport";
import { tableReport } from "../../utils/reportExport";
import { usePermissions } from "../../features/accounts/usePermissions";
import FilterSearchField from "../../components/FilterSearchField";
import FilterSelectField from "../../components/FilterSelectField";
import AppDialog from "../../components/AppDialog";
import ConfirmDialog from "../../components/ConfirmDialog";
import ResizableTable from "../../components/ResizableTable";
import useTableColumnFilter from "../../hooks/useTableColumnFilter";
import ListPagination from "../../components/ListPagination";
import { API_BASE_URL } from "../../config/http";
import { disciplineOptionLabel, disciplinesFromMajors, majorsForDiscipline } from "../../utils/disciplineScope";
import { personNameParts } from "../../utils/personName";

const now = new Date().getFullYear();
const YEARS = Array.from({ length: 8 }, (_, i) => String(now - 5 + i));
const STATES = {
  assigned: ["Đã phân công", "default"], studying: ["Đang học", "info"],
  completed: ["Đã hoàn thành", "success"], exempt: ["Được miễn", "secondary"],
};
const RESULTS = {
  pending: ["Chưa có kết quả", "default"], passed: ["Đạt", "success"],
  failed: ["Không đạt", "error"], exempt: ["Miễn học", "secondary"],
};
const blank = (year) => ({ admissionRecordId: "", subjectId: "", academicYear: year, status: "assigned", score: "", decisionNo: "", completedAt: "", note: "" });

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

export default function BridgeCourse() {
  const { can } = usePermissions();
  const admin = can("masters.manage");
  const [rows, setRows] = useState([]), [subjects, setSubjects] = useState([]), [majors, setMajors] = useState([]), [candidates, setCandidates] = useState([]);
  const [summary, setSummary] = useState({}), [year, setYear] = useState(String(now)), [status, setStatus] = useState("ALL"), [major, setMajor] = useState("ALL"), [search, setSearch] = useState("");
  const [disciplineId, setDisciplineId] = useState("");
  const [page, setPage] = useState(0);
  const [pageSize, setPageSize] = useState(25);
  const [loading, setLoading] = useState(true), [error, setError] = useState("");
  const listRequestVersion = useRef(0);
  const [open, setOpen] = useState(false), [importOpen, setImportOpen] = useState(false), [editing, setEditing] = useState(null), [form, setForm] = useState(blank(String(now))), [saving, setSaving] = useState(false), [deleting, setDeleting] = useState(null);

  useEffect(() => {
    Promise.all([
      axios.get(`${API_BASE_URL}/system/bridge-knowledge`), axios.get(`${API_BASE_URL}/system/majors?program=masters`),
    ]).then(([s, m]) => {
      setSubjects((Array.isArray(s.data) ? s.data : s.data?.data || []).filter((x) => x.active !== false));
      setMajors((Array.isArray(m.data) ? m.data : m.data?.data || []).filter((x) => x.active !== false));
    }).catch(() => setError("Không thể tải danh mục học bổ sung kiến thức."));
  }, []);

  const load = useCallback(async () => {
    const requestVersion = ++listRequestVersion.current;
    setLoading(true);
    try {
      const p = new URLSearchParams({ academicYear: year });
      if (status !== "ALL") p.set("status", status); if (major !== "ALL") p.set("majorId", major);
      const { data } = await axios.get(`${API_BASE_URL}/masters/bridge-course?${p}`);
      if (requestVersion !== listRequestVersion.current) return;
      setRows(data.items || []); setSummary(data.summary || {}); setError("");
    } catch (e) { if (requestVersion === listRequestVersion.current) setError(e.response?.data?.message || "Không thể tải danh sách học bổ sung kiến thức."); }
    finally { if (requestVersion === listRequestVersion.current) setLoading(false); }
  }, [year, status, major]);
  useEffect(() => { load(); return () => { listRequestVersion.current += 1; }; }, [load]);
  const disciplines = useMemo(() => disciplinesFromMajors(majors), [majors]);
  const visibleMajors = useMemo(() => majorsForDiscipline(majors, disciplineId), [majors, disciplineId]);

  const columns = useMemo(() => [
    { key: "code", label: "Mã HV", width: 120, minWidth: 90 },
    { key: "familyMiddle", label: "Họ đệm", width: 140, minWidth: 100 },
    { key: "givenName", label: "Tên", width: 110, minWidth: 80 },
    { key: "major", label: "Chuyên ngành", width: 200, minWidth: 140 },
    { key: "subject", label: "Học phần bổ sung", width: 240, minWidth: 160 },
    { key: "credits", label: "TC", width: 60, minWidth: 50, align: "center" },
    { key: "year", label: "Thời gian", width: 100, minWidth: 80 },
    { key: "status", label: "Trạng thái", width: 130, minWidth: 100 },
    { key: "score", label: "Điểm", width: 70, minWidth: 60, align: "center" },
    { key: "result", label: "Kết quả", width: 140, minWidth: 100 },
    ...(admin ? [{ key: "actions", label: "Thao tác", width: 110, minWidth: 90, align: "center" }] : []),
  ], [admin]);

  const visible = useMemo(() => {
    const key = search.trim().toLocaleLowerCase("vi");
    const allowedMajorIds = new Set(visibleMajors.map((item) => item.id));
    return rows.filter((r) => {
      const recordMajorId = r.admissionRecord?.majorId || r.admissionRecord?.major?.id;
      if (disciplineId && !allowedMajorIds.has(recordMajorId)) return false;
      return !key || [r.admissionRecord?.code, r.admissionRecord?.fullName, r.subject?.code, r.subject?.name]
        .some((v) => String(v || "").toLocaleLowerCase("vi").includes(key));
    });
  }, [disciplineId, rows, search, visibleMajors]);
  const getBridgeColumnValue = useCallback((row, key) => ({
    code: row.admissionRecord?.code,
    familyMiddle: personNameParts(row.admissionRecord).familyAndMiddle,
    givenName: personNameParts(row.admissionRecord).givenName,
    major: row.admissionRecord?.major?.name || row.admissionRecord?.majorName,
    subject: `${row.subject?.code || ""} - ${row.subject?.name || ""}`,
    credits: row.subject?.credits,
    year: row.academicYear,
    status: (STATES[row.status] || STATES.assigned)[0],
    score: row.score,
    result: (RESULTS[row.result] || RESULTS.pending)[0],
  })[key], []);
  const { rows: columnFilteredVisible, tableProp: bridgeColumnFilter } = useTableColumnFilter(visible, {
    getValue: getBridgeColumnValue,
  });
  useEffect(() => { setPage(0); }, [year, status, disciplineId, major, search]);
  const currentPage = Math.min(page, Math.max(0, Math.ceil(columnFilteredVisible.length / pageSize) - 1));
  const pagedVisible = useMemo(
    () => columnFilteredVisible.slice(currentPage * pageSize, (currentPage + 1) * pageSize),
    [columnFilteredVisible, currentPage, pageSize],
  );

  const create = async () => {
    try {
      const p = new URLSearchParams(); if (major !== "ALL") p.set("majorId", major);
      const { data } = await axios.get(`${API_BASE_URL}/masters/bridge-course/candidates?${p}`);
      const allRows = Array.isArray(data) ? data : [];
      const allowedMajorIds = new Set(visibleMajors.map((item) => item.id));
      setCandidates(disciplineId && major === "ALL"
        ? allRows.filter((candidate) => allowedMajorIds.has(candidate.majorId || candidate.major?.id))
        : allRows);
    } catch { setCandidates([]); }
    setEditing(null); setForm(blank(year)); setOpen(true);
  };
  const edit = (r) => {
    setEditing(r.id); setForm({ admissionRecordId: r.admissionRecordId, subjectId: r.subjectId, academicYear: r.academicYear, status: r.status, score: r.score ?? "", decisionNo: r.decisionNo || "", completedAt: r.completedAt || "", note: r.note || "" }); setOpen(true);
  };
  const save = async () => {
    if (!editing && !form.admissionRecordId) return toast.error("Vui lòng chọn học viên.");
    if (!form.subjectId) return toast.error("Vui lòng chọn học phần.");
    if (form.status === "completed" && form.score === "") return toast.error("Vui lòng nhập điểm hoàn thành.");
    setSaving(true);
    const payload = { ...form, score: form.score === "" ? null : Number(form.score), decisionNo: form.decisionNo || null, completedAt: form.completedAt || null, note: form.note || null };
    if (editing) delete payload.admissionRecordId;
    try {
      if (editing) await axios.put(`${API_BASE_URL}/masters/bridge-course/${editing}`, payload); else await axios.post(`${API_BASE_URL}/masters/bridge-course`, payload);
      toast.success(editing ? "Đã cập nhật kết quả học bổ sung." : "Đã đăng ký học phần bổ sung."); setOpen(false); load();
    } catch (e) { toast.error(e.response?.data?.message || "Không thể lưu đăng ký."); }
    finally { setSaving(false); }
  };
  const remove = async () => {
    setSaving(true);
    try { await axios.delete(`${API_BASE_URL}/masters/bridge-course/${deleting.id}`); toast.success("Đã xóa đăng ký."); setDeleting(null); load(); }
    catch (e) { toast.error(e.response?.data?.message || "Không thể xóa đăng ký."); }
    finally { setSaving(false); }
  };

  return <FeatureLayout title="Học bổ sung kiến thức" group="Thủ tục đầu vào" desc="Đăng ký, theo dõi tiến độ và kết quả học phần bổ sung kiến thức của học viên Thạc sĩ."
    exportConfig={{ placement: "inline", disabled: loading, getReport: () => tableReport("Học bổ sung kiến thức", columns, columnFilteredVisible, (row, column) => ({
      code: row.admissionRecord?.code, familyMiddle: personNameParts(row.admissionRecord).familyAndMiddle,
      givenName: personNameParts(row.admissionRecord).givenName, major: row.admissionRecord?.major?.name || row.admissionRecord?.majorName,
      subject: `${row.subject?.code || ""} - ${row.subject?.name || ""}`, credits: row.subject?.credits,
      year: row.academicYear, status: (STATES[row.status] || STATES.assigned)[0], score: row.score, result: (RESULTS[row.result] || RESULTS.pending)[0],
    })[column.key]) }}>
    <Stack direction={{ xs: "column", md: "row" }} spacing={1} sx={{ mb: 1.25 }}>
      {[["Tổng đăng ký", summary.total, "#087da5"], ["Đã phân công", summary.assigned, "#667085"], ["Đang học", summary.studying, "#168bc2"], ["Đạt / miễn", summary.passed, "#168b63"], ["Không đạt", summary.failed, "#c0392b"]].map(([label, value, color]) => <Paper key={label} variant="outlined" sx={{ px: 1.5, py: .75, minHeight: 48, flex: 1, borderRadius: "6px" }}><Typography variant="caption" color="text.secondary" sx={{ display: "block", fontSize: 11.5, lineHeight: 1.35 }}>{label}</Typography><Typography variant="h5" fontWeight={700} sx={{ color, fontSize: 18, lineHeight: 1.2 }}>{value || 0}</Typography></Paper>)}
    </Stack>
    <Paper variant="outlined" sx={{ p: 1.5, mb: 2, borderColor: "#C6D5E1", borderRadius: "4px", boxShadow: "none" }}>
      <Stack className="app-filter-toolbar" direction="row" gap={1.25} alignItems="flex-end" justifyContent="space-between">
        <FilterSearchField placeholder="Tìm học viên, học phần..." value={search} onChange={(e) => setSearch(e.target.value)} sx={{ flex: "1 1 320px", minWidth: "min(100%, 260px)", maxWidth: { lg: 560 } }} />
        <Stack direction="row" gap={1} alignItems="flex-end" sx={{ flexShrink: 0, ml: "auto" }}>
          {admin && (
            <>
              <Button variant="outlined" size="small" startIcon={<ArrowUpTrayIcon />} onClick={() => setImportOpen(true)} sx={{ height: 38, px: 1.5, fontSize: 12, borderRadius: "var(--control-radius, 4px)", textTransform: "none", fontWeight: 600, whiteSpace: "nowrap" }}>Import Excel</Button>
              <Button variant="contained" size="small" startIcon={<PlusIcon />} onClick={create} sx={{ height: 38, px: 1.75, bgcolor: "var(--primary, #00658A)", fontSize: 12, borderRadius: "var(--control-radius, 4px)", boxShadow: "none", textTransform: "none", fontWeight: 700, whiteSpace: "nowrap", "&:hover": { bgcolor: "var(--primary-dark, #004D6B)", boxShadow: "none" } }}>Đăng ký học phần</Button>
            </>
          )}
          <InlineReportExport height={38} />
        </Stack>
      </Stack>
      <Box sx={{ borderBottom: "1px solid #E4EDF4", my: 1.25 }} />
      <Stack className="app-filter-toolbar" direction="row" gap={1.25} alignItems="flex-end">
        <FilterSelectField label="Năm học" value={year} onChange={(e) => setYear(e.target.value)} sx={{ flex: "0.6 1 105px", minWidth: 100 }}>{YEARS.map((v) => <MenuItem key={v} value={v}>{v}</MenuItem>)}</FilterSelectField>
        <FilterSelectField label="Ngành" value={disciplineId} onChange={(e) => { setDisciplineId(e.target.value); setMajor("ALL"); }} sx={{ flex: "1.2 1 180px", minWidth: 165 }}><MenuItem value="">Tất cả ngành</MenuItem>{disciplines.map((item) => <MenuItem key={item.id} value={item.id}>{disciplineOptionLabel(item)}</MenuItem>)}</FilterSelectField>
        <FilterSelectField label="Chuyên ngành" value={major} onChange={(e) => setMajor(e.target.value)} sx={{ flex: "1.5 1 220px", minWidth: 185 }}><MenuItem value="ALL">Tất cả chuyên ngành</MenuItem>{visibleMajors.map((m) => <MenuItem key={m.id} value={m.id}>{m.name}</MenuItem>)}</FilterSelectField>
        <FilterSelectField label="Trạng thái" value={status} onChange={(e) => setStatus(e.target.value)} sx={{ flex: "1 1 150px", minWidth: 140 }}><MenuItem value="ALL">Tất cả</MenuItem>{Object.entries(STATES).map(([k, v]) => <MenuItem key={k} value={k}>{v[0]}</MenuItem>)}</FilterSelectField>
      </Stack>
    </Paper>
    {error && <Alert severity="error" sx={{ mb: 2 }}>{error}</Alert>}
    <TableContainer component={Paper} variant="outlined" sx={{ borderColor: "#D7E4EE", borderRadius: "6px", overflow: "auto", boxShadow: "0 2px 8px rgba(23, 62, 117, 0.04)" }}>
      <ResizableTable
        columns={columns}
        storageKey="bridge-course-table-widths"
        columnFilter={bridgeColumnFilter}
        aria-label="Danh sách học bổ sung kiến thức"
      >
        <TableBody>
          {loading ? (
            <TableRow><TableCell colSpan={columns.length} align="center" sx={{ py: 6 }}><CircularProgress size={30} /></TableCell></TableRow>
          ) : !columnFilteredVisible.length ? (
            <TableRow><TableCell colSpan={columns.length} align="center" sx={{ py: 6 }}>Chưa có đăng ký phù hợp bộ lọc.</TableCell></TableRow>
          ) : (
            pagedVisible.map((r) => (
              <TableRow key={r.id} hover sx={{ "&:hover": { bgcolor: "#F5FAFE!important" }, "& td": { borderColor: "#E2EBF2" } }}>
                <TableCell>{r.admissionRecord?.code || "—"}</TableCell>
                <TableCell><strong>{personNameParts(r.admissionRecord).familyAndMiddle}</strong></TableCell>
                <TableCell><strong>{personNameParts(r.admissionRecord).givenName}</strong></TableCell>
                <TableCell>{r.admissionRecord?.major?.name || r.admissionRecord?.majorName || "—"}</TableCell>
                <TableCell><strong>{r.subject?.code}</strong> - {r.subject?.name}</TableCell>
                <TableCell align="center">{r.subject?.credits || 0}</TableCell>
                <TableCell>{r.academicYear}</TableCell>
                <TableCell><Chip size="small" label={(STATES[r.status] || STATES.assigned)[0]} color={(STATES[r.status] || STATES.assigned)[1]} sx={{ borderRadius: "4px" }} /></TableCell>
                <TableCell align="center">{r.score ?? "—"}</TableCell>
                <TableCell><Chip size="small" variant="outlined" label={(RESULTS[r.result] || RESULTS.pending)[0]} color={(RESULTS[r.result] || RESULTS.pending)[1]} sx={{ borderRadius: "4px" }} /></TableCell>
                {admin && (
                  <TableCell align="center">
                    <IconButton aria-label="Sửa học phần bổ sung" title="Sửa" size="small" color="primary" onClick={() => edit(r)}><PencilSquareIcon fontSize="small" /></IconButton>
                    <IconButton aria-label="Xóa học phần bổ sung" title="Xóa" size="small" color="error" onClick={() => setDeleting(r)}><TrashIcon fontSize="small" /></IconButton>
                  </TableCell>
                )}
              </TableRow>
            ))
          )}
        </TableBody>
      </ResizableTable>
    </TableContainer>
    <ListPagination
      count={columnFilteredVisible.length}
      page={currentPage}
      pageSize={pageSize}
      pageSizeOptions={[25, 50, 100]}
      onPageChange={setPage}
      onPageSizeChange={(nextSize) => { setPageSize(nextSize); setPage(0); }}
      disabled={saving}
      recordLabel="đăng ký"
    />
    <AppDialog
      open={open}
      onClose={() => !saving && setOpen(false)}
      fullWidth
      maxWidth="sm"
      title={editing ? "CẬP NHẬT HỌC BỔ SUNG KIẾN THỨC" : "ĐĂNG KÝ HỌC BỔ SUNG KIẾN THỨC"}
      PaperProps={{
        sx: {
          width: 580,
          maxWidth: "calc(100vw - 32px)",
        },
      }}
      actions={
        <>
          <Button onClick={() => setOpen(false)} color="inherit" sx={{ minHeight: 36, px: 2, py: 0.75, border: "1px solid #c5d1db", borderRadius: "4px", color: "#435b72", fontSize: "12.5px", fontWeight: 600 }}>Hủy</Button>
          <Button variant="contained" disabled={saving} onClick={save} sx={{ minHeight: 36, px: 2, py: 0.75, borderRadius: "4px", bgcolor: "#00658A", boxShadow: "none", fontSize: "12.5px", fontWeight: 700, "&:hover": { bgcolor: "#056A8F", boxShadow: "none" } }}>
            {saving ? <CircularProgress size={20} sx={{ color: "#fff" }} /> : "Lưu"}
          </Button>
        </>
      }
    >
      <Stack spacing="14px">
        <Box sx={{ p: 1.75, border: "1px solid #d7e1e8", borderRadius: "6px", backgroundColor: "#fbfcfd" }}>
          <Stack spacing="13px">
            {!editing && (
              <CompactField
                label="HỌC VIÊN THẠC SĨ"
                htmlFor="bridge-student"
                helper={!candidates.length ? "Không có học viên đủ điều kiện theo bộ lọc." : undefined}
              >
                <FormControl fullWidth size="small" sx={compactControlSx}>
                  <Select
                    id="bridge-student"
                    value={form.admissionRecordId}
                    inputProps={{ "aria-label": "Học viên Thạc sĩ" }}
                    onChange={(e) => setForm({ ...form, admissionRecordId: e.target.value })}
                  >
                    {candidates.map((c) => (
                      <MenuItem key={c.id} value={c.id}>
                        {c.code || "Chưa có mã"} - {c.fullName} ({c.major?.name || c.majorName || "Chưa xếp ngành"})
                      </MenuItem>
                    ))}
                  </Select>
                </FormControl>
              </CompactField>
            )}

            <CompactField label="HỌC PHẦN BỔ SUNG" htmlFor="bridge-subject">
              <FormControl fullWidth size="small" sx={compactControlSx}>
                <Select
                  id="bridge-subject"
                  value={form.subjectId}
                  inputProps={{ "aria-label": "Học phần bổ sung" }}
                  onChange={(e) => setForm({ ...form, subjectId: e.target.value })}
                >
                  {subjects.map((s) => (
                    <MenuItem key={s.id} value={s.id}>
                      {s.code} - {s.name} ({s.credits} TC)
                    </MenuItem>
                  ))}
                </Select>
              </FormControl>
            </CompactField>

            <Box sx={{ display: "grid", gridTemplateColumns: { xs: "1fr", sm: "160px 1fr" }, gap: 1.5 }}>
              <CompactField label="NĂM HỌC" htmlFor="bridge-year">
                <TextField id="bridge-year" value={form.academicYear} onChange={(e) => setForm({ ...form, academicYear: e.target.value })} fullWidth size="small" inputProps={{ "aria-label": "Năm học" }} sx={compactControlSx} />
              </CompactField>
              <CompactField label="TRẠNG THÁI" htmlFor="bridge-status">
                <FormControl fullWidth size="small" sx={compactControlSx}>
                  <Select
                    id="bridge-status"
                    value={form.status}
                    inputProps={{ "aria-label": "Trạng thái" }}
                    onChange={(e) => setForm({ ...form, status: e.target.value, score: e.target.value === "exempt" ? "" : form.score })}
                  >
                    {Object.entries(STATES).map(([k, v]) => (
                      <MenuItem key={k} value={k}>{v[0]}</MenuItem>
                    ))}
                  </Select>
                </FormControl>
              </CompactField>
            </Box>

            <Box sx={{ display: "grid", gridTemplateColumns: { xs: "1fr", sm: "160px 1fr" }, gap: 1.5 }}>
              <CompactField label="ĐIỂM (0–10)" htmlFor="bridge-score">
                <TextField
                  id="bridge-score"
                  type="number"
                  value={form.score}
                  disabled={form.status === "exempt"}
                  inputProps={{ min: 0, max: 10, step: 0.01, "aria-label": "Điểm" }}
                  onChange={(e) => setForm({ ...form, score: e.target.value })}
                  fullWidth
                  size="small"
                  sx={compactControlSx}
                />
              </CompactField>
              <CompactField label="NGÀY HOÀN THÀNH" htmlFor="bridge-completed-at">
                <DateField
                  id="bridge-completed-at"
                  value={form.completedAt}
                  InputLabelProps={{ shrink: true }}
                  onChange={(e) => setForm({ ...form, completedAt: e.target.value })}
                  fullWidth
                  size="small"
                  inputProps={{ "aria-label": "Ngày hoàn thành" }}
                  sx={compactControlSx}
                />
              </CompactField>
            </Box>
          </Stack>
        </Box>

        <Box sx={{ display: "grid", gridTemplateColumns: { xs: "1fr", sm: "1fr 1fr" }, gap: 1.5 }}>
          <CompactField label="SỐ QUYẾT ĐỊNH / BIÊN BẢN" htmlFor="bridge-decision">
            <TextField id="bridge-decision" placeholder="Nhập số quyết định..." value={form.decisionNo} onChange={(e) => setForm({ ...form, decisionNo: e.target.value })} fullWidth size="small" inputProps={{ "aria-label": "Số quyết định" }} sx={compactControlSx} />
          </CompactField>
          <CompactField label="GHI CHÚ" htmlFor="bridge-note">
            <TextField id="bridge-note" placeholder="Nhập ghi chú..." value={form.note} onChange={(e) => setForm({ ...form, note: e.target.value })} fullWidth size="small" inputProps={{ "aria-label": "Ghi chú" }} sx={compactControlSx} />
          </CompactField>
        </Box>
      </Stack>
    </AppDialog>

    <BridgeCourseImportDialog
      open={importOpen}
      onClose={() => setImportOpen(false)}
      year={year}
      subjects={subjects}
      onImported={load}
    />

    <ConfirmDialog
      open={Boolean(deleting)}
      onClose={() => setDeleting(null)}
      onConfirm={remove}
      title="XÁC NHẬN XÓA ĐĂNG KÝ"
      severity="error"
      confirmText={saving ? "Đang xóa..." : "Xóa"}
      confirmDisabled={saving}
    >
      <Typography sx={{ fontSize: "13.5px", color: "#1c2936" }}>
        Bạn có chắc muốn xóa học phần <strong>{deleting?.subject?.name}</strong> của <strong>{deleting?.admissionRecord?.fullName}</strong> không?
      </Typography>
    </ConfirmDialog>

  </FeatureLayout>;
}
