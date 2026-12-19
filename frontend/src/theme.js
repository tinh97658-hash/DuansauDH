import { createTheme } from "@mui/material/styles";
import { dropdownMenuStyles } from "./utils/dropdownGeometry";
import DropdownPopper from "./components/DropdownPopper";
import React from "react";
import { ArrowDownIcon, CheckCircleIcon, ChevronDownIcon, ChevronLeftIcon, ChevronRightIcon, ExclamationTriangleIcon, InformationCircleIcon, MinusIcon, StopIcon, XCircleIcon, XMarkIcon } from "./components/AppIcons";

export const APP_FONT_FAMILY = '"Segoe UI", -apple-system, BlinkMacSystemFont, Roboto, "Helvetica Neue", Arial, sans-serif';
export const TABLE_BORDER_COLOR = "#94A6B8";
export const TABLE_ROW_BORDER_COLOR = "#CBD5E1";
export const TABLE_HEADER_BACKGROUND = "#E8F0F7";
export const TABLE_BORDER_RADIUS = 0;
export const TABLE_HOVER_BACKGROUND = "#EFF6FC";
export const CONTROL_BORDER_RADIUS = 4;

const iconForegrounds = {
  default: "var(--icon-neutral, #243746)",
  primary: "var(--icon-primary, #00445E)",
  secondary: "var(--icon-blue, #173E75)",
  action: "var(--icon-neutral, #243746)",
  disabled: "var(--icon-disabled, #526576)",
  info: "var(--icon-primary, #00445E)",
  success: "var(--icon-success, #0B5128)",
  warning: "var(--icon-warning, #703800)",
  error: "var(--icon-danger, #8C2222)",
};

const alertTones = {
  error: {
    bg: "#FDECEC",
    border: "#F5A3A3",
    accent: "#C81E1E",
    text: "#7F1D1D",
    icon: "#C81E1E",
    weight: 600,
  },
  warning: {
    bg: "#FEF3C7",
    border: "#F3B848",
    accent: "#D97706",
    text: "#78350F",
    icon: "#B45309",
    weight: 600,
  },
  info: {
    bg: "#E6F3FA",
    border: "#7EC0DF",
    accent: "#00658A",
    text: "#0B3A53",
    icon: "#00658A",
    weight: 500,
  },
  success: {
    bg: "#E6F6EC",
    border: "#7CD49E",
    accent: "#137B3B",
    text: "#0B5128",
    icon: "#137B3B",
    weight: 600,
  },
};

/**
 * Institutional Theme for University Postgraduate Operations System
 * Strictly following .rulesforai and operational workspace reference design
 */
export const theme = createTheme({
  palette: {
    primary: {
      main: "#00658A",
      light: "#EBF5FB",
      dark: "#004D6B",
      contrastText: "#FFFFFF",
    },
    secondary: {
      main: "#173E75",
      light: "#EBF2F7",
      dark: "#0F274B",
      contrastText: "#FFFFFF",
    },
    background: {
      default: "#F7F8FA",
      paper: "#FFFFFF",
    },
    text: {
      primary: "#102333",
      secondary: "#354959",
      disabled: "#526576",
    },
    divider: "#CBD5E1",
    success: {
      main: "#137B3B",
      light: "#E6F4EA",
      dark: "#0E5E2D",
      contrastText: "#FFFFFF",
    },
    warning: {
      main: "#934B0D",
      light: "#FEF7E0",
      dark: "#8F4B10",
      contrastText: "#FFFFFF",
    },
    error: {
      main: "#B52D2D",
      light: "#FCE8E6",
      dark: "#8C2222",
      contrastText: "#FFFFFF",
    },
    info: {
      main: "#00658A",
      light: "#EBF5FB",
      dark: "#004D6B",
      contrastText: "#FFFFFF",
    },
  },
  shape: {
    borderRadius: CONTROL_BORDER_RADIUS,
  },
  typography: {
    fontFamily: APP_FONT_FAMILY,
    fontSize: 12.5,
    h1: { fontSize: "24px", fontWeight: 700, color: "#173E75" },
    h2: { fontSize: "20px", fontWeight: 700, color: "#173E75" },
    h3: { fontSize: "18px", fontWeight: 700, color: "#173E75" },
    h4: { fontSize: "16px", fontWeight: 700, color: "#173E75" },
    h5: { fontSize: "15px", fontWeight: 700, color: "#173E75" },
    h6: { fontSize: "14px", fontWeight: 700, color: "#173E75" },
    subtitle1: { fontSize: "13px", fontWeight: 600, color: "#102333" },
    subtitle2: { fontSize: "12.5px", fontWeight: 600, color: "#102333" },
    body1: { fontSize: "12.5px", color: "#102333", lineHeight: 1.5 },
    body2: { fontSize: "12.5px", color: "#102333", lineHeight: 1.45 },
    caption: { fontSize: "11px", color: "#354959" },
    button: { textTransform: "none", fontWeight: 600, fontSize: "12.5px" },
  },
  components: {
    MuiSvgIcon: {
      styleOverrides: {
        root: ({ ownerState }) => ({
          // Inherited icons keep the foreground of solid buttons and selected items.
          ...(ownerState.color && ownerState.color !== "inherit" && {
            color: iconForegrounds[ownerState.color],
          }),
        }),
      },
    },
    MuiListItemIcon: {
      styleOverrides: { root: { color: "var(--icon-neutral, #243746)" } },
    },
    MuiCheckbox: {
      defaultProps: {
        icon: React.createElement(StopIcon),
        indeterminateIcon: React.createElement(MinusIcon),
      },
      styleOverrides: {
        root: ({ ownerState }) => ({
          color: iconForegrounds.default,
          "&.Mui-checked, &.MuiCheckbox-indeterminate": { color: iconForegrounds[ownerState.color] },
          "&.Mui-disabled": { color: iconForegrounds.disabled },
        }),
      },
    },
    MuiNativeSelect: {
      defaultProps: { IconComponent: ChevronDownIcon },
      styleOverrides: { icon: { color: "var(--icon-muted, #354959)", "&.Mui-disabled": { color: iconForegrounds.disabled } } },
    },
    MuiTableSortLabel: { defaultProps: { IconComponent: ArrowDownIcon } },
    MuiPaginationItem: { defaultProps: { components: { previous: ChevronLeftIcon, next: ChevronRightIcon } } },
    MuiCssBaseline: {
      styleOverrides: {
        // InputBase normally inserts these global rules for every input mount.
        // Keep one copy for the application, including browser autofill support.
        "@keyframes mui-auto-fill": { from: { display: "block" } },
        "@keyframes mui-auto-fill-cancel": { from: { display: "block" } },
        body: {
          backgroundColor: "#F7F8FA",
          color: "#102333",
          fontFamily: APP_FONT_FAMILY,
          fontSize: "12.5px",
          lineHeight: 1.5,
          margin: 0,
        },
      },
    },
    MuiInputBase: {
      defaultProps: { disableInjectingGlobalStyles: true },
      styleOverrides: {
        input: {
          "&::placeholder": { color: "#526576", opacity: 1 },
        },
      },
    },
    MuiButton: {
      styleOverrides: {
        root: {
          textTransform: "none",
          fontWeight: 600,
          fontSize: "12.5px",
          fontFamily: "inherit",
          borderRadius: CONTROL_BORDER_RADIUS,
          boxShadow: "none",
          padding: "6px 14px",
          transition: "background-color 150ms cubic-bezier(0.2, 0, 0, 1), border-color 150ms cubic-bezier(0.2, 0, 0, 1), color 150ms cubic-bezier(0.2, 0, 0, 1)",
          "&:hover": {
            boxShadow: "none",
          },
          "&:focus-visible": {
            outline: "2px solid var(--focus-ring, #00658A)",
            outlineOffset: "2px",
          },
          "&.Mui-disabled": {
            color: "#526576",
            borderColor: "#CBD5E1",
            backgroundColor: "#F1F5F9",
          },
        },
        containedPrimary: {
          backgroundColor: "#00658A",
          "&:hover": {
            backgroundColor: "#004D6B",
          },
        },
        containedSecondary: {
          backgroundColor: "#173E75",
          "&:hover": {
            backgroundColor: "#0F274B",
          },
        },
        containedSuccess: {
          backgroundColor: "#137B3B",
          "&:hover": {
            backgroundColor: "#0E5E2D",
          },
        },
        containedError: {
          backgroundColor: "#B52D2D",
          "&:hover": {
            backgroundColor: "#8C2222",
          },
        },
        outlined: {
          borderColor: "#7C90A3",
          color: "#102333",
          "&:hover": {
            borderColor: "#00658A",
            backgroundColor: "#EBF5FB",
          },
        },
      },
    },
    MuiTypography: {
      styleOverrides: {
        root: {
          fontFamily: "inherit",
        },
      },
    },
    MuiIconButton: {
      styleOverrides: {
        root: ({ ownerState }) => ({
          borderRadius: CONTROL_BORDER_RADIUS,
          color: iconForegrounds[ownerState.color || "default"],
          transition: "background-color 150ms cubic-bezier(0.2, 0, 0, 1), color 150ms cubic-bezier(0.2, 0, 0, 1)",
          "&.Mui-disabled": { color: "var(--icon-disabled, #526576)" },
          "&:hover": {
            backgroundColor: "#EFF6FC",
          },
          "&:focus-visible": {
            outline: "2px solid var(--focus-ring, #00658A)",
            outlineOffset: "2px",
          },
        }),
      },
    },
    MuiPaper: {
      styleOverrides: {
        root: {
          backgroundImage: "none",
        },
        outlined: {
          borderColor: "#CBD5E1",
          borderRadius: CONTROL_BORDER_RADIUS,
          boxShadow: "none",
        },
        elevation1: {
          boxShadow: "none",
          border: "1px solid #CBD5E1",
          borderRadius: CONTROL_BORDER_RADIUS,
        },
      },
    },
    MuiCard: {
      styleOverrides: {
        root: {
          border: "1px solid #CBD5E1",
          borderRadius: CONTROL_BORDER_RADIUS,
          boxShadow: "none",
        },
      },
    },
    MuiOutlinedInput: {
      styleOverrides: {
        root: {
          borderRadius: CONTROL_BORDER_RADIUS,
          backgroundColor: "#FFFFFF",
          fontSize: 13,
          color: "#102333",
          "& .MuiOutlinedInput-notchedOutline": {
            borderColor: "#94A6B8",
          },
          "&:hover .MuiOutlinedInput-notchedOutline": {
            borderColor: "#7C90A3",
          },
          "&.Mui-focused .MuiOutlinedInput-notchedOutline": {
            borderColor: "#00658A",
            borderWidth: 1.5,
          },
        },
        notchedOutline: ({ ownerState }) => (
          !(ownerState?.label != null && ownerState?.label !== "")
            ? { top: 0, "& legend": { display: "none" } }
            : {}
        ),
        input: {
          padding: "7px 10px",
          height: "auto",
        },
        inputSizeSmall: {
          padding: "5px 8px",
        },
      },
    },
    MuiSelect: {
      defaultProps: { IconComponent: ChevronDownIcon },
      styleOverrides: {
        icon: { color: "var(--icon-muted, #354959)", "&.Mui-disabled": { color: iconForegrounds.disabled } },
        select: {
          paddingTop: 6,
          paddingBottom: 6,
          fontSize: 13,
          '&:focus': { backgroundColor: 'transparent' },
        },
      },
    },
    MuiMenu: {
      styleOverrides: {
        root: ({ ownerState }) => ({ '& .MuiMenu-paper': dropdownMenuStyles(ownerState?.anchorEl) }),
        paper: {
          border: '1px solid var(--dropdown-border, #94A6B8)', borderRadius: CONTROL_BORDER_RADIUS,
          backgroundColor: '#fff', color: '#102333', overflowX: 'hidden',
          boxShadow: '0 8px 24px rgba(16, 35, 51, 0.10)',
          maxHeight: 'min(360px, calc(100dvh - 32px))',
        },
        list: { paddingTop: 4, paddingBottom: 4, boxSizing: 'border-box' },
      },
    },
    MuiInputLabel: {
      styleOverrides: {
        root: {
          color: "#354959",
          fontSize: "13px",
          fontFamily: "inherit",
          "&.Mui-focused": { color: "#00658A" },
        },
      },
    },
    MuiFormControlLabel: {
      styleOverrides: {
        label: {
          color: "#102333",
          fontSize: "12.5px",
          fontFamily: "inherit",
        },
      },
    },
    MuiMenuItem: {
      styleOverrides: {
        root: {
          color: "#102333",
          fontSize: "12.5px",
          fontFamily: "inherit",
          whiteSpace: 'normal', overflowWrap: 'anywhere', minHeight: 34, padding: '8px 12px',
          "&:hover, &.Mui-focusVisible": {
            backgroundColor: "var(--dropdown-hover-bg, #EAF2F8)", color: "#102333",
          },
          "&.Mui-selected, &.Mui-selected:hover, &.Mui-selected.Mui-focusVisible": {
            backgroundColor: "var(--dropdown-selected-bg, #DCE7F1)", color: "#004D6B", fontWeight: 600,
          },
        },
      },
    },
    MuiAutocomplete: {
      defaultProps: { PopperComponent: DropdownPopper, popupIcon: React.createElement(ChevronDownIcon), clearIcon: React.createElement(XMarkIcon, { fontSize: "small" }) },
      styleOverrides: {
        paper: { maxHeight: 'var(--app-dropdown-max-height, 360px)', overflowY: 'auto' },
        listbox: { maxHeight: 'var(--app-dropdown-max-height, 360px)' },
        option: {
          whiteSpace: 'normal', overflowWrap: 'anywhere', minHeight: 34, padding: '8px 12px',
          "&.Mui-focused, &.Mui-focusVisible": {
            backgroundColor: "var(--dropdown-hover-bg, #EAF2F8)", color: "#102333",
          },
          "&[aria-selected='true'], &[aria-selected='true'].Mui-focused": {
            backgroundColor: "var(--dropdown-selected-bg, #DCE7F1)", color: "#004D6B", fontWeight: 600,
          },
        },
      },
    },
    MuiTable: {
      styleOverrides: {
        root: {
          borderCollapse: "collapse",
          fontFamily: "inherit",
        },
      },
    },
    MuiTableContainer: {
      styleOverrides: {
        root: {
          border: `1px solid ${TABLE_BORDER_COLOR}`,
          borderRadius: TABLE_BORDER_RADIUS,
          backgroundColor: "#FFFFFF",
          boxShadow: "none",
        },
      },
    },
    MuiTableHead: {
      styleOverrides: {
        root: {
          backgroundColor: TABLE_HEADER_BACKGROUND,
          "& .MuiTableCell-root": {
            backgroundColor: TABLE_HEADER_BACKGROUND,
            color: "#102333",
            fontWeight: 700,
            fontSize: "12px",
            borderBottom: `2px solid ${TABLE_BORDER_COLOR}`,
            padding: "9px 16px 9px 8px",
          },
        },
      },
    },
    MuiTableCell: {
      styleOverrides: {
        root: {
          borderColor: TABLE_ROW_BORDER_COLOR,
          borderRight: `1px solid ${TABLE_ROW_BORDER_COLOR}`,
          color: "#102333",
          fontWeight: 500,
          padding: "7px 10px",
          fontSize: "12.5px",
          fontFamily: "inherit",
        },
        sizeSmall: {
          padding: "7px 8px",
          fontSize: "12.5px",
        },
      },
    },
    MuiTableRow: {
      styleOverrides: {
        root: {
          "&:hover": {
            backgroundColor: TABLE_HOVER_BACKGROUND,
          },
          "&.Mui-selected": {
            backgroundColor: "#EBF5FB !important",
          },
        },
      },
    },
    MuiChip: {
      styleOverrides: {
        root: {
          borderRadius: CONTROL_BORDER_RADIUS,
          fontWeight: 600,
          fontSize: "11px",
          height: "22px",
        },
        outlined: {
          borderColor: "#94A6B8",
        },
      },
    },
    MuiDialog: {
      defaultProps: { fullScreen: false },
      styleOverrides: {
        paper: {
          borderRadius: CONTROL_BORDER_RADIUS,
          border: "1px solid #94A6B8",
          boxShadow: "0 12px 32px rgba(16, 35, 51, 0.14)",
        },
      },
    },
    MuiDialogTitle: {
      styleOverrides: {
        root: {
          fontSize: "15px",
          fontWeight: 700,
          color: "var(--dialog-title-text, #173E75)",
          borderBottom: "1px solid #CBD5E1",
          padding: "14px 20px",
          background: "var(--dialog-title-bg, #FFFFFF)",
          "& .MuiTypography-root, & .MuiIconButton-root": { color: "inherit" },
        },
      },
    },
    MuiDialogContent: {
      styleOverrides: {
        root: {
          padding: "var(--dialog-content-inset, 16px)",
          ".MuiDialogTitle-root + &": { paddingTop: "var(--dialog-content-inset, 16px)" },
        },
      },
    },
    MuiDialogActions: {
      styleOverrides: {
        root: {
          borderTop: "1px solid #CBD5E1",
          padding: "12px 20px",
          backgroundColor: "#F8FAFC",
          gap: "8px",
        },
      },
    },
    MuiTabs: {
      styleOverrides: {
        root: {
          minHeight: 38,
        },
        indicator: {
          backgroundColor: "#00658A",
          height: 3,
        },
      },
    },
    MuiTab: {
      styleOverrides: {
        root: {
          minHeight: 38,
          padding: "6px 16px",
          fontSize: "13px",
          fontWeight: 600,
          textTransform: "none",
          color: "#354959",
          "&.Mui-selected": {
            color: "#00658A",
            fontWeight: 700,
          },
        },
      },
    },
    MuiAlert: {
      defaultProps: {
        iconMapping: {
          success: React.createElement(CheckCircleIcon),
          info: React.createElement(InformationCircleIcon),
          warning: React.createElement(ExclamationTriangleIcon),
          error: React.createElement(XCircleIcon),
        },
        components: { CloseIcon: XMarkIcon },
      },
      styleOverrides: {
        root: ({ ownerState, theme }) => {
          const severity = ownerState.color || ownerState.severity || "info";
          const tone = alertTones[severity] || alertTones.info;
          const isFilled = ownerState.variant === "filled";
          return {
            borderRadius: `${CONTROL_BORDER_RADIUS}px`,
            fontSize: "12.5px",
            lineHeight: 1.5,
            padding: "9px 14px",
            alignItems: "flex-start",
            ...(isFilled
              ? { fontWeight: 600 }
              : {
                  backgroundColor: tone.bg,
                  color: tone.text,
                  fontWeight: tone.weight,
                  border: `1px solid ${tone.border}`,
                  borderLeft: `4px solid ${tone.accent}`,
                }),
            "& .MuiAlert-icon": {
              color: isFilled ? theme.palette[severity].contrastText : tone.icon,
              opacity: 1,
              marginRight: "10px",
              padding: "1px 0",
              fontSize: "20px",
            },
            "& .MuiAlert-message": {
              padding: "1px 0",
              minWidth: 0,
            },
            "& .MuiAlert-action": {
              paddingTop: 0,
              color: "inherit",
            },
          };
        },
      },
    },
  },
});

export default theme;
