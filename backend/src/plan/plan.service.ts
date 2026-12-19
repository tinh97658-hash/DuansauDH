import { intakeRoundFilter } from "./intake-round.js";
import { Optional } from "@nestjs/common";
import { isDeepStrictEqual } from "node:util";
import { assertSubjectStructureEditable, lockTrainingStructure } from "./training-structure-integrity.js";
import { admissionLearnerWhere } from "./admission-learner-policy.js";
import { STUDY_MANAGEMENT_STATUSES } from "./admission-values.js";
import { AdmissionEvaluationService } from "./admission-evaluation.service.js";
import { BadRequestException, ConflictException, Injectable, NotFoundException } from "@nestjs/common";
import { InjectConnection, InjectModel } from "@nestjs/sequelize";
import { col, fn, Op, literal, QueryTypes, UniqueConstraintError, where as sqlWhere } from "sequelize";
import { learnerStudyStatusSql } from "./learner-study-status.js";
import type { Transaction } from "sequelize";
import { Sequelize } from "sequelize-typescript";
import { hashIdCard, hashPhone, isPiiEncryptionEnabled } from "../common/pii-encryption.js";
import { Major } from "../database/models/common/major.model.js";
import { Discipline } from "../database/models/common/discipline.model.js";
import { Staff } from "../database/models/staff.model.js";
import { ClassGroup } from "../database/models/training/class-group.model.js";
import { ClassGroupMember } from "../database/models/training/class-group-member.model.js";
import { Subject } from "../database/models/plan/subject.model.js";
import { Curriculum } from "../database/models/plan/curriculum.model.js";
import { CurriculumSubject } from "../database/models/plan/curriculum-subject.model.js";
import { AdmissionRecord } from "../database/models/plan/admission-record.model.js";
import { CourseOffering } from "../database/models/training/course-offering.model.js";
import { ClassGroupService } from "./class-group.service.js";
import { SubjectRecognitionService } from "./subject-recognition.service.js";
import {
  BulkImportAdmissionRecordsDto,
  CreateAdmissionRecordDto, CreateClassDto, CreateSubjectDto,
  CreateSharedSubjectsDto, CreateSubjectFromExistingDto,
  UpdateAdmissionRecordDto, UpdateClassDto, UpdateSubjectDto,
} from "./dto/plan.dto.js";

@Injectable()
export class PlanService {
  constructor(
    @InjectModel(Subject) private readonly subjects: typeof Subject,
    @InjectModel(CurriculumSubject) private readonly curriculumEntries: typeof CurriculumSubject,
    @InjectModel(ClassGroup) private readonly classGroups: typeof ClassGroup,
    @InjectModel(Major) private readonly majors: typeof Major,
    @InjectModel(AdmissionRecord) private readonly admissionRecordsModel: typeof AdmissionRecord,
    @InjectConnection() private readonly sequelize: Sequelize,
    private readonly classGroupsService: ClassGroupService,
    @InjectModel(CourseOffering) private readonly courseOfferings: typeof CourseOffering,
    private readonly recognitions: SubjectRecognitionService,
    @InjectModel(ClassGroupMember) private readonly classGroupMembers: typeof ClassGroupMember,
    @Optional() private readonly admissionEvaluation?: AdmissionEvaluationService,
  ) {}

  // ===== Các chức năng khác (chưa triển khai) =====
  private stub(feature: string, label: string) {
    return { feature, label, status: "not_implemented", message: `Chức năng "${label}" chưa được triển khai.` };
  }
  admissionTargets() { return this.stub("admission-targets", "Chỉ tiêu xét tuyển"); }
  annualFees() { return this.stub("annual-fees", "Khoản thu đầu năm"); }

  // ===== Tiện ích =====
  private pick(dto: any, keys: string[]) {
    const output: Record<string, unknown> = {};
    for (const key of keys) {
      const value = dto[key];
      if (value !== undefined) output[key] = value;
    }
    return output;
  }

  private programForTrainingLevel(trainingLevel?: string | null) {
    const normalized = String(trainingLevel || "")
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .replace(/đ/g, "d")
      .toLowerCase()
      .trim();
    if (normalized === "doctoral" || normalized.includes("tien si")) return "doctoral";
    if (normalized === "masters" || normalized.includes("thac si")) return "masters";
    return undefined;
  }

  private async requireAdmissionMajor(majorId: string | null | undefined, trainingLevel?: string | null, transaction?: Transaction) {
    if (!majorId) throw new BadRequestException("Vui lòng chọn chuyên ngành đăng ký tuyển sinh");
    // Scoped reads also acquire the learner lock. Reuse the save transaction
    // instead of opening a second connection that waits on our own lock.
    const major = await this.majors.findByPk(majorId, { transaction });
    if (!major || major.active === false || major.isCommon) {
      throw new BadRequestException("Chuyên ngành đã chọn không tồn tại hoặc đã ngừng sử dụng");
    }
    const expectedProgram = this.programForTrainingLevel(trainingLevel);
    if (expectedProgram && major.program && major.program !== expectedProgram) {
      throw new BadRequestException("Chuyên ngành không phù hợp với trình độ đào tạo đã chọn");
    }
    return major;
  }

  private async ensureUnique(model: any, field: string, value: string, excludeId?: string, extra: Record<string, unknown> = {}) {
    const where: Record<string, unknown> = { [field]: value, ...extra };
    if (excludeId) where.id = { [Op.ne]: excludeId };
    const existing = await model.findOne({ where });
    if (existing) throw new ConflictException(`Giá trị "${value}" đã tồn tại.`);
  }

  // ===== Tổng quan kế hoạch đào tạo =====
  private async requireMajorForProgram(majorId: string | null | undefined, program: string, transaction?: Transaction) {
    if (!majorId) throw new BadRequestException("Vui lòng chọn chuyên ngành.");
    const major = await this.majors.findByPk(majorId, { transaction });
    if (!major || major.active === false || major.isCommon) {
      throw new BadRequestException("Chuyên ngành không tồn tại hoặc đã ngừng sử dụng.");
    }
    if (major.program !== program) throw new BadRequestException("Chuyên ngành không phù hợp với bậc đào tạo.");
    return major;
  }

  async trainingPlan(program?: string) {
    const majorWhere: Record<string, unknown> = { isCommon: false, active: true };
    if (program) majorWhere.program = program;
    const majors = await this.majors.findAll({
      where: majorWhere,
      attributes: ["id", "name", "program", "disciplineId", "active"],
      include: [{ model: Discipline, attributes: ["id", "code", "name"], required: false }],
      order: [["name", "ASC"]],
    });
    const counts: Record<string, number> = {};
    const where: Record<string, unknown> = {};
    if (program) where.program = program;
    const rows = (await this.subjects.findAll({
      where,
      attributes: ["majorId", [fn("COUNT", col("id")), "count"]],
      group: ["majorId"],
      raw: true,
    })) as unknown as Array<{ majorId: string; count: string | number }>;

    for (const r of rows) counts[r.majorId] = Number(r.count) || 0;
    return majors
      .map((m) => ({
        id: m.id,
        name: m.name,
        program: m.program,
        disciplineId: m.disciplineId,
        discipline: m.discipline ? {
          id: m.discipline.id,
          code: m.discipline.code,
          name: m.discipline.name,
        } : null,
        subjectCount: counts[m.id] || 0,
      }))
      .sort((a, b) => a.name.localeCompare(b.name, "vi"));
  }

  // ===== Học phần theo chuyên ngành & bậc đào tạo =====
  async listSubjects(majorId?: string, program?: string, _includeCommon = false) {
    const where: any = {};
    if (majorId) where.majorId = majorId;
    if (program) where.program = program;
    return this.subjects.findAll({
      where,
      include: [{ model: Major, as: "major", attributes: ["id", "name"] }],
      order: [["sortOrder", "ASC"], ["codeNumber", "ASC"], ["name", "ASC"]],
    });
  }

  async createSubject(dto: CreateSubjectDto) {
    dto = { ...dto, codeText: dto.codeText.trim().toUpperCase() };
    const program = dto.program || "masters";
    if (dto.canonicalSubjectId && dto.allowCrossMajor) {
      throw new BadRequestException("Học phần alias không thể đồng thời là học phần gốc dùng chung liên ngành.");
    }
    return this.subjectIdentityTransaction(async (transaction) => {
      await this.requireMajorForProgram(dto.majorId, program, transaction);
      await this.assertSubjectCodePairAvailable(dto, transaction);
      const sharedMajorIds = await this.validateSharedMajorIds(dto.sharedMajorIds || [], dto.majorId, program, transaction,
        { name: dto.name, credits: dto.credits ?? 3 });
      dto.allowCrossMajor = sharedMajorIds.length > 0;
      await this.validateSubjectIdentityTarget(
        undefined,
        dto.canonicalSubjectId || null,
        dto.allowCrossMajor ?? false,
        dto.majorId,
        program,
        transaction,
      );
      const payload = this.pick(dto, [
        "codeNumber", "codeText", "name", "majorId", "program", "credits",
        "majorAssignment", "subjectType", "isRequired", "sortOrder", "active",
        "canonicalSubjectId", "allowCrossMajor", "sharedMajorIds",
      ]);
      payload.program = program;
      payload.sharedMajorIds = sharedMajorIds;
      payload.code = dto.codeText || String(dto.codeNumber || "");
      const created = await this.subjects.create(payload as any, { transaction });
      if (sharedMajorIds.length > 0) {
        await this.syncReciprocalSharedMajors(
          {
            sourceMajorId: dto.majorId,
            program,
            name: dto.name,
            credits: dto.credits ?? 3,
            addedMajorIds: sharedMajorIds,
            removedMajorIds: [],
          },
          transaction,
        );
      }
      return created;
    });
  }

  async updateSubject(id: string, dto: UpdateSubjectDto) {
    if (dto.codeText !== undefined) dto = { ...dto, codeText: dto.codeText.trim().toUpperCase() };
    return this.subjectIdentityTransaction(async (transaction) => {
      await lockTrainingStructure(this.sequelize, transaction);
      const subject = await this.subjects.findByPk(id, { transaction, lock: transaction.LOCK.UPDATE });
      if (!subject) throw new NotFoundException("Không tìm thấy học phần.");
      const majorId = dto.majorId || subject.majorId;
      const program = dto.program || subject.program;
      await this.requireMajorForProgram(majorId, program, transaction);
      await this.assertSubjectCodePairAvailable({
        program, majorId, codeNumber: dto.codeNumber ?? subject.codeNumber, codeText: dto.codeText ?? subject.codeText,
      }, transaction, id);
      const sharedMajorIds = await this.validateSharedMajorIds(
        dto.sharedMajorIds ?? subject.sharedMajorIds ?? [], majorId, program, transaction,
        { name: dto.name ?? subject.name, credits: dto.credits ?? subject.credits ?? 3 },
      );
      if (dto.sharedMajorIds !== undefined || sharedMajorIds.length > 0) dto.allowCrossMajor = sharedMajorIds.length > 0;
      const payload = this.pick(dto, [
        "codeNumber", "codeText", "name", "majorId", "program", "credits",
        "majorAssignment", "subjectType", "isRequired", "sortOrder", "active",
        "canonicalSubjectId", "allowCrossMajor", "sharedMajorIds",
      ]);
      payload.sharedMajorIds = sharedMajorIds;
      // An explicit sharing scope controls future grouping, not the subject's
      // academic identity. Keep structural and legacy identity edits protected.
      const protectedFields = ["codeNumber", "codeText", "name", "majorId", "program", "credits",
        "subjectType", "canonicalSubjectId"];
      const legacySharingChanged = dto.sharedMajorIds === undefined && payload.allowCrossMajor !== undefined
        && payload.allowCrossMajor !== subject.allowCrossMajor;
      if (legacySharingChanged || protectedFields.some(key => payload[key] !== undefined
        && !isDeepStrictEqual(payload[key], subject[key]))) {
        await assertSubjectStructureEditable(this.sequelize, id, transaction);
      }
      if ((majorId !== subject.majorId || program !== subject.program)
        && await this.curriculumEntries.count({ where: { subjectId: id }, transaction }) > 0) {
        throw new ConflictException("Học phần đang nằm trong CTĐT nên không thể đổi ngành hoặc bậc đào tạo. Hãy tạo học phần trong phạm vi mới.");
      }
      await this.validateSubjectIdentityUpdate(subject, dto, program, transaction);
      const previousSharedMajorIds = Array.isArray(subject.sharedMajorIds) ? subject.sharedMajorIds : [];
      const sharingScopeChanged = dto.sharedMajorIds !== undefined && (!isDeepStrictEqual(
        [...sharedMajorIds].sort(), [...previousSharedMajorIds].sort(),
      ) || payload.allowCrossMajor !== subject.allowCrossMajor);
      if (sharingScopeChanged) {
        const [usage] = await this.sequelize.query<{ used: boolean }>(`SELECT EXISTS (
          SELECT 1 FROM course_offerings offering
          JOIN course_offering_class_groups link ON link.course_offering_id=offering.id
          JOIN class_groups linked_group ON linked_group.id=link.class_group_id
          WHERE offering.subject_id=:subjectId AND linked_group.major_id NOT IN (:allowedMajorIds)
        ) AS used`, {
          replacements: { subjectId: id, allowedMajorIds: [majorId, ...sharedMajorIds] },
          transaction, type: QueryTypes.SELECT,
        });
        if (usage?.used) throw new ConflictException("Không thể bỏ ngành đang có lớp học phần dùng chung môn này. Giữ ngành đó trong phạm vi để bảo toàn lớp và kết quả đã có.");
      }
      if (dto.codeText !== undefined) {
        payload.code = dto.codeText;
      } else if (dto.codeNumber !== undefined && !subject.codeText) {
        payload.code = String(dto.codeNumber);
      }
      await subject.update(payload, { transaction });

      if (sharingScopeChanged) {
        const addedMajorIds = sharedMajorIds.filter((targetId) => !previousSharedMajorIds.includes(targetId));
        const removedMajorIds = previousSharedMajorIds.filter((targetId) => !sharedMajorIds.includes(targetId));
        if (addedMajorIds.length > 0 || removedMajorIds.length > 0) {
          await this.syncReciprocalSharedMajors(
            {
              sourceMajorId: majorId,
              program,
              name: dto.name ?? subject.name,
              credits: dto.credits ?? subject.credits ?? 3,
              addedMajorIds,
              removedMajorIds,
            },
            transaction,
          );
        }
      }

      if (dto.credits !== undefined) {
        await this.curriculumEntries.update(
          { credits: dto.credits }, { where: { subjectId: id }, transaction },
        );
        await this.sequelize.query(
          `UPDATE curriculums AS c
           SET total_credits = (
             SELECT COALESCE(SUM(s.credits), 0) FROM curriculum_subjects cs
             JOIN subjects s ON s.id = cs.subject_id WHERE cs.curriculum_id = c.id
           ), updated_at = NOW()
           WHERE EXISTS (SELECT 1 FROM curriculum_subjects cs WHERE cs.curriculum_id = c.id AND cs.subject_id = :subjectId)`,
          { replacements: { subjectId: id }, transaction },
        );
      }

      // isRequired is only a default for newly added curriculum subjects.
      // Existing curricula keep their own required/elective status.

      // A curriculum entry also snapshots the catalog's knowledge-block type.
      // Move existing entries to the matching block in their own curriculum
      // whenever that type changes in the catalog.
      if (dto.subjectType !== undefined) {
        await this.sequelize.query(
          `UPDATE curriculum_subjects AS cs
           SET block_id = cb.id, updated_at = NOW()
           FROM curriculum_blocks AS cb
           WHERE cs.subject_id = :subjectId
             AND cb.curriculum_id = cs.curriculum_id
             AND cb.code = :blockCode`,
          {
            replacements: { subjectId: id, blockCode: dto.subjectType },
            transaction,
          },
        );
      }

      return this.subjects.findByPk(id, {
        include: [
          { model: Major, as: "major", attributes: ["id", "name"] },
          { model: Subject, as: "canonicalSubject" },
        ],
        transaction,
      });
    });
  }

  async createSharedSubjects(dto: CreateSharedSubjectsDto) {
    const source = { ...dto.source, codeText: dto.source.codeText.trim().toUpperCase() };
    const program = source.program || "masters";
    const definitions = [
      { majorId: source.majorId, codeNumber: source.codeNumber, codeText: source.codeText },
      ...dto.counterparts.map(item => ({ ...item, codeText: item.codeText.trim().toUpperCase() })),
    ];
    const majorIds = definitions.map((item) => item.majorId);
    if (new Set(majorIds).size !== majorIds.length) {
      throw new BadRequestException("Mỗi chuyên ngành chỉ được khai báo một mã học phần.");
    }

    return this.subjectIdentityTransaction(async (transaction) => {
      for (const majorId of majorIds) await this.requireMajorForProgram(majorId, program, transaction);
      for (const definition of definitions) await this.assertSubjectCodePairAvailable({ ...definition, program }, transaction);
      const created: Subject[] = [];
      for (const definition of definitions) {
        const sharedMajorIds = majorIds.filter((id) => id !== definition.majorId);
        created.push(await this.subjects.create({
          ...this.pick(source, [
            "name", "credits", "majorAssignment", "subjectType", "isRequired", "sortOrder", "active",
          ]),
          majorId: definition.majorId,
          program,
          codeNumber: definition.codeNumber,
          codeText: definition.codeText,
          code: definition.codeText,
          canonicalSubjectId: null,
          allowCrossMajor: true,
          sharedMajorIds,
        } as any, { transaction }));
      }
      return { subjects: created };
    });
  }

  async createSubjectFromExisting(dto: CreateSubjectFromExistingDto) {
    const source = { ...dto.source, codeText: dto.source.codeText.trim().toUpperCase() };
    const program = source.program || "masters";
    return this.subjectIdentityTransaction(async (transaction) => {
      await lockTrainingStructure(this.sequelize, transaction);
      await this.requireMajorForProgram(source.majorId, program, transaction);
      const existingSubjectIds = dto.existingSubjectIds || [];
      const counterparts = (dto.counterparts || []).map(item => ({ ...item, codeText: item.codeText.trim().toUpperCase() }));
      if (existingSubjectIds.length === 0 && counterparts.length === 0) {
        throw new BadRequestException("Vui lòng chọn ít nhất một chuyên ngành học chung.");
      }
      const existingSubjects = await this.subjects.findAll({
        where: { id: { [Op.in]: existingSubjectIds } },
        transaction,
        lock: transaction.LOCK.UPDATE,
      });
      if (existingSubjects.length !== existingSubjectIds.length) {
        throw new BadRequestException("Có học phần gợi ý không còn tồn tại.");
      }
      for (const subject of existingSubjects) await assertSubjectStructureEditable(this.sequelize, subject.id, transaction);

      const existingMajorIds = existingSubjects.map((subject) => subject.majorId);
      const counterpartMajorIds = counterparts.map((counterpart) => counterpart.majorId);
      const targetMajorIds = [...new Set([...existingMajorIds, ...counterpartMajorIds])];
      if (targetMajorIds.length !== existingSubjects.length + counterparts.length || targetMajorIds.includes(source.majorId)) {
        throw new BadRequestException("Mỗi chuyên ngành học chung chỉ được chọn một học phần có sẵn.");
      }
      const targetMajors = await this.majors.findAll({
        where: { id: { [Op.in]: targetMajorIds }, program, active: true },
        transaction,
      });
      if (targetMajors.length !== targetMajorIds.length) {
        throw new BadRequestException("Có chuyên ngành học chung không tồn tại, đã ngừng sử dụng hoặc khác bậc đào tạo.");
      }

      const normalizedSourceName = source.name.normalize("NFC").trim();
      if (existingSubjects.some((subject) => (
        subject.program !== program
        || subject.active === false || subject.name.normalize("NFC").trim() !== normalizedSourceName
        || Number(subject.credits) !== Number(source.credits ?? 3)
      ))) {
        throw new BadRequestException("Học phần học chung phải cùng tên, cùng số tín chỉ và cùng bậc đào tạo.");
      }

      await this.assertSubjectCodePairAvailable(source, transaction);
      for (const counterpart of counterparts) await this.assertSubjectCodePairAvailable({ ...counterpart, program }, transaction);
      const payload = this.pick(source, [
        "codeNumber", "codeText", "name", "majorId", "program", "credits",
        "majorAssignment", "subjectType", "isRequired", "sortOrder", "active",
      ]);
      payload.program = program;
      payload.code = source.codeText || String(source.codeNumber || "");
      payload.canonicalSubjectId = null;
      payload.allowCrossMajor = true;
      payload.sharedMajorIds = targetMajorIds;
      const created = await this.subjects.create(payload as any, { transaction });

      const completeScope = [source.majorId, ...targetMajorIds];
      const createdCounterparts: Subject[] = [];
      for (const counterpart of counterparts) {
        createdCounterparts.push(await this.subjects.create({
          ...this.pick(source, ["name", "credits", "majorAssignment", "subjectType", "isRequired", "sortOrder", "active"]),
          majorId: counterpart.majorId,
          program,
          codeNumber: counterpart.codeNumber,
          codeText: counterpart.codeText,
          code: counterpart.codeText,
          canonicalSubjectId: null,
          allowCrossMajor: true,
          sharedMajorIds: completeScope.filter((id) => id !== counterpart.majorId),
        } as any, { transaction }));
      }
      for (const subject of existingSubjects) {
        const sharedMajorIds = [...new Set([
          ...(subject.sharedMajorIds || []),
          ...completeScope.filter((id) => id !== subject.majorId),
        ])];
        await subject.update({ allowCrossMajor: true, sharedMajorIds }, { transaction });
      }

      return {
        subject: await this.subjects.findByPk(created.id, {
          include: [{ model: Major, as: "major", attributes: ["id", "name"] }],
          transaction,
        }),
        linkedSubjects: existingSubjects,
        createdCounterparts,
      };
    });
  }

  private async subjectIdentityTransaction<T>(work: (transaction: Transaction) => Promise<T>): Promise<T> {
    try {
      return await this.sequelize.transaction(work);
    } catch (error) {
      const constraint = (error as { original?: { constraint?: string } }).original?.constraint;
      if (error instanceof UniqueConstraintError && ["subjects_code_number_unique", "subjects_code_text_unique", "subjects_identity_unique"].includes(constraint || "")) {
        const code = constraint === "subjects_code_number_unique" ? "mã số" : constraint === "subjects_code_text_unique" ? "mã chữ" : "mã số và mã chữ";
        throw new ConflictException(`Học phần trùng ${code} trong chuyên ngành và bậc đào tạo này. Vui lòng sử dụng mã khác.`);
      }
      throw error;
    }
  }

  private async assertSubjectCodePairAvailable(
    identity: { majorId: string; program?: string; codeNumber: number; codeText?: string | null },
    transaction: Transaction, excludeId?: string,
  ) {
    const codeText = identity.codeText?.trim().toUpperCase();
    if (codeText == null || identity.codeNumber == null) return;
    const scope = { majorId: identity.majorId, program: identity.program || "masters", ...(excludeId ? { id: { [Op.ne]: excludeId } } : {}) };
    const numberDuplicate = await this.subjects.findOne({ where: { ...scope, codeNumber: identity.codeNumber }, attributes: ["id"], transaction });
    const textDuplicate = await this.subjects.findOne({ where: { ...scope, [Op.and]: sqlWhere(fn("upper", fn("btrim", col("code_text"))), codeText) }, attributes: ["id"], transaction });
    const codes = [numberDuplicate && `mã số ${identity.codeNumber}`, textDuplicate && `mã chữ ${codeText}`].filter(Boolean).join(" và ");
    if (codes) throw new ConflictException(`Học phần có ${codes} đã tồn tại trong chuyên ngành này. Vui lòng sử dụng mã khác.`);
  }

  // Sharing requires an existing active counterpart; subject codes may differ by major.
  private async validateSharedMajorIds(ids: string[], ownMajorId: string, program: string, transaction: Transaction,
    identity: { name: string; credits: number }) {
    const uniqueIds = [...new Set(ids || [])];
    if (uniqueIds.includes(ownMajorId)) throw new BadRequestException("Phạm vi học chung không được chứa chính chuyên ngành của học phần.");
    if (uniqueIds.length === 0) return uniqueIds;
    const majors = await this.majors.findAll({
      where: { id: { [Op.in]: uniqueIds }, program, active: true, isCommon: false },
      attributes: ["id"], transaction,
    });
    if (majors.length !== uniqueIds.length) {
      throw new BadRequestException("Phạm vi học chung có chuyên ngành không tồn tại, đã ngừng sử dụng hoặc khác bậc đào tạo.");
    }
    const counterparts = await this.subjects.findAll({
      where: { majorId: { [Op.in]: uniqueIds }, program, active: true, credits: identity.credits },
      attributes: ["majorId", "name", "credits", "program", "active"], transaction,
    });
    const name = String(identity.name || "").normalize("NFC").trim();
    const matched = new Set(counterparts.filter(subject => subject.active !== false && subject.program === program
      && Number(subject.credits) === Number(identity.credits)
      && String(subject.name || "").normalize("NFC").trim() === name).map(subject => subject.majorId));
    if (uniqueIds.some(id => !matched.has(id))) {
      throw new BadRequestException("Chỉ được chọn ngành có học phần đang hoạt động, cùng tên, cùng số tín chỉ và cùng bậc đào tạo.");
    }
    return uniqueIds;
  }

  private async syncReciprocalSharedMajors(
    params: {
      sourceMajorId: string;
      program: string;
      name: string;
      credits: number;
      addedMajorIds: string[];
      removedMajorIds: string[];
    },
    transaction: Transaction,
  ) {
    const affectedMajorIds = [...new Set([...params.addedMajorIds, ...params.removedMajorIds])]
      .filter((targetId) => targetId && targetId !== params.sourceMajorId);
    if (affectedMajorIds.length === 0) return;

    const normalizedName = String(params.name || "").normalize("NFC").trim();
    const candidates = await this.subjects.findAll({
      where: {
        majorId: { [Op.in]: affectedMajorIds },
        program: params.program,
        active: true,
        credits: params.credits,
      },
      transaction,
      lock: transaction.LOCK.UPDATE,
    });
    const matchingCounterparts = candidates.filter((counterpart) => (
      counterpart.active !== false
      && counterpart.program === params.program
      && Number(counterpart.credits) === Number(params.credits)
      && String(counterpart.name || "").normalize("NFC").trim() === normalizedName
    ));

    const addedSet = new Set(params.addedMajorIds);
    const removedSet = new Set(params.removedMajorIds);

    for (const counterpart of matchingCounterparts) {
      const currentShared = Array.isArray(counterpart.sharedMajorIds) ? counterpart.sharedMajorIds : [];
      let nextShared = currentShared;

      if (addedSet.has(counterpart.majorId)) {
        nextShared = [...new Set([...currentShared, params.sourceMajorId])]
          .filter((targetId) => targetId !== counterpart.majorId);
      } else if (removedSet.has(counterpart.majorId)) {
        nextShared = currentShared.filter((targetId) => targetId !== params.sourceMajorId);
        if (nextShared.length !== currentShared.length) {
          const [usage] = await this.sequelize.query<{ used: boolean }>(`SELECT EXISTS (
            SELECT 1 FROM course_offerings offering
            JOIN course_offering_class_groups link ON link.course_offering_id=offering.id
            JOIN class_groups linked_group ON linked_group.id=link.class_group_id
            WHERE offering.subject_id=:subjectId AND linked_group.major_id NOT IN (:allowedMajorIds)
          ) AS used`, {
            replacements: { subjectId: counterpart.id, allowedMajorIds: [counterpart.majorId, ...nextShared] },
            transaction,
            type: QueryTypes.SELECT,
          });
          if (usage?.used) {
            throw new ConflictException("Không thể bỏ ngành đang có lớp học phần dùng chung môn này. Giữ ngành đó trong phạm vi để bảo toàn lớp và kết quả đã có.");
          }
        }
      }

      const nextAllowCrossMajor = nextShared.length > 0;
      if (
        !isDeepStrictEqual([...nextShared].sort(), [...currentShared].sort())
        || counterpart.allowCrossMajor !== nextAllowCrossMajor
      ) {
        await counterpart.update(
          { sharedMajorIds: nextShared, allowCrossMajor: nextAllowCrossMajor },
          { transaction },
        );
      }
    }
  }

  private async validateSubjectIdentityUpdate(
    subject: Subject,
    dto: UpdateSubjectDto,
    nextProgram: string,
    transaction: Transaction,
  ) {
    const nextCanonicalId = Object.prototype.hasOwnProperty.call(dto, "canonicalSubjectId")
      ? (dto.canonicalSubjectId || null)
      : (subject.canonicalSubjectId || null);
    const nextAllowCrossMajor = dto.allowCrossMajor ?? subject.allowCrossMajor ?? false;

    await this.validateSubjectIdentityTarget(
      subject.id,
      nextCanonicalId,
      nextAllowCrossMajor,
      dto.majorId || subject.majorId,
      nextProgram,
      transaction,
    );

    const dependentCount = await this.subjects.count({
      where: { canonicalSubjectId: subject.id },
      transaction,
    });
    if (dependentCount > 0 && nextCanonicalId) {
      throw new ConflictException("Học phần đang là môn gốc nên không thể chuyển thành môn tương ứng của một môn khác.");
    }
    if (dependentCount > 0 && nextProgram !== subject.program) {
      throw new ConflictException("Không thể đổi bậc đào tạo của môn gốc đang có môn tương ứng ở ngành khác.");
    }
    if (dependentCount > 0 && dto.majorId !== undefined && dto.majorId !== subject.majorId) {
      throw new ConflictException("Không thể đổi chuyên ngành của môn gốc đang có môn tương ứng ở ngành khác.");
    }
    if (dependentCount > 0 && dto.active === false && subject.active !== false) {
      throw new ConflictException("Không thể ngừng sử dụng môn gốc đang có môn tương ứng ở ngành khác.");
    }
    if (dependentCount > 0 && nextAllowCrossMajor !== true) {
      throw new ConflictException("Không thể tắt học chung khác ngành khi môn gốc vẫn còn môn tương ứng.");
    }

  }

  private async validateSubjectIdentityTarget(
    subjectId: string | undefined,
    canonicalSubjectId: string | null,
    allowCrossMajor: boolean,
    majorId: string,
    program: string,
    transaction: Transaction,
  ) {
    if (subjectId && canonicalSubjectId === subjectId) {
      throw new BadRequestException("Học phần không được tham chiếu chính nó làm học phần gốc.");
    }
    if (canonicalSubjectId && allowCrossMajor) {
      throw new BadRequestException("Học phần alias không thể đồng thời là học phần gốc dùng chung liên ngành.");
    }

    if (canonicalSubjectId) {
      const root = await this.subjects.findByPk(canonicalSubjectId, { transaction, lock: transaction.LOCK.UPDATE });
      if (!root) throw new BadRequestException("Không tìm thấy học phần gốc được chọn.");
      if (root.canonicalSubjectId) throw new BadRequestException("Học phần alias phải trỏ trực tiếp tới một học phần gốc, không được tạo chuỗi mapping.");
      if (root.program !== program) throw new BadRequestException("Học phần alias và học phần gốc phải cùng bậc đào tạo.");
      if (root.majorId === majorId) throw new BadRequestException("Môn tương ứng phải thuộc một chuyên ngành khác.");
      if (root.active === false) throw new BadRequestException("Học phần gốc đã ngừng sử dụng.");
      if (root.allowCrossMajor !== true) throw new BadRequestException("Học phần gốc chưa được cho phép dùng chung liên ngành.");
    }
  }

  async removeSubject(id: string) {
    const subject = await this.subjects.findByPk(id);
    if (!subject) throw new NotFoundException("Không tìm thấy học phần.");
    const curriculumUsage = await this.curriculumEntries.count({ where: { subjectId: id } });
    if (curriculumUsage > 0) throw new ConflictException("Không thể xóa học phần đang nằm trong chương trình đào tạo.");
    const aliasUsage = await this.subjects.count({ where: { canonicalSubjectId: id } });
    if (aliasUsage > 0) throw new ConflictException("Không thể xóa học phần đang là gốc của mapping liên ngành.");
    const offeringUsage = await this.courseOfferings.count({ where: { subjectId: id } });
    if (offeringUsage > 0) throw new ConflictException("Không thể xóa học phần đang được lớp học phần tham chiếu.");
    await subject.destroy();
    return { success: true, message: "Đã xóa học phần." };
  }

  // ===== Lớp học (ClassGroup) =====
  async listClasses(majorId?: string, program?: string, academicYear?: string, intakeRound?: string) {
    const where: Record<string, unknown> = {};
    if (majorId) where.majorId = majorId;
    if (program) where.program = program;
    if (academicYear) where.academicYear = academicYear;
    if (intakeRoundFilter(intakeRound) !== undefined) where.intakeRound = intakeRoundFilter(intakeRound);
    return this.classGroups.findAll({
      where,
      include: [
        { model: Staff, as: "responsibleStaff", attributes: ["id", "name", "email", "status"] },
        { model: Major, as: "major", attributes: ["id", "name"] },
        {
          model: Curriculum,
          as: "curriculum",
          attributes: ["id", "code", "name", "totalCredits", "applicableFromYear", "active"],
        },
      ],
      order: [["academicYear", "DESC"], ["code", "ASC"]],
    });
  }

  async createClass(dto: CreateClassDto) {
    const created = await this.classGroupsService.create(dto as any);
    return this.classGroups.findByPk(created.id, {
      include: [
        { model: Staff, as: "responsibleStaff", attributes: ["id", "name", "email", "status"] },
        { model: Major, as: "major", attributes: ["id", "name"] },
        { model: Curriculum, as: "curriculum", attributes: ["id", "code", "name", "totalCredits", "applicableFromYear", "active"] },
      ],
    });
  }

  async updateClass(id: string, dto: UpdateClassDto) {
    await this.classGroupsService.update(id, dto as any);
    return this.classGroups.findByPk(id, {
      include: [
        { model: Staff, as: "responsibleStaff", attributes: ["id", "name", "email", "status"] },
        { model: Major, as: "major", attributes: ["id", "name"] },
        { model: Curriculum, as: "curriculum", attributes: ["id", "code", "name", "totalCredits", "applicableFromYear", "active"] },
      ],
    });
  }

  async removeClass(id: string) {
    return this.classGroupsService.remove(id);
  }

  // Danh mục học phần của lớp là toàn bộ học phần thuộc CTĐT được chọn trực tiếp cho lớp.
  // Cùng ngành + khóa có thể có nhiều CTĐT khác nhau; không có lớp "gói học phần" trung gian.

  // ===== HỒ SƠ TUYỂN SINH (ADMISSION RECORDS) =====
  async listAdmissionRecords(
    majorId?: string,
    trainingLevel?: string,
    academicYear?: string,
    status?: string,
    disciplineId?: string,
    search?: string,
    pageParam?: string,
    pageSizeParam?: string,
    excludeStatus?: string,
    includeGroup = false,
    admissionStage?: string,
    classGroupId?: string,
    intakeRound?: string,
  ) {
    const page = Math.max(1, Number.parseInt(pageParam || "1", 10) || 1);
    const pageSize = Math.min(100, Math.max(1, Number.parseInt(pageSizeParam || "20", 10) || 20));
    const where: any = {};
    if (majorId) where.majorId = majorId;
    if (trainingLevel) where.trainingLevel = trainingLevel;
    if (academicYear) where.academicYear = academicYear;
    if (intakeRoundFilter(intakeRound) !== undefined) where.intakeRound = intakeRoundFilter(intakeRound);
    if (admissionStage === "learners") {
      where[Op.and] = [admissionLearnerWhere(), {
        [Op.or]: [{ studyStatus: { [Op.notIn]: STUDY_MANAGEMENT_STATUSES } }, { studyStatus: { [Op.is]: null } }],
      }];
    } else if (admissionStage === "study-management") {
      where.trainingLevel = "Thạc sĩ";
      where[Op.and] = [{ studyStatus: { [Op.in]: STUDY_MANAGEMENT_STATUSES } }];
    } else if (admissionStage === "applications") {
      where[Op.and] = [
        { status: { [Op.ne]: "approved" } },
        { [Op.or]: [{ studyStatus: { [Op.notIn]: ["Đã trúng tuyển", "Đang học"] } }, { studyStatus: { [Op.is]: null } }] },
        { [Op.or]: [
          { trainingLevel: { [Op.ne]: "Thạc sĩ" } },
          { studyStatus: { [Op.notIn]: STUDY_MANAGEMENT_STATUSES } },
          { studyStatus: { [Op.is]: null } },
        ] },
      ];
    }

    if (classGroupId) {
      if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(classGroupId)) {
        throw new BadRequestException("Lớp học viên không hợp lệ.");
      }
      where[Op.and] = [...(where[Op.and] || []), literal(`EXISTS (
        SELECT 1 FROM class_group_members AS membership
        JOIN class_groups AS learner_group ON learner_group.id = membership.class_group_id
        WHERE membership.class_group_id = '${classGroupId}' AND learner_group.program = 'masters'
          AND (membership.admission_record_id = "AdmissionRecord"."id"
            OR membership.student_id = "AdmissionRecord"."student_id")
      )`)];
    }

    const effectiveStatus = literal(learnerStudyStatusSql('"AdmissionRecord"'));
    if (status && status !== "ALL") where[Op.and] = [...(where[Op.and] || []), sqlWhere(effectiveStatus,
      admissionStage === "study-management" && status === "Thôi học" ? { [Op.in]: ["Thôi học", "Đã thôi học"] } : status)];
    else if (excludeStatus) where[Op.and] = [...(where[Op.and] || []), sqlWhere(effectiveStatus, { [Op.ne]: excludeStatus })];
    const keyword = search?.trim().slice(0, 100);
    if (keyword) {
      const pattern = `%${keyword}%`;
      const orClauses: Record<string, any>[] = ["fullName", "code", "email", "majorName"].map((field) => ({
        [field]: { [Op.iLike]: pattern },
      }));
      if (isPiiEncryptionEnabled()) {
        const idHash = hashIdCard(keyword);
        const phoneHashValue = hashPhone(keyword);
        if (idHash) orClauses.push({ idCardHash: idHash });
        if (phoneHashValue) orClauses.push({ phoneHash: phoneHashValue });
      } else {
        orClauses.push({ idCard: { [Op.iLike]: pattern } }, { phone: { [Op.iLike]: pattern } });
      }
      where[Op.or] = orClauses;
    }

    const includeMajor = {
      model: Major,
      as: "major",
      attributes: ["id", "name", "disciplineId"],
      ...(disciplineId ? { where: { disciplineId }, required: true } : {}),
    };

    const countWith = (extraWhere: Record<string, unknown> = {}) => this.admissionRecordsModel.count({
      where: Object.keys(extraWhere).length ? { [Op.and]: [where, extraWhere] } : where,
      include: [includeMajor],
      distinct: true,
    });

    const [result, mastersCount, doctoralCount, eligibleCount] = await Promise.all([
      this.admissionRecordsModel.findAndCountAll({
        where,
        attributes: { exclude: ["studyStatus", "photo", "idCardHash", "phoneHash"], include: [[effectiveStatus, "studyStatus"]] },
        include: [includeMajor],
        order: admissionStage === "learners" ? [
          [literal(`COALESCE(NULLIF(BTRIM("AdmissionRecord"."major_name"), ''), "major"."name", '') COLLATE "vi-x-icu"`), "ASC"],
          [literal(`COALESCE(NULLIF(BTRIM("AdmissionRecord"."first_name"), ''), SUBSTRING(BTRIM("AdmissionRecord"."full_name") FROM '[^[:space:]]+$'), '') COLLATE "vi-x-icu"`), "ASC"],
          [literal(`COALESCE("AdmissionRecord"."last_name", "AdmissionRecord"."full_name", '') COLLATE "vi-x-icu"`), "ASC"],
          ["code", "ASC"],
          ["id", "ASC"],
        ] : [["createdAt", "DESC"], ["id", "DESC"]],
        limit: pageSize,
        offset: (page - 1) * pageSize,
        distinct: true,
      }),
      countWith({ trainingLevel: "Thạc sĩ" }),
      countWith({ trainingLevel: "Tiến sĩ" }),
      countWith({ studyStatus: { [Op.in]: ["Đủ điều kiện dự tuyển", "Đã trúng tuyển", "Đang học"] } }),
    ]);

    const total = result.count;
    let rows: any[] = result.rows;

    if (includeGroup && rows.length > 0) {
      const admissionRecordIds = rows.map((row) => row.id);
      const studentIds = rows.map((row) => row.studentId).filter(Boolean);
      const membershipWhere = {
        [Op.or]: [
          { admissionRecordId: { [Op.in]: admissionRecordIds } },
          ...(studentIds.length > 0 ? [{ studentId: { [Op.in]: studentIds } }] : []),
        ],
      };
      const memberships = await this.classGroupMembers.findAll({
        where: membershipWhere,
        include: [{
          model: ClassGroup,
          as: "classGroup",
          where: { program: "masters" },
          attributes: ["id", "code", "name", "academicYear"],
          required: true,
        }],
      });
      const byRecordId = new Map<string, any>();
      const byStudentId = new Map<string, any>();
      for (const membership of memberships) {
        if (membership.admissionRecordId) byRecordId.set(membership.admissionRecordId, membership.classGroup);
        if (membership.studentId) byStudentId.set(membership.studentId, membership.classGroup);
      }
      rows = rows.map((row) => {
        const plain = typeof row.toJSON === "function" ? row.toJSON() : row;
        const group = byRecordId.get(row.id) || (row.studentId ? byStudentId.get(row.studentId) : null);
        return {
          ...plain,
          assignedGroup: group ? {
            id: group.id,
            code: group.code,
            name: group.name,
            academicYear: group.academicYear,
          } : null,
        };
      });
    }

    return {
      data: rows,
      pagination: { page, pageSize, total, totalPages: Math.max(1, Math.ceil(total / pageSize)) },
      stats: { total, mastersCount, doctoralCount, eligibleCount },
    };
  }

  async getAdmissionRecord(id: string) {
    const record = await this.admissionRecordsModel.findByPk(id, {
      attributes: { exclude: ["studyStatus", "idCardHash", "phoneHash"], include: [[literal(learnerStudyStatusSql('"AdmissionRecord"')), "studyStatus"]] },
      include: [{ model: Major, as: "major", attributes: ["id", "name"] }],
    });
    if (!record) throw new NotFoundException("Không tìm thấy hồ sơ tuyển sinh");
    return record;
  }

  private async resolveProfileCategoryType(category: string | null | undefined, transaction?: Transaction): Promise<{ id: string; name: string } | null | undefined> {
    if (typeof this.sequelize?.query !== "function") return undefined;
    try {
      const [matched] = await this.sequelize.query<{ id: string; name: string }>(
        `SELECT t.id, t.name FROM learner_code_types t WHERE t.id = app_resolve_learner_code_type(:category)`,
        { replacements: { category: category ?? "" }, type: QueryTypes.SELECT, transaction },
      );
      return matched || null;
    } catch {
      return undefined;
    }
  }

  async bulkImportAdmissionRecords(dto: BulkImportAdmissionRecordsDto) {
    return this.sequelize.transaction(async (transaction) => {
      await this.sequelize.query("SELECT pg_advisory_xact_lock(21026)", { transaction });
      const seenCodes = new Set<string>();
      const createdRows: any[] = [];
      const baseTs = Date.now();
      for (let index = 0; index < dto.rows.length; index += 1) {
        const { rowNumber, ...row } = dto.rows[index];
        const line = rowNumber ?? index + 2;
        if (row.code) {
          const normalizedCode = row.code.trim().toUpperCase();
          if (seenCodes.has(normalizedCode)) {
            throw new BadRequestException(`Dòng ${line}: Trùng mã học viên "${normalizedCode}" ngay trong file Excel.`);
          }
          seenCodes.add(normalizedCode);
        }
        try {
          const payload = {
            ...row,
            email: row.email?.trim() || `candidate_${baseTs}_${index + 1}@vmu.edu.vn`,
          } as CreateAdmissionRecordDto;
          const created = await this.createAdmissionRecord(payload, transaction);
          createdRows.push(created);
        } catch (error: any) {
          const msg = error?.response?.message || error?.message || "Dữ liệu hồ sơ không hợp lệ.";
          const formatted = Array.isArray(msg) ? msg.join("; ") : String(msg);
          throw new BadRequestException(`Dòng ${line}: ${formatted}`);
        }
      }
      return {
        importedCount: createdRows.length,
        rows: createdRows,
      };
    });
  }

  async createAdmissionRecord(dto: CreateAdmissionRecordDto, transaction?: Transaction): Promise<any> {
    if (dto.intakeRound != null && !transaction) return this.sequelize.transaction(tx => this.createAdmissionRecord(dto, tx));
    if (transaction) await this.sequelize.query('SELECT pg_advisory_xact_lock(21026)', { transaction });
    if (["Bảo lưu", "Đang bảo lưu", "Bảo lưu quá hạn", "Thôi học", "Đã thôi học"].includes(dto.studyStatus || "")) {
      throw new BadRequestException("Tạo hồ sơ học viên trước, sau đó xử lý trong mục Bảo lưu.");
    }
    await this.admissionEvaluation?.guardRecordUpdate(null, dto, transaction);
    let fullName = dto.fullName?.trim();
    if (!fullName) {
      fullName = `${dto.lastName || ""} ${dto.firstName || ""}`.trim();
    }
    if (!fullName) {
      throw new BadRequestException("Họ và tên không được để trống");
    }

    const trainingLevel = dto.trainingLevel || "Thạc sĩ";
    const major = await this.requireAdmissionMajor(dto.majorId, trainingLevel, transaction);
    const matchedType = dto.profileCategory !== undefined ? await this.resolveProfileCategoryType(dto.profileCategory, transaction) : null;
    const payload: Record<string, unknown> = {
      ...dto,
      trainingLevel,
      fullName,
      email: dto.email || `candidate_${Date.now()}@vmu.edu.vn`,
      majorName: major.name,
      ...(matchedType ? { profileCategory: matchedType.name, learnerCodeTypeId: matchedType.id } : {}),
    };

    const created = transaction ? await this.admissionRecordsModel.create(payload as any, { transaction }) : await this.admissionRecordsModel.create(payload as any);
    return this.admissionRecordsModel.findByPk(created.id, {
      include: [{ model: Major, as: "major", attributes: ["id", "name"] }],
      ...(transaction ? { transaction } : {}),
    });
  }

  async updateAdmissionRecord(id: string, dto: UpdateAdmissionRecordDto) {
    return this.sequelize.transaction(async (transaction) => {
      await this.sequelize.query("SELECT pg_advisory_xact_lock(21026)", { transaction });
      const record = await this.admissionRecordsModel.findByPk(id, { transaction, lock: transaction.LOCK.UPDATE });
      if (!record) throw new NotFoundException("Không tìm thấy hồ sơ tuyển sinh");

      if (dto.studyStatus !== undefined && dto.studyStatus !== record.studyStatus
        && [dto.studyStatus, record.studyStatus].some(value => ["Bảo lưu", "Đang bảo lưu", "Bảo lưu quá hạn", "Thôi học", "Đã thôi học"].includes(value || ""))) {
        throw new BadRequestException("Hãy xử lý bảo lưu, tiếp nhận học lại hoặc thôi học trong mục Bảo lưu của học viên.");
      }

      let fullName = dto.fullName?.trim();
      if (!fullName && (dto.lastName !== undefined || dto.firstName !== undefined)) {
        fullName = `${dto.lastName ?? record.lastName ?? ""} ${dto.firstName ?? record.firstName ?? ""}`.trim();
      }
      await this.admissionEvaluation?.guardRecordUpdate(record, dto, transaction);
      const payload: Record<string, unknown> = { ...dto };
      delete payload.majorName;
      if (dto.profileCategory !== undefined) {
        const matchedType = await this.resolveProfileCategoryType(dto.profileCategory, transaction);
        if (matchedType !== undefined) {
          if (record.learnerCodeState === "official") {
            if (dto.profileCategory !== record.profileCategory && matchedType?.id !== record.learnerCodeTypeId) {
              throw new BadRequestException("Hồ sơ đã có mã học viên chính thức. Vui lòng dùng thao tác Gán/đổi loại hồ sơ ở mục Cấp mã học viên.");
            }
            if (matchedType) payload.profileCategory = matchedType.name;
          } else if (matchedType) {
            payload.profileCategory = matchedType.name;
            payload.learnerCodeTypeId = matchedType.id;
          } else {
            payload.learnerCodeTypeId = null;
          }
        }
      }
      if (dto.majorId !== undefined || dto.trainingLevel !== undefined) {
        const major = await this.requireAdmissionMajor(dto.majorId ?? record.majorId, dto.trainingLevel ?? record.trainingLevel, transaction);
        payload.majorId = major.id;
        payload.majorName = major.name;
      }
      if (fullName) payload.fullName = fullName;

      await record.update(payload as any, { transaction });
      // Học viên vừa vào CTĐT chính thức: tự đối chiếu kết quả tiền thạc sĩ/học trước để đề xuất công nhận.
      if (payload.status === "approved" && record.status !== "approved" && this.recognitions) {
        try {
          await this.recognitions.proposeForRecord(id, {}, transaction);
        } catch {
          // Chưa có CTĐT phù hợp hoặc chưa có kết quả học phần: bỏ qua, không chặn việc lưu hồ sơ.
        }
      }
      return this.admissionRecordsModel.findByPk(id, {
        attributes: { exclude: ["studyStatus", "idCardHash", "phoneHash"], include: [[literal(learnerStudyStatusSql('"AdmissionRecord"')), "studyStatus"]] },
        include: [{ model: Major, as: "major", attributes: ["id", "name"] }], transaction,
      });
    });
  }

  async removeAdmissionRecord(id: string) {
    return this.sequelize.transaction(async transaction => {
      await this.sequelize.query("SELECT pg_advisory_xact_lock(21026)", { transaction });
      const record = await this.admissionRecordsModel.findByPk(id, { transaction, lock: transaction.LOCK.UPDATE });
      if (!record) throw new NotFoundException("Không tìm thấy hồ sơ tuyển sinh");
      const [usage] = await this.sequelize.query<{ used: boolean }>(`SELECT (
        EXISTS (SELECT 1 FROM class_group_members WHERE admission_record_id = :id
          OR (CAST(:studentId AS uuid) IS NOT NULL AND student_id = CAST(:studentId AS uuid)))
        OR EXISTS (SELECT 1 FROM class_membership_history WHERE admission_record_id = :id
          OR (CAST(:studentId AS uuid) IS NOT NULL AND student_id = CAST(:studentId AS uuid)))
        OR EXISTS (SELECT 1 FROM course_offering_students WHERE admission_record_id = :id)
        OR EXISTS (SELECT 1 FROM learner_transcript_issues WHERE admission_record_id = :id)
        OR EXISTS (SELECT 1 FROM learner_subject_results WHERE admission_record_id = :id)
        OR EXISTS (SELECT 1 FROM major_transfers WHERE admission_record_id = :id)
        OR EXISTS (SELECT 1 FROM admission_evaluation_history WHERE admission_record_id = :id)
      ) AS used`, { type: "SELECT" as any, transaction, replacements: { id, studentId: record.studentId || null } });
      if (usage?.used) throw new ConflictException("Hồ sơ đã có lịch sử đào tạo hoặc quyết định. Không thể xóa hồ sơ có dữ liệu cần lưu trữ.");
      await record.destroy({ transaction });
      return { success: true, message: "Đã xóa hồ sơ tuyển sinh." };
    });
  }
}
