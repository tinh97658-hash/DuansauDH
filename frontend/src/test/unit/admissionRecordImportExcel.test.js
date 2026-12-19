import { describe, expect, it } from "vitest";
import ExcelJS from "exceljs";
import { parseAdmissionImportExcel } from "../../features/admission/admissionRecordImportExcel";

describe("parseAdmissionImportExcel", () => {
  it("parses all 46 user-specified columns including blank columns and Miễn Noại ngữ typo", async () => {
    const book = new ExcelJS.Workbook();
    const sheet = book.addWorksheet("Sheet1");
    sheet.addRow([
      "Stt", "Chọn", "TenNganhHoc", "Mã HV", "Họ đệm", "Tên", "", "",
      "Ngày sinh", "Giới tính", "CMND", "Nơi sinh", "Điện thoại", "Email",
      "Hình thức nhận hồ sơ", "Tên quốc tịch", "Tên dân tộc", "Tôn giáo",
      "Tỉnh (Thành phố)", "Phường xã", "Trạng Thái học", "Năm vào trường",
      "Loại hồ sơ", "Ngày nhập học", "Ngôn ngữ đào tạo", "Miễn Noại ngữ",
      "Quyết định CĐH", "Đơn dự thi", "Sơ yếu lý lịch", "Bằng tốt nghiệp ĐH-ThS",
      "Giấy khám sức khoẻ", "Ảnh hồ sơ", "Học bổ sung", "Bảng điểm",
      "ĐT ưu tiên", "Nơi làm việc", "Nghề nghiệp", "Số môn học bổ sung",
      "Trường tốt nghiệp", "Hệ tốt nghiệp", "Năm tốt nghiệp", "Chuyên ngành tốt nghiệp",
      "Loại tốt nghiệp", "Điểm TBTHT", "Số hiệu văn bằng", "Số vào sổ gốc văn bằng", "Ghi chú",
    ]);
    sheet.addRow([
      1, "x", "Công nghệ thông tin", "HV2026001", "Nguyễn Văn", "An", "", "",
      "15/08/1998", "Nam", "031098001234", "Hải Phòng", 912345678, "an.nv@vimaru.edu.vn",
      "Trực tiếp", "Việt Nam", "Kinh", "Không",
      "Thành phố Hải Phòng", "Phường Lạch Tray", "Nộp hồ sơ đầu vào", 2026,
      "Bình thường", "01/09/2026", "Tiếng Việt", "x",
      "x", "Có", 1, true,
      "x", "x", "", "x",
      "Không", "ĐH Hàng hải", "Kỹ sư", 2,
      "Trường ĐH Hàng hải VN", "Chính quy", 2021, "Công nghệ thông tin",
      "Giỏi", "8,25", "SH-12345", "VSG-6789", "Ghi chú mẫu",
    ]);

    const buffer = await book.xlsx.writeBuffer();
    const result = await parseAdmissionImportExcel(buffer, {
      majors: [{ id: "m-cntt", name: "Công nghệ thông tin", program: "masters" }],
      defaultYear: "2026",
    });

    expect(result.errors).toHaveLength(0);
    expect(result.rows).toHaveLength(1);
    expect(result.rows[0]).toMatchObject({
      rowNumber: 2,
      code: "HV2026001",
      lastName: "Nguyễn Văn",
      firstName: "An",
      fullName: "Nguyễn Văn An",
      dob: "1998-08-15",
      gender: "Nam",
      idCard: "031098001234",
      pob: "Hải Phòng",
      phone: "0912345678",
      email: "an.nv@vimaru.edu.vn",
      receiptType: "Trực tiếp",
      nationality: "Việt Nam",
      ethnicity: "Kinh",
      religion: "Không",
      city: "Thành phố Hải Phòng",
      ward: "Phường Lạch Tray",
      studyStatus: "Nộp hồ sơ đầu vào",
      academicYear: "2026",
      profileCategory: "Bình thường",
      admissionDate: "2026-09-01",
      language: "Tiếng Việt",
      isExemptForeignLanguage: true,
      documents: {
        docDecision: true,
        docApplication: true,
        docCurriculumVitae: true,
        docDegree: true,
        docHealthCert: true,
        docPhoto: true,
        docSupplement: false,
        docTranscript: true,
      },
      priorityObject: "Không",
      workplace: "ĐH Hàng hải",
      job: "Kỹ sư",
      supplementSubjectsCount: 2,
      gradSchool: "Trường ĐH Hàng hải VN",
      gradDegreeType: "Chính quy",
      gradYear: "2021",
      gradMajor: "Công nghệ thông tin",
      gradClassification: "Giỏi",
      gpa: "8.25",
      diplomaNumber: "SH-12345",
      registryBookNumber: "VSG-6789",
      note: "Ghi chú mẫu",
      trainingLevel: "Thạc sĩ",
      majorId: "m-cntt",
      majorName: "Công nghệ thông tin",
    });
  });
});
