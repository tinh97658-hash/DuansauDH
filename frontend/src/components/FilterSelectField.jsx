import React from "react";
import { Box, FormControl, Select } from "@mui/material";

/** Select control shared by page-level filter bars. */
const FilterSelectField = ({ label, inputLabel = label, children, sx, selectSx, ...props }) => (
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
    <FormControl size="small" sx={{ minWidth: 0, width: "100%" }}>
      <Select
        {...props}
        displayEmpty
        inputProps={{ "aria-label": inputLabel, ...props.inputProps }}
        sx={{
          width: "100%",
          height: 38,
          bgcolor: "#fff",
          borderRadius: "var(--control-radius, 4px)",
          color: "var(--text-primary, #102333)",
          fontSize: 12,
          textAlign: "left",
          transition: "border-color .15s ease, box-shadow .15s ease",
          "& .MuiOutlinedInput-notchedOutline": { borderColor: "var(--dropdown-border, #94A6B8)" },
          "&:hover .MuiOutlinedInput-notchedOutline": { borderColor: "var(--border-color, #7C90A3)" },
          "&.Mui-focused": { boxShadow: "0 0 0 2px rgba(0, 101, 138, 0.18)" },
          "&.Mui-focused .MuiOutlinedInput-notchedOutline": { borderColor: "var(--primary, #00658A)", borderWidth: 1.5 },
          "&.Mui-disabled": { bgcolor: "var(--muted-surface, #F1F5F9)" },
          "& .MuiSelect-select": { py: 0, pr: "34px !important" },
          ...selectSx,
        }}
      >
        {children}
      </Select>
    </FormControl>
  </Box>
);

export default FilterSelectField;
