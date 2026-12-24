import React, { useMemo, useRef, useState } from "react";
import axios from "axios";
import {
  Alert, Box, Button, CircularProgress, Paper, Stack,
  Table, TableBody, TableCell, TableContainer, TableHead, TableRow, Typography,
} from "@mui/material";
import { ArrowDownTrayIcon, ArrowUpTrayIcon } from "./AppIcons";
import ExcelImportWizard from "./ExcelImportWizard";
import { API_BASE_URL } from "../config/http";
import { notify } from "../utils/notify";
import { exportImportErrorsExcel } from "../utils/importErrorExport";
import {
  buildCatalogImportSchema,
  createCatalogImportTemplate,
  EXCEL_MIME,
  parseCatalogImportExcel,
  readCatalogImportFile,
} from "../utils/catalogImportExcel";

export default function CatalogImportDialog({
  open,
  onClose,
  title,
  itemName,
  apiBase,
  bulkImportEndpoint = null,
  bulkImportBatchSize = 300,
  showCode = true,
  codeLabel = "Mã",
  nameLabel = "Tên",
  splitPersonName = false,
  activeField = "active",
  parent = null,
  parentOptions = [],
  fields = [],
  fieldOptions = {},
  sortable = false,
  existingRows = [],
  validate = null,
  onImported,
}) {
  const fileInputRef = useRef(null);
  const [step, setStep] = useState(0);
  const [fileName, setFileName] = useState("");
  const [parsing, setParsing] = useState(false);
  const [importing, setImporting] = useState(false);
  const [importProgress, setImportProgress] = useState(null);
  const [exportingErrors, setExportingErrors] = useState(false);
  const [error, setError] = useState("");
  const [parsed, setParsed] = useState(null);

  const schema = useMemo(
    () => buildCatalogImportSchema({ showCode, codeLabel, nameLabel, splitPersonName, parent, fields, sortable }),
    [showCode, codeLabel, nameLabel, splitPersonName, parent, fields, sortable],
  );

  const extraPreviewCols = useMemo(
    () => schema.filter((c) => !["code", "name", "lastName", "firstName"].includes(c.key)).slice(0, 4),
    [schema],
  );

  const reset = () => {
    setStep(0);
    setFileName("");
    setImportProgress(null);
    setError("");
    setParsed(null);
  };

  const handleClose = () => {
    if (parsing || importing) return;
    reset();
    onClose?.();
  };

  const handleDownloadTemplate = async () => {
    try {
      const buffer = await createCatalogImportTemplate(schema, title || "DanhMuc");
      const url = URL.createObjectURL(new Blob([buffer], { type: EXCEL_MIME }));
      const link = document.createElement("a");
      link.href = url;
      link.download = `Mau_import_${(title || "danh_muc").toLowerCase().replace(/\s+/g, "_")}.xlsx`;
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
    setError("");
    setParsed(null);
    setStep(0);
    setFileName(file.name);
    try {
      const buffer = await readCatalogImportFile(file);
      const res = await parseCatalogImportExcel(buffer, {
        schema,
        showCode,
        splitPersonName,
        activeField,
        parent,
        parentOptions,
        fieldOptions,
        existingRows,
        validate,
      });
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
        filename: `Dong_loi_${(title || "danh_muc").toLowerCase().replace(/\s+/g, "_")}.xlsx`,
        sheetName: "DongLoi",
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
    setImporting(true);
    setError("");
    const totalRows = parsed.validRows.length;
    setImportProgress({ done: 0, total: totalRows });
    let successCount = 0;
    const serverErrors = [];

    if (bulkImportEndpoint) {
      const batchSize = Math.max(1, Math.min(500, Number(bulkImportBatchSize) || 300));
      for (let offset = 0; offset < totalRows; offset += batchSize) {
        const chunk = parsed.validRows.slice(offset, offset + batchSize);
        try {
          const { data } = await axios.post(
            `${API_BASE_URL}${bulkImportEndpoint}`,
            { items: chunk.map((row) => row.payload) },
            { withCredentials: true },
          );
          successCount += Number(data?.created || 0);
          for (const errItem of data?.errors || []) {
            const failedRow = chunk[errItem.index];
            if (!failedRow) continue;
            serverErrors.push({
              rowNumber: failedRow.rowNumber,
              code: failedRow.code,
              name: failedRow.name,
              messages: [String(errItem.message || `Không thể lưu ${itemName}.`)],
              rawValues: failedRow.rawValues,
            });
          }
        } catch (err) {
          const msg = err?.response?.data?.message || err?.message || `Không thể lưu ${itemName}.`;
          const text = Array.isArray(msg) ? msg.join("; ") : String(msg);
          for (const row of chunk) {
            serverErrors.push({
              rowNumber: row.rowNumber,
              code: row.code,
              name: row.name,
              messages: [text],
              rawValues: row.rawValues,
            });
          }
        }
        setImportProgress({ done: Math.min(offset + chunk.length, totalRows), total: totalRows });
      }
    } else {
      for (let idx = 0; idx < totalRows; idx += 1) {
        const row = parsed.validRows[idx];
        try {
          await axios.post(`${API_BASE_URL}${apiBase}`, row.payload, { withCredentials: true });
          successCount += 1;
        } catch (err) {
          const msg = err?.response?.data?.message || err?.message || `Không thể lưu ${itemName}.`;
          serverErrors.push({
            rowNumber: row.rowNumber,
            code: row.code,
            name: row.name,
            messages: [Array.isArray(msg) ? msg.join("; ") : String(msg)],
            rawValues: row.rawValues,
          });
        }
        setImportProgress({ done: idx + 1, total: totalRows });
      }
    }

    setImporting(false);
    setImportProgress(null);
    if (successCount > 0) await onImported?.();

    if (serverErrors.length > 0) {
      setParsed((prev) => ({
        ...prev,
        validRows: [],
        errorRows: [...(prev?.errorRows || []), ...serverErrors],
      }));
      setStep(1);
      if (successCount > 0) {
        notify.warning(`Đã import ${successCount} ${itemName}. Có ${serverErrors.length} dòng lỗi từ hệ thống — bạn có thể xuất dòng lỗi ra Excel.`);
      } else {
        setError(`Không có dòng nào được lưu (${serverErrors.length} dòng lỗi).`);
      }
      return;
    }

    notify.success(`Đã import thành công ${successCount} ${itemName}.`);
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
      title={`IMPORT ${(title || "DANH MỤC").toUpperCase()} TỪ EXCEL`}
      activeStep={step}
      onStepChange={setStep}
      canProceedToCheck={previewCount > 0}
      canProceedToConfirm={validCount > 0}
      validCount={validCount}
      errorCount={errorCount}
      onExportErrors={handleExportErrors}
      exportingErrors={exportingErrors}
      onConfirm={handleConfirmImport}
      confirmText={
        importing
          ? importProgress
            ? `Đang import (${importProgress.done}/${importProgress.total})...`
            : "Đang import..."
          : validCount > 0
            ? `Xác nhận import (${validCount} dòng)`
            : "Xác nhận import"
      }
      busy={parsing}
      saving={importing}
    >
      {step === 0 && (
        <Stack spacing={1.5}>
          <Typography variant="body2" sx={{ color: "var(--text-secondary, #354959)" }}>
            Tải file mẫu <strong>.xlsx</strong> hoặc chọn file Excel có sẵn để xem trước dữ liệu <strong>{title}</strong> trước khi kiểm tra và lưu.
          </Typography>
          <Stack direction="row" gap={1.25} alignItems="center" flexWrap="wrap">
            <Button variant="outlined" size="small" startIcon={<ArrowDownTrayIcon />} onClick={handleDownloadTemplate} disabled={parsing || importing}>
              Tải file Excel mẫu
            </Button>
            <Button
              variant="contained"
              size="small"
              startIcon={<ArrowUpTrayIcon />}
              onClick={() => fileInputRef.current?.click()}
              disabled={parsing || importing}
              sx={{ bgcolor: "var(--primary, #00658A)", "&:hover": { bgcolor: "var(--primary-dark, #004D6B)" } }}
            >
              {fileName ? "Chọn file Excel khác" : "Chọn file Excel (.xlsx)"}
            </Button>
            <input
              ref={fileInputRef}
              type="file"
              accept={`.xlsx,${EXCEL_MIME}`}
              aria-label={`Chọn file Excel ${title}`}
              hidden
              onChange={handleFileChange}
            />
            {fileName && (
              <Typography variant="caption" sx={{ color: "var(--text-secondary, #354959)", fontWeight: 600 }}>
                Tệp: {fileName} ({previewCount} dòng đọc được)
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
              <Table size="small" stickyHeader aria-label="Xem trước dữ liệu danh mục từ Excel">
                <TableHead>
                  <TableRow>
                    <TableCell>Dòng</TableCell>
                    {showCode && <TableCell>{codeLabel}</TableCell>}
                    <TableCell>{nameLabel}</TableCell>
                    {extraPreviewCols.map((col) => <TableCell key={col.key}>{col.label}</TableCell>)}
                  </TableRow>
                </TableHead>
                <TableBody>
                  {parsed.previewRows.slice(0, 100).map((row) => (
                    <TableRow key={row.rowNumber} hover>
                      <TableCell>{row.rowNumber}</TableCell>
                      {showCode && <TableCell>{row.code}</TableCell>}
                      <TableCell>{row.name}</TableCell>
                      {extraPreviewCols.map((col) => <TableCell key={col.key}>{row.extra[col.key]}</TableCell>)}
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
            <Alert severity="success">
              Toàn bộ <strong>{validCount} dòng</strong> đều hợp lệ và sẵn sàng chuyển sang bước Xác nhận.
            </Alert>
          ) : (
            <Alert severity="warning">
              Phát hiện <strong>{errorCount} dòng bị lỗi</strong>. Bạn có thể bấm <strong>Xuất {errorCount} dòng lỗi ra Excel</strong> để sửa lại, hoặc tiếp tục import {validCount} dòng hợp lệ.
            </Alert>
          )}
          {errorCount > 0 && (
            <TableContainer component={Paper} variant="outlined" sx={{ maxHeight: 280 }}>
              <Table size="small" stickyHeader aria-label="Danh sách dòng danh mục bị lỗi">
                <TableHead>
                  <TableRow>
                    <TableCell sx={{ width: 80 }}>Dòng</TableCell>
                    {showCode && <TableCell sx={{ width: 130 }}>{codeLabel}</TableCell>}
                    <TableCell sx={{ width: 200 }}>{nameLabel}</TableCell>
                    <TableCell>Lý do lỗi</TableCell>
                  </TableRow>
                </TableHead>
                <TableBody>
                  {parsed.errorRows.map((err) => (
                    <TableRow key={err.rowNumber} hover>
                      <TableCell>{err.rowNumber}</TableCell>
                      {showCode && <TableCell>{err.code}</TableCell>}
                      <TableCell>{err.name}</TableCell>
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
          {error && <Alert severity="error">{error}</Alert>}
          <Alert severity="info">
            Xác nhận tạo mới <strong>{validCount} {itemName}</strong> hợp lệ vào hệ thống
            {errorCount > 0 ? ` (${errorCount} dòng lỗi đã được loại trừ)` : ""}.
          </Alert>
          <TableContainer component={Paper} variant="outlined" sx={{ maxHeight: 300 }}>
            <Table size="small" stickyHeader aria-label="Danh sách xác nhận import danh mục">
              <TableHead>
                <TableRow>
                  <TableCell>Dòng</TableCell>
                  {showCode && <TableCell>{codeLabel}</TableCell>}
                  <TableCell>{nameLabel}</TableCell>
                </TableRow>
              </TableHead>
              <TableBody>
                {parsed.validRows.slice(0, 100).map((row) => (
                  <TableRow key={row.rowNumber} hover>
                    <TableCell>{row.rowNumber}</TableCell>
                    {showCode && <TableCell>{row.code}</TableCell>}
                    <TableCell>{row.name}</TableCell>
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
