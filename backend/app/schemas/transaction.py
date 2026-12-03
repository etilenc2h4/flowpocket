import uuid
from datetime import datetime, date
from pydantic import BaseModel, Field, ConfigDict
from app.schemas.wallet import WalletWithBalanceResponse


class TransactionCreate(BaseModel):
    wallet_id: uuid.UUID
    transaction_type: str = Field(description="INCOME hoặc EXPENSE")
    amount: int = Field(gt=0, description="Số tiền VND (phải là số nguyên dương)")
    category_id: uuid.UUID | None = None
    description: str | None = Field(default=None, max_length=255)
    transaction_date: datetime | None = None


class TransactionUpdate(BaseModel):
    category_id: uuid.UUID | None = None
    description: str | None = Field(default=None, max_length=255)
    transaction_date: datetime | None = None


class TransactionBulkDeleteRequest(BaseModel):
    transaction_ids: list[uuid.UUID] = Field(min_length=1, max_length=200)


class TransactionDeleteResponse(BaseModel):
    message: str
    deleted_count: int
    deleted_ids: list[uuid.UUID] = []


class TransactionSplitItemCreate(BaseModel):
    amount: int = Field(gt=0, description="Số tiền của phần tách (VND)")
    category_id: uuid.UUID | None = None
    note: str | None = Field(default=None, max_length=255)
    create_peer_debt: bool = Field(
        default=False,
        description="Nếu bật, phần tiền này sẽ tự động tạo khoản cho vay / mua hộ trong Sổ nợ 1-1",
    )
    counterparty_name: str | None = Field(default=None, max_length=100)
    counterparty_user_id: uuid.UUID | None = None
    due_date: date | None = None


class TransactionSplitRequest(BaseModel):
    splits: list[TransactionSplitItemCreate] = Field(min_length=1)


class TransactionSplitResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    parent_transaction_id: uuid.UUID
    category_id: uuid.UUID | None = None
    category_name: str | None = None
    amount: int
    note: str | None = None
    peer_debt_id: uuid.UUID | None = None
    counterparty_name: str | None = None
    created_at: datetime


class TransferCreate(BaseModel):
    source_wallet_id: uuid.UUID
    destination_wallet_id: uuid.UUID
    amount: int = Field(gt=0, description="Số tiền chuyển (VND, số nguyên dương)")
    description: str | None = Field(default=None, max_length=255)
    transaction_date: datetime | None = None


class TransactionResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    wallet_id: uuid.UUID
    wallet_name: str
    transaction_type: str
    amount: int
    category_id: uuid.UUID | None
    category_name: str | None
    description: str | None
    transaction_date: datetime
    transfer_group_id: uuid.UUID | None
    source_type: str | None = None
    source_id: uuid.UUID | None = None
    splits: list[TransactionSplitResponse] = []
    created_at: datetime


class CategoryExpenseBreakdown(BaseModel):
    category_id: uuid.UUID | None
    category_name: str
    total_amount: int
    percentage: float


class FinancialSummary(BaseModel):
    total_assets: int
    total_receivables: int = 0
    total_payables: int = 0
    estimated_net_worth: int = 0
    total_income: int
    total_expense: int
    net_cash_flow: int
    wallets: list[WalletWithBalanceResponse]
    expense_breakdown: list[CategoryExpenseBreakdown]
    income_breakdown: list[CategoryExpenseBreakdown] = []

