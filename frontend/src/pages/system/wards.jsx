import React from "react";
import CatalogManager from "../../components/CatalogManager";

const Wards = () => (
  <CatalogManager
    editOnDoubleClick
    title="Phường xã"
    group="Danh mục chung"
    desc="Danh mục phường, xã theo đơn vị hành chính 2 cấp (trực thuộc Tỉnh / Thành phố)."
    endpoint="/system/wards"
    bulkImportEndpoint="/system/wards/bulk-import"
    itemName="phường xã"
    codeLabel="Mã phường xã"
    nameLabel="Tên phường xã"
    sortable={false}
    parent={{
      field: "cityId",
      label: "Tỉnh / Thành phố",
      columnLabel: "Tỉnh / Thành phố",
      endpoint: "/system/cities",
      display: (row) => row.city?.name || row.district?.city?.name || row.district?.name || "—",
    }}
  />
);
export default Wards;
