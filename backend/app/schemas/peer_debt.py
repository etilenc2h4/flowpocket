import uuid
from datetime import datetime, date
from typing import Literal
from pydantic import BaseModel, Field, ConfigDict


class CreditorPayoutInfo(BaseModel):
    bank_code: str
    bank_name: str
    account_number: str
    account_holder_name: str | None = None
    qr_payload: str


class PeerDebtCreate(BaseModel):
    debt_type: Literal["LENT", "BORROWED"] = Field(
        description="LENT (Tôi cho vay / Cần đòi) hoặc BORROWED (Tôi đi vay / Cần trả)"
    )
    amount: int = Field(gt=0, description="Số tiền vay/nợ (VND, số nguyên dương)")
    counterparty_name: str | None = Field(default=None, max_length=100)
    counterparty_phone: str | None = Field(default=None, max_length=20)
    counterparty_user_id: uuid.UUID | None = Field(
        default=None,
        description="ID tài khoản FlowPocket của đối tác (nếu tạo nợ P2P 2 chiều)",
    )
    description: str | None = Field(default=None, max_length=500)
    due_date: date | None = None
    wallet_id: uuid.UUID | None = None
    sync_wallet: bool = Field(
        default=False,
        description="Nếu bật cùng wallet_id, hệ thống sẽ tự động ghi nhận dòng tiền vào/ra ví",
    )
    origin_transaction_id: uuid.UUID | None = None


class PeerDebtUpdate(BaseModel):
    counterparty_name: str | None = Field(default=None, min_length=1, max_length=100)
    counterparty_phone: str | None = Field(default=None, max_length=20)
    description: str | None = Field(default=None, max_length=500)
    due_date: date | None = None


class PeerDebtApproveRequest(BaseModel):
    wallet_id: uuid.UUID | None = None
    sync_wallet: bool = False


class PeerDebtSettleRequest(BaseModel):
    amount: int = Field(gt=0, description="Số tiền thanh toán (VND)")
    wallet_id: uuid.UUID | None = None
    note: str | None = Field(default=None, max_length=255)


class ConfirmPeerDebtSettlementRequest(BaseModel):
    wallet_id: uuid.UUID | None = None


class PeerDebtSettlementResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    debt_id: uuid.UUID
    recorded_by_user_id: uuid.UUID
    recorded_by_name: str | None = None
    amount: int
    note: str | None = None
    status: str
    payer_wallet_id: uuid.UUID | None = None
    receiver_wallet_id: uuid.UUID | None = None
    confirmed_at: datetime | None = None
    created_at: datetime


class PeerDebtResponse(BaseModel):
    id: uuid.UUID
    creator_user_id: uuid.UUID
    creditor_user_id: uuid.UUID | None = None
    debtor_user_id: uuid.UUID | None = None
    origin_transaction_id: uuid.UUID | None = None
    counterparty_name: str
    counterparty_phone: str | None = None
    other_party_name: str
    other_party_username: str | None = None
    amount: int
    remaining_amount: int
    paid_amount: int
    debt_type: str
    my_role: Literal["CREDITOR", "DEBTOR"]
    is_p2p: bool
    status: str
    description: str | None = None
    due_date: date | None = None
    wallet_id: uuid.UUID | None = None
    share_token: str
    last_reminded_at: datetime | None = None
    can_remind: bool
    next_remind_at: datetime | None = None
    can_approve: bool
    creditor_payout: CreditorPayoutInfo | None = None
    settlements: list[PeerDebtSettlementResponse] = []
    created_at: datetime
    updated_at: datetime


class PeerDebtSummaryResponse(BaseModel):
    total_receivable: int
    total_payable: int
    net_debt_position: int
    active_count: int
    pending_approval_count: int
    settled_count: int
    items: list[PeerDebtResponse] = []


class RemindDebtResponse(BaseModel):
    message: str
    share_url: str
    polite_text: str
    pushed_to_user: bool
    last_reminded_at: datetime


class PublicPeerDebtResponse(BaseModel):
    creditor_name: str
    creditor_username: str | None = None
    counterparty_name: str
    amount: int
    remaining_amount: int
    paid_amount: int
    status: str
    description: str | None = None
    due_date: date | None = None
    polite_message: str
    payout_account: CreditorPayoutInfo | None = None
    created_at: datetime
