import { formatDate } from "../../utils/dateFormat";
import { personNameParts } from "../../utils/personName";
import { calculateExamEligibility, calculatePolicyGrade, componentScore, DEFAULT_GRADING_POLICY } from "./gradingPolicy";

export const isExamCandidate = row => (row.eligibilityFrozen?row.eligible:calculateExamEligibility(row)) === true && !row.examExempt;

export const SCORE_FIELDS = [
  ["testScore", "Điểm kiểm tra", 10], ["assignmentScore", "Điểm BTL/TL/KT", 10],
  ["examScore", "Điểm thi hết môn", 10], ["courseScore", "Điểm học phần", 10], ["grade4", "Thang điểm 4", 4],
];
export const RESULT_LABELS = { pending: "Chưa có kết quả", passed: "Đạt", failed: "Không đạt", exempt: "Miễn thi" };
export const examAttendanceLabel = row => row.examAttendanceStatus === 'absent_unexcused' ? 'Không thi' : row.examAttendanceStatus === 'absent_excused' ? 'Chờ thi bù' : '';
export const numericScore = (value) => String(value ?? "").trim() === "" ? null : Number(String(value).trim().replace(",", "."));
const roundScore = (value) => Math.round((value + Number.EPSILON * 10) * 10) / 10;
export const formatScore = (value, max = 10) => {
  const score = numericScore(value);
  if (score === null) return "";
  return Number.isFinite(score) && score >= 0 && score <= max ? roundScore(score).toFixed(1) : String(value);
};
const COMPONENT_KEYS = ["testScore", "assignmentScore", "examScore"];
const rawComponentScores = row => Object.fromEntries(COMPONENT_KEYS.map(key => {
  const value = componentScore(row, key);
  return [key, Number.isNaN(value) ? null : value];
}));
const formatFieldScore = (row, key, max) => formatScore(row[key], max);
export const formatAttemptScores = value => {
  const scores = Array.isArray(value) ? value : String(value ?? "").trim() ? String(value).split(/[;,]/) : [];
  return scores.map(score => formatScore(score)).filter(Boolean).join(", ");
};
export const calculateGrade = (row) => {
  if(examAttendanceLabel(row))return {courseScore:null,grade4:null,letterGrade:'',result:row.examAttendanceStatus==='absent_unexcused'?'failed':'pending'};
  const ineligible = (row.eligibilityFrozen || row.workflowPhase === 'final') && row.eligible === false && !row.examExempt && !row.profileForeignLanguageExempt;
  if (row.finalized) return { courseScore: numericScore(row.courseScore), grade4: numericScore(row.grade4),
    letterGrade: row.letterGrade || "", result: ineligible && (!row.result || row.result === 'pending') ? 'failed' : row.result || "pending" };
  if(row.workflowPhase==='components'||((row.eligibilityFrozen||row.workflowPhase==='final')&&row.eligible===false))return {courseScore:null,grade4:null,letterGrade:'',result:row.studyLeaveFailure?'failed':row.profileForeignLanguageExempt?'passed':row.examExempt?'exempt':ineligible?'failed':'pending'};
  return calculatePolicyGrade(row, row.gradingPolicy || DEFAULT_GRADING_POLICY);
};
export const updateGradeDraft = (row, patch = {}) => {
  const rawScores = rawComponentScores(row);
  for (const key of COMPONENT_KEYS) if (Object.prototype.hasOwnProperty.call(patch, key)) rawScores[key] = numericScore(patch[key]);
  const draft = { ...row, ...patch, rawScores };
  if(examAttendanceLabel(draft)){draft.examScore='';draft.rawScores.examScore=null;}
  if (draft.workflowPhase && !draft.eligibilityFrozen) draft.eligible = calculateExamEligibility(draft);
  const grade = calculateGrade(draft);
  const eligible = draft.eligibilityFrozen?draft.eligible:calculateExamEligibility(draft);
  return { ...draft, ...grade, eligible, attemptScores: !draft.workflowPhase && !draft.studyLeaveFailure && !draft.examExempt && eligible === false ? "0.0" : formatScore(draft.examScore), courseScore: formatScore(grade.courseScore), grade4: formatScore(grade.grade4, 4) };
};
export const attemptScores = (value) => String(value ?? "").trim() === "" ? [] : String(value).split(";").map(numericScore);
export const draftOf = (row) => {
  const rawScores = rawComponentScores(row);
  if(row.workflowPhase)return updateGradeDraft({...row,rawScores,...Object.fromEntries(SCORE_FIELDS.map(([key,,max])=>[key,formatFieldScore(row,key,max)])),notes:row.notes||''});
  const eligible = calculateExamEligibility({ ...row, rawScores });
  const draft = {
    ...row, rawScores, eligible, result: !row.examExempt && eligible === false ? "failed" : row.result,
    ...Object.fromEntries(SCORE_FIELDS.map(([key, , max]) => [key, formatFieldScore(row, key, max)])),
    letterGrade: row.letterGrade || "", attemptScores: formatScore(row.examScore), notes: row.notes || "",
  };
  return !row.examExempt && eligible === false ? updateGradeDraft(draft) : draft;
};
export const rowError = (row) => {
  if (row.studyLeaveFailure || row.profileForeignLanguageExempt || examAttendanceLabel(row)) return "";
  for (const [key, label, max] of SCORE_FIELDS) {
    const value = numericScore(row[key]);
    if (value !== null && (!Number.isFinite(value) || value < 0 || value > max)) return `${label} phải từ 0 đến ${max}.`;
  }
  const attempts = attemptScores(row.attemptScores);
  if (attempts.length > 20 || attempts.some((value) => value === null || !Number.isFinite(value) || value < 0 || value > 10)) return "Điểm các lần thi phải từ 0 đến 10, cách nhau bằng dấu chấm phẩy.";
  if (["passed", "failed"].includes(row.result) && numericScore(row.courseScore) === null && (row.examExempt || calculateExamEligibility(row) !== false)) return "Nhập điểm học phần trước khi chọn Đạt hoặc Không đạt.";
  return "";
};
export const gradePayload = (row) => {
  const scores = { ...Object.fromEntries(SCORE_FIELDS.map(([key, , max]) => [key, numericScore(formatFieldScore(row, key, max))])), ...rawComponentScores(row) };
  return {
    participantId: row.participantId, eligible: row.eligibilityFrozen?row.eligible:calculateExamEligibility({ ...row, ...scores }), examExempt: row.examExempt,
    ...((row.workflowPhase==='components'?row.eligibilityPolicy:row.gradingPolicy) ? { policyVersion: (row.workflowPhase==='components'?row.eligibilityPolicy:row.gradingPolicy).version } : {}),
    ...((row.workflowPhase==='components'?row.eligibilityPolicy:row.gradingPolicy)?.rulesVersion !== undefined ? { policyRulesVersion: (row.workflowPhase==='components'?row.eligibilityPolicy:row.gradingPolicy).rulesVersion } : {}),
    notes: row.notes || "",
    ...scores,
    letterGrade: row.letterGrade.trim(), attemptScores: scores.examScore === null ? [] : [scores.examScore], result: row.result,
    ...calculateGrade({ ...row, ...scores }),
  };
};
export const visibleGradeRows = (rows, mode, query) => {
  const search = String(query || "").trim().toLocaleLowerCase("vi");
  return rows.filter((row) => {
    if (mode === "exam" && !isExamCandidate(row)) return false;
    return !search || `${row.code} ${row.fullName}`.toLocaleLowerCase("vi").includes(search);
  });
};
export const displayGradeDate = formatDate;
export const gradebookColumns = (blank = false) => [
  { key: "index", label: "STT", width: 56, minWidth: 52, align: "center" },
  { key: "code", label: "Mã HV", width: 162, minWidth: 145 }, { key: "lastName", label: "Họ đệm", width: 150 },
  { key: "firstName", label: "Tên", width: 85 }, { key: "dob", label: "Ngày sinh", width: 110, align: "center" },
  { key: "gender", label: "Giới tính", width: 75, align: "center" },
  { key: "eligible", label: "Tư cách", width: 140, minWidth: 120, align: "center" }, { key: "exempt", label: "Miễn thi", width: 85, align: "center" },
  ...(!blank ? [
    ...SCORE_FIELDS.map(([key, label]) => ({ key, label, width: key === "assignmentScore" ? 130 : 115, minWidth: 90, align: "center" })),
    { key: "letter", label: "Thang điểm chữ", width: 120, align: "center" },
    { key: "attempts", label: "Điểm các lần thi hết môn", width: 185 },
  ] : []),
  ...(!blank ? [{ key: "result", label: "Kết quả điểm", width: 155 }] : []),
  ...(blank ? [{ key: "notes", label: "Ghi chú", width: 200 }] : []),
];
export const gradebookRowValues = (row, index, blank = false) => {
  row = draftOf(row);
  const ineligible = !row.workflowPhase && !row.studyLeaveFailure && !row.examExempt && row.eligible === false;
  const name = personNameParts(row);
  return [index + 1, row.code || "—", name.familyAndMiddle, name.givenName, displayGradeDate(row.dob), row.gender || "—",
    row.eligible == null ? "Chưa xét" : row.eligible ? "Đủ tư cách" : "Không đủ tư cách", row.examExempt ? "Có" : "Không",
    ...(!blank ? [...SCORE_FIELDS.map(([key, , max]) => key === "examScore" ? examAttendanceLabel(row)||(ineligible?"0.0":formatFieldScore(row,key,max)) : formatFieldScore(row, key, max)), row.letterGrade, examAttendanceLabel(row)||(ineligible ? "0.0" : formatScore(row.examScore))] : []),
    ...(!blank ? [row.studyLeaveFailure ? "Không đạt" : RESULT_LABELS[row.result] || RESULT_LABELS.pending] : [row.notes || ""])];
};
export const gradebookCsv = (rows, blank = false) => {
  const headers = gradebookColumns(blank).map((column) => column.label);
  const values = rows.map((row, index) => gradebookRowValues(row, index, blank));
  const escape = (value) => {
    let text = String(value ?? "");
    if (/^[=+@-]/.test(text)) text = `'${text}`;
    return `"${text.replace(/"/g, '""')}"`;
  };
  return "\uFEFF" + [headers, ...values].map((row) => row.map(escape).join(",")).join("\r\n");
};
