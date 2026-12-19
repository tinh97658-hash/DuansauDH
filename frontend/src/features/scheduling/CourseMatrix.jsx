import { ArrowRightIcon, CalendarDaysIcon, CheckIcon, ChevronLeftIcon, ChevronRightIcon, ClockIcon, Square3Stack3DIcon, Squares2X2Icon, TableCellsIcon, ViewColumnsIcon } from "../../components/AppIcons";
import { MenuItem } from "@mui/material";
import FilterSearchField from "../../components/FilterSearchField";
import FilterSelectField from "../../components/FilterSelectField";
import InlineReportExport from "../../components/InlineReportExport";
import { useReportExport } from "../../components/ReportExportContext";
import { usePermissions } from "../accounts/usePermissions";
import IntakeRoundSelect, { matchesIntakeRound } from "../../components/IntakeRoundSelect";
import React, { useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { api, groupsOf, labelOf, Notice, offeringTitle, rows, subjectLabel, unique, useLoad } from "./shared";
import { getBusinessTodayKey } from "../../utils/schedulingCalendar";
import OfferingDetails from "./OfferingDetails";
import OfferingDeleteButton from "./OfferingDeleteButton";
import { disciplineOptionLabel, disciplinesFromMajors, majorsForDiscipline } from "../../utils/disciplineScope";
import { useAppearanceSettings } from "../../context/AppearanceSettings";

const vietnameseNameCollator = new Intl.Collator("vi", { sensitivity: "base", numeric: true });
const COHORT_WINDOW_SIZE = 4;

function scheduleCategory(offering) {
  if (offering.status === "completed") return "completed";
  return (offering.sessionSummary?.totalCount || 0) > 0 ? "scheduled" : "unscheduled";
}

function subjectName(offering) {
  return offering.subject?.name || offering.subject?.code || offeringTitle(offering) || "";
}

function plannedDateDistance(offering, todayKey) {
  const date = offering.sessionSummary?.nextSessionDate
    || offering.sessionSummary?.nearestSessionDate
    || offering.sessionSummary?.firstPlannedSessionDate;
  const dateValue = Date.parse(`${date || ""}T12:00:00Z`);
  const todayValue = Date.parse(`${todayKey}T12:00:00Z`);
  return Number.isFinite(dateValue) && Number.isFinite(todayValue)
    ? Math.abs(dateValue - todayValue)
    : Number.POSITIVE_INFINITY;
}

export function sortCourseOfferings(offerings, todayKey = getBusinessTodayKey()) {
  const rank = { unscheduled: 0, scheduled: 1, completed: 2 };
  return [...offerings].sort((left, right) => {
    const leftCategory = scheduleCategory(left);
    const rightCategory = scheduleCategory(right);
    const categoryOrder = rank[leftCategory] - rank[rightCategory];
    if (categoryOrder !== 0) return categoryOrder;

    if (leftCategory === "scheduled") {
      const dateOrder = plannedDateDistance(left, todayKey) - plannedDateDistance(right, todayKey);
      if (dateOrder !== 0) return dateOrder;
    }

    return vietnameseNameCollator.compare(subjectName(left), subjectName(right));
  });
}

export default function CourseMatrix({ user }) {
  const { can } = usePermissions();
  const navigate = useNavigate();
  const [majorId, setMajor] = useState("");
  const [disciplineId, setDiscipline] = useState("");
  const [scheduleState, setScheduleState] = useState("all");
  const [intakeRound, setIntakeRound] = useState("");
  const [year, setYear] = useState("");
  const [query, setQuery] = useState("");
  const [viewMode, setViewMode] = useState("board"); // "board" | "pivot"
  const [detailOffering, setDetailOffering] = useState(null);

  const canEdit = can("scheduling.write");
  const canDelete = can("scheduling.organize");
  const offerings = useLoad(async signal => rows(await api.get("/scheduling/course-offerings?program=masters", { signal })), []);
  const majors = useLoad(async signal => rows(await api.get("/system/majors?program=masters", { signal })), []);
  const disciplines = useMemo(() => disciplinesFromMajors(majors.data || []), [majors.data]);
  const visibleMajors = useMemo(() => majorsForDiscipline(majors.data || [], disciplineId), [disciplineId, majors.data]);
  const visibleMajorIds = useMemo(() => new Set(visibleMajors.map((major) => major.id)), [visibleMajors]);

  const all = useMemo(
    () => (offerings.data || []).filter((offering) => offering.status !== "completed"),
    [offerings.data]
  );

  // Filter logic (keep scope-only subset so KPI counts stay informative when switching status pills)
  const scopeFiltered = useLoadOfferings(all, disciplineId, visibleMajorIds, majorId, year, intakeRound, "all", query);
  const filtered = useMemo(
    () => scheduleState === "all" ? scopeFiltered : scopeFiltered.filter((offering) => scheduleCategory(offering) === scheduleState),
    [scopeFiltered, scheduleState]
  );
  const offeringMajorIds = new Set(filtered.flatMap(groupsOf).map((group) => group.majorId || group.major?.id));
  const reportMajors = visibleMajors.filter((major) => majorId ? major.id === majorId : offeringMajorIds.has(major.id));
  const reportScope = reportMajors.map((major) => major.code ? `${major.name} (${major.code})` : major.name).join(", ");
  useReportExport(() => ({ title: "Ma trận lớp học phần", metadata: [["Khóa", year || "Tất cả"], ["Đợt", intakeRound || "Tất cả"], ["Tìm kiếm", query || "Tất cả"], ["Phạm vi", reportScope || "Không có chuyên ngành phù hợp"]],
    sections: [{ title: "Danh sách lớp học phần", headers: ["STT", "Mã HP", "Học phần", "TC", "Lớp học phần", "Lớp/nhóm", "Khóa", "Số HV", "Tình trạng xếp lịch", "Số buổi đã học"],
      rows: sortCourseOfferings(filtered).map((offering, index) => [index + 1, offering.subject?.code, offering.subject?.name, offering.subject?.credits,
        offeringTitle(offering), labelOf(offering), unique(groupsOf(offering).map(group => group.academicYear)).join(", "), offering.participantCount || 0,
        scheduleCategory(offering) === "unscheduled" ? "Chưa xếp lịch" : "Đã xếp lịch", offering.sessionSummary?.heldCount || 0]) }] }), offerings.loading || !!offerings.error);

  // Cohorts calculation
  const allGroups = useMemo(() => all.flatMap(groupsOf), [all]);
  const allCohorts = useMemo(() => {
    return unique(allGroups.map((group) => group.academicYear).filter(Boolean))
      .sort((a, b) => b.localeCompare(a, "vi", { numeric: true }));
  }, [allGroups]);

  // KPIs
  const kpis = useMemo(() => {
    let unscheduled = 0;
    let scheduled = 0;
    let crossCohort = 0;

    for (const offering of scopeFiltered) {
      const cohorts = unique(groupsOf(offering).map((g) => g.academicYear).filter(Boolean));
      if (cohorts.length > 1) crossCohort++;
      if (scheduleCategory(offering) === "unscheduled") {
        unscheduled++;
      } else {
        scheduled++;
      }
    }
    return {
      total: scopeFiltered.length,
      unscheduled,
      scheduled,
      crossCohort,
    };
  }, [scopeFiltered]);

  const displayedCohorts = useMemo(() => {
    if (year) return [year];
    return unique(filtered.flatMap(groupsOf).map((group) => group.academicYear).filter(Boolean))
      .sort((a, b) => b.localeCompare(a, "vi", { numeric: true }));
  }, [filtered, year]);

  const openSchedule = (offeringId) => {
    navigate(`/masters/schedule?offeringId=${offeringId}`);
  };

  const refresh = () => {
    offerings.reload();
  };

  return (
    <section className="sl-workspace sl-matrix-workspace" aria-label="Ma trận lớp học phần theo khóa">
      <div className="sl-matrix-toolbar">
        <div className="sl-matrix-top-row">
          <div className="sl-matrix-kpi-bar" role="region" aria-label="Chỉ số tổng quan">
            <button
              type="button"
              className={`sl-matrix-kpi kpi-info ${scheduleState === "all" ? "is-active" : ""}`}
              aria-pressed={scheduleState === "all"}
              onClick={() => setScheduleState("all")}
            >
              <span>Tất cả</span>
              <strong>{kpis.total}</strong>
            </button>
            <button
              type="button"
              className={`sl-matrix-kpi kpi-warn ${scheduleState === "unscheduled" ? "is-active" : ""}`}
              aria-pressed={scheduleState === "unscheduled"}
              onClick={() => setScheduleState((prev) => prev === "unscheduled" ? "all" : "unscheduled")}
            >
              <i className="sl-kpi-dot dot-warn" aria-hidden="true" />
              <span>Chưa xếp lịch</span>
              <strong>{kpis.unscheduled}</strong>
            </button>
            <button
              type="button"
              className={`sl-matrix-kpi kpi-progress ${scheduleState === "scheduled" ? "is-active" : ""}`}
              aria-pressed={scheduleState === "scheduled"}
              onClick={() => setScheduleState((prev) => prev === "scheduled" ? "all" : "scheduled")}
            >
              <i className="sl-kpi-dot dot-scheduled" aria-hidden="true" />
              <span>Đã xếp lịch</span>
              <strong>{kpis.scheduled}</strong>
            </button>
            {kpis.crossCohort > 0 && (
              <div className="sl-matrix-kpi kpi-cross">
                <span>Liên khóa</span>
                <strong>{kpis.crossCohort}</strong>
              </div>
            )}
          </div>

          <div className="sl-matrix-action-controls">
            <FilterSearchField
              id="matrix-search-input"
              label=""
              inputLabel="Tìm kiếm"
              placeholder="Tìm tên lớp, mã môn..."
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              sx={{ flex: "1 1 180px", minWidth: "min(100%, 170px)", maxWidth: { lg: 260 }, "& .MuiOutlinedInput-root": { minHeight: 36 } }}
            />
            <div className="sl-matrix-view-toggle" aria-label="Kiểu hiển thị">
              <button
                type="button"
                className={viewMode === "board" ? "active" : ""}
                onClick={() => setViewMode("board")}
                aria-pressed={viewMode === "board"}
              >
                <ViewColumnsIcon aria-hidden="true" /> Dạng cột theo khóa
              </button>
              <button
                type="button"
                className={viewMode === "pivot" ? "active" : ""}
                onClick={() => setViewMode("pivot")}
                aria-pressed={viewMode === "pivot"}
              >
                <TableCellsIcon aria-hidden="true" /> Bảng ma trận môn
              </button>
            </div>
            <InlineReportExport height={36} />
          </div>
        </div>

        <div className="sl-matrix-filters app-filter-toolbar">
          <FilterSelectField
            id="matrix-discipline-filter"
            label="Ngành"
            value={disciplineId}
            onChange={(e) => { setDiscipline(e.target.value); setMajor(""); }}
            sx={{ flex: "1.2 1 170px", minWidth: 155 }}
          >
            <MenuItem value="">Tất cả ngành</MenuItem>
            {disciplines.map((discipline) => <MenuItem key={discipline.id} value={discipline.id}>{disciplineOptionLabel(discipline)}</MenuItem>)}
          </FilterSelectField>
          <FilterSelectField
            id="matrix-major-filter"
            label="Chuyên ngành"
            value={majorId}
            onChange={(e) => setMajor(e.target.value)}
            sx={{ flex: "1.4 1 195px", minWidth: 175 }}
          >
            <MenuItem value="">Tất cả chuyên ngành</MenuItem>
            {visibleMajors.map((major) => (
              <MenuItem key={major.id} value={major.id}>
                {major.name}
              </MenuItem>
            ))}
          </FilterSelectField>
          <FilterSelectField
            id="matrix-year-filter"
            label="Khóa / năm học"
            value={year}
            onChange={(e) => { setYear(e.target.value); setIntakeRound(""); }}
            sx={{ flex: "0.9 1 140px", minWidth: 130 }}
          >
            <MenuItem value="">Tất cả khóa</MenuItem>
            {allCohorts.map((cohort) => <MenuItem key={cohort} value={cohort}>Khóa {cohort}</MenuItem>)}
          </FilterSelectField>
          <IntakeRoundSelect year={year} value={intakeRound} rows={allGroups} onChange={setIntakeRound} sx={{ flex: "0.95 1 140px", minWidth: 130 }} />
          <FilterSelectField
            id="matrix-status-filter"
            label="Tình trạng lịch"
            value={scheduleState}
            onChange={(e) => setScheduleState(e.target.value)}
            sx={{ flex: "1 1 155px", minWidth: 145 }}
          >
            <MenuItem value="all">Tất cả tình trạng</MenuItem>
            <MenuItem value="scheduled">Đã xếp lịch</MenuItem>
            <MenuItem value="unscheduled">Chưa xếp lịch</MenuItem>
          </FilterSelectField>
        </div>
      </div>

      <div className="sl-matrix-content">
        {viewMode === "pivot" && (
          <div className="sl-matrix-content-head">
            <h2>Đối chiếu học phần giữa các khóa</h2>
            <span className="sl-matrix-display-count">{filtered.length} / {all.length} lớp học phần</span>
          </div>
        )}

        {/* Main Content Area */}
        <div className="sl-matrix-body">
          {offerings.loading ? (
            <Notice>Đang tải dữ liệu lớp học phần...</Notice>
          ) : offerings.error ? (
            <Notice error={offerings.error} />
          ) : filtered.length === 0 && (viewMode === "board" || all.length === 0) ? (
            <Notice>Không tìm thấy lớp học phần phù hợp với bộ lọc hiện tại.</Notice>
          ) : viewMode === "board" ? (
            <div className="sl-matrix-board">
              {displayedCohorts.map((cohort) => {
                const cohortOfferings = filtered.filter((offering) =>
                  groupsOf(offering).some((group) => group.academicYear === cohort)
                );
                return (
                  <CohortColumn
                    key={cohort}
                    cohortYear={cohort}
                    title={`Khóa ${cohort}`}
                    subtitle={`${cohortOfferings.length} lớp học phần`}
                    offerings={cohortOfferings}
                    canEdit={canEdit}
                    canDelete={canDelete}
                    onChanged={refresh}
                    fourColumns={Boolean(year)}
                    onSelectOffering={openSchedule}
                    onViewDetails={setDetailOffering}
                  />
                );
              })}
            </div>
          ) : (
            <PivotMatrixView
              key={`${year}|${allCohorts.join("|")}`}
              offerings={filtered}
              cohorts={allCohorts}
              selectedYear={year}
              canEdit={canEdit}
              canDelete={canDelete}
              onChanged={refresh}
              onSelectOffering={openSchedule}
              onViewDetails={setDetailOffering}
            />
          )}
        </div>
      </div>

      {/* Offering Details Drawer Modal */}
      {detailOffering && (
        <OfferingDetails
          offering={detailOffering}
          user={user}
          onClose={() => setDetailOffering(null)}
          onSaved={refresh}
          onSelect={(item) => openSchedule(item.id)}
        />
      )}
    </section>
  );
}

// Sub-component: Column for a single Cohort
function CohortColumn({ title, subtitle, offerings, canEdit, canDelete, onChanged, fourColumns, onSelectOffering, onViewDetails }) {
  const orderedOfferings = sortCourseOfferings(offerings);
  return (
    <div className="sl-matrix-col" role="region" aria-label={title}>
      <div className="sl-matrix-col-header">
        <div>
          <h3>{title}</h3>
          <span>{subtitle}</span>
        </div>
      </div>

      <div className={`sl-matrix-col-cards ${fourColumns ? "sl-matrix-col-cards-four" : ""}`}>
        {offerings.length === 0 ? (
          <div className="sl-matrix-empty-col">Không có lớp học phần nào</div>
        ) : (
          orderedOfferings.map((offering) => (
            <OfferingCard
              key={offering.id}
              offering={offering}
              canEdit={canEdit}
              canDelete={canDelete}
              onChanged={onChanged}
              onSelectOffering={onSelectOffering}
              onViewDetails={onViewDetails}
            />
          ))
        )}
      </div>
    </div>
  );
}

// Sub-component: Card for an offering in the matrix
function OfferingCard({ offering, canEdit, canDelete, onChanged, onSelectOffering, onViewDetails }) {
  const groups = groupsOf(offering);
  const cohorts = unique(groups.map((g) => g.academicYear).filter(Boolean));
  const category = scheduleCategory(offering);
  const isCommon = offering.subject?.subjectType === "KC" || offering.subject?.allowCrossMajor;
  const code = offering.subject?.code || "";

  return (
    <article className={`sl-matrix-card card-${category}`}>
      <button
        type="button"
        className="sl-matrix-card-detail-trigger"
        onClick={() => onViewDetails(offering)}
        aria-label={`Xem chi tiết ${offeringTitle(offering)}`}
      />
      <div className="sl-matrix-card-top">
        <div className="sl-matrix-card-eyebrow">
          {code && <code className="sl-matrix-code">{code}</code>}
          {isCommon && <span className="sl-matrix-subtle-tag">Môn chung</span>}
          <CrossCohortBadge cohorts={cohorts} />
        </div>
        {(canDelete || canEdit) && (
          <div className="sl-matrix-card-menu">
            <OfferingDeleteButton offering={offering} compact onDeleted={onChanged} onScheduleDeleted={onChanged} />
          </div>
        )}
      </div>
      <strong className="sl-matrix-card-title">
        {offeringTitle(offering)}
      </strong>
      <div className="sl-matrix-card-subline">
        <span>{groups.length} lớp/nhóm · {offering.participantCount ?? 0} HV</span>
      </div>
      <div className="sl-matrix-card-meta">
        <OfferingStatus offering={offering} />
        {canEdit && (offering.canWriteSchedule ?? offering.scopeWritable) !== false && offering.status === "active" && (
          <button
            type="button"
            className={`sl-matrix-schedule-link ${category === "unscheduled" ? "is-priority" : ""}`}
            onClick={() => onSelectOffering(offering.id)}
          >
            Xếp lịch <ArrowRightIcon fontSize="inherit" />
          </button>
        )}
      </div>
    </article>
  );
}

function OfferingStatus({ offering }) {
  const category = scheduleCategory(offering);
  const summary = offering.sessionSummary || {};
  const held = summary.heldCount || 0;
  const total = summary.totalCount || 0;
  const remaining = Math.max(0, total - held - (summary.notHeldCount || 0));
  const planned = Math.max(1, held + remaining);
  const pct = Math.min(100, Math.round((held / planned) * 100));

  if (category === "scheduled") {
    return (
      <div className="sl-matrix-progress">
        <div className="sl-matrix-progress-text">
          <span className={held > 0 ? "is-held" : ""}>Đã học {held}/{held + remaining} buổi</span>
          {remaining > 0 && <small>· sắp tới {remaining}</small>}
        </div>
        <div className="sl-matrix-progress-track" aria-hidden="true">
          <span className={`sl-matrix-progress-fill ${held > 0 ? "is-held" : ""}`} style={{ width: `${held > 0 ? pct : 0}%` }} />
        </div>
      </div>
    );
  }
  return (
    <span className={`sl-matrix-status status-${category}`}>
      <i className="sl-status-dot" aria-hidden="true" />
      {category === "completed" ? "Hoàn thành" : "Chưa xếp lịch"}
    </span>
  );
}

function CrossCohortBadge({ cohorts }) {
  if (cohorts.length <= 1) return null;
  const label = [...cohorts].sort((a, b) => b.localeCompare(a, "vi", { numeric: true })).join(" · ");
  return <span className="sl-matrix-cross-tag" title={`Một lớp học phần ghép các khóa: ${label}`}>GHÉP {label}</span>;
}

// Sub-component: Pivot Matrix View (Subjects x Cohorts)
function PivotMatrixView({ offerings, cohorts, selectedYear, canEdit, canDelete, onChanged, onSelectOffering, onViewDetails }) {
  const textScale = (useAppearanceSettings()?.fontSize || 100) / 100;
  // Page through real cohorts only; missing years must not become empty columns.
  // Reset only when the source cohorts or explicit year selection change.
  const [windowStart, setWindowStart] = useState(0);
  const actualCohorts = unique(cohorts.filter((cohort) => /^[1-9]\d{3}$/.test(cohort)))
    .sort((a, b) => b.localeCompare(a, "vi", { numeric: true }));
  const lastStart = selectedYear ? 0 : Math.max(0, actualCohorts.length - COHORT_WINDOW_SIZE);
  const visibleCohorts = selectedYear
    ? [selectedYear]
    : actualCohorts.slice(windowStart, windowStart + COHORT_WINDOW_SIZE);

  if (visibleCohorts.length === 0) {
    return <Notice>Chưa có khóa / năm học dạng năm hợp lệ để hiển thị ma trận.</Notice>;
  }

  // Extract distinct subjects
  const subjectsMap = new Map();
  for (const offering of offerings) {
    if (offering.subject && !subjectsMap.has(offering.subject.id)) {
      subjectsMap.set(offering.subject.id, offering.subject);
    }
  }
  const subjects = [...subjectsMap.values()].sort((a, b) =>
    (a.code || "").localeCompare(b.code || "", "vi")
  );
  const pivotMinWidth = 240 + 48 + (selectedYear ? 660 : visibleCohorts.length * 210);

  return (
    <div className="sl-matrix-pivot">
      {lastStart > 0 && (
        <div className="sl-matrix-cohort-window" role="group" aria-label="Chuyển khoảng khóa">
          {windowStart > 0 && (
            <button type="button" aria-label="Xem khóa mới hơn"
              onClick={() => setWindowStart((start) => Math.max(0, start - 1))}><ChevronLeftIcon fontSize="inherit" /></button>
          )}
          <span aria-live="polite">Khóa {visibleCohorts[0]} – {visibleCohorts[visibleCohorts.length - 1]}</span>
          {windowStart < lastStart && (
            <button type="button" aria-label="Xem khóa cũ hơn"
              onClick={() => setWindowStart((start) => Math.min(lastStart, start + 1))}><ChevronRightIcon fontSize="inherit" /></button>
          )}
        </div>
      )}
      <div className="sl-matrix-pivot-wrap">
        <table className={`sl-matrix-pivot-table ${selectedYear ? "sl-matrix-pivot-table-selected-year" : ""}`} aria-label="Ma trận học phần theo khóa" style={{
          minWidth: `${pivotMinWidth * textScale}px`,
          "--sl-pivot-subject-width": `${240 * textScale}px`,
          "--sl-pivot-credits-width": `${48 * textScale}px`,
          "--sl-pivot-print-width": `${pivotMinWidth}px`,
        }}>
          <colgroup>
            <col className="sl-pivot-subj-track" />
            <col className="sl-pivot-credits-track" />
            {visibleCohorts.map((cohort) => (
              <col key={cohort} />
            ))}
          </colgroup>
          <thead>
            <tr>
              <th scope="col" className="sl-pivot-subj-col">HỌC PHẦN</th>
              <th scope="col" className="sl-pivot-credits-col">TC</th>
              {visibleCohorts.map((cohort) => (
                <th scope="col" key={cohort} className="sl-pivot-cohort-col">
                  KHÓA {cohort}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {subjects.length === 0 && (
              <tr><td colSpan={visibleCohorts.length + 2}>
                <Notice>Không tìm thấy lớp học phần phù hợp với bộ lọc hiện tại.</Notice>
              </td></tr>
            )}
            {subjects.map((subject) => (
              <tr key={subject.id}>
                <td className="sl-pivot-subj-cell">
                  <div className="sl-pivot-subject-code">
                    <strong>{subject.code}</strong>
                    {(subject.subjectType === "KC" || subject.allowCrossMajor) && (
                      <span className="sl-matrix-common-tag">
                        Môn chung
                      </span>
                    )}
                  </div>
                  <span>{subject.name}</span>
                </td>
                <td className="sl-pivot-credits-cell">
                  {subject.credits ?? subject.creditCount ?? 3}
                </td>
                {visibleCohorts.map((cohort) => {
                  const cellOfferings = offerings.filter(
                    (o) =>
                      o.subjectId === subject.id &&
                      groupsOf(o).some((g) => g.academicYear === cohort)
                  );
                  return (
                    <td key={cohort} className="sl-pivot-cell">
                      {cellOfferings.length === 0 ? (
                        <span className="sl-pivot-empty">—</span>
                      ) : (
                        <div
                          className={`sl-pivot-cell-offerings ${(selectedYear || visibleCohorts.length === 1) ? "sl-pivot-cell-offerings-single-year" : ""}`}
                          role={selectedYear ? "group" : undefined}
                          aria-label={selectedYear ? `Lưới lớp học phần khóa ${selectedYear}` : undefined}
                        >
                          {cellOfferings.map((offering) => {
                            const summary = offering.sessionSummary || {};
                            const total = summary.totalCount || 0;
                            const groups = groupsOf(offering);
                            const linkedCohorts = unique(groups.map((group) => group.academicYear).filter(Boolean));
                            const linkedGroupLabel = groups
                              .map((group) => group.code || group.name)
                              .filter(Boolean)
                              .join(" · ");
                            return (
                                <div
                                  key={offering.id}
                                  className={`sl-pivot-mini-card card-${scheduleCategory(offering)}`}
                                >
                                <button
                                  type="button"
                                  className="sl-pivot-card-detail-trigger"
                                  onClick={() => onViewDetails(offering)}
                                  aria-label={`Xem chi tiết ${offeringTitle(offering)}`}
                                />
                                <strong className="sl-pivot-card-title" title={offeringTitle(offering)}>
                                  {offeringTitle(offering)}
                                </strong>
                                {selectedYear && (
                                  <span className="sl-pivot-card-groups" title={linkedGroupLabel || "Chưa có lớp/nhóm"}>
                                    {linkedGroupLabel || "Chưa có lớp/nhóm"}
                                  </span>
                                )}
                                <span className="sl-pivot-card-meta">{groups.length} lớp/nhóm · {offering.participantCount ?? 0} HV</span>
                                <CrossCohortBadge cohorts={linkedCohorts} />
                                <div className="sl-pivot-card-stats">
                                  <OfferingStatus offering={offering} />
                                  <div className="sl-pivot-card-actions">
                                    {(canDelete || canEdit) && <OfferingDeleteButton offering={offering} compact
                                      onDeleted={onChanged} onScheduleDeleted={onChanged} />}
                                    {canEdit && (offering.canWriteSchedule ?? offering.scopeWritable) !== false && offering.status === "active" && (
                                      <button
                                        type="button"
                                        className="sl-pivot-schedule-btn sl-matrix-schedule-link"
                                        onClick={() => onSelectOffering(offering.id)}
                                      >
                                        {total ? "Xếp thêm" : "Xếp lịch"} <ArrowRightIcon fontSize="inherit" />
                                      </button>
                                    )}
                                  </div>

                                </div>
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

// Hook helper for filtering offerings
function useLoadOfferings(all, disciplineId, visibleMajorIds, majorId, year, intakeRound, scheduleState, query) {
  return useMemo(() => {
    return all.filter((offering) => {
      const groups = groupsOf(offering);
      const matchesScope = !(disciplineId || majorId || year || intakeRound) || groups.some(g => (!disciplineId || visibleMajorIds.has(g.majorId || g.major?.id))
        && (!majorId || (g.majorId || g.major?.id) === majorId) && (!year || g.academicYear === year) && matchesIntakeRound(g, intakeRound));
      const matchesScheduleState = scheduleState === "all" || scheduleCategory(offering) === scheduleState;
      const searchStr = `${offering.name || ""} ${offering.subject?.code || ""} ${offering.subject?.name || ""} ${labelOf(offering)}`.toLowerCase();
      const matchesQuery = !query.trim() || searchStr.includes(query.trim().toLowerCase());
      return matchesScope && matchesScheduleState && matchesQuery;
    });
  }, [all, disciplineId, visibleMajorIds, majorId, year, intakeRound, scheduleState, query]);
}

