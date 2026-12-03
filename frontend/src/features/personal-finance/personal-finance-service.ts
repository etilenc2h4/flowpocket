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

export type CleanupTransactionScope =
  | "THIS_MONTH"
  | "LAST_MONTH"
  | "CUSTOM_RANGE"
  | "ALL_TIME";

export interface DataCleanupOptions {
  clear_transactions: boolean;
  transaction_scope: CleanupTransactionScope;
  from_date?: string | null;
  to_date?: string | null;
  timezone_offset_minutes?: number;
  wallet_ids?: string[] | null;
  include_group_synced_transactions?: boolean;
  reset_wallet_balances: boolean;
  delete_wallets: boolean;
  clear_qr_history: boolean;
  clear_manual_debts: boolean;
  clear_custom_categories: boolean;
  clear_notifications: boolean;
}

export interface DataCleanupPreviewResponse {
  transactions_affected: number;
  wallets_balance_reset: number;
  wallets_deleted: number;
  qr_records_affected: number;
  manual_debts_affected: number;
  custom_categories_affected: number;
  notifications_affected: number;
  total_items_affected: number;
  scope_label: string;
}

export interface DataCleanupExecuteResponse extends DataCleanupPreviewResponse {
  message: string;
  auto_provisioned_wallet: boolean;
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

  reconcileWalletBalance: async (id: string, target_balance: number, note?: string) => {
    return apiRequest<Wallet>(`/api/v1/wallets/${id}/reconcile-balance`, {
      method: "POST",
      body: JSON.stringify({ target_balance, note }),
    });
  },

  deleteWallet: async (id: string) => {
    return apiRequest<{
      message: string;
      deleted_wallet_id: string;
      auto_provisioned_wallet_id: string | null;
    }>(`/api/v1/wallets/${id}`, {
      method: "DELETE",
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

  deleteTransaction: async (id: string) => {
    return apiRequest<{
      message: string;
      deleted_count: number;
      deleted_ids: string[];
    }>(`/api/v1/transactions/${id}`, {
      method: "DELETE",
    });
  },

  bulkDeleteTransactions: async (transaction_ids: string[]) => {
    return apiRequest<{
      message: string;
      deleted_count: number;
      deleted_ids: string[];
    }>("/api/v1/transactions/bulk-delete", {
      method: "POST",
      body: JSON.stringify({ transaction_ids }),
    });
  },

  // Data Cleanup & Reset Center
  previewDataCleanup: async (options: DataCleanupOptions) => {
    return apiRequest<DataCleanupPreviewResponse>("/api/v1/data-management/preview", {
      method: "POST",
      body: JSON.stringify(options),
    });
  },

  executeDataCleanup: async (options: DataCleanupOptions & { confirm: boolean }) => {
    return apiRequest<DataCleanupExecuteResponse>("/api/v1/data-management/cleanup", {
      method: "POST",
      body: JSON.stringify(options),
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
