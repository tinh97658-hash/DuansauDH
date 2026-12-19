# Page Design Override — Ma trận Lớp học phần (`/masters/course-matrix`)

> **Design Intent:** A high-density, zero-clutter Swiss academic operations board (*Institutional Swiss Slate* + `design-system-claude` flat editorial discipline) that eliminates box-in-box visual noise, maximizes scannable course density, and makes KPI status cards interactive filters.

## Structural Changes (Overriding Legacy Layout)
1. **Interactive KPI Strip (4 compact flat cells):** Connected 4-column bar (`1px solid var(--border-light)`, `border-radius: 4px`, zero shadows) with `tabular-nums` figures (`22px` bold) and clean top/left semantic accent. Clicking `Tổng số lớp học phần`, `Chưa xếp lịch`, or `Đang học / Đã xếp lịch` toggles `scheduleState` directly.
2. **Flattened Workspace Hierarchy (2 levels max, not 4):**
   - Remove outer `10px` rounded shadow box on `.sl-matrix-toolbar` and `.sl-matrix-content`.
   - Cohort sections (`Khóa 2026`, …) use a clean editorial section header bar (`border-bottom: 2px solid var(--secondary)`) instead of a nested bordered box around all cards.
3. **Swiss Offering Card Anatomy (`4px` corners, flat `1px` border, `3px` status left bar):**
   - **Row 1 (Meta/Status):** Status badge (`Chưa xếp lịch` or `Đã diễn ra / Sắp tới`) + `Môn chung` / `GHÉP` tags cleanly aligned.
   - **Row 2 (Primary Identity):** Offering title (`13.5px`, `font-weight: 700`, `color: var(--text-primary)`) + subject code/name (`12px`, `color: var(--text-secondary)`).
   - **Row 3 (Action Footer):** Subtle top hairline divider; `groups · HV` count (`tabular-nums`) on left, compact destructive actions + crisp `Xếp lịch →` CTA on right.
4. **Pivot Matrix View (`Bảng ma trận môn`):**
   - When only 1 cohort column is visible (`visibleCohorts.length === 1`), lay out offerings in a 2–3 column responsive grid rather than stretching a single card to `950px`.
   - Remove floating native `title="Bấm để xem chi tiết"` on invisible overlay buttons.
   - Align table wrapper to `0px` table grid corners and mini-cards to `4px` flat corners.
