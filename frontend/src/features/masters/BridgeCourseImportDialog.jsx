import React, { useRef, useState } from "react";
import axios from "axios";
import {
  Alert, Box, Button, CircularProgress, Paper, Stack,
  Table, TableBody, TableCell, TableContainer, TableHead, TableRow, Typography,
} from "@mui/material";
import { ArrowDownTrayIcon, ArrowUpTrayIcon } from "../../components/AppIcons";
import ExcelImportWizard from "../../components/ExcelImportWizard";
import { API_BASE_URL } from "../../config/http";
import { notify } from "../../utils/notify";
import { EXCEL_MIME, exportImportErrorsExcel } from "../../utils/importErrorExport";

const HEADERS = ["Mã HV", "Mã học phần", "Năm học", "Trạng thái", "Điểm", "Số quyết định", "Ngày hoàn thành", "Ghi chú"];

const STATUS_ALIASES = new Map([
  ["assigned", "assigned"],
  ["da phan cong", "assigned"],
  ["studying", "studying"],
  ["dang hoc", "studying"],
  ["completed", "completed"],
  ["da hoan thanh", "completed"],
  ["exempt", "exempt"],
  ["duoc mien", "exempt"],
  ["mien hoc", "exempt"],
]);

const STATUS_LABELS = {
  assigned: "Đã phân công",
  studying: "Đang học",
  completed: "Đã hoàn thành",
  exempt: "Được miễn",
};

function norm(value) {
  return String(value ?? "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/g, "d")
    .replace(/Đ/g, "D")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

function cellText(raw) {
  if (raw == null) return "";
  if (raw instanceof Date) return formatDateIso(raw);
  if (typeof raw === "object") {
    if (Array.isArray(raw.richText)) return raw.richText.map((p) => p.text || "").join("").trim();
    if (raw.text != null) return String(raw.text).trim();
    if (raw.result != null) return String(raw.result).trim();
  }
  return String(raw).trim();
}

function formatDateIso(date) {
  if (!(date instanceof Date) || Number.isNaN(date.getTime())) return "";
  return `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, "0")}-${String(date.getUTCDate()).padStart(2, "0")}`;
}

function parseDateValue(raw) {
  if (raw == null || raw === "") return "";
  if (raw instanceof Date) return formatDateIso(raw);
  if (typeof raw === "number" && Number.isFinite(raw) && raw > 1000) {
    return formatDateIso(new Date(Math.round((raw - 25569) * 86400 * 1000)));
  }
  const text = cellText(raw);
  const iso = text.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})$/);
  if (iso) return `${iso[1]}-${iso[2].padStart(2, "0")}-${iso[3].padStart(2, "0")}`;
  const dmy = text.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})$/);
  if (dmy) return `${dmy[3]}-${dmy[2].padStart(2, "0")}-${dmy[1].padStart(2, "0")}`;
  return text;
}

const HEADER_MAP = new Map([
  ["ma hv", "learner"],
  ["ma hoc vien", "learner"],
  ["ma ho so", "learner"],
  ["email", "learner"],
  ["ma hoc phan", "subject"],
  ["ten hoc phan", "subject"],
  ["hoc phan", "subject"],
  ["nam hoc", "academicYear"],
  ["nam", "academicYear"],
  ["trang thai", "status"],
  ["diem", "score"],
  ["so quyet dinh", "decisionNo"],
  ["ngay hoan thanh", "completedAt"],
  ["ghi chu", "note"],
]);

async function createTemplate() {
  const mod = await import("exceljs");
  const book = new (mod.default || mod).Workbook();
  const sheet = book.addWorksheet("HocBoSung", { views: [{ state: "frozen", ySplit: 1 }] });
  sheet.columns = HEADERS.map((header) => ({ header, width: Math.max(15, header.length + 6) }));
  const row = sheet.getRow(1);
  row.font = { bold: true, color: { argb: "FF102333" } };
  row.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFE8F0F7" } };
  return book.xlsx.writeBuffer();
}

export default function BridgeCourseImportDialog({ open, onClose, year, subjects = [], onImported }) {
  const fileInputRef = useRef(null);
  const [step, setStep] = useState(0);
  const [fileName, setFileName] = useState("");
  const [parsing, setParsing] = useState(false);
  const [importing, setImporting] = useState(false);
  const [exportingErrors, setExportingErrors] = useState(false);
  const [error, setError] = useState("");
  const [parsed, setParsed] = useState(null);

  const reset = () => { setStep(0); setFileName(""); setError(""); setParsed(null); };
  const handleClose = () => { if (parsing || importing) return; reset(); onClose?.(); };

  const handleDownloadTemplate = async () => {
    try {
      const buffer = await createTemplate();
      const url = URL.createObjectURL(new Blob([buffer], { type: EXCEL_MIME }));
      const link = document.createElement("a");
      link.href = url;
      link.download = "Mau_import_hoc_bo_sung_kien_thuc.xlsx";
      document.body.appendChild(link);
      link.click();
      link.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (err) {
      notify.error(err?.message || "Không thể tạo file mẫu.");
    }
  };

  const handleFileChange = async (event) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    if (!/\.xlsx$/i.test(file.name)) { setError("Vui lòng chọn file Excel định dạng .xlsx."); return; }
    setParsing(true); setError(""); setParsed(null); setStep(0); setFileName(file.name);
    try {
      const [buffer, candRes] = await Promise.all([
        file.arrayBuffer(),
        axios.get(`${API_BASE_URL}/masters/bridge-course/candidates`, { params: { academicYear: year }, withCredentials: true }),
      ]);
      const candidates = Array.isArray(candRes.data) ? candRes.data : candRes.data?.items || candRes.data?.data || [];
      const learnerLookup = new Map();
      for (const c of candidates) {
        if (c.code) learnerLookup.set(norm(c.code), c);
        if (c.email) learnerLookup.set(norm(c.email), c);
      }
      const subjectLookup = new Map();
      for (const s of subjects) {
        if (s.code) subjectLookup.set(norm(s.code), s);
        if (s.name) subjectLookup.set(norm(s.name), s);
      }

      const mod = await import("exceljs");
      const book = new (mod.default || mod).Workbook();
      await book.xlsx.load(buffer);
      const sheet = book.worksheets[0];
      if (!sheet || sheet.rowCount < 2) throw new Error("File Excel không có dữ liệu.");

      let headerRowIndex = -1;
      let colMap = new Map();
      let originalCols = [];
      for (let r = 1; r <= Math.min(10, sheet.rowCount); r += 1) {
        const row = sheet.getRow(r);
        const cMap = new Map();
        const oCols = [];
        row.eachCell({ includeEmpty: false }, (cell, colNumber) => {
          const label = cellText(cell.value);
          if (label) oCols.push({ colNumber, label });
          const mapped = HEADER_MAP.get(norm(label));
          if (mapped && !cMap.has(colNumber)) cMap.set(colNumber, mapped);
        });
        if ([...cMap.values()].includes("learner") && [...cMap.values()].includes("subject")) {
          headerRowIndex = r; colMap = cMap; originalCols = oCols; break;
        }
      }
      if (headerRowIndex < 0) throw new Error("Không nhận diện được cột Mã HV và Mã học phần. Hãy tải file Excel mẫu.");

      const originalHeaders = originalCols.map((c) => c.label);
      const previewRows = [];
      const validRows = [];
      const errorRows = [];

      for (let r = headerRowIndex + 1; r <= sheet.rowCount; r += 1) {
        const row = sheet.getRow(r);
        const raw = {};
        let hasValue = false;
        for (const [colNumber, field] of colMap.entries()) {
          const val = row.getCell(colNumber).value;
          if (cellText(val) !== "") hasValue = true;
          raw[field] = val;
        }
        if (!hasValue) continue;

        const rawValues = originalCols.map((c) => cellText(row.getCell(c.colNumber).value));
        const learnerText = cellText(raw.learner);
        const subjectText = cellText(raw.subject);
        const matchedLearner = learnerLookup.get(norm(learnerText));
        const matchedSubject = subjectLookup.get(norm(subjectText));
        const academicYear = cellText(raw.academicYear) || String(year);
        const statusRaw = cellText(raw.status);
        const status = statusRaw ? STATUS_ALIASES.get(norm(statusRaw)) : "assigned";
        const scoreRaw = cellText(raw.score);
        const score = scoreRaw === "" ? null : Number(scoreRaw.replace(",", "."));
        const completedAt = parseDateValue(raw.completedAt);

        previewRows.push({
          rowNumber: r,
          learner: matchedLearner ? `${matchedLearner.code || ""} - ${matchedLearner.fullName}` : learnerText || "(Trống)",
          subject: matchedSubject ? `${matchedSubject.code} - ${matchedSubject.name}` : subjectText || "(Trống)",
          academicYear,
          status: STATUS_LABELS[status] || statusRaw || "Đã phân công",
          score: scoreRaw || "—",
        });

        const messages = [];
        if (!learnerText) messages.push("Thiếu Mã HV / Email");
        else if (!matchedLearner) messages.push(`Không tìm thấy học viên "${learnerText}" trong năm ${year}`);
        if (!subjectText) messages.push("Thiếu Mã/Tên học phần bổ sung");
        else if (!matchedSubject) messages.push(`Không tìm thấy học phần bổ sung "${subjectText}"`);
        if (!status) messages.push(`Trạng thái "${statusRaw}" không hợp lệ`);
        if (scoreRaw !== "" && (!Number.isFinite(score) || score < 0 || score > 10)) messages.push("Điểm phải từ 0 đến 10");
        if (completedAt && !/^\d{4}-\d{2}-\d{2}$/.test(completedAt)) messages.push("Ngày hoàn thành không đúng định dạng ngày");

        if (messages.length > 0) {
          errorRows.push({ rowNumber: r, learner: learnerText || "—", subject: subjectText || "—", messages, rawValues });
        } else {
          validRows.push({
            rowNumber: r,
            learnerLabel: `${matchedLearner.code || ""} - ${matchedLearner.fullName}`,
            subjectLabel: `${matchedSubject.code} - ${matchedSubject.name}`,
            statusLabel: STATUS_LABELS[status],
            payload: {
              admissionRecordId: matchedLearner.id,
              subjectId: matchedSubject.id,
              academicYear,
              status,
              score,
              decisionNo: cellText(raw.decisionNo) || undefined,
              completedAt: completedAt || undefined,
              note: cellText(raw.note) || undefined,
            },
            rawValues,
          });
        }
      }

      if (!previewRows.length) throw new Error("Không tìm thấy dòng đăng ký nào trong file Excel.");
      setParsed({ originalHeaders, previewRows, validRows, errorRows });
    } catch (err) {
      setError(err?.response?.data?.message || err?.message || "Không thể đọc file Excel.");
    } finally {
      setParsing(false);
    }
  };

  const handleExportErrors = async () => {
    if (!parsed?.errorRows?.length || exportingErrors) return;
    setExportingErrors(true);
    try {
      await exportImportErrorsExcel({
        filename: "Dong_loi_hoc_bo_sung.xlsx",
        sheetName: "BoSungLoi",
        headers: parsed.originalHeaders || [],
        errorRows: parsed.errorRows,
      });
      notify.success(`Đã xuất ${parsed.errorRows.length} dòng lỗi ra file Excel.`);
    } catch (err) {
      notify.error(err?.message || "Không thể xuất file dòng lỗi.");
    } finally {
      setExportingErrors(false);
    }
  };

  const handleConfirmImport = async () => {
    if (step !== 2 || !parsed?.validRows?.length || importing) return;
    setImporting(true); setError("");
    let successCount = 0;
    const serverErrors = [];
    for (const row of parsed.validRows) {
      try {
        await axios.post(`${API_BASE_URL}/masters/bridge-course`, row.payload, { withCredentials: true });
        successCount += 1;
      } catch (err) {
        const msg = err?.response?.data?.message || err?.message || "Không thể lưu đăng ký học bổ sung.";
        serverErrors.push({
          rowNumber: row.rowNumber,
          learner: row.learnerLabel,
          subject: row.subjectLabel,
          messages: [Array.isArray(msg) ? msg.join("; ") : String(msg)],
          rawValues: row.rawValues,
        });
      }
    }
    setImporting(false);
    if (successCount > 0) await onImported?.();
    if (serverErrors.length > 0) {
      setParsed((prev) => ({ ...prev, validRows: [], errorRows: [...(prev?.errorRows || []), ...serverErrors] }));
      setStep(1);
      if (successCount > 0) notify.warning(`Đã import ${successCount} đăng ký. Có ${serverErrors.length} dòng lỗi — có thể xuất ra Excel.`);
      else setError(`Không có dòng nào được lưu (${serverErrors.length} dòng lỗi).`);
      return;
    }
    notify.success(`Đã import thành công ${successCount} đăng ký học bổ sung kiến thức.`);
    reset();
    onClose?.();
  };

  const previewCount = parsed?.previewRows?.length || 0;
  const validCount = parsed?.validRows?.length || 0;
  const errorCount = parsed?.errorRows?.length || 0;

  return (
    <ExcelImportWizard
      open={open}
      onClose={handleClose}
      maxWidth="lg"
      title={`IMPORT HỌC BỔ SUNG KIẾN THỨC — NĂM ${year}`}
      activeStep={step}
      onStepChange={setStep}
      canProceedToCheck={previewCount > 0}
      canProceedToConfirm={validCount > 0}
      validCount={validCount}
      errorCount={errorCount}
      onExportErrors={handleExportErrors}
      exportingErrors={exportingErrors}
      onConfirm={handleConfirmImport}
      confirmText={importing ? "Đang import..." : validCount > 0 ? `Xác nhận import (${validCount} dòng)` : "Xác nhận import"}
      busy={parsing}
      saving={importing}
    >
      {step === 0 && (
        <Stack spacing={1.5}>
          <Typography variant="body2" sx={{ color: "var(--text-secondary, #354959)" }}>
            Import danh sách học viên đăng ký/kết quả học bổ sung kiến thức năm <strong>{year}</strong> theo các cột: <code>Mã HV</code>, <code>Mã học phần</code>, <code>Năm học</code>, <code>Trạng thái</code>, <code>Điểm</code>, <code>Số quyết định</code>, <code>Ngày hoàn thành</code>, <code>Ghi chú</code>.
          </Typography>
          <Stack direction="row" gap={1.25} alignItems="center" flexWrap="wrap">
            <Button variant="outlined" size="small" startIcon={<ArrowDownTrayIcon />} onClick={handleDownloadTemplate} disabled={parsing || importing}>Tải file Excel mẫu</Button>
            <Button variant="contained" size="small" startIcon={<ArrowUpTrayIcon />} onClick={() => fileInputRef.current?.click()} disabled={parsing || importing}
              sx={{ bgcolor: "var(--primary, #00658A)", "&:hover": { bgcolor: "var(--primary-dark, #004D6B)" } }}>
              {fileName ? "Chọn file Excel khác" : "Chọn file Excel (.xlsx)"}
            </Button>
            <input ref={fileInputRef} type="file" accept={`.xlsx,${EXCEL_MIME}`} aria-label="Chọn file Excel học bổ sung" hidden onChange={handleFileChange} />
            {fileName && <Typography variant="caption" sx={{ color: "var(--text-secondary)", fontWeight: 600 }}>Tệp: {fileName} ({previewCount} dòng)</Typography>}
          </Stack>
          {parsing && <Box sx={{ display: "flex", alignItems: "center", gap: 1.5, py: 2 }}><CircularProgress size={20} /><Typography variant="body2">Đang đọc file Excel...</Typography></Box>}
          {error && <Alert severity="error">{error}</Alert>}
          {previewCount > 0 && (
            <TableContainer component={Paper} variant="outlined" sx={{ maxHeight: 320 }}>
              <Table size="small" stickyHeader aria-label="Xem trước học bổ sung từ Excel">
                <TableHead>
                  <TableRow>
                    <TableCell>Dòng</TableCell>
                    <TableCell>Học viên</TableCell>
                    <TableCell>Học phần bổ sung</TableCell>
                    <TableCell>Năm</TableCell>
                    <TableCell>Trạng thái</TableCell>
                    <TableCell align="center">Điểm</TableCell>
                  </TableRow>
                </TableHead>
                <TableBody>
                  {parsed.previewRows.slice(0, 100).map((row) => (
                    <TableRow key={row.rowNumber} hover>
                      <TableCell>{row.rowNumber}</TableCell>
                      <TableCell>{row.learner}</TableCell>
                      <TableCell>{row.subject}</TableCell>
                      <TableCell>{row.academicYear}</TableCell>
                      <TableCell>{row.status}</TableCell>
                      <TableCell align="center">{row.score}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </TableContainer>
          )}
        </Stack>
      )}

      {step === 1 && parsed && (
        <Stack spacing={1.5}>
          {error && <Alert severity="error">{error}</Alert>}
          {errorCount === 0 ? (
            <Alert severity="success">Toàn bộ <strong>{validCount} dòng</strong> đều hợp lệ và sẵn sàng chuyển sang bước Xác nhận.</Alert>
          ) : (
            <Alert severity="warning">Phát hiện <strong>{errorCount} dòng bị lỗi</strong>. Bạn có thể xuất dòng lỗi ra Excel để sửa, hoặc tiếp tục import {validCount} dòng hợp lệ.</Alert>
          )}
          {errorCount > 0 && (
            <TableContainer component={Paper} variant="outlined" sx={{ maxHeight: 280 }}>
              <Table size="small" stickyHeader aria-label="Danh sách dòng học bổ sung bị lỗi">
                <TableHead>
                  <TableRow>
                    <TableCell sx={{ width: 80 }}>Dòng</TableCell>
                    <TableCell sx={{ width: 180 }}>Học viên</TableCell>
                    <TableCell sx={{ width: 180 }}>Học phần</TableCell>
                    <TableCell>Lý do lỗi</TableCell>
                  </TableRow>
                </TableHead>
                <TableBody>
                  {parsed.errorRows.map((err) => (
                    <TableRow key={err.rowNumber} hover>
                      <TableCell>{err.rowNumber}</TableCell>
                      <TableCell>{err.learner}</TableCell>
                      <TableCell>{err.subject}</TableCell>
                      <TableCell sx={{ color: "var(--danger, #B52D2D)", fontWeight: 500 }}>{err.messages.join("; ")}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </TableContainer>
          )}
        </Stack>
      )}

      {step === 2 && parsed && (
        <Stack spacing={1.5}>
          {error && <Alert severity="error">{error}</Alert>}
          <Alert severity="info">Xác nhận tạo <strong>{validCount} đăng ký học bổ sung kiến thức</strong> hợp lệ.</Alert>
          <TableContainer component={Paper} variant="outlined" sx={{ maxHeight: 300 }}>
            <Table size="small" stickyHeader aria-label="Danh sách xác nhận import học bổ sung">
              <TableHead>
                <TableRow>
                  <TableCell>Dòng</TableCell>
                  <TableCell>Học viên</TableCell>
                  <TableCell>Học phần bổ sung</TableCell>
                  <TableCell>Trạng thái</TableCell>
                </TableRow>
              </TableHead>
              <TableBody>
                {parsed.validRows.slice(0, 100).map((row) => (
                  <TableRow key={row.rowNumber} hover>
                    <TableCell>{row.rowNumber}</TableCell>
                    <TableCell>{row.learnerLabel}</TableCell>
                    <TableCell>{row.subjectLabel}</TableCell>
                    <TableCell>{row.statusLabel}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </TableContainer>
        </Stack>
      )}
    </ExcelImportWizard>
  );
}
