import GroupResponsibleStaff from "../../features/accounts/GroupResponsibleStaff";
import IntakeRoundSelect, { matchesIntakeRound } from "../../components/IntakeRoundSelect";
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import axios from "axios";
import { useNavigate, useSearchParams } from "react-router-dom";
import { toast } from "react-toastify";
import "react-toastify/dist/ReactToastify.css";
import {
  Alert, Box, Button, Chip, CircularProgress, IconButton, LinearProgress,
  MenuItem, Paper, Stack, TableBody, TableCell, TableContainer,
  TableRow, Tooltip, Typography,
} from "@mui/material";
import { PencilSquareIcon, PlusIcon, TrashIcon, UserGroupIcon } from "../../components/AppIcons";
import { API_BASE_URL } from "../../config/http";
import FeatureLayout from "../../components/FeatureLayout";
import InlineReportExport from "../../components/InlineReportExport";
import { tableReport } from "../../utils/reportExport";
import { usePermissions } from "../../features/accounts/usePermissions";
import FilterSearchField from "../../components/FilterSearchField";
import FilterSelectField from "../../components/FilterSelectField";
import ClassGroupCreateDialog, { initialClassGroupForm as initialForm } from "./ClassGroupCreateDialog";
import ConfirmDialog from "../../components/ConfirmDialog";
import ResizableTable from "../../components/ResizableTable";
import useTableColumnFilter from "../../hooks/useTableColumnFilter";
import ListPagination from "../../components/ListPagination";
import { disciplineOptionLabel, disciplinesFromMajors, majorDisciplineId, majorsForDiscipline } from "../../utils/disciplineScope";

const CLASS_GROUP_COLUMNS = [
  { key: "index", label: "STT", width: 64, minWidth: 50, align: "center" },
  { key: "code", label: "Mã nhóm", width: 150, minWidth: 100 },
  { key: "major", label: "Ngành học", width: 220, minWidth: 150 },
  { key: "curriculum", label: "Chương trình đào tạo", width: 260, minWidth: 180 },
  { key: "responsibleStaffCompact", label: "CV phụ trách", width: 165, minWidth: 150, stretch: false },
  { key: "year", label: "Năm học", width: 100, minWidth: 80, align: "center" },
  { key: "students", label: "Sĩ số", width: 160, minWidth: 120 },
  { key: "status", label: "Trạng thái", width: 120, minWidth: 100, align: "center" },
  { key: "actions", label: "Thao tác", width: 160, minWidth: 140, align: "center" },
];

const currentYear = new Date().getFullYear();
const PAGE_SIZE = 15;
const YEARS = Array.from({ length: 6 }, (_, i) => String(currentYear - 3 + i));
const CreateClassGroups = () => {
  const { can, access } = usePermissions();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const quickCreateOpened = useRef(false);
  // Filters
  const [majors, setMajors] = useState([]);
  const quickCreateScope = searchParams.get("quickCreate") === "1"
    && searchParams.get("program") === "masters"
    && /^\d{4}$/.test(searchParams.get("year") || "")
    && majors.some((major) => major.id === searchParams.get("majorId")
      && majorDisciplineId(major) === searchParams.get("disciplineId"));

  const [majorsLoading, setMajorsLoading] = useState(true);
  const [intakeRound, setIntakeRound] = useState("");
  const [selectedYear, setSelectedYear] = useState(String(currentYear));
  const [selectedMajor, setSelectedMajor] = useState("ALL");
  const [selectedDiscipline, setSelectedDiscipline] = useState("");
  const [selectedStatus, setSelectedStatus] = useState("ALL");
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(0);
  useEffect(() => { setPage(0); }, [selectedYear, intakeRound, selectedMajor, selectedDiscipline, selectedStatus, search]);

  // Data & loading
  const [groups, setGroups] = useState([]);
  const groupRequestVersion = useRef(0);
  const [loading, setLoading] = useState(true);
  const isAdmin = can("masters.manage") && !access?.groupScope?.readOnly;
  const [error, setError] = useState("");

  // Dialogs
  const [dialogOpen, setDialogOpen] = useState(false);
  const [dialogDisciplineId, setDialogDisciplineId] = useState("");
  const [editingId, setEditingId] = useState(null);
  const [form, setForm] = useState(initialForm(String(currentYear)));
  const [saving, setSaving] = useState(false);
  const [deletingGroup, setDeletingGroup] = useState(null);

  useEffect(() => {
    if (!quickCreateScope || quickCreateOpened.current) return;
    quickCreateOpened.current = true;
    const year = searchParams.get("year");
    const disciplineId = searchParams.get("disciplineId");
    const majorId = searchParams.get("majorId");
    setSelectedYear(year);
    setSelectedDiscipline(disciplineId);
    setSelectedMajor(majorId);
    setDialogDisciplineId(disciplineId);
    const round = searchParams.get("intakeRound");
    setIntakeRound(/^[1-9]\d?$/.test(round || "") ? round : "");
    setForm({ ...initialForm(year), majorId, intakeRound: /^[1-9]\d?$/.test(round || "") ? Number(round) : 1 });
    setDialogOpen(true);
  }, [quickCreateScope, searchParams]);

  // Load majors
  useEffect(() => {
    let mounted = true;
    axios.get(`${API_BASE_URL}/system/majors?program=masters`, { withCredentials: true })
      .then(({ data }) => {
        if (!mounted) return;
        setMajors(Array.isArray(data) ? data : data.data || []);
      })
      .catch(() => mounted && setMajors([]))
      .finally(() => mounted && setMajorsLoading(false));

    return () => { mounted = false; };
  }, []);

  // Load groups
  const loadGroups = useCallback(async () => {
    const requestVersion = ++groupRequestVersion.current;
    setLoading(true);
    try {
      const params = new URLSearchParams();
      if (selectedYear) params.append("academicYear", selectedYear);
      if (intakeRound) params.append("intakeRound", intakeRound);
      if (selectedMajor !== "ALL") params.append("majorId", selectedMajor);
      if (selectedStatus !== "ALL") params.append("status", selectedStatus);

      const { data } = await axios.get(`${API_BASE_URL}/masters/class-groups?${params.toString()}`, {
        withCredentials: true,
      });
      if (requestVersion !== groupRequestVersion.current) return;
      setGroups(Array.isArray(data) ? data : data.data || []);
      setError("");
    } catch (err) {
      if (requestVersion !== groupRequestVersion.current) return;
      setError(err.response?.data?.message || "Không thể tải danh sách nhóm học phần.");
    } finally {
      if (requestVersion === groupRequestVersion.current) setLoading(false);
    }
  }, [selectedYear, intakeRound, selectedMajor, selectedStatus]);

  useEffect(() => {
    loadGroups();
    return () => { groupRequestVersion.current += 1; };
  }, [loadGroups]);

  // Filtered rows
  const filtered = useMemo(() => {
    const kw = search.trim().toLowerCase();
    const allowedMajorIds = new Set(majorsForDiscipline(majors, selectedDiscipline).map((major) => major.id));
    return groups.filter((g) => {
      if (selectedDiscipline && !allowedMajorIds.has(g.majorId || g.major?.id)) return false;
      return !kw
        || (g.code || "").toLowerCase().includes(kw)
        || (g.name || "").toLowerCase().includes(kw)
        || (g.major?.name || "").toLowerCase().includes(kw)
        || (g.note || "").toLowerCase().includes(kw);
    });
  }, [groups, majors, search, selectedDiscipline]);
  const getGroupColumnValue = useCallback((row, key) => {
    if (key === "curriculum") return row.curriculum ? `${row.curriculum.code} — ${row.curriculum.name}` : "Chưa chọn";
    if (key === "major") return row.major?.name;
    if (key === "responsibleStaffCompact") return row.responsibleStaff?.name || "Chưa phân công";
    if (key === "year") return row.academicYear;
    if (key === "students") return `${row.memberCount || 0}/${row.maxStudents || 40}`;
    if (key === "status") return row.status === "open" ? "Đang mở" : "Đã đóng";
    return row[key];
  }, []);
  const { rows: columnFilteredGroups, tableProp: groupColumnFilter } = useTableColumnFilter(filtered, {
    getValue: getGroupColumnValue,
  });
  const currentPage = Math.min(page, Math.max(0, Math.ceil(columnFilteredGroups.length / PAGE_SIZE) - 1));
  const pageRows = columnFilteredGroups.slice(currentPage * PAGE_SIZE, (currentPage + 1) * PAGE_SIZE);
  useEffect(() => { if (page !== currentPage) setPage(currentPage); }, [page, currentPage]);
  const disciplines = useMemo(() => disciplinesFromMajors(majors), [majors]);
  const visibleMajors = useMemo(() => majorsForDiscipline(majors, selectedDiscipline), [majors, selectedDiscipline]);
  // Actions
  const openAdd = () => {
    const majorId = selectedMajor !== "ALL" ? selectedMajor : (majors[0]?.id || "");
    const major = majors.find((item) => item.id === majorId);
    setDialogDisciplineId(selectedDiscipline || majorDisciplineId(major));
    setEditingId(null);
    setForm({
      ...initialForm(selectedYear),
      intakeRound: intakeRound && intakeRound !== "unassigned" ? Number(intakeRound) : 1,
      majorId,
    });
    setDialogOpen(true);
  };

  const openEdit = (group) => {
    const groupMajor = majors.find((item) => item.id === group.majorId);
    setDialogDisciplineId(majorDisciplineId(groupMajor));
    setEditingId(group.id);
    setForm({
      responsibleStaffId: group.responsibleStaffId || "",
      responsibleStaff: group.responsibleStaff || null,
      code: group.code,
      count: 1,
      majorId: group.majorId || "",
      curriculumId: group.curriculumId || "",
      academicYear: group.academicYear || selectedYear,
      intakeRound: group.intakeRound || 1,
      maxStudents: group.maxStudents || 40,
      status: group.status || "open",
      note: group.note || "",
    });
    setDialogOpen(true);
  };

  const handleSaved = (createdGroups) => {
    if (quickCreateScope) {
      // Build a local return URL from validated scope, never navigate to arbitrary returnTo input.
      const params = new URLSearchParams({
        year: searchParams.get("year"),
        disciplineId: searchParams.get("disciplineId"),
        majorId: searchParams.get("majorId"),
      });
      const round = searchParams.get("intakeRound");
      if (/^[1-9]\d?$/.test(round || "")) params.set("intakeRound", round);
      const created = createdGroups.find((group) => group.id && group.status === "open"
        && group.majorId === params.get("majorId")
        && String(group.academicYear) === params.get("year"));
      if (created) params.set("groupId", created.id);
      navigate(`/masters/assign-class-groups?${params}`);
      return;
    }
    setDialogOpen(false);
    loadGroups();
  };

  const handleDelete = async () => {
    if (!deletingGroup) return;
    setSaving(true);
    try {
      await axios.delete(`${API_BASE_URL}/masters/class-groups/${deletingGroup.id}`, { withCredentials: true });
      toast.success(`Đã xóa nhóm "${deletingGroup.name}".`);
      setDeletingGroup(null);
      loadGroups();
    } catch (err) {
      toast.error(err.response?.data?.message || "Không thể xóa nhóm học phần.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <FeatureLayout
      exportConfig={{ disabled: loading || !!error, getReport: () => tableReport("Danh sách nhóm học viên", [
        ...CLASS_GROUP_COLUMNS.filter((c) => c.key !== "actions"),
        { key: "intakeRound", label: "Đợt tuyển sinh" },
        { key: "note", label: "Ghi chú" },
      ], columnFilteredGroups, (row, column) => {
        if (column.key === "curriculum") return row.curriculum ? `${row.curriculum.code} — ${row.curriculum.name}` : "Chưa chọn";
        if (column.key === "major") return row.major?.name;
        if (column.key === "responsibleStaffCompact") return row.responsibleStaff?.name || "Chưa phân công";
        if (column.key === "year") return row.academicYear;
        if (column.key === "intakeRound") return row.intakeRound ? `Đợt ${row.intakeRound}` : "—";
        if (column.key === "students") return `${row.memberCount || 0}/${row.maxStudents || 40}`;
        if (column.key === "status") return row.status === "open" ? "Đang mở" : "Đã đóng";
        if (column.key === "note") return row.note || "—";
        return row[column.key];
      },
      [["Phạm vi", `${columnFilteredGroups.length} nhóm phù hợp bộ lọc`]]) }}
      title="Tạo nhóm học viên"
      group="Thủ tục đầu vào"
      desc="Quản lý và mở các nhóm học phần cho học viên Thạc sĩ theo từng ngành học và khóa tuyển sinh."
      maxWidth={1880}
    >

      {/* Filter Bar */}
      <Paper
        variant="outlined"
        sx={{
          p: 1.5,
          mb: 1.5,
          bgcolor: "#FFF",
          borderColor: "#C6D5E1",
          borderRadius: "4px",
          boxShadow: "none",
        }}
      >
        <Stack className="app-filter-toolbar" direction="row" gap={1.25} alignItems="flex-end" justifyContent="space-between">
          <FilterSearchField
            placeholder="Tìm theo mã nhóm, ngành học..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            sx={{ flex: "1 1 320px", minWidth: "min(100%, 260px)", maxWidth: { lg: 560 } }}
          />

          <Stack direction="row" gap={1} alignItems="flex-end" sx={{ flexShrink: 0, ml: "auto" }}>
            {isAdmin && (
              <Button
                variant="contained"
                size="small"
                startIcon={<PlusIcon />}
                onClick={openAdd}
                disabled={majorsLoading || loading}
                sx={{ height: 38, px: 1.75, bgcolor: "#00658A", fontSize: 12, borderRadius: "4px", boxShadow: "none", textTransform: "none", fontWeight: 700, whiteSpace: "nowrap", "&:hover": { bgcolor: "#056A8F", boxShadow: "none" } }}
              >
                Thêm nhóm mới
              </Button>
            )}
            <InlineReportExport height={38} />
          </Stack>
        </Stack>

        <Box sx={{ borderBottom: "1px solid #E4EDF4", my: 1.25 }} />

        <Stack className="app-filter-toolbar" direction="row" alignItems="flex-end" sx={{ gap: 1.25 }}>
          <FilterSelectField label="Năm học" sx={{ flex: "0.6 1 100px", minWidth: 96 }}
              value={selectedYear}
              onChange={(e) => { setSelectedYear(e.target.value); setIntakeRound(""); }}
            >
              {YEARS.map((y) => (
                <MenuItem key={y} value={y}>{y}</MenuItem>
              ))}
          </FilterSelectField>
          <IntakeRoundSelect year={selectedYear} value={intakeRound} onChange={setIntakeRound} rows={groups} sx={{ flex: "1 1 135px", minWidth: 128 }} />

          <FilterSelectField label="Ngành" sx={{ flex: "1.2 1 175px", minWidth: 160 }} value={selectedDiscipline} onChange={(e) => { setSelectedDiscipline(e.target.value); setSelectedMajor("ALL"); }}>
              <MenuItem value="">Tất cả ngành</MenuItem>
              {disciplines.map((item) => <MenuItem key={item.id} value={item.id}>{disciplineOptionLabel(item)}</MenuItem>)}
          </FilterSelectField>

          <FilterSelectField label="Chuyên ngành" sx={{ flex: "1.5 1 210px", minWidth: 185 }}
              value={selectedMajor}
              onChange={(e) => setSelectedMajor(e.target.value)}
            >
              <MenuItem value="ALL">Tất cả chuyên ngành</MenuItem>
              {visibleMajors.map((m) => (
                <MenuItem key={m.id} value={m.id}>{m.name}</MenuItem>
              ))}
          </FilterSelectField>

          <FilterSelectField label="Trạng thái" sx={{ flex: "1 1 140px", minWidth: 132 }}
              value={selectedStatus}
              onChange={(e) => setSelectedStatus(e.target.value)}
            >
              <MenuItem value="ALL">Tất cả</MenuItem>
              <MenuItem value="open">Đang mở</MenuItem>
              <MenuItem value="closed">Đã đóng</MenuItem>
          </FilterSelectField>
        </Stack>
      </Paper>

      {error && <Alert severity="error" sx={{ mb: 2 }}>{error}</Alert>}

      {/* Class Groups Table */}
      <TableContainer
        component={Paper}
        variant="outlined"
        sx={{
          borderColor: "#D7E4EE",
          borderRadius: "6px",
          overflow: "auto",
          boxShadow: "0 2px 8px rgba(23, 62, 117, 0.04)",
        }}
      >
        <ResizableTable
          columns={CLASS_GROUP_COLUMNS}
          storageKey="create-class-groups-table-widths"
          columnFilter={groupColumnFilter}
          aria-label="Danh sách nhóm học phần"
        >
          <TableBody>
            {loading ? (
              <TableRow>
                <TableCell colSpan={9} align="center" sx={{ py: 5 }}>
                  <CircularProgress size={30} />
                </TableCell>
              </TableRow>
            ) : filtered.length === 0 ? (
              <TableRow>
                <TableCell colSpan={9} align="center" sx={{ py: 5, color: "text.secondary" }}>
                  Chưa có nhóm học phần nào phù hợp. Bấm "Thêm nhóm mới" để bắt đầu.
                </TableCell>
              </TableRow>
            ) : (
              pageRows.map((row, index) => {
                const count = row.memberCount || 0;
                const max = row.maxStudents || 40;
                const pct = Math.min(100, Math.round((count / max) * 100));
                const progressColor = pct >= 100 ? "error" : pct >= 80 ? "warning" : "primary";

                return (
                  <TableRow
                    key={row.id}
                    hover
                    onDoubleClick={() => isAdmin && row.canEdit !== false && openEdit(row)}
                    sx={{
                      ...(isAdmin ? { cursor: "pointer" } : {}),
                      "&:hover": { bgcolor: "#F5FAFE!important" },
                      "& td": { color: "#111111", py: 1.05, borderColor: "#E2EBF2" },
                    }}
                  >
                    <TableCell align="center">{currentPage * PAGE_SIZE + index + 1}</TableCell>
                    <TableCell>
                      <Typography variant="body2" sx={{ fontFamily: "inherit", fontWeight: 700, color: "#00658A" }}>
                        {row.code}
                      </Typography>
                    </TableCell>
                    <TableCell>{row.major?.name || "-"}</TableCell>
                    <TableCell>{row.curriculum ? `${row.curriculum.code} — ${row.curriculum.name}` : "Chưa chọn"}</TableCell>
                    <TableCell onDoubleClick={event => event.stopPropagation()}><GroupResponsibleStaff group={row} onSaved={loadGroups} /></TableCell>
                    <TableCell align="center">{row.academicYear || "-"}</TableCell>
                    <TableCell>
                      <Box sx={{ display: "flex", alignItems: "center", gap: 1 }}>
                        <Box sx={{ flexGrow: 1 }}>
                          <LinearProgress variant="determinate" value={pct} color={progressColor} sx={{ height: 6, borderRadius: 3 }} />
                        </Box>
                        <Typography variant="caption" sx={{ fontWeight: 700, minWidth: 42, color: "#111111" }}>
                          {count}/{max}
                        </Typography>
                      </Box>
                    </TableCell>
                    <TableCell align="center">
                      <Chip
                        size="small"
                        label={row.status === "open" ? "Đang mở" : "Đã đóng"}
                        color={row.status === "open" ? "success" : "default"}
                        variant="filled"
                        sx={{
                          height: 24,
                          borderRadius: "999px",
                          bgcolor: row.status === "open" ? "#E5F7EC" : "#F0F2F4",
                          color: "#111111",
                          fontWeight: 700,
                          fontSize: 11,
                        }}
                      />
                    </TableCell>
                    <TableCell align="center" onDoubleClick={(event) => event.stopPropagation()}>
                      <Box sx={{ display: "flex", alignItems: "center", justifyContent: "center", gap: 0.25 }}>
                        <Tooltip title={<span style={{ color: "#000000" }}>Phân học viên vào nhóm</span>}>
                          <IconButton
                            aria-label="Phân học viên vào nhóm"
                            size="small"
                            color="success"
                            onClick={() => navigate(`/masters/assign-class-groups?groupId=${row.id}&majorId=${row.majorId || ""}&year=${row.academicYear || ""}${row.intakeRound != null ? `&intakeRound=${row.intakeRound}` : ""}`)}
                          >
                            <UserGroupIcon fontSize="small" />
                          </IconButton>
                        </Tooltip>
                        {isAdmin && row.canEdit !== false && (
                          <>
                            <Tooltip title="Chỉnh sửa">
                              <IconButton aria-label="Chỉnh sửa" size="small" color="primary" onClick={() => openEdit(row)}>
                                <PencilSquareIcon fontSize="small" />
                              </IconButton>
                            </Tooltip>
                            <Tooltip title="Xóa">
                              <IconButton aria-label="Xóa" size="small" color="error" onClick={() => setDeletingGroup(row)}>
                                <TrashIcon fontSize="small" />
                              </IconButton>
                            </Tooltip>
                          </>
                        )}
                      </Box>
                    </TableCell>
                  </TableRow>
                );
              })
            )}
          </TableBody>
        </ResizableTable>
      </TableContainer>
      {!loading && <ListPagination count={columnFilteredGroups.length} page={currentPage} pageSize={PAGE_SIZE}
        onPageChange={setPage} recordLabel="nhóm học viên" showSinglePageSummary />}

      {/* Add / Edit Dialog */}
      {dialogOpen && <ClassGroupCreateDialog
        majors={majors}
        initialValues={form}
        initialDisciplineId={dialogDisciplineId}
        editingId={editingId}
        onClose={() => setDialogOpen(false)}
        onSaved={handleSaved}
      />}

      {/* Delete Dialog */}
      <ConfirmDialog
        open={Boolean(deletingGroup)}
        onClose={() => setDeletingGroup(null)}
        onConfirm={handleDelete}
        title="XÁC NHẬN XÓA"
        severity="error"
        confirmText={saving ? "Đang xóa..." : "Xóa"}
        confirmDisabled={saving || (deletingGroup?.memberCount || 0) > 0}
      >
        <Typography sx={{ fontSize: "13.5px", color: "#1c2936" }}>
          Bạn có chắc muốn xóa nhóm <strong>{deletingGroup?.name}</strong> (Mã: <strong>{deletingGroup?.code}</strong>) không?
        </Typography>
        {deletingGroup?.memberCount > 0 && (
          <Alert severity="error" sx={{ mt: 1.5, borderRadius: "4px" }}>
            Nhóm này đang có <strong>{deletingGroup?.memberCount}</strong> học viên nên không thể xóa. Vui lòng bỏ học viên khỏi nhóm trước khi xóa.
          </Alert>
        )}
      </ConfirmDialog>


  </FeatureLayout>
  );
};

export default CreateClassGroups;
