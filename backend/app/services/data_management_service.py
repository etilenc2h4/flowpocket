import uuid
from datetime import datetime, timezone, timedelta
from sqlalchemy.orm import Session
from sqlalchemy import select, func, delete, update, or_, and_
from fastapi import HTTPException, status

from app.models.wallet import Wallet
from app.models.transaction import WalletTransaction
from app.models.transaction_split import WalletTransactionSplit
from app.models.category import Category
from app.models.peer_debt import PeerDebt
from app.models.notification import Notification
from app.models.incoming_payment_request import IncomingPaymentRequest
from app.models.outgoing_payment_request import OutgoingPaymentRequest
from app.models.receiving_account import ReceivingAccount
from app.models.payment_reconciliation import PaymentReconciliation
from app.schemas.data_management import (
    DataCleanupOptions,
    DataCleanupExecuteRequest,
    DataCleanupPreviewResponse,
    DataCleanupExecuteResponse,
)
from app.services.wallet_service import calculate_wallet_balance
from app.services.category_service import DEFAULT_EXPENSE_OTHER_ID, DEFAULT_INCOME_OTHER_ID
from app.services.transaction_service import PROTECTED_GROUP_SOURCES


def _resolve_date_bounds(
    options: DataCleanupOptions,
) -> tuple[datetime | None, datetime | None, str]:
    tz = timezone(timedelta(minutes=options.timezone_offset_minutes))
    now_local = datetime.now(tz)

    if options.transaction_scope == "ALL_TIME":
        return None, None, "Toàn thời gian"

    if options.transaction_scope == "THIS_MONTH":
        start_local = now_local.replace(day=1, hour=0, minute=0, second=0, microsecond=0)
        if start_local.month == 12:
            next_month = start_local.replace(year=start_local.year + 1, month=1)
        else:
            next_month = start_local.replace(month=start_local.month + 1)
        end_local = next_month - timedelta(microseconds=1)
        return (
            start_local.astimezone(timezone.utc),
            end_local.astimezone(timezone.utc),
            f"Tháng {start_local.month}/{start_local.year}",
        )

    if options.transaction_scope == "LAST_MONTH":
        first_this = now_local.replace(day=1, hour=0, minute=0, second=0, microsecond=0)
        end_local = first_this - timedelta(microseconds=1)
        start_local = end_local.replace(day=1, hour=0, minute=0, second=0, microsecond=0)
        return (
            start_local.astimezone(timezone.utc),
            end_local.astimezone(timezone.utc),
            f"Tháng {start_local.month}/{start_local.year}",
        )

    # CUSTOM_RANGE
    if not options.from_date and not options.to_date:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Vui lòng chọn ít nhất Từ ngày hoặc Đến ngày cho khoảng thời gian tùy chọn",
        )
    if options.from_date and options.to_date and options.from_date > options.to_date:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Ngày bắt đầu không được lớn hơn ngày kết thúc",
        )
    return options.from_date, options.to_date, "Khoảng thời gian tùy chọn"


def _resolve_target_wallets(
    db: Session, user_id: uuid.UUID, wallet_ids: list[uuid.UUID] | None
) -> list[Wallet]:
    query = select(Wallet).where(Wallet.owner_user_id == user_id)
    if wallet_ids:
        query = query.where(Wallet.id.in_(wallet_ids))
    wallets = list(db.execute(query).scalars().all())
    if wallet_ids and len(wallets) == 0:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Không tìm thấy ví nào trong danh sách bạn chọn",
        )
    return wallets


def _find_matching_transaction_ids(
    db: Session,
    user_id: uuid.UUID,
    options: DataCleanupOptions,
    target_wallet_ids: list[uuid.UUID],
) -> tuple[list[uuid.UUID], str]:
    if not options.clear_transactions:
        return [], ""

    start_dt, end_dt, scope_label = _resolve_date_bounds(options)

    filters = [WalletTransaction.owner_user_id == user_id]
    if options.wallet_ids:
        filters.append(WalletTransaction.wallet_id.in_(target_wallet_ids))
    if start_dt:
        filters.append(WalletTransaction.transaction_date >= start_dt)
    if end_dt:
        filters.append(WalletTransaction.transaction_date <= end_dt)
    if not options.include_group_synced_transactions:
        filters.append(
            or_(
                WalletTransaction.source_type.is_(None),
                WalletTransaction.source_type.not_in(list(PROTECTED_GROUP_SOURCES)),
            )
        )
        filters.append(WalletTransaction.transaction_type.not_like("GROUP_%"))
        filters.append(WalletTransaction.transaction_type.not_like("FUND_%"))

    base_rows = db.execute(
        select(WalletTransaction.id, WalletTransaction.transfer_group_id).where(*filters)
    ).all()

    tx_ids: set[uuid.UUID] = {r[0] for r in base_rows}
    transfer_gids = {r[1] for r in base_rows if r[1] is not None}

    if transfer_gids:
        paired_ids = db.execute(
            select(WalletTransaction.id).where(
                WalletTransaction.owner_user_id == user_id,
                WalletTransaction.transfer_group_id.in_(transfer_gids),
            )
        ).scalars().all()
        tx_ids.update(paired_ids)

    return list(tx_ids), scope_label


def _manual_debts_condition(user_id: uuid.UUID):
    """
    Chỉ khớp các khoản nợ thủ công do user tạo (không phải P2P hai chiều đang mở với người dùng khác)
    hoặc nợ P2P đã hủy.
    """
    is_manual = or_(
        PeerDebt.creditor_user_id.is_(None),
        PeerDebt.debtor_user_id.is_(None),
    )
    return and_(
        PeerDebt.creator_user_id == user_id,
        or_(is_manual, PeerDebt.status == "CANCELLED"),
    )


def preview_cleanup(
    db: Session, user_id: uuid.UUID, options: DataCleanupOptions
) -> DataCleanupPreviewResponse:
    target_wallets = _resolve_target_wallets(db, user_id, options.wallet_ids)
    target_wallet_ids = [w.id for w in target_wallets]

    tx_ids, scope_label = _find_matching_transaction_ids(
        db, user_id, options, target_wallet_ids
    )
    tx_count = len(tx_ids)

    # If deleting wallets, also count transactions that will be cascaded inside those wallets
    if options.delete_wallets and target_wallet_ids:
        cascaded_tx = int(
            db.execute(
                select(func.count(WalletTransaction.id)).where(
                    WalletTransaction.owner_user_id == user_id,
                    WalletTransaction.wallet_id.in_(target_wallet_ids),
                )
            ).scalar_one()
        )
        tx_count = max(tx_count, cascaded_tx)

    wallets_deleted = len(target_wallets) if options.delete_wallets else 0
    wallets_balance_reset = (
        len(target_wallets)
        if (options.reset_wallet_balances and not options.delete_wallets)
        else 0
    )

    qr_count = 0
    if options.clear_qr_history:
        qr_count += int(
            db.execute(
                select(func.count(IncomingPaymentRequest.id)).where(
                    IncomingPaymentRequest.user_id == user_id
                )
            ).scalar_one()
        )
        qr_count += int(
            db.execute(
                select(func.count(OutgoingPaymentRequest.id)).where(
                    OutgoingPaymentRequest.owner_user_id == user_id
                )
            ).scalar_one()
        )
        qr_count += int(
            db.execute(
                select(func.count(ReceivingAccount.id)).where(
                    ReceivingAccount.user_id == user_id
                )
            ).scalar_one()
        )

    manual_debts_count = 0
    if options.clear_manual_debts:
        manual_debts_count = int(
            db.execute(
                select(func.count(PeerDebt.id)).where(_manual_debts_condition(user_id))
            ).scalar_one()
        )

    custom_cats_count = 0
    if options.clear_custom_categories:
        custom_cats_count = int(
            db.execute(
                select(func.count(Category.id)).where(
                    Category.owner_user_id == user_id,
                    Category.is_archived.is_(False),
                )
            ).scalar_one()
        )

    notifs_count = 0
    if options.clear_notifications:
        notifs_count = int(
            db.execute(
                select(func.count(Notification.id)).where(
                    Notification.recipient_user_id == user_id
                )
            ).scalar_one()
        )

    total = (
        tx_count
        + wallets_balance_reset
        + wallets_deleted
        + qr_count
        + manual_debts_count
        + custom_cats_count
        + notifs_count
    )

    return DataCleanupPreviewResponse(
        transactions_affected=tx_count,
        wallets_balance_reset=wallets_balance_reset,
        wallets_deleted=wallets_deleted,
        qr_records_affected=qr_count,
        manual_debts_affected=manual_debts_count,
        custom_categories_affected=custom_cats_count,
        notifications_affected=notifs_count,
        total_items_affected=total,
        scope_label=scope_label,
    )


def execute_cleanup(
    db: Session, user_id: uuid.UUID, req: DataCleanupExecuteRequest
) -> DataCleanupExecuteResponse:
    if not req.confirm:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Vui lòng xác nhận (confirm=true) trước khi thực thi xóa dữ liệu",
        )

    if not any(
        [
            req.clear_transactions,
            req.reset_wallet_balances,
            req.delete_wallets,
            req.clear_qr_history,
            req.clear_manual_debts,
            req.clear_custom_categories,
            req.clear_notifications,
        ]
    ):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Vui lòng chọn ít nhất một mục dữ liệu cần dọn dẹp",
        )

    target_wallets = _resolve_target_wallets(db, user_id, req.wallet_ids)
    target_wallet_ids = [w.id for w in target_wallets]

    tx_deleted = 0
    scope_label = ""
    wallets_reset = 0
    wallets_deleted = 0
    qr_deleted = 0
    debts_deleted = 0
    cats_deleted = 0
    notifs_deleted = 0
    auto_provisioned = False

    # 1. Clear QR history if requested
    if req.clear_qr_history:
        r_out = db.execute(
            delete(OutgoingPaymentRequest).where(
                OutgoingPaymentRequest.owner_user_id == user_id
            )
        )
        r_recon = db.execute(
            delete(PaymentReconciliation).where(PaymentReconciliation.user_id == user_id)
        )
        r_in = db.execute(
            delete(IncomingPaymentRequest).where(
                IncomingPaymentRequest.user_id == user_id
            )
        )
        r_acc = db.execute(
            delete(ReceivingAccount).where(ReceivingAccount.user_id == user_id)
        )
        qr_deleted = (r_out.rowcount or 0) + (r_in.rowcount or 0) + (r_acc.rowcount or 0)
        _ = r_recon

    # 2. Clear transactions by scope
    if req.clear_transactions:
        tx_ids, scope_label = _find_matching_transaction_ids(
            db, user_id, req, target_wallet_ids
        )
        if tx_ids:
            res_tx = db.execute(
                delete(WalletTransaction).where(
                    WalletTransaction.owner_user_id == user_id,
                    WalletTransaction.id.in_(tx_ids),
                )
            )
            tx_deleted = res_tx.rowcount or 0

    # 3. Delete selected wallets OR reset selected wallet balances to 0
    if req.delete_wallets and target_wallet_ids:
        # Remove RESTRICT-constrained incoming QR requests referencing these wallets
        db.execute(
            delete(IncomingPaymentRequest).where(
                IncomingPaymentRequest.user_id == user_id,
                IncomingPaymentRequest.target_wallet_id.in_(target_wallet_ids),
            )
        )
        # Count cascaded transactions for accurate report if clear_transactions wasn't checked
        cascaded_tx = int(
            db.execute(
                select(func.count(WalletTransaction.id)).where(
                    WalletTransaction.owner_user_id == user_id,
                    WalletTransaction.wallet_id.in_(target_wallet_ids),
                )
            ).scalar_one()
        )
        tx_deleted += cascaded_tx

        res_w = db.execute(
            delete(Wallet).where(
                Wallet.owner_user_id == user_id,
                Wallet.id.in_(target_wallet_ids),
            )
        )
        wallets_deleted = res_w.rowcount or 0
        db.flush()

        remaining_active = int(
            db.execute(
                select(func.count(Wallet.id)).where(
                    Wallet.owner_user_id == user_id,
                    Wallet.is_archived.is_(False),
                )
            ).scalar_one()
        )
        if remaining_active == 0:
            db.add(
                Wallet(
                    owner_user_id=user_id,
                    name="Tiền mặt",
                    wallet_type="CASH",
                    currency="VND",
                    opening_balance=0,
                )
            )
            auto_provisioned = True
    elif req.reset_wallet_balances and target_wallets:
        now = datetime.now(timezone.utc)
        for w in target_wallets:
            rem_tx_count = int(
                db.execute(
                    select(func.count(WalletTransaction.id)).where(
                        WalletTransaction.wallet_id == w.id
                    )
                ).scalar_one()
            )
            if rem_tx_count == 0:
                w.opening_balance = 0
                wallets_reset += 1
            else:
                cur_bal = calculate_wallet_balance(db, w)
                if cur_bal != 0:
                    tx_type = "ADJUSTMENT_OUT" if cur_bal > 0 else "ADJUSTMENT_IN"
                    db.add(
                        WalletTransaction(
                            owner_user_id=user_id,
                            wallet_id=w.id,
                            transaction_type=tx_type,
                            amount=abs(cur_bal),
                            category_id=None,
                            description="Đặt lại số dư ví về 0 đ",
                            transaction_date=now,
                            source_type="BALANCE_ADJUSTMENT",
                        )
                    )
                wallets_reset += 1

    # 4. Clear manual 1-1 debts
    if req.clear_manual_debts:
        res_debts = db.execute(delete(PeerDebt).where(_manual_debts_condition(user_id)))
        debts_deleted = res_debts.rowcount or 0

    # 5. Clear custom categories safely (reassign remaining transactions to "Khác")
    if req.clear_custom_categories:
        custom_cats = list(
            db.execute(
                select(Category).where(Category.owner_user_id == user_id)
            )
            .scalars()
            .all()
        )
        for cat in custom_cats:
            fallback_id = (
                DEFAULT_EXPENSE_OTHER_ID if cat.kind == "EXPENSE" else DEFAULT_INCOME_OTHER_ID
            )
            fallback_exists = db.get(Category, fallback_id) is not None
            target_fb = fallback_id if fallback_exists else None

            db.execute(
                update(WalletTransaction)
                .where(
                    WalletTransaction.owner_user_id == user_id,
                    WalletTransaction.category_id == cat.id,
                )
                .values(category_id=target_fb)
            )
            db.execute(
                update(WalletTransactionSplit)
                .where(WalletTransactionSplit.category_id == cat.id)
                .values(category_id=target_fb)
            )
            db.delete(cat)
            cats_deleted += 1

    # 6. Clear notifications
    if req.clear_notifications:
        res_notifs = db.execute(
            delete(Notification).where(Notification.recipient_user_id == user_id)
        )
        notifs_deleted = res_notifs.rowcount or 0

    db.commit()

    total = (
        tx_deleted
        + wallets_reset
        + wallets_deleted
        + qr_deleted
        + debts_deleted
        + cats_deleted
        + notifs_deleted
    )

    return DataCleanupExecuteResponse(
        message="Đã dọn dẹp dữ liệu sổ ghi chú theo đúng lựa chọn của bạn!",
        transactions_affected=tx_deleted,
        wallets_balance_reset=wallets_reset,
        wallets_deleted=wallets_deleted,
        qr_records_affected=qr_deleted,
        manual_debts_affected=debts_deleted,
        custom_categories_affected=cats_deleted,
        notifications_affected=notifs_deleted,
        total_items_affected=total,
        scope_label=scope_label,
        auto_provisioned_wallet=auto_provisioned,
    )
