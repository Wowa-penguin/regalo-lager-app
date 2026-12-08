export interface Product {
  product_id: string;
  name: string;
  category: string;
  total_quantity: number;
  // Also returned by GET /regalo/products; optional so older code is unaffected.
  unit?: string;
  barcode?: string | null;
  min_stock?: number;
  max_stock?: number;
  // Prices: null = ERP hasn't sent this value
  cost_price?: number | null;
  unit_price?: number | null;
  unit_price_2?: number | null;
  unit_price_3?: number | null;
}

export interface MissingProductType {
  id?: number;
  product_id?: string;
  staff_name?: string;
  message?: string;
}
