export interface BranchInfo {
  id: string;
  name: string;
  code: string;
}

export interface Branch {
  _id: string;
  name: string;
  code: string;
  address?: string;
  phone?: string;
  gstNumber?: string;
  isActive: boolean;
}

export interface User {
  id: string;
  name: string;
  email: string;
  role: string;
  permissions?: string[];
  branchId?: string | null;
  branch?: BranchInfo | null;
}

export interface AuthResponse {
  accessToken: string;
  refreshToken: string;
  user: User;
}
