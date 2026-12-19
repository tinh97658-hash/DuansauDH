import { usePermissions } from "../accounts/usePermissions";
import React, { useState } from "react";
import { Alert, Menu, MenuItem } from "@mui/material";
import { EllipsisHorizontalIcon, TrashIcon } from "../../components/AppIcons";
import { api, message, Modal, Notice, offeringTitle } from "./shared";
import { notify } from "../../utils/notify";

const scheduleWarning = "Vui lòng xóa lịch học trước khi xóa lớp học phần";

export default function OfferingDeleteButton({ offering, disabled = false, compact = false, className = "sl-btn sl-btn-danger", onDeleted, onScheduleDeleted }) {
  const { can } = usePermissions();
  const canDeleteClass = can("scheduling.organize") && (offering.canOrganize ?? offering.scopeWritable) !== false;
  const canDeleteSchedule = can("scheduling.write") && (offering.canWriteSchedule ?? offering.scopeWritable) !== false;
  const [dialog, setDialog] = useState(null);
  const [menuAnchor, setMenuAnchor] = useState(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const locked = offering.status === "completed" || (offering.sessionSummary?.heldCount || 0) > 0;
  const hasSchedule = (offering.sessionSummary?.totalCount || 0) > 0;
  const hasAnyAction = (canDeleteSchedule && hasSchedule) || canDeleteClass;
  const remove = async () => {
    if (disabled || locked || saving || (dialog === "schedule" ? !canDeleteSchedule : dialog !== "offering" || !canDeleteClass)) return;
    setSaving(true); setError("");
    const removingSchedule = dialog === "schedule";
    try {
      await api.delete(`/scheduling/course-offerings/${offering.id}${removingSchedule ? "/teaching-sessions" : ""}`);
      setDialog(null);
      notify.success(removingSchedule ? "Đã xóa lịch học." : "Đã xóa lớp học phần.");
      if (removingSchedule) onScheduleDeleted?.();
      else onDeleted?.();
    } catch (failure) {
      if (failure?.response?.data?.code === "OFFERING_HAS_SCHEDULE") setDialog("warning");
      else notify.error(message(failure));
    } finally { setSaving(false); }
  };
  if (compact) {
    if (!hasAnyAction) return null;
    return <>
      <button
        type="button"
        className="sl-matrix-more-btn"
        data-dropdown-min-width="196"
        data-dropdown-align="right"
        aria-label={`Tùy chọn xóa ${offeringTitle(offering)}`}
        aria-haspopup="menu"
        aria-expanded={Boolean(menuAnchor)}
        disabled={disabled || saving}
        onClick={(event) => { event.stopPropagation(); setMenuAnchor(event.currentTarget); }}
      >
        <EllipsisHorizontalIcon fontSize="small" />
      </button>
      <Menu
        anchorEl={menuAnchor}
        open={Boolean(menuAnchor)}
        onClose={() => setMenuAnchor(null)}
        anchorOrigin={{ vertical: "bottom", horizontal: "right" }}
        transformOrigin={{ vertical: "top", horizontal: "right" }}
      >
        {canDeleteSchedule && hasSchedule && (
          <MenuItem
            disabled={disabled || locked || saving}
            onClick={() => { setMenuAnchor(null); setError(""); setDialog("schedule"); }}
            sx={{ color: "var(--danger, #B52D2D)", gap: 1, fontSize: 12.5, fontWeight: 500 }}
          >
            <TrashIcon sx={{ fontSize: 15, color: "inherit" }} />
            Xóa lịch học
          </MenuItem>
        )}
        {canDeleteClass && (
          <MenuItem
            disabled={disabled || locked || saving}
            onClick={() => { setMenuAnchor(null); setError(""); setDialog(hasSchedule ? "warning" : "offering"); }}
            sx={{ color: "var(--danger, #B52D2D)", gap: 1, fontSize: 12.5, fontWeight: 500 }}
          >
            <TrashIcon sx={{ fontSize: 15, color: "inherit" }} />
            {locked ? "Đã học — không thể xóa" : "Xóa lớp học phần"}
          </MenuItem>
        )}
      </Menu>
      {dialog && <Modal title={dialog === "schedule" ? "Xóa lịch học" : "Xóa lớp học phần"} busy={saving}
        onClose={() => setDialog(null)} actions={<>
          <button type="button" className="sl-btn" disabled={saving} onClick={() => setDialog(null)}>Hủy</button>
          {dialog === "warning"
            ? <button type="button" className="sl-btn sl-btn-danger" disabled={!canDeleteSchedule || disabled || locked} onClick={() => setDialog("schedule")}>Xóa lịch học</button>
            : <button type="button" className="sl-btn sl-btn-danger" disabled={saving} onClick={remove}>
              {saving ? "Đang xóa..." : dialog === "schedule" ? "Xác nhận xóa lịch học" : "Xác nhận xóa lớp"}</button>}
        </>}>
        {dialog === "warning" ? <Alert severity="warning">{scheduleWarning}</Alert>
          : dialog === "schedule" ? <p>Xóa toàn bộ lịch học của lớp “{offeringTitle(offering)}”? Lớp học phần vẫn được giữ lại.</p>
            : <p>Xóa lớp học phần “{offeringTitle(offering)}” và các liên kết ghép lớp của lớp này?</p>}
        {error && <Notice error={error} />}
      </Modal>}
    </>;
  }
  return <>
    {canDeleteSchedule && hasSchedule && <button type="button" className={className} disabled={disabled || locked || saving}
      aria-label={`Xóa lịch học ${offeringTitle(offering)}`}
      onClick={() => { setError(""); setDialog("schedule"); }}>Xóa lịch học</button>}
    {canDeleteClass && <button type="button" className={className} disabled={disabled || locked || saving}
      title={locked ? "Không thể xóa lớp học phần đã có buổi xác nhận diễn ra" : "Xóa lớp học phần"}
      aria-label={`Xóa lớp học phần ${offeringTitle(offering)}`}
      onClick={() => { setError(""); setDialog(hasSchedule ? "warning" : "offering"); }}>Xóa lớp</button>}
    {dialog && <Modal title={dialog === "schedule" ? "Xóa lịch học" : "Xóa lớp học phần"} busy={saving}
      onClose={() => setDialog(null)} actions={<>
        <button type="button" className="sl-btn" disabled={saving} onClick={() => setDialog(null)}>Hủy</button>
        {dialog === "warning"
          ? <button type="button" className="sl-btn sl-btn-danger" disabled={!canDeleteSchedule || disabled || locked} onClick={() => setDialog("schedule")}>Xóa lịch học</button>
          : <button type="button" className="sl-btn sl-btn-danger" disabled={saving} onClick={remove}>
            {saving ? "Đang xóa..." : dialog === "schedule" ? "Xác nhận xóa lịch học" : "Xác nhận xóa lớp"}</button>}
      </>}>
      {dialog === "warning" ? <Alert severity="warning">{scheduleWarning}</Alert>
        : dialog === "schedule" ? <p>Xóa toàn bộ lịch học của lớp “{offeringTitle(offering)}”? Lớp học phần vẫn được giữ lại.</p>
          : <p>Xóa lớp học phần “{offeringTitle(offering)}” và các liên kết ghép lớp của lớp này?</p>}
      {error && <Notice error={error} />}
    </Modal>}
  </>;
}
