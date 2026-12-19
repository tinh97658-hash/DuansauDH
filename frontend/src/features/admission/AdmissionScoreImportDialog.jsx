import React, { useRef, useState } from "react";
import {
  Alert, Box, Button, CircularProgress, Paper, Stack,
  Table, TableBody, TableCell, TableContainer, TableHead, TableRow, Typography,
} from "@mui/material";
import { ArrowUpTrayIcon } from "../../components/AppIcons";
import ExcelImportWizard from "../../components/ExcelImportWizard";
import { notify } from "../../utils/notify";
import { exportImportErrorsExcel } from "../../utils/importErrorExport";
import { EXCEL_MIME, inspectScoreExcel, readExcelFile } from "./admissionExcel";

export default function AdmissionScoreImportDialog({ open, round, records = [], onClose, onConfirmSave }) {
  const fileInputRef = useRef(null);
  const [step, setStep] = useState(0);
  const [fileName, setFileName] = useState("");
  const [parsing, setParsing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [exportingErrors, setExportingErrors] = useState(false);
  const [error, setError] = useState("");
  const [result, setResult] = useState(null);

  const reset = () => {
    setStep(0);
    setFileName("");
    setError("");
    setResult(null);
  };

  const handleClose = () => {
    if (parsing || saving) return;
    reset();
    onClose?.();
  };

  const handleFileChange = async (event) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    setParsing(true);
    setError("");
    setResult(null);
    setStep(0);
    setFileName(file.name);
    try {
      const buffer = await readExcelFile(file);
      const inspected = await inspectScoreExcel(buffer, round.id, records);
      setResult(inspected);
    } catch (err) {
      setError(err?.message || "Không thể đọc file Excel điểm xét tuyển.");
    } finally {
      setParsing(false);
    }
  };

  const handleExportErrors = async () => {
    if (!result?.errorRows?.length || exportingErrors) return;
    setExportingErrors(true);
    try {
      await exportImportErrorsExcel({
        filename: `Dong_loi_diem_xet_tuyen_${round.id}.xlsx`,
        sheetName: "DiemLoi",
        headers: result.headers || [],
        errorRows: result.errorRows,
      });
      notify.success(`Đã xuất ${result.errorRows.length} dòng lỗi ra file Excel.`);
    } catch (err) {
      notify.error(err?.message || "Không thể xuất file dòng lỗi.");
    } finally {
      setExportingErrors(false);
    }
  };

  const handleConfirm = async () => {
    if (step !== 2 || !result?.validRows?.length || saving) return;
    setSaving(true);
    setError("");
    try {
      const payloadRows = result.validRows.map(({ admissionRecordId, version, score }) => ({
        admissionRecordId,
        version,
        score,
      }));
      await onConfirmSave(payloadRows, result.skippedCount || 0);
      reset();
      onClose?.();
    } catch (err) {
      const msg = err?.response?.data?.message || err?.message || "Không thể lưu điểm xét tuyển.";
      setError(Array.isArray(msg) ? msg.join("; ") : String(msg));
    } finally {
      setSaving(false);
    }
  };

  const previewCount = result?.previewRows?.length || 0;
  const validCount = result?.validRows?.length || 0;
  const errorCount = result?.errorRows?.length || 0;
  const skippedCount = result?.skippedCount || 0;

  return (
    <ExcelImportWizard
      open={open}
      onClose={handleClose}
      maxWidth="lg"
      title="IMPORT ĐIỂM XÉT TUYỂN TỪ EXCEL"
      activeStep={step}
      onStepChange={setStep}
      canProceedToCheck={previewCount > 0}
      canProceedToConfirm={validCount > 0}
      validCount={validCount}
      errorCount={errorCount}
      skippedCount={skippedCount}
      onExportErrors={handleExportErrors}
      exportingErrors={exportingErrors}
      onConfirm={handleConfirm}
      confirmText={saving ? "Đang lưu..." : validCount > 0 ? `Xác nhận lưu (${validCount} hồ sơ)` : "Xác nhận lưu"}
      busy={parsing}
      saving={saving}
    >
        {step === 0 && (
          <Stack spacing={1.5}>
            <Typography variant="body2" sx={{ color: "var(--text-secondary, #354959)" }}>
              Chọn file Excel mẫu (<strong>.xlsx</strong>) đã điền cột <strong>Tổng điểm (0–20)</strong> của đợt <strong>{round?.name}</strong>.
            </Typography>
            <Stack direction="row" gap={1.25} alignItems="center" flexWrap="wrap">
              <Button
                variant="contained"
                size="small"
                startIcon={<ArrowUpTrayIcon />}
                onClick={() => fileInputRef.current?.click()}
                disabled={parsing || saving}
                sx={{ bgcolor: "var(--primary, #00658A)", "&:hover": { bgcolor: "var(--primary-dark, #004D6B)" } }}
              >
                {fileName ? "Chọn file Excel khác" : "Chọn file Excel (.xlsx)"}
              </Button>
              <input
                ref={fileInputRef}
                type="file"
                accept={`.xlsx,${EXCEL_MIME}`}
                aria-label="Chọn file Excel nhập điểm"
                hidden
                onChange={handleFileChange}
              />
              {fileName && (
                <Typography variant="caption" sx={{ color: "var(--text-secondary, #354959)", fontWeight: 600 }}>
                  Tệp: {fileName} ({previewCount} dòng có điểm)
                </Typography>
              )}
            </Stack>

            {parsing && (
              <Box sx={{ display: "flex", alignItems: "center", gap: 1.5, py: 2 }}>
                <CircularProgress size={20} />
                <Typography variant="body2">Đang đọc file Excel...</Typography>
              </Box>
            )}
            {error && <Alert severity="error">{error}</Alert>}

            {previewCount > 0 && (
              <TableContainer component={Paper} variant="outlined" sx={{ maxHeight: 320 }}>
                <Table size="small" stickyHeader aria-label="Xem trước điểm đọc từ Excel">
                  <TableHead>
                    <TableRow>
                      <TableCell>Dòng</TableCell>
                      <TableCell>Mã hồ sơ</TableCell>
                      <TableCell>Họ tên</TableCell>
                      <TableCell>Chuyên ngành</TableCell>
                      <TableCell align="center">Điểm hiện tại</TableCell>
                      <TableCell align="center">Điểm trong file</TableCell>
                    </TableRow>
                  </TableHead>
                  <TableBody>
                    {result.previewRows.slice(0, 100).map((row) => (
                      <TableRow key={row.rowNumber} hover>
                        <TableCell>{row.rowNumber}</TableCell>
                        <TableCell>{row.code}</TableCell>
                        <TableCell>{row.fullName}</TableCell>
                        <TableCell>{row.majorName}</TableCell>
                        <TableCell align="center">{row.currentScore ?? "—"}</TableCell>
                        <TableCell align="center">{row.rawScore}</TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </TableContainer>
            )}
          </Stack>
        )}

        {step === 1 && result && (
          <Stack spacing={1.5}>
            {errorCount === 0 ? (
              <Alert severity="success">
                Toàn bộ <strong>{validCount} dòng điểm</strong> đều hợp lệ và sẵn sàng chuyển sang bước Xác nhận.
              </Alert>
            ) : (
              <Alert severity="warning">
                Phát hiện <strong>{errorCount} dòng bị lỗi</strong>. Bạn có thể bấm <strong>Xuất {errorCount} dòng lỗi ra Excel</strong> để sửa lại, hoặc tiếp tục lưu {validCount} dòng hợp lệ.
              </Alert>
            )}

            {errorCount > 0 && (
              <TableContainer component={Paper} variant="outlined" sx={{ maxHeight: 280 }}>
                <Table size="small" stickyHeader aria-label="Danh sách dòng điểm bị lỗi">
                  <TableHead>
                    <TableRow>
                      <TableCell sx={{ width: 80 }}>Dòng</TableCell>
                      <TableCell sx={{ width: 130 }}>Mã hồ sơ</TableCell>
                      <TableCell sx={{ width: 180 }}>Họ tên</TableCell>
                      <TableCell sx={{ width: 110 }} align="center">Điểm nhập</TableCell>
                      <TableCell>Lý do lỗi</TableCell>
                    </TableRow>
                  </TableHead>
                  <TableBody>
                    {result.errorRows.map((err) => (
                      <TableRow key={err.rowNumber} hover>
                        <TableCell>{err.rowNumber}</TableCell>
                        <TableCell>{err.code}</TableCell>
                        <TableCell>{err.fullName}</TableCell>
                        <TableCell align="center">{err.rawScore}</TableCell>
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

        {step === 2 && result && (
          <Stack spacing={1.5}>
            {error && <Alert severity="error">{error}</Alert>}
            <Alert severity="info">
              Xác nhận lưu điểm cho <strong>{validCount} hồ sơ hợp lệ</strong>
              {errorCount > 0 ? ` (${errorCount} dòng lỗi đã được loại trừ)` : ""}. Sau khi lưu, bấm <strong>Xét tuyển</strong> để cập nhật kết quả.
            </Alert>
            <TableContainer component={Paper} variant="outlined" sx={{ maxHeight: 300 }}>
              <Table size="small" stickyHeader aria-label="Danh sách điểm xác nhận lưu">
                <TableHead>
                  <TableRow>
                    <TableCell>Dòng</TableCell>
                    <TableCell>Mã hồ sơ</TableCell>
                    <TableCell>Họ tên</TableCell>
                    <TableCell>Chuyên ngành</TableCell>
                    <TableCell align="center">Điểm hiện tại → Mới</TableCell>
                  </TableRow>
                </TableHead>
                <TableBody>
                  {result.validRows.slice(0, 100).map((row) => (
                    <TableRow key={row.rowNumber} hover>
                      <TableCell>{row.rowNumber}</TableCell>
                      <TableCell>{row.code}</TableCell>
                      <TableCell>{row.fullName}</TableCell>
                      <TableCell>{row.majorName}</TableCell>
                      <TableCell align="center">{row.currentScore ?? "—"} → <strong>{row.score}</strong></TableCell>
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
