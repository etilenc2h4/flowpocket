import re
import uuid
from sqlalchemy.orm import Session
from sqlalchemy import select, or_
from fastapi import HTTPException, status

from app.models.user import User
from app.models.wallet import Wallet
from app.core.vietqr import generate_vietqr_payload, get_bank_info
from app.schemas.profile import (
    ProfileUpdate,
    UserSearchItem,
    PublicBankAccount,
    PublicUserProfileResponse,
    PublicQRGenerateRequest,
    PublicQRGenerateResponse,
)

USERNAME_REGEX = re.compile(r"^[a-z0-9][a-z0-9_-]{2,29}$")
RESERVED_USERNAMES = {
    "admin",
    "administrator",
    "api",
    "auth",
    "login",
    "register",
    "logout",
    "public",
    "debts",
    "groups",
    "wallets",
    "settings",
    "support",
    "help",
    "flowpocket",
    "system",
    "root",
    "me",
    "u",
    "p",
}


def mask_email(email: str) -> str:
    if "@" not in email:
        return "***"
    local, domain = email.split("@", 1)
    if len(local) <= 2:
        masked_local = local[0] + "***"
    else:
        masked_local = local[:2] + "***" + local[-1]
    return f"{masked_local}@{domain}"


def update_user_profile(db: Session, user: User, data: ProfileUpdate) -> User:
    if data.display_name is not None:
        clean_name = data.display_name.strip()
        if len(clean_name) < 2:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Tên hiển thị phải có ít nhất 2 ký tự",
            )
        user.display_name = clean_name

    if data.username is not None:
        raw_username = data.username.strip().lstrip("@").lower()
        if raw_username == "":
            user.username = None
        else:
            if not USERNAME_REGEX.match(raw_username):
                raise HTTPException(
                    status_code=status.HTTP_400_BAD_REQUEST,
                    detail="Username phải dài 3-30 ký tự, chỉ gồm chữ thường (a-z), số (0-9), dấu gạch dưới (_) hoặc gạch ngang (-)",
                )
            if raw_username in RESERVED_USERNAMES:
                raise HTTPException(
                    status_code=status.HTTP_400_BAD_REQUEST,
                    detail="Username này thuộc danh sách hệ thống, vui lòng chọn tên khác",
                )
            existing = db.execute(
                select(User).where(
                    User.username == raw_username,
                    User.id != user.id,
                )
            ).scalar_one_or_none()
            if existing:
                raise HTTPException(
                    status_code=status.HTTP_409_CONFLICT,
                    detail=f"Username '@{raw_username}' đã có người sử dụng",
                )
            user.username = raw_username

    if data.bio is not None:
        clean_bio = data.bio.strip()
        user.bio = clean_bio if clean_bio else None

    db.commit()
    db.refresh(user)
    return user


def search_users(
    db: Session, current_user_id: uuid.UUID, query_str: str, limit: int = 10
) -> list[UserSearchItem]:
    q = query_str.strip().lstrip("@").lower()
    if len(q) < 2:
        return []

    pattern = f"%{q}%"
    users = (
        db.execute(
            select(User)
            .where(
                User.id != current_user_id,
                User.status == "ACTIVE",
                or_(
                    User.username.ilike(pattern),
                    User.email.ilike(pattern),
                    User.display_name.ilike(pattern),
                ),
            )
            .order_by(User.display_name.asc())
            .limit(min(limit, 20))
        )
        .scalars()
        .all()
    )

    return [
        UserSearchItem(
            id=u.id,
            display_name=u.display_name,
            username=u.username,
            masked_email=mask_email(u.email),
        )
        for u in users
    ]


def _get_public_wallets_for_user(db: Session, user_id: uuid.UUID) -> list[Wallet]:
    wallets = list(
        db.execute(
            select(Wallet)
            .where(
                Wallet.owner_user_id == user_id,
                Wallet.is_archived.is_(False),
                Wallet.is_public_visible.is_(True),
                Wallet.bank_code.is_not(None),
                Wallet.account_number.is_not(None),
            )
            .order_by(Wallet.is_default_payout.desc(), Wallet.created_at.asc())
        )
        .scalars()
        .all()
    )
    return [
        w
        for w in wallets
        if (w.bank_code or "").strip() and (w.account_number or "").strip()
    ]


def get_public_user_profile(db: Session, username: str) -> PublicUserProfileResponse:
    normalized = username.strip().lstrip("@").lower()
    user = db.execute(
        select(User).where(
            User.username == normalized,
            User.status == "ACTIVE",
        )
    ).scalar_one_or_none()

    if not user or not user.username:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Không tìm thấy hồ sơ thanh toán của người dùng này",
        )

    wallets = _get_public_wallets_for_user(db, user.id)
    accounts: list[PublicBankAccount] = []
    for w in wallets:
        bank_info = get_bank_info(w.bank_code or "")
        bank_name = w.bank_name or (bank_info["short_name"] if bank_info else (w.bank_code or ""))
        qr_payload = generate_vietqr_payload(
            bank_code=w.bank_code,
            account_number=w.account_number or "",
            amount=None,
            memo=f"Chuyen tien {user.username}",
            flexible_amount=True,
        )
        accounts.append(
            PublicBankAccount(
                wallet_id=w.id,
                name=w.name,
                bank_code=(w.bank_code or "").upper(),
                bank_name=bank_name,
                account_number=w.account_number or "",
                account_holder_name=w.account_holder_name,
                is_default_payout=w.is_default_payout,
                qr_payload=qr_payload,
            )
        )

    return PublicUserProfileResponse(
        display_name=user.display_name,
        username=user.username,
        bio=user.bio,
        accounts=accounts,
    )


def generate_public_user_qr(
    db: Session, username: str, req: PublicQRGenerateRequest
) -> PublicQRGenerateResponse:
    normalized = username.strip().lstrip("@").lower()
    user = db.execute(
        select(User).where(
            User.username == normalized,
            User.status == "ACTIVE",
        )
    ).scalar_one_or_none()

    if not user or not user.username:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Không tìm thấy hồ sơ thanh toán của người dùng này",
        )

    wallets = _get_public_wallets_for_user(db, user.id)
    if not wallets:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Người dùng chưa công khai tài khoản ngân hàng nào",
        )

    chosen_wallet = None
    if req.wallet_id:
        chosen_wallet = next((w for w in wallets if w.id == req.wallet_id), None)
        if not chosen_wallet:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Tài khoản ngân hàng không tồn tại hoặc không công khai",
            )
    else:
        chosen_wallet = wallets[0]

    bank_info = get_bank_info(chosen_wallet.bank_code or "")
    bank_name = chosen_wallet.bank_name or (
        bank_info["short_name"] if bank_info else (chosen_wallet.bank_code or "")
    )
    memo = req.memo.strip() if req.memo and req.memo.strip() else f"Chuyen tien {user.username}"
    qr_payload = generate_vietqr_payload(
        bank_code=chosen_wallet.bank_code,
        account_number=chosen_wallet.account_number or "",
        amount=req.amount,
        memo=memo,
        flexible_amount=req.amount is None,
    )

    return PublicQRGenerateResponse(
        qr_payload=qr_payload,
        bank_code=(chosen_wallet.bank_code or "").upper(),
        bank_name=bank_name,
        account_number=chosen_wallet.account_number or "",
        account_holder_name=chosen_wallet.account_holder_name,
        amount=req.amount,
        memo=memo,
    )
