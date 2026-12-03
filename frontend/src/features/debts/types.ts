export interface CreditorPayoutInfo {
  bank_code: string;
  bank_name: string;
  account_number: string;
  account_holder_name?: string | null;
  qr_payload: string;
}

export interface PeerDebtSettlement {
  id: string;
  debt_id: string;
  recorded_by_user_id: string;
  recorded_by_name?: string | null;
  amount: number;
  note?: string | null;
  status: "CONFIRMED" | "PENDING_CONFIRMATION" | "REJECTED";
  payer_wallet_id?: string | null;
  receiver_wallet_id?: string | null;
  confirmed_at?: string | null;
  created_at: string;
}

export interface PeerDebt {
  id: string;
  creator_user_id: string;
  creditor_user_id?: string | null;
  debtor_user_id?: string | null;
  origin_transaction_id?: string | null;
  counterparty_name: string;
  counterparty_phone?: string | null;
  other_party_name: string;
  other_party_username?: string | null;
  amount: number;
  remaining_amount: number;
  paid_amount: number;
  debt_type: "LENT" | "BORROWED";
  my_role: "CREDITOR" | "DEBTOR";
  is_p2p: boolean;
  status: "PENDING_APPROVAL" | "ACTIVE" | "PARTIALLY_SETTLED" | "SETTLED" | "CANCELLED";
  description?: string | null;
  due_date?: string | null;
  wallet_id?: string | null;
  share_token: string;
  last_reminded_at?: string | null;
  can_remind: boolean;
  next_remind_at?: string | null;
  can_approve: boolean;
  creditor_payout?: CreditorPayoutInfo | null;
  settlements: PeerDebtSettlement[];
  created_at: string;
  updated_at: string;
}

export interface PeerDebtSummaryResponse {
  total_receivable: number;
  total_payable: number;
  net_debt_position: number;
  active_count: number;
  pending_approval_count: number;
  settled_count: number;
  items: PeerDebt[];
}

export interface CreatePeerDebtPayload {
  debt_type: "LENT" | "BORROWED";
  amount: number;
  counterparty_name?: string | null;
  counterparty_phone?: string | null;
  counterparty_user_id?: string | null;
  description?: string | null;
  due_date?: string | null;
  wallet_id?: string | null;
  sync_wallet?: boolean;
  origin_transaction_id?: string | null;
}

export interface RemindDebtResponse {
  message: string;
  share_url: string;
  polite_text: string;
  pushed_to_user: boolean;
  last_reminded_at: string;
}

export interface PublicPeerDebt {
  creditor_name: string;
  creditor_username?: string | null;
  counterparty_name: string;
  amount: number;
  remaining_amount: number;
  paid_amount: number;
  status: string;
  description?: string | null;
  due_date?: string | null;
  polite_message: string;
  payout_account?: CreditorPayoutInfo | null;
  created_at: string;
}
