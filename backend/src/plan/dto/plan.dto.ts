import { Transform, Type } from "class-transformer";
import { normalizeTrainingLevel, STUDY_STATUS_VALUES } from "../admission-values.js";
import { SUBJECT_KNOWLEDGE_CODES } from '../subject-knowledge-groups.js';
import { ArrayMaxSize, ArrayMinSize, ArrayNotEmpty, ArrayUnique, IsArray, IsBoolean, IsIn, IsInt, IsOptional, IsString, IsUUID, Matches, Max, MaxLength, Min, ValidateNested } from "class-validator";

const trim = ({ value }: { value: unknown }) => (value === undefined || value === null ? value : String(value).trim());
const trimUpper = ({ value }: { value: unknown }) => (value === undefined || value === null ? value : String(value).trim().toUpperCase());

// ===== Học phần =====
export class CreateSubjectDto {
  @IsInt() @Min(1) codeNumber!: number;
  @IsString() @MaxLength(20) @Transform(trimUpper) codeText!: string;
  @IsString() @MaxLength(200) @Transform(trim) name!: string;
  @IsUUID() majorId!: string;
  @IsOptional() @IsIn(["masters", "doctoral"]) program?: string;
  @IsOptional() @IsInt() @Min(0) credits?: number;
  @IsOptional() @IsBoolean() majorAssignment?: boolean;
  @IsOptional() @IsIn(SUBJECT_KNOWLEDGE_CODES) subjectType?: string;
  @IsOptional() @IsBoolean() isRequired?: boolean;
  @IsOptional() @IsInt() @Min(0) sortOrder?: number;
  @IsOptional() @IsBoolean() active?: boolean;
  @IsOptional() @IsUUID() canonicalSubjectId?: string | null;
  @IsOptional() @IsBoolean() allowCrossMajor?: boolean;
  @IsOptional() @IsArray() @ArrayUnique() @IsUUID("4", { each: true }) sharedMajorIds?: string[];
}

export class UpdateSubjectDto {
  @IsOptional() @IsInt() @Min(1) codeNumber?: number;
  @IsOptional() @IsString() @MaxLength(20) @Transform(trimUpper) codeText?: string;
  @IsOptional() @IsString() @MaxLength(200) @Transform(trim) name?: string;
  @IsOptional() @IsUUID() majorId?: string;
  @IsOptional() @IsIn(["masters", "doctoral"]) program?: string;
  @IsOptional() @IsInt() @Min(0) credits?: number;
  @IsOptional() @IsBoolean() majorAssignment?: boolean;
  @IsOptional() @IsIn(SUBJECT_KNOWLEDGE_CODES) subjectType?: string;
  @IsOptional() @IsBoolean() isRequired?: boolean;
  @IsOptional() @IsInt() @Min(0) sortOrder?: number;
  @IsOptional() @IsBoolean() active?: boolean;
  @IsOptional() @IsUUID() canonicalSubjectId?: string | null;
  @IsOptional() @IsBoolean() allowCrossMajor?: boolean;
  @IsOptional() @IsArray() @ArrayUnique() @IsUUID("4", { each: true }) sharedMajorIds?: string[];
}

export class SharedSubjectCodeDto {
  @IsUUID() majorId!: string;
  @IsInt() @Min(1) codeNumber!: number;
  @IsString() @MaxLength(20) @Transform(trimUpper) codeText!: string;
}

export class CreateSharedSubjectsDto {
  @ValidateNested() @Type(() => CreateSubjectDto) source!: CreateSubjectDto;
  @IsArray() @ArrayMinSize(1) @ArrayUnique((item: SharedSubjectCodeDto) => item.majorId)
  @ValidateNested({ each: true }) @Type(() => SharedSubjectCodeDto)
  counterparts!: SharedSubjectCodeDto[];
}

export class CreateSubjectFromExistingDto {
  @ValidateNested() @Type(() => CreateSubjectDto) source!: CreateSubjectDto;
  @IsOptional() @IsArray() @ArrayUnique() @IsUUID("4", { each: true })
  existingSubjectIds?: string[];
  @IsOptional() @IsArray() @ArrayUnique((item: SharedSubjectCodeDto) => item.majorId)
  @ValidateNested({ each: true }) @Type(() => SharedSubjectCodeDto)
  counterparts?: SharedSubjectCodeDto[];
}

// ===== Chương trình đào tạo (CTĐT theo ngành + bậc + khóa) =====
export class CurriculumBlockDto {
  @IsString() @MaxLength(30) @Transform(trimUpper) code!: string;
  @IsString() @MaxLength(200) @Transform(trim) name!: string;
  @IsOptional() @IsInt() @Min(0) minCredits?: number;
  @IsOptional() @IsInt() @Min(0) sortOrder?: number;
}

export class CurriculumElectiveGroupDto {
  @IsString() @MaxLength(30) @Transform(trimUpper) code!: string;
  @IsString() @MaxLength(200) @Transform(trim) name!: string;
  @IsOptional() @IsInt() @Min(0) minCredits?: number;
  @IsOptional() @IsInt() @Min(0) maxCredits?: number;
  @IsOptional() @IsInt() @Min(0) sortOrder?: number;
}

export class CurriculumSubjectEntryDto {
  @IsUUID() subjectId!: string;
  @IsOptional() @IsString() @MaxLength(30) @Transform(trimUpper) blockCode?: string;
  @IsOptional() @IsString() @MaxLength(30) @Transform(trimUpper) electiveGroupCode?: string | null;
  @IsOptional() @IsBoolean() isRequired?: boolean;
  @IsOptional() @IsInt() @Min(0) credits?: number;
  @IsOptional() @IsInt() @Min(0) sortOrder?: number;
}

export class CreateCurriculumDto {
  @IsString() @MaxLength(60) @Transform(trimUpper) code!: string;
  @IsString() @MaxLength(200) @Transform(trim) name!: string;
  @IsUUID() majorId!: string;
  @IsOptional() @IsIn(["masters", "doctoral"]) program?: string;
  @IsOptional() @IsString() @MaxLength(20) @Transform(trim) applicableFromYear?: string;
  @IsOptional() @IsInt() @Min(0) totalCredits?: number;
  @IsOptional() @IsBoolean() active?: boolean;
  @IsOptional() @IsString() @MaxLength(2000) @Transform(trim) note?: string;
  @IsOptional() @IsArray() @ValidateNested({ each: true }) @Type(() => CurriculumBlockDto) blocks?: CurriculumBlockDto[];
  @IsOptional() @IsArray() @ValidateNested({ each: true }) @Type(() => CurriculumElectiveGroupDto) electiveGroups?: CurriculumElectiveGroupDto[];
  @IsOptional() @IsArray() @ValidateNested({ each: true }) @Type(() => CurriculumSubjectEntryDto) subjects?: CurriculumSubjectEntryDto[];
}

export class UpdateCurriculumDto {
  @IsOptional() @IsString() @MaxLength(60) @Transform(trimUpper) code?: string;
  @IsOptional() @IsString() @MaxLength(200) @Transform(trim) name?: string;
  @IsOptional() @IsUUID() majorId?: string;
  @IsOptional() @IsIn(["masters", "doctoral"]) program?: string;
  @IsOptional() @IsString() @MaxLength(20) @Transform(trim) applicableFromYear?: string;
  @IsOptional() @IsInt() @Min(0) totalCredits?: number;
  @IsOptional() @IsBoolean() active?: boolean;
  @IsOptional() @IsString() @MaxLength(2000) @Transform(trim) note?: string;
}

export class SetCurriculumSubjectsDto {
  @IsOptional() @IsArray() @ArrayUnique((group: CurriculumElectiveGroupDto) => group.code)
  @ValidateNested({ each: true }) @Type(() => CurriculumElectiveGroupDto) electiveGroups?: CurriculumElectiveGroupDto[];
  @IsArray() @ArrayUnique((entry: CurriculumSubjectEntryDto) => entry.subjectId)
  @ValidateNested({ each: true }) @Type(() => CurriculumSubjectEntryDto) subjects!: CurriculumSubjectEntryDto[];
}

export class UpdateCurriculumSubjectRequirementDto {
  @IsBoolean() isRequired!: boolean;
}

// ===== Lớp học (class group) =====
export class CreateClassDto {
  @IsOptional() @IsUUID() responsibleStaffId?: string;
  @IsString() @MaxLength(30) @Transform(trimUpper) code!: string;
  @IsString() @MaxLength(200) @Transform(trim) name!: string;
  @IsOptional() @IsIn(["masters", "doctoral"]) program?: string;
  @IsOptional() @IsUUID() majorId?: string;
  @IsOptional() @IsUUID() curriculumId?: string;
  @IsOptional() @IsString() @MaxLength(20) academicYear?: string;
  @IsOptional() @IsString() @MaxLength(2000) @Transform(trim) note?: string;
}

export class UpdateClassDto {
  @IsOptional() @IsString() @MaxLength(30) @Transform(trimUpper) code?: string;
  @IsOptional() @IsString() @MaxLength(200) @Transform(trim) name?: string;
  @IsOptional() @IsIn(["masters", "doctoral"]) program?: string;
  @IsOptional() @IsUUID() majorId?: string;
  @IsOptional() @IsUUID() curriculumId?: string;
  @IsOptional() @IsString() @MaxLength(20) academicYear?: string;
  @IsOptional() @IsString() @MaxLength(2000) @Transform(trim) note?: string;
}

// ===== Hồ sơ tuyển sinh (Admission Record) =====
export class CreateAdmissionRecordDto {
  @IsOptional() @IsString() @MaxLength(50) @Transform(trimUpper) code?: string;
  @IsOptional() @IsString() lastName?: string;
  @IsOptional() @IsString() firstName?: string;
  @IsString() @Transform(trim) fullName!: string;
  @IsOptional() @IsString() dob?: string;
  @IsOptional() @IsString() @Matches(/^(?:[0-9]{13})?$/, { message: "CCCD nếu nhập phải gồm đúng 13 chữ số" }) idCard?: string;
  @IsOptional() @IsString() gender?: string;
  @IsOptional() @IsString() email?: string;
  @IsOptional() @IsString() @Matches(/^(?:[0-9]{10})?$/, { message: "Số điện thoại nếu nhập phải gồm đúng 10 chữ số" }) phone?: string;
  @IsOptional() @IsString() pob?: string;
  @IsOptional() @IsString() receiptType?: string;
  @IsOptional() @IsString() profileCategory?: string;
  @IsOptional() @IsString() admissionDate?: string;
  @IsOptional() @IsString() photo?: string;

  @IsOptional() @IsBoolean() isExemptForeignLanguage?: boolean;
  @IsOptional() @IsString() trainingModeGroup?: string;
  @IsOptional() @Transform(({ value }) => normalizeTrainingLevel(value)) @IsIn(["Thạc sĩ", "Tiến sĩ"]) trainingLevel?: string;
  @IsOptional() @IsUUID() trainingModeId?: string;
  @IsOptional() @IsString() trainingModeName?: string;
  @IsUUID() majorId!: string;
  @IsOptional() @IsString() majorName?: string;
  @IsOptional() @IsString() language?: string;
  @IsOptional() @Transform(trim) @IsIn(STUDY_STATUS_VALUES) studyStatus?: string;
  @IsOptional() @IsString() academicYear?: string;
  @IsOptional() @IsInt() @Min(1) @Max(99) intakeRound?: number | null;

  @IsOptional() @IsString() nationality?: string;
  @IsOptional() @IsString() ethnicity?: string;
  @IsOptional() @IsString() religion?: string;
  @IsOptional() @IsString() city?: string;
  @IsOptional() @IsString() ward?: string;

  @IsOptional() documents?: Record<string, boolean>;

  @IsOptional() @IsString() priorityObject?: string;
  @IsOptional() @IsString() workplace?: string;
  @IsOptional() @IsString() job?: string;
  @IsOptional() @IsInt() supplementSubjectsCount?: number;
  @IsOptional() @IsString() gradSchool?: string;
  @IsOptional() @IsString() gradDegreeType?: string;
  @IsOptional() @IsString() gradYear?: string;
  @IsOptional() @IsString() gpa?: string;
  @IsOptional() @IsString() gradMajor?: string;
  @IsOptional() @IsString() gradClassification?: string;
  @IsOptional() @IsString() diplomaNumber?: string;
  @IsOptional() @IsString() registryBookNumber?: string;

  @IsOptional() @IsIn(["pending", "approved", "rejected"]) status?: string;
  @IsOptional() @IsString() note?: string;
  @IsOptional() extraData?: Record<string, any>;
}

export class BulkImportAdmissionRecordRowDto {
  @IsOptional() @IsInt() @Min(1) rowNumber?: number;
  @IsOptional() @IsString() @MaxLength(50) @Transform(trimUpper) code?: string;
  @IsOptional() @IsString() lastName?: string;
  @IsOptional() @IsString() firstName?: string;
  @IsString() @Transform(trim) fullName!: string;
  @IsOptional() @IsString() dob?: string;
  @IsOptional() @IsString() @Matches(/^(?:[0-9]{9,13})?$/, { message: "CMND/CCCD nếu nhập phải gồm từ 9 đến 13 chữ số" }) idCard?: string;
  @IsOptional() @IsString() gender?: string;
  @IsOptional() @IsString() email?: string;
  @IsOptional() @IsString() @Matches(/^(?:[0-9]{10,11})?$/, { message: "Số điện thoại nếu nhập phải gồm 10 hoặc 11 chữ số" }) phone?: string;
  @IsOptional() @IsString() pob?: string;
  @IsOptional() @IsString() receiptType?: string;
  @IsOptional() @IsString() profileCategory?: string;
  @IsOptional() @IsString() admissionDate?: string;
  @IsOptional() @IsString() photo?: string;

  @IsOptional() @IsBoolean() isExemptForeignLanguage?: boolean;
  @IsOptional() @IsString() trainingModeGroup?: string;
  @IsOptional() @Transform(({ value }) => normalizeTrainingLevel(value)) @IsIn(["Thạc sĩ", "Tiến sĩ"]) trainingLevel?: string;
  @IsOptional() @IsUUID() trainingModeId?: string;
  @IsOptional() @IsString() trainingModeName?: string;
  @IsUUID() majorId!: string;
  @IsOptional() @IsString() majorName?: string;
  @IsOptional() @IsString() language?: string;
  @IsOptional() @Transform(trim) @IsIn(STUDY_STATUS_VALUES) studyStatus?: string;
  @IsOptional() @IsString() academicYear?: string;
  @IsOptional() @IsInt() @Min(1) @Max(99) intakeRound?: number | null;

  @IsOptional() @IsString() nationality?: string;
  @IsOptional() @IsString() ethnicity?: string;
  @IsOptional() @IsString() religion?: string;
  @IsOptional() @IsString() city?: string;
  @IsOptional() @IsString() ward?: string;

  @IsOptional() documents?: Record<string, boolean>;

  @IsOptional() @IsString() priorityObject?: string;
  @IsOptional() @IsString() workplace?: string;
  @IsOptional() @IsString() job?: string;
  @IsOptional() @IsInt() @Min(0) supplementSubjectsCount?: number;
  @IsOptional() @IsString() gradSchool?: string;
  @IsOptional() @IsString() gradDegreeType?: string;
  @IsOptional() @IsString() gradYear?: string;
  @IsOptional() @IsString() gpa?: string;
  @IsOptional() @IsString() gradMajor?: string;
  @IsOptional() @IsString() gradClassification?: string;
  @IsOptional() @IsString() diplomaNumber?: string;
  @IsOptional() @IsString() registryBookNumber?: string;

  @IsOptional() @IsIn(["pending", "approved", "rejected"]) status?: string;
  @IsOptional() @IsString() note?: string;
  @IsOptional() extraData?: Record<string, any>;
}

export class BulkImportAdmissionRecordsDto {
  @IsArray() @ArrayMinSize(1) @ArrayMaxSize(2000)
  @ValidateNested({ each: true }) @Type(() => BulkImportAdmissionRecordRowDto)
  rows!: BulkImportAdmissionRecordRowDto[];
}

export class UpdateAdmissionRecordDto {
  @IsOptional() @IsString() @MaxLength(50) @Transform(trimUpper) code?: string;
  @IsOptional() @IsString() lastName?: string;
  @IsOptional() @IsString() firstName?: string;
  @IsOptional() @IsString() @Transform(trim) fullName?: string;
  @IsOptional() @IsString() dob?: string;
  @IsOptional() @IsString() @Matches(/^(?:[0-9]{13})?$/, { message: "CCCD nếu nhập phải gồm đúng 13 chữ số" }) idCard?: string;
  @IsOptional() @IsString() gender?: string;
  @IsOptional() @IsString() email?: string;
  @IsOptional() @IsString() @Matches(/^(?:[0-9]{10})?$/, { message: "Số điện thoại nếu nhập phải gồm đúng 10 chữ số" }) phone?: string;
  @IsOptional() @IsString() pob?: string;
  @IsOptional() @IsString() receiptType?: string;
  @IsOptional() @IsString() profileCategory?: string;
  @IsOptional() @IsString() admissionDate?: string;
  @IsOptional() @IsString() photo?: string;

  @IsOptional() @IsBoolean() isExemptForeignLanguage?: boolean;
  @IsOptional() @IsString() trainingModeGroup?: string;
  @IsOptional() @Transform(({ value }) => normalizeTrainingLevel(value)) @IsIn(["Thạc sĩ", "Tiến sĩ"]) trainingLevel?: string;
  @IsOptional() @IsUUID() trainingModeId?: string;
  @IsOptional() @IsString() trainingModeName?: string;
  @IsOptional() @IsUUID() majorId?: string;
  @IsOptional() @IsString() majorName?: string;
  @IsOptional() @IsString() language?: string;
  @IsOptional() @Transform(trim) @IsIn(STUDY_STATUS_VALUES) studyStatus?: string;
  @IsOptional() @IsString() academicYear?: string;
  @IsOptional() @IsInt() @Min(1) @Max(99) intakeRound?: number | null;

  @IsOptional() @IsString() nationality?: string;
  @IsOptional() @IsString() ethnicity?: string;
  @IsOptional() @IsString() religion?: string;
  @IsOptional() @IsString() city?: string;
  @IsOptional() @IsString() ward?: string;

  @IsOptional() documents?: Record<string, boolean>;

  @IsOptional() @IsString() priorityObject?: string;
  @IsOptional() @IsString() workplace?: string;
  @IsOptional() @IsString() job?: string;
  @IsOptional() @IsInt() supplementSubjectsCount?: number;
  @IsOptional() @IsString() gradSchool?: string;
  @IsOptional() @IsString() gradDegreeType?: string;
  @IsOptional() @IsString() gradYear?: string;
  @IsOptional() @IsString() gpa?: string;
  @IsOptional() @IsString() gradMajor?: string;
  @IsOptional() @IsString() gradClassification?: string;
  @IsOptional() @IsString() diplomaNumber?: string;
  @IsOptional() @IsString() registryBookNumber?: string;

  @IsOptional() @IsIn(["pending", "approved", "rejected"]) status?: string;
  @IsOptional() @IsString() note?: string;
  @IsOptional() extraData?: Record<string, any>;
}

// ===== Chuyển chuyên ngành =====
export class RequestMajorTransferDto {
  @IsUUID() toMajorId!: string;
  @IsOptional() @IsString() @MaxLength(2000) @Transform(trim) reason?: string;
}

export class DecideMajorTransferDto {
  @IsIn(["approved", "rejected"]) decision!: "approved" | "rejected";
  @IsOptional() @IsUUID() toCurriculumId?: string;
  @IsOptional() @IsString() @MaxLength(2000) @Transform(trim) note?: string;
}

export class UpdateSubjectRecognitionDto {
  @IsIn(["approved", "rejected"]) status!: "approved" | "rejected";
  @IsOptional() @IsString() @MaxLength(2000) @Transform(trim) note?: string;
}

// ===== Kết quả học phần cá nhân (tiền thạc sĩ / học trước / chính khóa) =====
export class CreateLearningResultDto {
  @IsOptional() @IsUUID() subjectId?: string;
  @IsOptional() @IsUUID() bridgeKnowledgeSubjectId?: string;
  @IsIn(["pre_masters", "early_enrollment", "regular", "external"]) sourceType!: string;
  @IsOptional() @IsUUID() courseOfferingId?: string | null;
  @IsOptional() @IsString() @MaxLength(20) @Transform(trim) academicYear?: string | null;
  @IsOptional() @IsIn(["registered", "studying", "completed"]) status?: string;
  @IsOptional() @IsIn(["pending", "passed", "failed", "exempt"]) result?: string;
  @IsOptional() @Type(() => Number) score?: number | null;
  @IsOptional() @IsString() @MaxLength(30) completedAt?: string | null;
  @IsOptional() @IsString() @MaxLength(100) @Transform(trim) decisionNo?: string | null;
  @IsOptional() @IsString() @MaxLength(200) @Transform(trim) institution?: string | null;
  @IsOptional() @IsString() @MaxLength(2000) @Transform(trim) note?: string | null;
}

export class UpdateLearningResultDto {
  @IsOptional() @IsUUID() subjectId?: string;
  @IsOptional() @IsUUID() bridgeKnowledgeSubjectId?: string;
  @IsOptional() @IsIn(["pre_masters", "early_enrollment", "regular", "external"]) sourceType?: string;
  @IsOptional() @IsUUID() courseOfferingId?: string | null;
  @IsOptional() @IsString() @MaxLength(20) @Transform(trim) academicYear?: string | null;
  @IsOptional() @IsIn(["registered", "studying", "completed"]) status?: string;
  @IsOptional() @IsIn(["pending", "passed", "failed", "exempt"]) result?: string;
  @IsOptional() @Type(() => Number) score?: number | null;
  @IsOptional() @IsString() @MaxLength(30) completedAt?: string | null;
  @IsOptional() @IsString() @MaxLength(100) @Transform(trim) decisionNo?: string | null;
  @IsOptional() @IsString() @MaxLength(200) @Transform(trim) institution?: string | null;
  @IsOptional() @IsString() @MaxLength(2000) @Transform(trim) note?: string | null;
}

export class ProposeRecognitionsDto {
  @IsOptional() @IsBoolean() requireReview?: boolean;
  @IsOptional() @IsUUID() curriculumId?: string;
  @IsOptional() @IsUUID() majorTransferId?: string;
}

export class DecideRecognitionDto {
  @IsIn(["approved", "rejected"]) decision!: "approved" | "rejected";
  @IsOptional() @IsString() @MaxLength(100) @Transform(trim) decisionNo?: string;
  @IsOptional() @IsString() @MaxLength(2000) @Transform(trim) note?: string;
  /** Với đề xuất "chỉ trùng tên", hội đồng có thể chọn học phần CTĐT đích khác. */
  @IsOptional() @IsUUID() targetSubjectId?: string;
}
