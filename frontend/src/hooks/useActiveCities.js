import { useEffect, useMemo, useState } from "react";
import axios from "axios";
import { API_BASE_URL } from "../config/http";

export const FALLBACK_CITIES = [
  "An Giang", "Bắc Ninh", "Cà Mau", "Cao Bằng", "Cần Thơ", "Đà Nẵng",
  "Đắk Lắk", "Điện Biên", "Đồng Nai", "Đồng Tháp", "Gia Lai", "Hà Nội",
  "Hà Tĩnh", "Hải Phòng", "Huế", "Hưng Yên", "Khánh Hòa", "Lai Châu",
  "Lạng Sơn", "Lào Cai", "Lâm Đồng", "Nghệ An", "Ninh Bình", "Phú Thọ",
  "Quảng Ngãi", "Quảng Ninh", "Quảng Trị", "Sơn La", "Tây Ninh", "Thái Nguyên",
  "Thanh Hóa", "TP. Hồ Chí Minh", "Tuyên Quang", "Vĩnh Long",
];

/**
 * Loads active provinces/cities from /system/cities (34-province 2-tier catalog),
 * preserving any legacy/current city value so existing records remain selectable.
 */
export default function useActiveCities(currentCity = "") {
  const [cities, setCities] = useState(FALLBACK_CITIES);

  useEffect(() => {
    let cancelled = false;
    axios
      .get(`${API_BASE_URL}/system/cities`, { withCredentials: true })
      .then(({ data }) => {
        if (cancelled) return;
        const rows = Array.isArray(data) ? data : data?.data || [];
        const activeNames = rows
          .filter((row) => row && row.active !== false && String(row.name || "").trim())
          .map((row) => String(row.name).trim());
        if (activeNames.length > 0) {
          setCities(activeNames);
        }
      })
      .catch(() => {
        // Keep fallback 34-province list if catalog endpoint is unavailable.
      });
    return () => {
      cancelled = true;
    };
  }, []);

  return useMemo(() => {
    const current = String(currentCity || "").trim();
    if (!current || cities.includes(current)) return cities;
    return [current, ...cities];
  }, [cities, currentCity]);
}
