import { usePermissions } from "../../features/accounts/usePermissions";
import DateField from "../../components/DateField";
import useTrainingYears from "../../hooks/useTrainingYears";
import useActiveCities from "../../hooks/useActiveCities";
import { formatDate } from "../../utils/dateFormat";
import IntakeRoundSelect, { matchesIntakeRound } from "../../components/IntakeRoundSelect";
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import axios from "axios";
import { profileCategoryLabel, profileCategoryOptions } from "../../features/admission/profileCategories";
import { RELIGIONS } from "../../features/admission/religions";
import { STUDY_STATUS_OPTIONS, isStudyManagementStatus, studyManagementStatuses, studyManagementStatusLabel } from "../../features/admission/studyManagement";
import { toast } from "react-toastify";
import "react-toastify/dist/ReactToastify.css";
import {
  Box, Button, Checkbox, Chip, CircularProgress, Dialog, DialogActions,
  DialogContent, DialogTitle, FormControlLabel,
  IconButton, MenuItem, Paper, Radio, RadioGroup, Select,
  Stack, TableBody, TableCell, TableContainer, TableRow,
  TextField, Tooltip, Typography,
} from "@mui/material";
import { ArrowUpTrayIcon, CheckCircleIcon, EyeIcon, PencilSquareIcon, PhotoIcon, PlusIcon, UserIcon, XMarkIcon } from "../../components/AppIcons";
import { API_BASE_URL } from "../../config/http";
import FeatureLayout from "../../components/FeatureLayout";
import InlineReportExport from "../../components/InlineReportExport";
import PageExportBoundary from "../../components/PageExportBoundary";
import { collectReportPages, tableReport } from "../../utils/reportExport";
import { preloadPage } from "../../utils/lazyPage";
import ListPagination from "../../components/ListPagination";
import ResizableTable from "../../components/ResizableTable";
import useTableColumnFilter from "../../hooks/useTableColumnFilter";
import AdmissionTuitionCheckbox from "../../features/admission/AdmissionTuitionCheckbox";
import AdmissionRecordImportDialog from "../../features/admission/AdmissionRecordImportDialog";
import FilterSearchField from "../../components/FilterSearchField";
import FilterSelectField from "../../components/FilterSelectField";
import { getSelectableMajors, normalizeMajorsResponse, selectMajorForLevel } from "../../utils/majors";
import { personNameParts, nameInputError, normalizeNameInput } from "../../utils/personName";
import { notifyGradebookSaved } from "../../utils/gradebookRevision";
import {
  disciplineOptionLabel, disciplinesFromMajors, majorDisciplineId, majorsForDiscipline,
} from "../../utils/disciplineScope";

const currentYear = new Date().getFullYear();
const PAGE_SIZE = 15;
const PAGE_SIZE_OPTIONS = [15, 30, 50, 100];

const TRAINING_LEVELS = [
  { value: "Thạc sĩ", label: "Thạc sĩ" },
  { value: "Tiến sĩ", label: "Tiến sĩ" },
];

const TRAINING_MODE_GROUPS = [
  "Chính quy",
  "Đào tạo từ xa",
  "Vừa làm - Vừa học",
];

const TRAINING_MODES = [
  "Cử tuyển",
  "Đào tạo liên thông",
  "Đào tạo thông thường",
  "Đào tạo văn bằng 2",
];

const RECEIPT_TYPES = [
  "Trực tiếp",
  "Online",
];


const STUDY_STATUSES = [
  "Nộp hồ sơ đầu vào",
  "Đủ điều kiện dự tuyển",
  "Đã trúng tuyển",
  "Không trúng tuyển",
  "Đang học",
  "Bảo lưu",
  "Đang bảo lưu",
  "Bảo lưu quá hạn",
  "Thôi học",
  "Đã thôi học",
  "Đã tốt nghiệp",
  "Xoá tên",
  "Tạm hoãn",
  "Từ chối",
];

const DOCUMENT_ITEMS = [
  { key: "docDecision", label: "Quyết định cử đi học" },
  { key: "docApplication", label: "Đơn xin dự thi" },
  { key: "docCurriculumVitae", label: "Sơ yếu lý lịch" },
  { key: "docDegree", label: "Bằng tốt nghiệp" },
  { key: "docHealthCert", label: "Giấy khám sức khoẻ" },
  { key: "docPhoto", label: "Ảnh hồ sơ" },
  { key: "docSupplement", label: "Học bổ sung" },
  { key: "docTranscript", label: "Bảng điểm" },
];

const DEGREE_TYPES = [
  "Chính quy",
  "Vừa làm - Vừa học",
  "Đào tạo từ xa",
];

const GRAD_CLASSIFICATIONS = [
  "Xuất sắc",
  "Giỏi",
  "Khá",
  "Trung bình khá",
  "Trung bình",
];

const createEmptyForm = (defaultYear = String(currentYear)) => ({
  id: null,
  code: "",
  lastName: "",
  firstName: "",
  fullName: "",
  dob: "2000-01-01",
  idCard: "",
  gender: "Nam",
  phone: "",
  email: "",
  pob: "Hải Phòng",
  receiptType: "Trực tiếp",
  profileCategory: "Bình thường",
  admissionDate: new Date().toISOString().split("T")[0],
  photo: "",

  isExemptForeignLanguage: false,
  trainingModeGroup: "Chính quy",
  trainingLevel: "Thạc sĩ",
  trainingModeName: "Đào tạo thông thường",
  majorId: "",
  majorName: "",
  language: "Tiếng Việt",
  studyStatus: "Nộp hồ sơ đầu vào",
  academicYear: defaultYear,
  intakeRound: "",

  nationality: "Việt Nam",
  ethnicity: "Kinh",
  religion: "Không",
  city: "Thành phố Hải Phòng",
  ward: "",

  documents: {
    docDecision: false,
    docApplication: true,
    docCurriculumVitae: true,
    docDegree: true,
    docHealthCert: true,
    docPhoto: true,
    docSupplement: false,
    docTranscript: true,
  },

  priorityObject: "",
  workplace: "",
  job: "",
  supplementSubjectsCount: 0,
  gradSchool: "Trường Đại học Hàng hải Việt Nam",
  gradDegreeType: "Chính quy",
  gradYear: "2022",
  gpa: "3.20",
  gradMajor: "",
  gradClassification: "Khá",
  diplomaNumber: "",
  registryBookNumber: "",
  note: "",
});

const cellInputSx = {
  "& .MuiInputBase-root": {
    height: 32,
    fontSize: 12.5,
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

const EmbeddedList = ({ children, title, exportConfig }) => <PageExportBoundary title={title} config={exportConfig}>{children}</PageExportBoundary>;

const AdmissionRecords = ({ mode = "applications", embedded = false }) => {
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const isStudyManagement = mode === "study-management";
  const isMastersList = mode === "admitted-masters" || isStudyManagement;
  const ListLayout = embedded ? EmbeddedList : FeatureLayout;
  const recordDetailBase = isStudyManagement ? "/masters/study-leaves" : isMastersList ? "/masters/admitted-records" : "/plan/admission-records";
  const recordDetailUrl = id => `${recordDetailBase}/${id}${isStudyManagement ? "?returnView=records" : ""}`;
  // Global Filter State
  const [intakeRound, setIntakeRound] = useState("");
  const [year, setYear] = useState(isStudyManagement ? "" : String(currentYear));
  const years = useTrainingYears(year, setYear);
  const [levelFilter, setLevelFilter] = useState(isMastersList ? "Thạc sĩ" : "ALL");
  const [disciplineFilter, setDisciplineFilter] = useState("");
  const [majorFilter, setMajorFilter] = useState("ALL");
  const [classGroupFilter, setClassGroupFilter] = useState("");
  const [classGroups, setClassGroups] = useState([]);
  const [statusFilter, setStatusFilter] = useState("ALL");
  const [search, setSearch] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const initialPage = Math.max(1, Number.parseInt(searchParams.get("page") || "1", 10) || 1);
  const initialPageSize = PAGE_SIZE_OPTIONS.includes(Number(searchParams.get("pageSize"))) ? Number(searchParams.get("pageSize")) : PAGE_SIZE;
  const [page, setPageState] = useState(initialPage);
  const [pageSize, setPageSizeState] = useState(initialPageSize);
  const syncPaginationParams = useCallback((nextPage, nextPageSize) => {
    const next = new URLSearchParams(searchParams);
    if (nextPage > 1) next.set("page", String(nextPage));
    else next.delete("page");
    if (nextPageSize !== PAGE_SIZE) next.set("pageSize", String(nextPageSize));
    else next.delete("pageSize");
    if (next.toString() !== searchParams.toString()) {
      setSearchParams(next, { replace: true });
    }
  }, [searchParams, setSearchParams]);
  const setPage = useCallback((nextPage) => {
    const safePage = Math.max(1, Number(nextPage) || 1);
    setPageState(safePage);
    syncPaginationParams(safePage, pageSize);
  }, [pageSize, syncPaginationParams]);
  const handlePageSizeChange = useCallback((nextSize) => {
    setPageSizeState(nextSize);
    setPageState(1);
    syncPaginationParams(1, nextSize);
  }, [syncPaginationParams]);

  // Data State
  const [records, setRecords] = useState([]);
  const [pagination, setPagination] = useState({ page: initialPage, pageSize: initialPageSize, total: 0, totalPages: 1 });
  const [stats, setStats] = useState({ total: 0, mastersCount: 0, doctoralCount: 0, eligibleCount: 0 });
  const [majors, setMajors] = useState([]);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [selectedTuition, setSelectedTuition] = useState([]);
  const { can } = usePermissions();
  const isAdmin = can("admission.manage");
  const canConfirmTuitionBatch = mode === "admitted-masters" && isAdmin;

  // Dialog State
  const [isFormOpen, setIsFormOpen] = useState(false);
  const [importDialogOpen, setImportDialogOpen] = useState(false);
  const [formData, setFormData] = useState(createEmptyForm(String(currentYear)));
  const cityOptions = useActiveCities(formData.city);
  const [fieldTouched, setFieldTouched] = useState({});
  const lastNameError = nameInputError(formData.lastName, "Họ đệm");
  const firstNameError = nameInputError(formData.firstName, "Tên");
  const phoneError = "";
  const idCardError = "";
  const [formDisciplineId, setFormDisciplineId] = useState("");

  const selectableMajors = useMemo(
    () => getSelectableMajors(majors, formData.trainingLevel),
    [majors, formData.trainingLevel],
  );
  const filterMajors = useMemo(
    () => levelFilter === "ALL"
      ? normalizeMajorsResponse(majors).filter((major) => major.active !== false)
      : getSelectableMajors(majors, levelFilter),
    [majors, levelFilter],
  );
  const filterDisciplines = useMemo(() => disciplinesFromMajors(filterMajors), [filterMajors]);
  const visibleFilterMajors = useMemo(
    () => majorsForDiscipline(filterMajors, disciplineFilter),
    [filterMajors, disciplineFilter],
  );
  const formDisciplines = useMemo(() => disciplinesFromMajors(selectableMajors), [selectableMajors]);
  const visibleSelectableMajors = useMemo(
    () => majorsForDiscipline(selectableMajors, formDisciplineId),
    [selectableMajors, formDisciplineId],
  );

  const fileInputRef = useRef(null);

  const selectableTuitionRows = records.filter((record) => record.trainingLevel === "Thạc sĩ"
    && ["Đã trúng tuyển", "Đang học"].includes(record.studyStatus)
    && record.extraData?.tuitionPayment?.paid !== true && record.updatedAt);
  const selectedTuitionIds = new Set(selectedTuition.map((row) => row.admissionRecordId));
  const selectedOnPage = selectableTuitionRows.filter((row) => selectedTuitionIds.has(row.id)).length;
  useEffect(() => { setSelectedTuition([]); }, [year, intakeRound, levelFilter, disciplineFilter, majorFilter, classGroupFilter, statusFilter, search, isMastersList]);
  const selectTuitionPage = (checked) => {
    const idsOnPage = new Set(selectableTuitionRows.map((row) => row.id));
    setSelectedTuition((previous) => [
      ...previous.filter((row) => !idsOnPage.has(row.admissionRecordId)),
      ...(checked ? selectableTuitionRows.map((row) => ({ admissionRecordId: row.id, updatedAt: row.updatedAt })) : []),
    ]);
  };
  const confirmSelectedTuition = async () => {
    if (!selectedTuition.length || saving) return;
    setSaving(true);
    try {
      const { data } = await axios.put(`${API_BASE_URL}/plan/admission-records/tuition/confirm-batch`, { rows: selectedTuition }, { withCredentials: true });
      setSelectedTuition([]);
      await loadRecords();
      toast.success(`Đã xác nhận học phí nhập học cho ${data.confirmedCount} học viên.`);
    } catch (error) {
      toast.error(error.response?.data?.message || "Không thể xác nhận học phí hàng loạt.");
      if (error.response?.status === 409) { setSelectedTuition([]); await loadRecords(); }
    } finally { setSaving(false); }
  };

  const columns = [
    ...(canConfirmTuitionBatch ? [{
      key: "selectTuition", label: "Chọn học viên", width: 64, minWidth: 64, align: "center",
      header: <Checkbox size="small" inputProps={{ "aria-label": "Chọn tất cả học viên chưa nộp học phí trên trang này" }}
        disabled={saving || loading || !selectableTuitionRows.length}
        checked={selectableTuitionRows.length > 0 && selectedOnPage === selectableTuitionRows.length}
        indeterminate={selectedOnPage > 0 && selectedOnPage < selectableTuitionRows.length}
        onChange={(event) => selectTuitionPage(event.target.checked)} />,
    }] : []),
    { key: "index", label: "STT", width: 50, minWidth: 40, align: "center" },
    { key: "code", label: "Mã HV", width: 140 },
    ...(isMastersList ? [
      { key: "groupCode", label: "Mã nhóm", width: 140 },
    ] : []),
    { key: "lastName", label: "Họ đệm", width: 160 },
    { key: "firstName", label: "Tên", width: 90 },
    { key: "email", label: "Email", width: 240 },
    { key: "dob", label: "Ngày sinh", width: 120, align: "center" },
    { key: "gender", label: "Giới tính", width: 90, align: "center" },
    { key: "idCard", label: "Số CMND/CCCD", width: 150 },
    { key: "academicYear", label: "Năm nhập học", width: 120, align: "center" },
    { key: "intakeRound", label: "Đợt", width: 110, align: "center" },
    { key: "trainingLevel", label: "Trình độ", width: 100, align: "center" },
    { key: "major", label: "Ngành", width: 210 },
    { key: "phone", label: "Điện thoại", width: 130 },
    ...(isMastersList ? [{ key: "tuition", label: "Học phí", width: 180, align: "center" }] : []),
    { key: "status", label: "Trạng thái", width: 160, align: "center" },
    { key: "actions", label: "Thao tác", width: isMastersList ? 90 : 110, minWidth: 80, align: "center" },
  ];

  const getAdmissionColumnValue = useCallback((row, key) => {
    if (key === "code") return row.code;
    if (key === "groupCode") return row.classGroupCode || row.classGroup?.code || "";
    if (key === "lastName") return personNameParts(row).familyAndMiddle;
    if (key === "firstName") return personNameParts(row).givenName;
    if (key === "email") return row.email;
    if (key === "dob") return formatDate(row.dob);
    if (key === "gender") return row.gender;
    if (key === "idCard") return row.idCard;
    if (key === "academicYear") return row.academicYear;
    if (key === "intakeRound") return row.intakeRound ? `Đợt ${row.intakeRound}` : "Chưa xác định";
    if (key === "trainingLevel") return row.trainingLevel;
    if (key === "major") return row.majorName || row.major?.name || "";
    if (key === "phone") return row.phone;
    if (key === "tuition") return row.extraData?.tuitionPayment?.paid ? "Đã nộp" : "Chưa nộp";
    if (key === "status") return isStudyManagement ? studyManagementStatusLabel(row.studyStatus) : (row.studyStatus || "");
    return row[key];
  }, [isStudyManagement]);
  const { rows: displayedRecords, tableProp: admissionColumnFilter } = useTableColumnFilter(records, {
    getValue: getAdmissionColumnValue,
  });

  // Load Majors
  const [profileTypeOptions, setProfileTypeOptions] = useState([]);
  useEffect(() => {
    axios.get(`${API_BASE_URL}/system/majors`, { withCredentials: true })
      .then(({ data }) => {
        setMajors(normalizeMajorsResponse(data));
      })
      .catch((error) => {
        setMajors([]);
        toast.error(error.response?.data?.message || "Không thể tải danh mục chuyên ngành");
      });
  }, []);

  useEffect(() => {
    axios.get(`${API_BASE_URL}/learner-codes/options`, { withCredentials: true })
      .then(({ data }) => {
        if (Array.isArray(data?.types) && data.types.length) setProfileTypeOptions(data.types);
      })
      .catch(() => {});
  }, []);

  const profileCategoryList = useMemo(
    () => profileCategoryOptions(profileTypeOptions, formData.profileCategory),
    [profileTypeOptions, formData.profileCategory],
  );

  // Auth Check


  // Load Records
  useEffect(() => {
    if (!isMastersList) return;
    const controller = new AbortController();
    axios.get(`${API_BASE_URL}/plan/classes?program=masters`, { withCredentials: true, signal: controller.signal })
      .then(({ data }) => setClassGroups(Array.isArray(data) ? data : []))
      .catch((error) => {
        if (!controller.signal.aborted) toast.error(error.response?.data?.message || "Không thể tải danh sách lớp học viên");
      });
    return () => controller.abort();
  }, [isMastersList]);

  const visibleClassGroups = useMemo(() => classGroups.filter((group) =>
    matchesIntakeRound(group, intakeRound) && (!year || String(group.academicYear) === year)
    && (majorFilter === "ALL" || group.majorId === majorFilter)
    && (!disciplineFilter || visibleFilterMajors.some((major) => major.id === group.majorId))),
  [classGroups, year, intakeRound, majorFilter, disciplineFilter, visibleFilterMajors]);

  const loadRecords = useCallback(async (signal) => {
    setLoading(true);
    try {
      const params = new URLSearchParams();
      if (year) params.append("academicYear", year);
      if (intakeRound) params.append("intakeRound", intakeRound);
      if (levelFilter !== "ALL") params.append("trainingLevel", levelFilter);
      if (majorFilter !== "ALL") params.append("majorId", majorFilter);
      if (statusFilter !== "ALL") params.append("status", statusFilter);
      params.append("admissionStage", isStudyManagement ? "study-management" : isMastersList ? "learners" : "applications");
      if (isMastersList) params.append("includeGroup", "true");
      if (isMastersList && classGroupFilter) params.append("classGroupId", classGroupFilter);
      if (disciplineFilter) params.append("disciplineId", disciplineFilter);
      if (debouncedSearch) params.append("search", debouncedSearch);
      params.append("page", String(page));
      params.append("pageSize", String(pageSize));

      const { data } = await axios.get(`${API_BASE_URL}/plan/admission-records?${params.toString()}`, {
        withCredentials: true,
        signal,
      });
      setRecords(Array.isArray(data?.data) ? data.data : []);
      setPagination(data?.pagination || { page, pageSize, total: 0, totalPages: 1 });
      setStats(data?.stats || { total: 0, mastersCount: 0, doctoralCount: 0, eligibleCount: 0 });
    } catch (err) {
      if (axios.isCancel(err) || err.code === "ERR_CANCELED") return;
      setRecords([]);
      setPagination({ page, pageSize, total: 0, totalPages: 1 });
      toast.error(err.response?.data?.message || "Không thể tải danh sách hồ sơ tuyển sinh");
    } finally {
      if (!signal?.aborted) setLoading(false);
    }
  }, [year, intakeRound, levelFilter, majorFilter, classGroupFilter, statusFilter, disciplineFilter, debouncedSearch, page, pageSize, isMastersList, isStudyManagement]);

  useEffect(() => {
    const controller = new AbortController();
    loadRecords(controller.signal);
    return () => controller.abort();
  }, [loadRecords]);

  useEffect(() => {
    const timer = window.setTimeout(() => setDebouncedSearch(search.trim()), 350);
    return () => window.clearTimeout(timer);
  }, [search]);

  const filterKey = `${year}|${intakeRound}|${levelFilter}|${disciplineFilter}|${majorFilter}|${classGroupFilter}|${statusFilter}|${debouncedSearch}`;
  const prevFilterKey = useRef(filterKey);
  useEffect(() => {
    if (prevFilterKey.current !== filterKey) {
      prevFilterKey.current = filterKey;
      setPage(1);
    }
  }, [filterKey, setPage]);

  // Handle Photo Upload (Base64)
  const handlePhotoUpload = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 2 * 1024 * 1024) {
      toast.error("Vui lòng chọn ảnh dung lượng dưới 2MB");
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      setFormData((prev) => ({ ...prev, photo: String(reader.result) }));
    };
    reader.readAsDataURL(file);
  };

  const handleRemovePhoto = () => {
    setFormData((prev) => ({ ...prev, photo: "" }));
    if (fileInputRef.current) fileInputRef.current.value = "";
  };

  // Open Add Dialog
  const handleOpenAdd = () => {
    setFieldTouched({});
    const nextForm = createEmptyForm(year);
    nextForm.intakeRound = intakeRound === "unassigned" ? "" : intakeRound;
    const defaultMajor = selectMajorForLevel(majors, nextForm.trainingLevel);
    if (defaultMajor) {
      nextForm.majorId = defaultMajor.id;
      nextForm.majorName = defaultMajor.name;
    }
    setFormDisciplineId(majorDisciplineId(defaultMajor));
    // The server reserves receipt codes atomically; list totals are not a sequence.
    nextForm.code = '';
    setFormData(nextForm);
    setIsFormOpen(true);
  };

  // Open Edit Dialog
  const handleOpenEdit = (rec) => {
    setFieldTouched({});
    const docs = rec.documents || {};
    const trainingLevel = rec.trainingLevel || "Thạc sĩ";
    const selectedMajor = selectMajorForLevel(majors, trainingLevel, rec.majorId);
    setFormDisciplineId(majorDisciplineId(selectedMajor));
    setFormData({
      id: rec.id,
      code: rec.code || "",
      learnerCodeState: rec.learnerCodeState,
      lastName: rec.lastName || "",
      firstName: rec.firstName || "",
      fullName: rec.fullName || "",
      dob: rec.dob || "2000-01-01",
      idCard: rec.idCard || "",
      gender: rec.gender || "Nam",
      phone: rec.phone || "",
      email: rec.email || "",
      pob: rec.pob || "Hải Phòng",
      receiptType: rec.receiptType === "Trực tuyến" ? "Online" : rec.receiptType || "Trực tiếp",
      profileCategory: profileCategoryLabel(rec.profileCategory, profileTypeOptions),
      admissionDate: rec.admissionDate || new Date().toISOString().split("T")[0],
      photo: rec.photo || "",

      isExemptForeignLanguage: Boolean(rec.isExemptForeignLanguage),
      trainingModeGroup: ["Vừa làm vừa học", "Vừa học vừa làm"].includes(rec.trainingModeGroup)
        ? "Vừa làm - Vừa học"
        : rec.trainingModeGroup || "Chính quy",
      trainingLevel,
      trainingModeName: rec.trainingModeName || "Đào tạo thông thường",
      majorId: selectedMajor?.id || "",
      majorName: selectedMajor?.name || "",
      language: rec.language || "Tiếng Việt",
      studyStatus: rec.studyStatus || "Nộp hồ sơ đầu vào",
      academicYear: rec.academicYear || year,
      intakeRound: rec.intakeRound == null ? "" : String(rec.intakeRound),

      nationality: rec.nationality || "Việt Nam",
      ethnicity: rec.ethnicity || "Kinh",
      religion: rec.religion || "Không",
      city: rec.city || "Thành phố Hải Phòng",
      ward: rec.ward || "",

      documents: {
        docDecision: Boolean(docs.docDecision),
        docApplication: Boolean(docs.docApplication),
        docCurriculumVitae: Boolean(docs.docCurriculumVitae),
        docDegree: Boolean(docs.docDegree),
        docHealthCert: Boolean(docs.docHealthCert),
        docPhoto: Boolean(docs.docPhoto),
        docSupplement: Boolean(docs.docSupplement),
        docTranscript: Boolean(docs.docTranscript),
      },

      priorityObject: rec.priorityObject || "",
      workplace: rec.workplace || "",
      job: rec.job || "",
      supplementSubjectsCount: rec.supplementSubjectsCount ?? 0,
      gradSchool: rec.gradSchool || "Trường Đại học Hàng hải Việt Nam",
      gradDegreeType: ["Vừa làm vừa học", "Vừa học vừa làm"].includes(rec.gradDegreeType)
        ? "Vừa làm - Vừa học"
        : rec.gradDegreeType || "Chính quy",
      gradYear: rec.gradYear || "2022",
      gpa: String(rec.gpa ?? ""),
      gradMajor: rec.gradMajor || "",
      gradClassification: rec.gradClassification || "Khá",
      diplomaNumber: rec.diplomaNumber || "",
      registryBookNumber: rec.registryBookNumber || "",
      note: rec.note || "",
    });
    setIsFormOpen(true);
    if (rec.id && (rec.photo === undefined || rec.photo === null || rec.photo === "")) {
      axios.get(`${API_BASE_URL}/plan/admission-records/${rec.id}`, { withCredentials: true })
        .then(({ data }) => {
          if (data?.photo) {
            setFormData((prev) => (prev.id === rec.id ? { ...prev, photo: data.photo } : prev));
          }
        })
        .catch(() => {});
    }
  };

  // Save Form
  const handleSaveForm = async () => {
    setFieldTouched({ lastName: true, firstName: true, phone: true, idCard: true });
    if (lastNameError || firstNameError || phoneError || idCardError) {
      return;
    }

    const lastName = normalizeNameInput(formData.lastName);
    const firstName = normalizeNameInput(formData.firstName);
    const calculatedFullName = `${lastName} ${firstName}`;

    const selectedMajor = selectableMajors.find((m) => m.id === formData.majorId);
    if (!selectedMajor) {
      toast.error("Vui lòng chọn chuyên ngành phù hợp với trình độ đào tạo");
      return;
    }
    if (!formData.id && !formData.intakeRound) { toast.error("Vui lòng chọn đợt nhập học"); return; }
    const majorName = selectedMajor?.name || formData.majorName || "";

    const payload = {
      ...formData,
      lastName,
      firstName,
      fullName: calculatedFullName,
      majorName,
      intakeRound: formData.intakeRound ? Number(formData.intakeRound) : null,
      supplementSubjectsCount: Number(formData.supplementSubjectsCount || 0),
    };

    setSaving(true);
    try {
      if (formData.id) {
        await axios.put(`${API_BASE_URL}/plan/admission-records/${formData.id}`, payload, { withCredentials: true });
        toast.success("Cập nhật hồ sơ thành công");
      } else {
        await axios.post(`${API_BASE_URL}/plan/admission-records`, payload, { withCredentials: true });
        toast.success("Thêm mới hồ sơ học viên thành công");
      }
      notifyGradebookSaved("profile");
      setIsFormOpen(false);
      await loadRecords();
    } catch (err) {
      toast.error(err.response?.data?.message || "Không thể lưu hồ sơ học viên");
    } finally {
      setSaving(false);
    }
  };



  const exportRecords = async () => {
    const params = new URLSearchParams({ admissionStage: isStudyManagement ? "study-management" : isMastersList ? "learners" : "applications", pageSize: "100" });
    if (year) params.set("academicYear", year);
    if (intakeRound) params.set("intakeRound", intakeRound);
    if (levelFilter !== "ALL") params.set("trainingLevel", levelFilter);
    if (majorFilter !== "ALL") params.set("majorId", majorFilter);
    if (statusFilter !== "ALL") params.set("status", statusFilter);
    if (disciplineFilter) params.set("disciplineId", disciplineFilter);
    if (debouncedSearch) params.set("search", debouncedSearch);
    if (isMastersList) params.set("includeGroup", "true");
    if (isMastersList && classGroupFilter) params.set("classGroupId", classGroupFilter);
    const allRows = await collectReportPages(async nextPage => {
      params.set("page", String(nextPage));
      const { data } = await axios.get(`${API_BASE_URL}/plan/admission-records?${params}`, { withCredentials: true });
      return data;
    });
    const exportColumns = [
      { key: "index", label: "STT" },
      { key: "code", label: "Mã HV" },
      ...(isMastersList ? [{ key: "groupCode", label: "Mã nhóm" }] : []),
      { key: "lastName", label: "Họ đệm" },
      { key: "firstName", label: "Tên" },
      { key: "dob", label: "Ngày sinh" },
      { key: "gender", label: "Giới tính" },
      { key: "idCard", label: "Số CMND/CCCD" },
      { key: "pob", label: "Nơi sinh" },
      { key: "phone", label: "Điện thoại" },
      { key: "email", label: "Email" },
      { key: "trainingLevel", label: "Trình độ" },
      { key: "major", label: "Chuyên ngành" },
      { key: "academicYear", label: "Năm nhập học" },
      { key: "intakeRound", label: "Đợt" },
      { key: "status", label: "Trạng thái học" },
      ...(isMastersList ? [{ key: "tuition", label: "Học phí nhập học" }] : []),
      { key: "receiptType", label: "Hình thức nhận hồ sơ" },
      { key: "profileCategory", label: "Loại hồ sơ" },
      { key: "admissionDate", label: "Ngày nhập học" },
      { key: "trainingModeGroup", label: "Nhóm hình thức đào tạo" },
      { key: "trainingModeName", label: "Hình thức đào tạo" },
      { key: "language", label: "Ngôn ngữ đào tạo" },
      { key: "isExemptForeignLanguage", label: "Miễn Ngoại ngữ" },
      { key: "nationality", label: "Quốc tịch" },
      { key: "ethnicity", label: "Dân tộc" },
      { key: "religion", label: "Tôn giáo" },
      { key: "city", label: "Tỉnh / Thành phố" },
      { key: "ward", label: "Phường / Xã / Địa chỉ" },
      ...DOCUMENT_ITEMS.map((doc) => ({ key: `doc:${doc.key}`, label: doc.label })),
      { key: "priorityObject", label: "Đối tượng ưu tiên" },
      { key: "workplace", label: "Nơi làm việc" },
      { key: "job", label: "Nghề nghiệp" },
      { key: "supplementSubjectsCount", label: "Số môn học bổ sung" },
      { key: "gradSchool", label: "Trường tốt nghiệp" },
      { key: "gradDegreeType", label: "Hệ tốt nghiệp" },
      { key: "gradYear", label: "Năm tốt nghiệp" },
      { key: "gradMajor", label: "Chuyên ngành tốt nghiệp" },
      { key: "gradClassification", label: "Loại tốt nghiệp" },
      { key: "gpa", label: "Điểm TB tốt nghiệp" },
      { key: "diplomaNumber", label: "Số hiệu văn bằng" },
      { key: "registryBookNumber", label: "Số vào sổ gốc văn bằng" },
      { key: "note", label: "Ghi chú" },
    ];
    const report = tableReport(isStudyManagement ? "Hồ sơ bảo lưu" : isMastersList ? "Danh sách học viên" : "Hồ sơ tuyển sinh", exportColumns, allRows, (row, column) => {
      if (column.key === "lastName") return personNameParts(row).familyAndMiddle;
      if (column.key === "firstName") return personNameParts(row).givenName;
      if (column.key === "major") return row.majorName || row.major?.name || majors.find(major => major.id === row.majorId)?.name || "—";
      if (column.key === "groupCode") return row.assignedGroup?.code || "—";
      if (column.key === "dob") return formatDate(row.dob);
      if (column.key === "admissionDate") return formatDate(row.admissionDate);
      if (column.key === "gender") return row.gender || "Nam";
      if (column.key === "trainingLevel") return row.trainingLevel || "Thạc sĩ";
      if (column.key === "intakeRound") return row.intakeRound ? `Đợt ${row.intakeRound}` : "Chưa xác định đợt";
      if (column.key === "status") return (isStudyManagement ? studyManagementStatusLabel(row.studyStatus) : row.studyStatus) || "Nộp hồ sơ";
      if (column.key === "tuition") return row.extraData?.tuitionPayment?.paid ? "Đã nộp" : "Chưa nộp";
      if (column.key === "profileCategory") return profileCategoryLabel(row.profileCategory) || "—";
      if (column.key === "isExemptForeignLanguage") return row.isExemptForeignLanguage ? "Có" : "Không";
      if (column.key.startsWith("doc:")) {
        const docKey = column.key.slice(4);
        return row.documents?.[docKey] ? "Có" : "";
      }
      if (column.key === "supplementSubjectsCount") return row.supplementSubjectsCount ?? 0;
      const val = row[column.key];
      return val !== null && val !== undefined && String(val).trim() !== "" ? val : "—";
    }, [["Năm", year || "Tất cả"], ["Đợt", intakeRound || "Tất cả"], ["Tìm kiếm", debouncedSearch || "Tất cả"], ["Phạm vi", `${allRows.length} hồ sơ phù hợp bộ lọc`]]);
    return { ...report, excelLayout: "single-table" };
  };

  return (
    <ListLayout
      exportConfig={{ formats: ["excel"], disabled: loading || search.trim() !== debouncedSearch, getReport: exportRecords }}
      title={isStudyManagement ? "Hồ sơ bảo lưu" : isMastersList ? "Danh sách học viên" : "Nhập hồ sơ tuyển sinh"}
      group={isMastersList ? "Thủ tục đầu vào" : "Kế hoạch khóa mới"}
      desc={isMastersList
        ? "Quản lý hồ sơ học viên Thạc sĩ đã trúng tuyển và thực hiện các thủ tục đầu vào."
        : "Quản lý hồ sơ thí sinh đang dự tuyển, nhập liệu theo form A4 và xuất phiếu hồ sơ chi tiết."}
      maxWidth={1880}
    >

      {/* 1. TOP FILTER & ACTION BAR */}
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
            disabled={saving}
            placeholder="Tìm theo họ tên, mã HV, CCCD, điện thoại, email..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            sx={{
              flex: "1 1 320px",
              minWidth: "min(100%, 260px)",
              maxWidth: { lg: 560 },
            }}
          />

          <Stack direction="row" gap={1} alignItems="flex-end" sx={{ flexShrink: 0, ml: "auto" }}>
            {isAdmin && !isMastersList && (
              <>
                <Button
                  variant="outlined"
                  size="small"
                  startIcon={<ArrowUpTrayIcon />}
                  onClick={() => setImportDialogOpen(true)}
                  sx={{
                    height: 38,
                    px: 1.5,
                    fontSize: 12,
                    fontWeight: 600,
                    textTransform: "none",
                    whiteSpace: "nowrap",
                    borderRadius: "var(--control-radius, 4px)",
                  }}
                >
                  Import Excel
                </Button>
                <Button
                  variant="contained"
                  size="small"
                  startIcon={<PlusIcon />}
                  onClick={handleOpenAdd}
                  sx={{
                    height: 38,
                    px: 1.75,
                    bgcolor: "var(--primary, #00658A)",
                    fontSize: 12,
                    fontWeight: 700,
                    textTransform: "none",
                    whiteSpace: "nowrap",
                    borderRadius: "var(--control-radius, 4px)",
                    boxShadow: "none",
                    "&:hover": { bgcolor: "var(--primary-dark, #004D6B)", boxShadow: "none" },
                  }}
                >
                  Thêm hồ sơ mới
                </Button>
              </>
            )}
            <InlineReportExport height={38} />
          </Stack>
        </Stack>

        <Box sx={{ borderBottom: "1px solid #E4EDF4", my: 1.25 }} />

        <Stack className="app-filter-toolbar" direction="row" gap={1.25} alignItems="flex-end">
          <FilterSelectField
            disabled={saving}
            label="Năm"
            value={year}
            onChange={(e) => { setYear(e.target.value); setIntakeRound(""); setClassGroupFilter(""); }}
            sx={{ flex: "0.6 1 96px", minWidth: 92 }}
          >
            {isStudyManagement && <MenuItem value="">Tất cả năm</MenuItem>}
            {years.map((y) => (
              <MenuItem key={y} value={y} sx={{ fontSize: 12 }}>
                {y}
              </MenuItem>
            ))}
          </FilterSelectField>

          <IntakeRoundSelect
            year={year}
            value={intakeRound}
            onChange={value => { setIntakeRound(value); setClassGroupFilter(""); }}
            disabled={saving}
            sx={{ flex: "1 1 135px", minWidth: 128 }}
          />

          {!isMastersList && (
            <FilterSelectField
              disabled={saving}
              label="Trình độ"
              sx={{ flex: "1 1 140px", minWidth: 132 }}
              value={levelFilter}
              onChange={(e) => {
                setLevelFilter(e.target.value);
                setDisciplineFilter("");
                setMajorFilter("ALL");
              }}
            >
              <MenuItem value="ALL" sx={{ fontSize: 12 }}>Tất cả trình độ</MenuItem>
              {TRAINING_LEVELS.map((l) => (
                <MenuItem key={l.value} value={l.value} sx={{ fontSize: 12 }}>{l.label}</MenuItem>
              ))}
            </FilterSelectField>
          )}

          <FilterSelectField
            disabled={saving}
            label="Ngành"
            sx={{ flex: "1.2 1 170px", minWidth: 155 }}
            value={disciplineFilter}
            onChange={(e) => {
              setDisciplineFilter(e.target.value);
              setMajorFilter("ALL");
              setClassGroupFilter("");
            }}
          >
            <MenuItem value="" sx={{ fontSize: 12 }}>Tất cả ngành</MenuItem>
            {filterDisciplines.map((discipline) => (
              <MenuItem key={discipline.id} value={discipline.id} sx={{ fontSize: 12 }}>
                {disciplineOptionLabel(discipline)}
              </MenuItem>
            ))}
          </FilterSelectField>

          <FilterSelectField
            disabled={saving}
            label="Chuyên ngành"
            value={majorFilter}
            onChange={(e) => { setMajorFilter(e.target.value); setClassGroupFilter(""); }}
            sx={{ flex: "1.5 1 210px", minWidth: 185 }}
          >
            <MenuItem value="ALL" sx={{ fontSize: 12 }}>Tất cả chuyên ngành ({visibleFilterMajors.length})</MenuItem>
            {visibleFilterMajors.map((m) => (
              <MenuItem key={m.id} value={m.id} sx={{ fontSize: 12 }}>{m.name}</MenuItem>
            ))}
          </FilterSelectField>

          {isMastersList && (
            <FilterSelectField
              disabled={saving}
              label="Mã nhóm"
              value={classGroupFilter}
              onChange={(e) => setClassGroupFilter(e.target.value)}
              sx={{ flex: "1 1 145px", minWidth: 138 }}
            >
              <MenuItem value="">Tất cả mã nhóm</MenuItem>
              {visibleClassGroups.map((group) => <MenuItem key={group.id} value={group.id}>{group.code || group.name}</MenuItem>)}
            </FilterSelectField>
          )}

          <FilterSelectField
            disabled={saving}
            label="Trạng thái"
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            sx={{ flex: "1.15 1 160px", minWidth: 150 }}
          >
            <MenuItem value="ALL" sx={{ fontSize: 12 }}>Tất cả trạng thái</MenuItem>
            {(isStudyManagement ? studyManagementStatuses : STUDY_STATUSES.filter((s) => isMastersList ? ["Đã trúng tuyển", "Đang học"].includes(s) : !["Đã trúng tuyển", "Đang học"].includes(s) && (levelFilter === "Tiến sĩ" || !isStudyManagementStatus(s)))).map((s) => (
              <MenuItem key={s} value={s} sx={{ fontSize: 12 }}>{s}</MenuItem>
            ))}
          </FilterSelectField>
        </Stack>
      </Paper>

      {/* 3. MAIN TABLE GRID */}
      {canConfirmTuitionBatch && <Paper variant="outlined" sx={{ p: 1.5, mb: 1.5 }}>
        <Stack direction="row" gap={1.5} alignItems="center" flexWrap="wrap">
          <Typography variant="body2">Đã chọn {selectedTuition.length} học viên</Typography>
          <Button variant="contained" disabled={saving || loading || !selectedTuition.length || selectedTuition.length > 500} onClick={confirmSelectedTuition}>Xác nhận đã nộp học phí ({selectedTuition.length})</Button>
          <Button disabled={saving || !selectedTuition.length} onClick={() => setSelectedTuition([])}>Bỏ chọn tất cả</Button>
          <Typography variant="caption">Có thể chọn qua nhiều trang, tối đa 500 học viên. Đổi bộ lọc sẽ bỏ các lựa chọn.</Typography>
        </Stack>
      </Paper>}
      {loading ? (
        <Box sx={{ display: "flex", justifyContent: "center", py: 6 }}>
          <CircularProgress size={32} sx={{ color: "#00658A" }} />
        </Box>
      ) : (
        <Stack spacing={1.25}>
        <TableContainer
          component={Paper}
          variant="outlined"
          sx={{
            borderColor: "#D7E4EE",
            borderRadius: "4px",
            overflowX: "auto",
            boxShadow: "0 5px 18px rgba(23, 62, 117, 0.06)",
          }}
        >
          <ResizableTable key={mode} className={isStudyManagement ? undefined : "admission-records-table"} columns={columns} storageKey={`admission-records-columns:${mode}`} freezeThrough="firstName" columnFilter={admissionColumnFilter} aria-label={isStudyManagement ? "Hồ sơ bảo lưu" : isMastersList ? "Hồ sơ trúng tuyển" : "Hồ sơ tuyển sinh"}>

            <TableBody>
              {displayedRecords.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={columns.length} align="center" sx={{ py: 6, color: "#607486", fontSize: 13 }}>
                    Chưa có hồ sơ tuyển sinh nào theo điều kiện lọc.
                    {isAdmin && !isMastersList && (
                      <Box sx={{ mt: 1.5 }}>
                        <Button size="small" variant="outlined" startIcon={<PlusIcon />} onClick={handleOpenAdd}>
                          Nhập hồ sơ mới ngay
                        </Button>
                      </Box>
                    )}
                  </TableCell>
                </TableRow>
              ) : (
                displayedRecords.map((r, index) => (
                  <TableRow
                    key={r.id}
                    hover
                    onDoubleClick={(event) => {
                      if (event.target.closest("a, button, input, label, [role='button']")) return;
                      handleOpenEdit(r);
                    }}
                    sx={{
                      cursor: "pointer",
                      "&:hover": { bgcolor: "#F5FAFE" },
                      "& td": {
                        py: "7px",
                        fontSize: 12.5,
                        borderColor: "#E2EBF2",
                      },
                    }}
                  >
                    {canConfirmTuitionBatch && <TableCell align="center">
                      <Checkbox size="small" checked={selectedTuitionIds.has(r.id)}
                        disabled={saving || loading || !selectableTuitionRows.some((row) => row.id === r.id)}
                        inputProps={{ "aria-label": `Chọn xác nhận học phí ${r.code || r.fullName}` }}
                        onChange={(event) => setSelectedTuition((previous) => event.target.checked
                          ? [...previous, { admissionRecordId: r.id, updatedAt: r.updatedAt }]
                          : previous.filter((row) => row.admissionRecordId !== r.id))} />
                    </TableCell>}
                    <TableCell align="center" sx={{ color: "#607486", fontSize: 11 }}>
                      {(page - 1) * pageSize + index + 1}
                    </TableCell>

                    <TableCell sx={{ fontFamily: "inherit", fontWeight: 700, color: "#173E75" }}>
                      {r.code || "—"}
                    </TableCell>

                    {isMastersList && (
                      <TableCell sx={{ color: r.assignedGroup ? "#172B3A" : "#8A9AAA", fontWeight: 700 }}>
                        {r.assignedGroup?.code || "—"}
                      </TableCell>
                    )}

                    <TableCell>
                      <Typography
                        variant="body2"
                        component={Link}
                        to={recordDetailUrl(r.id)}
                        onPointerEnter={() => preloadPage(recordDetailUrl(r.id))}
                        onFocus={() => preloadPage(recordDetailUrl(r.id))}
                        sx={{
                          fontWeight: 700,
                          color: "#173E75",
                          fontSize: 12.5,
                          cursor: "pointer",
                          textDecoration: "none",
                          "&:hover": { color: "#00658A", textDecoration: "underline" },
                        }}
                      >
                        {personNameParts(r).familyAndMiddle}
                      </Typography>
                    </TableCell>
                    <TableCell>
                      <Typography
                        variant="body2"
                        component={Link}
                        to={recordDetailUrl(r.id)}
                        onPointerEnter={() => preloadPage(recordDetailUrl(r.id))}
                        onFocus={() => preloadPage(recordDetailUrl(r.id))}
                        sx={{ fontWeight: 700, color: "#173E75", fontSize: 12.5, textDecoration: "none", "&:hover": { color: "#00658A", textDecoration: "underline" } }}
                      >
                        {personNameParts(r).givenName}
                      </Typography>
                    </TableCell>
                    <TableCell sx={{ color: "var(--text-secondary, #354959)", whiteSpace: "nowrap", overflowWrap: "normal", wordBreak: "normal" }}>{r.email || "—"}</TableCell>

                    <TableCell align="center" sx={{ color: "#172B3A" }}>
                      {formatDate(r.dob)}
                    </TableCell>

                    <TableCell align="center">
                      <Chip
                        size="small"
                        label={r.gender || "Nam"}
                        sx={{
                          height: 18,
                          fontSize: 10,
                          fontWeight: 600,
                          bgcolor: r.gender === "Nữ" ? "#FCE8E6" : "var(--primary-light, #EBF5FB)",
                          color: r.gender === "Nữ" ? "#8C2222" : "var(--primary-dark, #004D6B)",
                          borderRadius: "var(--control-radius, 4px)",
                        }}
                      />
                    </TableCell>

                    <TableCell sx={{ fontFamily: "inherit", color: "#172B3A" }}>
                      {r.idCard || "—"}
                    </TableCell>
                    <TableCell align="center">{r.academicYear || "—"}</TableCell>
                    <TableCell align="center">{r.intakeRound ? `Đợt ${r.intakeRound}` : "Chưa xác định đợt"}</TableCell>

                    <TableCell align="center">
                      <Chip
                        size="small"
                        label={r.trainingLevel || "Thạc sĩ"}
                        sx={{
                          height: 18,
                          fontSize: 10,
                          fontWeight: 700,
                          bgcolor: r.trainingLevel === "Tiến sĩ" ? "#FEF7E0" : "#E6F4EA",
                          color: r.trainingLevel === "Tiến sĩ" ? "#B86216" : "#137B3B",
                          borderRadius: "999px",
                        }}
                      />
                    </TableCell>
                    <TableCell>
                      <Typography variant="caption" title={r.majorName || r.major?.name || ""} sx={{ fontWeight: 600, color: "#173E75", minWidth: 0 }}>
                        {r.majorName || r.major?.name || "—"}
                      </Typography>
                    </TableCell>

                    <TableCell sx={{ color: "#172B3A", fontSize: 12 }}>
                      {r.phone || "—"}
                    </TableCell>

                    {isMastersList && <TableCell align="center">
                      <AdmissionTuitionCheckbox record={r} disabled={!isAdmin || saving || loading} onBusyChange={setSaving} onSaved={(updated) => {
                        setSelectedTuition((previous) => previous.filter((row) => row.admissionRecordId !== updated.id));
                        setRecords((previous) => previous.map((item) => item.id === updated.id ? updated : item));
                        return loadRecords();
                      }} />
                    </TableCell>}

                    <TableCell align="center">
                      <Chip
                        size="small"
                        label={(isStudyManagement ? studyManagementStatusLabel(r.studyStatus) : r.studyStatus) || "Nộp hồ sơ"}
                        sx={{
                          height: 20,
                          fontSize: 10.5,
                          fontWeight: 600,
                          borderRadius: "999px",
                          bgcolor:
                            r.studyStatus === "Đã trúng tuyển" || r.studyStatus === "Đang học"
                              ? "#E6F4EA"
                              : r.studyStatus === "Đủ điều kiện dự tuyển"
                              ? "#EBF5FB"
                              : "#F1F3F4",
                          color:
                            r.studyStatus === "Đã trúng tuyển" || r.studyStatus === "Đang học"
                              ? "#137B3B"
                              : r.studyStatus === "Đủ điều kiện dự tuyển"
                              ? "#00658A"
                              : "#607486",
                        }}
                      />
                    </TableCell>

                    <TableCell align="center">
                      <Stack direction="row" spacing={0.5} justifyContent="center">
                        {isAdmin && (
                          <Tooltip title="Sửa hồ sơ">
                            <IconButton size="small" color="inherit" aria-label={`Sửa hồ sơ ${r.code || r.fullName}`} onClick={() => handleOpenEdit(r)}>
                              <PencilSquareIcon sx={{ fontSize: 17, color: "var(--icon-muted)" }} />
                            </IconButton>
                          </Tooltip>
                        )}

                      </Stack>
                    </TableCell>
                  </TableRow>
                ))
              )}
            </TableBody>
          </ResizableTable>
        </TableContainer>
        <ListPagination count={pagination.total} page={page - 1} pageSize={pageSize}
          pageSizeOptions={PAGE_SIZE_OPTIONS} onPageSizeChange={handlePageSizeChange}
          onPageChange={next => setPage(next + 1)} disabled={saving} recordLabel="hồ sơ" />
        </Stack>
      )}

      {/* ========================================================================= */}
      {/* 4. A4 ENTRY / EDIT FORM MODAL (FORMATTED EXACTLY AS REFERENCE SCREENSHOT) */}
      {/* ========================================================================= */}
      <Dialog
        open={isFormOpen}
        keepMounted
        transitionDuration={0}
        onClose={() => setIsFormOpen(false)}
        maxWidth={false}
        fullWidth
        PaperProps={{
          sx: {
            borderRadius: "6px",
            overflow: "hidden",
            border: "1px solid #cbd5e1",
            width: "calc(100vw - 32px)",
            maxWidth: "1800px",
            boxShadow: "0 12px 36px rgba(15, 39, 75, 0.22)",
          },
        }}
      >
        <DialogTitle
          sx={{
            background: "var(--dialog-title-bg, #ffffff)",
            color: "var(--dialog-title-text, #123b63)",
            borderBottom: "1px solid #e2e8f0",
            py: 1.25,
            px: 2.5,
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
          }}
        >
          <Stack direction="row" spacing={1} alignItems="center">
            <UserIcon sx={{ color: "inherit", fontSize: 20 }} />
            <Typography variant="subtitle2" sx={{ fontWeight: 700, color: "inherit", fontSize: 14, letterSpacing: "0.3px" }}>
              {formData.id ? "SỬA HỒ SƠ HỌC VIÊN" : "HỒ SƠ HỌC VIÊN - QUẢN LÝ HỌC VIÊN"}
            </Typography>
          </Stack>
          <IconButton aria-label="Đóng" size="small" onClick={() => setIsFormOpen(false)} sx={{ color: "inherit", "&:hover": { bgcolor: "rgba(0, 0, 0, 0.06)" } }}>
            <XMarkIcon fontSize="small" />
          </IconButton>
        </DialogTitle>

        <DialogContent sx={{ p: "var(--dialog-content-inset, 3mm)", bgcolor: "#F5F7F8" }}>
          {/* Main 3-Column A4 Layout Grid */}
          <Box sx={{ display: "grid", gridTemplateColumns: { xs: "1fr", md: "1fr 1fr 1fr" }, gap: 1.5 }}>
            {/* COLUMN 1: THÔNG TIN CÁ NHÂN + ẢNH 3x4 */}
            <Paper variant="outlined" sx={{ p: 1.5, bgcolor: "#FFFFFF", borderRadius: "4px", borderColor: "#cbd5e1", boxShadow: "none" }}>
              <Typography variant="caption" sx={{ fontWeight: 700, color: "#173E75", display: "block", mb: 1, textTransform: "uppercase" }}>
                Thông tin cá nhân
              </Typography>

              {/* Photo Upload Box 3x4 */}
              <Box sx={{ display: "flex", alignItems: "center", gap: 1.5, mb: 1.5, p: 1, bgcolor: "#F7F9FA", border: "1px dashed #DFE4E8", borderRadius: "2px" }}>
                <Box
                  sx={{
                    width: 60,
                    height: 80,
                    border: "1px solid #CBD5E1",
                    borderRadius: "2px",
                    bgcolor: "#FFFFFF",
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    overflow: "hidden",
                    flexShrink: 0,
                  }}
                >
                  {formData.photo ? (
                    <img src={formData.photo} alt="Avatar 3x4" style={{ width: "100%", height: "100%", objectFit: "cover" }} />
                  ) : (
                    <Typography variant="caption" sx={{ color: "#94A3B8", fontSize: 10, textAlign: "center" }}>
                      Ảnh 3x4
                    </Typography>
                  )}
                </Box>
                <Box sx={{ flexGrow: 1 }}>
                  <input type="file" accept="image/*" ref={fileInputRef} onChange={handlePhotoUpload} style={{ display: "none" }} />
                  <Button
                    size="small"
                    variant="outlined"
                    startIcon={<PhotoIcon sx={{ fontSize: 14 }} />}
                    onClick={() => fileInputRef.current?.click()}
                    sx={{ height: 26, fontSize: 11, fontWeight: 600, textTransform: "none", mb: 0.5, width: "100%" }}
                  >
                    Tải ảnh 3x4
                  </Button>
                  {formData.photo && (
                    <Button
                      size="small"
                      color="error"
                      onClick={handleRemovePhoto}
                      sx={{ height: 22, fontSize: 10, p: 0, textTransform: "none", width: "100%" }}
                    >
                      Xóa ảnh
                    </Button>
                  )}
                </Box>
              </Box>

              <Stack spacing={1}>
                <Box>
                  <Typography variant="caption" sx={{ color: "#607486", fontSize: 11 }}>Mã học viên / SBD</Typography>
                  <TextField
                    size="small"
                    value={formData.code}
                    disabled={formData.learnerCodeState==='official'}
                    onChange={(e) => setFormData((p) => ({ ...p, code: e.target.value.toUpperCase() }))}
                    fullWidth
                    sx={cellInputSx}
                    placeholder="VD: HV26001"
                    inputProps={{ maxLength: 50 }}
                    helperText={formData.learnerCodeState==='official'?'Mã chính thức chỉ đổi tại chức năng Cấp mã học viên.':!formData.id?'Để trống để hệ thống tự cấp mã hồ sơ (HS...). Mã học viên chính thức được cấp riêng sau xét tuyển.':'Mã phải duy nhất trong toàn hệ thống.'}
                  />
                </Box>

                <Stack direction="row" spacing={1}>
                  <Box sx={{ flex: 2 }}>
                    <Typography variant="caption" sx={{ color: "#607486", fontSize: 11 }}>Họ đệm *</Typography>
                    <TextField
                      size="small"
                      value={formData.lastName}
                      required
                      inputProps={{ "aria-label": "Họ đệm" }}
                      onBlur={() => setFieldTouched((prev) => ({ ...prev, lastName: true }))}
                      error={Boolean(fieldTouched.lastName && lastNameError)}
                      helperText={fieldTouched.lastName && lastNameError}
                      onChange={(e) => setFormData((p) => ({ ...p, lastName: e.target.value }))}
                      fullWidth
                      sx={cellInputSx}
                      placeholder="Nguyễn Văn"
                      autoFocus
                    />
                  </Box>
                  <Box sx={{ flex: 1.2 }}>
                    <Typography variant="caption" sx={{ color: "#607486", fontSize: 11 }}>Tên *</Typography>
                    <TextField
                      size="small"
                      value={formData.firstName}
                      required
                      inputProps={{ "aria-label": "Tên" }}
                      onBlur={() => setFieldTouched((prev) => ({ ...prev, firstName: true }))}
                      error={Boolean(fieldTouched.firstName && firstNameError)}
                      helperText={fieldTouched.firstName && firstNameError}
                      onChange={(e) => setFormData((p) => ({ ...p, firstName: e.target.value }))}
                      fullWidth
                      sx={cellInputSx}
                      placeholder="An"
                    />
                  </Box>
                </Stack>

                <Stack direction="row" spacing={1}>
                  <Box sx={{ flex: 1 }}>
                    <Typography variant="caption" sx={{ color: "#607486", fontSize: 11 }}>Ngày sinh</Typography>
                    <DateField
                      size="small"
                      value={formData.dob}
                      onChange={(e) => setFormData((p) => ({ ...p, dob: e.target.value }))}
                      fullWidth
                      sx={cellInputSx}
                    />
                  </Box>
                  <Box sx={{ flex: 1 }}>
                    <Typography variant="caption" sx={{ color: "#607486", fontSize: 11 }}>Số CMND/CCCD</Typography>
                    <TextField
                      size="small"
                      value={formData.idCard}
                      onChange={(e) => setFormData((p) => ({ ...p, idCard: e.target.value.slice(0, 50) }))}
                      inputProps={{ maxLength: 50, "aria-label": "CCCD" }}
                      onBlur={() => setFieldTouched((prev) => ({ ...prev, idCard: true }))}
                      error={Boolean(fieldTouched.idCard && idCardError)}
                      helperText={fieldTouched.idCard && idCardError}
                      fullWidth
                      sx={cellInputSx}
                      placeholder="0310900012345"
                    />
                  </Box>
                </Stack>

                <Box sx={{ display: "flex", alignItems: "center", justifyContent: "space-between", py: 0.2 }}>
                  <Typography variant="caption" sx={{ color: "#607486", fontSize: 11 }}>Giới tính:</Typography>
                  <RadioGroup
                    row
                    value={formData.gender}
                    onChange={(e) => setFormData((p) => ({ ...p, gender: e.target.value }))}
                  >
                    <FormControlLabel value="Nam" control={<Radio size="small" sx={{ p: 0.3 }} />} label={<Typography sx={{ fontSize: 12 }}>Nam</Typography>} />
                    <FormControlLabel value="Nữ" control={<Radio size="small" sx={{ p: 0.3 }} />} label={<Typography sx={{ fontSize: 12 }}>Nữ</Typography>} />
                  </RadioGroup>
                </Box>

                <Box>
                  <Typography variant="caption" sx={{ color: "#607486", fontSize: 11 }}>Điện thoại</Typography>
                  <TextField
                    size="small"
                    value={formData.phone}
                    onChange={(e) => setFormData((p) => ({ ...p, phone: e.target.value.slice(0, 30) }))}
                    inputProps={{ maxLength: 30, "aria-label": "Số điện thoại" }}
                    onBlur={() => setFieldTouched((prev) => ({ ...prev, phone: true }))}
                    error={Boolean(fieldTouched.phone && phoneError)}
                    helperText={fieldTouched.phone && phoneError}
                    fullWidth
                    sx={cellInputSx}
                    placeholder="0912345678"
                  />
                </Box>

                <Box>
                  <Typography variant="caption" sx={{ color: "#607486", fontSize: 11 }}>Email</Typography>
                  <TextField
                    size="small"
                    value={formData.email}
                    onChange={(e) => setFormData((p) => ({ ...p, email: e.target.value }))}
                    fullWidth
                    sx={cellInputSx}
                    placeholder="hocvien@gmail.com"
                  />
                </Box>

                <Box>
                  <Typography variant="caption" sx={{ color: "#607486", fontSize: 11 }}>Nơi sinh</Typography>
                  <TextField
                    size="small"
                    value={formData.pob}
                    onChange={(e) => setFormData((p) => ({ ...p, pob: e.target.value }))}
                    fullWidth
                    sx={cellInputSx}
                    placeholder="Tỉnh / Thành phố"
                  />
                </Box>

                <Stack direction="row" spacing={1}>
                  <Box sx={{ flex: 1 }}>
                    <Typography variant="caption" sx={{ color: "#607486", fontSize: 11 }}>Hình thức nhận hồ sơ</Typography>
                    <Select
                      size="small"
                      data-dropdown-placement="bottom"
                      value={formData.receiptType}
                      onChange={(e) => setFormData((p) => ({ ...p, receiptType: e.target.value }))}
                      fullWidth
                      sx={{ height: 32, fontSize: 12, bgcolor: "#fff" }}
                    >
                      {RECEIPT_TYPES.map((t) => (
                        <MenuItem key={t} value={t} sx={{ fontSize: 12 }}>{t}</MenuItem>
                      ))}
                    </Select>
                  </Box>
                  <Box sx={{ flex: 1 }}>
                    <Typography component="label" id="admission-profile-category-label" variant="caption" sx={{ color: "#607486", fontSize: 11 }}>Phân loại hồ sơ</Typography>
                    <Select
                      labelId="admission-profile-category-label"
                      size="small"
                      data-dropdown-placement="bottom"
                      disabled={Boolean(formData.id && formData.learnerCodeState === "official")}
                      value={formData.profileCategory}
                      onChange={(e) => setFormData((p) => ({ ...p, profileCategory: e.target.value }))}
                      fullWidth
                      sx={{ height: 32, fontSize: 12, bgcolor: "#fff" }}
                    >
                      {profileCategoryList.map((c) => (
                        <MenuItem key={c} value={c} sx={{ fontSize: 12 }}>{c}</MenuItem>
                      ))}
                    </Select>
                    {formData.id && formData.learnerCodeState === "official" && (
                      <Typography variant="caption" sx={{ display: "block", color: "#64748B", fontSize: 10, mt: 0.25 }}>
                        Đã có mã chính thức; đổi loại tại mục Cấp mã học viên.
                      </Typography>
                    )}
                  </Box>
                </Stack>

                <Stack direction="row" spacing={1}>
                  <Box sx={{ flex: 1, minWidth: 0 }}>
                    <Typography component="label" id="admission-record-intake-round-label" variant="caption" sx={{ color: "#607486", fontSize: 11 }}>Đợt nhập học</Typography>
                    <IntakeRoundSelect
                      variant="plain"
                      id="admission-record-intake-round"
                      labelId="admission-record-intake-round-label"
                      year={formData.academicYear}
                      value={formData.intakeRound}
                      onChange={value => setFormData(previous => ({ ...previous, intakeRound: value }))}
                      required
                      configuredOnly
                      label="Đợt nhập học"
                      selectSx={{ height: 32, fontSize: 12, bgcolor: "#fff" }}
                    />
                  </Box>
                  <Box sx={{ flex: 1, minWidth: 0 }}>
                    <Typography component="label" htmlFor="admission-record-year" variant="caption" sx={{ color: "#607486", fontSize: 11 }}>Năm nhập học</Typography>
                    <TextField
                      id="admission-record-year"
                      size="small"
                      value={formData.academicYear}
                      InputProps={{ readOnly: true }}
                      fullWidth
                      sx={cellInputSx}
                    />
                  </Box>
                </Stack>

                <Box>
                  <Typography variant="caption" sx={{ color: "#607486", fontSize: 11 }}>Ngày nhập học</Typography>
                  <DateField
                    size="small"
                    value={formData.admissionDate}
                    onChange={(e) => setFormData((p) => ({ ...p, admissionDate: e.target.value }))}
                    fullWidth
                    sx={cellInputSx}
                  />
                </Box>
              </Stack>
            </Paper>

            {/* COLUMN 2: THỂ THỨC ĐÀO TẠO & CHỖ Ở & GIẤY TỜ BỔ SUNG */}
            <Stack spacing={1.5}>
              {/* THỂ THỨC ĐÀO TẠO */}
              <Paper variant="outlined" sx={{ p: 1.5, bgcolor: "#FFFFFF", borderRadius: "4px", borderColor: "#cbd5e1", boxShadow: "none" }}>
                <Box sx={{ display: "flex", alignItems: "center", justifyContent: "space-between", mb: 1 }}>
                  <Typography variant="caption" sx={{ fontWeight: 700, color: "#173E75", textTransform: "uppercase" }}>
                    Thể thức đào tạo
                  </Typography>
                  <FormControlLabel
                    control={
                      <Checkbox
                        size="small"
                        checked={formData.isExemptForeignLanguage}
                        onChange={(e) => setFormData((p) => ({ ...p, isExemptForeignLanguage: e.target.checked }))}
                        sx={{ p: 0.3 }}
                      />
                    }
                    label={<Typography sx={{ fontSize: 11, fontWeight: 600, color: "#00658A" }}>Miễn thi ngoại ngữ</Typography>}
                    sx={{ m: 0 }}
                  />
                </Box>

                <Stack spacing={1}>
                  <Stack direction="row" spacing={1}>
                    <Box sx={{ flex: 1 }}>
                      <Typography variant="caption" sx={{ color: "#607486", fontSize: 11 }}>Nhóm HT đào tạo</Typography>
                      <Select
                        size="small"
                        value={formData.trainingModeGroup}
                        onChange={(e) => setFormData((p) => ({ ...p, trainingModeGroup: e.target.value }))}
                        fullWidth
                        sx={{ height: 30, fontSize: 12, bgcolor: "#fff" }}
                      >
                        {TRAINING_MODE_GROUPS.map((g) => (
                          <MenuItem key={g} value={g} sx={{ fontSize: 12 }}>{g}</MenuItem>
                        ))}
                      </Select>
                    </Box>
                    <Box sx={{ flex: 1 }}>
                      <Typography variant="caption" sx={{ color: "#607486", fontSize: 11 }}>Trình độ đào tạo</Typography>
                      <Select
                        size="small"
                        value={formData.trainingLevel}
                        onChange={(e) => {
                          const trainingLevel = e.target.value;
                          const selected = selectMajorForLevel(majors, trainingLevel, formData.majorId);
                          setFormDisciplineId(majorDisciplineId(selected));
                          setFormData((previous) => {
                            return {
                              ...previous,
                              trainingLevel,
                              majorId: selected?.id || "",
                              majorName: selected?.name || "",
                            };
                          });
                        }}
                        fullWidth
                        sx={{ height: 30, fontSize: 12, bgcolor: "#fff", fontWeight: 700, color: "#173E75" }}
                      >
                        {TRAINING_LEVELS.map((l) => (
                          <MenuItem key={l.value} value={l.value} sx={{ fontSize: 12 }}>{l.label}</MenuItem>
                        ))}
                      </Select>
                    </Box>
                  </Stack>

                  <Box>
                    <Typography variant="caption" sx={{ color: "#607486", fontSize: 11 }}>Hình thức đào tạo</Typography>
                    <Select
                      size="small"
                      value={formData.trainingModeName}
                      onChange={(e) => setFormData((p) => ({ ...p, trainingModeName: e.target.value }))}
                      fullWidth
                      sx={{ height: 30, fontSize: 12, bgcolor: "#fff" }}
                    >
                      {TRAINING_MODES.map((m) => (
                        <MenuItem key={m} value={m} sx={{ fontSize: 12 }}>{m}</MenuItem>
                      ))}
                    </Select>
                  </Box>

                  <Box>
                    <Typography variant="caption" sx={{ color: "#607486", fontSize: 11 }}>Ngành</Typography>
                    <Select
                      size="small"
                      value={formDisciplineId}
                      onChange={(e) => {
                        const nextDisciplineId = e.target.value;
                        setFormDisciplineId(nextDisciplineId);
                        if (nextDisciplineId && majorDisciplineId(
                          selectableMajors.find((major) => major.id === formData.majorId),
                        ) !== nextDisciplineId) {
                          setFormData((previous) => ({ ...previous, majorId: "", majorName: "" }));
                        }
                      }}
                      displayEmpty
                      fullWidth
                      sx={{ height: 30, fontSize: 12, bgcolor: "#fff" }}
                    >
                      <MenuItem value="">Tất cả ngành</MenuItem>
                      {formDisciplines.map((discipline) => (
                        <MenuItem key={discipline.id} value={discipline.id} sx={{ fontSize: 12 }}>
                          {disciplineOptionLabel(discipline)}
                        </MenuItem>
                      ))}
                    </Select>
                  </Box>

                  <Box>
                    <Typography variant="caption" sx={{ color: "#607486", fontSize: 11 }}>Chuyên ngành *</Typography>
                    <Select
                      size="small"
                      value={formData.majorId}
                      onChange={(e) => {
                        const mId = e.target.value;
                        const target = majors.find((m) => m.id === mId);
                        setFormData((p) => ({ ...p, majorId: mId, majorName: target?.name || "" }));
                      }}
                      fullWidth
                      sx={{ height: 30, fontSize: 12, bgcolor: "#fff", fontWeight: 600, color: "#173E75" }}
                    >
                      <MenuItem value="" disabled>-- Chọn chuyên ngành --</MenuItem>
                      {visibleSelectableMajors.map((m) => (
                        <MenuItem key={m.id} value={m.id} sx={{ fontSize: 12 }}>
                          {m.name}
                        </MenuItem>
                      ))}
                    </Select>
                  </Box>

                  <Stack direction="row" spacing={1}>
                    <Box sx={{ flex: 1 }}>
                      <Typography variant="caption" sx={{ color: "#607486", fontSize: 11 }}>Ngôn ngữ đào tạo</Typography>
                      <Select
                        size="small"
                        value={formData.language}
                        onChange={(e) => setFormData((p) => ({ ...p, language: e.target.value }))}
                        fullWidth
                        sx={{ height: 30, fontSize: 12, bgcolor: "#fff" }}
                      >
                        <MenuItem value="Tiếng Việt" sx={{ fontSize: 12 }}>Tiếng Việt</MenuItem>
                        <MenuItem value="Tiếng Anh" sx={{ fontSize: 12 }}>Tiếng Anh</MenuItem>
                      </Select>
                    </Box>
                    <Box sx={{ flex: 1 }}>
                      <Typography variant="caption" sx={{ color: "#607486", fontSize: 11 }}>Trạng thái học</Typography>
                      <Select
                        size="small"
                        data-dropdown-placement="bottom"
                        value={formData.studyStatus}
                        onChange={(e) => setFormData((p) => ({ ...p, studyStatus: e.target.value }))}
                        fullWidth
                        sx={{ height: 30, fontSize: 12, bgcolor: "#fff" }}
                      >
                        {!STUDY_STATUS_OPTIONS.includes(formData.studyStatus) && <MenuItem value={formData.studyStatus} sx={{ display: "none" }}>{formData.studyStatus}</MenuItem>}
                        {STUDY_STATUS_OPTIONS.map((s) => (
                          <MenuItem key={s} value={s} disabled={(["Bảo lưu", "Đang bảo lưu", "Bảo lưu quá hạn", "Thôi học"].includes(s)
                            || ["Bảo lưu", "Đang bảo lưu", "Bảo lưu quá hạn", "Thôi học"].includes(records.find(record => record.id === formData.id)?.studyStatus)
                            || (formData.trainingLevel === "Thạc sĩ" && ["Đã trúng tuyển", "Không trúng tuyển"].includes(s)))
                            && s !== records.find((record) => record.id === formData.id)?.studyStatus} sx={{ fontSize: 12 }}>{s}</MenuItem>
                        ))}
                      </Select>
                    </Box>
                  </Stack>
                </Stack>
              </Paper>

              {/* THÔNG TIN CHỖ Ở & GIẤY TỜ BỔ SUNG */}
              <Box sx={{ display: "grid", gridTemplateColumns: "1.1fr 1fr", gap: 1 }}>
                {/* THÔNG TIN CHỖ Ở */}
                <Paper variant="outlined" sx={{ p: 1.2, bgcolor: "#FFFFFF", borderRadius: "4px", borderColor: "#cbd5e1", boxShadow: "none" }}>
                  <Typography variant="caption" sx={{ fontWeight: 700, color: "#173E75", display: "block", mb: 0.8, textTransform: "uppercase" }}>
                    Thông tin chỗ ở
                  </Typography>
                  <Stack spacing={0.8}>
                    <Box>
                      <Typography variant="caption" sx={{ color: "#607486", fontSize: 10.5 }}>Quốc tịch</Typography>
                      <TextField size="small" value={formData.nationality} onChange={(e) => setFormData((p) => ({ ...p, nationality: e.target.value }))} fullWidth sx={cellInputSx} />
                    </Box>
                    <Box>
                      <Typography variant="caption" sx={{ color: "#607486", fontSize: 10.5 }}>Dân tộc</Typography>
                      <TextField size="small" value={formData.ethnicity} onChange={(e) => setFormData((p) => ({ ...p, ethnicity: e.target.value }))} fullWidth sx={cellInputSx} />
                    </Box>
                    <Box>
                      <Typography component="label" id="admission-religion-label" variant="caption" sx={{ color: "#607486", fontSize: 10.5 }}>Tôn giáo</Typography>
                      <Select labelId="admission-religion-label" size="small" data-dropdown-placement="bottom" value={formData.religion} onChange={(e) => setFormData((p) => ({ ...p, religion: e.target.value }))} fullWidth sx={cellInputSx}>
                        {RELIGIONS.map((religion) => <MenuItem key={religion} value={religion}>{religion}</MenuItem>)}
                      </Select>
                    </Box>
                    <Box>
                      <Typography variant="caption" sx={{ color: "#607486", fontSize: 10.5 }}>Tỉnh / Thành phố</Typography>
                      <Select size="small" value={formData.city} onChange={(e) => setFormData((p) => ({ ...p, city: e.target.value }))} fullWidth sx={{ height: 28, fontSize: 11, bgcolor: "#fff" }}>
                        {cityOptions.map((c) => (<MenuItem key={c} value={c} sx={{ fontSize: 11 }}>{c}</MenuItem>))}
                      </Select>
                    </Box>
                    <Box>
                      <Typography variant="caption" sx={{ color: "#607486", fontSize: 10.5 }}>Phường xã / Đ/c</Typography>
                      <TextField size="small" value={formData.ward} onChange={(e) => setFormData((p) => ({ ...p, ward: e.target.value }))} fullWidth sx={cellInputSx} placeholder="Số nhà, đường, phường..." />
                    </Box>
                  </Stack>
                </Paper>

                {/* GIẤY TỜ BỔ SUNG */}
                <Paper variant="outlined" sx={{ p: 1.2, bgcolor: "#FFFFFF", borderRadius: "4px", borderColor: "#cbd5e1", boxShadow: "none" }}>
                  <Typography variant="caption" sx={{ fontWeight: 700, color: "#173E75", display: "block", mb: 0.8, textTransform: "uppercase" }}>
                    Giấy tờ nộp
                  </Typography>
                  <Stack spacing={0.2}>
                    {DOCUMENT_ITEMS.map((doc) => (
                      <FormControlLabel
                        key={doc.key}
                        control={
                          <Checkbox
                            size="small"
                            checked={Boolean(formData.documents?.[doc.key])}
                            onChange={(e) => {
                              const checked = e.target.checked;
                              setFormData((p) => ({
                                ...p,
                                documents: { ...(p.documents || {}), [doc.key]: checked },
                              }));
                            }}
                            sx={{ p: 0.3 }}
                          />
                        }
                        label={<Typography sx={{ fontSize: 11, color: "#172B3A" }}>{doc.label}</Typography>}
                        sx={{ m: 0 }}
                      />
                    ))}
                  </Stack>
                </Paper>
              </Box>
            </Stack>

            {/* COLUMN 3: VĂN BẰNG ĐẠI HỌC (NĂNG LỰC ĐẦU VÀO) */}
            <Paper variant="outlined" sx={{ p: 1.5, bgcolor: "#FFFFFF", borderRadius: "4px", borderColor: "#cbd5e1", boxShadow: "none" }}>
              <Typography variant="caption" sx={{ fontWeight: 700, color: "#173E75", display: "block", mb: 1, textTransform: "uppercase" }}>
                Văn bằng đại học (Đầu vào)
              </Typography>

              <Stack spacing={0.9}>
                <Box>
                  <Typography variant="caption" sx={{ color: "#607486", fontSize: 11 }}>ĐT Ưu tiên</Typography>
                  <TextField size="small" value={formData.priorityObject} onChange={(e) => setFormData((p) => ({ ...p, priorityObject: e.target.value }))} fullWidth sx={cellInputSx} placeholder="VD: Con liệt sĩ, dân tộc thiểu số..." />
                </Box>

                <Box>
                  <Typography variant="caption" sx={{ color: "#607486", fontSize: 11 }}>Nơi làm việc</Typography>
                  <TextField size="small" value={formData.workplace} onChange={(e) => setFormData((p) => ({ ...p, workplace: e.target.value }))} fullWidth sx={cellInputSx} placeholder="Cơ quan, đơn vị công tác..." />
                </Box>

                <Stack direction="row" spacing={1}>
                  <Box sx={{ flex: 1.5 }}>
                    <Typography variant="caption" sx={{ color: "#607486", fontSize: 11 }}>Nghề nghiệp</Typography>
                    <TextField size="small" value={formData.job} onChange={(e) => setFormData((p) => ({ ...p, job: e.target.value }))} fullWidth sx={cellInputSx} placeholder="Kỹ sư, giảng viên..." />
                  </Box>
                  <Box sx={{ flex: 1 }}>
                    <Typography variant="caption" sx={{ color: "#607486", fontSize: 11 }}>Số môn BSKT</Typography>
                    <TextField size="small" type="number" value={formData.supplementSubjectsCount} onChange={(e) => setFormData((p) => ({ ...p, supplementSubjectsCount: e.target.value }))} fullWidth sx={cellInputSx} inputProps={{ min: 0 }} />
                  </Box>
                </Stack>

                <Box>
                  <Typography variant="caption" sx={{ color: "#607486", fontSize: 11 }}>Trường TN</Typography>
                  <TextField size="small" value={formData.gradSchool} onChange={(e) => setFormData((p) => ({ ...p, gradSchool: e.target.value }))} fullWidth sx={cellInputSx} />
                </Box>

                <Stack direction="row" spacing={1}>
                  <Box sx={{ flex: 1.3 }}>
                    <Typography variant="caption" sx={{ color: "#607486", fontSize: 11 }}>Hệ ĐT</Typography>
                    <Select size="small" value={formData.gradDegreeType} onChange={(e) => setFormData((p) => ({ ...p, gradDegreeType: e.target.value }))} fullWidth sx={{ height: 30, fontSize: 11.5, bgcolor: "#fff" }}>
                      {DEGREE_TYPES.map((d) => (<MenuItem key={d} value={d} sx={{ fontSize: 11.5 }}>{d}</MenuItem>))}
                    </Select>
                  </Box>
                  <Box sx={{ flex: 1 }}>
                    <Typography variant="caption" sx={{ color: "#607486", fontSize: 11 }}>Năm TN</Typography>
                    <TextField size="small" value={formData.gradYear} onChange={(e) => setFormData((p) => ({ ...p, gradYear: e.target.value }))} fullWidth sx={cellInputSx} />
                  </Box>
                </Stack>

                <Stack direction="row" spacing={1}>
                  <Box sx={{ flex: 1 }}>
                    <Typography variant="caption" sx={{ color: "#607486", fontSize: 11 }}>Điểm TB ĐH</Typography>
                    <TextField size="small" value={formData.gpa} onChange={(e) => setFormData((p) => ({ ...p, gpa: e.target.value }))} fullWidth sx={cellInputSx} placeholder="VD: 3.20" />
                  </Box>
                  <Box sx={{ flex: 1 }}>
                    <Typography variant="caption" sx={{ color: "#607486", fontSize: 11 }}>Loại TN</Typography>
                    <Select size="small" value={formData.gradClassification} onChange={(e) => setFormData((p) => ({ ...p, gradClassification: e.target.value }))} fullWidth sx={{ height: 30, fontSize: 11.5, bgcolor: "#fff" }}>
                      {GRAD_CLASSIFICATIONS.map((c) => (<MenuItem key={c} value={c} sx={{ fontSize: 11.5 }}>{c}</MenuItem>))}
                    </Select>
                  </Box>
                </Stack>

                <Box>
                  <Typography variant="caption" sx={{ color: "var(--text-secondary, #354959)", fontSize: 11 }}>Chuyên ngành ĐH</Typography>
                  <TextField size="small" value={formData.gradMajor} onChange={(e) => setFormData((p) => ({ ...p, gradMajor: e.target.value }))} fullWidth sx={cellInputSx} placeholder="VD: Công nghệ thông tin..." />
                </Box>

                <Stack direction="row" spacing={1}>
                  <Box sx={{ flex: 1 }}>
                    <Typography variant="caption" sx={{ color: "#607486", fontSize: 11 }}>Số Văn bằng</Typography>
                    <TextField size="small" value={formData.diplomaNumber} onChange={(e) => setFormData((p) => ({ ...p, diplomaNumber: e.target.value }))} fullWidth sx={cellInputSx} />
                  </Box>
                  <Box sx={{ flex: 1 }}>
                    <Typography variant="caption" sx={{ color: "#607486", fontSize: 11 }}>Số vào sổ gốc</Typography>
                    <TextField size="small" value={formData.registryBookNumber} onChange={(e) => setFormData((p) => ({ ...p, registryBookNumber: e.target.value }))} fullWidth sx={cellInputSx} />
                  </Box>
                </Stack>

                <Box>
                  <Typography variant="caption" sx={{ color: "#607486", fontSize: 11 }}>Ghi chú</Typography>
                  <TextField size="small" value={formData.note} onChange={(e) => setFormData((p) => ({ ...p, note: e.target.value }))} fullWidth sx={cellInputSx} />
                </Box>
              </Stack>
            </Paper>
          </Box>
        </DialogContent>

        <DialogActions sx={{ px: 3, py: 1.5, bgcolor: "#F0F4F8", borderTop: "1px solid #DFE4E8", justifyContent: "center", gap: 2 }}>
          <Button
            variant="contained"
            startIcon={<CheckCircleIcon />}
            onClick={handleSaveForm}
            disabled={saving}
            sx={{
              height: 36,
              px: 3,
              bgcolor: "#137B3B",
              fontSize: 13,
              fontWeight: 700,
              textTransform: "none",
              borderRadius: "6px",
              boxShadow: "none",
              "&:hover": { bgcolor: "#0E5E2D" },
            }}
          >
            {saving ? "Đang lưu..." : "Chấp nhận (Enter)"}
          </Button>

          {formData.id && (
            <Button
              variant="outlined"
              startIcon={<EyeIcon />}
              onClick={() => {
                setIsFormOpen(false);
                navigate(recordDetailUrl(formData.id));
              }}
              sx={{
                height: 36,
                px: 2,
                fontSize: 13,
                fontWeight: 600,
                textTransform: "none",
                borderRadius: "6px",
                borderColor: "#00658A",
                color: "#00658A",
                bgcolor: "#FFFFFF",
                "&:hover": { bgcolor: "#EBF5FB" },
              }}
            >
              Xem chi tiết
            </Button>
          )}

          <Button
            variant="outlined"
            color="error"
            startIcon={<XMarkIcon />}
            onClick={() => setIsFormOpen(false)}
            sx={{
              height: 36,
              px: 2.5,
              fontSize: 13,
              fontWeight: 600,
              textTransform: "none",
              borderRadius: "6px",
              bgcolor: "#FFFFFF",
            }}
          >
            Hủy
          </Button>
        </DialogActions>
      </Dialog>

      <AdmissionRecordImportDialog
        open={importDialogOpen}
        onClose={() => setImportDialogOpen(false)}
        majors={majors}
        defaultYear={year}
        defaultIntakeRound={intakeRound}
        onImported={loadRecords}
      />

    </ListLayout>
  );
};

export default AdmissionRecords;
