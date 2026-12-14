import constants from "@/constants/const";
import { StockCountSummary } from "@/types/stockCount";
import { getAuthHeaders } from "@/utils/auth";

const parse = async (res: Response): Promise<StockCountSummary> => {
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(json.error ?? `Server error ${res.status}`);
  return json as StockCountSummary;
};

// What has been counted for this product so far (all counters).
export const fetchStockCount = async (
  productId: string,
): Promise<StockCountSummary> => {
  const res = await fetch(
    `${constants.apiUrl}/regalo/stock-count?product_id=${encodeURIComponent(productId)}`,
    { headers: getAuthHeaders() },
  );
  return parse(res);
};

// Adds a count — counts for the same product are summed on the server.
export const addStockCount = async (
  staffName: string,
  productId: string,
  quantity: number,
): Promise<StockCountSummary> => {
  const res = await fetch(`${constants.apiUrl}/regalo/stock-count`, {
    method: "POST",
    headers: getAuthHeaders(),
    body: JSON.stringify({
      product_id: productId,
      staff_name: staffName,
      quantity,
    }),
  });
  return parse(res);
};

export const deleteStockCount = async (
  entryId: number,
): Promise<StockCountSummary> => {
  const res = await fetch(`${constants.apiUrl}/regalo/stock-count/${entryId}`, {
    method: "DELETE",
    headers: getAuthHeaders(),
  });
  return parse(res);
};
