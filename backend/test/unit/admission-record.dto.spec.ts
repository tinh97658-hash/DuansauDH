import "reflect-metadata";
import { plainToInstance } from "class-transformer";
import { validate } from "class-validator";
import { CreateAdmissionRecordDto, UpdateAdmissionRecordDto } from "../../src/plan/dto/plan.dto.js";

const validRecord = {
  fullName: "Test student",
  majorId: "123e4567-e89b-42d3-a456-426614174000",
  phone: "0912345678",
  idCard: "031090001234",
};

describe.each([CreateAdmissionRecordDto, UpdateAdmissionRecordDto])("%p contact validation", (Dto) => {
  it.each(["Nộp hồ sơ đầu vào", "Đang học", "Thôi học", "Bảo lưu", "Đã tốt nghiệp", "Xoá tên"])("accepts study status %s", async (studyStatus) => {
    expect(await validate(plainToInstance(Dto, { ...validRecord, studyStatus }))).toHaveLength(0);
  });
  it('normalizes manual learner codes and rejects codes longer than storage allows', async () => {
    const dto = plainToInstance(Dto, { ...validRecord, code: ' hv26001 ' });
    expect(await validate(dto)).toHaveLength(0);
    expect(dto.code).toBe('HV26001');
    const errors = await validate(plainToInstance(Dto, { ...validRecord, code: 'X'.repeat(51) }));
    expect(errors.some(error => error.property === 'code')).toBe(true);
  });
  it("accepts 12-digit CCCD, 9-digit CMND, passports, and flexible phone numbers while preserving leading zeros", async () => {
    const dto = plainToInstance(Dto, validRecord);
    expect(await validate(dto)).toHaveLength(0);
    expect(dto.phone).toBe(validRecord.phone);
    expect(dto.idCard).toBe(validRecord.idCard);
    expect(await validate(plainToInstance(Dto, { ...validRecord, idCard: "031234567", phone: "01234567890" }))).toHaveLength(0);
    expect(await validate(plainToInstance(Dto, { ...validRecord, idCard: "C12345678", phone: "+84 912 345 678" }))).toHaveLength(0);
  });

  it.each([
    ["phone", "0".repeat(31)],
    ["idCard", "0".repeat(51)],
  ])("rejects overly long %s", async (field, value) => {
    const errors = await validate(plainToInstance(Dto, { ...validRecord, [field]: value }));
    expect(errors.some((error) => error.property === field)).toBe(true);
  });
  it.each([undefined, null, ""])("allows blank contact fields: %p", async (value) => {
    expect(await validate(plainToInstance(Dto, { ...validRecord, phone: value, idCard: value }))).toHaveLength(0);
  });
});

it("allows creating a record without contact fields", async () => {
  const errors = await validate(plainToInstance(CreateAdmissionRecordDto, {
    fullName: validRecord.fullName, majorId: validRecord.majorId,
  }));
  expect(errors).toHaveLength(0);
});

it("allows updates that do not change contact fields", async () => {
  expect(await validate(plainToInstance(UpdateAdmissionRecordDto, { note: "Updated" }))).toHaveLength(0);
});
