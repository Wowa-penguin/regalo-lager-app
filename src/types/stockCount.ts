export interface StockCountEntry {
  id: number;
  quantity: number;
  staff_name: string;
  created_at: string;
}

// Returned by GET/POST /regalo/stock-count and DELETE /regalo/stock-count/<id>
export interface StockCountSummary {
  product_id: string;
  counted: number;
  stock: number;
  marked: boolean;
  entries: StockCountEntry[];
}
