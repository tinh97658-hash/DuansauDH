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

const HEADERS = ["Mã số", "Mã chữ", "Tên học phần", "Số tín chỉ", "Nhóm kiến thức", "Bắt buộc", "Bài tập lớn", "Thứ tự"];

const SUBJECT_TYPE_ALIASES = new Map([
  ["kc", "KC"],
  ["kien thuc chung", "KC"],
  ["cs", "CS"],
  ["kien thuc co so", "CS"],
  ["co so nganh", "CS"],
  ["cn", "CN"],
  ["kien thuc nganh", "CN"],
  ["chuyen nganh", "CN"],
  ["tn", "TN"],
  ["luan van", "TN"],
  ["de an", "TN"],
  ["luan van de an", "TN"],
  ["tt", "TT"],
  ["thuc tap", "TT"],
]);

const SUBJECT_TYPE_LABELS = {
  KC: "Kiến thức chung",
  CS: "Kiến thức cơ sở",
  CN: "Kiến thức ngành",
  TN: "Luận văn/Đề án",
  TT: "Thực tập",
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
  if (typeof raw === "object") {
    if (Array.isArray(raw.richText)) return raw.richText.map((p) => p.text || "").join("").trim();
    if (raw.text != null) return String(raw.text).trim();
    if (raw.result != null) return String(raw.result).trim();
  }
  return String(raw).trim();
}

function parseBool(raw, fallback) {
  if (raw == null || cellText(raw) === "") return fallback;
  if (typeof raw === "boolean") return raw;
  if (typeof raw === "number") return raw !== 0;
  const key = norm(cellText(raw));
  if (["1", "true", "x", "co", "yes", "bat buoc"].includes(key)) return true;
  if (["0", "false", "khong", "no", "tu chon"].includes(key)) return false;
  return fallback;
}

const HEADER_MAP = new Map([
  ["ma so", "codeNumber"],
  ["so ma", "codeNumber"],
  ["ma chu", "codeText"],
  ["ma hp", "codeText"],
  ["ma hoc phan", "codeText"],
  ["ten hoc phan", "name"],
  ["ten mon", "name"],
  ["hoc phan", "name"],
  ["so tin chi", "credits"],
  ["tin chi", "credits"],
  ["tc", "credits"],
  ["nhom kien thuc", "subjectType"],
  ["loai hoc phan", "subjectType"],
  ["bat buoc", "isRequired"],
  ["bai tap lon", "majorAssignment"],
  ["btl", "majorAssignment"],
  ["thu tu", "sortOrder"],
]);

async function createTemplate() {
  const mod = await import("exceljs");
  const book = new (mod.default || mod).Workbook();
  const sheet = book.addWorksheet("DanhMucHocPhan", { views: [{ state: "frozen", ySplit: 1 }] });
  sheet.columns = HEADERS.map((header) => ({ header, width: Math.max(15, header.length + 6) }));
  const row = sheet.getRow(1);
  row.font = { bold: true, color: { argb: "FF102333" } };
  row.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFE8F0F7" } };
  sheet.addRow([101, "IT01", "Học máy nâng cao", 3, "Kiến thức ngành", "Có", "Không", 1]);
  return book.xlsx.writeBuffer();
}

async function parseSubjectsExcel(buffer, { majorId, program, existingSubjects = [] }) {
  const mod = await import("exceljs");
  const book = new (mod.default || mod).Workbook();
  try {
    await book.xlsx.load(buffer);
  } catch {
    throw new Error("Không đọc được file Excel. Hãy lưu dưới định dạng .xlsx.");
  }
  const sheet = book.worksheets[0];
  if (!sheet || sheet.rowCount < 2) throw new Error("File Excel không có dữ liệu học phần.");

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
    if (cMap.size >= 2 && [...cMap.values()].includes("name")) {
      headerRowIndex = r;
      colMap = cMap;
      originalCols = oCols;
      break;
    }
  }
  if (headerRowIndex < 0) throw new Error("Không nhận diện được tiêu đề cột. Hãy tải file Excel mẫu.");

  const existingNumbers = new Set(existingSubjects.map((s) => Number(s.codeNumber)).filter(Number.isFinite));
  const existingTexts = new Set(existingSubjects.map((s) => String(s.codeText || "").trim().toUpperCase()).filter(Boolean));
  const seenNumbers = new Set();
  const seenTexts = new Set();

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
    const codeNumberText = cellText(raw.codeNumber);
    const codeNumber = Number(codeNumberText);
    const codeText = cellText(raw.codeText).toUpperCase();
    const name = cellText(raw.name);
    const creditsText = cellText(raw.credits);
    const credits = creditsText === "" ? 3 : Number(creditsText);
    const typeRaw = cellText(raw.subjectType);
    const subjectType = typeRaw ? SUBJECT_TYPE_ALIASES.get(norm(typeRaw)) : "CN";
    const isRequired = parseBool(raw.isRequired, true);
    const majorAssignment = parseBool(raw.majorAssignment, false);
    const sortText = cellText(raw.sortOrder);
    const sortOrder = sortText === "" ? r - headerRowIndex : Number(sortText);

    previewRows.push({
      rowNumber: r,
      codeNumber: codeNumberText || "—",
      codeText: codeText || "—",
      name: name || "(Trống)",
      credits: creditsText || "3",
      subjectType: SUBJECT_TYPE_LABELS[subjectType] || typeRaw || "Kiến thức ngành",
    });

    const messages = [];
    if (!codeNumberText || !Number.isInteger(codeNumber) || codeNumber < 1) {
      messages.push("Mã số phải là số nguyên lớn hơn hoặc bằng 1");
    } else if (existingNumbers.has(codeNumber)) {
      messages.push(`Mã số "${codeNumber}" đã tồn tại trong chuyên ngành`);
    } else if (seenNumbers.has(codeNumber)) {
      messages.push(`Trùng mã số "${codeNumber}" trong file Excel`);
    } else {
      seenNumbers.add(codeNumber);
    }

    if (!codeText) {
      messages.push("Thiếu Mã chữ học phần");
    } else if (existingTexts.has(codeText)) {
      messages.push(`Mã chữ "${codeText}" đã tồn tại trong chuyên ngành`);
    } else if (seenTexts.has(codeText)) {
      messages.push(`Trùng mã chữ "${codeText}" trong file Excel`);
    } else {
      seenTexts.add(codeText);
    }

    if (!name) messages.push("Thiếu Tên học phần");
    if (!Number.isInteger(credits) || credits < 0) messages.push("Số tín chỉ phải là số nguyên không âm");
    if (!subjectType) messages.push(`Nhóm kiến thức "${typeRaw}" không hợp lệ (dùng KC, CS, CN, TN, TT)`);
    if (!Number.isInteger(sortOrder) || sortOrder < 0) messages.push("Thứ tự phải là số nguyên không âm");

    if (messages.length > 0) {
      errorRows.push({ rowNumber: r, codeText: codeText || "—", name: name || "(Trống)", messages, rawValues });
    } else {
      validRows.push({
        rowNumber: r,
        codeNumber,
        codeText,
        name,
        credits,
        subjectTypeLabel: SUBJECT_TYPE_LABELS[subjectType],
        payload: {
          codeNumber,
          codeText,
          name,
          majorId,
          program,
          credits,
          subjectType,
          isRequired,
          majorAssignment,
          sortOrder,
          active: true,
          allowCrossMajor: false,
          sharedMajorIds: [],
          canonicalSubjectId: null,
        },
        rawValues,
      });
    }
  }

  if (!previewRows.length) throw new Error("Không tìm thấy dòng học phần nào trong file Excel.");
  return { originalHeaders, previewRows, validRows, errorRows };
}

export default function SubjectImportDialog({ open, onClose, majorId, majorName, program, existingSubjects = [], onImported }) {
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
      link.download = "Mau_import_hoc_phan.xlsx";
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
      const buffer = await file.arrayBuffer();
      const res = await parseSubjectsExcel(buffer, { majorId, program, existingSubjects });
      setParsed(res);
    } catch (err) {
      setError(err?.message || "Không thể đọc file Excel.");
    } finally {
      setParsing(false);
    }
  };

  const handleExportErrors = async () => {
    if (!parsed?.errorRows?.length || exportingErrors) return;
    setExportingErrors(true);
    try {
      await exportImportErrorsExcel({
        filename: "Dong_loi_hoc_phan.xlsx",
        sheetName: "HocPhanLoi",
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
        await axios.post(`${API_BASE_URL}/plan/subjects`, row.payload, { withCredentials: true });
        successCount += 1;
      } catch (err) {
        const msg = err?.response?.data?.message || err?.message || "Không thể lưu học phần.";
        serverErrors.push({
          rowNumber: row.rowNumber,
          codeText: row.codeText,
          name: row.name,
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
      if (successCount > 0) notify.warning(`Đã import ${successCount} học phần. Có ${serverErrors.length} dòng lỗi — có thể xuất ra Excel.`);
      else setError(`Không có học phần nào được lưu (${serverErrors.length} dòng lỗi).`);
      return;
    }
    notify.success(`Đã import thành công ${successCount} học phần vào chuyên ngành ${majorName || ""}.`);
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
      title={`IMPORT HỌC PHẦN TỪ EXCEL${majorName ? ` — ${majorName}` : ""}`}
      activeStep={step}
      onStepChange={setStep}
      canProceedToCheck={previewCount > 0}
      canProceedToConfirm={validCount > 0}
      validCount={validCount}
      errorCount={errorCount}
      onExportErrors={handleExportErrors}
      exportingErrors={exportingErrors}
      onConfirm={handleConfirmImport}
      confirmText={importing ? "Đang import..." : validCount > 0 ? `Xác nhận import (${validCount} học phần)` : "Xác nhận import"}
      busy={parsing}
      saving={importing}
    >
      {step === 0 && (
        <Stack spacing={1.5}>
          <Typography variant="body2" sx={{ color: "var(--text-secondary, #354959)" }}>
            Import hàng loạt học phần vào chuyên ngành <strong>{majorName || "đang chọn"}</strong> theo các cột: <code>Mã số</code>, <code>Mã chữ</code>, <code>Tên học phần</code>, <code>Số tín chỉ</code>, <code>Nhóm kiến thức</code>, <code>Bắt buộc</code>, <code>Bài tập lớn</code>, <code>Thứ tự</code>.
          </Typography>
          <Stack direction="row" gap={1.25} alignItems="center" flexWrap="wrap">
            <Button variant="outlined" size="small" startIcon={<ArrowDownTrayIcon />} onClick={handleDownloadTemplate} disabled={parsing || importing}>
              Tải file Excel mẫu
            </Button>
            <Button variant="contained" size="small" startIcon={<ArrowUpTrayIcon />} onClick={() => fileInputRef.current?.click()} disabled={parsing || importing}
              sx={{ bgcolor: "var(--primary, #00658A)", "&:hover": { bgcolor: "var(--primary-dark, #004D6B)" } }}>
              {fileName ? "Chọn file Excel khác" : "Chọn file Excel (.xlsx)"}
            </Button>
            <input ref={fileInputRef} type="file" accept={`.xlsx,${EXCEL_MIME}`} aria-label="Chọn file Excel học phần" hidden onChange={handleFileChange} />
            {fileName && <Typography variant="caption" sx={{ color: "var(--text-secondary)", fontWeight: 600 }}>Tệp: {fileName} ({previewCount} dòng)</Typography>}
          </Stack>
          {parsing && <Box sx={{ display: "flex", alignItems: "center", gap: 1.5, py: 2 }}><CircularProgress size={20} /><Typography variant="body2">Đang đọc file Excel...</Typography></Box>}
          {error && <Alert severity="error">{error}</Alert>}
          {previewCount > 0 && (
            <TableContainer component={Paper} variant="outlined" sx={{ maxHeight: 320 }}>
              <Table size="small" stickyHeader aria-label="Xem trước học phần từ Excel">
                <TableHead>
                  <TableRow>
                    <TableCell>Dòng</TableCell>
                    <TableCell>Mã số</TableCell>
                    <TableCell>Mã chữ</TableCell>
                    <TableCell>Tên học phần</TableCell>
                    <TableCell align="center">TC</TableCell>
                    <TableCell>Nhóm kiến thức</TableCell>
                  </TableRow>
                </TableHead>
                <TableBody>
                  {parsed.previewRows.slice(0, 100).map((row) => (
                    <TableRow key={row.rowNumber} hover>
                      <TableCell>{row.rowNumber}</TableCell>
                      <TableCell>{row.codeNumber}</TableCell>
                      <TableCell>{row.codeText}</TableCell>
                      <TableCell>{row.name}</TableCell>
                      <TableCell align="center">{row.credits}</TableCell>
                      <TableCell>{row.subjectType}</TableCell>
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
            <Alert severity="success">Toàn bộ <strong>{validCount} học phần</strong> đều hợp lệ và sẵn sàng chuyển sang bước Xác nhận.</Alert>
          ) : (
            <Alert severity="warning">Phát hiện <strong>{errorCount} dòng bị lỗi</strong>. Bạn có thể xuất dòng lỗi ra Excel để sửa, hoặc tiếp tục import {validCount} học phần hợp lệ.</Alert>
          )}
          {errorCount > 0 && (
            <TableContainer component={Paper} variant="outlined" sx={{ maxHeight: 280 }}>
              <Table size="small" stickyHeader aria-label="Danh sách học phần bị lỗi">
                <TableHead>
                  <TableRow>
                    <TableCell sx={{ width: 80 }}>Dòng</TableCell>
                    <TableCell sx={{ width: 120 }}>Mã chữ</TableCell>
                    <TableCell sx={{ width: 220 }}>Tên học phần</TableCell>
                    <TableCell>Lý do lỗi</TableCell>
                  </TableRow>
                </TableHead>
                <TableBody>
                  {parsed.errorRows.map((err) => (
                    <TableRow key={err.rowNumber} hover>
                      <TableCell>{err.rowNumber}</TableCell>
                      <TableCell>{err.codeText}</TableCell>
                      <TableCell>{err.name}</TableCell>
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
          <Alert severity="info">Xác nhận thêm <strong>{validCount} học phần hợp lệ</strong> vào chuyên ngành <strong>{majorName}</strong>.</Alert>
          <TableContainer component={Paper} variant="outlined" sx={{ maxHeight: 300 }}>
            <Table size="small" stickyHeader aria-label="Danh sách học phần xác nhận import">
              <TableHead>
                <TableRow>
                  <TableCell>Dòng</TableCell>
                  <TableCell>Mã số</TableCell>
                  <TableCell>Mã chữ</TableCell>
                  <TableCell>Tên học phần</TableCell>
                  <TableCell align="center">TC</TableCell>
                  <TableCell>Nhóm kiến thức</TableCell>
                </TableRow>
              </TableHead>
              <TableBody>
                {parsed.validRows.slice(0, 100).map((row) => (
                  <TableRow key={row.rowNumber} hover>
                    <TableCell>{row.rowNumber}</TableCell>
                    <TableCell>{row.codeNumber}</TableCell>
                    <TableCell>{row.codeText}</TableCell>
                    <TableCell>{row.name}</TableCell>
                    <TableCell align="center">{row.credits}</TableCell>
                    <TableCell>{row.subjectTypeLabel}</TableCell>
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
