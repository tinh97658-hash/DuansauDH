import React from "react";
import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, within } from "@testing-library/react";
import { TableBody, TableCell, TableRow } from "@mui/material";
import ResizableTable from "../../components/ResizableTable";
import useTableColumnFilter from "../../hooks/useTableColumnFilter";

const COLUMNS = [
  { key: "index", label: "STT", width: 50 },
  { key: "code", label: "Mã", width: 120 },
  { key: "name", label: "Tên", width: 200 },
  { key: "city", label: "Tỉnh / Thành phố", width: 180 },
  { key: "actions", label: "Thao tác", width: 90 },
];

const ROWS = [
  { id: "1", code: "001", name: "Phường Lạch Tray", city: "Hải Phòng" },
  { id: "2", code: "002", name: "Phường Cầu Giấy", city: "Hà Nội" },
  { id: "3", code: "003", name: "Xã An Dương", city: "Hải Phòng" },
];

function Harness() {
  const { rows, tableProp } = useTableColumnFilter(ROWS);
  return (
    <ResizableTable columns={COLUMNS} storageKey="test-col-filter" aria-label="Bảng kiểm thử" columnFilter={tableProp}>
      <TableBody>
        {rows.map((r, i) => (
          <TableRow key={r.id}>
            <TableCell>{i + 1}</TableCell>
            <TableCell>{r.code}</TableCell>
            <TableCell>{r.name}</TableCell>
            <TableCell>{r.city}</TableCell>
            <TableCell>Sửa</TableCell>
          </TableRow>
        ))}
      </TableBody>
    </ResizableTable>
  );
}

describe("ResizableTable Excel-style column filter", () => {
  it("opens column popover, filters rows, keeps column header textContent clean, and does not write PII to localStorage", () => {
    const setItemSpy = vi.spyOn(Storage.prototype, "setItem");
    render(<Harness />);

    // Utility columns should NOT have filter buttons; data columns should.
    expect(screen.queryByRole("button", { name: "Lọc cột STT" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Lọc cột Thao tác" })).toBeNull();
    const cityBtn = screen.getByRole("button", { name: "Lọc cột Tỉnh / Thành phố" });

    // Column header textContent remains clean (no stray arrows/labels).
    const headers = screen.getAllByRole("columnheader").map((el) => el.textContent);
    expect(headers).toEqual(["STT", "Mã", "Tên", "Tỉnh / Thành phố", "Thao tác"]);

    // Open popover, uncheck "Hà Nội", click "Áp dụng".
    fireEvent.click(cityBtn);
    const dialog = screen.getByRole("presentation");
    fireEvent.click(within(dialog).getByLabelText(/Hà Nội/i));
    fireEvent.click(within(dialog).getByRole("button", { name: "Áp dụng" }));

    // Only Hải Phòng rows remain.
    expect(screen.getByText("Phường Lạch Tray")).toBeInTheDocument();
    expect(screen.getByText("Xã An Dương")).toBeInTheDocument();
    expect(screen.queryByText("Phường Cầu Giấy")).not.toBeInTheDocument();

    // Active filter bar appears and allows clearing all filters.
    expect(screen.getByText(/Đang lọc \(2\/3 dòng\)/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Xóa tất cả lọc cột" }));
    expect(screen.getByText("Phường Cầu Giấy")).toBeInTheDocument();

    // Security check: filter values ("Hải Phòng", "Hà Nội") must NEVER be persisted to localStorage.
    for (const [, val] of setItemSpy.mock.calls) {
      expect(String(val)).not.toContain("Hải Phòng");
      expect(String(val)).not.toContain("Hà Nội");
    }
    setItemSpy.mockRestore();
  });
});
