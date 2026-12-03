import { apiRequest } from "@/lib/api-client";

export interface AuthUser {
  id: string;
  email: string;
  display_name: string;
  username?: string | null;
  bio?: string | null;
  has_push_subscription?: boolean;
  status: string;
  created_at: string;
}

export interface ProfileUpdatePayload {
  display_name?: string;
  username?: string | null;
  bio?: string | null;
}

export interface UserSearchItem {
  id: string;
  display_name: string;
  username?: string | null;
  masked_email: string;
}

export interface PublicBankAccount {
  wallet_id: string;
  name: string;
  bank_code: string;
  bank_name: string;
  account_number: string;
  account_holder_name?: string | null;
  is_default_payout: boolean;
  qr_payload: string;
}

export interface PublicUserProfile {
  display_name: string;
  username: string;
  bio?: string | null;
  accounts: PublicBankAccount[];
}

export interface PublicQRGenerateResponse {
  qr_payload: string;
  bank_code: string;
  bank_name: string;
  account_number: string;
  account_holder_name?: string | null;
  amount?: number | null;
  memo?: string | null;
}

export const authService = {
  getMe: async () => {
    return apiRequest<AuthUser>("/api/v1/auth/me");
  },

  updateProfile: async (data: ProfileUpdatePayload) => {
    return apiRequest<AuthUser>("/api/v1/auth/profile", {
      method: "PATCH",
      body: JSON.stringify(data),
    });
  },

  login: async (email: string, password: string) => {
    return apiRequest<{ user: AuthUser }>("/api/v1/auth/login", {
      method: "POST",
      body: JSON.stringify({ email, password }),
    });
  },

  register: async (email: string, password: string, display_name: string) => {
    return apiRequest<{ user: AuthUser }>("/api/v1/auth/register", {
      method: "POST",
      body: JSON.stringify({ email, password, display_name }),
    });
  },

  logout: async () => {
    return apiRequest<void>("/api/v1/auth/logout", {
      method: "POST",
    });
  },

  revokeAllSessions: async () => {
    return apiRequest<{ message: string }>("/api/v1/auth/revoke-all", {
      method: "POST",
    });
  },

  searchUsers: async (q: string) => {
    return apiRequest<UserSearchItem[]>(
      `/api/v1/users/search?q=${encodeURIComponent(q)}`
    );
  },

  getPublicProfile: async (username: string) => {
    const clean = username.replace(/^@/, "");
    return apiRequest<PublicUserProfile>(
      `/api/v1/public/users/${encodeURIComponent(clean)}`
    );
  },

  generatePublicQR: async (
    username: string,
    payload: { wallet_id?: string; amount?: number | null; memo?: string | null }
  ) => {
    const clean = username.replace(/^@/, "");
    return apiRequest<PublicQRGenerateResponse>(
      `/api/v1/public/users/${encodeURIComponent(clean)}/qr`,
      {
        method: "POST",
        body: JSON.stringify(payload),
      }
    );
  },
};
