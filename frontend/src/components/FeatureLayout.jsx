import React from "react";
import { Box, Button, Card, Chip, Typography } from "@mui/material";
import ResponsiveAppBar from "./navbarNew";
import Footer from "./footer";
import PageExportBoundary from "./PageExportBoundary";
import { ArrowLeftIcon, Cog6ToothIcon } from "./AppIcons";
import "../styles/toolbars.css";

/**
 * Layout dùng chung cho mọi trang chức năng.
 * Thiết kế phẳng, tối ưu không gian làm việc (compact, fluid, clear h1 hierarchy).
 */
const FeatureLayout = ({
  title,
  group,
  desc,
  children,
  fluid = true,
  maxWidth,
  hideHeader = false,
  workspaceMode = false,
  contentPadding = "12px 16px 20px",
  exportConfig,
}) => (
  <Box data-testid="feature-layout" data-feature-workspace={workspaceMode ? "true" : "false"} sx={{
    minHeight: "100vh", display: "flex", flexDirection: "column", bgcolor: "var(--canvas-bg, #F7F8FA)",
    ...(workspaceMode ? { "@media (min-width:761px)": { height: "100dvh", minHeight: 0, overflow: "hidden" } } : {}),
  }}>
    <Box sx={{ flex: "none" }}>
      <ResponsiveAppBar />
    </Box>
    <Box
      component="main"
      data-testid="feature-main"
      data-feature-main="true"
      sx={{
        flex: 1, minHeight: 0, display: "flex", flexDirection: "column",
        p: contentPadding, width: "100%", maxWidth: fluid ? "100%" : (maxWidth || 1400), mx: "auto",
        ...(workspaceMode ? { "@media (min-width:761px)": { overflow: "hidden" } } : {}),
      }}
    >
      {!hideHeader && !workspaceMode && title && (
        <Box sx={{
          mb: "12px",
          pb: "8px",
          flex: "none",
          borderBottom: "1px solid var(--border-light, #CBD5E1)",
          display: "flex",
          flexDirection: "column",
          gap: "2px",
        }}>
          <Box sx={{ display: "flex", alignItems: "center", gap: 1, flexWrap: "wrap" }}>
            <Typography variant="h6" component="h1" sx={{ color: "var(--secondary, #173E75)", fontWeight: 700, fontSize: "17px", lineHeight: 1.3 }}>
              {title}
            </Typography>
            {group && (
              <Chip
                label={group}
                size="small"
                sx={{
                  fontWeight: 600,
                  fontSize: 11,
                  bgcolor: "var(--primary-light, #EBF5FB)",
                  color: "var(--primary-dark, #004D6B)",
                  borderRadius: "var(--control-radius, 4px)",
                  height: 22,
                }}
              />
            )}
          </Box>
          {desc && (
            <Typography variant="body2" sx={{ color: "var(--text-secondary, #354959)", fontSize: 12.5, lineHeight: 1.45 }}>
              {desc}
            </Typography>
          )}
        </Box>
      )}

      <Box data-testid="feature-content" data-feature-content="true" sx={{ flex: 1, minHeight: 0, display: "flex", flexDirection: "column" }}>
        <PageExportBoundary title={title || "Tổng quan công việc"} config={children ? exportConfig : false}>
        {children || (
          <Card variant="outlined" sx={{ borderRadius: "var(--control-radius, 4px)", borderColor: "var(--border-light, #CBD5E1)", bgcolor: "var(--surface-bg, #FFFFFF)", p: 5, my: 2 }}>
            <Box sx={{ display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", gap: 1.5, maxWidth: 480, mx: "auto", textAlign: "center" }}>
              <Box sx={{ width: 44, height: 44, borderRadius: "50%", bgcolor: "var(--primary-light, #EBF5FB)", color: "var(--primary, #00658A)", display: "grid", placeItems: "center" }}>
                <Cog6ToothIcon sx={{ fontSize: 22, color: "inherit" }} />
              </Box>
              <Typography variant="subtitle1" sx={{ color: "var(--secondary, #173E75)", fontWeight: 700 }}>
                Chức năng đang được hoàn thiện
              </Typography>
              <Typography variant="body2" sx={{ color: "var(--text-secondary, #354959)" }}>
                Phân hệ <strong>{title}</strong> hiện chưa kích hoạt trên phiên bản này và đang trong lộ trình cấu hình nghiệp vụ.
              </Typography>
              <Button component="a" href="/" variant="outlined" size="small" startIcon={<ArrowLeftIcon />} sx={{ mt: 0.5 }}>
                Quay lại Tổng quan
              </Button>
            </Box>
          </Card>
        )}
        </PageExportBoundary>
      </Box>
    </Box>
    {!workspaceMode && <Footer />}
  </Box>
);

export default FeatureLayout;
