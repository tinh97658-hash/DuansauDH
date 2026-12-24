import React, { useEffect, useRef, useState } from "react";
import axios from "axios";
import {
  Alert, Box, Button, CircularProgress, Paper, Stack,
  Table, TableBody, TableCell, TableContainer, TableHead, TableRow, Typography,
} from "@mui/material";
import { ArrowDownTrayIcon, ArrowUpTrayIcon } from "../../components/AppIcons";
import ExcelImportWizard from "../../components/ExcelImportWizard";
import IntakeRoundSelect from "../../components/IntakeRoundSelect";
import { API_BASE_URL } from "../../config/http";
import { notify } from "../../utils/notify";
import { exportImportErrorsExcel } from "../../utils/importErrorExport";
import {
  createAdmissionImportTemplate,
  EXCEL_MIME,
  parseAdmissionImportExcel,
  readAdmissionImportFile,
} from "./admissionRecordImportExcel";

export default function AdmissionRecordImportDialog({
  open,
  onClose,
  majors = [],
  profileTypes = [],
  defaultYear = "",
  defaultIntakeRound = "",
  onImported,
}) {
  const fileInputRef = useRef(null);
  const [step, setStep] = useState(0);
  const [fileName, setFileName] = useState("");
  const [parsing, setParsing] = useState(false);
  const [importing, setImporting] = useState(false);
  const [exportingErrors, setExportingErrors] = useState(false);
  const [parseError, setParseError] = useState("");
  const [parsed, setParsed] = useState(null);
  const initialRound = defaultIntakeRound && defaultIntakeRound !== "unassigned" ? String(defaultIntakeRound) : "";
  const [selectedRound, setSelectedRound] = useState(initialRound);

  useEffect(() => {
    if (open) {
      setSelectedRound(defaultIntakeRound && defaultIntakeRound !== "unassigned" ? String(defaultIntakeRound) : "");
    }
  }, [open, defaultIntakeRound]);

  const reset = () => {
    setStep(0);
    setFileName("");
    setParseError("");
    setParsed(null);
  };

  const handleClose = () => {
    if (importing || parsing) return;
    reset();
    onClose?.();
  };

  const handleDownloadTemplate = async () => {
    try {
      const buffer = await createAdmissionImportTemplate();
      const url = URL.createObjectURL(new Blob([buffer], { type: EXCEL_MIME }));
      const link = document.createElement("a");
      link.href = url;
      link.download = "Mau_import_ho_so_tuyen_sinh.xlsx";
      document.body.appendChild(link);
      link.click();
      link.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (err) {
      notify.error(err?.message || "Không thể tạo file Excel mẫu.");
    }
  };

  const handleFileChange = async (event) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    setParsing(true);
    setParseError("");
    setParsed(null);
    setStep(0);
    setFileName(file.name);
    try {
      const buffer = await readAdmissionImportFile(file);
      const roundValue = selectedRound && selectedRound !== "unassigned" ? Number(selectedRound) : null;
      const result = await parseAdmissionImportExcel(buffer, {
        majors,
        profileTypes,
        defaultYear,
        defaultIntakeRound: Number.isFinite(roundValue) ? roundValue : null,
      });
      setParsed(result);
    } catch (err) {
      setParseError(err?.message || "Không thể đọc file Excel.");
    } finally {
      setParsing(false);
    }
  };

  const handleExportErrors = async () => {
    if (!parsed?.errors?.length || exportingErrors) return;
    setExportingErrors(true);
    try {
      await exportImportErrorsExcel({
        filename: "Dong_loi_ho_so_tuyen_sinh.xlsx",
        sheetName: "HoSoLoi",
        headers: parsed.originalHeaders || [],
        errorRows: parsed.errors,
      });
      notify.success(`Đã xuất ${parsed.errors.length} dòng lỗi ra file Excel.`);
    } catch (err) {
      notify.error(err?.message || "Không thể xuất file dòng lỗi.");
    } finally {
      setExportingErrors(false);
    }
  };

  const handleConfirmImport = async () => {
    const roundNumber = Number(selectedRound);
    if (step !== 2 || !parsed?.rows?.length || importing || !Number.isInteger(roundNumber) || roundNumber < 1) return;
    setImporting(true);
    setParseError("");
    try {
      const rowsWithRound = parsed.rows.map((row) => ({ ...row, intakeRound: row.intakeRound ?? roundNumber }));
      const { data } = await axios.post(
        `${API_BASE_URL}/plan/admission-records/bulk-import`,
        { rows: rowsWithRound },
        { withCredentials: true },
      );
      const count = data?.importedCount ?? rowsWithRound.length;
      notify.success(`Đã import thành công ${count} hồ sơ tuyển sinh (Đợt ${roundNumber}).`);
      reset();
      onClose?.();
      await onImported?.();
    } catch (err) {
      const msg = err?.response?.data?.message || err?.message || "Không thể import hồ sơ tuyển sinh.";
      setParseError(Array.isArray(msg) ? msg.join("; ") : String(msg));
    } finally {
      setImporting(false);
    }
  };

  const previewCount = parsed?.previewRows?.length || 0;
  const validCount = parsed?.rows?.length || 0;
  const errorCount = parsed?.errors?.length || 0;
  const hasRound = Number.isInteger(Number(selectedRound)) && Number(selectedRound) >= 1;

  return (
    <ExcelImportWizard
      open={open}
      onClose={handleClose}
      maxWidth="lg"
      title="IMPORT HỒ SƠ TUYỂN SINH TỪ EXCEL"
      activeStep={step}
      onStepChange={setStep}
      canProceedToCheck={previewCount > 0 && hasRound}
      canProceedToConfirm={validCount > 0 && hasRound}
      validCount={validCount}
      errorCount={errorCount}
      onExportErrors={handleExportErrors}
      exportingErrors={exportingErrors}
      onConfirm={handleConfirmImport}
      confirmText={importing ? "Đang import..." : validCount > 0 ? `Xác nhận import (${validCount} hồ sơ)` : "Xác nhận import"}
      busy={parsing}
      saving={importing}
    >
        {step === 0 && (
          <Stack spacing={1.5}>
            <Typography variant="body2" sx={{ color: "var(--text-secondary, #354959)" }}>
              Chọn file <strong>.xlsx</strong> theo bộ cột chuẩn (<code>TenNganhHoc</code>, <code>Mã HV</code>, <code>Họ đệm</code>, <code>Tên</code>, <code>Ngày sinh</code>, <code>CMND</code>, thông tin liên hệ, giấy tờ, bằng cấp...). Hệ thống sẽ hiển thị bản xem trước dữ liệu đọc được trước khi kiểm tra hợp lệ.
            </Typography>
            <Stack direction="row" gap={1.5} alignItems="flex-end" flexWrap="wrap">
              <IntakeRoundSelect
                required
                year={defaultYear}
                value={selectedRound}
                onChange={setSelectedRound}
                label="Đợt tuyển sinh áp dụng *"
                disabled={importing || parsing}
                sx={{ minWidth: 200 }}
              />
              <Button variant="outlined" size="small" startIcon={<ArrowDownTrayIcon />} onClick={handleDownloadTemplate} disabled={importing || parsing} sx={{ height: 38 }}>
                Tải file Excel mẫu
              </Button>
              <Button
                variant="contained"
                size="small"
                startIcon={<ArrowUpTrayIcon />}
                onClick={() => fileInputRef.current?.click()}
                disabled={importing || parsing}
                sx={{ height: 38, bgcolor: "var(--primary, #00658A)", "&:hover": { bgcolor: "var(--primary-dark, #004D6B)" } }}
              >
                {fileName ? "Chọn file Excel khác" : "Chọn file Excel (.xlsx)"}
              </Button>
              <input
                ref={fileInputRef}
                type="file"
                accept={`.xlsx,${EXCEL_MIME}`}
                aria-label="Chọn file Excel hồ sơ tuyển sinh"
                hidden
                onChange={handleFileChange}
              />
              {fileName && (
                <Typography variant="caption" sx={{ color: "var(--text-secondary, #354959)", fontWeight: 600 }}>
                  Tệp: {fileName} ({previewCount} dòng đọc được)
                </Typography>
              )}
            </Stack>
            {previewCount > 0 && !hasRound && (
              <Alert severity="warning">
                Vui lòng chọn <strong>Đợt tuyển sinh áp dụng</strong> trước khi chuyển sang bước kiểm tra và import.
              </Alert>
            )}

            {parsing && (
              <Box sx={{ display: "flex", alignItems: "center", gap: 1.5, py: 2 }}>
                <CircularProgress size={20} />
                <Typography variant="body2">Đang đọc file Excel...</Typography>
              </Box>
            )}
            {parseError && <Alert severity="error">{parseError}</Alert>}

            {previewCount > 0 && (
              <TableContainer component={Paper} variant="outlined" sx={{ maxHeight: 320 }}>
                <Table size="small" stickyHeader aria-label="Xem trước dữ liệu đọc từ Excel">
                  <TableHead>
                    <TableRow>
                      <TableCell>Dòng</TableCell>
                      <TableCell>Mã HV</TableCell>
                      <TableCell>Họ và tên</TableCell>
                      <TableCell>Ngày sinh</TableCell>
                      <TableCell>Giới tính</TableCell>
                      <TableCell>Chuyên ngành</TableCell>
                      <TableCell>Năm</TableCell>
                      <TableCell>Điện thoại</TableCell>
                      <TableCell>Email</TableCell>
                    </TableRow>
                  </TableHead>
                  <TableBody>
                    {parsed.previewRows.slice(0, 100).map((row) => (
                      <TableRow key={row.rowNumber} hover>
                        <TableCell>{row.rowNumber}</TableCell>
                        <TableCell>{row.code}</TableCell>
                        <TableCell>{row.fullName}</TableCell>
                        <TableCell>{row.dob}</TableCell>
                        <TableCell>{row.gender}</TableCell>
                        <TableCell>{row.majorName}</TableCell>
                        <TableCell>{row.academicYear}</TableCell>
                        <TableCell>{row.phone}</TableCell>
                        <TableCell>{row.email}</TableCell>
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
            {errorCount === 0 ? (
              <Alert severity="success">
                Toàn bộ <strong>{validCount} hồ sơ</strong> đều hợp lệ và sẵn sàng để chuyển sang bước Xác nhận.
              </Alert>
            ) : (
              <Alert severity="warning">
                Phát hiện <strong>{errorCount} dòng bị lỗi</strong> (sẽ bị bỏ qua nếu tiếp tục import {validCount} dòng hợp lệ). Bạn có thể bấm <strong>Xuất {errorCount} dòng lỗi ra Excel</strong> ở góc trên để sửa lại và import bổ sung.
              </Alert>
            )}

            {errorCount > 0 && (
              <TableContainer component={Paper} variant="outlined" sx={{ maxHeight: 280 }}>
                <Table size="small" stickyHeader aria-label="Danh sách dòng bị lỗi">
                  <TableHead>
                    <TableRow>
                      <TableCell sx={{ width: 80 }}>Dòng</TableCell>
                      <TableCell sx={{ width: 200 }}>Họ tên</TableCell>
                      <TableCell sx={{ width: 200 }}>Chuyên ngành</TableCell>
                      <TableCell>Lý do lỗi</TableCell>
                    </TableRow>
                  </TableHead>
                  <TableBody>
                    {parsed.errors.map((err) => (
                      <TableRow key={err.rowNumber} hover>
                        <TableCell>{err.rowNumber}</TableCell>
                        <TableCell>{err.fullName}</TableCell>
                        <TableCell>{err.majorName}</TableCell>
                        <TableCell sx={{ color: "var(--danger, #B52D2D)", fontWeight: 500 }}>
                          {err.messages.join("; ")}
                        </TableCell>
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
            {parseError && <Alert severity="error">{parseError}</Alert>}
            <Alert severity="info">
              Xác nhận ghi <strong>{validCount} hồ sơ hợp lệ</strong> vào hệ thống — <strong>Đợt {selectedRound}</strong>
              {defaultYear ? ` (Năm ${defaultYear})` : ""}
              {errorCount > 0 ? ` (${errorCount} dòng lỗi đã được loại trừ — có thể xuất ra Excel để sửa sau)` : ""}.
            </Alert>
            <TableContainer component={Paper} variant="outlined" sx={{ maxHeight: 300 }}>
              <Table size="small" stickyHeader aria-label="Danh sách hồ sơ xác nhận import">
                <TableHead>
                  <TableRow>
                    <TableCell>Dòng</TableCell>
                    <TableCell>Mã HV</TableCell>
                    <TableCell>Họ và tên</TableCell>
                    <TableCell>Ngày sinh</TableCell>
                    <TableCell>Chuyên ngành</TableCell>
                    <TableCell>Năm</TableCell>
                    <TableCell>Trạng thái học</TableCell>
                  </TableRow>
                </TableHead>
                <TableBody>
                  {parsed.rows.slice(0, 100).map((row) => (
                    <TableRow key={row.rowNumber} hover>
                      <TableCell>{row.rowNumber}</TableCell>
                      <TableCell>{row.code || "—"}</TableCell>
                      <TableCell>{row.fullName}</TableCell>
                      <TableCell>{row.dob || "—"}</TableCell>
                      <TableCell>{row.majorName}</TableCell>
                      <TableCell>{row.academicYear || "—"}</TableCell>
                      <TableCell>{row.studyStatus || "Nộp hồ sơ đầu vào"}</TableCell>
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
