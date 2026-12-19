import React, { useState } from "react";
import axios from "axios";
import {
  Alert, Button, Paper, Stack, Table, TableBody, TableCell,
  TableContainer, TableHead, TableRow, Typography,
} from "@mui/material";
import ExcelImportWizard from "../../components/ExcelImportWizard";
import { API_BASE_URL } from "../../config/http";
import { notify } from "../../utils/notify";
import { exportImportErrorsExcel } from "../../utils/importErrorExport";
import { inspectSubjectSigningImport } from "./subjectSigningImport";

const fileBytes = file => new Promise((resolve, reject) => {
  const reader = new FileReader();
  reader.onload = () => resolve(reader.result);
  reader.onerror = () => reject(new Error("Không đọc được file Excel."));
  reader.readAsArrayBuffer(file);
});

const failureMessage = failure => {
  const message = failure.response?.data?.message;
  return Array.isArray(message) ? message.join(" ") : message || failure.message || "Không thể nhập điểm từ Excel.";
};

const score = value => (value == null ? "—" : String(value));

export default function GradebookImportDialog({ classGroupId, offeringId, onClose, onSaved }) {
  const [step, setStep] = useState(0);
  const [busy, setBusy] = useState(false);
  const [exportingErrors, setExportingErrors] = useState(false);
  const [error, setError] = useState("");
  const [preview, setPreview] = useState(null);
  const [filename, setFilename] = useState("");

  const chooseFile = async event => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    setPreview(null);
    setError("");
    setStep(0);
    setFilename(file.name);
    setBusy(true);
    try {
      if (!/\.xlsx$/i.test(file.name) || file.size > 5 * 1024 * 1024) {
        throw new Error("Chọn file .xlsx tối đa 5 MB được xuất từ hệ thống.");
      }
      const bytes = await fileBytes(file);
      const roster = [];
      let revision;
      for (let page = 1; ; page++) {
        const { data } = await axios.get(`${API_BASE_URL}/masters/exam-lists`, {
          params: {
            classGroupId, courseOfferingId: offeringId, rosterScope: "offering", mode: "all", search: "", page, pageSize: 15,
          },
        });
        if (!data.componentImportAllowed) {
          throw new Error("Chỉ nhập Excel sau khi hoàn thành giảng dạy và trước khi tạo lịch thi, khi bảng điểm còn được phép sửa.");
        }
        if (data.page !== page || (revision !== undefined && data.revision !== revision)) {
          throw new Error("Bảng điểm đã thay đổi trong lúc đọc file. Hãy chọn lại file để kiểm tra.");
        }
        if (data.total > 1000) throw new Error("Mỗi lần import hỗ trợ tối đa 1000 học viên.");
        revision = data.revision;
        roster.push(...data.rows);
        if (page * 15 >= data.total) break;
      }
      const inspected = await inspectSubjectSigningImport(bytes, offeringId, roster);
      setPreview({ revision, ...inspected });
    } catch (failure) {
      setError(failureMessage(failure));
    } finally {
      setBusy(false);
    }
  };

  const handleExportErrors = async () => {
    if (!preview?.errorRows?.length || exportingErrors) return;
    setExportingErrors(true);
    try {
      await exportImportErrorsExcel({
        filename: "Dong_loi_bang_diem.xlsx",
        sheetName: "DiemLoi",
        headers: preview.headers || [],
        errorRows: preview.errorRows,
      });
      notify.success(`Đã xuất ${preview.errorRows.length} dòng lỗi ra file Excel.`);
    } catch (failure) {
      notify.error(failure?.message || "Không thể xuất file dòng lỗi.");
    } finally {
      setExportingErrors(false);
    }
  };

  const confirm = async () => {
    if (step !== 2 || !preview?.validRows?.length || busy) return;
    setBusy(true);
    setError("");
    try {
      const { data } = await axios.post(`${API_BASE_URL}/masters/exam-lists/import-components`, {
        classGroupId,
        courseOfferingId: offeringId,
        rosterScope: "offering",
        revision: preview.revision,
        rows: preview.validRows.map(({ participantId, testScore, assignmentScore }) => ({
          participantId,
          ...(testScore !== undefined ? { testScore } : {}),
          ...(assignmentScore !== undefined ? { assignmentScore } : {}),
        })),
      });
      onSaved(data, preview.validRows.length);
    } catch (failure) {
      setError(failureMessage(failure));
      if ([400, 403, 409].includes(failure.response?.status)) {
        setPreview(null);
        setStep(0);
      }
    } finally {
      setBusy(false);
    }
  };

  const previewCount = preview?.previewRows?.length || 0;
  const validCount = preview?.validRows?.length || 0;
  const errorCount = preview?.errorRows?.length || 0;
  const skippedCount = preview?.skippedCount || 0;

  return (
    <ExcelImportWizard
      open
      onClose={onClose}
      maxWidth="md"
      title="Nhập điểm từ Excel"
      activeStep={step}
      onStepChange={setStep}
      canProceedToCheck={previewCount > 0}
      canProceedToConfirm={validCount > 0}
      validCount={validCount}
      errorCount={errorCount}
      skippedCount={skippedCount}
      onExportErrors={handleExportErrors}
      exportingErrors={exportingErrors}
      onConfirm={confirm}
      confirmText="Xác nhận cập nhật điểm"
      busy={busy}
      saving={busy && step === 2}
    >
        {step === 0 && (
          <Stack spacing={1.5}>
            <Typography>
              Chọn phiếu Excel đã giao cho giảng viên. Chỉ nhập Điểm KT và Điểm TL/BTL; ô trống giữ nguyên điểm hiện có. Chỉ được nhập trước khi tạo lịch thi.
            </Typography>
            <Button component="label" variant="outlined" disabled={busy} sx={{ alignSelf: "flex-start" }}>
              Chọn file Excel
              <input type="file" accept=".xlsx" aria-label="Chọn file điểm Excel" hidden disabled={busy} onChange={chooseFile} />
            </Button>
            {filename && <Typography variant="body2">{filename}</Typography>}
            {busy && <Typography role="status">Đang xử lý...</Typography>}
            {error && <Alert severity="error">{error}</Alert>}
            {previewCount > 0 && (
              <TableContainer component={Paper} variant="outlined" sx={{ maxHeight: 320 }}>
                <Table size="small" stickyHeader aria-label="Xem trước điểm đọc từ Excel">
                  <TableHead>
                    <TableRow>
                      <TableCell>Dòng</TableCell>
                      <TableCell>Mã HV</TableCell>
                      <TableCell>Họ tên</TableCell>
                      <TableCell>Điểm KT (file)</TableCell>
                      <TableCell>Điểm TL/BTL (file)</TableCell>
                    </TableRow>
                  </TableHead>
                  <TableBody>
                    {preview.previewRows.map(row => (
                      <TableRow key={row.rowNumber} hover>
                        <TableCell>{row.rowNumber}</TableCell>
                        <TableCell>{row.code}</TableCell>
                        <TableCell>{row.fullName}</TableCell>
                        <TableCell>{row.rawTest}</TableCell>
                        <TableCell>{row.rawAssign}</TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </TableContainer>
            )}
          </Stack>
        )}

        {step === 1 && preview && (
          <Stack spacing={1.5}>
            {errorCount === 0 ? (
              <Alert severity="success">
                Kiểm tra hợp lệ thành công: có <strong>{validCount} học viên</strong> thay đổi điểm sẵn sàng cập nhật.
              </Alert>
            ) : (
              <Alert severity="warning">
                Phát hiện <strong>{errorCount} dòng bị lỗi</strong>. Bạn có thể bấm <strong>Xuất {errorCount} dòng lỗi ra Excel</strong> để sửa lại, hoặc tiếp tục cập nhật {validCount} dòng hợp lệ.
              </Alert>
            )}
            {errorCount > 0 && (
              <TableContainer component={Paper} variant="outlined" sx={{ maxHeight: 280 }}>
                <Table size="small" stickyHeader aria-label="Danh sách dòng điểm bị lỗi">
                  <TableHead>
                    <TableRow>
                      <TableCell sx={{ width: 70 }}>Dòng</TableCell>
                      <TableCell sx={{ width: 110 }}>Mã HV</TableCell>
                      <TableCell sx={{ width: 170 }}>Họ tên</TableCell>
                      <TableCell>Lý do lỗi</TableCell>
                    </TableRow>
                  </TableHead>
                  <TableBody>
                    {preview.errorRows.map(err => (
                      <TableRow key={err.rowNumber} hover>
                        <TableCell>{err.rowNumber}</TableCell>
                        <TableCell>{err.code}</TableCell>
                        <TableCell>{err.fullName}</TableCell>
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

        {step === 2 && preview && (
          <Stack spacing={1.5}>
            {error && <Alert severity="error">{error}</Alert>}
            <Alert severity="info">
              Có <strong>{validCount} học viên</strong> thay đổi điểm. Kiểm tra lần cuối trước khi xác nhận lưu.
            </Alert>
            <TableContainer component={Paper} variant="outlined" sx={{ maxHeight: 340 }}>
              <Table size="small" stickyHeader aria-label="Xem trước điểm nhập từ Excel">
                <TableHead>
                  <TableRow>
                    {["Mã HV", "Họ tên", "Điểm KT: hiện tại → nhập", "Điểm TL/BTL: hiện tại → nhập"].map(label => (
                      <TableCell key={label}>{label}</TableCell>
                    ))}
                  </TableRow>
                </TableHead>
                <TableBody>
                  {preview.validRows.map(row => (
                    <TableRow key={row.participantId} hover>
                      <TableCell>{row.code}</TableCell>
                      <TableCell>{row.fullName}</TableCell>
                      <TableCell>{score(row.oldTestScore)} → {row.testScore === undefined ? "Giữ nguyên" : score(row.testScore)}</TableCell>
                      <TableCell>{score(row.oldAssignmentScore)} → {row.assignmentScore === undefined ? "Giữ nguyên" : score(row.assignmentScore)}</TableCell>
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
