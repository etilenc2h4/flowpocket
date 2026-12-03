import uuid
from datetime import datetime, timezone, timedelta
from sqlalchemy.orm import Session, selectinload
from sqlalchemy import select, or_
from fastapi import HTTPException, status

from app.models.peer_debt import PeerDebt
from app.models.transaction import WalletTransaction
from app.models.user import User
from app.schemas.peer_debt import (
    PeerDebtCreate,
    PeerDebtUpdate,
    PeerDebtApproveRequest,
    PeerDebtResponse,
    PeerDebtSummaryResponse,
    RemindDebtResponse,
    PublicPeerDebtResponse,
)
from app.services.wallet_service import get_wallet_by_id
from app.services.notification_service import create_notification
from app.services.peer_debts.helpers import (
    REMIND_COOLDOWN_HOURS,
    generate_share_token,
    assert_debt_access,
    build_polite_message,
    to_peer_debt_response,
    to_public_peer_debt_response,
)


def create_debt_inline(
    db: Session,
    user_id: uuid.UUID,
    data: PeerDebtCreate,
) -> PeerDebt:
    """
    Tạo PeerDebt trong cùng transaction (chưa commit) để tái sử dụng cho cả
    endpoint POST /debts và luồng Tách giao dịch -> Cho nợ 1-1.
    """
    counterparty_user: User | None = None
    if data.counterparty_user_id:
        if data.counterparty_user_id == user_id:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Không thể tự tạo khoản nợ với chính mình",
            )
        counterparty_user = db.execute(
            select(User).where(
                User.id == data.counterparty_user_id,
                User.status == "ACTIVE",
            )
        ).scalar_one_or_none()
        if not counterparty_user:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Không tìm thấy người dùng FlowPocket được chọn",
            )

    counterparty_name = (
        counterparty_user.display_name
        if counterparty_user
        else (data.counterparty_name.strip() if data.counterparty_name else "")
    )
    if not counterparty_name:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Vui lòng nhập tên người vay/cho vay hoặc chọn bạn bè trên FlowPocket",
        )

    wallet = None
    if data.wallet_id:
        wallet = get_wallet_by_id(db, user_id, data.wallet_id)
        if wallet.is_archived:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Ví được chọn đã bị lưu trữ",
            )

    if data.debt_type == "LENT":
        creditor_user_id = user_id
        debtor_user_id = counterparty_user.id if counterparty_user else None
    else:
        creditor_user_id = counterparty_user.id if counterparty_user else None
        debtor_user_id = user_id

    initial_status = "PENDING_APPROVAL" if counterparty_user else "ACTIVE"

    debt = PeerDebt(
        creator_user_id=user_id,
        creditor_user_id=creditor_user_id,
        debtor_user_id=debtor_user_id,
        origin_transaction_id=data.origin_transaction_id,
        counterparty_name=counterparty_name[:100],
        counterparty_phone=data.counterparty_phone.strip()[:20] if data.counterparty_phone else None,
        amount=data.amount,
        remaining_amount=data.amount,
        debt_type=data.debt_type,
        status=initial_status,
        description=data.description.strip() if data.description else None,
        due_date=data.due_date,
        wallet_id=wallet.id if wallet else None,
        share_token=generate_share_token(),
    )
    db.add(debt)
    db.flush()

    # Sync wallet ledger if requested and wallet selected (and NOT created from an already-deducted origin tx)
    if data.sync_wallet and wallet and not data.origin_transaction_id:
        tx_type = "DEBT_LENT" if data.debt_type == "LENT" else "DEBT_BORROWED"
        action_text = f"Cho {counterparty_name} vay" if data.debt_type == "LENT" else f"Vay từ {counterparty_name}"
        if debt.description:
            action_text += f" - {debt.description}"
        tx = WalletTransaction(
            owner_user_id=user_id,
            wallet_id=wallet.id,
            transaction_type=tx_type,
            amount=data.amount,
            category_id=None,
            description=action_text[:255],
            transaction_date=datetime.now(timezone.utc),
            source_type="PEER_DEBT",
            source_id=debt.id,
        )
        db.add(tx)
        db.flush()

    # If P2P -> Notify counterparty for approval
    if counterparty_user:
        creator = db.get(User, user_id)
        creator_name = creator.display_name if creator else "Một người bạn"
        formatted = f"{data.amount:,}".replace(",", ".") + " đ"
        desc_part = f" ({debt.description})" if debt.description else ""
        if data.debt_type == "LENT":
            title = f"{creator_name} vừa ghi khoản cho bạn vay {formatted}"
            body = f"{creator_name} đã tạo khoản nợ {formatted}{desc_part} cần bạn xác nhận trên Sổ nợ 1-1."
        else:
            title = f"{creator_name} vừa ghi khoản vay từ bạn {formatted}"
            body = f"{creator_name} ghi nhận đã vay bạn {formatted}{desc_part}. Vui lòng mở Sổ nợ 1-1 để xác nhận."

        create_notification(
            db=db,
            recipient_user_id=counterparty_user.id,
            sender_user_id=user_id,
            notification_type="DEBT_REQUEST",
            title=title,
            body=body,
            link_url=f"/?tab=debts&debt_id={debt.id}",
            send_push=True,
            commit=False,
        )

    return debt


def create_debt(db: Session, user_id: uuid.UUID, data: PeerDebtCreate) -> PeerDebtResponse:
    debt = create_debt_inline(db, user_id, data)
    db.commit()
    db.refresh(debt)
    return to_peer_debt_response(db, debt, user_id)


def list_debts(
    db: Session,
    user_id: uuid.UUID,
    perspective: str | None = None,
    status_filter: str | None = None,
    search: str | None = None,
) -> PeerDebtSummaryResponse:
    all_debts = list(
        db.execute(
            select(PeerDebt)
            .options(selectinload(PeerDebt.settlements))
            .where(
                or_(
                    PeerDebt.creator_user_id == user_id,
                    PeerDebt.creditor_user_id == user_id,
                    PeerDebt.debtor_user_id == user_id,
                )
            )
            .order_by(PeerDebt.created_at.desc())
        )
        .scalars()
        .all()
    )

    # Batch load users to avoid N+1 queries
    uids: set[uuid.UUID] = set()
    for d in all_debts:
        uids.add(d.creator_user_id)
        if d.creditor_user_id:
            uids.add(d.creditor_user_id)
        if d.debtor_user_id:
            uids.add(d.debtor_user_id)
        for s in d.settlements:
            uids.add(s.recorded_by_user_id)

    users_map: dict[uuid.UUID, User] = {}
    if uids:
        for u in db.execute(select(User).where(User.id.in_(uids))).scalars().all():
            users_map[u.id] = u

    # Summary totals across all non-cancelled user debts
    total_receivable = 0
    total_payable = 0
    active_count = 0
    pending_approval_count = 0
    settled_count = 0

    for d in all_debts:
        if d.status in ("ACTIVE", "PARTIALLY_SETTLED"):
            active_count += 1
            if d.creditor_user_id == user_id:
                total_receivable += d.remaining_amount
            elif d.debtor_user_id == user_id:
                total_payable += d.remaining_amount
        elif d.status == "PENDING_APPROVAL":
            pending_approval_count += 1
        elif d.status == "SETTLED":
            settled_count += 1

    # Filter list items
    filtered_items: list[PeerDebtResponse] = []
    q_lower = search.strip().lower() if search and search.strip() else None

    for d in all_debts:
        resp = to_peer_debt_response(db, d, user_id, users_map=users_map)

        if perspective:
            p = perspective.upper()
            if p == "RECEIVABLE" and resp.my_role != "CREDITOR":
                continue
            if p == "PAYABLE" and resp.my_role != "DEBTOR":
                continue

        if status_filter:
            sf = status_filter.upper()
            if sf == "OPEN":
                if resp.status not in ("ACTIVE", "PARTIALLY_SETTLED", "PENDING_APPROVAL"):
                    continue
            elif resp.status != sf:
                continue

        if q_lower:
            haystack = " ".join(
                filter(
                    None,
                    [
                        resp.other_party_name,
                        resp.other_party_username,
                        resp.counterparty_name,
                        resp.counterparty_phone,
                        resp.description,
                    ],
                )
            ).lower()
            if q_lower not in haystack:
                continue

        filtered_items.append(resp)

    return PeerDebtSummaryResponse(
        total_receivable=total_receivable,
        total_payable=total_payable,
        net_debt_position=total_receivable - total_payable,
        active_count=active_count,
        pending_approval_count=pending_approval_count,
        settled_count=settled_count,
        items=filtered_items,
    )


def get_debt_detail(db: Session, user_id: uuid.UUID, debt_id: uuid.UUID) -> PeerDebtResponse:
    debt = db.execute(
        select(PeerDebt)
        .options(selectinload(PeerDebt.settlements))
        .where(PeerDebt.id == debt_id)
    ).scalar_one_or_none()
    debt = assert_debt_access(debt, user_id)
    return to_peer_debt_response(db, debt, user_id)


def update_debt(
    db: Session, user_id: uuid.UUID, debt_id: uuid.UUID, data: PeerDebtUpdate
) -> PeerDebtResponse:
    debt = db.get(PeerDebt, debt_id)
    debt = assert_debt_access(debt, user_id)

    if debt.status in ("SETTLED", "CANCELLED"):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Không thể chỉnh sửa khoản nợ đã tất toán hoặc đã hủy",
        )

    if debt.creator_user_id != user_id and debt.creditor_user_id != user_id:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Chỉ người tạo hoặc chủ nợ mới có quyền chỉnh sửa thông tin khoản nợ",
        )

    if data.counterparty_name is not None and not (debt.creditor_user_id and debt.debtor_user_id):
        debt.counterparty_name = data.counterparty_name.strip()[:100]
    if data.counterparty_phone is not None:
        debt.counterparty_phone = data.counterparty_phone.strip()[:20] or None
    if data.description is not None:
        debt.description = data.description.strip() or None
    if data.due_date is not None:
        debt.due_date = data.due_date

    db.commit()
    db.refresh(debt)
    return to_peer_debt_response(db, debt, user_id)


def cancel_debt(db: Session, user_id: uuid.UUID, debt_id: uuid.UUID) -> PeerDebtResponse:
    debt = db.execute(
        select(PeerDebt).where(PeerDebt.id == debt_id).with_for_update()
    ).scalar_one_or_none()
    debt = assert_debt_access(debt, user_id)

    if debt.creator_user_id != user_id and debt.creditor_user_id != user_id:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Bạn không có quyền hủy khoản nợ này",
        )

    if debt.status in ("SETTLED", "CANCELLED"):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Khoản nợ đã ở trạng thái '{debt.status}'",
        )

    if debt.remaining_amount < debt.amount:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Không thể hủy khoản nợ đã phát sinh thanh toán một phần",
        )

    debt.status = "CANCELLED"
    db.commit()
    db.refresh(debt)
    return to_peer_debt_response(db, debt, user_id)


def delete_debt_permanently(db: Session, user_id: uuid.UUID, debt_id: uuid.UUID) -> dict:
    """
    Xóa vĩnh viễn khoản nợ khỏi Sổ nợ 1-1:
    - Khoản nợ thủ công (không gắn P2P với tài khoản khác): chủ tạo được phép xóa bất kỳ lúc nào.
    - Khoản nợ P2P hai chiều: chỉ được xóa nếu đã CANCELLED (tránh xóa đơn phương nợ P2P đang hoạt động của người khác).
    """
    debt = db.execute(
        select(PeerDebt).where(PeerDebt.id == debt_id).with_for_update()
    ).scalar_one_or_none()
    debt = assert_debt_access(debt, user_id)

    is_p2p = bool(debt.creditor_user_id and debt.debtor_user_id)
    if is_p2p and debt.status not in ("CANCELLED",):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Khoản nợ P2P hai chiều chỉ có thể xóa hẳn sau khi đã hủy để bảo vệ đồng bộ với đối tác.",
        )

    if debt.creator_user_id != user_id and debt.creditor_user_id != user_id:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Bạn không có quyền xóa khoản nợ này",
        )

    db.delete(debt)
    db.commit()
    return {"message": "Đã xóa khoản nợ khỏi sổ thành công", "deleted_id": str(debt_id)}


def approve_debt(
    db: Session,
    user_id: uuid.UUID,
    debt_id: uuid.UUID,
    data: PeerDebtApproveRequest | None = None,
) -> PeerDebtResponse:
    """Đối tác P2P đồng ý xác nhận khoản nợ đang PENDING_APPROVAL."""
    debt = db.execute(
        select(PeerDebt).where(PeerDebt.id == debt_id).with_for_update()
    ).scalar_one_or_none()
    debt = assert_debt_access(debt, user_id)

    if debt.status != "PENDING_APPROVAL":
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Khoản nợ đang ở trạng thái '{debt.status}', không cần xác nhận",
        )

    if user_id == debt.creator_user_id:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Chỉ đối tác được gắn thẻ mới có thể xác nhận khoản nợ P2P này",
        )

    if data and data.wallet_id:
        w = get_wallet_by_id(db, user_id, data.wallet_id)
        if w.is_archived:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Ví được chọn đã bị lưu trữ",
            )
        debt.counterparty_wallet_id = w.id
        if data.sync_wallet:
            is_creditor = debt.creditor_user_id == user_id
            tx_type = "DEBT_LENT" if is_creditor else "DEBT_BORROWED"
            creator = db.get(User, debt.creator_user_id)
            creator_name = creator.display_name if creator else "Bạn bè"
            tx = WalletTransaction(
                owner_user_id=user_id,
                wallet_id=w.id,
                transaction_type=tx_type,
                amount=debt.amount,
                category_id=None,
                description=(
                    f"Cho {creator_name} vay (P2P)" if is_creditor else f"Vay từ {creator_name} (P2P)"
                ),
                transaction_date=datetime.now(timezone.utc),
                source_type="PEER_DEBT",
                source_id=debt.id,
            )
            db.add(tx)

    debt.status = "ACTIVE"

    approver = db.get(User, user_id)
    approver_name = approver.display_name if approver else "Đối tác"
    formatted = f"{debt.amount:,}".replace(",", ".") + " đ"
    create_notification(
        db=db,
        recipient_user_id=debt.creator_user_id,
        sender_user_id=user_id,
        notification_type="DEBT_ACCEPTED",
        title=f"{approver_name} đã đồng ý xác nhận khoản nợ {formatted}",
        body=f"Khoản nợ {formatted} với {approver_name} đã chuyển sang trạng thái Đang hoạt động và đồng bộ hai chiều.",
        link_url=f"/?tab=debts&debt_id={debt.id}",
        send_push=True,
        commit=False,
    )

    db.commit()
    db.refresh(debt)
    return to_peer_debt_response(db, debt, user_id)


def reject_debt(db: Session, user_id: uuid.UUID, debt_id: uuid.UUID) -> PeerDebtResponse:
    """Đối tác P2P từ chối khoản nợ đang PENDING_APPROVAL."""
    debt = db.execute(
        select(PeerDebt).where(PeerDebt.id == debt_id).with_for_update()
    ).scalar_one_or_none()
    debt = assert_debt_access(debt, user_id)

    if debt.status != "PENDING_APPROVAL":
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Khoản nợ đang ở trạng thái '{debt.status}', không thể từ chối",
        )

    if user_id == debt.creator_user_id:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Người tạo vui lòng dùng chức năng Hủy thay vì Từ chối",
        )

    debt.status = "CANCELLED"

    rejector = db.get(User, user_id)
    rejector_name = rejector.display_name if rejector else "Đối tác"
    formatted = f"{debt.amount:,}".replace(",", ".") + " đ"
    create_notification(
        db=db,
        recipient_user_id=debt.creator_user_id,
        sender_user_id=user_id,
        notification_type="DEBT_REJECTED",
        title=f"{rejector_name} đã từ chối khoản nợ {formatted}",
        body=f"{rejector_name} không xác nhận khoản nợ {formatted}. Khoản nợ đã được chuyển sang trạng thái Đã hủy.",
        link_url=f"/?tab=debts&debt_id={debt.id}",
        send_push=True,
        commit=False,
    )

    db.commit()
    db.refresh(debt)
    return to_peer_debt_response(db, debt, user_id)


def remind_debt(db: Session, user_id: uuid.UUID, debt_id: uuid.UUID) -> RemindDebtResponse:
    """
    Bắn thông báo nhắc nợ lịch sự (Rate Limit tối đa 1 lần / 24 giờ):
    - Nếu đối tác có tài khoản FlowPocket: lưu thông báo In-app + bắn Web Push Notification.
    - Trả về link công khai /p/debts/{share_token} + lời nhắn tinh tế để gửi qua Zalo/Messenger.
    """
    debt = db.execute(
        select(PeerDebt).where(PeerDebt.id == debt_id).with_for_update()
    ).scalar_one_or_none()
    debt = assert_debt_access(debt, user_id)

    if debt.creditor_user_id != user_id:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Chỉ chủ nợ mới có thể gửi lời nhắc thanh toán",
        )

    if debt.status not in ("ACTIVE", "PARTIALLY_SETTLED") or debt.remaining_amount <= 0:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Khoản nợ này không ở trạng thái cần nhắc thanh toán",
        )

    now = datetime.now(timezone.utc)
    if debt.last_reminded_at is not None:
        last_rem = debt.last_reminded_at
        if last_rem.tzinfo is None:
            last_rem = last_rem.replace(tzinfo=timezone.utc)
        elapsed = now - last_rem
        cooldown = timedelta(hours=REMIND_COOLDOWN_HOURS)
        if elapsed < cooldown:
            remaining_hours = max(1, int((cooldown - elapsed).total_seconds() // 3600) + 1)
            raise HTTPException(
                status_code=status.HTTP_429_TOO_MANY_REQUESTS,
                detail=f"Để giữ sự tinh tế, bạn chỉ có thể gửi nhắc nợ tối đa 1 lần mỗi 24 giờ (còn khoảng {remaining_hours} giờ nữa)",
            )

    creditor = db.get(User, user_id)
    creditor_name = creditor.display_name if creditor else "Bạn của bạn"
    debtor = db.get(User, debt.debtor_user_id) if debt.debtor_user_id else None
    counterparty_display = debtor.display_name if debtor else debt.counterparty_name

    share_url = f"/p/debts/{debt.share_token}"
    polite_text = build_polite_message(
        creditor_name=creditor_name,
        counterparty_name=counterparty_display,
        remaining_amount=debt.remaining_amount,
        description=debt.description,
        status_val=debt.status,
    )

    pushed = False
    if debtor:
        formatted = f"{debt.remaining_amount:,}".replace(",", ".") + " đ"
        desc_part = f" ({debt.description})" if debt.description else ""
        _, pushed = create_notification(
            db=db,
            recipient_user_id=debtor.id,
            sender_user_id=user_id,
            notification_type="DEBT_REMINDER",
            title=f"Lời nhắc nhẹ từ {creditor_name}: {formatted}",
            body=f"{creditor_name} gửi lời nhắc thanh toán {formatted}{desc_part}. Chạm để mở mã VietQR thanh toán nhanh!",
            link_url=share_url,
            send_push=True,
            commit=False,
        )

    debt.last_reminded_at = now
    db.commit()
    db.refresh(debt)

    msg = (
        f"Đã gửi thông báo nhắc nhẹ tới {counterparty_display}!"
        if debtor
        else "Đã tạo lời nhắc lịch sự và liên kết VietQR để bạn chia sẻ qua Zalo/Messenger!"
    )
    return RemindDebtResponse(
        message=msg,
        share_url=share_url,
        polite_text=polite_text,
        pushed_to_user=bool(debtor),
        last_reminded_at=now,
    )


def get_public_debt(db: Session, share_token: str) -> PublicPeerDebtResponse:
    debt = db.execute(
        select(PeerDebt).where(PeerDebt.share_token == share_token.strip())
    ).scalar_one_or_none()
    if not debt:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Liên kết phiếu thanh toán không tồn tại hoặc không hợp lệ",
        )
    return to_public_peer_debt_response(db, debt)
