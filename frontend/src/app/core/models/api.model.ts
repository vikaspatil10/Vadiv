export interface ApiResponse<T = unknown> {
  success: boolean;
  data: T;
  message: string;
  errors: { field: string; message: string; code: string }[] | null;
  meta: PaginationMeta | null;
}

export interface PaginationMeta {
  page: number;
  pageSize: number;
  total: number;
  totalPages: number;
}
