import { jest } from "@jest/globals";
import { PlanService } from "../../src/plan/plan.service.js";

const transaction = { LOCK: { UPDATE: "UPDATE" } };

const subject = (overrides: Record<string, unknown> = {}) => ({
  id: "subject-alias",
  majorId: "major-2",
  program: "masters",
  codeNumber: 1,
  codeText: "HP01",
  active: true,
  canonicalSubjectId: null,
  allowCrossMajor: false,
  update: jest.fn().mockResolvedValue(undefined),
  ...overrides,
});

const buildService = () => {
  const subjects = {
    findAll: jest.fn().mockResolvedValue([]),
    findByPk: jest.fn(),
    findOne: jest.fn().mockResolvedValue(null),
    count: jest.fn().mockResolvedValue(0),
    create: jest.fn(),
  };
  const curriculumEntries = { count: jest.fn().mockResolvedValue(0) };
  const majors = {
    findByPk: jest.fn().mockResolvedValue({ id: "major-2", program: "masters", active: true }),
    findAll: jest.fn(),
  };
  const sequelize = { query: jest.fn().mockResolvedValue([{ used: false }]), transaction: jest.fn((callback: (tx: any) => Promise<unknown>) => callback(transaction)) };
  const courseOfferings = { count: jest.fn().mockResolvedValue(0) };
  const service = new PlanService(
    subjects as never,
    curriculumEntries as never,
    {} as never,
    majors as never,
    {} as never,
    sequelize as never,
    {} as never,
    courseOfferings as never,
    {} as never,
    {} as never,
  );
  return { service, subjects, majors, courseOfferings, sequelize, curriculumEntries };
};

const createDto = (overrides: Record<string, unknown> = {}) => ({
  codeNumber: 101,
  codeText: "HP101",
  name: "Học phần mới",
  majorId: "major-2",
  program: "masters",
  ...overrides,
});

describe("PlanService Subject logical identity", () => {
  it("does not move a catalog subject out of the scope of a curriculum already containing it", async () => {
    const { service, subjects, curriculumEntries } = buildService();
    const current = subject();
    subjects.findByPk.mockResolvedValue(current);
    curriculumEntries.count.mockResolvedValue(1);
    await expect(service.updateSubject(current.id, { majorId: "major-3" })).rejects.toThrow();
    expect(current.update).not.toHaveBeenCalled();
  });
  it("rejects a duplicate pair before creating a catalog record", async () => {
    const { service, subjects } = buildService();
    subjects.findOne.mockResolvedValue(subject());
    await expect(service.createSubject(createDto({ codeText: " hp101 " }))).rejects.toMatchObject({ status: 409 });
    expect(subjects.create).not.toHaveBeenCalled();
  });

  it("checks edits against other records and normalizes the stored letter code", async () => {
    const { service, subjects } = buildService();
    const current = subject(); subjects.findByPk.mockResolvedValue(current);
    await service.updateSubject(current.id, { codeText: " hp01 " });
    expect(subjects.findOne).toHaveBeenCalledWith(expect.objectContaining({
      where: expect.objectContaining({ majorId: current.majorId, program: "masters", codeNumber: 1 }),
    }));
    expect(current.update).toHaveBeenCalledWith(expect.objectContaining({ codeText: "HP01" }), expect.any(Object));
  });

  it("does not create any shared counterparts when the source pair already exists", async () => {
    const { service, subjects } = buildService();
    subjects.findOne.mockResolvedValue(subject());
    await expect(service.createSharedSubjects({ source: createDto(), counterparts: [{ majorId: "major-3", codeNumber: 101, codeText: "HP101" }] } as any))
      .rejects.toMatchObject({ status: 409 });
    expect(subjects.create).not.toHaveBeenCalled();
  });
  it.each([{ credits: 5 }, { name: "Changed" }, { canonicalSubjectId: "root" }])(
    "blocks catalog edits affecting a used curriculum: %j", async patch => {
      const { service, subjects, sequelize } = buildService();
      const used = subject({ credits: 3, isRequired: true });
      subjects.findByPk.mockResolvedValue(used);
      sequelize.query.mockResolvedValue([{ used: true }]);
      await expect(service.updateSubject(used.id, patch)).rejects.toMatchObject({ response: { code: "SUBJECT_STRUCTURE_IN_USE" } });
      expect(used.update).not.toHaveBeenCalled();
    },
  );
  it("creates a normal Subject without requiring identity fields", async () => {
    const { service, subjects } = buildService();
    const created = subject({ id: "normal-subject" });
    subjects.create.mockResolvedValue(created);

    await expect(service.createSubject(createDto())).resolves.toBe(created);

    expect(subjects.create).toHaveBeenCalledWith(
      expect.not.objectContaining({ canonicalSubjectId: expect.anything(), allowCrossMajor: expect.anything() }),
      { transaction },
    );
  });

  it("does not enable cross-major use without an explicit major scope", async () => {
    const { service, subjects } = buildService();
    const created = subject({ id: "common-root", allowCrossMajor: true });
    subjects.create.mockResolvedValue(created);

    await expect(service.createSubject(createDto({
      canonicalSubjectId: null,
      allowCrossMajor: true,
    }))).resolves.toBe(created);

    expect(subjects.create).toHaveBeenCalledWith(
      expect.objectContaining({ canonicalSubjectId: null, allowCrossMajor: false, sharedMajorIds: [] }),
      { transaction },
    );
  });

  it("creates a valid alias to an enabled common root atomically", async () => {
    const { service, subjects } = buildService();
    const root = subject({ id: "root", majorId: "major-1", allowCrossMajor: true });
    const created = subject({ id: "created-alias", canonicalSubjectId: root.id });
    subjects.findByPk.mockResolvedValue(root);
    subjects.create.mockResolvedValue(created);

    await expect(service.createSubject(createDto({
      canonicalSubjectId: root.id,
      allowCrossMajor: false,
    }))).resolves.toBe(created);

    expect(subjects.create).toHaveBeenCalledWith(
      expect.objectContaining({ canonicalSubjectId: root.id, allowCrossMajor: false }),
      { transaction },
    );
  });

  it("rejects invalid create identity before inserting the Subject", async () => {
    const { service, subjects } = buildService();

    await expect(service.createSubject(createDto({
      canonicalSubjectId: "missing-root",
      allowCrossMajor: true,
    }))).rejects.toThrow("không thể đồng thời");

    subjects.findByPk.mockResolvedValue(null);
    await expect(service.createSubject(createDto({
      canonicalSubjectId: "missing-root",
      allowCrossMajor: false,
    }))).rejects.toThrow("Không tìm thấy học phần gốc");
    expect(subjects.create).not.toHaveBeenCalled();
  });

  it("enables a specialized root explicitly without changing its logical id", async () => {
    const { service, subjects } = buildService();
    const root = subject({ id: "root", majorId: "major-1" });
    subjects.findByPk.mockResolvedValue(root);

    await service.updateSubject(root.id, { allowCrossMajor: true });

    expect(root.update).toHaveBeenCalledWith(
      expect.objectContaining({ allowCrossMajor: true }),
      { transaction },
    );
  });

  it("stores the selected major scope, derives the legacy sharing flag, and syncs counterpart majors", async () => {
    const { service, subjects, majors } = buildService();
    const targetMajorId = "11111111-1111-4111-8111-111111111111";
    const counterpart = subject({ id: "counterpart-1", majorId: targetMajorId, name: "Học phần mới", credits: 3, sharedMajorIds: [], allowCrossMajor: false });
    majors.findAll.mockResolvedValue([{ id: targetMajorId }]);
    subjects.findAll.mockResolvedValue([counterpart]);
    subjects.create.mockResolvedValue(subject({ id: "scoped-subject", sharedMajorIds: [targetMajorId], allowCrossMajor: true }));

    await service.createSubject(createDto({ sharedMajorIds: [targetMajorId] }));

    expect(subjects.create).toHaveBeenCalledWith(expect.objectContaining({
      sharedMajorIds: [targetMajorId],
      allowCrossMajor: true,
    }), { transaction });
    expect(counterpart.update).toHaveBeenCalledWith(
      { sharedMajorIds: ["major-2"], allowCrossMajor: true },
      { transaction },
    );
  });

  it("reciprocally adds and removes sharedMajorIds on counterpart majors when updating sharing scope", async () => {
    const { service, subjects, majors, sequelize } = buildService();
    const majorA = "major-2";
    const majorB = "11111111-1111-4111-8111-111111111111";
    const subjectA = subject({ id: "sub-a", majorId: majorA, name: "Kinh tế học", credits: 2, sharedMajorIds: [], allowCrossMajor: false });
    const subjectB = subject({ id: "sub-b", majorId: majorB, name: "Kinh tế học", credits: 2, sharedMajorIds: [], allowCrossMajor: false });
    subjects.findByPk.mockResolvedValue(subjectA);
    majors.findAll.mockResolvedValue([{ id: majorB }]);
    subjects.findAll.mockResolvedValue([subjectB]);
    sequelize.query.mockResolvedValue([{ used: false }]);

    await service.updateSubject(subjectA.id, { sharedMajorIds: [majorB] });

    expect(subjectA.update).toHaveBeenCalledWith(
      expect.objectContaining({ sharedMajorIds: [majorB], allowCrossMajor: true }),
      { transaction },
    );
    expect(subjectB.update).toHaveBeenCalledWith(
      { sharedMajorIds: [majorA], allowCrossMajor: true },
      { transaction },
    );

    // Now remove majorB from subjectA -> majorA should be removed from subjectB
    subjectA.sharedMajorIds = [majorB];
    subjectA.allowCrossMajor = true;
    subjectB.sharedMajorIds = [majorA];
    subjectB.allowCrossMajor = true;
    subjectB.update.mockClear();

    await service.updateSubject(subjectA.id, { sharedMajorIds: [] });

    expect(subjectB.update).toHaveBeenCalledWith(
      { sharedMajorIds: [], allowCrossMajor: false },
      { transaction },
    );
  });

  it.each([
    { name: "Môn khác", credits: 3 }, { name: "Học phần mới", credits: 2 },
    { name: "Học phần mới", credits: 3, active: false },
    { name: "Học phần mới", credits: 3, program: "doctoral" },
    { name: "hoc phan moi", credits: 3 },
  ])("rejects sharing with an incompatible counterpart: %j", async counterpart => {
    const { service, subjects, majors } = buildService();
    majors.findAll.mockResolvedValue([{ id: "target" }]);
    subjects.findAll.mockResolvedValue([subject({ majorId: "target", ...counterpart })]);
    await expect(service.createSubject(createDto({ sharedMajorIds: ["target"] })))
      .rejects.toThrow("Chỉ được chọn ngành có học phần");
    expect(subjects.create).not.toHaveBeenCalled();
  });

  it("rejects sharing with a major that has no matching subject", async () => {
    const { service, subjects, majors } = buildService();
    majors.findAll.mockResolvedValue([{ id: "target" }]);
    await expect(service.createSubject(createDto({ sharedMajorIds: ["target"] })))
      .rejects.toThrow("Chỉ được chọn ngành có học phần");
    expect(subjects.create).not.toHaveBeenCalled();
  });

  it("rechecks the edited name against the selected sharing majors", async () => {
    const { service, subjects, majors } = buildService();
    const current = subject({ name: "Học phần mới", credits: 3, sharedMajorIds: ["target"] });
    subjects.findByPk.mockResolvedValue(current);
    majors.findAll.mockResolvedValue([{ id: "target" }]);
    subjects.findAll.mockResolvedValue([subject({ majorId: "target", name: current.name, credits: 3 })]);
    await expect(service.updateSubject(current.id, { name: "Tên khác" })).rejects.toThrow("Chỉ được chọn ngành có học phần");
    expect(current.update).not.toHaveBeenCalled();
  });

  it("creates one linked subject record per major in a single transaction", async () => {
    const { service, subjects } = buildService();
    const otherMajorId = "22222222-2222-4222-8222-222222222222";
    subjects.create
      .mockResolvedValueOnce(subject({ id: "source", majorId: "major-2" }))
      .mockResolvedValueOnce(subject({ id: "counterpart", majorId: otherMajorId }));

    const result = await service.createSharedSubjects({
      source: createDto(),
      counterparts: [{ majorId: otherMajorId, codeNumber: 201, codeText: "HP-OTHER" }],
    });

    expect(result.subjects).toHaveLength(2);
    expect(subjects.create).toHaveBeenNthCalledWith(1, expect.objectContaining({
      majorId: "major-2", sharedMajorIds: [otherMajorId], allowCrossMajor: true,
    }), { transaction });
    expect(subjects.create).toHaveBeenNthCalledWith(2, expect.objectContaining({
      majorId: otherMajorId, sharedMajorIds: ["major-2"], allowCrossMajor: true,
    }), { transaction });
  });

  it("allows a KC subject to remain limited to its own major", async () => {
    const { service, subjects } = buildService();
    const commonKnowledge = subject({ subjectType: "KC", allowCrossMajor: true });
    subjects.findByPk.mockResolvedValue(commonKnowledge);

    await service.updateSubject(commonKnowledge.id, { allowCrossMajor: false });

    expect(commonKnowledge.update).toHaveBeenCalledWith(
      expect.objectContaining({ allowCrossMajor: false, sharedMajorIds: [] }),
      { transaction },
    );
  });

  it("rejects a canonical self-reference", async () => {
    const { service, subjects } = buildService();
    const alias = subject();
    subjects.findByPk.mockResolvedValue(alias);

    await expect(service.updateSubject(alias.id, { canonicalSubjectId: alias.id }))
      .rejects.toThrow("không được tham chiếu chính nó");
    expect(alias.update).not.toHaveBeenCalled();
  });

  it("rejects alias-to-alias chains", async () => {
    const { service, subjects } = buildService();
    const alias = subject();
    const nonRoot = subject({ id: "non-root", canonicalSubjectId: "another-root", allowCrossMajor: false });
    subjects.findByPk.mockImplementation(async (id: string) => id === alias.id ? alias : nonRoot);

    await expect(service.updateSubject(alias.id, { canonicalSubjectId: nonRoot.id }))
      .rejects.toThrow("không được tạo chuỗi mapping");
  });

  it("rejects a cross-program mapping", async () => {
    const { service, subjects } = buildService();
    const alias = subject();
    const root = subject({ id: "doctoral-root", program: "doctoral", canonicalSubjectId: null, allowCrossMajor: true });
    subjects.findByPk.mockImplementation(async (id: string) => id === alias.id ? alias : root);

    await expect(service.updateSubject(alias.id, { canonicalSubjectId: root.id }))
      .rejects.toThrow("phải cùng bậc đào tạo");
  });

  it("rejects a root that is not enabled for cross-major use", async () => {
    const { service, subjects } = buildService();
    const alias = subject();
    const root = subject({ id: "root", majorId: "major-1", canonicalSubjectId: null, allowCrossMajor: false });
    subjects.findByPk.mockImplementation(async (id: string) => id === alias.id ? alias : root);

    await expect(service.updateSubject(alias.id, { canonicalSubjectId: root.id }))
      .rejects.toThrow("chưa được cho phép dùng chung liên ngành");
  });

  it("accepts an explicit alias-to-common-root mapping", async () => {
    const { service, subjects } = buildService();
    const alias = subject();
    const root = subject({ id: "root", majorId: "major-1", canonicalSubjectId: null, allowCrossMajor: true });
    subjects.findByPk.mockImplementation(async (id: string) => id === root.id ? root : alias);

    await service.updateSubject(alias.id, { canonicalSubjectId: root.id });

    expect(alias.update).toHaveBeenCalledWith(
      expect.objectContaining({ canonicalSubjectId: root.id }),
      { transaction },
    );
  });

  it("rejects mapping two records from the same major", async () => {
    const { service, subjects } = buildService();
    const alias = subject();
    const root = subject({ id: "root", majorId: alias.majorId, allowCrossMajor: true });
    subjects.findByPk.mockImplementation(async (id: string) => id === root.id ? root : alias);

    await expect(service.updateSubject(alias.id, { canonicalSubjectId: root.id }))
      .rejects.toThrow("phải thuộc một chuyên ngành khác");
    expect(alias.update).not.toHaveBeenCalled();
  });

  it("does not disable a root while another major still maps to it", async () => {
    const { service, subjects } = buildService();
    const root = subject({ id: "root", majorId: "major-1", allowCrossMajor: true });
    subjects.findByPk.mockResolvedValue(root);
    subjects.count.mockResolvedValue(1);

    await expect(service.updateSubject(root.id, { allowCrossMajor: false }))
      .rejects.toThrow("Không thể tắt học chung khác ngành");
    expect(root.update).not.toHaveBeenCalled();
  });

  it("does not move a root to another major while aliases depend on it", async () => {
    const { service, subjects } = buildService();
    const root = subject({ id: "root", majorId: "major-1", allowCrossMajor: true });
    subjects.findByPk.mockResolvedValue(root);
    subjects.count.mockResolvedValue(1);

    await expect(service.updateSubject(root.id, { majorId: "major-2" }))
      .rejects.toThrow("Không thể đổi chuyên ngành của môn gốc");
    expect(root.update).not.toHaveBeenCalled();
  });

  it("allows explicit valid sharing scope changes on a used subject without changing its academic structure", async () => {
    const { service, subjects, majors, sequelize } = buildService();
    const current = subject({ name: "Thị giác máy tính nâng cao", credits: 2, sharedMajorIds: [] });
    subjects.findByPk.mockResolvedValue(current);
    majors.findAll.mockResolvedValue([{ id: "target" }]);
    subjects.findAll.mockResolvedValue([subject({ id: "counterpart", majorId: "target", name: current.name, credits: 2 })]);
    sequelize.query.mockImplementation(async (sql: string) => [{ used: !sql.includes("course_offering_class_groups") }]);
    await service.updateSubject(current.id, { sharedMajorIds: ["target"], allowCrossMajor: true, canonicalSubjectId: null });
    expect(current.update).toHaveBeenCalledWith(expect.objectContaining({ sharedMajorIds: ["target"], allowCrossMajor: true }), { transaction });
    expect(sequelize.query.mock.calls.some(([sql]) => String(sql).includes("WITH affected AS"))).toBe(false);
  });

  it("does not remove a major from an existing shared offering", async () => {
    const { service, subjects, sequelize } = buildService();
    const current = subject({ name: "Triết học", credits: 3, sharedMajorIds: ["linked-major"], allowCrossMajor: true });
    subjects.findByPk.mockResolvedValue(current);
    sequelize.query.mockResolvedValue([{ used: true }]);
    await expect(service.updateSubject(current.id, { sharedMajorIds: [], allowCrossMajor: false }))
      .rejects.toThrow("Không thể bỏ ngành đang có lớp học phần dùng chung");
    expect(current.update).not.toHaveBeenCalled();
  });

  it("allows removing an unused sharing scope even when the subject is otherwise in use", async () => {
    const { service, subjects, sequelize } = buildService();
    const current = subject({ name: "Triết học", credits: 3, sharedMajorIds: ["unused-major"], allowCrossMajor: true });
    subjects.findByPk.mockResolvedValue(current);
    sequelize.query.mockImplementation(async (sql: string) => [{ used: !sql.includes("course_offering_class_groups") }]);
    await service.updateSubject(current.id, { sharedMajorIds: [], allowCrossMajor: false });
    expect(current.update).toHaveBeenCalledWith(expect.objectContaining({ sharedMajorIds: [], allowCrossMajor: false }), { transaction });
  });

  it("blocks changing legacy sharing when the subject has an offering", async () => {
    const { service, subjects, courseOfferings, sequelize } = buildService();
    const alias = subject();
    const root = subject({ id: "root", majorId: "major-1", canonicalSubjectId: null, allowCrossMajor: true });
    subjects.findByPk.mockImplementation(async (id: string) => id === root.id ? root : alias);
    courseOfferings.count.mockResolvedValue(1);
    sequelize.query.mockResolvedValue([{ used: true }]);

    await expect(service.updateSubject(alias.id, { canonicalSubjectId: null, allowCrossMajor: true }))
      .rejects.toMatchObject({ response: { code: "SUBJECT_STRUCTURE_IN_USE" } });
    expect(alias.update).not.toHaveBeenCalled();
  });
});
