import { SystemService } from "../../src/system/system.service.js";

function makeService() {
  const wards = {
    findAll: jest.fn().mockResolvedValue([{ code: "EXIST01" }]),
    bulkCreate: jest.fn().mockResolvedValue([]),
  };
  const cities = {
    findAll: jest.fn().mockResolvedValue([{ id: "city-hp" }]),
  };
  const districts = {
    findAll: jest.fn().mockResolvedValue([{ id: "dist-1", cityId: "city-hp" }]),
  };

  const service = new SystemService(
    {} as any, // ethnicities
    {} as any, // nationalities
    cities as any,
    districts as any,
    wards as any,
    {} as any, // trainingModeGroups
    {} as any, // trainingModes
    {} as any, // trainingLevels
    {} as any, // disciplines
    {} as any, // majors
    {} as any, // studyStatuses
    {} as any, // bridgeKnowledgeSubjects
    {} as any, // lecturers
    {} as any, // staff
    {} as any, // rooms
    {} as any, // subjects
  );

  return { service, wards, cities, districts };
}

describe("SystemService.bulkImportWards", () => {
  it("bulk-inserts valid 2-tier wards and reports duplicates/invalid rows without aborting", async () => {
    const { service, wards } = makeService();

    const result = await service.bulkImportWards([
      { code: "hp-01", name: "Phường Lạch Tray", cityId: "city-hp" },
      { code: "EXIST01", name: "Trùng DB", cityId: "city-hp" },
      { code: "HP-01", name: "Trùng trong lô", cityId: "city-hp" },
      { code: "HP-02", name: "Sai tỉnh", cityId: "city-missing" },
      { code: "HP-03", name: "Thiếu tỉnh" },
      { code: "HP-04", name: "Kế thừa từ quận cũ", districtId: "dist-1" },
    ]);

    expect(result.created).toBe(2);
    expect(result.errors).toHaveLength(4);
    expect(result.errors.map((e) => e.index)).toEqual([1, 2, 3, 4]);
    expect(wards.bulkCreate).toHaveBeenCalledTimes(1);
    expect(wards.bulkCreate).toHaveBeenCalledWith([
      expect.objectContaining({ code: "HP-01", name: "Phường Lạch Tray", cityId: "city-hp" }),
      expect.objectContaining({ code: "HP-04", name: "Kế thừa từ quận cũ", cityId: "city-hp", districtId: "dist-1" }),
    ]);
  });
});
