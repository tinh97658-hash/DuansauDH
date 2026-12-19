import { BadRequestException } from "@nestjs/common";
import { jest } from "@jest/globals";
import { Op } from "sequelize";
import { PlanService } from "../../src/plan/plan.service.js";

const buildService = () => {
  const majors = { findByPk: jest.fn() };
  const admissionRecords = { create: jest.fn(), findByPk: jest.fn() };
  const service = new PlanService(
    {} as never,
    {} as never,
    {} as never,
    majors as never,
    admissionRecords as never,
    {} as never,
    {} as never,
    {} as never,
    {} as never,
    {} as never,
  );
  return { service, majors, admissionRecords };
};

describe("PlanService admission major synchronization", () => {
  it("checks the major on the save transaction so scoped profile updates cannot wait on their own lock", async () => {
    const transaction = { LOCK: { UPDATE: 'UPDATE' } };
    const major = { id: 'major-1', name: 'Công nghệ thông tin', program: 'masters', active: true };
    const record = { id: 'record-1', majorId: major.id, trainingLevel: 'Thạc sĩ', status: 'pending', studyStatus: 'Nộp hồ sơ đầu vào', update: jest.fn().mockResolvedValue(undefined) };
    const majors = { findByPk: jest.fn(async (_id: string, options: any) => {
      // A separate scoped transaction would wait for the lock already held by save.
      if (options?.transaction !== transaction) throw new Error('Major lookup escaped the save transaction');
      return major;
    }) };
    const records = { findByPk: jest.fn().mockResolvedValue(record) };
    const db = { query: jest.fn().mockResolvedValue([]), transaction: jest.fn(async (work: any) => work(transaction)) };
    const evaluation = { guardRecordUpdate: jest.fn().mockResolvedValue(undefined) };
    const service = new PlanService({} as never, {} as never, {} as never, majors as never, records as never,
      db as never, {} as never, {} as never, {} as never, {} as never, evaluation as never);
    await service.updateAdmissionRecord(record.id, { majorId: major.id, trainingLevel: 'Thạc sĩ', firstName: 'An' });
    expect(db.transaction).toHaveBeenCalledTimes(1);
    expect(majors.findByPk).toHaveBeenCalledWith(major.id, { transaction });
    expect(evaluation.guardRecordUpdate).toHaveBeenCalledWith(record, expect.anything(), transaction);
    expect(record.update).toHaveBeenCalledWith(expect.objectContaining({ majorName: major.name }), { transaction });
    expect(records.findByPk).toHaveBeenLastCalledWith(record.id, expect.objectContaining({ transaction }));
  });

  it("stores the canonical catalog name instead of trusting the client", async () => {
    const { service, majors, admissionRecords } = buildService();
    majors.findByPk.mockResolvedValue({
      id: "4f38b512-d324-47f9-8815-9f23bb9bd332",
      name: "Khoa học hàng hải",
      program: "masters",
      active: true,
    });
    admissionRecords.create.mockResolvedValue({ id: "record-1" });
    admissionRecords.findByPk.mockResolvedValue({ id: "record-1" });

    await service.createAdmissionRecord({
      fullName: "Nguyễn Văn A",
      trainingLevel: "Thạc sĩ",
      majorId: "4f38b512-d324-47f9-8815-9f23bb9bd332",
      majorName: "Tên cũ từ trình duyệt",
    });

    expect(admissionRecords.create).toHaveBeenCalledWith(expect.objectContaining({
      majorId: "4f38b512-d324-47f9-8815-9f23bb9bd332",
      majorName: "Khoa học hàng hải",
    }));
  });

  it("rejects a doctoral major for a masters admission record", async () => {
    const { service, majors, admissionRecords } = buildService();
    majors.findByPk.mockResolvedValue({
      id: "950e8e64-39d9-4641-a411-080753be31f9",
      name: "Khoa học hàng hải (Tiến sĩ)",
      program: "doctoral",
      active: true,
    });

    await expect(service.createAdmissionRecord({
      fullName: "Nguyễn Văn A",
      trainingLevel: "Thạc sĩ",
      majorId: "950e8e64-39d9-4641-a411-080753be31f9",
    })).rejects.toBeInstanceOf(BadRequestException);
    expect(admissionRecords.create).not.toHaveBeenCalled();
  });

  it("rejects an inactive major", async () => {
    const { service, majors } = buildService();
    majors.findByPk.mockResolvedValue({
      id: "4f38b512-d324-47f9-8815-9f23bb9bd332",
      name: "Ngành ngừng sử dụng",
      program: "masters",
      active: false,
    });

    await expect(service.createAdmissionRecord({
      fullName: "Nguyễn Văn A",
      trainingLevel: "Thạc sĩ",
      majorId: "4f38b512-d324-47f9-8815-9f23bb9bd332",
    })).rejects.toThrow("Chuyên ngành đã chọn không tồn tại hoặc đã ngừng sử dụng");
  });
});

describe("PlanService admission record pagination", () => {
  it("applies the assigned-group filter before pagination and to every count", async () => {
    const records = { findAndCountAll: jest.fn().mockResolvedValue({ rows: [], count: 0 }), count: jest.fn().mockResolvedValue(0) };
    const service = new PlanService({} as never, {} as never, {} as never, {} as never, records as never, {} as never, {} as never, {} as never, {} as never, {} as never);
    const groupId = "cd057d57-bac6-4256-ad7b-40995259b33d";
    await service.listAdmissionRecords(undefined, "Thạc sĩ", "2026", undefined, undefined, "An", "2", "15", undefined, true, "learners", groupId);
    const query = records.findAndCountAll.mock.calls[0][0] as any;
    const groupFilter = query.where[Op.and].find((entry: any) => entry.val?.includes("membership.class_group_id"));
    expect(groupFilter.val).toContain(groupId);
    expect(groupFilter.val).toContain('membership.admission_record_id = "AdmissionRecord"."id"');
    expect(groupFilter.val).toContain('membership.student_id = "AdmissionRecord"."student_id"');
    expect(query.offset).toBe(15);
    for (const [countQuery] of records.count.mock.calls as any) {
      expect(countQuery.where[Op.and][0]).toBe(query.where);
    }
    await expect(service.listAdmissionRecords(undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined, false, "learners", "invalid-group")).rejects.toBeInstanceOf(BadRequestException);
  });

  it("keeps admitted and studying learners together and excludes them from applications without losing the search filter", async () => {
    const records = { findAndCountAll: jest.fn().mockResolvedValue({ rows: [], count: 0 }), count: jest.fn().mockResolvedValue(0) };
    const service = new PlanService({} as never, {} as never, {} as never, {} as never, records as never, {} as never, {} as never, {} as never, {} as never, {} as never);
    await service.listAdmissionRecords(undefined, "Thạc sĩ", "2026", undefined, undefined, "An", "1", "15", undefined, false, "learners");
    const learnerWhere = (records.findAndCountAll.mock.calls[0][0] as any).where;
    const learnerOrder = (records.findAndCountAll.mock.calls[0][0] as any).order;
    expect(learnerOrder[0][0].val).toContain('"major_name"');
    expect(learnerOrder[0][0].val).toContain('COLLATE "vi-x-icu"');
    expect(learnerOrder[1][0].val).toContain('"first_name"');
    expect(learnerOrder[1][0].val).toContain('"full_name"');
    expect(learnerOrder.slice(-2)).toEqual([["code", "ASC"], ["id", "ASC"]]);
    expect(learnerWhere[Op.and][0][Op.or]).toEqual([
      { status: "approved" }, { studyStatus: { [Op.in]: ["Đã trúng tuyển", "Đang học"] } },
    ]);
    expect(learnerWhere[Op.or]).toContainEqual({ fullName: { [Op.iLike]: "%An%" } });
    expect(learnerWhere[Op.and][1][Op.or][0].studyStatus[Op.notIn]).toEqual(expect.arrayContaining(["Bảo lưu", "Đang bảo lưu", "Bảo lưu quá hạn", "Thôi học", "Đã thôi học", "Tạm hoãn", "Từ chối"]));
    await service.listAdmissionRecords(undefined, undefined, "2026", undefined, undefined, undefined, "1", "15", undefined, false, "applications");
    const applicationWhere = (records.findAndCountAll.mock.calls[1][0] as any).where;
    expect((records.findAndCountAll.mock.calls[1][0] as any).order).toEqual([["createdAt", "DESC"], ["id", "DESC"]]);
    expect(applicationWhere[Op.and][0].status[Op.ne]).toBe("approved");
    expect(applicationWhere[Op.and][1][Op.or][0].studyStatus[Op.notIn]).toEqual(["Đã trúng tuyển", "Đang học"]);
    expect(applicationWhere[Op.and][1][Op.or][1].studyStatus[Op.is]).toBeNull();
  });
  it("includes every managed study status independently of approval or a leave record and keeps pagination/search", async () => {
    const records = { findAndCountAll: jest.fn().mockResolvedValue({ rows: [], count: 0 }), count: jest.fn().mockResolvedValue(0) };
    const service = new PlanService({} as never, {} as never, {} as never, {} as never, records as never, {} as never, {} as never, {} as never, {} as never, {} as never);
    await service.listAdmissionRecords(undefined, "Tiến sĩ", undefined, "Thôi học", undefined, "HV001", "2", "20", undefined, false, "study-management");
    const query = records.findAndCountAll.mock.calls[0][0] as any;
    expect(query.where.trainingLevel).toBe("Thạc sĩ");
    expect(query.where[Op.and][0].studyStatus[Op.in]).toEqual(expect.arrayContaining(["Bảo lưu", "Đang bảo lưu", "Bảo lưu quá hạn", "Thôi học", "Đã thôi học", "Tạm hoãn", "Từ chối"]));
    expect(query.where[Op.and][1].logic[Op.in]).toEqual(["Thôi học", "Đã thôi học"]);
    expect(query.where[Op.or]).toContainEqual({ code: { [Op.iLike]: "%HV001%" } });
    expect(query).toMatchObject({ limit: 20, offset: 20 });
  });
  it("loads only the requested 20-record page and returns filtered totals", async () => {
    const admissionRecords = {
      findAndCountAll: jest.fn().mockResolvedValue({
        rows: Array.from({ length: 20 }, (_, index) => ({ id: `record-${index + 21}` })),
        count: 45,
      }),
      count: jest.fn()
        .mockResolvedValueOnce(40)
        .mockResolvedValueOnce(5)
        .mockResolvedValueOnce(30),
    };
    const classGroupMembers = {
      findAll: jest.fn().mockResolvedValue([{
        admissionRecordId: "record-21",
        studentId: null,
        classGroup: { id: "group-1", name: "CNT2026.01", code: "26CNT01", academicYear: "2026" },
      }]),
    };
    const service = new PlanService(
      {} as never,
      {} as never,
      {} as never,
      {} as never,
      admissionRecords as never,
      {} as never,
      {} as never,
      {} as never,
      {} as never,
      classGroupMembers as never,
    );

    const result = await service.listAdmissionRecords(
      undefined, undefined, "2026", undefined, undefined, undefined, "2", "20", "Đã trúng tuyển", true,
    );

    expect(admissionRecords.findAndCountAll).toHaveBeenCalledWith(expect.objectContaining({
      limit: 20,
      offset: 20,
    }));
    const query = admissionRecords.findAndCountAll.mock.calls[0][0] as any;
    expect(query.where[Op.and][0].logic).toEqual({ [Op.ne]: "Đã trúng tuyển" });
    expect(query.where[Op.and][0].attribute.val).toContain("class_group_members");
    expect(result.data).toHaveLength(20);
    expect(result.data[0].assignedGroup).toEqual({
      id: "group-1", name: "CNT2026.01", code: "26CNT01", academicYear: "2026",
    });
    expect(result.pagination).toEqual({ page: 2, pageSize: 20, total: 45, totalPages: 3 });
    expect(result.stats).toEqual({ total: 45, mastersCount: 40, doctoralCount: 5, eligibleCount: 30 });
  });
});

describe("PlanService major-scoped subject catalogs", () => {
  it("trainingPlan excludes the legacy CHUNG pseudo-major", async () => {
    const majors = {
      findAll: jest.fn().mockResolvedValue([
        { id: "major-it", code: "CNTT", name: "Công nghệ thông tin", program: "masters" },
        { id: "major-qtkd", code: "QTKD", name: "Quản trị kinh doanh", program: "masters" },
      ]),
    };
    const subjects = {
      findAll: jest.fn().mockResolvedValue([
        { majorId: "chung-id", count: "3" },
        { majorId: "major-it", count: "15" },
      ]),
    };
    const service = new PlanService(
      subjects as never,
      {} as never,
      {} as never,
      majors as never,
      {} as never,
      {} as never,
      {} as never,
      {} as never,
      {} as never,
      {} as never,
    );

    const list = await service.trainingPlan("masters");
    expect(majors.findAll).toHaveBeenCalledWith(expect.objectContaining({
      where: expect.objectContaining({ program: "masters" }),
    }));
    expect(list.map((major) => major.name)).toEqual(["Công nghệ thông tin", "Quản trị kinh doanh"]);
    expect(list[0].subjectCount).toBe(15);
  });
});

describe("PlanService subject requirement synchronization", () => {
  it.each([0, 5])("updates linked curriculum credits and totals atomically when catalog credits become %i", async (credits) => {
    const transaction = { LOCK: { UPDATE: "UPDATE" } };
    const subject = { id: "subject-1", majorId: "major-1", program: "masters", codeNumber: 1, codeText: "HP01",
      sharedMajorIds: [], update: jest.fn().mockResolvedValue(undefined) };
    const subjects = { findByPk: jest.fn().mockResolvedValue(subject), findOne: jest.fn().mockResolvedValue(null), count: jest.fn().mockResolvedValue(0) };
    const entries = { update: jest.fn().mockResolvedValue([2]) };
    const majors = { findByPk: jest.fn().mockResolvedValue({ id: "major-1", program: "masters", active: true }) };
    const sequelize = { transaction: jest.fn((callback: (tx: any) => Promise<unknown>) => callback(transaction)), query: jest.fn().mockResolvedValue([[], 2]) };
    const service = new PlanService(subjects as never, entries as never, {} as never, majors as never, {} as never,
      sequelize as never, {} as never, {} as never, {} as never, {} as never);
    await service.updateSubject(subject.id, { name: "Tên mới", credits });
    expect(subject.update).toHaveBeenCalledWith(expect.objectContaining({ name: "Tên mới", credits }), { transaction });
    expect(entries.update).toHaveBeenCalledWith({ credits }, { where: { subjectId: subject.id }, transaction });
    expect(sequelize.query).toHaveBeenCalledWith(expect.stringContaining("SUM(s.credits)"), { replacements: { subjectId: subject.id }, transaction });
  });

  it("changes the catalog default without overwriting existing curricula, even when used", async () => {
    const subject = {
      id: "subject-1", majorId: "major-1", program: "masters",
      codeNumber: 1, codeText: "ATBM", sharedMajorIds: [], allowCrossMajor: false,
      update: jest.fn().mockResolvedValue(undefined),
    };
    const subjects = {
      findByPk: jest.fn().mockResolvedValue(subject),
      findOne: jest.fn().mockResolvedValue(null),
      count: jest.fn().mockResolvedValue(0),
    };
    const curriculumEntries = { update: jest.fn().mockResolvedValue([1]) };
    const majors = { findByPk: jest.fn().mockResolvedValue({ id: "major-1", program: "masters", active: true }) };
    const transaction = { LOCK: { UPDATE: "UPDATE" } };
    const sequelize = {
      transaction: jest.fn((callback: (tx: any) => Promise<unknown>) => callback(transaction)),
      query: jest.fn().mockResolvedValue([{ used: true }]),
    };
    const service = new PlanService(
      subjects as never, curriculumEntries as never, {} as never, majors as never,
      {} as never, sequelize as never, {} as never, {} as never, {} as never, {} as never,
    );

    await service.updateSubject(subject.id, { isRequired: false });

    expect(subject.update).toHaveBeenCalledWith(expect.objectContaining({ isRequired: false }), { transaction });
    expect(curriculumEntries.update).not.toHaveBeenCalled();
    expect(sequelize.query).not.toHaveBeenCalledWith(expect.stringContaining("UPDATE curriculum_subjects"), expect.anything());
  });
});

