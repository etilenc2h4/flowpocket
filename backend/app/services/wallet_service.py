import uuid
from datetime import datetime, timezone
from sqlalchemy.orm import Session
from sqlalchemy import select, func, case, update, delete
from fastapi import HTTPException, status

from app.models.wallet import Wallet
from app.models.transaction import WalletTransaction
from app.models.incoming_payment_request import IncomingPaymentRequest
from app.schemas.wallet import (
    WalletCreate,
    WalletUpdate,
    WalletWithBalanceResponse,
    WalletBalanceReconcileRequest,
    WalletDeleteResponse,
)


def calculate_wallet_balance(db: Session, wallet: Wallet) -> int:
    """
    Calculate current balance strictly from opening balance and ledger records:
    Balance = opening_balance + sum(INFLOW) - sum(OUTFLOW)
    """
    inflow_types = (
        "INCOME",
        "TRANSFER_IN",
        "GROUP_SETTLEMENT_RECEIVED",
        "FUND_WITHDRAWAL",
        "DEBT_BORROWED",
        "DEBT_REPAYMENT_RECEIVED",
        "ADJUSTMENT_IN",
    )
    outflow_types = (
        "EXPENSE",
        "TRANSFER_OUT",
        "GROUP_EXPENSE_PAYMENT",
        "FUND_CONTRIBUTION",
        "GROUP_SETTLEMENT_PAID",
        "DEBT_LENT",
        "DEBT_REPAYMENT_PAID",
        "ADJUSTMENT_OUT",
    )

    ledger_diff = db.execute(
        select(
            func.coalesce(
                func.sum(
                    case(
                        (WalletTransaction.transaction_type.in_(inflow_types), WalletTransaction.amount),
                        (WalletTransaction.transaction_type.in_(outflow_types), -WalletTransaction.amount),
                        else_=0,
                    )
                ),
                0,
            )
        ).where(WalletTransaction.wallet_id == wallet.id)
    ).scalar_one()

    return wallet.opening_balance + ledger_diff


def _clear_default_flag(
    db: Session,
    user_id: uuid.UUID,
    flag_column,
    exclude_wallet_id: uuid.UUID | None = None,
) -> None:
    stmt = update(Wallet).where(
        Wallet.owner_user_id == user_id,
        flag_column.is_(True),
    )
    if exclude_wallet_id:
        stmt = stmt.where(Wallet.id != exclude_wallet_id)
    db.execute(stmt.values({flag_column.key: False}))


def create_wallet(db: Session, user_id: uuid.UUID, data: WalletCreate) -> Wallet:
    if data.is_default_payout:
        _clear_default_flag(db, user_id, Wallet.is_default_payout)
    if data.is_default_spending:
        _clear_default_flag(db, user_id, Wallet.is_default_spending)

    wallet = Wallet(
        owner_user_id=user_id,
        name=data.name.strip(),
        wallet_type=data.wallet_type.upper(),
        currency=data.currency.upper(),
        opening_balance=data.opening_balance,
        bank_code=data.bank_code.strip().upper() if data.bank_code else None,
        bank_name=data.bank_name.strip() if data.bank_name else None,
        account_number=data.account_number.strip() if data.account_number else None,
        account_holder_name=data.account_holder_name.strip().upper() if data.account_holder_name else None,
        is_default_payout=data.is_default_payout,
        is_default_spending=data.is_default_spending,
        is_public_visible=data.is_public_visible,
    )
    db.add(wallet)
    db.commit()
    db.refresh(wallet)
    return wallet


def get_wallet_by_id(db: Session, user_id: uuid.UUID, wallet_id: uuid.UUID) -> Wallet:
    wallet = db.execute(
        select(Wallet).where(
            Wallet.id == wallet_id,
            Wallet.owner_user_id == user_id,
        )
    ).scalar_one_or_none()

    if not wallet:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Ví không tồn tại hoặc bạn không có quyền truy cập",
        )
    return wallet


def get_user_default_payout_wallet(db: Session, user_id: uuid.UUID) -> Wallet | None:
    """
    Trả về ví ngân hàng nhận tiền ưu tiên của người dùng:
    1. Ví active có is_default_payout=True và đủ bank_code + account_number
    2. Fallback sang ví ngân hàng active đầu tiên có bank_code + account_number
    """
    wallets = list(
        db.execute(
            select(Wallet)
            .where(
                Wallet.owner_user_id == user_id,
                Wallet.is_archived.is_(False),
                Wallet.bank_code.is_not(None),
                Wallet.account_number.is_not(None),
            )
            .order_by(Wallet.is_default_payout.desc(), Wallet.created_at.asc())
        )
        .scalars()
        .all()
    )
    for w in wallets:
        if (w.bank_code or "").strip() and (w.account_number or "").strip():
            return w
    return None


def get_user_wallets_with_balance(
    db: Session, user_id: uuid.UUID, include_archived: bool = False
) -> list[WalletWithBalanceResponse]:
    query = select(Wallet).where(Wallet.owner_user_id == user_id)
    if not include_archived:
        query = query.where(Wallet.is_archived.is_(False))
    query = query.order_by(Wallet.created_at.asc())

    wallets = list(db.execute(query).scalars().all())

    # Nếu người dùng chưa có bất kỳ ví nào, tự động cấp ví Tiền mặt mặc định
    if len(wallets) == 0:
        default_wallet = Wallet(
            owner_user_id=user_id,
            name="Tiền mặt",
            wallet_type="CASH",
            currency="VND",
            opening_balance=0,
        )
        db.add(default_wallet)
        db.commit()
        db.refresh(default_wallet)
        wallets = [default_wallet]

    results = []
    for w in wallets:
        current_bal = calculate_wallet_balance(db, w)
        results.append(
            WalletWithBalanceResponse(
                id=w.id,
                owner_user_id=w.owner_user_id,
                name=w.name,
                wallet_type=w.wallet_type,
                currency=w.currency,
                opening_balance=w.opening_balance,
                bank_code=w.bank_code,
                bank_name=w.bank_name,
                account_number=w.account_number,
                account_holder_name=w.account_holder_name,
                is_default_payout=w.is_default_payout,
                is_default_spending=w.is_default_spending,
                is_public_visible=w.is_public_visible,
                is_archived=w.is_archived,
                created_at=w.created_at,
                current_balance=current_bal,
            )
        )
    return results


def update_wallet(
    db: Session, user_id: uuid.UUID, wallet_id: uuid.UUID, data: WalletUpdate
) -> Wallet:
    wallet = get_wallet_by_id(db, user_id, wallet_id)
    if data.name is not None:
        wallet.name = data.name.strip()
    if data.wallet_type is not None:
        wallet.wallet_type = data.wallet_type.upper()
    if data.bank_code is not None:
        wallet.bank_code = data.bank_code.strip().upper() if data.bank_code else None
    if data.bank_name is not None:
        wallet.bank_name = data.bank_name.strip() if data.bank_name else None
    if data.account_number is not None:
        wallet.account_number = data.account_number.strip() if data.account_number else None
    if data.account_holder_name is not None:
        wallet.account_holder_name = (
            data.account_holder_name.strip().upper() if data.account_holder_name else None
        )
    if data.is_default_payout is not None:
        if data.is_default_payout:
            _clear_default_flag(db, user_id, Wallet.is_default_payout, exclude_wallet_id=wallet.id)
        wallet.is_default_payout = data.is_default_payout
    if data.is_default_spending is not None:
        if data.is_default_spending:
            _clear_default_flag(db, user_id, Wallet.is_default_spending, exclude_wallet_id=wallet.id)
        wallet.is_default_spending = data.is_default_spending
    if data.is_public_visible is not None:
        wallet.is_public_visible = data.is_public_visible
    if data.is_archived is not None:
        wallet.is_archived = data.is_archived
        if data.is_archived:
            wallet.is_default_payout = False
            wallet.is_default_spending = False

    db.commit()
    db.refresh(wallet)
    return wallet


def reconcile_wallet_balance(
    db: Session,
    user_id: uuid.UUID,
    wallet_id: uuid.UUID,
    data: WalletBalanceReconcileRequest,
) -> WalletWithBalanceResponse:
    """
    Chốt / Đặt lại số dư thực tế của ví về target_balance (kể cả 0 đ):
    - Nếu ví chưa có giao dịch nào & target_balance >= 0: cập nhật thẳng opening_balance.
    - Ngược lại: ghi nhận 1 bút toán điều chỉnh ADJUSTMENT_IN / ADJUSTMENT_OUT cho phần chênh lệch
      để số dư khớp tuyệt đối mà vẫn giữ trọn lịch sử sổ cái.
    """
    wallet = get_wallet_by_id(db, user_id, wallet_id)
    current_balance = calculate_wallet_balance(db, wallet)
    diff = data.target_balance - current_balance

    if diff != 0:
        tx_count = int(
            db.execute(
                select(func.count(WalletTransaction.id)).where(
                    WalletTransaction.wallet_id == wallet.id
                )
            ).scalar_one()
        )
        if tx_count == 0 and data.target_balance >= 0:
            wallet.opening_balance = data.target_balance
        else:
            tx_type = "ADJUSTMENT_IN" if diff > 0 else "ADJUSTMENT_OUT"
            default_desc = (
                "Đặt lại số dư ví về 0 đ"
                if data.target_balance == 0
                else f"Điều chỉnh số dư thực tế ({data.target_balance:,} đ)".replace(",", ".")
            )
            adj_tx = WalletTransaction(
                owner_user_id=user_id,
                wallet_id=wallet.id,
                transaction_type=tx_type,
                amount=abs(diff),
                category_id=None,
                description=(data.note.strip() if data.note and data.note.strip() else default_desc)[:255],
                transaction_date=datetime.now(timezone.utc),
                source_type="BALANCE_ADJUSTMENT",
            )
            db.add(adj_tx)

    db.commit()
    db.refresh(wallet)
    new_balance = calculate_wallet_balance(db, wallet)

    return WalletWithBalanceResponse(
        id=wallet.id,
        owner_user_id=wallet.owner_user_id,
        name=wallet.name,
        wallet_type=wallet.wallet_type,
        currency=wallet.currency,
        opening_balance=wallet.opening_balance,
        bank_code=wallet.bank_code,
        bank_name=wallet.bank_name,
        account_number=wallet.account_number,
        account_holder_name=wallet.account_holder_name,
        is_default_payout=wallet.is_default_payout,
        is_default_spending=wallet.is_default_spending,
        is_public_visible=wallet.is_public_visible,
        is_archived=wallet.is_archived,
        created_at=wallet.created_at,
        current_balance=new_balance,
    )


def delete_wallet_permanently(
    db: Session,
    user_id: uuid.UUID,
    wallet_id: uuid.UUID,
) -> WalletDeleteResponse:
    """
    Xóa vĩnh viễn 1 ví cùng toàn bộ giao dịch & yêu cầu QR gắn trực tiếp với ví đó.
    Nếu đây là ví hoạt động cuối cùng của user, tự động cấp lại ví 'Tiền mặt' (0 đ) để app luôn sẵn sàng.
    """
    wallet = get_wallet_by_id(db, user_id, wallet_id)
    wallet_name = wallet.name

    # Remove RESTRICT-constrained incoming QR requests owned by user on this wallet
    db.execute(
        delete(IncomingPaymentRequest).where(
            IncomingPaymentRequest.user_id == user_id,
            IncomingPaymentRequest.target_wallet_id == wallet.id,
        )
    )
    db.delete(wallet)
    db.flush()

    remaining_active = int(
        db.execute(
            select(func.count(Wallet.id)).where(
                Wallet.owner_user_id == user_id,
                Wallet.is_archived.is_(False),
            )
        ).scalar_one()
    )

    auto_wallet_id: uuid.UUID | None = None
    if remaining_active == 0:
        fallback = Wallet(
            owner_user_id=user_id,
            name="Tiền mặt",
            wallet_type="CASH",
            currency="VND",
            opening_balance=0,
        )
        db.add(fallback)
        db.flush()
        auto_wallet_id = fallback.id

    db.commit()
    return WalletDeleteResponse(
        message=f"Đã xóa ví '{wallet_name}' thành công",
        deleted_wallet_id=wallet_id,
        auto_provisioned_wallet_id=auto_wallet_id,
    )
