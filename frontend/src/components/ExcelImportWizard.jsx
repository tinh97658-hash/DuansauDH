import React from "react";
import { Box, Button, Chip, CircularProgress, Stack, Step, StepLabel, Stepper } from "@mui/material";
import { ArrowDownTrayIcon } from "./AppIcons";
import AppDialog from "./AppDialog";

export const IMPORT_STEPS = [
  "1. Xem trước (Preview)",
  "2. Kiểm tra dữ liệu",
  "3. Xác nhận import",
];

/**
 * Shared 3-step Excel Import Dialog (Preview -> Kiểm tra -> Xác nhận)
 * with a SINGLE primary action button in the footer and error-row Excel export.
 */
export default function ExcelImportWizard({
  open,
  onClose,
  title,
  maxWidth = "lg",
  activeStep = 0,
  onStepChange,
  canProceedToCheck = false,
  canProceedToConfirm = false,
  validCount = 0,
  errorCount = 0,
  skippedCount = 0,
  onExportErrors,
  exportingErrors = false,
  onConfirm,
  confirmText = "Xác nhận import",
  busy = false,
  saving = false,
  children,
}) {
  const isBusy = Boolean(busy || saving);

  const primaryLabel =
    activeStep === 0
      ? "Tiếp tục: Kiểm tra dữ liệu →"
      : activeStep === 1
        ? `Tiếp tục: Xác nhận (${validCount} dòng hợp lệ) →`
        : confirmText;

  const primaryDisabled =
    isBusy ||
    (activeStep === 0 && !canProceedToCheck) ||
    (activeStep === 1 && !canProceedToConfirm) ||
    (activeStep === 2 && validCount === 0);

  const handlePrimaryClick = () => {
    if (primaryDisabled) return;
    if (activeStep === 0) onStepChange?.(1);
    else if (activeStep === 1) onStepChange?.(2);
    else onConfirm?.();
  };

  return (
    <AppDialog
      open={open}
      onClose={onClose}
      maxWidth={maxWidth}
      title={title}
      saving={saving}
      loading={busy}
      actions={
        <Box sx={{ display: "flex", alignItems: "center", justifyContent: "space-between", width: "100%", gap: 1 }}>
          <Box>
            {activeStep > 0 && (
              <Button
                variant="outlined"
                size="small"
                disabled={isBusy}
                onClick={() => onStepChange?.(activeStep - 1)}
              >
                ← Quay lại
              </Button>
            )}
          </Box>
          <Stack direction="row" gap={1} alignItems="center">
            <Button variant="outlined" color="inherit" disabled={isBusy} onClick={onClose}>
              Hủy
            </Button>
            <Button
              variant="contained"
              disabled={primaryDisabled}
              onClick={handlePrimaryClick}
              startIcon={saving ? <CircularProgress size={16} color="inherit" /> : null}
              sx={{
                bgcolor: "var(--primary, #00658A)",
                "&:hover": { bgcolor: "var(--primary-dark, #004D6B)" },
              }}
            >
              {primaryLabel}
            </Button>
          </Stack>
        </Box>
      }
    >
      <Stack spacing={1.75}>
        <Box
          sx={{
            px: 1.5,
            py: 1.25,
            border: "1px solid var(--border-light, #CBD5E1)",
            borderRadius: "var(--control-radius, 4px)",
            bgcolor: "var(--canvas-bg, #F7F8FA)",
          }}
        >
          <Stepper activeStep={activeStep} alternativeLabel={false}>
            {IMPORT_STEPS.map((label, index) => (
              <Step key={label} completed={activeStep > index}>
                <StepLabel
                  sx={{
                    "& .MuiStepLabel-label": { fontSize: 12.5, fontWeight: activeStep === index ? 700 : 500 },
                    "& .MuiStepIcon-root.Mui-active": { color: "var(--primary, #00658A)" },
                    "& .MuiStepIcon-root.Mui-completed": { color: "var(--success, #137B3B)" },
                  }}
                >
                  {label}
                </StepLabel>
              </Step>
            ))}
          </Stepper>
        </Box>

        {activeStep >= 1 && (validCount > 0 || errorCount > 0 || skippedCount > 0) && (
          <Stack direction="row" gap={1} alignItems="center" justifyContent="space-between" flexWrap="wrap">
            <Stack direction="row" gap={1} alignItems="center" flexWrap="wrap">
              <Chip label={`Hợp lệ: ${validCount} dòng`} color="success" size="small" />
              {errorCount > 0 && <Chip label={`Lỗi: ${errorCount} dòng`} color="error" size="small" />}
              {skippedCount > 0 && <Chip label={`Bỏ qua: ${skippedCount} dòng`} variant="outlined" size="small" />}
            </Stack>
            {errorCount > 0 && onExportErrors && (
              <Button
                variant="outlined"
                color="error"
                size="small"
                startIcon={<ArrowDownTrayIcon />}
                onClick={onExportErrors}
                disabled={isBusy || exportingErrors}
              >
                {exportingErrors ? "Đang xuất dòng lỗi..." : `Xuất ${errorCount} dòng lỗi ra Excel`}
              </Button>
            )}
          </Stack>
        )}

        {children}
      </Stack>
    </AppDialog>
  );
}
