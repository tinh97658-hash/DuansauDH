import { Transform, Type } from "class-transformer";
import { ArrayMaxSize, ArrayMinSize, IsArray, IsBoolean, IsEmail, IsIn, IsInt, IsNumber, IsOptional, IsString, IsUUID, MaxLength, Min, MinLength, ValidateNested } from "class-validator";

const trim = ({ value }: { value: unknown }) => (value === undefined || value === null ? value : String(value).trim());
const trimUpper = ({ value }: { value: unknown }) => (value === undefined || value === null ? value : String(value).trim().toUpperCase());

export class CreateCatalogDto {
  @IsString() @IsOptional() @MaxLength(30) @Transform(trimUpper) code?: string;
  @IsString() @MaxLength(200) @Transform(trim) name!: string;
  @IsOptional() @IsString() @MaxLength(200) @Transform(trim) englishName?: string;
  @IsOptional() @IsInt() @Min(0) sortOrder?: number;
  @IsOptional() @IsBoolean() active?: boolean;
  // Khóa ngoại (tùy chọn)
  @IsOptional() @IsUUID() cityId?: string;
  @IsOptional() @IsUUID() districtId?: string;
  @IsOptional() @IsUUID() groupId?: string;
  @IsOptional() @IsUUID() trainingLevelId?: string;
  /** Ngành (cấp 1) của chuyên ngành — bảng `disciplines`. */
  @IsOptional() @IsUUID() disciplineId?: string;
  @IsOptional() @IsUUID() majorId?: string;
  @IsOptional() @IsIn(["masters", "doctoral"]) program?: string;
  @IsOptional() @IsUUID() staffId?: string;
  @IsOptional() @IsUUID() unitId?: string | null;
  // Trường bổ sung theo từng danh mục
  @IsOptional() @IsBoolean() isAdmissionScreening?: boolean;
  @IsOptional() @IsNumber({ maxDecimalPlaces: 1 }) @Min(0) durationYears?: number;
  @IsOptional() @IsNumber({ maxDecimalPlaces: 1 }) @Min(0) maxOvertimeYears?: number;
  @IsOptional() @IsInt() @Min(0) credits?: number;
  @IsOptional() @IsString() @MaxLength(2000) @Transform(trim) description?: string;
  @IsOptional() @IsEmail() email?: string;
  @IsOptional() @IsString() @MaxLength(30) @Transform(trim) phone?: string;
  @IsOptional() @IsString() @MaxLength(50) @Transform(trim) academicRank?: string;
  @IsOptional() @IsString() @MaxLength(50) @Transform(trim) academicDegree?: string;
  @IsOptional() @IsString() @MaxLength(50) @Transform(trim) teachingType?: string;
  @IsOptional() @IsString() @MaxLength(50) @Transform(trim) title?: string;
  @IsOptional() @IsString() @MaxLength(150) @Transform(trim) faculty?: string;
  @IsOptional() @IsString() @MaxLength(150) @Transform(trim) department?: string;
  /** Học phần CTĐT được khai báo tương đương (dùng cho học phần bổ sung kiến thức). */
  @IsOptional() @IsUUID() equivalentSubjectId?: string | null;
}

export class UpdateCatalogDto {
  @IsOptional() @IsString() @MaxLength(30) @Transform(trimUpper) code?: string;
  @IsOptional() @IsString() @MaxLength(200) @Transform(trim) name?: string;
  @IsOptional() @IsString() @MaxLength(200) @Transform(trim) englishName?: string;
  @IsOptional() @IsInt() @Min(0) sortOrder?: number;
  @IsOptional() @IsBoolean() active?: boolean;
  @IsOptional() @IsUUID() cityId?: string;
  @IsOptional() @IsUUID() districtId?: string;
  @IsOptional() @IsUUID() groupId?: string;
  @IsOptional() @IsUUID() trainingLevelId?: string;
  /** Ngành (cấp 1) của chuyên ngành — bảng `disciplines`. */
  @IsOptional() @IsUUID() disciplineId?: string;
  @IsOptional() @IsUUID() majorId?: string;
  @IsOptional() @IsIn(["masters", "doctoral"]) program?: string;
  @IsOptional() @IsUUID() staffId?: string;
  @IsOptional() @IsUUID() unitId?: string | null;
  @IsOptional() @IsBoolean() isAdmissionScreening?: boolean;
  @IsOptional() @IsNumber({ maxDecimalPlaces: 1 }) @Min(0) durationYears?: number;
  @IsOptional() @IsNumber({ maxDecimalPlaces: 1 }) @Min(0) maxOvertimeYears?: number;
  @IsOptional() @IsInt() @Min(0) credits?: number;
  @IsOptional() @IsString() @MaxLength(2000) @Transform(trim) description?: string;
  @IsOptional() @IsEmail() email?: string;
  @IsOptional() @IsString() @MaxLength(30) @Transform(trim) phone?: string;
  @IsOptional() @IsString() @MaxLength(50) @Transform(trim) academicRank?: string;
  @IsOptional() @IsString() @MaxLength(50) @Transform(trim) academicDegree?: string;
  @IsOptional() @IsString() @MaxLength(50) @Transform(trim) teachingType?: string;
  @IsOptional() @IsString() @MaxLength(50) @Transform(trim) title?: string;
  @IsOptional() @IsString() @MaxLength(150) @Transform(trim) faculty?: string;
  @IsOptional() @IsString() @MaxLength(150) @Transform(trim) department?: string;
  /** Học phần CTĐT được khai báo tương đương (dùng cho học phần bổ sung kiến thức). */
  @IsOptional() @IsUUID() equivalentSubjectId?: string | null;
}

export class CreateRoomDto {
  @IsOptional() @IsString() @MaxLength(30) @Transform(trim) floor?: string | null;
  @IsString() @MinLength(1) @MaxLength(30) @Transform(trimUpper) code!: string;
  @IsString() @MinLength(1) @MaxLength(200) @Transform(trim) name!: string;
  @IsInt() @Min(1) capacity!: number;
  @IsOptional() @IsBoolean() isActive?: boolean;
}

export class UpdateRoomDto {
  @IsOptional() @IsString() @MaxLength(30) @Transform(trim) floor?: string | null;
  @IsOptional() @IsString() @MinLength(1) @MaxLength(30) @Transform(trimUpper) code?: string;
  @IsOptional() @IsString() @MinLength(1) @MaxLength(200) @Transform(trim) name?: string;
  @IsOptional() @IsInt() @Min(1) capacity?: number;
  @IsOptional() @IsBoolean() isActive?: boolean;
}

export class BulkImportWardsDto {
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(500)
  @ValidateNested({ each: true })
  @Type(() => CreateCatalogDto)
  items!: CreateCatalogDto[];
}
