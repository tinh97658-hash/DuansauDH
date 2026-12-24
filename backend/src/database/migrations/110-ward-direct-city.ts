import { DataTypes } from "sequelize";

/**
 * Migration 110: Support 2-tier administrative model (Tỉnh/Thành phố -> Phường/Xã)
 * per Resolution 202/2025/QH15 while remaining backward-compatible with legacy district_id.
 */
export async function up({ context: qi }: any) {
  await qi.sequelize.transaction(async (transaction: any) => {
    const table = await qi.describeTable("wards", { transaction });

    if (!table.city_id) {
      await qi.addColumn(
        "wards",
        "city_id",
        {
          type: DataTypes.UUID,
          allowNull: true,
          references: { model: "cities", key: "id" },
          onUpdate: "CASCADE",
          onDelete: "RESTRICT",
        },
        { transaction },
      );
    }

    // Backfill city_id from legacy district_id if any rows exist
    await qi.sequelize.query(
      `UPDATE wards w
       SET city_id = d.city_id
       FROM districts d
       WHERE w.district_id = d.id AND w.city_id IS NULL`,
      { transaction },
    );

    if (table.district_id && table.district_id.allowNull === false) {
      await qi.changeColumn(
        "wards",
        "district_id",
        {
          type: DataTypes.UUID,
          allowNull: true,
        },
        { transaction },
      );
    }

    await qi.sequelize.query(
      `CREATE INDEX IF NOT EXISTS wards_city_id_idx ON wards (city_id)`,
      { transaction },
    );
  });
}

export async function down({ context: qi }: any) {
  await qi.sequelize.transaction(async (transaction: any) => {
    await qi.sequelize.query(`DROP INDEX IF EXISTS wards_city_id_idx`, { transaction });
    const table = await qi.describeTable("wards", { transaction });
    if (table.city_id) {
      await qi.removeColumn("wards", "city_id", { transaction });
    }
  });
}
