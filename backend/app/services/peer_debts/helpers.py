import secrets
import uuid
from datetime import datetime, timezone, timedelta
from sqlalchemy.orm import Session
from sqlalchemy import select
from fastapi import HTTPException, status

from app.models.peer_debt import PeerDebt, PeerDebtSettlement
from app.models.user import User
from app.core.vietqr import generate_vietqr_payload, get_bank_info, clean_ascii_for_vietqr
from app.services.wallet_service import get_user_default_payout_wallet
from app.schemas.peer_debt import (
    CreditorPayoutInfo,
    PeerDebtResponse,
    PeerDebtSettlementResponse,
    PublicPeerDebtResponse,
)

REMIND_COOLDOWN_HOURS = 24


def generate_share_token() -> str:
    return secrets.token_urlsafe(24)


def assert_debt_access(debt: PeerDebt | None, user_id: uuid.UUID) -> PeerDebt:
    if not debt:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Không tìm thấy khoản nợ này",
        )
    if user_id not in (debt.creator_user_id, debt.creditor_user_id, debt.debtor_user_id):
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Không tìm thấy khoản nợ hoặc bạn không có quyền truy cập",
        )
    return debt


def build_creditor_payout_info(
    db: Session,
    creditor_user_id: uuid.UUID | None,
    amount: int,
    description: str | None = None,
) -> CreditorPayoutInfo | None:
    if not creditor_user_id:
        return None
    wallet = get_user_default_payout_wallet(db, creditor_user_id)
    if not wallet or not wallet.bank_code or not wallet.account_number:
        return None

    bank_info = get_bank_info(wallet.bank_code)
    bank_name = wallet.bank_name or (bank_info["short_name"] if bank_info else wallet.bank_code)

    memo_raw = description.strip() if description and description.strip() else "Tra no FlowPocket"
    clean_memo = clean_ascii_for_vietqr(memo_raw)[:25] or "Tra no FlowPocket"

    qr_payload = generate_vietqr_payload(
        bank_code=wallet.bank_code,
        account_number=wallet.account_number,
        amount=amount if amount > 0 else None,
        memo=clean_memo,
        flexible_amount=(amount <= 0),
    )

    return CreditorPayoutInfo(
        bank_code=wallet.bank_code.upper(),
        bank_name=bank_name,
        account_number=wallet.account_number,
        account_holder_name=wallet.account_holder_name,
        qr_payload=qr_payload,
    )


def build_polite_message(
    creditor_name: str,
    counterparty_name: str,
    remaining_amount: int,
    description: str | None,
    status_val: str,
) -> str:
    formatted = f"{remaining_amount:,}".replace(",", ".") + " đ"
    if status_val == "SETTLED":
        return f"Cảm ơn {counterparty_name} nhiều! Khoản này đã được thanh toán hoàn tất."
    if description and description.strip():
        return (
            f"Chào {counterparty_name}! {creditor_name} gửi bạn tóm tắt khoản \"{description.strip()}\" "
            f"({formatted}). Bạn quét mã VietQR bên dưới để chuyển lại cho tiện nhé, cảm ơn bạn nhiều!"
        )
    return (
        f"Chào {counterparty_name}! {creditor_name} gửi bạn thông tin chuyển khoản {formatted}. "
        f"Bạn quét mã VietQR bên dưới cho nhanh gọn nhé, cảm ơn bạn!"
    )


def to_peer_debt_response(
    db: Session,
    debt: PeerDebt,
    viewer_user_id: uuid.UUID,
    users_map: dict[uuid.UUID, User] | None = None,
) -> PeerDebtResponse:
    # Load referenced users if map not provided
    if users_map is None:
        uids = {
            uid
            for uid in [
                debt.creator_user_id,
                debt.creditor_user_id,
                debt.debtor_user_id,
                *[s.recorded_by_user_id for s in debt.settlements],
            ]
            if uid is not None
        }
        users_map = {}
        if uids:
            for u in db.execute(select(User).where(User.id.in_(uids))).scalars().all():
                users_map[u.id] = u

    is_p2p = bool(debt.creditor_user_id and debt.debtor_user_id)
    my_role = "CREDITOR" if debt.creditor_user_id == viewer_user_id else "DEBTOR"

    other_party_name = debt.counterparty_name
    other_party_username: str | None = None
    if is_p2p:
        other_uid = debt.debtor_user_id if my_role == "CREDITOR" else debt.creditor_user_id
        other_user = users_map.get(other_uid) if other_uid else None
        if other_user:
            other_party_name = other_user.display_name
            other_party_username = other_user.username

    now = datetime.now(timezone.utc)
    next_remind_at: datetime | None = None
    can_remind = False
    if my_role == "CREDITOR" and debt.status in ("ACTIVE", "PARTIALLY_SETTLED") and debt.remaining_amount > 0:
        if debt.last_reminded_at is None:
            can_remind = True
        else:
            last_rem = debt.last_reminded_at
            if last_rem.tzinfo is None:
                last_rem = last_rem.replace(tzinfo=timezone.utc)
            next_allowed = last_rem + timedelta(hours=REMIND_COOLDOWN_HOURS)
            if now >= next_allowed:
                can_remind = True
            else:
                next_remind_at = next_allowed

    can_approve = (
        is_p2p
        and debt.status == "PENDING_APPROVAL"
        and viewer_user_id != debt.creator_user_id
    )

    creditor_payout = None
    if debt.creditor_user_id and debt.status in ("ACTIVE", "PARTIALLY_SETTLED", "PENDING_APPROVAL"):
        creditor_payout = build_creditor_payout_info(
            db,
            debt.creditor_user_id,
            debt.remaining_amount,
            debt.description,
        )

    settlement_items = [
        PeerDebtSettlementResponse(
            id=s.id,
            debt_id=s.debt_id,
            recorded_by_user_id=s.recorded_by_user_id,
            recorded_by_name=(
                users_map[s.recorded_by_user_id].display_name
                if s.recorded_by_user_id in users_map
                else None
            ),
            amount=s.amount,
            note=s.note,
            status=s.status,
            payer_wallet_id=s.payer_wallet_id,
            receiver_wallet_id=s.receiver_wallet_id,
            confirmed_at=s.confirmed_at,
            created_at=s.created_at,
        )
        for s in debt.settlements
    ]

    return PeerDebtResponse(
        id=debt.id,
        creator_user_id=debt.creator_user_id,
        creditor_user_id=debt.creditor_user_id,
        debtor_user_id=debt.debtor_user_id,
        origin_transaction_id=debt.origin_transaction_id,
        counterparty_name=debt.counterparty_name,
        counterparty_phone=debt.counterparty_phone,
        other_party_name=other_party_name,
        other_party_username=other_party_username,
        amount=debt.amount,
        remaining_amount=debt.remaining_amount,
        paid_amount=max(0, debt.amount - debt.remaining_amount),
        debt_type=debt.debt_type,
        my_role=my_role,
        is_p2p=is_p2p,
        status=debt.status,
        description=debt.description,
        due_date=debt.due_date,
        wallet_id=debt.wallet_id,
        share_token=debt.share_token,
        last_reminded_at=debt.last_reminded_at,
        can_remind=can_remind,
        next_remind_at=next_remind_at,
        can_approve=can_approve,
        creditor_payout=creditor_payout,
        settlements=settlement_items,
        created_at=debt.created_at,
        updated_at=debt.updated_at,
    )


def to_public_peer_debt_response(db: Session, debt: PeerDebt) -> PublicPeerDebtResponse:
    creditor = db.get(User, debt.creditor_user_id) if debt.creditor_user_id else None
    creator = db.get(User, debt.creator_user_id)
    creditor_name = (
        creditor.display_name
        if creditor
        else (debt.counterparty_name if debt.debt_type == "BORROWED" else (creator.display_name if creator else "Người nhận"))
    )
    debtor = db.get(User, debt.debtor_user_id) if debt.debtor_user_id else None
    counterparty_display = (
        debtor.display_name
        if (debtor and debt.creditor_user_id)
        else debt.counterparty_name
    )

    payout = None
    if debt.creditor_user_id and debt.remaining_amount > 0 and debt.status != "CANCELLED":
        payout = build_creditor_payout_info(
            db,
            debt.creditor_user_id,
            debt.remaining_amount,
            debt.description,
        )

    polite_msg = build_polite_message(
        creditor_name=creditor_name,
        counterparty_name=counterparty_display,
        remaining_amount=debt.remaining_amount,
        description=debt.description,
        status_val=debt.status,
    )

    return PublicPeerDebtResponse(
        creditor_name=creditor_name,
        creditor_username=creditor.username if creditor else None,
        counterparty_name=counterparty_display,
        amount=debt.amount,
        remaining_amount=debt.remaining_amount,
        paid_amount=max(0, debt.amount - debt.remaining_amount),
        status=debt.status,
        description=debt.description,
        due_date=debt.due_date,
        polite_message=polite_msg,
        payout_account=payout,
        created_at=debt.created_at,
    )
