import { profileCategoryLabel } from "./profileCategories";

export const EXCEL_MIME = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";

export const ADMISSION_IMPORT_HEADERS = [
  "Stt",
  "Chọn",
  "TenNganhHoc",
  "Mã HV",
  "Họ đệm",
  "Tên",
  "Ngày sinh",
  "Giới tính",
  "CMND",
  "Nơi sinh",
  "Điện thoại",
  "Email",
  "Hình thức nhận hồ sơ",
  "Tên quốc tịch",
  "Tên dân tộc",
  "Tôn giáo",
  "Tỉnh (Thành phố)",
  "Phường xã",
  "Trạng Thái học",
  "Năm vào trường",
  "Loại hồ sơ",
  "Ngày nhập học",
  "Ngôn ngữ đào tạo",
  "Miễn Ngoại ngữ",
  "Quyết định CĐH",
  "Đơn dự thi",
  "Sơ yếu lý lịch",
  "Bằng tốt nghiệp ĐH-ThS",
  "Giấy khám sức khoẻ",
  "Ảnh hồ sơ",
  "Học bổ sung",
  "Bảng điểm",
  "ĐT ưu tiên",
  "Nơi làm việc",
  "Nghề nghiệp",
  "Số môn học bổ sung",
  "Trường tốt nghiệp",
  "Hệ tốt nghiệp",
  "Năm tốt nghiệp",
  "Chuyên ngành tốt nghiệp",
  "Loại tốt nghiệp",
  "Điểm TBTHT",
  "Số hiệu văn bằng",
  "Số vào sổ gốc văn bằng",
  "Ghi chú",
];

const VALID_STUDY_STATUSES = [
  "Nộp hồ sơ đầu vào",
  "Đủ điều kiện dự tuyển",
  "Đã trúng tuyển",
  "Không trúng tuyển",
  "Đang học",
  "Bảo lưu",
  "Đang bảo lưu",
  "Bảo lưu quá hạn",
  "Thôi học",
  "Đã thôi học",
  "Đã tốt nghiệp",
  "Xoá tên",
  "Tạm hoãn",
  "Từ chối",
];

const BLOCKED_INITIAL_STATUSES = new Set([
  "Bảo lưu",
  "Đang bảo lưu",
  "Bảo lưu quá hạn",
  "Thôi học",
  "Đã thôi học",
]);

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

const HEADER_ALIASES = new Map([
  ["stt", "ignore"],
  ["chon", "ignore"],
  ["tennganhhoc", "major"],
  ["ten nganh hoc", "major"],
  ["chuyen nganh", "major"],
  ["nganh hoc", "major"],
  ["nganh", "major"],
  ["ma hv", "code"],
  ["ma hoc vien", "code"],
  ["ma ho so", "code"],
  ["ho dem", "lastName"],
  ["ho va ten dem", "lastName"],
  ["ten", "firstName"],
  ["ho va ten", "fullName"],
  ["ho ten", "fullName"],
  ["ngay sinh", "dob"],
  ["gioi tinh", "gender"],
  ["cmnd", "idCard"],
  ["cccd", "idCard"],
  ["cmnd cccd", "idCard"],
  ["so cmnd", "idCard"],
  ["so cccd", "idCard"],
  ["noi sinh", "pob"],
  ["dien thoai", "phone"],
  ["so dien thoai", "phone"],
  ["sdt", "phone"],
  ["email", "email"],
  ["hinh thuc nhan ho so", "receiptType"],
  ["ten quoc tich", "nationality"],
  ["quoc tich", "nationality"],
  ["ten dan toc", "ethnicity"],
  ["dan toc", "ethnicity"],
  ["ton giao", "religion"],
  ["tinh thanh pho", "city"],
  ["tinh tp", "city"],
  ["thanh pho", "city"],
  ["phuong xa", "ward"],
  ["xa phuong", "ward"],
  ["trang thai hoc", "studyStatus"],
  ["trang thai", "studyStatus"],
  ["nam vao truong", "academicYear"],
  ["nam nhap hoc", "academicYear"],
  ["nam hoc", "academicYear"],
  ["loai ho so", "profileCategory"],
  ["ngay nhap hoc", "admissionDate"],
  ["ngon ngu dao tao", "language"],
  ["ngon ngu", "language"],
  ["mien noai ngu", "isExemptForeignLanguage"],
  ["mien ngoai ngu", "isExemptForeignLanguage"],
  ["quyet dinh cdh", "docDecision"],
  ["quyet dinh cu di hoc", "docDecision"],
  ["don du thi", "docApplication"],
  ["don xin du thi", "docApplication"],
  ["so yeu ly lich", "docCurriculumVitae"],
  ["bang tot nghiep dh ths", "docDegree"],
  ["bang tot nghiep", "docDegree"],
  ["giay kham suc khoe", "docHealthCert"],
  ["anh ho so", "docPhoto"],
  ["hoc bo sung", "docSupplement"],
  ["bang diem", "docTranscript"],
  ["dt uu tien", "priorityObject"],
  ["doi tuong uu tien", "priorityObject"],
  ["noi lam viec", "workplace"],
  ["nghe nghiep", "job"],
  ["so mon hoc bo sung", "supplementSubjectsCount"],
  ["truong tot nghiep", "gradSchool"],
  ["he tot nghiep", "gradDegreeType"],
  ["nam tot nghiep", "gradYear"],
  ["chuyen nganh tot nghiep", "gradMajor"],
  ["loai tot nghiep", "gradClassification"],
  ["diem tbtht", "gpa"],
  ["diem tb", "gpa"],
  ["gpa", "gpa"],
  ["so hieu van bang", "diplomaNumber"],
  ["so vao so goc van bang", "registryBookNumber"],
  ["ghi chu", "note"],
]);

const DOCUMENT_FIELDS = [
  "docDecision",
  "docApplication",
  "docCurriculumVitae",
  "docDegree",
  "docHealthCert",
  "docPhoto",
  "docSupplement",
  "docTranscript",
];

function extractCellValue(raw) {
  if (raw == null) return "";
  if (raw instanceof Date) return raw;
  if (typeof raw === "object") {
    if (Array.isArray(raw.richText)) return raw.richText.map((part) => part.text || "").join("");
    if (raw.text != null) return raw.text;
    if (raw.result != null) return raw.result;
    if (raw.hyperlink != null) return raw.text || raw.hyperlink;
  }
  return raw;
}

function cellText(raw) {
  const val = extractCellValue(raw);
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
  const val = extractCellValue(raw);
  if (val == null || val === "") return "";
  if (val instanceof Date) return formatDateIso(val);
  if (typeof val === "number" && Number.isFinite(val) && val > 1000) {
    // Excel serial date (epoch 1899-12-30)
    const utcMs = Math.round((val - 25569) * 86400 * 1000);
    return formatDateIso(new Date(utcMs));
  }
  const text = String(val).trim();
  if (!text) return "";
  const iso = text.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})$/);
  if (iso) {
    return `${iso[1]}-${iso[2].padStart(2, "0")}-${iso[3].padStart(2, "0")}`;
  }
  const dmy = text.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})$/);
  if (dmy) {
    return `${dmy[3]}-${dmy[2].padStart(2, "0")}-${dmy[1].padStart(2, "0")}`;
  }
  return text;
}

function parseBool(raw) {
  const val = extractCellValue(raw);
  if (typeof val === "boolean") return val;
  if (typeof val === "number") return val !== 0;
  const text = normalizeKey(val);
  if (!text) return false;
  return ["1", "true", "x", "co", "yes", "y", "ok", "dat", "du", "check", "checked"].includes(text);
}

function normalizeGender(raw) {
  const text = normalizeKey(raw);
  if (!text) return "";
  if (["nam", "m", "male", "1"].includes(text)) return "Nam";
  if (["nu", "f", "female", "0"].includes(text)) return "Nữ";
  return cellText(raw);
}

function normalizeReceiptType(raw) {
  const text = normalizeKey(raw);
  if (!text) return "";
  if (text.includes("online") || text.includes("truc tuyen")) return "Online";
  if (text.includes("truc tiep")) return "Trực tiếp";
  return cellText(raw);
}

function normalizeStudyStatus(raw) {
  const text = cellText(raw);
  if (!text) return "Nộp hồ sơ đầu vào";
  const key = normalizeKey(text);
  const found = VALID_STUDY_STATUSES.find((status) => normalizeKey(status) === key);
  return found || text;
}

function normalizePhone(raw) {
  const digits = cellText(raw).replace(/[\s.-]+/g, "");
  if (!digits) return "";
  if (/^[1-9][0-9]{8}$/.test(digits)) return `0${digits}`;
  return digits;
}

function normalizeIdCard(raw) {
  return cellText(raw).replace(/[\s.-]+/g, "");
}

function normalizeYear(raw, fallbackYear) {
  const text = cellText(raw).replace(/\.0$/, "");
  if (!text) return fallbackYear ? String(fallbackYear) : "";
  const match = text.match(/\b(19\d{2}|20\d{2})\b/);
  return match ? match[1] : text;
}

async function createWorkbook() {
  const mod = await import("exceljs");
  return new (mod.default || mod).Workbook();
}

export function readAdmissionImportFile(file) {
  if (!/\.xlsx$/i.test(file.name)) {
    throw new Error("Vui lòng chọn file Excel định dạng .xlsx.");
  }
  if (file.size > 15 * 1024 * 1024) {
    throw new Error("File Excel vượt quá 15 MB. Hãy chia nhỏ danh sách để import.");
  }
  if (file.arrayBuffer) return file.arrayBuffer();
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = () => reject(new Error("Không thể đọc file Excel đã chọn."));
    reader.readAsArrayBuffer(file);
  });
}

export async function createAdmissionImportTemplate() {
  const book = await createWorkbook();
  const sheet = book.addWorksheet("HoSoTuyenSinh", { views: [{ state: "frozen", ySplit: 1 }] });
  sheet.columns = ADMISSION_IMPORT_HEADERS.map((header) => ({
    header,
    width: Math.max(14, Math.min(34, header.length + 5)),
  }));
  const headerRow = sheet.getRow(1);
  headerRow.font = { bold: true, color: { argb: "FF102333" } };
  headerRow.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFE8F0F7" } };
  return book.xlsx.writeBuffer();
}

export async function parseAdmissionImportExcel(buffer, { majors = [], profileTypes = [], defaultYear = "", defaultIntakeRound = null } = {}) {
  const book = await createWorkbook();
  try {
    await book.xlsx.load(buffer);
  } catch {
    throw new Error("Không đọc được file Excel. Hãy lưu lại file dưới định dạng .xlsx.");
  }

  const sheet = book.worksheets[0];
  if (!sheet || sheet.rowCount < 2) {
    throw new Error("File Excel không có dữ liệu hồ sơ để import.");
  }

  // Locate header row within the first 10 rows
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
      const mapped = HEADER_ALIASES.get(normalizeKey(label));
      if (mapped && mapped !== "ignore" && !candidateMap.has(colNumber)) {
        candidateMap.set(colNumber, mapped);
      }
    });
    const fieldsFound = new Set(candidateMap.values());
    if (fieldsFound.has("major") || fieldsFound.has("lastName") || fieldsFound.has("firstName") || fieldsFound.has("fullName")) {
      headerRowIndex = r;
      columnMap = candidateMap;
      originalColumns = candidateOriginalCols;
      break;
    }
  }

  if (headerRowIndex < 0 || columnMap.size === 0) {
    throw new Error("Không nhận diện được dòng tiêu đề. Hãy kiểm tra các cột như TenNganhHoc, Họ đệm, Tên...");
  }

  const originalHeaders = originalColumns.map((col) => col.label);

  const majorLookup = new Map();
  for (const major of majors) {
    if (!major?.id) continue;
    const byName = normalizeKey(major.name);
    if (byName && !majorLookup.has(byName)) majorLookup.set(byName, major);
    const byCode = normalizeKey(major.code);
    if (byCode && !majorLookup.has(byCode)) majorLookup.set(byCode, major);
  }

  const previewRows = [];
  const rows = [];
  const errors = [];
  const seenCodes = new Set();

  for (let r = headerRowIndex + 1; r <= sheet.rowCount; r += 1) {
    const row = sheet.getRow(r);
    const rawValues = {};
    let hasAnyValue = false;

    for (const [colNumber, field] of columnMap.entries()) {
      const cellVal = row.getCell(colNumber).value;
      const text = cellText(cellVal);
      if (text !== "") hasAnyValue = true;
      if (rawValues[field] === undefined || rawValues[field] === "") {
        rawValues[field] = cellVal;
      }
    }

    if (!hasAnyValue) continue;

    const originalRowValues = originalColumns.map((col) => cellText(row.getCell(col.colNumber).value));
    const lastName = cellText(rawValues.lastName);
    const firstName = cellText(rawValues.firstName);
    const fullName = cellText(rawValues.fullName) || [lastName, firstName].filter(Boolean).join(" ").trim();
    const majorRaw = cellText(rawValues.major);
    const matchedMajor = majorLookup.get(normalizeKey(majorRaw));
    const code = cellText(rawValues.code).toUpperCase();

    previewRows.push({
      rowNumber: r,
      code: code || "—",
      fullName: fullName || "(Trống)",
      dob: parseDateValue(rawValues.dob) || "—",
      gender: normalizeGender(rawValues.gender) || "—",
      majorName: majorRaw || "—",
      academicYear: normalizeYear(rawValues.academicYear, defaultYear) || "—",
      phone: normalizePhone(rawValues.phone) || "—",
      email: cellText(rawValues.email) || "—",
      studyStatus: normalizeStudyStatus(rawValues.studyStatus),
    });

    const rowErrors = [];
    if (!fullName) rowErrors.push("Thiếu họ tên (Họ đệm / Tên)");
    if (!majorRaw) rowErrors.push("Thiếu chuyên ngành (TenNganhHoc)");
    else if (!matchedMajor) rowErrors.push(`Không tìm thấy chuyên ngành "${majorRaw}" trong danh mục`);
    if (code) {
      if (seenCodes.has(code)) rowErrors.push(`Trùng mã học viên "${code}" trong file Excel`);
      else seenCodes.add(code);
    }

    const idCard = normalizeIdCard(rawValues.idCard);
    if (idCard && !/^[0-9]{9,13}$/.test(idCard)) {
      rowErrors.push(`CMND/CCCD "${idCard}" phải gồm 9–13 chữ số`);
    }

    const phone = normalizePhone(rawValues.phone);
    if (phone && !/^[0-9]{10,11}$/.test(phone)) {
      rowErrors.push(`Số điện thoại "${phone}" phải gồm 10–11 chữ số`);
    }

    const studyStatus = normalizeStudyStatus(rawValues.studyStatus);
    if (!VALID_STUDY_STATUSES.includes(studyStatus)) {
      rowErrors.push(`Trạng thái học "${studyStatus}" không hợp lệ`);
    } else if (BLOCKED_INITIAL_STATUSES.has(studyStatus)) {
      rowErrors.push(`Trạng thái "${studyStatus}" không thể tạo trực tiếp khi import hồ sơ mới`);
    }

    const documents = {};
    for (const docKey of DOCUMENT_FIELDS) {
      if (rawValues[docKey] !== undefined) {
        documents[docKey] = parseBool(rawValues[docKey]);
      }
    }

    const suppRaw = cellText(rawValues.supplementSubjectsCount);
    let supplementSubjectsCount;
    if (suppRaw !== "") {
      const parsedCount = Number(suppRaw.replace(",", "."));
      if (!Number.isInteger(parsedCount) || parsedCount < 0) {
        rowErrors.push(`Số môn học bổ sung "${suppRaw}" phải là số nguyên không âm`);
      } else {
        supplementSubjectsCount = parsedCount;
      }
    }

    if (rowErrors.length > 0) {
      errors.push({
        rowNumber: r,
        fullName: fullName || "(Trống)",
        majorName: majorRaw || "—",
        messages: rowErrors,
        rawValues: originalRowValues,
      });
      continue;
    }

    const trainingLevel = matchedMajor?.program === "doctoral" ? "Tiến sĩ" : "Thạc sĩ";
    const profileCategoryRaw = cellText(rawValues.profileCategory);
    const profileCategory = profileCategoryRaw ? profileCategoryLabel(profileCategoryRaw, profileTypes) : undefined;
    const gpaRaw = cellText(rawValues.gpa);

    const record = {
      rowNumber: r,
      code: cellText(rawValues.code).toUpperCase() || undefined,
      lastName: lastName || undefined,
      firstName: firstName || undefined,
      fullName,
      dob: parseDateValue(rawValues.dob) || undefined,
      gender: normalizeGender(rawValues.gender) || undefined,
      idCard: idCard || undefined,
      pob: cellText(rawValues.pob) || undefined,
      phone: phone || undefined,
      email: cellText(rawValues.email) || undefined,
      receiptType: normalizeReceiptType(rawValues.receiptType) || undefined,
      nationality: cellText(rawValues.nationality) || undefined,
      ethnicity: cellText(rawValues.ethnicity) || undefined,
      religion: cellText(rawValues.religion) || undefined,
      city: cellText(rawValues.city) || undefined,
      ward: cellText(rawValues.ward) || undefined,
      studyStatus,
      academicYear: normalizeYear(rawValues.academicYear, defaultYear) || undefined,
      intakeRound: defaultIntakeRound != null && defaultIntakeRound !== "" ? Number(defaultIntakeRound) : undefined,
      profileCategory,
      admissionDate: parseDateValue(rawValues.admissionDate) || undefined,
      language: cellText(rawValues.language) || undefined,
      isExemptForeignLanguage: rawValues.isExemptForeignLanguage !== undefined ? parseBool(rawValues.isExemptForeignLanguage) : undefined,
      documents: Object.keys(documents).length ? documents : undefined,
      priorityObject: cellText(rawValues.priorityObject) || undefined,
      workplace: cellText(rawValues.workplace) || undefined,
      job: cellText(rawValues.job) || undefined,
      supplementSubjectsCount,
      gradSchool: cellText(rawValues.gradSchool) || undefined,
      gradDegreeType: cellText(rawValues.gradDegreeType) || undefined,
      gradYear: normalizeYear(rawValues.gradYear, "") || undefined,
      gradMajor: cellText(rawValues.gradMajor) || undefined,
      gradClassification: cellText(rawValues.gradClassification) || undefined,
      gpa: gpaRaw ? gpaRaw.replace(",", ".") : undefined,
      diplomaNumber: cellText(rawValues.diplomaNumber) || undefined,
      registryBookNumber: cellText(rawValues.registryBookNumber) || undefined,
      note: cellText(rawValues.note) || undefined,
      trainingLevel,
      majorId: matchedMajor.id,
      majorName: matchedMajor.name,
    };

    // Strip undefined keys for a clean payload
    Object.keys(record).forEach((k) => {
      if (record[k] === undefined) delete record[k];
    });

    rows.push(record);
    if (rows.length > 2000) {
      throw new Error("Mỗi lần import tối đa 2.000 hồ sơ. Vui lòng chia nhỏ file Excel.");
    }
  }

  if (rows.length === 0 && errors.length === 0) {
    throw new Error("Không tìm thấy dòng hồ sơ nào có dữ liệu trong file Excel.");
  }

  return { rows, errors, previewRows, originalHeaders };
}
