import React from "react";
import { Box } from "@mui/material";
import DateField from "./DateField";

/** Date control matching the labels and dimensions of other filter-bar fields. */
export default function FilterDateField({ label, inputLabel = label, sx, inputProps, ...props }) {
  return <Box component="label" sx={{ display: "grid", gap: "6px", minWidth: 0, m: 0, ...sx }}>
    <Box component="span" className="app-filter-label" sx={{ color: "var(--text-secondary, #354959)", fontSize: "10.5px", fontWeight: 700,
      letterSpacing: ".025em", lineHeight: 1.2, textTransform: "uppercase" }}>{label}</Box>
    <DateField {...props} fullWidth size="small" calendarLabel={inputLabel} inputProps={{ "aria-label": inputLabel, ...inputProps }}
      sx={{
        "& .MuiOutlinedInput-root": {
          height: 38, minHeight: 38, bgcolor: "#fff", borderRadius: "var(--control-radius, 4px)", color: "var(--text-primary, #102333)", fontSize: 12,
          "& fieldset": { borderColor: "var(--dropdown-border, #94A6B8)" },
          "&:hover fieldset": { borderColor: "var(--border-color, #7C90A3)" },
          "&.Mui-focused": { boxShadow: "0 0 0 2px rgba(0, 101, 138, 0.18)" },
          "&.Mui-focused fieldset": { borderColor: "var(--primary, #00658A)", borderWidth: 1.5 },
          "&.Mui-disabled": { bgcolor: "var(--muted-surface, #F1F5F9)" },
        },
        "& .MuiOutlinedInput-input": { height: "100%", py: 0, px: "10px" },
      }} />
  </Box>;
}
