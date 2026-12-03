import uuid
from datetime import datetime
from pydantic import BaseModel, Field, ConfigDict


class WalletCreate(BaseModel):
    name: str = Field(min_length=1, max_length=100)
    wallet_type: str = Field(default="CASH", description="CASH, BANK, E_WALLET, OTHER")
    opening_balance: int = Field(default=0, ge=0, description="Số dư ban đầu (VND, số nguyên không âm)")
    currency: str = Field(default="VND", max_length=10)
    bank_code: str | None = Field(default=None, max_length=20)
    bank_name: str | None = Field(default=None, max_length=100)
    account_number: str | None = Field(default=None, max_length=50)
    account_holder_name: str | None = Field(default=None, max_length=100)
    is_default_payout: bool = Field(default=False, description="Tài khoản NHẬN tiền mặc định")
    is_default_spending: bool = Field(default=False, description="Tài khoản CHUYỂN tiền / chi tiêu mặc định")
    is_public_visible: bool = Field(default=True, description="Cho phép hiển thị trên profile công khai")


class WalletUpdate(BaseModel):
    name: str | None = Field(default=None, min_length=1, max_length=100)
    wallet_type: str | None = None
    bank_code: str | None = Field(default=None, max_length=20)
    bank_name: str | None = Field(default=None, max_length=100)
    account_number: str | None = Field(default=None, max_length=50)
    account_holder_name: str | None = Field(default=None, max_length=100)
    is_default_payout: bool | None = None
    is_default_spending: bool | None = None
    is_public_visible: bool | None = None
    is_archived: bool | None = None


class WalletResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    owner_user_id: uuid.UUID
    name: str
    wallet_type: str
    currency: str
    opening_balance: int
    bank_code: str | None = None
    bank_name: str | None = None
    account_number: str | None = None
    account_holder_name: str | None = None
    is_default_payout: bool = False
    is_default_spending: bool = False
    is_public_visible: bool = True
    is_archived: bool
    created_at: datetime


class WalletWithBalanceResponse(WalletResponse):
    current_balance: int


class WalletBalanceReconcileRequest(BaseModel):
    target_balance: int = Field(
        description="Số dư thực tế muốn đặt lại cho ví (VND, số nguyên; có thể đặt về 0)"
    )
    note: str | None = Field(default=None, max_length=200)


class WalletDeleteResponse(BaseModel):
    message: str
    deleted_wallet_id: uuid.UUID
    auto_provisioned_wallet_id: uuid.UUID | None = None

