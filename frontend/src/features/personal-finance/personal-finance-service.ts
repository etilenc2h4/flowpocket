import { apiRequest } from "@/lib/api-client";
import {
  Wallet,
  Category,
  Transaction,
  TransactionSplit,
  FinancialSummary,
} from "./types";

export interface CreateWalletPayload {
  name: string;
  wallet_type: string;
  currency?: string;
  opening_balance?: number;
  bank_code?: string | null;
  bank_name?: string | null;
  account_number?: string | null;
  account_holder_name?: string | null;
  is_default_payout?: boolean;
  is_default_spending?: boolean;
  is_public_visible?: boolean;
}

export interface UpdateWalletPayload {
  name?: string;
  wallet_type?: string;
  is_archived?: boolean;
  bank_code?: string | null;
  bank_name?: string | null;
  account_number?: string | null;
  account_holder_name?: string | null;
  is_default_payout?: boolean;
  is_default_spending?: boolean;
  is_public_visible?: boolean;
}

export interface CreateCategoryPayload {
  name: string;
  kind: "INCOME" | "EXPENSE";
  icon_key?: string | null;
}

export interface UpdateCategoryPayload {
  name?: string;
  icon_key?: string | null;
}

export interface CreateTransactionPayload {
  wallet_id: string;
  transaction_type: string;
  amount: number;
  category_id?: string | null;
  description?: string | null;
  transaction_date: string;
}

export interface UpdateTransactionPayload {
  category_id?: string | null;
  description?: string | null;
  transaction_date?: string;
}

export interface SplitItemPayload {
  amount: number;
  category_id?: string | null;
  note?: string | null;
  create_peer_debt?: boolean;
  counterparty_name?: string | null;
  counterparty_user_id?: string | null;
  due_date?: string | null;
}

export interface TransferPayload {
  source_wallet_id: string;
  destination_wallet_id: string;
  amount: number;
  description?: string;
  transaction_date: string;
}

export const personalFinanceService = {
  // Wallets
  getWallets: async (includeArchived: boolean = false) => {
    return apiRequest<Wallet[]>(`/api/v1/wallets?include_archived=${includeArchived}`);
  },

  createWallet: async (data: CreateWalletPayload) => {
    return apiRequest<Wallet>("/api/v1/wallets", {
      method: "POST",
      body: JSON.stringify(data),
    });
  },

  updateWallet: async (id: string, data: UpdateWalletPayload) => {
    return apiRequest<Wallet>(`/api/v1/wallets/${id}`, {
      method: "PATCH",
      body: JSON.stringify(data),
    });
  },

  // Categories
  getCategories: async (kind?: "INCOME" | "EXPENSE") => {
    const qs = kind ? `?kind=${kind}` : "";
    return apiRequest<Category[]>(`/api/v1/categories${qs}`);
  },

  createCategory: async (data: CreateCategoryPayload) => {
    return apiRequest<Category>("/api/v1/categories", {
      method: "POST",
      body: JSON.stringify(data),
    });
  },

  updateCategory: async (id: string, data: UpdateCategoryPayload) => {
    return apiRequest<Category>(`/api/v1/categories/${id}`, {
      method: "PATCH",
      body: JSON.stringify(data),
    });
  },

  deleteCategory: async (id: string) => {
    return apiRequest<{
      message: string;
      reassigned_transactions: number;
      fallback_category_name: string;
    }>(`/api/v1/categories/${id}`, {
      method: "DELETE",
    });
  },

  // Transactions
  getTransactions: async (params?: URLSearchParams) => {
    const qs = params ? `?${params.toString()}` : "";
    return apiRequest<Transaction[]>(`/api/v1/transactions${qs}`);
  },

  createTransaction: async (data: CreateTransactionPayload) => {
    return apiRequest<Transaction>("/api/v1/transactions", {
      method: "POST",
      body: JSON.stringify(data),
    });
  },

  updateTransaction: async (id: string, data: UpdateTransactionPayload) => {
    return apiRequest<Transaction>(`/api/v1/transactions/${id}`, {
      method: "PATCH",
      body: JSON.stringify(data),
    });
  },

  splitTransaction: async (id: string, splits: SplitItemPayload[]) => {
    return apiRequest<TransactionSplit[]>(`/api/v1/transactions/${id}/split`, {
      method: "POST",
      body: JSON.stringify({ splits }),
    });
  },

  getTransactionSplits: async (id: string) => {
    return apiRequest<TransactionSplit[]>(`/api/v1/transactions/${id}/splits`);
  },

  // Transfer
  transfer: async (data: TransferPayload) => {
    return apiRequest<Transaction[]>("/api/v1/transactions/transfer", {
      method: "POST",
      body: JSON.stringify(data),
    });
  },

  // Financial Summary
  getFinancialSummary: async (params?: URLSearchParams) => {
    const qs = params ? `?${params.toString()}` : "";
    return apiRequest<FinancialSummary>(`/api/v1/transactions/summary${qs}`);
  },

  // User Groups (for personal dashboard source filter)
  getGroups: async () => {
    return apiRequest<any[]>("/api/v1/groups");
  },
};
