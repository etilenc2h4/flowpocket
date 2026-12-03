import uuid
from datetime import datetime, timezone
from sqlalchemy.orm import Session, selectinload
from sqlalchemy import select, func, case
from fastapi import HTTPException, status

from app.models.wallet import Wallet
from app.models.category import Category
from app.models.transaction import WalletTransaction
from app.models.transaction_split import WalletTransactionSplit
from app.models.peer_debt import PeerDebt
from app.schemas.transaction import (
    TransactionCreate,
    TransactionUpdate,
    TransactionBulkDeleteRequest,
    TransactionDeleteResponse,
    TransactionSplitRequest,
    TransactionSplitResponse,
    TransferCreate,
    TransactionResponse,
    FinancialSummary,
    CategoryExpenseBreakdown,
)
from app.schemas.peer_debt import PeerDebtCreate
from app.services.wallet_service import (
    get_wallet_by_id,
    calculate_wallet_balance,
    get_user_wallets_with_balance,
)
from app.services.category_service import validate_category_accessible
from app.services.peer_debts import create_debt_inline


DEFAULT_GROUP_CATEGORY_ID = uuid.UUID("11111111-1111-1111-1111-111111111108")


def _serialize_splits(
    db: Session, splits: list[WalletTransactionSplit]
) -> list[TransactionSplitResponse]:
    if not splits:
        return []
    cat_ids = {s.category_id for s in splits if s.category_id}
    debt_ids = {s.peer_debt_id for s in splits if s.peer_debt_id}

    cat_map: dict[uuid.UUID, str] = {}
    if cat_ids:
        for cid, cname in db.execute(
            select(Category.id, Category.name).where(Category.id.in_(cat_ids))
        ).all():
            cat_map[cid] = cname

    debt_map: dict[uuid.UUID, str] = {}
    if debt_ids:
        for did, cname in db.execute(
            select(PeerDebt.id, PeerDebt.counterparty_name).where(PeerDebt.id.in_(debt_ids))
        ).all():
            debt_map[did] = cname

    return [
        TransactionSplitResponse(
            id=s.id,
            parent_transaction_id=s.parent_transaction_id,
            category_id=s.category_id,
            category_name=cat_map.get(s.category_id) if s.category_id else None,
            amount=s.amount,
            note=s.note,
            peer_debt_id=s.peer_debt_id,
            counterparty_name=debt_map.get(s.peer_debt_id) if s.peer_debt_id else None,
            created_at=s.created_at,
        )
        for s in splits
    ]


def create_transaction(
    db: Session, user_id: uuid.UUID, data: TransactionCreate
) -> TransactionResponse:
    type_upper = data.transaction_type.upper()
    if type_upper not in ("INCOME", "EXPENSE"):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Loại giao dịch cá nhân chỉ có thể là INCOME hoặc EXPENSE. Chuyển ví vui lòng dùng endpoint transfer.",
        )

    wallet = get_wallet_by_id(db, user_id, data.wallet_id)

    category_name = None
    if data.category_id:
        category = validate_category_accessible(
            db, user_id, data.category_id, expected_kind=type_upper
        )
        category_name = category.name

    tx_date = data.transaction_date or datetime.now(timezone.utc)

    tx = WalletTransaction(
        owner_user_id=user_id,
        wallet_id=wallet.id,
        transaction_type=type_upper,
        amount=data.amount,
        category_id=data.category_id,
        description=data.description.strip() if data.description else None,
        transaction_date=tx_date,
    )
    db.add(tx)
    db.commit()
    db.refresh(tx)

    return TransactionResponse(
        id=tx.id,
        wallet_id=tx.wallet_id,
        wallet_name=wallet.name,
        transaction_type=tx.transaction_type,
        amount=tx.amount,
        category_id=tx.category_id,
        category_name=category_name,
        description=tx.description,
        transaction_date=tx.transaction_date,
        transfer_group_id=tx.transfer_group_id,
        source_type=tx.source_type,
        source_id=tx.source_id,
        splits=[],
        created_at=tx.created_at,
    )


def update_transaction(
    db: Session,
    user_id: uuid.UUID,
    transaction_id: uuid.UUID,
    data: TransactionUpdate,
) -> TransactionResponse:
    """Cập nhật danh mục, ghi chú hoặc thời gian của giao dịch cá nhân."""
    tx = db.execute(
        select(WalletTransaction)
        .options(selectinload(WalletTransaction.splits))
        .where(
            WalletTransaction.id == transaction_id,
            WalletTransaction.owner_user_id == user_id,
        )
    ).scalar_one_or_none()

    if not tx:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Không tìm thấy giao dịch hoặc bạn không có quyền chỉnh sửa",
        )

    if data.category_id is not None:
        expected_kind = tx.transaction_type if tx.transaction_type in ("INCOME", "EXPENSE") else None
        validate_category_accessible(db, user_id, data.category_id, expected_kind=expected_kind)
        tx.category_id = data.category_id

    if data.description is not None:
        tx.description = data.description.strip() or None

    if data.transaction_date is not None:
        tx.transaction_date = data.transaction_date

    db.commit()
    db.refresh(tx)

    wallet = db.get(Wallet, tx.wallet_id)
    cat = db.get(Category, tx.category_id) if tx.category_id else None

    return TransactionResponse(
        id=tx.id,
        wallet_id=tx.wallet_id,
        wallet_name=wallet.name if wallet else "",
        transaction_type=tx.transaction_type,
        amount=tx.amount,
        category_id=tx.category_id,
        category_name=cat.name if cat else None,
        description=tx.description,
        transaction_date=tx.transaction_date,
        transfer_group_id=tx.transfer_group_id,
        source_type=tx.source_type,
        source_id=tx.source_id,
        splits=_serialize_splits(db, list(tx.splits)),
        created_at=tx.created_at,
    )


PROTECTED_GROUP_SOURCES = {
    "GROUP_EXPENSE",
    "GROUP_SETTLEMENT",
    "GROUP_FUND",
    "GROUP_EXPENSE_REFUND",
}


def _collect_deletable_transactions(
    db: Session,
    user_id: uuid.UUID,
    tx_ids: list[uuid.UUID],
    allow_group_synced: bool = False,
) -> list[WalletTransaction]:
    rows = list(
        db.execute(
            select(WalletTransaction).where(
                WalletTransaction.id.in_(tx_ids),
                WalletTransaction.owner_user_id == user_id,
            )
        )
        .scalars()
        .all()
    )
    if not rows:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Không tìm thấy giao dịch hoặc bạn không có quyền xóa",
        )

    to_delete_map: dict[uuid.UUID, WalletTransaction] = {}
    transfer_group_ids: set[uuid.UUID] = set()

    for tx in rows:
        if not allow_group_synced and (
            tx.source_type in PROTECTED_GROUP_SOURCES
            or tx.transaction_type.startswith("GROUP_")
            or tx.transaction_type.startswith("FUND_")
        ):
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Giao dịch này được đồng bộ từ Chi tiêu nhóm / Quỹ nhóm. Vui lòng hủy tại tab Chi tiêu nhóm hoặc dùng Trung tâm Dọn sổ.",
            )
        to_delete_map[tx.id] = tx
        if tx.transfer_group_id:
            transfer_group_ids.add(tx.transfer_group_id)

    # Atomic transfer pair deletion: deleting one leg also deletes its paired leg
    if transfer_group_ids:
        paired = list(
            db.execute(
                select(WalletTransaction).where(
                    WalletTransaction.owner_user_id == user_id,
                    WalletTransaction.transfer_group_id.in_(transfer_group_ids),
                )
            )
            .scalars()
            .all()
        )
        for p in paired:
            to_delete_map[p.id] = p

    return list(to_delete_map.values())


def delete_transaction(
    db: Session, user_id: uuid.UUID, transaction_id: uuid.UUID
) -> TransactionDeleteResponse:
    """
    Xóa một giao dịch cá nhân (nếu là chuyển ví sẽ tự động xóa nguyên tử cả 2 đầu TRANSFER_OUT & TRANSFER_IN).
    Số dư ví tự động tính lại chính xác ngay lập tức.
    """
    txs = _collect_deletable_transactions(db, user_id, [transaction_id])
    deleted_ids = [t.id for t in txs]
    for t in txs:
        db.delete(t)
    db.commit()

    msg = (
        "Đã xóa cặp giao dịch chuyển ví thành công"
        if len(deleted_ids) > 1
        else "Đã xóa giao dịch thành công"
    )
    return TransactionDeleteResponse(
        message=msg,
        deleted_count=len(deleted_ids),
        deleted_ids=deleted_ids,
    )


def bulk_delete_transactions(
    db: Session, user_id: uuid.UUID, data: TransactionBulkDeleteRequest
) -> TransactionDeleteResponse:
    """Xóa hàng loạt nhiều giao dịch cá nhân đã chọn."""
    txs = _collect_deletable_transactions(db, user_id, data.transaction_ids)
    deleted_ids = [t.id for t in txs]
    for t in txs:
        db.delete(t)
    db.commit()

    return TransactionDeleteResponse(
        message=f"Đã xóa {len(deleted_ids)} giao dịch thành công",
        deleted_count=len(deleted_ids),
        deleted_ids=deleted_ids,
    )


def get_transaction_splits(
    db: Session, user_id: uuid.UUID, transaction_id: uuid.UUID
) -> list[TransactionSplitResponse]:
    tx = db.execute(
        select(WalletTransaction)
        .options(selectinload(WalletTransaction.splits))
        .where(
            WalletTransaction.id == transaction_id,
            WalletTransaction.owner_user_id == user_id,
        )
    ).scalar_one_or_none()
    if not tx:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Không tìm thấy giao dịch",
        )
    return _serialize_splits(db, list(tx.splits))


def split_transaction(
    db: Session,
    user_id: uuid.UUID,
    transaction_id: uuid.UUID,
    data: TransactionSplitRequest,
) -> list[TransactionSplitResponse]:
    """
    Tách 1 hóa đơn EXPENSE thành nhiều mục nhỏ (theo Danh mục và/hoặc tạo khoản cho nợ 1-1).
    Bảo toàn tuyệt đối tổng số nguyên VND: sum(splits.amount) == parent_transaction.amount.
    """
    tx = db.execute(
        select(WalletTransaction)
        .options(selectinload(WalletTransaction.splits))
        .where(
            WalletTransaction.id == transaction_id,
            WalletTransaction.owner_user_id == user_id,
        )
        .with_for_update()
    ).scalar_one_or_none()

    if not tx:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Không tìm thấy giao dịch",
        )

    if tx.transaction_type != "EXPENSE":
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Chỉ có thể tách hóa đơn đối với giao dịch Chi tiêu (EXPENSE)",
        )

    if any(s.peer_debt_id is not None for s in tx.splits):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Giao dịch này đã được tách gắn với khoản nợ 1-1. Không thể tách đè để tránh trùng nợ.",
        )

    total_split = sum(item.amount for item in data.splits)
    if total_split != tx.amount:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Tổng các phần tách ({total_split:,} đ) phải khớp chính xác với số tiền hóa đơn gốc ({tx.amount:,} đ)",
        )

    # Clear previous non-debt splits if re-splitting categories
    for existing_split in list(tx.splits):
        db.delete(existing_split)
    db.flush()

    created_splits: list[WalletTransactionSplit] = []
    for item in data.splits:
        peer_debt_id = None
        chosen_category_id = item.category_id

        if item.create_peer_debt:
            debt = create_debt_inline(
                db=db,
                user_id=user_id,
                data=PeerDebtCreate(
                    debt_type="LENT",
                    amount=item.amount,
                    counterparty_name=item.counterparty_name,
                    counterparty_user_id=item.counterparty_user_id,
                    description=item.note or tx.description or "Mua hộ / Tách hóa đơn",
                    due_date=item.due_date,
                    wallet_id=tx.wallet_id,
                    sync_wallet=False,  # Tiền đã được trừ ở hóa đơn gốc
                    origin_transaction_id=tx.id,
                ),
            )
            peer_debt_id = debt.id
            chosen_category_id = None
        elif chosen_category_id is not None:
            validate_category_accessible(
                db, user_id, chosen_category_id, expected_kind="EXPENSE"
            )

        split_row = WalletTransactionSplit(
            parent_transaction_id=tx.id,
            category_id=chosen_category_id,
            amount=item.amount,
            note=item.note.strip() if item.note else None,
            peer_debt_id=peer_debt_id,
        )
        db.add(split_row)
        created_splits.append(split_row)

    db.commit()
    for s in created_splits:
        db.refresh(s)

    return _serialize_splits(db, created_splits)


def create_transfer(
    db: Session, user_id: uuid.UUID, data: TransferCreate
) -> tuple[TransactionResponse, TransactionResponse]:
    """
    Atomic transfer between two wallets belonging to the same user.
    Creates TRANSFER_OUT and TRANSFER_IN in a single database transaction.
    """
    if data.source_wallet_id == data.destination_wallet_id:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Ví nguồn và ví đích chuyển tiền phải khác nhau",
        )

    source_wallet = get_wallet_by_id(db, user_id, data.source_wallet_id)
    dest_wallet = get_wallet_by_id(db, user_id, data.destination_wallet_id)

    source_balance = calculate_wallet_balance(db, source_wallet)
    if source_balance < data.amount:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Số dư ví nguồn không đủ (Số dư hiện tại: {source_balance:,} VND, cần chuyển: {data.amount:,} VND)",
        )

    transfer_gid = uuid.uuid4()
    tx_date = data.transaction_date or datetime.now(timezone.utc)
    desc = (
        data.description.strip()
        if data.description
        else f"Chuyển tiền từ {source_wallet.name} sang {dest_wallet.name}"
    )

    tx_out = WalletTransaction(
        owner_user_id=user_id,
        wallet_id=source_wallet.id,
        transaction_type="TRANSFER_OUT",
        amount=data.amount,
        category_id=None,
        description=desc,
        transaction_date=tx_date,
        transfer_group_id=transfer_gid,
    )

    tx_in = WalletTransaction(
        owner_user_id=user_id,
        wallet_id=dest_wallet.id,
        transaction_type="TRANSFER_IN",
        amount=data.amount,
        category_id=None,
        description=desc,
        transaction_date=tx_date,
        transfer_group_id=transfer_gid,
    )

    db.add(tx_out)
    db.add(tx_in)
    db.commit()
    db.refresh(tx_out)
    db.refresh(tx_in)

    res_out = TransactionResponse(
        id=tx_out.id,
        wallet_id=tx_out.wallet_id,
        wallet_name=source_wallet.name,
        transaction_type=tx_out.transaction_type,
        amount=tx_out.amount,
        category_id=None,
        category_name=None,
        description=tx_out.description,
        transaction_date=tx_out.transaction_date,
        transfer_group_id=tx_out.transfer_group_id,
        splits=[],
        created_at=tx_out.created_at,
    )

    res_in = TransactionResponse(
        id=tx_in.id,
        wallet_id=tx_in.wallet_id,
        wallet_name=dest_wallet.name,
        transaction_type=tx_in.transaction_type,
        amount=tx_in.amount,
        category_id=None,
        category_name=None,
        description=tx_in.description,
        transaction_date=tx_in.transaction_date,
        transfer_group_id=tx_in.transfer_group_id,
        splits=[],
        created_at=tx_in.created_at,
    )

    return res_out, res_in


def list_transactions(
    db: Session,
    user_id: uuid.UUID,
    wallet_id: uuid.UUID | None = None,
    category_id: uuid.UUID | None = None,
    transaction_type: str | None = None,
    source_type: str | None = None,
    from_date: datetime | None = None,
    to_date: datetime | None = None,
    limit: int = 50,
    offset: int = 0,
) -> list[TransactionResponse]:
    query = (
        select(WalletTransaction, Wallet.name, Category.name)
        .options(selectinload(WalletTransaction.splits))
        .join(Wallet, WalletTransaction.wallet_id == Wallet.id)
        .outerjoin(Category, WalletTransaction.category_id == Category.id)
        .where(WalletTransaction.owner_user_id == user_id)
    )

    if wallet_id:
        query = query.where(WalletTransaction.wallet_id == wallet_id)
    if category_id:
        query = query.where(WalletTransaction.category_id == category_id)
    if transaction_type:
        query = query.where(WalletTransaction.transaction_type == transaction_type.upper())
    if source_type:
        if source_type.upper() == "PERSONAL":
            query = query.where(WalletTransaction.source_type.is_(None))
        elif source_type.upper() == "GROUP":
            query = query.where(
                WalletTransaction.source_type.in_(
                    ["GROUP_EXPENSE", "GROUP_SETTLEMENT", "GROUP_EXPENSE_REFUND"]
                )
            )
        else:
            query = query.where(WalletTransaction.source_type == source_type.upper())
    if from_date:
        query = query.where(WalletTransaction.transaction_date >= from_date)
    if to_date:
        query = query.where(WalletTransaction.transaction_date <= to_date)

    query = query.order_by(
        WalletTransaction.transaction_date.desc(), WalletTransaction.created_at.desc()
    )
    query = query.limit(limit).offset(offset)

    rows = db.execute(query).all()

    all_splits: list[WalletTransactionSplit] = []
    for tx, _, _ in rows:
        all_splits.extend(tx.splits)
    serialized_all = _serialize_splits(db, all_splits)
    splits_by_tx: dict[uuid.UUID, list[TransactionSplitResponse]] = {}
    for sp in serialized_all:
        splits_by_tx.setdefault(sp.parent_transaction_id, []).append(sp)

    return [
        TransactionResponse(
            id=tx.id,
            wallet_id=tx.wallet_id,
            wallet_name=w_name,
            transaction_type=tx.transaction_type,
            amount=tx.amount,
            category_id=tx.category_id,
            category_name=c_name,
            description=tx.description,
            transaction_date=tx.transaction_date,
            transfer_group_id=tx.transfer_group_id,
            source_type=tx.source_type,
            source_id=tx.source_id,
            splits=splits_by_tx.get(tx.id, []),
            created_at=tx.created_at,
        )
        for tx, w_name, c_name in rows
    ]


def get_financial_summary(
    db: Session,
    user_id: uuid.UUID,
    from_date: datetime | None = None,
    to_date: datetime | None = None,
) -> FinancialSummary:
    """
    Computes financial overview including Available Balance vs Estimated Net Worth:
    - Total Assets (Available Balance): sum of balances of all active wallets.
    - Total Receivables: sum of remaining_amount on active 1-1 debts where user is creditor.
    - Total Payables: sum of remaining_amount on active 1-1 debts where user is debtor.
    - Estimated Net Worth: Total Assets + Total Receivables - Total Payables.
    - Total Income: sum(INCOME) in range.
    - Total Net Expense: Personal Expense (excluding split-to-debt portions) + Group Net + Net Fund Contribution.
    """
    wallets_with_bal = get_user_wallets_with_balance(db, user_id)
    total_assets = sum(w.current_balance for w in wallets_with_bal)

    # 1-1 Peer Debts: Receivables & Payables
    total_receivables = int(
        db.execute(
            select(func.coalesce(func.sum(PeerDebt.remaining_amount), 0)).where(
                PeerDebt.creditor_user_id == user_id,
                PeerDebt.status.in_(["ACTIVE", "PARTIALLY_SETTLED"]),
            )
        ).scalar_one()
    )

    total_payables = int(
        db.execute(
            select(func.coalesce(func.sum(PeerDebt.remaining_amount), 0)).where(
                PeerDebt.debtor_user_id == user_id,
                PeerDebt.status.in_(["ACTIVE", "PARTIALLY_SETTLED"]),
            )
        ).scalar_one()
    )

    estimated_net_worth = total_assets + total_receivables - total_payables

    filters = [WalletTransaction.owner_user_id == user_id]
    if from_date:
        filters.append(WalletTransaction.transaction_date >= from_date)
    if to_date:
        filters.append(WalletTransaction.transaction_date <= to_date)

    # 1. Total Income (strictly INCOME type)
    total_income = int(
        db.execute(
            select(func.coalesce(func.sum(WalletTransaction.amount), 0)).where(
                *filters,
                WalletTransaction.transaction_type == "INCOME",
            )
        ).scalar_one()
    )

    # 2. Gross Personal Expense & Split-to-Debt exclusion
    gross_expense = int(
        db.execute(
            select(func.coalesce(func.sum(WalletTransaction.amount), 0)).where(
                *filters,
                WalletTransaction.transaction_type == "EXPENSE",
            )
        ).scalar_one()
    )

    split_debt_amount = int(
        db.execute(
            select(func.coalesce(func.sum(WalletTransactionSplit.amount), 0))
            .join(
                WalletTransaction,
                WalletTransactionSplit.parent_transaction_id == WalletTransaction.id,
            )
            .where(
                *filters,
                WalletTransaction.transaction_type == "EXPENSE",
                WalletTransactionSplit.peer_debt_id.is_not(None),
            )
        ).scalar_one()
    )

    # 3. Group settlements
    settlement_paid = int(
        db.execute(
            select(func.coalesce(func.sum(WalletTransaction.amount), 0)).where(
                *filters,
                WalletTransaction.transaction_type == "GROUP_SETTLEMENT_PAID",
            )
        ).scalar_one()
    )

    settlement_received = int(
        db.execute(
            select(func.coalesce(func.sum(WalletTransaction.amount), 0)).where(
                *filters,
                WalletTransaction.transaction_type == "GROUP_SETTLEMENT_RECEIVED",
            )
        ).scalar_one()
    )

    # 4. Group fund contributions
    fund_contributed = int(
        db.execute(
            select(func.coalesce(func.sum(WalletTransaction.amount), 0)).where(
                *filters,
                WalletTransaction.transaction_type == "FUND_CONTRIBUTION",
            )
        ).scalar_one()
    )

    fund_withdrawn = int(
        db.execute(
            select(func.coalesce(func.sum(WalletTransaction.amount), 0)).where(
                *filters,
                WalletTransaction.transaction_type == "FUND_WITHDRAWAL",
            )
        ).scalar_one()
    )

    net_fund_contribution = max(0, fund_contributed - fund_withdrawn)

    total_expense = max(
        0,
        gross_expense
        - split_debt_amount
        + settlement_paid
        - settlement_received
        + net_fund_contribution,
    )

    # 5. Expense breakdown by category (respecting transaction splits!)
    split_parent_ids_subq = (
        select(WalletTransactionSplit.parent_transaction_id)
        .join(
            WalletTransaction,
            WalletTransactionSplit.parent_transaction_id == WalletTransaction.id,
        )
        .where(*filters, WalletTransaction.transaction_type == "EXPENSE")
        .distinct()
    )

    category_name_expr = func.coalesce(
        Category.name,
        case(
            (WalletTransaction.source_type == "GROUP_EXPENSE", "Chi tiêu nhóm"),
            else_="Chi tiêu khác",
        ),
    )

    # Unsplit EXPENSE transactions
    unsplit_rows = db.execute(
        select(
            WalletTransaction.category_id,
            category_name_expr.label("cat_name"),
            func.sum(WalletTransaction.amount).label("cat_total"),
        )
        .outerjoin(Category, WalletTransaction.category_id == Category.id)
        .where(
            *filters,
            WalletTransaction.transaction_type == "EXPENSE",
            WalletTransaction.id.not_in(split_parent_ids_subq),
        )
        .group_by(
            WalletTransaction.category_id,
            Category.name,
            WalletTransaction.source_type,
        )
    ).all()

    # Non-debt portions of split EXPENSE transactions
    split_rows = db.execute(
        select(
            WalletTransactionSplit.category_id,
            func.coalesce(Category.name, "Chi tiêu khác").label("cat_name"),
            func.sum(WalletTransactionSplit.amount).label("cat_total"),
        )
        .join(
            WalletTransaction,
            WalletTransactionSplit.parent_transaction_id == WalletTransaction.id,
        )
        .outerjoin(Category, WalletTransactionSplit.category_id == Category.id)
        .where(
            *filters,
            WalletTransaction.transaction_type == "EXPENSE",
            WalletTransactionSplit.peer_debt_id.is_(None),
        )
        .group_by(WalletTransactionSplit.category_id, Category.name)
    ).all()

    breakdown_dict: dict = {}
    for cat_id, cat_name, cat_total in [*unsplit_rows, *split_rows]:
        if cat_id in breakdown_dict:
            breakdown_dict[cat_id]["total"] += int(cat_total)
        else:
            breakdown_dict[cat_id] = {
                "name": cat_name,
                "total": int(cat_total),
            }

    group_cat_id = DEFAULT_GROUP_CATEGORY_ID
    if group_cat_id in breakdown_dict:
        breakdown_dict[group_cat_id]["total"] = max(
            0,
            breakdown_dict[group_cat_id]["total"] + settlement_paid - settlement_received,
        )
    elif (settlement_paid - settlement_received) > 0:
        breakdown_dict[group_cat_id] = {
            "name": "Chi tiêu nhóm",
            "total": settlement_paid - settlement_received,
        }

    if net_fund_contribution > 0:
        fund_cat_id = uuid.UUID("00000000-0000-0000-0000-000000001109")
        breakdown_dict[fund_cat_id] = {
            "name": "Đóng góp quỹ nhóm",
            "total": net_fund_contribution,
        }

    breakdown = []
    for cat_id, item in breakdown_dict.items():
        if item["total"] > 0:
            pct = (item["total"] / total_expense * 100) if total_expense > 0 else 0.0
            breakdown.append(
                CategoryExpenseBreakdown(
                    category_id=cat_id,
                    category_name=item["name"],
                    total_amount=item["total"],
                    percentage=round(pct, 1),
                )
            )

    breakdown.sort(key=lambda x: x.total_amount, reverse=True)

    # 6. Income breakdown by category
    income_breakdown_rows = db.execute(
        select(
            WalletTransaction.category_id,
            func.coalesce(Category.name, "Thu nhập khác"),
            func.sum(WalletTransaction.amount).label("cat_total"),
        )
        .outerjoin(Category, WalletTransaction.category_id == Category.id)
        .where(
            *filters,
            WalletTransaction.transaction_type == "INCOME",
        )
        .group_by(WalletTransaction.category_id, Category.name)
        .order_by(func.sum(WalletTransaction.amount).desc())
    ).all()

    income_breakdown = []
    for cat_id, cat_name, cat_total in income_breakdown_rows:
        tot = int(cat_total)
        if tot > 0:
            pct = (tot / total_income * 100) if total_income > 0 else 0.0
            income_breakdown.append(
                CategoryExpenseBreakdown(
                    category_id=cat_id,
                    category_name=cat_name,
                    total_amount=tot,
                    percentage=round(pct, 1),
                )
            )

    return FinancialSummary(
        total_assets=total_assets,
        total_receivables=total_receivables,
        total_payables=total_payables,
        estimated_net_worth=estimated_net_worth,
        total_income=total_income,
        total_expense=total_expense,
        net_cash_flow=total_income - total_expense,
        wallets=wallets_with_bal,
        expense_breakdown=breakdown,
        income_breakdown=income_breakdown,
    )
