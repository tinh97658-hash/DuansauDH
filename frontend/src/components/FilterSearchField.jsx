import React from "react";
import { Box, InputAdornment, TextField } from "@mui/material";
import { MagnifyingGlassIcon } from "./AppIcons";

/**
 * Search control shared by page-level filter bars.
 * Its dimensions and colours mirror the progress tracking filter bar.
 */
const FilterSearchField = ({
  label = "Tìm kiếm",
  inputLabel = label,
  sx,
  inputProps,
  InputProps,
  ...props
}) => (
  <Box
    component="label"
    sx={{
      display: "grid",
      gap: "6px",
      minWidth: 0,
      m: 0,
      ...sx,
    }}
  >
    {label && (
      <Box
        component="span"
        className="app-filter-label"
        sx={{
          color: "var(--text-secondary, #354959)",
          fontSize: "10.5px",
          fontWeight: 700,
          letterSpacing: ".025em",
          lineHeight: 1.2,
          textTransform: "uppercase",
        }}
      >
        {label}
      </Box>
    )}
    <TextField
      {...props}
      size="small"
      inputProps={{ "aria-label": inputLabel, ...inputProps }}
      InputProps={{
        ...InputProps,
        startAdornment: InputProps?.startAdornment ?? (
          <InputAdornment position="start">
            <MagnifyingGlassIcon sx={{ width: 16, height: 16, color: "var(--icon-muted)" }} />
          </InputAdornment>
        ),
      }}
      sx={{
        width: "100%",
        "& .MuiOutlinedInput-root": {
          height: 38,
          bgcolor: "#fff",
          borderRadius: "var(--control-radius, 4px)",
          color: "var(--text-primary, #102333)",
          fontSize: 12,
          transition: "border-color .15s ease, box-shadow .15s ease",
          "& fieldset": { borderColor: "var(--dropdown-border, #94A6B8)" },
          "&:hover fieldset": { borderColor: "var(--border-color, #7C90A3)" },
          "&.Mui-focused": { boxShadow: "0 0 0 2px rgba(0, 101, 138, 0.18)" },
          "&.Mui-focused fieldset": { borderColor: "var(--primary, #00658A)", borderWidth: 1.5 },
          "&.Mui-disabled": { bgcolor: "var(--muted-surface, #F1F5F9)" },
        },
        "& .MuiInputBase-input": { py: 0 },
        "& .MuiInputBase-input::placeholder": { color: "var(--text-muted, #526576)", opacity: 1 },
        "& .MuiInputAdornment-root": { mr: "8px" },
      }}
    />
  </Box>
);

export default FilterSearchField;
