import IntakeRoundSelect, { matchesIntakeRound } from "../../components/IntakeRoundSelect";
import React, { useEffect, useMemo, useRef, useState } from "react";
import { notify } from "../../utils/notify";
import axios from "axios";
import { Link } from "react-router-dom";
import { Alert, Button, Chip, CircularProgress, MenuItem, Paper, TableBody, TableCell, TableContainer, TableRow } from "@mui/material";
import FeatureLayout from "../../components/FeatureLayout";
import ListPagination from "../../components/ListPagination";
import ResizableTable from "../../components/ResizableTable";
import useTableColumnFilter from "../../hooks/useTableColumnFilter";
import FilterSelectField from "../../components/FilterSelectField";
import FilterSearchField from "../../components/FilterSearchField";
import { disciplinesFromMajors, majorDisciplineId, majorsForDiscipline } from "../../utils/disciplineScope";
import { API_BASE_URL } from "../../config/http";
import { personNameParts } from "../../utils/personName";
import { displayGradeDate } from "../../features/exams/gradebook";
import { createClassScoreWorkbook, scoreSummaryColumns, scoreSummaryValue } from "./classScoreSummaryExcel";
import DocumentExportMenu from "../../components/DocumentExportMenu";
import LearnerTranscriptDialog from "../../features/learners/LearnerTranscriptDialog";
import "./classScoreSummary.css";
import { useSubjectCatalogRevision } from "../../utils/subjectCatalog";
import { useGradebookRevision } from "../../utils/gradebookRevision";
import { downloadDocumentFile, sanitizeDocumentFilenamePart } from "../../utils/documentFiles";
import {useAuthSession} from '../../context/AuthSession';

const PAGE_SIZE = 15;
const endpoint = `${API_BASE_URL}/reports/class-score-summary`;
const errorMessage = (error, fallback) => error.response?.data?.message || error.message || fallback;

export default function ClassScoreSummary() {
  const session=useAuthSession();
  const scoped=session?.access?.groupScope?.restrictView===true;
  const catalogRevision = useSubjectCatalogRevision();
  const gradebookRevision = useGradebookRevision();
  const [groups, setGroups] = useState([]);
  const [intakeRound, setIntakeRound] = useState("");
  const [year, setYear] = useState("");
  const [disciplineId, setDisciplineId] = useState("");
  const [majorId, setMajorId] = useState("");
  const [search, setSearch] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [classGroupId, setClassGroupId] = useState("");
  const [report, setReport] = useState(null);
  const [loadingOptions, setLoadingOptions] = useState(true);
  const [loading, setLoading] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [optionsError, setOptionsError] = useState("");
  const [error, setError] = useState("");
  const [reload, setReload] = useState(0);
  const [optionsReload, setOptionsReload] = useState(0);
  const [selectedId, setSelectedId] = useState("");
  const [page, setPage] = useState(1);
  const [transcriptOpen, setTranscriptOpen] = useState(false);
  const exportRequest = useRef(null);
  useEffect(() => () => {
    if (exportRequest.current) {
      exportRequest.current.active = false;
      exportRequest.current = null;
    }
  }, [classGroupId]);

  useEffect(() => {
    let active = true;
    const controller = new AbortController();
    setLoadingOptions(true);
    setOptionsError("");
    axios.get(`${endpoint}/options`, { signal: controller.signal }).then(({ data }) => {
      if (!active) return;
      const available = data.groups || [];
      const years = [...new Set(available.map(group => group.academicYear || ""))].sort((a, b) => b.localeCompare(a, "vi", { numeric: true }));
      const initialYear = years[0] || "";
      setPage(1);
      setGroups(available);
      setYear(initialYear);
      const initialGroup = available.find(group => (group.academicYear || "") === initialYear);
      setDisciplineId(majorDisciplineId(initialGroup?.major));
      setMajorId(initialGroup?.majorId || initialGroup?.major?.id || "");
      setClassGroupId(initialGroup?.id || "");
      setReport(null);
    }).catch(error => { if (active) setOptionsError(errorMessage(error, "Không tải được danh sách lớp.")); })
      .finally(() => { if (active) setLoadingOptions(false); });
    return () => { active = false; controller.abort(); };
  }, [optionsReload]);

  useEffect(() => {
    const timer = setTimeout(() => setDebouncedSearch(search.trim()), 250);
    return () => clearTimeout(timer);
  }, [search]);

  useEffect(() => {
    let active = true;
    const controller = new AbortController();
    // Keep the rendered table while the user types; only the debounced value
    // may start a request and replace its contents.
    if (search.trim() !== debouncedSearch) return () => { active = false; controller.abort(); };
    setReport(null);
    setError("");
    setSelectedId("");
    if (!classGroupId || loadingOptions) { setLoading(false); return () => { active = false; controller.abort(); }; }
    setLoading(true);
    axios.get(endpoint, { params: { classGroupId, search: debouncedSearch, page, pageSize: PAGE_SIZE }, signal: controller.signal }).then(({ data }) => {
      if (active) setReport(data);
    }).catch(error => { if (active) setError(errorMessage(error, "Không tải được bảng điểm.")); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; controller.abort(); };
  }, [classGroupId, loadingOptions, reload, debouncedSearch, search, page, catalogRevision, gradebookRevision]);

  const years = useMemo(() => [...new Set(groups.map(group => group.academicYear || ""))]
    .sort((a, b) => b.localeCompare(a, "vi", { numeric: true })), [groups]);
  const yearGroups = useMemo(() => groups.filter(group => (group.academicYear || "") === year && matchesIntakeRound(group, intakeRound)), [groups, year, intakeRound]);
  const yearMajors = useMemo(() => [...new Map(yearGroups.filter(group => group.major).map(group => [group.major.id, group.major])).values()]
    .sort((a, b) => a.name.localeCompare(b.name, "vi")), [yearGroups]);
  const disciplines = useMemo(() => disciplinesFromMajors(yearMajors), [yearMajors]);
  const majors = useMemo(() => majorsForDiscipline(yearMajors, disciplineId), [yearMajors, disciplineId]);
  const classes = useMemo(() => yearGroups.filter(group => (!disciplineId || majorDisciplineId(group.major) === disciplineId)
    && (!majorId || (group.majorId || group.major?.id) === majorId)), [yearGroups, disciplineId, majorId]);
  const currentReport = report?.group?.id === classGroupId ? report : null;
  const subjects = currentReport?.subjects || [];
  const columns = scoreSummaryColumns(subjects);
  const busy = loadingOptions || loading || search.trim() !== debouncedSearch;
  const selectGroup = (group) => {
    setPage(1);
    setTranscriptOpen(false);
    if (group) setYear(group.academicYear || "");
    setDisciplineId(majorDisciplineId(group?.major));
    setMajorId(group?.majorId || group?.major?.id || "");
    setClassGroupId(group?.id || "");
  };
  const changeScope = (nextYear, nextDisciplineId, nextMajorId, round = nextYear === year ? intakeRound : "") => {
    setIntakeRound(round);
    const available = groups.filter(group => (group.academicYear || "") === nextYear && matchesIntakeRound(group, round));
    const discipline = available.some(group => majorDisciplineId(group.major) === nextDisciplineId) ? nextDisciplineId : "";
    const inDiscipline = available.filter(group => !discipline || majorDisciplineId(group.major) === discipline);
    const major = inDiscipline.some(group => (group.majorId || group.major?.id) === nextMajorId) ? nextMajorId : "";
    const choices = inDiscipline.filter(group => !major || (group.majorId || group.major?.id) === major);
    selectGroup(choices.find(group => group.id === classGroupId) || choices[0]);
  };
  const exportDocument = async () => {
    if (exportRequest.current) return;
    const request = { active: true };
    exportRequest.current = request;
    setExporting(true); setError("");
    try {
      const { data } = await axios.get(`${endpoint}/export`, { params: { classGroupId } });
      if (!request.active) return;
      if (!data.rows.length) throw new Error("Lớp chưa có học viên để xuất bảng điểm.");
      const workbook = await createClassScoreWorkbook(data);
      if (request.active) downloadDocumentFile(workbook, `Tong-hop-diem-${sanitizeDocumentFilenamePart(data.group.code || classGroupId)}.xlsx`);
    } catch (failure) {
      if (request.active) notify.error(errorMessage(failure, "Không thể xuất bảng điểm."));
    } finally {
      if (request.active) { exportRequest.current = null; setExporting(false); }
    }
  };

  const getScoreSummaryColumnValue = React.useCallback((row, key) => {
    if (key === "code") return row.code;
    if (key === "lastName") return personNameParts(row).familyAndMiddle;
    if (key === "firstName") return personNameParts(row).givenName;
    if (key === "dob") return displayGradeDate(row.dob);
    if (key === "gender") return row.gender;
    if (row.scores && key in row.scores) return scoreSummaryValue(row.scores[key]);
    return row[key];
  }, []);
  const { rows: displayedSummaryRows, tableProp: summaryColumnFilter } = useTableColumnFilter(currentReport?.rows || [], {
    getValue: getScoreSummaryColumnValue,
  });

  return <FeatureLayout title="Tổng hợp điểm của lớp" group="BÁO CÁO">
    <section className="css-report" aria-label="Tổng hợp điểm của lớp" data-export-managed="true">
      <Paper variant="outlined" className="css-filters">
        <div className="app-filter-toolbar" style={{ justifyContent: "space-between" }}>
          <FilterSearchField placeholder="Tìm theo mã HV, họ tên..." value={search} disabled={loadingOptions || exporting} inputProps={{ maxLength: 200 }} onChange={event => { setSearch(event.target.value); setPage(1); }} sx={{ flex: "1 1 320px", minWidth: "min(100%, 260px)", maxWidth: { lg: 560 } }} />
          <div style={{ marginLeft: "auto", flexShrink: 0 }}>
            <DocumentExportMenu className="css-export" formats={["excel", "word"]}
              disabled={busy || exporting || !classGroupId || search.trim() !== debouncedSearch}
              disabledFormats={subjects.length ? [] : ["excel"]}
              excelLabel="Xuất bảng điểm cả lớp" wordLabel="Xuất bảng điểm cá nhân"
              onExcel={exportDocument} onWord={() => setTranscriptOpen(true)} />
          </div>
        </div>
        <div className="css-filters-divider" />
        <div className="app-filter-toolbar css-filters-row">
          <FilterSelectField label="Năm vào trường" value={year} disabled={loadingOptions || exporting || !groups.length} onChange={event => changeScope(event.target.value, disciplineId, majorId)} sx={{ flex: "0.65 1 115px", minWidth: 110 }}>
            {!years.length && <MenuItem value="">Chọn năm</MenuItem>}
            {years.map(value => <MenuItem key={value} value={value}>{value || "Chưa có năm"}</MenuItem>)}
          </FilterSelectField>
          <IntakeRoundSelect year={year} value={intakeRound} rows={groups} disabled={loadingOptions || exporting} onChange={value => changeScope(year, disciplineId, majorId, value)} sx={{ flex: "1 1 135px", minWidth: 128 }} />
          <FilterSelectField label="Ngành" value={disciplineId} disabled={loadingOptions || exporting || !disciplines.length} onChange={event => changeScope(year, event.target.value, majorId)} sx={{ flex: "1.2 1 170px", minWidth: 155 }}>
            {!disciplines.length && <MenuItem value="">Chưa có ngành</MenuItem>}
            {disciplines.map(discipline => <MenuItem key={discipline.id} value={discipline.id}>{discipline.name}</MenuItem>)}
          </FilterSelectField>
          <FilterSelectField label="Chuyên ngành" value={majorId} disabled={loadingOptions || exporting || !majors.length} onChange={event => changeScope(year, disciplineId, event.target.value)} sx={{ flex: "1.4 1 195px", minWidth: 175 }}>
            {!majors.length && <MenuItem value="">Chưa có chuyên ngành</MenuItem>}
            {majors.map(major => <MenuItem key={major.id} value={major.id}>{major.name}</MenuItem>)}
          </FilterSelectField>
          <FilterSelectField label="Chọn lớp" value={classGroupId} disabled={loadingOptions || exporting || !classes.length || (scoped&&classes.length===1)} onChange={event => selectGroup(groups.find(group => group.id === event.target.value))} sx={{ flex: "1.4 1 200px", minWidth: 180 }}>
            {!classes.length && <MenuItem value="">Chọn lớp học viên</MenuItem>}
            {classes.map(group => <MenuItem key={group.id} value={group.id}>{group.code || group.name}{group.major?.name ? ` — ${group.major.name}` : ""}</MenuItem>)}
          </FilterSelectField>
        </div>
      </Paper>
      {(optionsError || error) && <Alert severity="error" action={<Button color="inherit" size="small" disabled={busy || exporting} onClick={() => optionsError ? setOptionsReload(value => value + 1) : setReload(value => value + 1)}>Thử lại</Button>}>{optionsError || error}</Alert>}
      <Paper variant="outlined" className="css-content">
        <div className="css-heading">
          <div><h1 className="css-title">TỔNG HỢP ĐIỂM CỦA LỚP</h1><p>Bảng điểm toàn bộ chương trình đào tạo{currentReport?.group?.name ? ` · ${currentReport.group.name}` : ""}</p></div>
          {currentReport && <Chip size="small" label={`${currentReport.total} học viên`} sx={{ bgcolor: "var(--table-header-bg)", color: "var(--secondary)" }} />}
        </div>
      {(loadingOptions || loading) && <div className="css-empty" role="status"><CircularProgress size={24} /><span>Đang tải bảng điểm...</span></div>}
      {!busy && !optionsError && !groups.length && <div className="css-empty">Chưa có lớp học viên. Hãy tạo lớp và phân học viên vào lớp trước.</div>}
      {!loadingOptions && !loading && currentReport && <>
        {!currentReport.curriculum && <Alert severity="warning">Lớp chưa được gán chương trình đào tạo. Hãy chọn CTĐT cho lớp để xem đầy đủ các học phần.</Alert>}
        {currentReport.curriculum && !subjects.length && <Alert severity="info">Chương trình đào tạo chưa có học phần.</Alert>}
        <TableContainer className="css-table-scroll">
          <ResizableTable columns={columns} storageKey="report-class-score-summary-widths" freezeThrough="firstName" columnFilter={summaryColumnFilter}>
            <TableBody>
              {!displayedSummaryRows.length && <TableRow><TableCell colSpan={columns.length} align="center" sx={{ py: 5 }}>{debouncedSearch ? "Không có học viên phù hợp với tìm kiếm." : "Lớp chưa có học viên."}</TableCell></TableRow>}
              {displayedSummaryRows.map((row, index) => {
                const name = personNameParts(row);
                const detailPath = row.admissionRecordId ? `${currentReport.group.program === "doctoral" ? "/plan/admission-records" : "/masters/admitted-records"}/${row.admissionRecordId}?tab=grades&classGroupId=${currentReport.group.id}` : null;
                const studentInfo = value => detailPath ? <Link className="css-student-link" to={detailPath} title={`Xem bảng điểm của ${row.fullName || row.code}`}>{value}</Link> : value;
                return <TableRow key={row.participantId} sx={{ height: 42 }} hover selected={selectedId === row.participantId} onClick={() => setSelectedId(row.participantId)}>
                  <TableCell align="center">{((currentReport.page || page) - 1) * PAGE_SIZE + index + 1}</TableCell>
                  <TableCell title={row.code} sx={{ fontWeight: 600 }}>{studentInfo(row.code || "—")}</TableCell>
                  <TableCell title={name.familyAndMiddle}>{studentInfo(name.familyAndMiddle)}</TableCell>
                  <TableCell title={name.givenName}>{studentInfo(name.givenName)}</TableCell>
                  <TableCell align="center">{studentInfo(displayGradeDate(row.dob))}</TableCell>
                  <TableCell align="center">{studentInfo(row.gender || "—")}</TableCell>
                  {subjects.map(subject => {
                    const entry = row.scores?.[subject.id];
                    return <TableCell key={subject.id} align="center" className={entry?.result === "failed" ? "css-failed" : entry?.result === "exempt" ? "css-exempt" : ""}>{scoreSummaryValue(entry)}</TableCell>;
                  })}
                </TableRow>;
              })}
              {currentReport.rows.length > 0 && Array.from({ length: Math.max(0, PAGE_SIZE - currentReport.rows.length) }, (_, index) => (
                <TableRow key={`empty-${index}`} aria-hidden="true" sx={{ height: 42, "@media print": { display: "none" } }}>
                  {columns.map(column => <TableCell key={column.key} />)}
                </TableRow>
              ))}
            </TableBody>
          </ResizableTable>
        </TableContainer>
        <ListPagination aria-label="Phân trang học viên" count={currentReport.total}
          page={(currentReport.page || page) - 1} pageSize={PAGE_SIZE} onPageChange={next => setPage(next + 1)}
          disabled={busy || exporting} recordLabel="học viên" showSinglePageSummary />
      </>}
      </Paper>
    </section>
    {transcriptOpen && <LearnerTranscriptDialog key={classGroupId} classGroupId={classGroupId} onClose={() => setTranscriptOpen(false)} />}
  </FeatureLayout>;
}
