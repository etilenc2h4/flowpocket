import uuid
from pydantic import BaseModel, Field


class ProfileUpdate(BaseModel):
    display_name: str | None = Field(default=None, min_length=2, max_length=100)
    username: str | None = Field(
        default=None,
        max_length=50,
        description="Tên người dùng duy nhất (chữ thường, số, gạch dưới, gạch ngang)",
    )
    bio: str | None = Field(default=None, max_length=500)


class UserSearchItem(BaseModel):
    id: uuid.UUID
    display_name: str
    username: str | None = None
    masked_email: str


class PublicBankAccount(BaseModel):
    wallet_id: uuid.UUID
    name: str
    bank_code: str
    bank_name: str
    account_number: str
    account_holder_name: str | None = None
    is_default_payout: bool
    qr_payload: str


class PublicUserProfileResponse(BaseModel):
    display_name: str
    username: str
    bio: str | None = None
    accounts: list[PublicBankAccount] = []


class PublicQRGenerateRequest(BaseModel):
    wallet_id: uuid.UUID | None = None
    amount: int | None = Field(default=None, gt=0)
    memo: str | None = Field(default=None, max_length=50)


class PublicQRGenerateResponse(BaseModel):
    qr_payload: str
    bank_code: str
    bank_name: str
    account_number: str
    account_holder_name: str | None = None
    amount: int | None = None
    memo: str | None = None
