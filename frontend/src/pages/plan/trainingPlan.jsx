import { ArrowUpTrayIcon, DocumentCheckIcon, BookOpenIcon, CheckCircleIcon, LightBulbIcon, PencilSquareIcon, PlusIcon, QueueListIcon, RectangleStackIcon, StopIcon, TrashIcon, XMarkIcon } from "../../components/AppIcons";
import SubjectImportDialog from "../../features/plan/SubjectImportDialog";
import { usePermissions } from "../../features/accounts/usePermissions";
import useTrainingYears from "../../hooks/useTrainingYears";
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import axios from "axios";
import { toast } from "react-toastify";
import "react-toastify/dist/ReactToastify.css";
import {
  Alert, Box, Button, Checkbox, Chip, CircularProgress,
  Divider, FormControl, FormControlLabel,
  IconButton, MenuItem, Paper, Select, Stack, Switch, Tab, Tabs,
  Table, TableBody, TableCell, TableContainer, TableHead, TableRow, TextField,
  Tooltip, Typography,
} from "@mui/material";
import { API_BASE_URL } from "../../config/http";
import FeatureLayout from "../../components/FeatureLayout";
import InlineReportExport from "../../components/InlineReportExport";
import FilterSearchField from "../../components/FilterSearchField";
import FilterSelectField from "../../components/FilterSelectField";
import SubjectSharingCheckbox from "../../components/SubjectSharingCheckbox";
import { sharedSubjectName } from "../../utils/subjectSharing";
import AppDialog from "../../components/AppDialog";
import ConfirmDialog from "../../components/ConfirmDialog";
import { getMockConfirmResult } from "../../utils/confirmHelper";
import { notifySubjectCatalogChanged, useSubjectCatalogRevision } from "../../utils/subjectCatalog";
import { findSubjectCodeConflict, subjectDuplicateMessage } from "../../utils/subjectIdentity";
import { disciplineOptionLabel, disciplinesFromMajors, majorDisciplineId, majorsForDiscipline } from "../../utils/disciplineScope";
import {
  compactClassCodes, countGroupClasses, groupCurriculumsByYear,
  normalizeSubjectName, suggestCurriculumCode,
} from "./trainingPlan.logic";

const SUBJECT_TYPES = [
  { value: "KC", label: "Kiến thức chung", color: "#173E75" },
  { value: "CS", label: "Kiến thức ngành", color: "#00658A" },
  { value: "CN", label: "Kiến thức chuyên ngành", color: "#137B3B" },
  { value: "TT", label: "Thực tập", color: "#B86216" },
  { value: "TN", label: "Tốt nghiệp", color: "#607486" },
];

const currentYear = new Date().getFullYear();
const subjectNameCollator = new Intl.Collator('vi', { sensitivity: 'base', numeric: true });
// Used by the curriculum creation dialog; the top-level year filter is intentionally hidden.
const LEVELS = [
  { value: "masters", label: "Thạc sĩ" },
  { value: "doctoral", label: "Tiến sĩ" },
];

const initialSubjectDraft = (nextSortOrder = 1, isCommon = false) => ({
  codeNumber: "",
  codeText: "",
  name: "",
  credits: 3,
  majorAssignment: true,
  subjectType: isCommon ? "KC" : "CN",
  isRequired: true,
  sortOrder: nextSortOrder,
  active: true,
  allowCrossMajor: isCommon,
  sharedMajorIds: [],
  canonicalSubjectId: null,
});

const capitalizeFirstCharacter = (value = "") => {
  const firstCharacterIndex = value.search(/\S/);
  if (firstCharacterIndex < 0) return value;
  return `${value.slice(0, firstCharacterIndex)}${value[firstCharacterIndex].toLocaleUpperCase("vi-VN")}${value.slice(firstCharacterIndex + 1)}`;
};

const initialCurriculumForm = (year = String(currentYear), major = null) => ({
  applicableFromYear: year,
  code: major ? `CT-${year}-${String(major.id || "").slice(0, 8).toUpperCase()}` : `CT-NGANH-${year}`,
  name: major ? `Chương trình đào tạo ${major.name || ""} - Khóa ${year}` : `Chương trình đào tạo - Khóa ${year}`,
  autoPopulateFromCatalog: true,
  note: "",
});

const cellInputSx = {
  "& .MuiInputBase-root": {
    height: 32,
    fontSize: 13,
    bgcolor: "#ffffff",
    borderRadius: "2px",
  },
  "& .MuiOutlinedInput-input": {
    py: "4px",
    px: "8px",
  },
  "& .MuiOutlinedInput-notchedOutline": {
    top: 0,
  },
  "& .MuiOutlinedInput-notchedOutline legend": {
    display: "none",
  },
};

const TrainingPlan = () => {
  const years = useTrainingYears(String(currentYear));
  const catalogRevision = useSubjectCatalogRevision(false);
  // Global Filters
  const [majors, setMajors] = useState([]);
  const year = String(currentYear);
  const [level, setLevel] = useState("masters");
  const [disciplineId, setDisciplineId] = useState("");
  const [majorId, setMajorId] = useState("");
  const [tab, setTab] = useState(0); // 0: Học phần chuyên ngành, 1: Lớp học & Chương trình đào tạo
  const { can } = usePermissions();
  const isAdmin = can("plan.manage");
  const [loading, setLoading] = useState(false);

  // Data
  const [subjects, setSubjects] = useState([]);
  const [programSubjects, setProgramSubjects] = useState([]);
  const [curriculums, setCurriculums] = useState([]);
  const [curriculumId, setCurriculumId] = useState("");
  // CTĐT của khóa đang chọn
  const [curriculum, setCurriculum] = useState(null);
  const curriculumInUse = curriculum?.subjectsEditable === undefined
    ? (curriculum?.classGroups || []).length > 0
    : !curriculum.subjectsEditable;
  const [curriculumSubjects, setCurriculumSubjects] = useState([]);
  const [curriculumSubjectSearch, setCurriculumSubjectSearch] = useState("");

  // Subject Table State (Excel-like)
  const [subjectSearch, setSubjectSearch] = useState("");
  const [subjectTypeFilter, setSubjectTypeFilter] = useState("ALL");
  const [isAddingSubject, setIsAddingSubject] = useState(false);
  const [subjectImportOpen, setSubjectImportOpen] = useState(false);
  const [subjectDraft, setSubjectDraft] = useState(initialSubjectDraft(1));
  const [editingSubjectId, setEditingSubjectId] = useState(null);
  const [editingSubjectForm, setEditingSubjectForm] = useState(null);
  const [updatingSubjectTypeId, setUpdatingSubjectTypeId] = useState(null);
  const [sharedCodesOpen, setSharedCodesOpen] = useState(false);
  const [sharedCodes, setSharedCodes] = useState([]);
  const [sharedKeepOpen, setSharedKeepOpen] = useState(false);
  const [sharingPromptOpen, setSharingPromptOpen] = useState(false);
  const [sharingPromptSelecting, setSharingPromptSelecting] = useState(false);
  const [sharingPromptMajorIds, setSharingPromptMajorIds] = useState([]);
  const [sharingPromptKeepOpen, setSharingPromptKeepOpen] = useState(false);
  const [sharedExistingSubjectIds, setSharedExistingSubjectIds] = useState(null);
  const firstDraftInputRef = useRef(null);
  const draftRowRef = useRef(null);
  const lastDraftInputRef = useRef(null);
  const [confirmState, setConfirmState] = useState({
    open: false,
    title: "",
    content: "",
    confirmLabel: "Xác nhận",
    cancelLabel: "Hủy",
    confirmColor: "primary",
    onConfirm: null,
  });

  const requestConfirm = ({ title, content, confirmLabel, cancelLabel, confirmColor, onConfirm }) => {
    const mockResult = getMockConfirmResult(content);
    if (mockResult !== null) {
      if (mockResult && onConfirm) {
        onConfirm();
      }
      return;
    }
    setConfirmState({
      open: true,
      title,
      content,
      confirmLabel: confirmLabel || "Xác nhận",
      cancelLabel: cancelLabel || "Hủy",
      confirmColor: confirmColor || "primary",
      onConfirm,
    });
  };

  // Curriculum Creation Dialog State
  const [isCreateCurriculumOpen, setIsCreateCurriculumOpen] = useState(false);
  const [createCurriculumForm, setCreateCurriculumForm] = useState(initialCurriculumForm(String(currentYear)));
  const [curriculumCodeOptions, setCurriculumCodeOptions] = useState([]);
  const [curriculumCodeLoading, setCurriculumCodeLoading] = useState(false);
  const [curriculumCodeEdited, setCurriculumCodeEdited] = useState(false);

  // Curriculum State
  const [matrixSaving, setMatrixSaving] = useState(false);
  const [isAddSubjectsOpen, setIsAddSubjectsOpen] = useState(false);
  const [addSubjectSearch, setAddSubjectSearch] = useState("");
  const [addSubjectTypeFilter, setAddSubjectTypeFilter] = useState("ALL");
  const [selectedCatalogSubjectIds, setSelectedCatalogSubjectIds] = useState([]);
  const [catalogSubjects, setCatalogSubjects] = useState([]);

  const activeScope = useRef({ majorId, level, curriculumId });
  activeScope.current = { majorId, level, curriculumId };
  const requestVersions = useRef({ majors: 0, data: 0, detail: 0 });
  const isCurrentScope = (scope) => activeScope.current.majorId === scope.majorId
    && activeScope.current.level === scope.level;

  // Load Majors
  const selectedMajorId = useRef(majorId);
  selectedMajorId.current = majorId;
  const loadMajors = useCallback(async () => {
    const version = ++requestVersions.current.majors;
    const isCurrent = () => version === requestVersions.current.majors && activeScope.current.level === level;
    try {
      const { data } = await axios.get(`${API_BASE_URL}/plan/training-plan?program=${level}`, { withCredentials: true });
      if (!isCurrent()) return;
      const list = Array.isArray(data) ? data : data.data || [];
      setMajors(list);
      if (list.length > 0) {
        const selected = list.find((m) => m.id === selectedMajorId.current) || list[0];
        setDisciplineId(majorDisciplineId(selected));
        setMajorId(selected.id);
      } else {
        setDisciplineId("");
        setMajorId("");
        setSubjects([]);
        setCurriculums([]);
        setCurriculumId("");
        setCurriculum(null);
        setCurriculumSubjects([]);
      }
    } catch (err) {
      if (!isCurrent()) return;
      toast.error(err.response?.data?.message || "Không thể tải danh sách chuyên ngành");
    }
  }, [level]);

  useEffect(() => {
    loadMajors();
  }, [loadMajors]);

  // Auth Check


  useEffect(() => {
    setSubjects([]);
    setProgramSubjects([]);
    setCatalogSubjects([]);
    setCurriculums([]);
    setCurriculumId("");
    setCurriculum(null);
    setCurriculumSubjects([]);
  }, [majorId, level]);

  // Load each resource independently. A missing curriculum endpoint must not hide
  // a valid subject catalog (the scheduling module consumes that catalog too).
  const loadData = useCallback(async () => {
    const version = ++requestVersions.current.data;
    const scope = { majorId, level };
    const isCurrent = () => version === requestVersions.current.data && isCurrentScope(scope);
    if (!majorId) { setLoading(false); return; }
    setLoading(true);
    try {
      const [subjectsResult, programSubjectsResult, curriculumsResult] = await Promise.allSettled([
        axios.get(`${API_BASE_URL}/plan/subjects?majorId=${majorId}&program=${level}`, { withCredentials: true }),
        axios.get(`${API_BASE_URL}/plan/subjects?program=${level}`, { withCredentials: true }),
        axios.get(`${API_BASE_URL}/plan/curriculums?majorId=${majorId}&program=${level}`, { withCredentials: true }),
      ]);

      if (!isCurrent()) return;
      const fetchedSubjects = subjectsResult.status === "fulfilled" && Array.isArray(subjectsResult.value.data)
        ? subjectsResult.value.data
        : [];
      const fetchedCurriculums = curriculumsResult.status === "fulfilled" && Array.isArray(curriculumsResult.value.data)
        ? curriculumsResult.value.data
        : [];
      setSubjects(fetchedSubjects);
      setProgramSubjects(programSubjectsResult.status === "fulfilled" && Array.isArray(programSubjectsResult.value.data)
        ? programSubjectsResult.value.data
        : []);
      setCurriculums(fetchedCurriculums);
      setCatalogSubjects(fetchedSubjects);

      if (subjectsResult.status === "rejected") {
        const err = subjectsResult.reason;
        toast.error(err.response?.status === 404
          ? "Máy chủ chưa có API danh mục học phần (/plan/subjects). Vui lòng cập nhật và khởi động lại backend."
          : err.response?.data?.message || "Không thể tải danh mục học phần");
      }
      if (curriculumsResult.status === "rejected") {
        const err = curriculumsResult.reason;
        toast.error(err.response?.status === 404
          ? "Máy chủ chưa có API chương trình đào tạo (/plan/curriculums). Danh mục học phần vẫn có thể sử dụng."
          : err.response?.data?.message || "Không thể tải chương trình đào tạo");
      }
      if (fetchedCurriculums.length > 0) {
        setCurriculumId((prev) => {
          if (prev && fetchedCurriculums.some((c) => c.id === prev)) return prev;
          const matchYear = fetchedCurriculums.find((c) => String(c.applicableFromYear) === String(year));
          return matchYear ? matchYear.id : fetchedCurriculums[0].id;
        });
      } else {
        setCurriculumId("");
        setCurriculum(null);
        setCurriculumSubjects([]);
      }
    } catch (err) {
      if (!isCurrent()) return;
      toast.error(err.response?.data?.message || "Không thể tải dữ liệu kế hoạch đào tạo");
    } finally {
      if (isCurrent()) setLoading(false);
    }
  }, [majorId, level, year]);

  useEffect(() => {
    loadData();
  }, [loadData, catalogRevision]);

  // Load detailed curriculum
  const loadCurriculumDetail = useCallback(async (targetCurriculumId) => {
    const cId = targetCurriculumId || curriculumId;
    const scope = { majorId, level };
    const version = ++requestVersions.current.detail;
    const isCurrent = () => version === requestVersions.current.detail && isCurrentScope(scope)
      && activeScope.current.curriculumId === cId;
    if (!cId) {
      setCurriculum(null);
      setCurriculumSubjects([]);
      return;
    }
    try {
      const { data } = await axios.get(`${API_BASE_URL}/plan/curriculums/${cId}`, { withCredentials: true });
      if (!isCurrent()) return;
      setCurriculum(data || null);
      setCurriculumSubjects(Array.isArray(data?.subjects) ? data.subjects : []);
    } catch (err) {
      if (!isCurrent()) return;
      toast.error(err.response?.data?.message || "Không thể tải chương trình đào tạo của khóa");
    }
  }, [curriculumId, majorId, level]);

  useEffect(() => {
    loadCurriculumDetail(curriculumId);
  }, [curriculumId, loadCurriculumDetail, catalogRevision]);

  const publishSubjectCatalogChange = () => {
    const scope = { majorId, level };
    notifySubjectCatalogChanged();
    if (!curriculumId) return;
    loadCurriculumDetail(curriculumId);
    axios.get(`${API_BASE_URL}/plan/curriculums?majorId=${majorId}&program=${level}`, { withCredentials: true })
      .then(({ data }) => { if (isCurrentScope(scope)) setCurriculums(Array.isArray(data) ? data : []); })
      .catch(() => toast.error("Không thể làm mới tổng tín chỉ chương trình đào tạo."));
  };

  // Drafts belong to the current training scope, not the next selected major.
  useEffect(() => {
    setIsAddingSubject(false);
    lastDraftInputRef.current = null;
    setSubjectDraft(initialSubjectDraft(1));
    setEditingSubjectId(null);
    setEditingSubjectForm(null);
    setSharedCodesOpen(false);
    setSharedCodes([]);
    setSharedExistingSubjectIds(null);
    setSharingPromptOpen(false);
    setSharingPromptSelecting(false);
    setSharingPromptMajorIds([]);
  }, [level, disciplineId, majorId]);

  // Auto focus first input when adding draft row
  useEffect(() => {
    if (isAddingSubject && firstDraftInputRef.current) {
      firstDraftInputRef.current.focus();
    }
  }, [isAddingSubject]);

  // Returning from another browser tab should reveal the unfinished entry.
  useEffect(() => {
    if (!isAddingSubject || tab !== 0) return;
    let frame;
    const restoreDraftPosition = () => {
      if (document.visibilityState === "hidden") return;
      window.cancelAnimationFrame(frame);
      frame = window.requestAnimationFrame(() => {
        const row = draftRowRef.current;
        if (!row || document.querySelector('[role="dialog"]')) return;
        const input = row.contains(lastDraftInputRef.current)
          ? lastDraftInputRef.current : firstDraftInputRef.current;
        input?.focus({ preventScroll: true });
        row.scrollIntoView?.({ block: "center", inline: "nearest", behavior: "instant" });
      });
    };
    window.addEventListener("focus", restoreDraftPosition);
    document.addEventListener("visibilitychange", restoreDraftPosition);
    return () => {
      window.cancelAnimationFrame(frame);
      window.removeEventListener("focus", restoreDraftPosition);
      document.removeEventListener("visibilitychange", restoreDraftPosition);
    };
  }, [isAddingSubject, tab]);

  const selectedMajor = useMemo(() => majors.find((m) => m.id === majorId), [majors, majorId]);
  const disciplines = useMemo(() => disciplinesFromMajors(majors), [majors]);
  const filteredMajors = useMemo(
    () => majorsForDiscipline(majors, disciplineId),
    [majors, disciplineId]
  );

  const sharingCandidateMajors = useMemo(
    () => majors.filter((major) => major.id !== majorId && major.active !== false && major.program === level),
    [level, majorId, majors],
  );
  const sharingCandidateMajorIds = useMemo(
    () => new Set(sharingCandidateMajors.map((major) => major.id)),
    [sharingCandidateMajors],
  );

  const shareableExistingSubjects = useMemo(() => {
    const normalizedName = sharedSubjectName(subjectDraft.name);
    const seenMajorIds = new Set();
    return programSubjects.filter((subject) => {
      const matches = sharingCandidateMajorIds.has(subject.majorId)
        && subject.active !== false && subject.program === level
        && sharedSubjectName(subject.name) === normalizedName
        && Number(subject.credits) === Number(subjectDraft.credits || 0)
        && !seenMajorIds.has(subject.majorId);
      if (matches) seenMajorIds.add(subject.majorId);
      return matches;
    });
  }, [programSubjects, sharingCandidateMajorIds, subjectDraft.credits, subjectDraft.name, level]);
  const eligibleSharingMajors = sharingCandidateMajors.filter(major => shareableExistingSubjects.some(subject => subject.majorId === major.id));

  const matchingMajorLabels = useMemo(() => shareableExistingSubjects.map((subject) => {
    const subjectMajor = majors.find((major) => major.id === subject.majorId);
    if (!subjectMajor) return "chuyên ngành khác";
    return subjectMajor.name;
  }), [majors, shareableExistingSubjects]);

  const handleDisciplineChange = (nextDisciplineId) => {
    setDisciplineId(nextDisciplineId);
    const nextMajors = majorsForDiscipline(majors, nextDisciplineId);
    if (!nextMajors.some((major) => major.id === majorId)) setMajorId(nextMajors[0]?.id || "");
  };

  const handleMajorChange = (nextMajorId) => {
    setMajorId(nextMajorId);
    setDisciplineId(majorDisciplineId(majors.find((major) => major.id === nextMajorId)));
  };

  // Nhóm CTĐT theo khóa áp dụng để phân biệt rõ chương trình của từng khóa.
  const curriculumGroups = useMemo(() => groupCurriculumsByYear(curriculums), [curriculums]);

  const requiredCredits = useMemo(
    () => curriculumSubjects.filter((s) => s.isRequired).reduce((total, s) => total + (Number(s.credits) || 0), 0),
    [curriculumSubjects]
  );
  const electiveCredits = useMemo(
    () => curriculumSubjects
      .filter((s) => !s.isRequired)
      .reduce((total, s) => total + (Number(s.credits) || 0), 0),
    [curriculumSubjects]
  );
  const filteredCurriculumSubjects = useMemo(() => {
    const query = curriculumSubjectSearch.trim().toLocaleLowerCase("vi");
    if (!query) return curriculumSubjects;
    return curriculumSubjects.filter((subject) => (
      String(subject.code || "").toLocaleLowerCase("vi").includes(query)
      || String(subject.name || "").toLocaleLowerCase("vi").includes(query)
    ));
  }, [curriculumSubjects, curriculumSubjectSearch]);

  // Available subjects in catalog that are not yet in the active curriculum
  const existingCurriculumSubjectIds = useMemo(
    () => new Set(curriculumSubjects.map((s) => s.subjectId)),
    [curriculumSubjects]
  );
  const availableCatalogSubjects = useMemo(
    () => (catalogSubjects.length > 0 ? catalogSubjects : subjects).filter((s) => !existingCurriculumSubjectIds.has(s.id)),
    [catalogSubjects, subjects, existingCurriculumSubjectIds]
  );
  const filteredAvailableSubjects = useMemo(() => {
    const q = addSubjectSearch.trim().toLowerCase();
    return availableCatalogSubjects.filter((s) => {
      const matchQuery = !q ||
        (s.name || "").toLowerCase().includes(q) ||
        (s.codeText || "").toLowerCase().includes(q) ||
        String(s.codeNumber || "").includes(q);
      const matchType = addSubjectTypeFilter === "ALL" || s.subjectType === addSubjectTypeFilter;
      return matchQuery && matchType;
    });
  }, [availableCatalogSubjects, addSubjectSearch, addSubjectTypeFilter]);

  // Filtered Subjects
  const filteredSubjects = useMemo(() => {
    const q = subjectSearch.trim().toLowerCase();
    const filtered = subjects.filter((s) => {
      const matchQuery = !q || (s.name || "").toLowerCase().includes(q) ||
        (s.codeText || "").toLowerCase().includes(q) ||
        String(s.codeNumber || "").includes(q);
      const matchType = subjectTypeFilter === "ALL" || s.subjectType === subjectTypeFilter;
      return matchQuery && matchType;
    });
    if (selectedMajor?.code?.trim().toUpperCase() !== 'CNTT') return filtered;
    return filtered.sort((a, b) => subjectNameCollator.compare((a.name || '').trim(), (b.name || '').trim())
      || subjectNameCollator.compare(a.codeText || a.code || '', b.codeText || b.code || ''));
  }, [subjects, subjectSearch, subjectTypeFilter, selectedMajor]);

  // Subject Stats
  const subjectStats = useMemo(() => {
    const total = subjects.length;
    const totalCredits = subjects.reduce((sum, s) => sum + (Number(s.credits) || 0), 0);
    return { total, totalCredits };
  }, [subjects]);

  // ==========================================
  // SUBJECT ACTIONS (EXCEL-LIKE INLINE WORKFLOW)
  // ==========================================
  const handleStartAddSubject = () => {
    if (!isAdmin) return;
    if (isAddingSubject) {
      const row = draftRowRef.current;
      const input = row?.contains(lastDraftInputRef.current) ? lastDraftInputRef.current : firstDraftInputRef.current;
      input?.focus({ preventScroll: true });
      row?.scrollIntoView?.({ block: "center", inline: "nearest", behavior: "instant" });
      return;
    }
    const nextOrder = subjects.length > 0 ? Math.max(...subjects.map((s) => Number(s.sortOrder) || 0)) + 1 : 1;
    setSubjectDraft(initialSubjectDraft(nextOrder));
    setIsAddingSubject(true);
  };

  const handleCancelAddSubject = () => {
    setIsAddingSubject(false);
  };

  const handleSaveSubjectDraft = async (
    keepOpenForNext = false,
    counterpartCodes = null,
    { skipSharingPrompt = false, existingSubjectIds = [], combineExisting = false } = {},
  ) => {
    if (!subjectDraft.codeNumber) {
      toast.error("Vui lòng nhập mã học phần số");
      return;
    }
    if (!subjectDraft.codeText?.trim()) {
      toast.error("Vui lòng nhập mã học phần chữ");
      return;
    }
    if (!subjectDraft.name?.trim()) {
      toast.error("Vui lòng nhập tên học phần");
      return;
    }

    const identities = [
      { ...subjectDraft, majorId, program: level },
      ...(counterpartCodes || []).map(item => ({ ...item, program: level })),
    ];
    for (const identity of identities) {
      const conflict = findSubjectCodeConflict([...programSubjects, ...subjects], identity);
      if (conflict) return toast.error(subjectDuplicateMessage(identity, conflict));
    }

    if (!skipSharingPrompt
      && !["TT", "TN"].includes(subjectDraft.subjectType)
      && !/^(?:thuc tap\b|de an tot nghiep\b)/.test(normalizeSubjectName(subjectDraft.name))
      && existingSubjectIds.length === 0
      && (subjectDraft.sharedMajorIds || []).length === 0
      && shareableExistingSubjects.length > 0) {
      setSharingPromptMajorIds(shareableExistingSubjects.map((subject) => subject.majorId));
      setSharingPromptKeepOpen(keepOpenForNext);
      setSharingPromptSelecting(false);
      setSharingPromptOpen(true);
      return;
    }

    if ((subjectDraft.sharedMajorIds || []).length > 0 && counterpartCodes === null && !combineExisting) {
      return prepareSharedSubjects(subjectDraft.sharedMajorIds, keepOpenForNext);
    }

    const payload = {
      codeNumber: Number(subjectDraft.codeNumber),
      codeText: subjectDraft.codeText.trim().toUpperCase(),
      name: subjectDraft.name.trim(),
      majorId,
      program: level,
      credits: Number(subjectDraft.credits || 0),
      majorAssignment: Boolean(subjectDraft.majorAssignment),
      subjectType: subjectDraft.subjectType || "CN",
      isRequired: Boolean(subjectDraft.isRequired),
      sortOrder: Number(subjectDraft.sortOrder || 0),
      active: Boolean(subjectDraft.active),
      allowCrossMajor: Boolean(subjectDraft.allowCrossMajor),
      sharedMajorIds: (subjectDraft.sharedMajorIds || []).filter((id) => sharingCandidateMajorIds.has(id)),
      canonicalSubjectId: null,
    };

    try {
      const response = combineExisting || existingSubjectIds.length > 0
        ? await axios.post(`${API_BASE_URL}/plan/subjects/link-existing`, {
          source: payload,
          existingSubjectIds,
          counterparts: (counterpartCodes || []).map((item) => ({
            majorId: item.majorId,
            codeNumber: Number(item.codeNumber),
            codeText: item.codeText.trim().toUpperCase(),
          })),
        }, { withCredentials: true })
        : counterpartCodes
        ? await axios.post(`${API_BASE_URL}/plan/subjects/shared`, {
          source: payload,
          counterparts: counterpartCodes.map((item) => ({
            majorId: item.majorId,
            codeNumber: Number(item.codeNumber),
            codeText: item.codeText.trim().toUpperCase(),
          })),
        }, { withCredentials: true })
        : await axios.post(`${API_BASE_URL}/plan/subjects`, payload, { withCredentials: true });
      const createdRows = combineExisting || existingSubjectIds.length > 0
        ? [response.data.subject, ...(response.data.createdCounterparts || [])]
        : counterpartCodes ? response.data.subjects : [response.data];
      const created = createdRows.find((item) => item.majorId === majorId) || createdRows[0];
      toast.success(combineExisting || existingSubjectIds.length > 0
        ? `Đã thêm học phần "${created.name}" và thiết lập học chung với ${createdRows.length - 1 + existingSubjectIds.length} chuyên ngành`
        : counterpartCodes
        ? `Đã tạo học phần "${created.name}" cho ${createdRows.length} chuyên ngành`
        : `Đã thêm học phần "${created.name}"`);
      setSubjects((prev) => [...prev, created]);
      setCatalogSubjects((prev) => (
        prev.some((subject) => subject.id === created.id)
          ? prev.map((subject) => (subject.id === created.id ? created : subject))
          : [...prev, created]
      ));
      setProgramSubjects((prev) => {
        const linkedById = new Map((response.data.linkedSubjects || []).map((subject) => [subject.id, subject]));
        const next = prev.map((subject) => linkedById.get(subject.id) || subject);
        return createdRows.reduce((rows, row) => (
          rows.some((subject) => subject.id === row.id) ? rows : [...rows, row]
        ), next);
      });
      setSharedCodesOpen(false);
      setSharedExistingSubjectIds(null);
      setSharingPromptOpen(false);
      loadMajors();
      publishSubjectCatalogChange();

      if (keepOpenForNext) {
        setSubjectDraft(initialSubjectDraft(Number(subjectDraft.sortOrder || 0) + 1));
        if (firstDraftInputRef.current) firstDraftInputRef.current.focus();
      } else {
        setIsAddingSubject(false);
      }
    } catch (err) {
      toast.error(err.response?.status === 404
        ? "Máy chủ chưa có đường dẫn tạo học phần (POST /plan/subjects). Vui lòng cập nhật và khởi động lại backend."
        : err.response?.data?.message || "Không thể thêm học phần");
    }
  };

  const handleStartEditSubject = (s) => {
    setEditingSubjectId(s.id);
    setEditingSubjectForm({
      id: s.id,
      codeNumber: s.codeNumber,
      codeText: s.codeText || "",
      name: s.name,
      credits: s.credits ?? 3,
      majorAssignment: Boolean(s.majorAssignment),
      subjectType: s.subjectType || "CN",
      isRequired: s.isRequired !== false,
      sortOrder: s.sortOrder ?? 0,
      active: Boolean(s.active),
      canonicalSubjectId: null,
      allowCrossMajor: Array.isArray(s.sharedMajorIds)
        && s.sharedMajorIds.some((id) => sharingCandidateMajorIds.has(id)),
      sharedMajorIds: (s.sharedMajorIds || []).filter((id) => sharingCandidateMajorIds.has(id)),
    });
  };

  const handleCancelEditSubject = () => {
    setEditingSubjectId(null);
    setEditingSubjectForm(null);
  };

  const handleSaveEditSubject = async () => {
    if (!editingSubjectForm.codeNumber) return toast.error("Vui lòng nhập mã học phần số");
    if (!editingSubjectForm.codeText?.trim()) return toast.error("Vui lòng nhập mã học phần chữ");
    if (!editingSubjectForm.name?.trim()) return toast.error("Vui lòng nhập tên học phần");
    const identity = { ...editingSubjectForm, majorId, program: level };
    const conflict = findSubjectCodeConflict([...programSubjects, ...subjects], identity, editingSubjectId);
    if (conflict) {
      return toast.error(subjectDuplicateMessage(identity, conflict));
    }

    const payload = {
      codeNumber: Number(editingSubjectForm.codeNumber),
      codeText: editingSubjectForm.codeText.trim().toUpperCase(),
      name: editingSubjectForm.name.trim(),
      majorId,
      program: level,
      credits: Number(editingSubjectForm.credits || 0),
      majorAssignment: Boolean(editingSubjectForm.majorAssignment),
      subjectType: editingSubjectForm.subjectType,
      isRequired: Boolean(editingSubjectForm.isRequired),
      sortOrder: Number(editingSubjectForm.sortOrder || 0),
      active: Boolean(editingSubjectForm.active),
      allowCrossMajor: Boolean(editingSubjectForm.allowCrossMajor),
      sharedMajorIds: (editingSubjectForm.sharedMajorIds || []).filter((id) => sharingCandidateMajorIds.has(id)),
      canonicalSubjectId: null,
    };

    try {
      const { data: updated } = await axios.put(
        `${API_BASE_URL}/plan/subjects/${editingSubjectForm.id}`,
        payload,
        { withCredentials: true }
      );
      toast.success("Cập nhật học phần thành công");
      setSubjects((prev) => prev.map((s) => (s.id === updated.id ? { ...s, ...updated } : s)));
      setCatalogSubjects((prev) => prev.map((s) => (s.id === updated.id ? { ...s, ...updated } : s)));
      setProgramSubjects((prev) => prev.map((s) => (s.id === updated.id ? { ...s, ...updated } : s)));
      setCurriculumSubjects((prev) => prev.map((entry) => (
        entry.subjectId === updated.id
          ? { ...entry, code: updated.codeText || updated.code, name: updated.name, credits: updated.credits, active: updated.active, majorAssignment: updated.majorAssignment, blockCode: updated.subjectType }
          : entry
      )));
      setEditingSubjectId(null);
      setEditingSubjectForm(null);
      publishSubjectCatalogChange();
    } catch (err) {
      toast.error(err.response?.data?.message || "Không thể cập nhật học phần");
    }
  };

  // Fast 1-click toggle for boolean flags
  const handleQuickToggleSubject = async (subject, field) => {
    if (!isAdmin) return;
    const newValue = !subject[field];
    try {
      const { data: updated } = await axios.put(
        `${API_BASE_URL}/plan/subjects/${subject.id}`,
        { [field]: newValue },
        { withCredentials: true }
      );
      setSubjects((prev) => prev.map((s) => (s.id === subject.id ? { ...s, ...updated } : s)));
      setCatalogSubjects((prev) => prev.map((s) => (s.id === subject.id ? { ...s, ...updated } : s)));
      publishSubjectCatalogChange();
    } catch (err) {
      toast.error(err.response?.data?.message || "Không thể cập nhật trạng thái");
    }
  };

  // Nhóm kiến thức được chỉnh ngay tại Danh mục, không tải lại trang.
  const handleSubjectTypeChange = async (subject, subjectType) => {
    if (!isAdmin || subjectType === subject.subjectType || updatingSubjectTypeId) return;
    const previousType = subject.subjectType;
    setUpdatingSubjectTypeId(subject.id);
    setSubjects((current) => current.map((item) => (
      item.id === subject.id ? { ...item, subjectType } : item
    )));
    setCatalogSubjects((current) => current.map((item) => (
      item.id === subject.id ? { ...item, subjectType } : item
    )));
    try {
      await axios.put(
        `${API_BASE_URL}/plan/subjects/${subject.id}`,
        { subjectType },
        { withCredentials: true }
      );
      setCurriculumSubjects((current) => current.map((entry) => (
        entry.subjectId === subject.id ? { ...entry, blockCode: subjectType } : entry
      )));
      publishSubjectCatalogChange();
    } catch (err) {
      setSubjects((current) => current.map((item) => (
        item.id === subject.id ? { ...item, subjectType: previousType } : item
      )));
      setCatalogSubjects((current) => current.map((item) => (
        item.id === subject.id ? { ...item, subjectType: previousType } : item
      )));
      toast.error(err.response?.data?.message || "Không thể cập nhật nhóm kiến thức");
    } finally {
      setUpdatingSubjectTypeId(null);
    }
  };

  const handleConfirmSharedCodes = () => {
    if (sharedCodes.some((item) => !item.codeNumber || !item.codeText?.trim())) {
      toast.error("Vui lòng nhập đủ mã số và mã chữ cho tất cả chuyên ngành");
      return;
    }
    handleSaveSubjectDraft(sharedKeepOpen, sharedCodes, {
      skipSharingPrompt: true,
      existingSubjectIds: sharedExistingSubjectIds || [],
      combineExisting: sharedExistingSubjectIds !== null,
    });
  };

  const prepareSharedSubjects = (targetMajorIds, keepOpenForNext) => {
    const selectedMajorIds = targetMajorIds.filter((id) => eligibleSharingMajors.some(major => major.id === id));
    if (!selectedMajorIds.length) return toast.error("Không có ngành nào có học phần cùng tên và số tín chỉ để học chung.");
    const existingByMajorId = new Map(shareableExistingSubjects.map((subject) => [subject.majorId, subject]));
    const incompatibleSubject = programSubjects.find((subject) => (
      selectedMajorIds.includes(subject.majorId)
      && !existingByMajorId.has(subject.majorId)
      && normalizeSubjectName(subject.name) === normalizeSubjectName(subjectDraft.name)
    ));
    if (incompatibleSubject) {
      const targetMajor = majors.find((major) => major.id === incompatibleSubject.majorId);
      toast.error(`Chuyên ngành ${targetMajor?.name || "đã chọn"} đã có học phần cùng tên nhưng khác số tín chỉ (${incompatibleSubject.credits} TC). Vui lòng kiểm tra lại trước khi cho học chung.`);
      return;
    }
    const existingSubjectIds = selectedMajorIds
      .map((targetMajorId) => existingByMajorId.get(targetMajorId)?.id)
      .filter(Boolean);
    const missingMajorIds = selectedMajorIds.filter((targetMajorId) => !existingByMajorId.has(targetMajorId));

    if (missingMajorIds.length > 0) {
      setSharedCodes(missingMajorIds.map((targetMajorId) => ({
        majorId: targetMajorId, codeNumber: "", codeText: "",
      })));
      setSharedExistingSubjectIds(existingSubjectIds.length > 0 ? existingSubjectIds : null);
      setSharedKeepOpen(keepOpenForNext);
      setSharingPromptOpen(false);
      setSharedCodesOpen(true);
      return;
    }

    return handleSaveSubjectDraft(keepOpenForNext, null, {
      skipSharingPrompt: true,
      existingSubjectIds,
      combineExisting: true,
    });
  };

  const handleConfirmSuggestedSharing = () => prepareSharedSubjects(sharingPromptMajorIds, sharingPromptKeepOpen);

  const handleSubjectSharingChange = async (subject, identity) => {
    const { data: updated } = await axios.put(
      `${API_BASE_URL}/plan/subjects/${subject.id}`,
      identity,
      { withCredentials: true }
    );
    setSubjects((prev) => prev.map((item) => (item.id === subject.id ? { ...item, ...updated } : item)));
    setCatalogSubjects((prev) => prev.map((item) => (item.id === subject.id ? { ...item, ...updated } : item)));
    publishSubjectCatalogChange();
  };

  // Keyboard helper for Subject Draft Row (Enter -> Save & Continue, Esc -> Cancel)
  const handleSubjectKeyDown = (e) => {
    if (e.key === "Enter") {
      e.preventDefault();
      handleSaveSubjectDraft(true);
    } else if (e.key === "Escape") {
      e.preventDefault();
      handleCancelAddSubject();
    }
  };

  const handleSubjectEditKeyDown = (e) => {
    if (e.key === "Enter") {
      e.preventDefault();
      handleSaveEditSubject();
    } else if (e.key === "Escape") {
      e.preventDefault();
      handleCancelEditSubject();
    }
  };

  // ==========================================
  // CURRICULUM ACTIONS
  // ==========================================
  const handleOpenCreateCurriculum = async () => {
    if (curriculumCodeLoading) return;
    setCurriculumCodeLoading(true);
    try {
      // Curriculum codes are unique across all majors and training levels.
      const { data } = await axios.get(`${API_BASE_URL}/plan/curriculums`, { withCredentials: true });
      const allCurriculums = Array.isArray(data) ? data : data.data || [];
      const defaultYear = year || String(currentYear);
      setCurriculumCodeOptions(allCurriculums);
      setCurriculumCodeEdited(false);
      setCreateCurriculumForm({
        applicableFromYear: defaultYear,
        code: suggestCurriculumCode(selectedMajor?.code, defaultYear, allCurriculums),
        name: `Chương trình đào tạo ${selectedMajor?.name || ""} - Khóa ${defaultYear}`,
        autoPopulateFromCatalog: true,
        note: "",
      });
      setIsCreateCurriculumOpen(true);
    } catch (err) {
      toast.error(err.response?.data?.message || "Không thể kiểm tra mã CTĐT đã tồn tại. Vui lòng thử lại.");
    } finally {
      setCurriculumCodeLoading(false);
    }
  };

  const handleCreateCurriculum = async () => {
    if (!createCurriculumForm.code?.trim()) return toast.error("Vui lòng nhập mã chương trình đào tạo");
    if (!createCurriculumForm.name?.trim()) return toast.error("Vui lòng nhập tên chương trình đào tạo");
    if (!createCurriculumForm.applicableFromYear?.trim()) return toast.error("Vui lòng nhập khóa áp dụng");

    const newCode = createCurriculumForm.code.trim().toUpperCase();
    if (curriculumCodeOptions.some((c) => String(c.code || "").trim().toUpperCase() === newCode)) {
      return toast.error(`Mã CTĐT "${newCode}" đã tồn tại. Mỗi CTĐT cần một mã riêng.`);
    }

    try {
      setMatrixSaving(true);
      const payload = {
        code: createCurriculumForm.code.trim().toUpperCase(),
        name: createCurriculumForm.name.trim(),
        majorId,
        program: level,
        applicableFromYear: createCurriculumForm.applicableFromYear.trim(),
        note: createCurriculumForm.note?.trim() || undefined,
        subjects: createCurriculumForm.autoPopulateFromCatalog ? undefined : [],
      };
      const { data: created } = await axios.post(`${API_BASE_URL}/plan/curriculums`, payload, { withCredentials: true });
      toast.success(`Đã lập thành công CTĐT cho khóa ${createCurriculumForm.applicableFromYear}`);
      setIsCreateCurriculumOpen(false);
      await loadData();
      setCurriculumId(created.id);
    } catch (err) {
      toast.error(err.response?.data?.message || "Không thể tạo chương trình đào tạo");
    } finally {
      setMatrixSaving(false);
    }
  };

  const executeDeleteCurriculum = async (c) => {
    try {
      setMatrixSaving(true);
      await axios.delete(`${API_BASE_URL}/plan/curriculums/${c.id}`, { withCredentials: true });
      toast.success(`Đã xóa CTĐT "${c.name}"`);
      await loadData();
    } catch (err) {
      toast.error(err.response?.data?.message || "Không thể xóa chương trình đào tạo");
    } finally {
      setMatrixSaving(false);
    }
  };

  const handleDeleteCurriculum = (c) => {
    if (!isAdmin || matrixSaving) return;
    const linkedCount = (c.classGroups || []).length;
    if (linkedCount > 0) {
      return toast.warning(`Không thể xóa: Còn ${linkedCount} lớp đang theo học CTĐT này (${c.classGroups.map((g) => g.code).join(", ")})`);
    }
    requestConfirm({
      title: "Xóa chương trình đào tạo",
      content: `Bạn có chắc muốn xóa chương trình đào tạo "${c.name}" (${c.code}) của Khóa ${c.applicableFromYear} không?`,
      confirmLabel: "Xóa CTĐT",
      confirmColor: "error",
      onConfirm: () => executeDeleteCurriculum(c),
    });
  };

  const handleCurriculumRequirementChange = async (entry, isRequired) => {
    if (!isAdmin || matrixSaving || !curriculum || entry.requirementEditable === false || entry.isRequired === isRequired) return;
    const scope = { ...activeScope.current };
    try {
      setMatrixSaving(true);
      const { data: updated } = await axios.put(
        `${API_BASE_URL}/plan/curriculums/${curriculum.id}/subjects/${entry.id}/requirement`,
        { isRequired }, { withCredentials: true }
      );
      if (!isCurrentScope(scope) || activeScope.current.curriculumId !== scope.curriculumId) return;
      ++requestVersions.current.detail;
      setCurriculum(updated);
      setCurriculumSubjects(updated.subjects || []);
      toast.success("Đã cập nhật loại học phần trong CTĐT này");
    } catch (err) {
      toast.error(err.response?.data?.message || "Không thể cập nhật loại học phần");
    } finally { setMatrixSaving(false); }
  };

  // Loại bỏ 1 học phần khỏi CTĐT của khóa
  const executeRemoveSubjectFromCurriculum = async (entry) => {
    const nextEntries = curriculumSubjects
      .filter((row) => row.id !== entry.id)
      .map((row) => ({
        subjectId: row.subjectId,
        blockCode: row.blockCode || undefined,
        electiveGroupCode: row.electiveGroupCode || undefined,
        isRequired: Boolean(row.isRequired),
        credits: row.credits,
      }));
    try {
      setMatrixSaving(true);
      await axios.put(
        `${API_BASE_URL}/plan/curriculums/${curriculum.id}/subjects`,
        { subjects: nextEntries },
        { withCredentials: true }
      );
      toast.success(`Đã loại bỏ học phần "${entry.name}" khỏi CTĐT`);
      await loadCurriculumDetail(curriculum.id);
      loadData();
    } catch (err) {
      toast.error(err.response?.data?.message || "Không thể loại bỏ học phần khỏi CTĐT");
    } finally {
      setMatrixSaving(false);
    }
  };

  const handleRemoveSubjectFromCurriculum = (entry) => {
    if (!isAdmin || matrixSaving || !curriculum || curriculumInUse) return;
    requestConfirm({
      title: "Loại bỏ học phần khỏi CTĐT",
      content: `Bạn có chắc muốn loại học phần "${entry.name}" (${entry.code}) khỏi chương trình đào tạo của khóa này không?\n(Học phần vẫn được lưu an toàn trong Danh mục học phần chung của ngành)`,
      confirmLabel: "Loại bỏ",
      confirmColor: "error",
      onConfirm: () => executeRemoveSubjectFromCurriculum(entry),
    });
  };

  // Làm sạch toàn bộ môn trong CTĐT để chọn lại từ đầu
  const executeClearAllSubjectsFromCurriculum = async () => {
    try {
      setMatrixSaving(true);
      await axios.put(
        `${API_BASE_URL}/plan/curriculums/${curriculum.id}/subjects`,
        { subjects: [] },
        { withCredentials: true }
      );
      toast.success("Đã làm sạch CTĐT. Bạn có thể bấm 'Thêm học phần từ danh mục' để chọn các môn cần học!");
      await loadCurriculumDetail(curriculum.id);
      loadData();
    } catch (err) {
      toast.error(err.response?.data?.message || "Không thể làm sạch CTĐT");
    } finally {
      setMatrixSaving(false);
    }
  };

  const handleClearAllSubjectsFromCurriculum = () => {
    if (!isAdmin || matrixSaving || !curriculum || curriculumInUse) return;
    requestConfirm({
      title: "Làm sạch toàn bộ học phần trong CTĐT",
      content: `Bạn có chắc muốn xóa toàn bộ học phần trong CTĐT (${curriculum.code}) của khóa này để lập lại từ đầu không?`,
      confirmLabel: "Làm sạch",
      confirmColor: "error",
      onConfirm: executeClearAllSubjectsFromCurriculum,
    });
  };

  // Mở Dialog thêm môn từ danh mục
  const handleOpenAddSubjects = () => {
    if (curriculumInUse) return;
    setSelectedCatalogSubjectIds([]);
    setAddSubjectSearch("");
    setAddSubjectTypeFilter("ALL");
    setIsAddSubjectsOpen(true);
  };

  const handleToggleSelectSubject = (id) => {
    setSelectedCatalogSubjectIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const handleToggleSelectAllAvailable = () => {
    if (selectedCatalogSubjectIds.length === filteredAvailableSubjects.length) {
      setSelectedCatalogSubjectIds([]);
    } else {
      setSelectedCatalogSubjectIds(filteredAvailableSubjects.map((s) => s.id));
    }
  };

  const handleAddSubjectsToCurriculum = async () => {
    if (!curriculum || selectedCatalogSubjectIds.length === 0) return;
    const existingEntries = curriculumSubjects.map((row) => ({
      subjectId: row.subjectId,
      blockCode: row.blockCode || undefined,
      electiveGroupCode: row.electiveGroupCode || undefined,
      isRequired: Boolean(row.isRequired),
      credits: row.credits,
    }));

    const newEntries = selectedCatalogSubjectIds.map((id) => {
      const s = (catalogSubjects.length > 0 ? catalogSubjects : subjects).find((sub) => sub.id === id);
      return {
        subjectId: id,
        blockCode: s?.subjectType || "CN",
        isRequired: s?.isRequired !== false,
        credits: s?.credits ?? 3,
      };
    });

    try {
      setMatrixSaving(true);
      await axios.put(
        `${API_BASE_URL}/plan/curriculums/${curriculum.id}/subjects`,
        { subjects: [...existingEntries, ...newEntries] },
        { withCredentials: true }
      );
      toast.success(`Đã thêm ${newEntries.length} học phần vào chương trình đào tạo`);
      setIsAddSubjectsOpen(false);
      setSelectedCatalogSubjectIds([]);
      await loadCurriculumDetail(curriculum.id);
      loadData();
    } catch (err) {
      toast.error(err.response?.data?.message || "Không thể thêm học phần vào CTĐT");
    } finally {
      setMatrixSaving(false);
    }
  };

  return (
    <FeatureLayout
      title="Kế hoạch đào tạo"
      group="Kế hoạch khóa mới"
      desc="Lập và quản lý kế hoạch đào tạo theo từng chuyên ngành: danh mục học phần, CTĐT theo khóa (khối kiến thức, bắt buộc/tự chọn) và lớp học — mỗi lớp chọn CTĐT mà lớp theo học."
      maxWidth={1440}
    >

      {/* 1. TOP TOOLBAR: LEVEL, DISCIPLINE & MAJOR */}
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
        <Stack direction={{ xs: "column", md: "row" }} spacing={1.5} useFlexGap alignItems="flex-end" justifyContent="space-between" sx={{ flexWrap: "wrap" }}>
          <Stack direction={{ xs: "column", sm: "row" }} spacing={1.5} useFlexGap alignItems="flex-end" sx={{ width: { xs: "100%", md: "auto" }, flexGrow: 1, minWidth: 0, flexWrap: "wrap" }}>
            <FilterSelectField label="Trình độ" sx={{ flex: "1 1 160px", minWidth: 160, width: { xs: "100%", sm: "auto" } }}
                value={level}
                onChange={(e) => setLevel(e.target.value)}
              >
                {LEVELS.map((l) => (
                  <MenuItem key={l.value} value={l.value} sx={{ fontSize: 13 }}>
                    {l.label}
                  </MenuItem>
                ))}
            </FilterSelectField>

            <FilterSelectField label="Ngành" sx={{ flex: "1 1 250px", minWidth: 250, width: { xs: "100%", sm: "auto" } }}
                value={disciplineId}
                onChange={(e) => handleDisciplineChange(e.target.value)}
              >
                <MenuItem value="" sx={{ fontSize: 13 }}>Tất cả ngành</MenuItem>
                {disciplines.map((discipline) => (
                  <MenuItem key={discipline.id} value={discipline.id} sx={{ fontSize: 13 }}>
                    {disciplineOptionLabel(discipline)}
                  </MenuItem>
                ))}
            </FilterSelectField>

            <FilterSelectField label="Chuyên ngành" sx={{ flex: "2 1 320px", minWidth: 320, width: { xs: "100%", sm: "auto" } }}
                value={majorId}
                onChange={(e) => handleMajorChange(e.target.value)}
              >
                {filteredMajors.map((m) => (
                  <MenuItem key={m.id} value={m.id} sx={{ fontSize: 13 }}>
                    {m.name} ({m.subjectCount} học phần)
                  </MenuItem>
                ))}
            </FilterSelectField>
          </Stack>
          <InlineReportExport height={38} />
        </Stack>
      </Paper>

      {/* 2. TAB CONTROLS */}
      <Box sx={{ borderBottom: "1px solid #DFE4E8", mb: 2 }}>
          <Tabs
            value={tab}
            onChange={(_, v) => setTab(v)}
            sx={{
              minHeight: 38,
              "& .MuiTab-root": {
                minHeight: 38,
                maxWidth: "none",
                py: 0.8,
                px: 2.5,
                fontSize: 13,
                fontWeight: 700,
                whiteSpace: "nowrap",
                textTransform: "none",
                color: "#607486",
                "&.Mui-selected": {
                  color: "#00658A",
                },
              },
              "& .MuiTabs-indicator": {
                bgcolor: "#00658A",
                height: 3,
              },
            }}
          >
            <Tab
              icon={<RectangleStackIcon sx={{ fontSize: 18 }} />}
              iconPosition="start"
              label={`1. Danh mục học phần chuyên ngành (${subjects.length} môn)`}
            />
            <Tab
              icon={<BookOpenIcon sx={{ fontSize: 18 }} />}
              iconPosition="start"
              label={`2. Chương trình đào tạo theo khóa (${curriculumGroups.length} khóa · ${curriculums.length} CTĐT)`}
            />
          </Tabs>
      </Box>

      {loading && (
        <Box sx={{ display: "flex", justifyContent: "center", py: 5 }}>
          <CircularProgress size={32} sx={{ color: "#00658A" }} />
        </Box>
      )}

      {!loading && !majorId && (
        <Alert severity="info" sx={{ borderRadius: "4px" }}>
          Vui lòng chọn chuyên ngành để xem và thiết lập kế hoạch đào tạo.
        </Alert>
      )}

      {!loading && majorId && tab === 0 && (
        /* TAB 1: DANH MỤC HỌC PHẦN CHUYÊN NGÀNH (SPREADSHEET VIEW) */
        <Box>
          {/* Table Toolbar & Stats */}
          <Stack
            direction={{ xs: "column", sm: "row" }}
            spacing={1.5}
            alignItems={{ xs: "stretch", sm: "flex-end" }}
            justifyContent="space-between"
            sx={{ mb: 1.5 }}
          >
            <Stack className="app-filter-toolbar" direction="row" gap={1} alignItems="flex-end">
              <FilterSearchField
                placeholder="Tìm kiếm mã HP, tên học phần..."
                value={subjectSearch}
                onChange={(e) => setSubjectSearch(e.target.value)}
                sx={{ width: { xs: "100%", sm: 260 } }}
              />

              <FilterSelectField label="Nhóm kiến thức" sx={{ minWidth: 190 }}
                  value={subjectTypeFilter}
                  onChange={(e) => setSubjectTypeFilter(e.target.value)}
                >
                  <MenuItem value="ALL" sx={{ fontSize: 12 }}>Tất cả nhóm kiến thức</MenuItem>
                  {SUBJECT_TYPES.map((t) => (
                    <MenuItem key={t.value} value={t.value} sx={{ fontSize: 12 }}>
                      {t.label}
                    </MenuItem>
                  ))}
              </FilterSelectField>
            </Stack>

            <Stack direction="row" spacing={1} alignItems="center" justifyContent="flex-end">
              <Typography variant="caption" sx={{ color: "#607486", fontWeight: 600, mr: 1 }}>
                Tổng: <strong style={{ color: "#172B3A" }}>{subjectStats.total}</strong> HP (
                <strong style={{ color: "#00658A" }}>{subjectStats.totalCredits}</strong> TC)
              </Typography>

              {isAdmin && (
                <>
                  <Button
                    variant="outlined"
                    size="small"
                    startIcon={<ArrowUpTrayIcon />}
                    disabled={!majorId}
                    onClick={() => setSubjectImportOpen(true)}
                    sx={{
                      height: 32,
                      fontSize: 12,
                      fontWeight: 600,
                      textTransform: "none",
                      whiteSpace: "nowrap",
                      flexShrink: 0,
                      borderRadius: "var(--control-radius, 4px)",
                    }}
                  >
                    Import Excel
                  </Button>
                  <Button
                    variant="contained"
                    size="small"
                    startIcon={<PlusIcon />}
                    onClick={handleStartAddSubject}
                    sx={{
                      height: 32,
                      bgcolor: "var(--primary, #00658A)",
                      fontSize: 12,
                      fontWeight: 700,
                      textTransform: "none",
                      whiteSpace: "nowrap",
                      flexShrink: 0,
                      borderRadius: "var(--control-radius, 4px)",
                      boxShadow: "none",
                      "&:hover": { bgcolor: "var(--primary-dark, #004D6B)", boxShadow: "none" },
                    }}
                  >
                    {isAddingSubject ? "Tiếp tục thêm học phần" : "Thêm dòng mới"}
                  </Button>
                </>
              )}
            </Stack>
          </Stack>

          {/* Spreadsheet Table */}
          <TableContainer
            component={Paper}
            variant="outlined"
            sx={{
              borderColor: "#DFE4E8",
              borderRadius: "4px",
              overflow: "visible !important",
            }}
          >
            <Table size="small" aria-label="Danh mục học phần" sx={{ minWidth: 960 }}>
              <TableHead>
                <TableRow sx={{ "& th": { bgcolor: "#F0F4F8", color: "#172B3A", fontWeight: 700, fontSize: 12, py: "8px", borderBottom: "2px solid #DFE4E8" } }}>
                  <TableCell sx={{ width: "3.5em", textAlign: "center" }}>STT</TableCell>
                  <TableCell sx={{ width: "6em" }}>Mã số</TableCell>
                  <TableCell sx={{ width: "6.5em" }}>Mã chữ</TableCell>
                  <TableCell sx={{ minWidth: "13em" }}>Tên môn học</TableCell>
                  <TableCell sx={{ width: "4.5em", textAlign: "center" }}>Số TC</TableCell>
                  <TableCell sx={{ width: "14em", textAlign: "center" }}>Nhóm kiến thức</TableCell>
                  <TableCell sx={{ width: "7.5em", textAlign: "center" }}>Học chung</TableCell>
                  <TableCell sx={{ width: "6.5em", textAlign: "center" }}>Bài tập lớn</TableCell>
                  <TableCell sx={{ width: "6em", textAlign: "center" }}>Trạng thái</TableCell>
                  {isAdmin && <TableCell sx={{ width: "6.5em", textAlign: "center" }}>Thao tác</TableCell>}
                </TableRow>
              </TableHead>

              <TableBody>
                {filteredSubjects.length === 0 && !isAddingSubject ? (
                  <TableRow>
                    <TableCell colSpan={isAdmin ? 10 : 9} align="center" sx={{ py: 5, color: "#607486" }}>
                      Chưa có học phần nào cho chuyên ngành <strong>{selectedMajor?.name}</strong>.
                      {isAdmin && (
                        <Box sx={{ mt: 1 }}>
                          <Button size="small" variant="outlined" startIcon={<PlusIcon />} onClick={handleStartAddSubject}>
                            Bấm để nhập dòng đầu tiên
                          </Button>
                        </Box>
                      )}
                    </TableCell>
                  </TableRow>
                ) : (
                  filteredSubjects.map((row, index) => {
                    const isEditing = editingSubjectId === row.id;

                    if (isEditing) {
                      return (
                        <TableRow
                          key={row.id}
                          sx={{ bgcolor: "#F2F9FC", "& td": { py: "4px", px: "6px" } }}
                          onKeyDown={handleSubjectEditKeyDown}
                        >
                          <TableCell align="center" sx={{ fontSize: 12, fontWeight: 700, color: "#00658A" }}>
                            {index + 1}
                          </TableCell>
                          <TableCell>
                            <TextField
                              size="small"
                              type="number"
                              value={editingSubjectForm.codeNumber}
                              onChange={(e) => setEditingSubjectForm((p) => ({ ...p, codeNumber: e.target.value }))}
                              sx={cellInputSx}
                              autoFocus
                              placeholder="101"
                            />
                          </TableCell>
                          <TableCell>
                            <TextField
                              size="small"
                              value={editingSubjectForm.codeText}
                              onChange={(e) => setEditingSubjectForm((p) => ({ ...p, codeText: e.target.value.toUpperCase() }))}
                              sx={cellInputSx}
                              placeholder="CS01"
                            />
                          </TableCell>
                          <TableCell>
                            <TextField
                              size="small"
                              value={editingSubjectForm.name}
                              onChange={(e) => setEditingSubjectForm((p) => ({ ...p, name: e.target.value }))}
                              sx={{ ...cellInputSx, width: "100%" }}
                              placeholder="Tên học phần..."
                              inputProps={{ autoComplete: "off" }}
                            />
                          </TableCell>
                          <TableCell align="center">
                            <TextField
                              size="small"
                              type="number"
                              value={editingSubjectForm.credits}
                              onChange={(e) => setEditingSubjectForm((p) => ({ ...p, credits: e.target.value }))}
                              sx={{ ...cellInputSx, width: "100%", minWidth: 0, maxWidth: "100%" }}
                              inputProps={{ min: 0 }}
                            />
                          </TableCell>
                          <TableCell align="center">
                            <Select
                              size="small"
                              value={editingSubjectForm.subjectType}
                              onChange={(e) => setEditingSubjectForm((p) => ({ ...p, subjectType: e.target.value }))}
                              sx={{
                                height: 32,
                                fontSize: 12,
                                bgcolor: "#fff",
                                width: "100%",
                                "& .MuiSelect-select": { whiteSpace: "nowrap", textOverflow: "clip" },
                              }}
                            >
                              {SUBJECT_TYPES.map((t) => (
                                <MenuItem key={t.value} value={t.value} sx={{ fontSize: 12 }}>
                                  {t.label}
                                </MenuItem>
                              ))}
                            </Select>
                          </TableCell>
                          <TableCell align="center">
                            <SubjectSharingCheckbox
                              subject={{ ...editingSubjectForm, majorId, program: level }}
                              majors={majors}
                              subjects={programSubjects}
                              disabled={!isAdmin}
                              onChange={(identity) => setEditingSubjectForm((current) => ({ ...current, ...identity }))}
                            />
                          </TableCell>
                          <TableCell align="center">
                            <Checkbox
                              size="small"
                              checked={editingSubjectForm.majorAssignment}
                              onChange={(e) => setEditingSubjectForm((p) => ({ ...p, majorAssignment: e.target.checked }))}
                              sx={{ p: 0.5 }}
                            />
                          </TableCell>
                          <TableCell align="center">
                            <Switch
                              size="small"
                              checked={editingSubjectForm.active}
                              inputProps={{ "aria-label": "Trạng thái mở/đóng học phần" }}
                              onChange={(e) => setEditingSubjectForm((p) => ({ ...p, active: e.target.checked }))}
                            />
                          </TableCell>
                          <TableCell align="center">
                            <Stack direction="row" spacing={0.5} justifyContent="center">
                              <Tooltip title="Lưu (Enter)">
                                <IconButton aria-label="Lưu học phần" size="small" color="primary" onClick={handleSaveEditSubject}>
                                  <DocumentCheckIcon fontSize="small" />
                                </IconButton>
                              </Tooltip>
                              <Tooltip title="Hủy (Esc)">
                                <IconButton aria-label="Hủy chỉnh sửa" size="small" color="inherit" onClick={handleCancelEditSubject}>
                                  <XMarkIcon fontSize="small" />
                                </IconButton>
                              </Tooltip>
                            </Stack>
                          </TableCell>
                        </TableRow>
                      );
                    }

                    return (
                      <TableRow
                        key={row.id}
                        hover
                        onDoubleClick={() => isAdmin && handleStartEditSubject(row)}
                        sx={{
                          cursor: isAdmin ? "pointer" : "default",
                          "&:hover": { bgcolor: "#F7F9FA" },
                          "& td": { py: "6px", fontSize: 13 },
                        }}
                      >
                        <TableCell align="center" sx={{ color: "#607486", fontSize: 12 }}>
                          {index + 1}
                        </TableCell>
                        <TableCell sx={{ fontFamily: "inherit", color: "#172B3A" }}>
                          {row.codeNumber}
                        </TableCell>
                        <TableCell sx={{ fontFamily: "inherit", fontWeight: 700, color: "#173E75" }}>
                          {row.codeText}
                        </TableCell>
                        <TableCell sx={{ fontWeight: 500 }}>
                          {row.name}
                        </TableCell>
                        <TableCell align="center" sx={{ fontWeight: 600 }}>
                          {row.credits}
                        </TableCell>
                        <TableCell align="center">
                          <Select
                            size="small"
                            value={row.subjectType || "CN"}
                            disabled={!isAdmin || updatingSubjectTypeId === row.id}
                            onClick={(event) => event.stopPropagation()}
                            onChange={(event) => handleSubjectTypeChange(row, event.target.value)}
                            sx={{
                              fontSize: 11,
                              fontWeight: 700,
                              width: "100%",
                              minWidth: 180,
                              height: 28,
                              color: "#172B3A",
                              bgcolor: "transparent",
                              borderRadius: 0,
                              "& .MuiSelect-select": {
                                py: 0,
                                pl: 1.25,
                                pr: "24px !important",
                                whiteSpace: "nowrap",
                                textOverflow: "clip",
                              },
                              "& .MuiOutlinedInput-notchedOutline, &:hover .MuiOutlinedInput-notchedOutline, &.Mui-focused .MuiOutlinedInput-notchedOutline": {
                                border: 0,
                              },
                            }}
                          >
                            {SUBJECT_TYPES.map((type) => (
                              <MenuItem key={type.value} value={type.value} sx={{ fontSize: 12 }}>
                                {type.label}
                              </MenuItem>
                            ))}
                          </Select>
                        </TableCell>
                        <TableCell align="center">
                          <SubjectSharingCheckbox
                            subject={row}
                            majors={majors}
                            subjects={programSubjects}
                            disabled={!isAdmin}
                            onChange={(identity) => handleSubjectSharingChange(row, identity)}
                          />
                        </TableCell>
                        <TableCell align="center">
                          <Tooltip title={isAdmin ? "Bấm để chuyển trạng thái Bài tập lớn" : ""}>
                            <IconButton
                              aria-label={`Chuyển trạng thái Bài tập lớn: ${row.name}`}
                              size="small"
                              onClick={(e) => { e.stopPropagation(); handleQuickToggleSubject(row, "majorAssignment"); }}
                              disabled={!isAdmin}
                              sx={{ p: 0.5 }}
                            >
                              {row.majorAssignment ? (
                                <CheckCircleIcon fontSize="small" sx={{ color: "var(--icon-primary)" }} />
                              ) : (
                                <StopIcon fontSize="small" sx={{ color: "var(--icon-muted)" }} />
                              )}
                            </IconButton>
                          </Tooltip>
                        </TableCell>
                        <TableCell align="center">
                          {isAdmin ? (
                            <Tooltip title="Mở/Đóng học phần (không xóa dữ liệu)">
                              <Switch
                                size="small"
                                checked={Boolean(row.active)}
                                inputProps={{ "aria-label": `Mở/Đóng học phần ${row.name}` }}
                                onChange={(e) => { e.stopPropagation(); handleQuickToggleSubject(row, "active"); }}
                              />
                            </Tooltip>
                          ) : (
                            <Chip
                              size="small"
                              label={row.active ? "Mở" : "Đóng"}
                              sx={{
                                height: 20,
                                fontSize: 10,
                                bgcolor: row.active ? "#E6F4EA" : "#F1F3F4",
                                color: row.active ? "#137B3B" : "#607486",
                              }}
                            />
                          )}
                        </TableCell>

                        {isAdmin && (
                          <TableCell align="center">
                              <Stack direction="row" spacing={0.5} justifyContent="center">
                                <Tooltip title="Sửa (Double-click)">
                                  <IconButton
                                    aria-label={`Sửa học phần ${row.name}`}
                                    size="small"
                                    color="primary"
                                    onClick={(e) => { e.stopPropagation(); handleStartEditSubject(row); }}
                                  >
                                    <PencilSquareIcon fontSize="small" />
                                  </IconButton>
                                </Tooltip>
                              </Stack>
                          </TableCell>
                        )}
                      </TableRow>
                    );
                  })
                )}

                {/* DRAFT ROW (INLINE ADD ROW FOR EXCEL-LIKE FAST ENTRY) */}
                {isAddingSubject && (
                  <TableRow
                    ref={draftRowRef}
                    onFocusCapture={(event) => { lastDraftInputRef.current = event.target; }}
                    sx={{
                      bgcolor: "#EBF5FB",
                      border: "2px solid #00658A",
                      "& td": { py: "6px", px: "6px" },
                    }}
                    onKeyDown={handleSubjectKeyDown}
                  >
                    <TableCell align="center" sx={{ fontSize: 12, fontWeight: 700, color: "#00658A" }}>
                      {subjects.length + 1}
                    </TableCell>
                    <TableCell>
                      <TextField
                        size="small"
                        type="number"
                        placeholder="Mã số (101)"
                        value={subjectDraft.codeNumber}
                        onChange={(e) => setSubjectDraft((p) => ({ ...p, codeNumber: e.target.value }))}
                        sx={cellInputSx}
                        inputRef={firstDraftInputRef}
                      />
                    </TableCell>
                    <TableCell>
                      <TextField
                        size="small"
                        placeholder="Mã chữ (CS01)"
                        value={subjectDraft.codeText}
                        onChange={(e) => setSubjectDraft((p) => ({ ...p, codeText: e.target.value.toUpperCase() }))}
                        sx={cellInputSx}
                      />
                    </TableCell>
                    <TableCell>
                      <TextField
                        size="small"
                        placeholder="Nhập tên học phần..."
                        value={subjectDraft.name}
                        onChange={(e) => setSubjectDraft((p) => ({
                          ...p,
                          name: capitalizeFirstCharacter(e.target.value),
                        }))}
                        sx={{ ...cellInputSx, width: "100%" }}
                        inputProps={{ autoComplete: "off" }}
                      />
                    </TableCell>
                    <TableCell align="center">
                      <TextField
                        size="small"
                        type="number"
                        value={subjectDraft.credits}
                        onChange={(e) => setSubjectDraft((p) => ({ ...p, credits: e.target.value }))}
                        sx={{ ...cellInputSx, width: "100%", minWidth: 0, maxWidth: "100%" }}
                        inputProps={{ min: 0 }}
                      />
                    </TableCell>
                    <TableCell align="center">
                      <Select
                        size="small"
                        value={subjectDraft.subjectType}
                        onChange={(e) => setSubjectDraft((p) => ({ ...p, subjectType: e.target.value }))}
                        sx={{ height: 32, fontSize: 12, bgcolor: "#fff", width: "100%" }}
                      >
                        {SUBJECT_TYPES.map((t) => (
                          <MenuItem key={t.value} value={t.value} sx={{ fontSize: 12 }}>
                            {t.label}
                          </MenuItem>
                        ))}
                      </Select>
                    </TableCell>
                    <TableCell align="center">
                      <SubjectSharingCheckbox
                        subject={{ ...subjectDraft, majorId, program: level }}
                        majors={majors}
                        subjects={programSubjects}
                        disabled={!isAdmin}
                        onChange={(identity) => setSubjectDraft((current) => ({ ...current, ...identity }))}
                      />
                    </TableCell>
                    <TableCell align="center">
                      <Checkbox
                        size="small"
                        checked={subjectDraft.majorAssignment}
                        onChange={(e) => setSubjectDraft((p) => ({ ...p, majorAssignment: e.target.checked }))}
                        sx={{ p: 0.5 }}
                      />
                    </TableCell>
                    <TableCell align="center">
                      <Switch
                        size="small"
                        checked={subjectDraft.active}
                        inputProps={{ "aria-label": "Trạng thái mở/đóng học phần mới" }}
                        onChange={(e) => setSubjectDraft((p) => ({ ...p, active: e.target.checked }))}
                      />
                    </TableCell>
                    <TableCell align="center">
                      <Stack direction="row" spacing={0.5} justifyContent="center">
                        <Tooltip title="Lưu & Thêm tiếp (Enter)">
                          <IconButton aria-label="Lưu và thêm tiếp học phần" size="small" color="primary" onClick={() => handleSaveSubjectDraft(true)}>
                            <DocumentCheckIcon fontSize="small" />
                          </IconButton>
                        </Tooltip>
                        <Tooltip title="Hủy (Esc)">
                          <IconButton aria-label="Hủy thêm học phần" size="small" color="inherit" onClick={handleCancelAddSubject}>
                            <XMarkIcon fontSize="small" />
                          </IconButton>
                        </Tooltip>
                      </Stack>
                    </TableCell>
                  </TableRow>
                )}
              </TableBody>
            </Table>
          </TableContainer>

          {/* Table Footer Instructions */}
          <Stack direction="row" spacing={3} sx={{ mt: 1.5, color: "#607486", fontSize: 12 }}>
            <Typography variant="caption">
              <LightBulbIcon fontSize="inherit" /> <strong>Mẹo thao tác Excel:</strong> Bấm <strong>Tab</strong> để chuyển ô · Bấm <strong>Enter</strong> để lưu và tạo dòng tiếp theo · Bấm <strong>Esc</strong> để hủy · Bấm đúp vào dòng để sửa.
            </Typography>
          </Stack>
        </Box>
      )}


      {!loading && majorId && tab === 1 && (
        /* TAB 2: CHƯƠNG TRÌNH ĐÀO TẠO THEO KHÓA */
        <Box
          sx={{
            display: "grid",
            gridTemplateColumns: { xs: "1fr", lg: "minmax(300px, 32%) minmax(0, 1fr)" },
            minWidth: 0,
            maxWidth: "100%",
            gap: 1.25,
            alignItems: "stretch",
            minHeight: { xs: "auto", lg: 360 },
          }}
        >
          {/* LEFT PANE: CURRICULUMS LIST */}
          <Box sx={{ minWidth: 0, display: "flex" }}>
            <Paper
              variant="outlined"
              sx={{
                p: 1.25,
                width: "100%",
                minWidth: 0,
                display: "flex",
                flexDirection: "column",
                minHeight: { xs: 320, lg: 360 },
                borderColor: "#D7E4EE",
                bgcolor: "#FFFFFF",
                boxShadow: "none",
              }}
            >
              <Stack direction="row" spacing={1} flexWrap="wrap" alignItems="center" justifyContent="space-between" sx={{ mb: 1, rowGap: 1 }}>
                <Typography variant="subtitle2" sx={{ fontWeight: 700, color: "#173E75", fontSize: 12 }}>
                  CTĐT theo từng khóa
                  <Typography component="span" variant="caption" sx={{ ml: 0.75, color: "#607486", fontWeight: 600 }}>
                    ({curriculumGroups.length} khóa · {curriculums.length} CTĐT)
                  </Typography>
                </Typography>

                {isAdmin && (
                  <Button
                    size="small"
                    variant="contained"
                    startIcon={<PlusIcon />}
                    onClick={handleOpenCreateCurriculum}
                    disabled={curriculumCodeLoading}
                    sx={{
                      minHeight: 28,
                      fontSize: 12,
                      fontWeight: 700,
                      textTransform: "none",
                      bgcolor: "#00658A",
                      boxShadow: "none",
                      "&:hover": { bgcolor: "#06729b", boxShadow: "none" },
                    }}
                  >
                   Lập CTĐT mới
                  </Button>
                )}
              </Stack>

              <TableContainer sx={{ maxHeight: 480, overflowY: "auto", border: "1px solid #D7E4EE", boxShadow: "none !important" }}>
                <Table size="small" stickyHeader aria-label="Chương trình đào tạo">
                  <TableHead>
                    <TableRow sx={{ "& th": { bgcolor: "#F0F4F8", fontWeight: 700, fontSize: 11, py: "6px" } }}>
                      <TableCell>Chương trình đào tạo</TableCell>
                      <TableCell sx={{ width: "9.5em" }}>Lớp áp dụng</TableCell>
                      {isAdmin && <TableCell sx={{ width: "3.5em", textAlign: "center" }}>Xóa</TableCell>}
                    </TableRow>
                  </TableHead>

                  <TableBody>
                    {curriculums.length === 0 ? (
                      <TableRow>
                        <TableCell colSpan={isAdmin ? 3 : 2} align="center" sx={{ py: 4, color: "#607486", fontSize: 12 }}>
                          Chưa có chương trình đào tạo nào cho chuyên ngành này. Bấm <strong>"+ Lập CTĐT mới"</strong> để tạo khung CTĐT cho từng khóa học.
                        </TableCell>
                      </TableRow>
                    ) : (
                      curriculumGroups.map((group) => {
                        const groupClasses = countGroupClasses(group.items);

                        return (
                          <React.Fragment key={group.year}>
                            <TableRow>
                              <TableCell
                                colSpan={isAdmin ? 3 : 2}
                                sx={{
                                  bgcolor: "#E8F1F8",
                                  borderTop: "1px solid #C9DAE8",
                                  borderBottom: "1px solid #C9DAE8",
                                  py: "5px !important",
                                }}
                              >
                                <Stack direction="row" spacing={1} alignItems="center" flexWrap="wrap">
                                  <Typography sx={{ fontSize: 11.5, fontWeight: 800, color: "#0F4C75", letterSpacing: 0.3 }}>
                                    KHÓA {group.year}
                                  </Typography>
                                  <Typography sx={{ fontSize: 10.5, color: "#5A7086" }}>
                                    · {group.items.length} CTĐT
                                  </Typography>
                                  <Typography sx={{ fontSize: 10.5, color: "#5A7086" }}>
                                    · {groupClasses} lớp
                                  </Typography>
                                </Stack>
                              </TableCell>
                            </TableRow>

                            {group.items.map((c) => {
                              const isSelected = c.id === curriculumId;
                              const linkedClasses = c.classGroups || [];
                              const classCodes = compactClassCodes(linkedClasses);

                              return (
                                <TableRow
                                  key={c.id}
                                  hover
                                  selected={isSelected}
                                  onClick={() => { setCurriculum(null); setCurriculumSubjects([]); setCurriculumId(c.id); }}
                                  sx={{
                                    cursor: "pointer",
                                    bgcolor: isSelected ? "#EBF5FB !important" : "inherit",
                                    borderLeft: isSelected ? "4px solid #00658A" : "4px solid transparent",
                                    "& td": { py: "8px", fontSize: 12 },
                                  }}
                                >
                                  <TableCell>
                                    <Stack direction="row" spacing={0.75} alignItems="center" flexWrap="wrap" sx={{ gap: 0.5 }}>
                                      <Typography variant="caption" sx={{ fontFamily: "inherit", fontWeight: 700, color: "#173E75" }}>
                                        {c.code}
                                      </Typography>
                                      <Typography component="span" variant="caption" sx={{ fontWeight: 700, color: "#137B3B" }}>
                                        · {`${c.totalCredits || 0} TC`}
                                      </Typography>
                                    </Stack>
                                    <Typography variant="caption" sx={{ color: "#172B3A", display: "block", mt: 0.25, fontWeight: 500 }}>
                                      {c.name}
                                    </Typography>
                                  </TableCell>
                                  <TableCell>
                                    {linkedClasses.length > 0 ? (
                                      <Tooltip title={`Lớp áp dụng: ${linkedClasses.map((g) => g.code).join(", ")}`}>
                                        <Chip
                                          size="small"
                                          label={`${linkedClasses.length} lớp: ${classCodes}`}
                                          sx={{
                                            height: "auto",
                                            minHeight: 22,
                                            maxWidth: "100%",
                                            fontSize: 10.5,
                                            fontWeight: 600,
                                            bgcolor: "#E6F4EA",
                                            color: "#137B3B",
                                            border: "1px solid #137B3B",
                                            "& .MuiChip-label": { px: 0.75, py: 0.25, whiteSpace: "normal" },
                                          }}
                                        />
                                      </Tooltip>
                                    ) : (
                                      <Chip
                                        size="small"
                                        label="Chưa gán lớp"
                                        sx={{ height: "auto", minHeight: 22, maxWidth: "100%", fontSize: 10.5, fontWeight: 600, bgcolor: "#F1F5F9", color: "#607486" }}
                                      />
                                    )}
                                  </TableCell>

                                  {isAdmin && (
                                    <TableCell align="center" onClick={(e) => e.stopPropagation()}>
                                      <Tooltip title={linkedClasses.length > 0 ? "Không thể xóa khi còn lớp học áp dụng" : "Xóa CTĐT này"}>
                                        <span>
                                          <IconButton
                                            aria-label={`Xóa CTĐT ${c.name || c.code || ""}`.trim()}
                                            size="small"
                                            color="error"
                                            disabled={linkedClasses.length > 0 || matrixSaving}
                                            onClick={() => handleDeleteCurriculum(c)}
                                            sx={{ p: 0.5 }}
                                          >
                                            <TrashIcon sx={{ fontSize: 16 }} />
                                          </IconButton>
                                        </span>
                                      </Tooltip>
                                    </TableCell>
                                  )}
                                </TableRow>
                              );
                            })}
                          </React.Fragment>
                        );
                      })
                    )}
                  </TableBody>
                </Table>
              </TableContainer>
            </Paper>
          </Box>

          {/* RIGHT PANE: CHƯƠNG TRÌNH ĐÀO TẠO CỦA KHÓA */}
          <Box sx={{ minWidth: 0, display: "flex" }}>
            <Paper
              variant="outlined"
              sx={{
                p: 1.25,
                width: "100%",
                minWidth: 0,
                minHeight: { xs: 360, lg: 360 },
                display: "flex",
                flexDirection: "column",
                borderColor: "#D7E4EE",
                bgcolor: "#FFFFFF",
                boxShadow: "none",
              }}
            >
              {!curriculumId || !curriculum ? (
                <Box sx={{ py: 6, textAlign: "center" }}>
                  <Alert severity="info" sx={{ mb: 2, maxWidth: 500, mx: "auto" }}>
                    Vui lòng chọn một chương trình đào tạo ở bảng bên trái hoặc bấm nút <strong>"+ Lập CTĐT mới"</strong> để bắt đầu.
                  </Alert>
                  {isAdmin && curriculums.length === 0 && (
                    <Button
                      size="small"
                      variant="contained"
                      startIcon={<PlusIcon />}
                      onClick={handleOpenCreateCurriculum}
                      disabled={curriculumCodeLoading}
                      sx={{
                        minHeight: 32,
                        fontSize: 12,
                        fontWeight: 700,
                        bgcolor: "#00658A",
                        textTransform: "none",
                      }}
                    >
                      Lập CTĐT đầu tiên cho ngành
                    </Button>
                  )}
                </Box>
              ) : (
                <Box sx={{ display: "flex", minHeight: 0, minWidth: 0, flex: 1, flexDirection: "column" }}>
                  <Stack
                    direction={{ xs: "column", sm: "row" }}
                    spacing={1}
                    flexWrap="wrap"
                    alignItems={{ xs: "flex-start", sm: "center" }}
                    justifyContent="space-between"
                    sx={{ mb: 0.75, rowGap: 1 }}
                  >
                    <Stack direction="row" spacing={1} alignItems="center" flexWrap="wrap" sx={{ minWidth: 0, flex: "1 1 280px" }}>
                      <Typography variant="subtitle2" sx={{ fontWeight: 700, color: "#173E75", fontSize: 14 }}>
                        {curriculum.name}
                      </Typography>
                      <Chip
                        size="small"
                        label={curriculum.code}
                        sx={{ minHeight: 24, fontSize: 11, fontWeight: 700, bgcolor: "#E6F4EA", color: "#137B3B", border: "1px solid #137B3B" }}
                      />
                      <Chip
                        size="small"
                        label={`Khóa ${curriculum.applicableFromYear || "—"}`}
                        sx={{ minHeight: 24, fontSize: 11, fontWeight: 700, bgcolor: "#E1F0F8", color: "#00658A", border: "1px solid #00658A" }}
                      />
                      {matrixSaving && <CircularProgress size={14} sx={{ color: "#00658A" }} />}
                      {(curriculum.classGroups || []).length > 0 && (
                        <Box sx={{ flexBasis: "100%", mt: "2px !important" }}>
                          <Tooltip title={`Các lớp áp dụng CTĐT này: ${curriculum.classGroups.map((g) => g.code).join(", ")}`}>
                            <Typography component="span" sx={{ color: "#607486", fontSize: 12, fontWeight: 500 }}>
                              {curriculum.classGroups.length} lớp đang áp dụng
                            </Typography>
                          </Tooltip>
                        </Box>
                      )}
                    </Stack>

                    {isAdmin && (
                      <Stack
                        direction="row"
                        spacing={0.75}
                        flexWrap="wrap"
                        alignItems="center"
                        sx={{ maxWidth: "100%", rowGap: 0.75 }}
                      >
                        <Button
                          size="small"
                          variant="contained"
                          startIcon={<PlusIcon />}
                          onClick={handleOpenAddSubjects}
                          disabled={matrixSaving || curriculumInUse}
                          sx={{
                            minHeight: 32,
                            px: 1.5,
                            fontSize: 11.5,
                            fontWeight: 700,
                            textTransform: "none",
                            bgcolor: "#00658A",
                            boxShadow: "none",
                            "&:hover": { bgcolor: "#06729b", boxShadow: "none" },
                          }}
                        >
                          Thêm học phần từ danh mục
                        </Button>
                        {curriculumSubjects.length > 0 && (
                          <Button
                            size="small"
                            variant="outlined"
                            color="error"
                            startIcon={<TrashIcon />}
                            onClick={handleClearAllSubjectsFromCurriculum}
                            disabled={matrixSaving || curriculumInUse}
                            sx={{ minHeight: 32, px: 1.5, fontSize: 11.5, fontWeight: 700, textTransform: "none" }}
                          >
                            Làm sạch CTĐT
                          </Button>
                        )}
                      </Stack>
                    )}

                  </Stack>

                  {curriculumInUse && <Typography variant="body2" sx={{ mb: 1.5, color: "#607486" }}>
                    CTĐT đã có dữ liệu đào tạo nên giữ nguyên danh sách môn. Chỉ môn chưa được sử dụng mới được đổi Bắt buộc / Tự chọn.
                  </Typography>}
                  {curriculum.note && <Typography variant="body2" sx={{ mb: 1.5, color: "#607486", whiteSpace: "pre-line" }}>Ghi chú CTĐT: {curriculum.note}</Typography>}

                  <Stack
                    direction={{ xs: "column", lg: "row" }}
                    flexWrap="wrap"
                    alignItems={{ xs: "stretch", lg: "center" }}
                    justifyContent="space-between"
                    sx={{ mb: 0.75, gap: 1 }}
                  >
                    <Stack direction="row" flexWrap="wrap" sx={{ gap: 0.75, minWidth: 0 }}>
                      <Chip
                      size="small"
                      label={`Bắt buộc: ${requiredCredits} TC`}
                      sx={{ minHeight: 24, bgcolor: "#E6F4EA", color: "#137B3B", fontSize: 11, fontWeight: 700 }}
                      />
                      <Chip
                      size="small"
                      label={`Tự chọn: ${electiveCredits} TC`}
                      sx={{ minHeight: 24, bgcolor: "#FEF3E2", color: "#B86216", fontSize: 11, fontWeight: 700 }}
                      />
                      <Chip
                      size="small"
                      label={`Tổng: ${requiredCredits + electiveCredits} TC`}
                      sx={{ minHeight: 24, bgcolor: "#EAF4FB", color: "#00658A", fontSize: 11, fontWeight: 700 }}
                      />
                      <Chip
                      size="small"
                      label={`${curriculumSubjects.length} học phần`}
                      sx={{ minHeight: 24, bgcolor: "#F0F4F8", color: "#607486", fontSize: 11, fontWeight: 600 }}
                      />
                    </Stack>

                    <Stack direction="row" alignItems="center" justifyContent="flex-end" sx={{ flex: "1 1 260px", maxWidth: { xs: "100%", lg: 420 }, minWidth: 0, ml: "auto" }}>
                      <FilterSearchField
                        label=""
                        inputLabel="Tìm kiếm học phần trong chương trình đào tạo"
                        placeholder="Tìm kiếm mã HP, tên học phần..."
                        value={curriculumSubjectSearch}
                        onChange={(event) => setCurriculumSubjectSearch(event.target.value)}
                        sx={{ width: "100%", "& .MuiOutlinedInput-root": { minHeight: 32 } }}
                      />
                    </Stack>
                  </Stack>

                  <TableContainer sx={{ border: "1px solid var(--border-light, #CBD5E1)", boxShadow: "none !important", overflowX: "auto", maxWidth: "100%" }}>
                    <Table size="small" aria-label="Danh mục học phần" sx={{ minWidth: 720 }}>
                      <TableHead>
                        <TableRow sx={{ "& th": { bgcolor: "#F0F4F8", color: "#172B3A", fontWeight: 700, fontSize: 13, py: "8px" } }}>
                          <TableCell sx={{ width: "3.5em", textAlign: "center" }}>STT</TableCell>
                          <TableCell sx={{ width: "6.5em" }}>Mã HP</TableCell>
                          <TableCell sx={{ minWidth: "14em" }}>Tên học phần</TableCell>
                          <TableCell sx={{ width: "3.5em", textAlign: "center" }}>TC</TableCell>
                          <TableCell sx={{ minWidth: "12em" }}>Nhóm kiến thức</TableCell>
                          <TableCell sx={{ minWidth: "11em", textAlign: "center" }}>Loại học phần</TableCell>
                          {isAdmin && <TableCell sx={{ width: "4em", textAlign: "center" }}>Xóa</TableCell>}
                        </TableRow>
                      </TableHead>

                      <TableBody>
                        {filteredCurriculumSubjects.length === 0 ? (
                          <TableRow>
                            <TableCell colSpan={isAdmin ? 7 : 6} align="center" sx={{ py: 4, color: "#607486", fontSize: 12 }}>
                              {curriculumSubjects.length === 0
                                ? <>Chương trình đào tạo hiện chưa có học phần nào. Hãy bấm <strong>"Thêm học phần từ danh mục"</strong> ở trên để chọn các học phần cho khóa này.</>
                                : "Không tìm thấy học phần phù hợp."}
                            </TableCell>
                          </TableRow>
                        ) : (
                          filteredCurriculumSubjects.map((entry, index) => (
                            <TableRow key={entry.id} hover sx={{ "& td": { py: "7px", fontSize: 13, verticalAlign: "middle" } }}>
                              <TableCell align="center" sx={{ color: "#607486", fontSize: 12 }}>
                                {index + 1}
                              </TableCell>
                              <TableCell sx={{ fontFamily: "inherit", fontWeight: 700, color: "#173E75" }}>
                                {entry.code}
                              </TableCell>
                              <TableCell sx={{ fontWeight: 500 }}>{entry.name}</TableCell>
                              <TableCell align="center" sx={{ fontWeight: 600 }}>{entry.credits}</TableCell>
                              <TableCell sx={{ color: "#607486", fontSize: 12, whiteSpace: "nowrap" }}>
                                {SUBJECT_TYPES.find((type) => type.value === entry.blockCode)?.label
                                  || entry.blockName
                                  || entry.blockCode
                                  || "—"}
                              </TableCell>
                              <TableCell align="center">
                                {isAdmin ? <Select size="small" fullWidth value={entry.isRequired ? "required" : "elective"}
                                  inputProps={{ "aria-label": `Loại học phần ${entry.name}` }} disabled={matrixSaving || entry.requirementEditable === false}
                                  onChange={event => handleCurriculumRequirementChange(entry, event.target.value === "required")}
                                  sx={{ fontSize: 12, height: 32 }}>
                                  <MenuItem value="required">Bắt buộc</MenuItem>
                                  <MenuItem value="elective">Tự chọn</MenuItem>
                                </Select> : <Chip size="small" variant="outlined" label={entry.isRequired ? "Bắt buộc" : "Tự chọn"} />}
                                {entry.requirementEditable === false && <Typography variant="caption" sx={{ display: "block", color: "#607486", mt: 0.25 }}>Đã sử dụng — giữ nguyên</Typography>}
                              </TableCell>
                              {isAdmin && (
                                <TableCell align="center">
                                  <Tooltip title="Loại học phần khỏi CTĐT này">
                                    <IconButton
                                      aria-label={`Loại học phần ${entry.subject?.name || ""} khỏi CTĐT`.trim()}
                                      size="small"
                                      color="error"
                                      disabled={matrixSaving || curriculumInUse}
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        handleRemoveSubjectFromCurriculum(entry);
                                      }}
                                      sx={{ p: 0.5 }}
                                    >
                                      <TrashIcon sx={{ fontSize: 16 }} />
                                    </IconButton>
                                  </Tooltip>
                                </TableCell>
                              )}
                            </TableRow>
                          ))
                        )}
                      </TableBody>
                    </Table>
                  </TableContainer>


                </Box>
              )}
            </Paper>
          </Box>
        </Box>
      )}


      <AppDialog
        open={sharingPromptOpen}
        onClose={() => setSharingPromptOpen(false)}
        maxWidth="sm"
        title="Học phần này đã có ở chuyên ngành khác"
        closeButtonAriaLabel="Đóng lựa chọn học chung"
        actions={
          !sharingPromptSelecting ? (
            <>
              <Button
                variant="outlined"
                onClick={() => handleSaveSubjectDraft(sharingPromptKeepOpen, null, { skipSharingPrompt: true })}
              >
                Không
              </Button>
              <Button variant="contained" onClick={() => setSharingPromptSelecting(true)}>
                Có
              </Button>
            </>
          ) : (
            <>
              <Button variant="outlined" onClick={() => setSharingPromptSelecting(false)}>Quay lại</Button>
              <Button
                variant="contained"
                disabled={sharingPromptMajorIds.length === 0}
                onClick={handleConfirmSuggestedSharing}
              >
                Xác nhận học chung
              </Button>
            </>
          )
        }
      >
        {!sharingPromptSelecting ? (
          <Alert
            severity="info"
            sx={{
              alignItems: "center",
              border: "1px solid #D7EAF3",
              borderRadius: "4px",
              bgcolor: "#F4FAFD",
              color: "#425466",
              fontSize: 13,
              lineHeight: 1.55,
              "& .MuiAlert-icon": { color: "var(--icon-primary)", py: 0.25 },
              "& .MuiAlert-message": { py: 0.25 },
            }}
          >
            Đã tìm thấy học phần <strong>“{subjectDraft.name.trim()}”</strong> ({Number(subjectDraft.credits || 0)} tín chỉ)
            tại chuyên ngành <strong>{matchingMajorLabels.join(", ")}</strong>. Bạn có muốn cho {matchingMajorLabels.length === 1 ? "hai chuyên ngành" : "các chuyên ngành"} ghép học chung học phần này không?
          </Alert>
        ) : (
          <Stack spacing={1.25}>
            <Typography variant="body2" sx={{ color: "#425466", fontSize: 13, lineHeight: 1.5 }}>
              Chọn các chuyên ngành sẽ học chung. Mỗi chuyên ngành vẫn giữ mã học phần riêng.
            </Typography>
            <Paper variant="outlined" sx={{ overflow: "hidden", borderColor: "#D7E4EE", borderRadius: "6px" }}>
              <FormControlLabel
                sx={{ m: 0, px: 1.5, py: 0.5, width: "100%", bgcolor: "#F4F7FA" }}
                control={(
                  <Checkbox
                    checked={eligibleSharingMajors.length > 0
                      && sharingPromptMajorIds.length === eligibleSharingMajors.length}
                    indeterminate={sharingPromptMajorIds.length > 0
                      && sharingPromptMajorIds.length < eligibleSharingMajors.length}
                    onChange={(event) => setSharingPromptMajorIds(
                      event.target.checked ? eligibleSharingMajors.map((major) => major.id) : [],
                    )}
                  />
                )}
                label={<Typography sx={{ fontWeight: 700, fontSize: 13.5, color: "#172B3A" }}>Chọn tất cả</Typography>}
              />
              <Divider />
              {eligibleSharingMajors.map((targetMajor, index) => {
                const existingSubject = shareableExistingSubjects.find((subject) => subject.majorId === targetMajor.id);
                return (
                  <React.Fragment key={targetMajor.id}>
                    {index > 0 && <Divider />}
                    <FormControlLabel
                      sx={{
                        m: 0, px: 1.5, py: 0.5, width: "100%",
                        "&:hover": { bgcolor: "#F8FBFD" },
                      }}
                      control={(
                        <Checkbox
                          checked={sharingPromptMajorIds.includes(targetMajor.id)}
                          onChange={(event) => setSharingPromptMajorIds((ids) => (
                            event.target.checked
                              ? [...ids, targetMajor.id]
                              : ids.filter((id) => id !== targetMajor.id)
                          ))}
                        />
                      )}
                      label={(
                        <Box>
                          <Typography sx={{ fontSize: 13.5, fontWeight: 600, color: "#172B3A" }}>
                            {targetMajor.code ? `${targetMajor.code} — ` : ""}{targetMajor.name || "Chuyên ngành khác"}
                          </Typography>
                          <Typography variant="caption" sx={{ color: "#607486" }}>
                            {existingSubject
                              ? `Đã có mã học phần: ${existingSubject.codeText || existingSubject.code || existingSubject.codeNumber} · ${existingSubject.credits} tín chỉ`
                              : "Chưa có học phần này — sẽ nhập mã riêng ở bước tiếp theo"}
                          </Typography>
                        </Box>
                      )}
                    />
                  </React.Fragment>
                );
              })}
            </Paper>
          </Stack>
        )}
      </AppDialog>

      {/* DIALOG: NHẬP MÃ RIÊNG CHO HỌC PHẦN LIÊN NGÀNH */}
      <AppDialog
        open={sharedCodesOpen}
        onClose={() => setSharedCodesOpen(false)}
        maxWidth="md"
        title="Mã học phần theo từng chuyên ngành"
        actions={
          <>
            <Button variant="outlined" onClick={() => setSharedCodesOpen(false)}>Quay lại</Button>
            <Button variant="contained" onClick={handleConfirmSharedCodes}>Tạo cho tất cả chuyên ngành</Button>
          </>
        }
      >
        <Alert severity="info" sx={{ mb: 2, borderRadius: "4px" }}>
          Thông tin tên môn, số tín chỉ và nhóm kiến thức được dùng chung; mỗi chuyên ngành phải có mã học phần riêng.
        </Alert>
        <Stack spacing={1.25}>
          <Stack direction="row" spacing={1.5} alignItems="center">
            <Box sx={{ flex: 1 }} />
            <Typography sx={{ width: 120, fontWeight: 700 }}>Mã số</Typography>
            <Typography sx={{ width: 180, fontWeight: 700 }}>Mã chữ</Typography>
          </Stack>
          <Stack direction="row" spacing={1.5} alignItems="center">
            <Typography sx={{ flex: 1, fontWeight: 700 }}>{selectedMajor?.code} — {selectedMajor?.name}</Typography>
            <TextField size="small" inputProps={{ 'aria-label': 'Mã số' }} value={subjectDraft.codeNumber} disabled sx={{ width: 120 }} />
            <TextField size="small" inputProps={{ 'aria-label': 'Mã chữ' }} value={subjectDraft.codeText} disabled sx={{ width: 180 }} />
          </Stack>
          {sharedCodes.map((item, index) => {
            const targetMajor = majors.find((major) => major.id === item.majorId);
            return (
              <Stack key={item.majorId} direction="row" spacing={1.5} alignItems="center">
                <Typography sx={{ flex: 1, fontWeight: 600 }}>{targetMajor?.code} — {targetMajor?.name}</Typography>
                <TextField size="small" type="number" value={item.codeNumber}
                  inputProps={{ min: 1, 'aria-label': 'Mã số' }} sx={{ width: 120 }}
                  onChange={(event) => setSharedCodes((rows) => rows.map((row, rowIndex) => rowIndex === index ? { ...row, codeNumber: event.target.value } : row))} />
                <TextField size="small" value={item.codeText} sx={{ width: 180 }}
                  inputProps={{ maxLength: 20, 'aria-label': 'Mã chữ' }}
                  onChange={(event) => setSharedCodes((rows) => rows.map((row, rowIndex) => rowIndex === index ? { ...row, codeText: event.target.value.toUpperCase() } : row))} />
              </Stack>
            );
          })}
        </Stack>
      </AppDialog>

      {/* DIALOG: THÊM HỌC PHẦN TỪ DANH MỤC VÀO CTĐT */}
      <AppDialog
        open={isAddSubjectsOpen}
        onClose={() => setIsAddSubjectsOpen(false)}
        maxWidth="md"
        title={(
          <Box>
            <Typography component="div" sx={{ fontWeight: 700, color: "#173E75", fontSize: 16 }}>
              Thêm học phần vào CTĐT: {curriculum?.name || curriculum?.code}
            </Typography>
            <Typography variant="caption" sx={{ display: "block", color: "#607486", fontWeight: 400, mt: 0.5 }}>
              Chọn các học phần từ Danh mục học phần chung của Viện hoặc học phần của ngành để đưa vào khung chương trình đào tạo của khóa {curriculum?.applicableFromYear || year}.
            </Typography>
          </Box>
        )}
        actions={
          <Box sx={{ display: "flex", justifyContent: "space-between", alignItems: "center", width: "100%" }}>
            <Typography variant="body2" sx={{ fontWeight: 600, color: "#173E75" }}>
              Đã chọn: <strong>{selectedCatalogSubjectIds.length}</strong> môn (
              {selectedCatalogSubjectIds
                .map((id) => subjects.find((s) => s.id === id)?.credits || 0)
                .reduce((a, b) => a + Number(b), 0)}{" "}
              TC)
            </Typography>
            <Stack direction="row" spacing={1}>
              <Button
                size="small"
                variant="outlined"
                onClick={() => setIsAddSubjectsOpen(false)}
                sx={{ height: 32, fontSize: 12, borderRadius: "4px" }}
              >
                Hủy
              </Button>
              <Button
                size="small"
                variant="contained"
                startIcon={<QueueListIcon />}
                disabled={selectedCatalogSubjectIds.length === 0 || matrixSaving}
                onClick={handleAddSubjectsToCurriculum}
                sx={{
                  height: 32,
                  fontSize: 12,
                  fontWeight: 700,
                  bgcolor: "#00658A",
                  borderRadius: "4px",
                  textTransform: "none",
                  "&:hover": { bgcolor: "#06729b" },
                }}
              >
                Thêm vào CTĐT ({selectedCatalogSubjectIds.length})
              </Button>
            </Stack>
          </Box>
        }
      >
          {/* Search & Filter */}
          <Stack direction={{ xs: "column", sm: "row" }} spacing={1.5} alignItems="flex-end" sx={{ mb: 2 }}>
            <FilterSearchField
              placeholder="Tìm theo mã hoặc tên học phần..."
              value={addSubjectSearch}
              onChange={(e) => setAddSubjectSearch(e.target.value)}
              sx={{ flexGrow: 1, width: { xs: "100%", sm: "auto" } }}
            />
            <FilterSelectField label="Nhóm kiến thức" sx={{ minWidth: 190, width: { xs: "100%", sm: "auto" } }}
                value={addSubjectTypeFilter}
                onChange={(e) => setAddSubjectTypeFilter(e.target.value)}
              >
                <MenuItem value="ALL" sx={{ fontSize: 12 }}>Tất cả nhóm kiến thức</MenuItem>
                {SUBJECT_TYPES.map((t) => (
                  <MenuItem key={t.value} value={t.value} sx={{ fontSize: 12 }}>
                    {t.label}
                  </MenuItem>
                ))}
            </FilterSelectField>
          </Stack>

          {/* List of available subjects */}
          {availableCatalogSubjects.length === 0 ? (
            <Alert severity="info" sx={{ borderRadius: "2px" }}>
              Tất cả học phần trong Danh mục ngành đã có mặt trong CTĐT này. Nếu cần thêm môn mới, hãy khai báo tại Tab 1 (Danh mục học phần).
            </Alert>
          ) : (
            <TableContainer sx={{ maxHeight: 380, border: "1px solid #DFE4E8", borderRadius: "2px" }}>
              <Table size="small" stickyHeader>
                <TableHead>
                  <TableRow sx={{ "& th": { bgcolor: "#F0F4F8", fontWeight: 700, fontSize: 11, py: "6px" } }}>
                    <TableCell sx={{ width: 40, textAlign: "center" }}>
                      <Checkbox
                        size="small"
                        checked={
                          filteredAvailableSubjects.length > 0 &&
                          selectedCatalogSubjectIds.length === filteredAvailableSubjects.length
                        }
                        indeterminate={
                          selectedCatalogSubjectIds.length > 0 &&
                          selectedCatalogSubjectIds.length < filteredAvailableSubjects.length
                        }
                        onChange={handleToggleSelectAllAvailable}
                        sx={{ p: 0.2 }}
                      />
                    </TableCell>
                    <TableCell sx={{ width: 90 }}>Mã HP</TableCell>
                    <TableCell>Tên học phần</TableCell>
                    <TableCell sx={{ width: 50, textAlign: "center" }}>TC</TableCell>
                    <TableCell sx={{ width: 190, whiteSpace: "nowrap" }}>Nhóm kiến thức</TableCell>
                    <TableCell sx={{ width: 110, textAlign: "center" }}>Mặc định từ danh mục</TableCell>
                  </TableRow>
                </TableHead>
                <TableBody>
                  {filteredAvailableSubjects.length === 0 ? (
                    <TableRow>
                      <TableCell colSpan={6} align="center" sx={{ py: 3, color: "#607486", fontSize: 12 }}>
                        Không tìm thấy học phần nào khớp với từ khóa tìm kiếm.
                      </TableCell>
                    </TableRow>
                  ) : (
                    filteredAvailableSubjects.map((s) => {
                      const isSelected = selectedCatalogSubjectIds.includes(s.id);
                      const typeObj = SUBJECT_TYPES.find((t) => t.value === s.subjectType) || {
                        label: s.subjectType || "CN",
                        color: "#173E75",
                      };
                      return (
                        <TableRow
                          key={s.id}
                          hover
                          selected={isSelected}
                          onClick={() => handleToggleSelectSubject(s.id)}
                          sx={{ cursor: "pointer", "& td": { py: "5px", fontSize: 12 } }}
                        >
                          <TableCell align="center" onClick={(e) => e.stopPropagation()}>
                            <Checkbox
                              size="small"
                              checked={isSelected}
                              onChange={() => handleToggleSelectSubject(s.id)}
                              sx={{ p: 0.2 }}
                            />
                          </TableCell>
                          <TableCell sx={{ fontFamily: "inherit", fontWeight: 700, color: "#173E75" }}>
                            {s.codeText || s.codeNumber}
                          </TableCell>
                          <TableCell sx={{ fontWeight: 500 }}>{s.name}</TableCell>
                          <TableCell align="center" sx={{ fontWeight: 600 }}>{s.credits}</TableCell>
                          <TableCell>
                            <Chip
                              size="small"
                              label={typeObj.label}
                              sx={{
                                height: 22,
                                fontSize: 11,
                                fontWeight: 600,
                                bgcolor: `${typeObj.color}15`,
                                color: typeObj.color,
                                border: `1px solid ${typeObj.color}40`,
                              }}
                            />
                          </TableCell>
                          <TableCell align="center">
                            {s.isRequired !== false ? (
                              <Chip
                                size="small"
                                label="Học bắt buộc"
                                sx={{
                                  height: 22,
                                  fontSize: 11,
                                  fontWeight: 600,
                                  bgcolor: "#EAF7EE",
                                  color: "#137B3B",
                                  border: "1px solid #137B3B40",
                                }}
                              />
                            ) : (
                              <Chip
                                size="small"
                                label="Tự chọn"
                                sx={{
                                  height: 22,
                                  fontSize: 11,
                                  fontWeight: 600,
                                  bgcolor: "#FFF4E5",
                                  color: "#B86216",
                                  border: "1px solid #B8621640",
                                }}
                              />
                            )}
                          </TableCell>
                        </TableRow>
                      );
                    })
                  )}
                </TableBody>
              </Table>
            </TableContainer>
          )}
      </AppDialog>

      {/* DIALOG: LẬP CTĐT KHÓA MỚI */}
      <AppDialog
        open={isCreateCurriculumOpen}
        onClose={() => setIsCreateCurriculumOpen(false)}
        maxWidth="sm"
        title={(
          <Box>
            <Typography component="div" sx={{ fontWeight: 700, color: "#173E75", fontSize: 16 }}>
              Lập chương trình đào tạo theo khóa
            </Typography>
            <Typography variant="caption" sx={{ display: "block", color: "#607486", fontWeight: 400, mt: 0.5 }}>
              Ngành: <strong>{selectedMajor?.name}</strong>{selectedMajor?.code ? ` (${selectedMajor.code})` : ""} — Trình độ: {level === "doctorate" ? "Tiến sĩ" : "Thạc sĩ"}
            </Typography>
            <Typography variant="caption" sx={{ display: "block", color: "#607486", fontWeight: 400, mt: 0.25 }}>
              Một khóa có thể có nhiều CTĐT; mỗi lớp sẽ chọn CTĐT của mình ở trang “Tạo nhóm học viên”.
            </Typography>
          </Box>
        )}
        actions={
          <>
            <Button
              size="small"
              variant="outlined"
              onClick={() => setIsCreateCurriculumOpen(false)}
              sx={{ height: 32, fontSize: 12, borderRadius: "4px" }}
            >
              Hủy
            </Button>
            <Button
              size="small"
              variant="contained"
              disabled={matrixSaving || !createCurriculumForm.code?.trim() || !createCurriculumForm.name?.trim()}
              onClick={handleCreateCurriculum}
              sx={{
                height: 32,
                fontSize: 12,
                fontWeight: 700,
                bgcolor: "#00658A",
                borderRadius: "4px",
                textTransform: "none",
                "&:hover": { bgcolor: "#06729b" },
              }}
            >
              Lập chương trình đào tạo
            </Button>
          </>
        }
      >
          <Stack spacing={2}>
            <Stack direction="row" spacing={2}>
              <FormControl size="small" sx={{ width: 150 }}>
                <Typography variant="caption" sx={{ fontWeight: 700, color: "#173E75", mb: 0.5 }}>
                  Khóa áp dụng *
                </Typography>
                <Select
                  value={createCurriculumForm.applicableFromYear}
                  onChange={(e) => {
                    const y = e.target.value;
                    const mCode = selectedMajor?.code || "NGANH";
                    const mName = selectedMajor?.name || "";
                    setCreateCurriculumForm((p) => ({
                      ...p,
                      applicableFromYear: y,
                      code: curriculumCodeEdited ? p.code : suggestCurriculumCode(mCode, y, curriculumCodeOptions),
                      name: `Chương trình đào tạo ${mName} - Khóa ${y}`,
                    }));
                  }}
                  sx={{ height: 36, fontSize: 13 }}
                >
                  {years.map((y) => (
                    <MenuItem key={y} value={y} sx={{ fontSize: 13 }}>
                      Khóa {y}
                    </MenuItem>
                  ))}
                </Select>
              </FormControl>

              <Box sx={{ flexGrow: 1 }}>
                <Typography variant="caption" sx={{ fontWeight: 700, color: "#173E75", mb: 0.5, display: "block" }}>
                  Mã CTĐT *
                </Typography>
                <TextField
                  fullWidth
                  size="small"
                  value={createCurriculumForm.code}
                  onChange={(e) => {
                    setCurriculumCodeEdited(true);
                    setCreateCurriculumForm((p) => ({ ...p, code: e.target.value.toUpperCase() }));
                  }}
                  inputProps={{ "aria-label": "Mã CTĐT" }}
                  placeholder="VD: CT-KTPM-2025"
                  sx={cellInputSx}
                />
              </Box>
            </Stack>

            {(() => {
              const sameYear = curriculums.filter((c) => String(c.applicableFromYear) === String(createCurriculumForm.applicableFromYear));
              if (sameYear.length === 0) return null;
              return (
                <Alert severity="info" sx={{ borderRadius: "4px", py: 0.5 }}>
                  Khóa <strong>{createCurriculumForm.applicableFromYear}</strong> hiện đã có {sameYear.length} CTĐT:{" "}
                  {sameYear.map((c) => c.code).join(", ")}. Hệ thống cho phép một khóa có nhiều CTĐT — hãy đặt <strong>mã CTĐT khác nhau</strong> để phân biệt.
                </Alert>
              );
            })()}

            <Box>
              <Typography variant="caption" sx={{ fontWeight: 700, color: "#173E75", mb: 0.5, display: "block" }}>
                Tên chương trình đào tạo *
              </Typography>
              <TextField
                fullWidth
                size="small"
                value={createCurriculumForm.name}
                onChange={(e) => setCreateCurriculumForm((p) => ({ ...p, name: e.target.value }))}
                placeholder="VD: Chương trình đào tạo Kỹ thuật phần mềm - Khóa 2025"
                sx={cellInputSx}
              />
            </Box>

            <Box>
              <Typography variant="caption" sx={{ fontWeight: 700, color: "#173E75", mb: 0.5, display: "block" }}>
                Ghi chú
              </Typography>
              <TextField
                fullWidth
                size="small"
                value={createCurriculumForm.note}
                onChange={(e) => setCreateCurriculumForm((p) => ({ ...p, note: e.target.value }))}
                placeholder="Ghi chú về quyết định ban hành, thời gian áp dụng..."
                sx={cellInputSx}
              />
            </Box>

            <Paper variant="outlined" sx={{ p: 1.5, bgcolor: "#F8FAFC", borderColor: "#E2E8F0", borderRadius: "4px" }}>
              <FormControlLabel
                control={
                  <Checkbox
                    checked={createCurriculumForm.autoPopulateFromCatalog}
                    onChange={(e) => setCreateCurriculumForm((p) => ({ ...p, autoPopulateFromCatalog: e.target.checked }))}
                    size="small"
                    sx={{ color: "#00658A", "&.Mui-checked": { color: "#00658A" } }}
                  />
                }
                label={
                  <Box>
                    <Typography variant="body2" sx={{ fontWeight: 600, color: "#173E75" }}>
                      Tự động nạp sẵn các học phần từ Danh mục môn học của ngành
                    </Typography>
                    <Typography variant="caption" sx={{ color: "#607486" }}>
                      Nếu bỏ chọn, CTĐT ban đầu sẽ trống và bạn có thể tự chọn từng môn từ danh mục vào sau.
                    </Typography>
                  </Box>
                }
              />
            </Paper>
          </Stack>
      </AppDialog>

      <SubjectImportDialog
        open={subjectImportOpen}
        onClose={() => setSubjectImportOpen(false)}
        majorId={majorId}
        majorName={selectedMajor?.name || ""}
        program={level}
        existingSubjects={subjects}
        onImported={() => {
          notifySubjectCatalogChanged();
          return loadData();
        }}
      />

      <ConfirmDialog
        open={confirmState.open}
        onClose={() => setConfirmState((s) => ({ ...s, open: false }))}
        onConfirm={() => {
          const action = confirmState.onConfirm;
          setConfirmState((s) => ({ ...s, open: false }));
          if (action) action();
        }}
        title={confirmState.title}
        content={confirmState.content}
        confirmLabel={confirmState.confirmLabel}
        cancelLabel={confirmState.cancelLabel}
        confirmColor={confirmState.confirmColor}
      />
    </FeatureLayout>
  );
};

export default TrainingPlan;
