import uuid
from datetime import datetime, timezone
from sqlalchemy.orm import Session
from sqlalchemy import select
from fastapi import HTTPException, status

from app.models.peer_debt import PeerDebt, PeerDebtSettlement
from app.models.transaction import WalletTransaction
from app.models.user import User
from app.models.wallet import Wallet
from app.schemas.peer_debt import (
    PeerDebtResponse,
    PeerDebtSettleRequest,
    ConfirmPeerDebtSettlementRequest,
)
from app.services.wallet_service import get_wallet_by_id
from app.services.notification_service import create_notification
from app.services.peer_debts.helpers import assert_debt_access, to_peer_debt_response


def settle_debt(
    db: Session,
    user_id: uuid.UUID,
    debt_id: uuid.UUID,
    data: PeerDebtSettleRequest,
) -> PeerDebtResponse:
    """
    Ghi nhận trả một phần hoặc toàn bộ khoản nợ 1-1:
    - Nợ thủ công hoặc Chủ nợ tự ghi nhận: CONFIRMED ngay lập tức, giảm remaining_amount & cập nhật ví (nếu chọn).
    - Nợ P2P do Con nợ báo đã trả: tạo bản ghi PENDING_CONFIRMATION và gửi thông báo để Chủ nợ xác nhận.
    """
    debt = db.execute(
        select(PeerDebt).where(PeerDebt.id == debt_id).with_for_update()
    ).scalar_one_or_none()
    debt = assert_debt_access(debt, user_id)

    if debt.status not in ("ACTIVE", "PARTIALLY_SETTLED"):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Khoản nợ đang ở trạng thái '{debt.status}', không thể ghi nhận thanh toán",
        )

    if data.amount > debt.remaining_amount:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Số tiền thanh toán ({data.amount:,} đ) vượt quá số nợ còn lại ({debt.remaining_amount:,} đ)",
        )

    is_p2p = bool(debt.creditor_user_id and debt.debtor_user_id)
    is_creditor = debt.creditor_user_id == user_id
    now = datetime.now(timezone.utc)
    note_clean = data.note.strip() if data.note else None

    # Validate wallet if provided
    chosen_wallet = None
    if data.wallet_id:
        chosen_wallet = get_wallet_by_id(db, user_id, data.wallet_id)
        if chosen_wallet.is_archived:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Ví được chọn đã bị lưu trữ",
            )

    # Case 1: P2P and caller is DEBTOR -> create PENDING_CONFIRMATION & notify creditor
    if is_p2p and not is_creditor:
        pending_sum = sum(
            s.amount for s in debt.settlements if s.status == "PENDING_CONFIRMATION"
        )
        if pending_sum + data.amount > debt.remaining_amount:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Tổng các lần báo trả đang chờ xác nhận vượt quá số nợ còn lại",
            )

        settlement = PeerDebtSettlement(
            debt_id=debt.id,
            recorded_by_user_id=user_id,
            amount=data.amount,
            note=note_clean,
            status="PENDING_CONFIRMATION",
            payer_wallet_id=chosen_wallet.id if chosen_wallet else None,
        )
        db.add(settlement)
        db.flush()

        debtor_user = db.get(User, user_id)
        debtor_name = debtor_user.display_name if debtor_user else "Bạn của bạn"
        formatted = f"{data.amount:,}".replace(",", ".") + " đ"
        desc_part = f" ({debt.description})" if debt.description else ""
        create_notification(
            db=db,
            recipient_user_id=debt.creditor_user_id,
            sender_user_id=user_id,
            notification_type="DEBT_SETTLEMENT_PENDING",
            title=f"{debtor_name} đã báo thanh toán {formatted}",
            body=f"{debtor_name} vừa xác nhận đã chuyển {formatted}{desc_part}. Hãy kiểm tra tài khoản và xác nhận gạch nợ nhé!",
            link_url=f"/?tab=debts&debt_id={debt.id}",
            send_push=True,
            commit=False,
        )

        db.commit()
        db.refresh(debt)
        return to_peer_debt_response(db, debt, user_id)

    # Case 2: Manual debt OR P2P creditor directly recording payment -> CONFIRMED immediately
    settlement = PeerDebtSettlement(
        debt_id=debt.id,
        recorded_by_user_id=user_id,
        amount=data.amount,
        note=note_clean,
        status="CONFIRMED",
        payer_wallet_id=(chosen_wallet.id if (chosen_wallet and not is_creditor) else None),
        receiver_wallet_id=(chosen_wallet.id if (chosen_wallet and is_creditor) else None),
        confirmed_at=now,
    )
    db.add(settlement)
    db.flush()

    if chosen_wallet:
        tx_type = "DEBT_REPAYMENT_RECEIVED" if is_creditor else "DEBT_REPAYMENT_PAID"
        action_label = "Thu hồi nợ từ" if is_creditor else "Trả nợ cho"
        tx_desc = f"{action_label} {debt.counterparty_name}"
        if note_clean:
            tx_desc += f" - {note_clean}"
        elif debt.description:
            tx_desc += f" ({debt.description})"

        tx = WalletTransaction(
            owner_user_id=user_id,
            wallet_id=chosen_wallet.id,
            transaction_type=tx_type,
            amount=data.amount,
            category_id=None,
            description=tx_desc[:255],
            transaction_date=now,
            source_type="PEER_DEBT_SETTLEMENT",
            source_id=settlement.id,
        )
        db.add(tx)
        db.flush()
        if is_creditor:
            settlement.receiver_transaction_id = tx.id
        else:
            settlement.payer_transaction_id = tx.id

    debt.remaining_amount -= data.amount
    debt.status = "SETTLED" if debt.remaining_amount == 0 else "PARTIALLY_SETTLED"

    # Notify debtor if P2P
    if is_p2p and debt.debtor_user_id and debt.debtor_user_id != user_id:
        creditor_user = db.get(User, user_id)
        creditor_name = creditor_user.display_name if creditor_user else "Chủ nợ"
        formatted = f"{data.amount:,}".replace(",", ".") + " đ"
        status_msg = (
            "Khoản nợ đã được gạch xong hoàn toàn!"
            if debt.status == "SETTLED"
            else f"Số tiền còn lại: {debt.remaining_amount:,} đ.".replace(",", ".")
        )
        create_notification(
            db=db,
            recipient_user_id=debt.debtor_user_id,
            sender_user_id=user_id,
            notification_type="DEBT_SETTLED",
            title=f"{creditor_name} đã xác nhận nhận {formatted}",
            body=f"{creditor_name} đã ghi nhận bạn thanh toán {formatted}. {status_msg}",
            link_url=f"/?tab=debts&debt_id={debt.id}",
            send_push=True,
            commit=False,
        )

    db.commit()
    db.refresh(debt)
    return to_peer_debt_response(db, debt, user_id)


def confirm_debt_settlement(
    db: Session,
    user_id: uuid.UUID,
    debt_id: uuid.UUID,
    settlement_id: uuid.UUID,
    data: ConfirmPeerDebtSettlementRequest | None = None,
) -> PeerDebtResponse:
    """Chủ nợ xác nhận đã nhận được tiền từ yêu cầu báo trả của con nợ P2P."""
    debt = db.execute(
        select(PeerDebt).where(PeerDebt.id == debt_id).with_for_update()
    ).scalar_one_or_none()
    debt = assert_debt_access(debt, user_id)

    if debt.creditor_user_id != user_id:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Chỉ chủ nợ mới có quyền xác nhận đã nhận tiền thanh toán",
        )

    settlement = db.execute(
        select(PeerDebtSettlement).where(
            PeerDebtSettlement.id == settlement_id,
            PeerDebtSettlement.debt_id == debt.id,
        )
    ).scalar_one_or_none()

    if not settlement:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Không tìm thấy bản ghi thanh toán này",
        )

    if settlement.status != "PENDING_CONFIRMATION":
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Bản ghi thanh toán đã ở trạng thái '{settlement.status}'",
        )

    if settlement.amount > debt.remaining_amount:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Số tiền xác nhận vượt quá số nợ còn lại",
        )

    now = datetime.now(timezone.utc)

    # 1. Credit creditor's wallet if specified
    if data and data.wallet_id:
        receiver_wallet = get_wallet_by_id(db, user_id, data.wallet_id)
        if receiver_wallet.is_archived:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Ví nhận tiền đã bị lưu trữ",
            )
        debtor_user = db.get(User, debt.debtor_user_id) if debt.debtor_user_id else None
        debtor_name = debtor_user.display_name if debtor_user else debt.counterparty_name
        tx_in = WalletTransaction(
            owner_user_id=user_id,
            wallet_id=receiver_wallet.id,
            transaction_type="DEBT_REPAYMENT_RECEIVED",
            amount=settlement.amount,
            category_id=None,
            description=f"Thu hồi nợ P2P từ {debtor_name}"[:255],
            transaction_date=now,
            source_type="PEER_DEBT_SETTLEMENT",
            source_id=settlement.id,
        )
        db.add(tx_in)
        db.flush()
        settlement.receiver_wallet_id = receiver_wallet.id
        settlement.receiver_transaction_id = tx_in.id

    # 2. Deduct debtor's wallet if debtor specified one when submitting
    if settlement.payer_wallet_id and debt.debtor_user_id:
        w_payer = db.get(Wallet, settlement.payer_wallet_id)
        if w_payer and w_payer.owner_user_id == debt.debtor_user_id and not w_payer.is_archived:
            creditor_user = db.get(User, user_id)
            creditor_name = creditor_user.display_name if creditor_user else "Chủ nợ"
            tx_out = WalletTransaction(
                owner_user_id=debt.debtor_user_id,
                wallet_id=w_payer.id,
                transaction_type="DEBT_REPAYMENT_PAID",
                amount=settlement.amount,
                category_id=None,
                description=f"Trả nợ P2P cho {creditor_name}"[:255],
                transaction_date=now,
                source_type="PEER_DEBT_SETTLEMENT",
                source_id=settlement.id,
            )
            db.add(tx_out)
            db.flush()
            settlement.payer_transaction_id = tx_out.id

    settlement.status = "CONFIRMED"
    settlement.confirmed_at = now

    debt.remaining_amount -= settlement.amount
    debt.status = "SETTLED" if debt.remaining_amount == 0 else "PARTIALLY_SETTLED"

    # Notify debtor
    if debt.debtor_user_id:
        creditor_user = db.get(User, user_id)
        creditor_name = creditor_user.display_name if creditor_user else "Chủ nợ"
        formatted = f"{settlement.amount:,}".replace(",", ".") + " đ"
        create_notification(
            db=db,
            recipient_user_id=debt.debtor_user_id,
            sender_user_id=user_id,
            notification_type="DEBT_SETTLED",
            title=f"{creditor_name} đã xác nhận thanh toán {formatted}",
            body=(
                f"Khoản nợ với {creditor_name} đã được gạch xong hoàn toàn!"
                if debt.status == "SETTLED"
                else f"{creditor_name} đã xác nhận nhận {formatted}. Còn lại {debt.remaining_amount:,} đ.".replace(",", ".")
            ),
            link_url=f"/?tab=debts&debt_id={debt.id}",
            send_push=True,
            commit=False,
        )

    db.commit()
    db.refresh(debt)
    return to_peer_debt_response(db, debt, user_id)


def reject_debt_settlement(
    db: Session,
    user_id: uuid.UUID,
    debt_id: uuid.UUID,
    settlement_id: uuid.UUID,
) -> PeerDebtResponse:
    """Chủ nợ từ chối yêu cầu báo trả (nếu chưa nhận được tiền)."""
    debt = db.execute(
        select(PeerDebt).where(PeerDebt.id == debt_id).with_for_update()
    ).scalar_one_or_none()
    debt = assert_debt_access(debt, user_id)

    if debt.creditor_user_id != user_id:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Chỉ chủ nợ mới có quyền từ chối xác nhận thanh toán",
        )

    settlement = db.execute(
        select(PeerDebtSettlement).where(
            PeerDebtSettlement.id == settlement_id,
            PeerDebtSettlement.debt_id == debt.id,
        )
    ).scalar_one_or_none()

    if not settlement:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Không tìm thấy bản ghi thanh toán này",
        )

    if settlement.status != "PENDING_CONFIRMATION":
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Bản ghi thanh toán đã ở trạng thái '{settlement.status}'",
        )

    settlement.status = "REJECTED"

    if debt.debtor_user_id:
        creditor_user = db.get(User, user_id)
        creditor_name = creditor_user.display_name if creditor_user else "Chủ nợ"
        formatted = f"{settlement.amount:,}".replace(",", ".") + " đ"
        create_notification(
            db=db,
            recipient_user_id=debt.debtor_user_id,
            sender_user_id=user_id,
            notification_type="DEBT_SETTLEMENT_REJECTED",
            title=f"{creditor_name} chưa nhận được khoản {formatted}",
            body=f"{creditor_name} đã từ chối xác nhận khoản thanh toán {formatted}. Bạn hãy kiểm tra lại giao dịch ngân hàng nhé.",
            link_url=f"/?tab=debts&debt_id={debt.id}",
            send_push=True,
            commit=False,
        )

    db.commit()
    db.refresh(debt)
    return to_peer_debt_response(db, debt, user_id)
