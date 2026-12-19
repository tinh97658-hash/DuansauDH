import { jest } from "@jest/globals";
import { MastersService } from "../../src/masters/masters.service.js";
import { Op } from "sequelize";
import { admissionLearnerWhere } from "../../src/plan/admission-learner-policy.js";

/**
 * Unit tests for MastersService student-assignment operations:
 * - assignMembers (transaction, kiểm tra điều kiện học viên, sĩ số)
 * - autoAssign (chia đều, cùng phạm vi ngành/năm/kỳ, ≥2 nhóm)
 */
const buildService = () => {
  const classGroups = { findOne: jest.fn(), findAll: jest.fn(), findByPk: jest.fn(), create: jest.fn() };
  const classGroupMembers = { count: jest.fn(), destroy: jest.fn(), bulkCreate: jest.fn(), findAll: jest.fn(), findOne: jest.fn() };
  const admissionRecords = { findAll: jest.fn(), findByPk: jest.fn(), create: jest.fn(), update: jest.fn() };
  const students = { findAll: jest.fn() };
  const majors = { findByPk: jest.fn() };
  const sequelize = {
    query: jest.fn().mockResolvedValue([]),
    transaction: jest.fn((cb: (tx: unknown) => Promise<unknown>) => cb({ LOCK: { UPDATE: "UPDATE" } })),
  };
  const classGroupsService = { create: jest.fn() };
  const service = new MastersService(
    classGroups as never,
    classGroupMembers as never,
    admissionRecords as never,
    students as never,
    majors as never,
    sequelize as never,
    classGroupsService as never,
  );
  return { service, classGroups, classGroupMembers, admissionRecords, majors, classGroupsService, sequelize };
};

const openGroup = {
  id: "g1",
  program: "masters",
  status: "open",
  academicYear: "2026",
  majorId: null,
  maxStudents: 40,
  name: "Nhóm 1",
};

describe("MastersService.assignMembers", () => {
  it.each(["Nộp hồ sơ đầu vào", "Không trúng tuyển", "Đủ điều kiện dự tuyển", null])(
    "rejects unapproved %s records even if tuition is paid", async (studyStatus) => {
      const { service, classGroups, admissionRecords, classGroupMembers } = buildService();
      classGroups.findOne.mockResolvedValue(openGroup);
      admissionRecords.findAll.mockImplementation(async ({ where }: any) => {
        expect(where[Op.or]).toEqual([{ status: "approved" }, { studyStatus: { [Op.in]: ["Đã trúng tuyển", "Đang học"] } }]);
        const record = { id: "a1", studyStatus, status: "pending", extraData: { tuitionPayment: { paid: true } } };
        return record.status === where[Op.or][0].status || where[Op.or][1].studyStatus[Op.in].includes(record.studyStatus) ? [record] : [];
      });
      await expect(service.assignMembers("g1", { admissionRecordIds: ["a1"] })).rejects.toThrow("không đủ điều kiện");
      expect(classGroupMembers.bulkCreate).not.toHaveBeenCalled();
    },
  );
  it.each([
    { status: "pending", studyStatus: "Đã trúng tuyển" },
    { status: "approved", studyStatus: "Nộp hồ sơ đầu vào" },
    { status: "approved", studyStatus: "Tạm hoãn" },
  ])("assigns unpaid learners matching the learner list: %j", async (record) => {
    const { service, classGroups, admissionRecords, classGroupMembers } = buildService();
    classGroups.findOne.mockResolvedValue(openGroup);
    admissionRecords.findAll.mockImplementation(async ({ where }: any) => {
      expect(where.studyStatus).toEqual(admissionLearnerWhere(true).studyStatus);
      return record.status === where[Op.or][0].status || where[Op.or][1].studyStatus[Op.in].includes(record.studyStatus)
        ? [{ ...record, id: "a1", extraData: { tuitionPayment: { paid: false } } }] : [];
    });
    classGroupMembers.findAll.mockResolvedValue([]);
    classGroupMembers.count.mockResolvedValue(0);
    classGroupMembers.bulkCreate.mockResolvedValue([{}]);
    await expect(service.assignMembers("g1", { admissionRecordIds: ["a1"] })).resolves.toMatchObject({ count: 1 });
    expect(classGroupMembers.bulkCreate).toHaveBeenCalled();
    expect(admissionRecords.update).toHaveBeenCalledWith({ studyStatus: expect.objectContaining({ val: expect.stringContaining("tuitionPayment") }) },
      expect.objectContaining({ where: { id: { [Op.in]: ["a1"] } } }));
  });
  it("assigns eligible students to an open group inside a transaction", async () => {
    const { service, classGroups, classGroupMembers, admissionRecords } = buildService();
    classGroups.findOne.mockResolvedValue(openGroup);
    admissionRecords.findAll.mockResolvedValue([{ id: "a1", studentId: "s1" }]);
    classGroupMembers.findAll.mockResolvedValue([]);
    classGroupMembers.count.mockResolvedValue(0);
    classGroupMembers.bulkCreate.mockResolvedValue([{}]);

    const result = await service.assignMembers("g1", { admissionRecordIds: ["a1"] });

    expect(classGroupMembers.destroy).not.toHaveBeenCalled();
    expect(classGroupMembers.bulkCreate).toHaveBeenCalledWith(
      expect.arrayContaining([expect.objectContaining({ classGroupId: "g1", admissionRecordId: "a1", studentId: "s1" })]),
      expect.anything(),
    );
    expect(result.count).toBe(1);
    expect(admissionRecords.findAll).toHaveBeenCalledWith(expect.objectContaining({
      where: expect.objectContaining({ [Op.or]: [{ status: "approved" }, { studyStatus: { [Op.in]: ["Đã trúng tuyển", "Đang học"] } }], trainingLevel: "Thạc sĩ", academicYear: "2026" }),
      lock: "UPDATE",
    }));
  });

  it("rejects a student who already belongs to another class", async () => {
    const { service, classGroups, classGroupMembers, admissionRecords } = buildService();
    classGroups.findOne.mockResolvedValue(openGroup);
    admissionRecords.findAll.mockResolvedValue([{ id: "a1", studentId: "s1" }]);
    classGroupMembers.findAll.mockResolvedValue([{
      classGroupId: "g2",
      classGroup: { id: "g2", code: "N02", name: "Nhóm 2" },
    }]);

    await expect(service.assignMembers("g1", { admissionRecordIds: ["a1"] }))
      .rejects.toThrow('đã được phân vào lớp "Nhóm 2"');
    expect(classGroupMembers.bulkCreate).not.toHaveBeenCalled();
    expect(classGroupMembers.destroy).not.toHaveBeenCalled();
  });

  it("rejects when an admission record is not eligible (wrong major/level/year/status)", async () => {
    const { service, classGroups, admissionRecords, classGroupMembers } = buildService();
    classGroups.findOne.mockResolvedValue(openGroup);
    // None of the requested records match the eligibility criteria.
    admissionRecords.findAll.mockResolvedValue([]);

    await expect(service.assignMembers("g1", { admissionRecordIds: ["a1"] }))
      .rejects.toThrow("Danh sách có học viên không đủ điều kiện");
    expect(classGroupMembers.bulkCreate).not.toHaveBeenCalled();
  });

  it("rejects when adding the students would exceed maxStudents", async () => {
    const { service, classGroups, admissionRecords, classGroupMembers } = buildService();
    classGroups.findOne.mockResolvedValue(openGroup);
    admissionRecords.findAll.mockResolvedValue([
      { id: "a1", studentId: null },
      { id: "a2", studentId: null },
      { id: "a3", studentId: null },
    ]);
    classGroupMembers.findAll.mockResolvedValue([]);
    // 38 current + 3 new = 41 > maxStudents 40
    classGroupMembers.count.mockResolvedValue(38);

    await expect(service.assignMembers("g1", { admissionRecordIds: ["a1", "a2", "a3"] }))
      .rejects.toThrow("chỉ còn");
    expect(classGroupMembers.bulkCreate).not.toHaveBeenCalled();
  });
});

describe("MastersService.autoAssign", () => {
  it("sorts by name and distributes contiguous balanced blocks", async () => {
    const { service, classGroups, classGroupMembers, admissionRecords } = buildService();
    const g1 = { ...openGroup, code: "N01" };
    const g2 = { ...openGroup, id: "g2", code: "N02" };
    const g3 = { ...openGroup, id: "g3", code: "N03" };
    classGroups.findAll.mockResolvedValue([g1, g2, g3]);
    admissionRecords.findAll.mockResolvedValue([
      { id: "a5", studentId: null, firstName: "E", fullName: "Học viên E" },
      { id: "a1", studentId: null, firstName: "A", fullName: "Học viên A" },
      { id: "a4", studentId: null, firstName: "D", fullName: "Học viên D" },
      { id: "a2", studentId: null, firstName: "B", fullName: "Học viên B" },
      { id: "a3", studentId: null, firstName: "C", fullName: "Học viên C" },
    ]);
    classGroupMembers.findAll.mockResolvedValue([]);
    classGroupMembers.count.mockResolvedValue(0);
    classGroupMembers.bulkCreate.mockResolvedValue([{}]);

    const result = await service.autoAssign({
      classGroupIds: ["g1", "g2", "g3"],
      admissionRecordIds: ["a1", "a2", "a3", "a4", "a5"],
      method: "alphabetical",
    });

    const memberships = classGroupMembers.bulkCreate.mock.calls[0][0];
    expect(memberships.map((item: { classGroupId: string; admissionRecordId: string }) => [item.classGroupId, item.admissionRecordId])).toEqual([
      ["g1", "a1"], ["g1", "a2"],
      ["g2", "a3"], ["g2", "a4"],
      ["g3", "a5"],
    ]);
    expect(result.distributed.map((item: { count: number }) => item.count)).toEqual([2, 2, 1]);
    expect(admissionRecords.findAll).toHaveBeenCalledWith(expect.objectContaining({ where: expect.objectContaining({ [Op.or]: [{ status: "approved" }, { studyStatus: { [Op.in]: ["Đã trúng tuyển", "Đang học"] } }] }) }));
  });

  it("fills groups to capacity in order for fill-first", async () => {
    const { service, classGroups, classGroupMembers, admissionRecords } = buildService();
    const groups = [
      { ...openGroup, code: "N01" },
      { ...openGroup, id: "g2", code: "N02" },
      { ...openGroup, id: "g3", code: "N03" },
    ];
    classGroups.findAll.mockResolvedValue(groups);
    admissionRecords.findAll.mockResolvedValue(Array.from({ length: 50 }, (_, index) => ({
      id: `a${index + 1}`,
      studentId: null,
      firstName: String(index + 1).padStart(2, "0"),
      fullName: `Học viên ${index + 1}`,
    })));
    classGroupMembers.findAll.mockResolvedValue([]);
    classGroupMembers.count.mockResolvedValue(0);
    classGroupMembers.bulkCreate.mockResolvedValue([{}]);

    const result = await service.autoAssign({
      classGroupIds: groups.map((group) => group.id),
      admissionRecordIds: Array.from({ length: 50 }, (_, index) => `a${index + 1}`),
      method: "fill_first",
    });

    expect(result.distributed.map((item: { count: number }) => item.count)).toEqual([40, 10, 0]);
  });

  it("uses exact custom block counts", async () => {
    const { service, classGroups, classGroupMembers, admissionRecords } = buildService();
    const groups = [
      { ...openGroup, code: "N01" },
      { ...openGroup, id: "g2", code: "N02" },
      { ...openGroup, id: "g3", code: "N03" },
    ];
    classGroups.findAll.mockResolvedValue(groups);
    admissionRecords.findAll.mockResolvedValue(Array.from({ length: 6 }, (_, index) => ({
      id: `a${index + 1}`,
      studentId: null,
      firstName: String(index + 1),
      fullName: `Học viên ${index + 1}`,
    })));
    classGroupMembers.findAll.mockResolvedValue([]);
    classGroupMembers.count.mockResolvedValue(0);
    classGroupMembers.bulkCreate.mockResolvedValue([{}]);

    const result = await service.autoAssign({
      classGroupIds: groups.map((group) => group.id),
      admissionRecordIds: Array.from({ length: 6 }, (_, index) => `a${index + 1}`),
      method: "custom",
      targetCounts: [3, 2, 1],
    });

    expect(result.distributed.map((item: { count: number }) => item.count)).toEqual([3, 2, 1]);
  });

  it("does not redistribute students who already have a class", async () => {
    const { service, classGroups, classGroupMembers, admissionRecords } = buildService();
    const g1 = { ...openGroup, code: "N01" };
    const g2 = { ...openGroup, id: "g2", code: "N02" };
    classGroups.findAll.mockResolvedValue([g1, g2]);
    admissionRecords.findAll.mockResolvedValue([
      { id: "a1", studentId: null, firstName: "An", fullName: "Nguyễn Văn An" },
    ]);
    classGroupMembers.findAll.mockResolvedValue([{
      classGroupId: "g1",
      classGroup: { id: "g1", code: "N01", name: "Nhóm 1" },
    }]);

    await expect(service.autoAssign({
      classGroupIds: ["g1", "g2"],
      admissionRecordIds: ["a1"],
    })).rejects.toThrow('đã được phân vào lớp "Nhóm 1"');
    expect(classGroupMembers.bulkCreate).not.toHaveBeenCalled();
    expect(classGroupMembers.destroy).not.toHaveBeenCalled();
  });

  it("requires at least 2 target groups", async () => {
    const { service } = buildService();

    await expect(service.autoAssign({ classGroupIds: ["g1"], admissionRecordIds: ["a1"] }))
      .rejects.toThrow("Vui lòng chọn ít nhất 2 nhóm học phần.");
  });

  it("rejects groups that are not in the same major/year scope", async () => {
    const { service, classGroups } = buildService();
    const g1 = { ...openGroup, code: "N01" };
    const g2 = { ...openGroup, id: "g2", code: "N02", academicYear: "2025" };
    classGroups.findAll.mockResolvedValue([g1, g2]);

    await expect(service.autoAssign({
      classGroupIds: ["g1", "g2"],
      admissionRecordIds: ["a1", "a2"],
    })).rejects.toThrow("Các nhóm phải cùng chuyên ngành");
  });
});

describe("MastersService assignment lists", () => {
  it("returns unassigned learners regardless of tuition using the learner-list scope", async () => {
    const { service, admissionRecords, classGroupMembers } = buildService();
    const records = [
      { id: "free", studyStatus: "Đang học", note: "Ghi chú hồ sơ", gender: null },
      { id: "paid", studyStatus: "Đang học", extraData: { tuitionPayment: { paid: true } } },
      { id: "unpaid", studyStatus: "Đang học", extraData: { tuitionPayment: { paid: false } } },
      { id: "assigned", studyStatus: "Đang học" },
      { id: "same-student", studentId: "s1", studyStatus: "Đang học" },
      { id: "paused", studyStatus: "Bảo lưu", status: "approved" },
      { id: "admitted", studyStatus: "Đã trúng tuyển", status: "approved" },
      { id: "pending", studyStatus: "Nộp hồ sơ đầu vào", status: "pending" },
    ];
    admissionRecords.findAll.mockImplementation(async ({ where }: any) => {
      expect(where).toEqual({ trainingLevel: "Thạc sĩ", ...admissionLearnerWhere(true), academicYear: "2026" });
      return records.filter((record) => (record.status === where[Op.or][0].status || where[Op.or][1].studyStatus[Op.in].includes(record.studyStatus))
        && (record.studyStatus == null || !where.studyStatus[Op.or][0][Op.notIn].includes(record.studyStatus)));
    });
    const classGroup = { id: "other-year", code: "OLD", name: "Lớp cũ" };
    classGroupMembers.findAll.mockResolvedValue([
      { id: "member1", admissionRecordId: "assigned", classGroup },
      { id: "member2", studentId: "s1", classGroup },
    ]);
    expect(await service.listEligibleStudents(undefined, "2026")).toEqual([
      expect.objectContaining({ id: "free", studyStatus: "Đã trúng tuyển", tuitionPaid: false, note: "Ghi chú hồ sơ", gender: "", assignedGroup: null }),
      expect.objectContaining({ id: "paid", tuitionPaid: true, assignedGroup: null }),
      expect.objectContaining({ id: "unpaid", tuitionPaid: false, assignedGroup: null }),
      expect.objectContaining({ id: "admitted", tuitionPaid: false, assignedGroup: null }),
    ]);
  });

  it("minimizes admission PII in class list and includes admission tuition data in class detail", async () => {
    const { service, classGroups } = buildService();
    classGroups.findAll.mockResolvedValue([]);
    classGroups.findOne.mockResolvedValue({ get: () => ({ id: "g1", members: [] }) });
    await service.listClassGroups(); await service.getClassGroup("g1");
    const listMembers = (classGroups.findAll.mock.calls[0][0] as any).include.find((item: any) => item.as === "members");
    const listAttrs = listMembers.include.find((item: any) => item.as === "admissionRecord").attributes;
    expect(listAttrs).toEqual(expect.arrayContaining(["id", "code", "fullName", "gender", "note"]));
    expect(listAttrs).not.toEqual(expect.arrayContaining(["extraData"]));

    const detailMembers = (classGroups.findOne.mock.calls[0][0] as any).include.find((item: any) => item.as === "members");
    const detailAttrs = detailMembers.include.find((item: any) => item.as === "admissionRecord").attributes;
    expect(detailAttrs).toEqual(expect.arrayContaining(["extraData", "note"]));
  });
});

describe("MastersService.batchCreateClassGroups", () => {
  it("uses the edited template and fills gaps in its codes", async () => {
    const { service, classGroups, majors, classGroupsService } = buildService();
    majors.findByPk.mockResolvedValue({ id: "major-1", active: true, program: "masters", code: "QLCVATHH" });
    classGroups.findAll.mockResolvedValue([]);
    classGroupsService.create.mockImplementation(async (row: unknown) => row);
    await service.batchCreateClassGroups({
      codePrefix: "NH26", namePrefix: "QLCVATHH 2026.", nameTemplate: "QLCVATHH 2026.{n}",
      count: 2, startIndex: 1, nameIndexes: [1, 4], codeStartIndex: 4,
      majorId: "major-1", curriculumId: "curriculum-1", academicYear: "2026", maxStudents: 40,
    });
    expect(classGroupsService.create).toHaveBeenNthCalledWith(1,
      expect.objectContaining({ name: "QLCVATHH 2026.1", code: "QLCVATHH 2026.1", groupNumber: null }), expect.anything());
    expect(classGroupsService.create).toHaveBeenNthCalledWith(2,
      expect.objectContaining({ name: "QLCVATHH 2026.4", code: "QLCVATHH 2026.4", groupNumber: null }), expect.anything());
  });

  it("uses the edited template for both code and name", async () => {
    const { service, classGroups, majors, classGroupsService } = buildService();
    majors.findByPk.mockResolvedValue({ id: "major-1", active: true, program: "masters", code: "QLCVATHH" });
    classGroups.findAll.mockResolvedValue([]);
    classGroupsService.create.mockImplementation(async (row: unknown) => row);

    await service.batchCreateClassGroups({
      codePrefix: "NH26",
      namePrefix: "QLCVATHH2026.",
      nameTemplate: "QLCVATHH2026.{n}",
      count: 2,
      startIndex: 1,
      codeStartIndex: 2,
      majorId: "major-1",
      curriculumId: "curriculum-1",
      academicYear: "2026",
      maxStudents: 40,
    });

    expect(classGroupsService.create).toHaveBeenNthCalledWith(1,
      expect.objectContaining({ code: "QLCVATHH2026.1", name: "QLCVATHH2026.1", groupNumber: null }), expect.anything());
    expect(classGroupsService.create).toHaveBeenNthCalledWith(2,
      expect.objectContaining({ code: "QLCVATHH2026.2", name: "QLCVATHH2026.2", groupNumber: null }), expect.anything());
  });

  it("keeps automatic codes when the template is omitted or unchanged", async () => {
    const { service, classGroups, majors, classGroupsService } = buildService();
    majors.findByPk.mockResolvedValue({ id: "major-1", active: true, program: "masters", code: "CNTT" });
    classGroups.findAll.mockResolvedValue([]);
    classGroupsService.create.mockImplementation(async (row: unknown) => row);
    for (const nameTemplate of [undefined, "CNTT 2026.2.{n}"]) {
      await service.batchCreateClassGroups({
        count: 1, majorId: "major-1", curriculumId: "curriculum-1",
        academicYear: "2026", intakeRound: 2, maxStudents: 40, nameTemplate,
      });
    }
    expect(classGroupsService.create).toHaveBeenCalledTimes(2);
    for (const [row] of classGroupsService.create.mock.calls) {
      expect(row).toEqual(expect.objectContaining({ code: "CNTT 2026.2.1", name: "CNTT 2026.2.1", groupNumber: 1 }));
    }
  });

  it("rejects invalid or oversized custom codes before saving", async () => {
    const { service, majors, classGroups, classGroupsService } = buildService();
    majors.findByPk.mockResolvedValue({ id: "major-1", active: true, program: "masters", code: "CNTT" });
    classGroups.findAll.mockResolvedValue([]);
    for (const nameTemplate of ["", "LOP", "{n}-{n}", `${"X".repeat(100)}{n}`]) {
      await expect(service.batchCreateClassGroups({
        count: 1, majorId: "major-1", curriculumId: "curriculum-1",
        academicYear: "2026", maxStudents: 40, nameTemplate,
      })).rejects.toThrow();
    }
    expect(classGroupsService.create).not.toHaveBeenCalled();
  });

  it("creates empty groups without assigning students", async () => {
    const { service, classGroups, classGroupMembers, majors, classGroupsService } = buildService();
    const g1 = { ...openGroup, id: "g1", code: "26CNTT01", name: "CNTT2026.01" };
    const g2 = { ...openGroup, id: "g2", code: "26CNTT02", name: "CNTT2026.02" };
    majors.findByPk.mockResolvedValue({ id: "major-1", active: true, program: "masters", code: "QLCVATHH" });
    classGroups.findAll
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([]);
    classGroupsService.create.mockResolvedValueOnce(g1).mockResolvedValueOnce(g2);
    const result = await service.batchCreateClassGroups({
      codePrefix: "26CNTT",
      namePrefix: "CNTT2026.",
      nameTemplate: "CNTT2026.{n}",
      count: 2,
      startIndex: 1,
      majorId: "major-1",
      academicYear: "2026",
      maxStudents: 40,
      status: "open",
    });

    const transaction = classGroupsService.create.mock.calls[0][1];
    expect(classGroupsService.create).toHaveBeenNthCalledWith(2, expect.anything(), transaction);
    expect(classGroupMembers.bulkCreate).not.toHaveBeenCalled();
    expect(result).toEqual(expect.objectContaining({ success: true, count: 2, groups: [g1, g2] }));
  });
});
