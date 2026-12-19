import { EXCEL_MIME } from "./importErrorExport";

export { EXCEL_MIME };

function normalizeKey(value) {
  return String(value ?? "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/g, "d")
    .replace(/Đ/g, "D")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

function extractCell(raw) {
  if (raw == null) return "";
  if (raw instanceof Date) return raw;
  if (typeof raw === "object") {
    if (Array.isArray(raw.richText)) return raw.richText.map((p) => p.text || "").join("");
    if (raw.text != null) return raw.text;
    if (raw.result != null) return raw.result;
    if (raw.hyperlink != null) return raw.text || raw.hyperlink;
  }
  return raw;
}

function cellText(raw) {
  const val = extractCell(raw);
  if (val == null || val === "") return "";
  if (val instanceof Date) return formatDateIso(val);
  return String(val).trim();
}

function formatDateIso(date) {
  if (!(date instanceof Date) || Number.isNaN(date.getTime())) return "";
  const y = date.getUTCFullYear();
  const m = String(date.getUTCMonth() + 1).padStart(2, "0");
  const d = String(date.getUTCDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

function parseDateValue(raw) {
  const val = extractCell(raw);
  if (val == null || val === "") return "";
  if (val instanceof Date) return formatDateIso(val);
  if (typeof val === "number" && Number.isFinite(val) && val > 1000) {
    return formatDateIso(new Date(Math.round((val - 25569) * 86400 * 1000)));
  }
  const text = String(val).trim();
  const iso = text.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})$/);
  if (iso) return `${iso[1]}-${iso[2].padStart(2, "0")}-${iso[3].padStart(2, "0")}`;
  const dmy = text.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})$/);
  if (dmy) return `${dmy[3]}-${dmy[2].padStart(2, "0")}-${dmy[1].padStart(2, "0")}`;
  return text;
}

function parseBool(raw) {
  const val = extractCell(raw);
  if (typeof val === "boolean") return val;
  if (typeof val === "number") return val !== 0;
  const text = normalizeKey(val);
  if (!text) return false;
  return ["1", "true", "x", "co", "yes", "y", "ok", "dat", "du"].includes(text);
}

function normalizePhone(raw) {
  const digits = cellText(raw).replace(/[\s.-]+/g, "");
  if (!digits) return "";
  if (/^[1-9][0-9]{8}$/.test(digits)) return `0${digits}`;
  return digits;
}

export function buildCatalogImportSchema({
  showCode = true,
  codeLabel = "Mã",
  nameLabel = "Tên",
  splitPersonName = false,
  parent = null,
  fields = [],
  sortable = false,
}) {
  const cols = [];
  if (showCode) {
    cols.push({ key: "code", label: codeLabel, aliases: [codeLabel, "Mã", "Code"], required: true, type: "code" });
  }
  if (splitPersonName) {
    cols.push({ key: "lastName", label: "Họ đệm", aliases: ["Họ đệm", "Họ và tên đệm"], required: false, type: "text" });
    cols.push({ key: "firstName", label: "Tên", aliases: ["Tên"], required: false, type: "text" });
    cols.push({ key: "name", label: nameLabel, aliases: [nameLabel, "Họ và tên", "Họ tên"], required: false, type: "text", templateHidden: true });
  } else {
    cols.push({ key: "name", label: nameLabel, aliases: [nameLabel, "Tên", "Name"], required: true, type: "text" });
  }
  if (parent) {
    cols.push({
      key: `parent:${parent.field}`,
      fieldKey: parent.field,
      label: parent.label,
      aliases: [parent.label, parent.columnLabel].filter(Boolean),
      required: true,
      type: "parent",
    });
  }
  for (const f of fields) {
    if (f.showInForm === false) continue;
    cols.push({
      key: `field:${f.key}`,
      fieldKey: f.key,
      label: f.label,
      aliases: [f.label],
      required: Boolean(f.required || f.requiredOnCreate),
      type: f.type || "text",
      field: f,
    });
  }
  if (sortable) {
    cols.push({ key: "sortOrder", label: "Thứ tự", aliases: ["Thứ tự", "STT sắp xếp"], required: false, type: "number" });
  }
  return cols;
}

export function readCatalogImportFile(file) {
  if (!/\.xlsx$/i.test(file.name)) throw new Error("Vui lòng chọn file Excel định dạng .xlsx.");
  if (file.size > 10 * 1024 * 1024) throw new Error("File Excel vượt quá 10 MB.");
  if (file.arrayBuffer) return file.arrayBuffer();
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = () => reject(new Error("Không thể đọc file Excel đã chọn."));
    reader.readAsArrayBuffer(file);
  });
}

export async function createCatalogImportTemplate(schema, sheetName = "DanhMuc") {
  const mod = await import("exceljs");
  const book = new (mod.default || mod).Workbook();
  const sheet = book.addWorksheet(sheetName.slice(0, 31), { views: [{ state: "frozen", ySplit: 1 }] });
  const visibleCols = schema.filter((c) => !c.templateHidden);
  sheet.columns = visibleCols.map((col) => ({
    header: col.label,
    width: Math.max(16, Math.min(34, col.label.length + 6)),
  }));
  const headerRow = sheet.getRow(1);
  headerRow.font = { bold: true, color: { argb: "FF102333" } };
  headerRow.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFE8F0F7" } };
  return book.xlsx.writeBuffer();
}

function matchOption(optionsList, rawText) {
  const needle = normalizeKey(rawText);
  if (!needle) return null;
  for (const opt of optionsList || []) {
    const label = typeof opt === "object" ? opt.label : String(opt);
    const value = typeof opt === "object" ? opt.value : opt;
    const rawCode = typeof opt === "object" ? opt.raw?.code || opt.raw?.codeText || "" : "";
    const rawName = typeof opt === "object" ? opt.raw?.name || "" : "";
    if (
      normalizeKey(label) === needle
      || normalizeKey(value) === needle
      || (rawCode && normalizeKey(rawCode) === needle)
      || (rawName && normalizeKey(rawName) === needle)
    ) {
      return value;
    }
  }
  return null;
}

export async function parseCatalogImportExcel(
  buffer,
  {
    schema,
    showCode = true,
    splitPersonName = false,
    activeField = "active",
    parent = null,
    parentOptions = [],
    fieldOptions = {},
    existingRows = [],
    validate = null,
  },
) {
  const mod = await import("exceljs");
  const book = new (mod.default || mod).Workbook();
  try {
    await book.xlsx.load(buffer);
  } catch {
    throw new Error("Không đọc được file Excel. Hãy lưu lại file dưới định dạng .xlsx.");
  }

  const sheet = book.worksheets[0];
  if (!sheet || sheet.rowCount < 2) {
    throw new Error("File Excel không có dữ liệu để import.");
  }

  const aliasToCol = new Map();
  for (const col of schema) {
    for (const alias of col.aliases) {
      aliasToCol.set(normalizeKey(alias), col);
    }
  }

  let headerRowIndex = -1;
  let columnMap = new Map();
  let originalColumns = [];
  const maxScan = Math.min(10, sheet.rowCount);
  for (let r = 1; r <= maxScan; r += 1) {
    const row = sheet.getRow(r);
    const candidateMap = new Map();
    const candidateOriginalCols = [];
    row.eachCell({ includeEmpty: false }, (cell, colNumber) => {
      const label = cellText(cell.value);
      if (label) candidateOriginalCols.push({ colNumber, label });
      const mapped = aliasToCol.get(normalizeKey(label));
      if (mapped && !candidateMap.has(colNumber)) candidateMap.set(colNumber, mapped);
    });
    if (candidateMap.size > 0) {
      headerRowIndex = r;
      columnMap = candidateMap;
      originalColumns = candidateOriginalCols;
      break;
    }
  }

  if (headerRowIndex < 0) {
    throw new Error("Không nhận diện được dòng tiêu đề. Hãy tải file Excel mẫu để đối chiếu tên cột.");
  }

  const originalHeaders = originalColumns.map((col) => col.label);
  const existingCodes = new Set(
    (existingRows || []).map((r) => String(r.code || "").trim().toUpperCase()).filter(Boolean),
  );
  const seenCodes = new Set();

  const previewRows = [];
  const validRows = [];
  const errorRows = [];

  for (let r = headerRowIndex + 1; r <= sheet.rowCount; r += 1) {
    const row = sheet.getRow(r);
    const rawByKey = {};
    let hasAnyValue = false;

    for (const [colNumber, col] of columnMap.entries()) {
      const val = row.getCell(colNumber).value;
      if (cellText(val) !== "") hasAnyValue = true;
      rawByKey[col.key] = val;
    }
    if (!hasAnyValue) continue;

    const originalRowValues = originalColumns.map((col) => cellText(row.getCell(col.colNumber).value));
    const code = showCode ? cellText(rawByKey.code).toUpperCase() : "";
    const fullName = splitPersonName
      ? (cellText(rawByKey.name) || [cellText(rawByKey.lastName), cellText(rawByKey.firstName)].filter(Boolean).join(" ").trim())
      : cellText(rawByKey.name);

    const previewItem = {
      rowNumber: r,
      code: code || "—",
      name: fullName || "(Trống)",
      extra: {},
    };

    const payload = { [activeField]: true };
    if (showCode) payload.code = code;
    payload.name = fullName;

    const messages = [];
    if (showCode && !code) messages.push(`Thiếu ${schema.find((c) => c.key === "code")?.label || "Mã"}`);
    if (!fullName) messages.push(splitPersonName ? "Thiếu Họ đệm / Tên" : `Thiếu ${schema.find((c) => c.key === "name")?.label || "Tên"}`);

    if (showCode && code) {
      if (existingCodes.has(code)) messages.push(`Mã "${code}" đã tồn tại trong danh mục`);
      else if (seenCodes.has(code)) messages.push(`Trùng mã "${code}" ngay trong file Excel`);
      else seenCodes.add(code);
    }

    for (const col of schema) {
      if (col.key === "code" || col.key === "name" || col.key === "lastName" || col.key === "firstName") continue;
      const rawVal = rawByKey[col.key];
      const textVal = cellText(rawVal);
      previewItem.extra[col.key] = textVal || "—";

      if (col.type === "parent" && parent) {
        if (!textVal) {
          messages.push(`Thiếu ${col.label}`);
        } else {
          const matched = matchOption(parentOptions, textVal);
          if (matched == null) messages.push(`Không tìm thấy ${col.label} "${textVal}"`);
          else payload[col.fieldKey] = matched;
        }
        continue;
      }

      if (col.key === "sortOrder") {
        if (textVal !== "") {
          const num = Number(textVal);
          if (!Number.isInteger(num) || num < 0) messages.push("Thứ tự phải là số nguyên không âm");
          else payload.sortOrder = num;
        } else {
          payload.sortOrder = 0;
        }
        continue;
      }

      const f = col.field;
      if (!f) continue;

      if (col.type === "checkbox" || col.type === "boolean") {
        payload[col.fieldKey] = rawVal !== undefined ? parseBool(rawVal) : Boolean(f.defaultValue ?? false);
      } else if (col.type === "number") {
        if (textVal === "") {
          if (col.required) messages.push(`Thiếu ${col.label}`);
          else if (f.defaultValue !== undefined) payload[col.fieldKey] = f.defaultValue;
        } else {
          const num = Number(textVal.replace(",", "."));
          if (!Number.isFinite(num) || (f.min !== undefined && num < f.min)) {
            messages.push(`${col.label} "${textVal}" không hợp lệ${f.min !== undefined ? ` (tối thiểu ${f.min})` : ""}`);
          } else {
            payload[col.fieldKey] = num;
          }
        }
      } else if (col.type === "date") {
        if (textVal === "") {
          if (col.required) messages.push(`Thiếu ${col.label}`);
        } else {
          const parsed = parseDateValue(rawVal);
          if (!/^\d{4}-\d{2}-\d{2}$/.test(parsed)) messages.push(`${col.label} "${textVal}" không đúng định dạng ngày`);
          else payload[col.fieldKey] = parsed;
        }
      } else if (col.type === "select") {
        if (textVal === "") {
          if (col.required) messages.push(`Thiếu ${col.label}`);
        } else {
          const opts = fieldOptions[f.key] || f.options || [];
          const matched = matchOption(opts, textVal);
          if (matched == null) messages.push(`Giá trị "${textVal}" không có trong danh mục ${col.label}`);
          else payload[col.fieldKey] = matched;
        }
      } else if (col.type === "tel") {
        const phone = normalizePhone(rawVal);
        if (!phone && col.required) messages.push(`Thiếu ${col.label}`);
        else if (phone) payload[col.fieldKey] = phone;
      } else {
        if (!textVal && col.required) messages.push(`Thiếu ${col.label}`);
        else if (textVal) payload[col.fieldKey] = textVal;
      }
    }

    if (messages.length === 0 && typeof validate === "function") {
      const customErr = validate(payload);
      if (customErr) messages.push(customErr);
    }

    previewRows.push(previewItem);

    if (messages.length > 0) {
      errorRows.push({
        rowNumber: r,
        code: code || "—",
        name: fullName || "(Trống)",
        messages,
        rawValues: originalRowValues,
      });
    } else {
      validRows.push({
        rowNumber: r,
        code: code || "—",
        name: fullName,
        payload,
        rawValues: originalRowValues,
      });
    }

    if (previewRows.length > 2000) {
      throw new Error("Mỗi lần import tối đa 2.000 dòng. Vui lòng chia nhỏ file Excel.");
    }
  }

  if (previewRows.length === 0) {
    throw new Error("Không tìm thấy dòng dữ liệu nào trong file Excel.");
  }

  return { originalHeaders, previewRows, validRows, errorRows };
}
