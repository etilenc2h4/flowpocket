import { apiRequest } from "@/lib/api-client";
import {
  PeerDebt,
  PeerDebtSummaryResponse,
  CreatePeerDebtPayload,
  RemindDebtResponse,
  PublicPeerDebt,
} from "./types";

export const debtService = {
  list: async (params?: {
    perspective?: "RECEIVABLE" | "PAYABLE";
    status?: string;
    search?: string;
  }) => {
    const qs = new URLSearchParams();
    if (params?.perspective) qs.set("perspective", params.perspective);
    if (params?.status) qs.set("status", params.status);
    if (params?.search) qs.set("search", params.search);
    const suffix = qs.toString() ? `?${qs.toString()}` : "";
    return apiRequest<PeerDebtSummaryResponse>(`/api/v1/debts${suffix}`);
  },

  getDetail: async (id: string) => {
    return apiRequest<PeerDebt>(`/api/v1/debts/${id}`);
  },

  create: async (data: CreatePeerDebtPayload) => {
    return apiRequest<PeerDebt>("/api/v1/debts", {
      method: "POST",
      body: JSON.stringify(data),
    });
  },

  update: async (
    id: string,
    data: {
      counterparty_name?: string;
      counterparty_phone?: string | null;
      description?: string | null;
      due_date?: string | null;
    }
  ) => {
    return apiRequest<PeerDebt>(`/api/v1/debts/${id}`, {
      method: "PATCH",
      body: JSON.stringify(data),
    });
  },

  cancel: async (id: string) => {
    return apiRequest<PeerDebt>(`/api/v1/debts/${id}/cancel`, {
      method: "POST",
    });
  },

  delete: async (id: string) => {
    return apiRequest<{ message: string; deleted_id: string }>(`/api/v1/debts/${id}`, {
      method: "DELETE",
    });
  },

  approve: async (
    id: string,
    data?: { wallet_id?: string | null; sync_wallet?: boolean }
  ) => {
    return apiRequest<PeerDebt>(`/api/v1/debts/${id}/approve`, {
      method: "POST",
      body: JSON.stringify(data || {}),
    });
  },

  reject: async (id: string) => {
    return apiRequest<PeerDebt>(`/api/v1/debts/${id}/reject`, {
      method: "POST",
    });
  },

  settle: async (
    id: string,
    data: { amount: number; wallet_id?: string | null; note?: string | null }
  ) => {
    return apiRequest<PeerDebt>(`/api/v1/debts/${id}/settle`, {
      method: "POST",
      body: JSON.stringify(data),
    });
  },

  confirmSettlement: async (
    debtId: string,
    settlementId: string,
    data?: { wallet_id?: string | null }
  ) => {
    return apiRequest<PeerDebt>(
      `/api/v1/debts/${debtId}/settlements/${settlementId}/confirm`,
      {
        method: "POST",
        body: JSON.stringify(data || {}),
      }
    );
  },

  rejectSettlement: async (debtId: string, settlementId: string) => {
    return apiRequest<PeerDebt>(
      `/api/v1/debts/${debtId}/settlements/${settlementId}/reject`,
      {
        method: "POST",
      }
    );
  },

  remind: async (id: string) => {
    return apiRequest<RemindDebtResponse>(`/api/v1/debts/${id}/remind`, {
      method: "POST",
    });
  },

  getPublicDebt: async (shareToken: string) => {
    return apiRequest<PublicPeerDebt>(
      `/api/v1/public/debts/${encodeURIComponent(shareToken)}`
    );
  },
};
