import uuid
from sqlalchemy.orm import Session
from sqlalchemy import select, or_, update
from fastapi import HTTPException, status

from app.models.category import Category
from app.models.transaction import WalletTransaction
from app.models.transaction_split import WalletTransactionSplit
from app.schemas.category import (
    CategoryCreate,
    CategoryUpdate,
    CategoryResponse,
    CategoryDeleteResponse,
)

DEFAULT_EXPENSE_OTHER_ID = uuid.UUID("11111111-1111-1111-1111-111111111107")
DEFAULT_INCOME_OTHER_ID = uuid.UUID("11111111-1111-1111-1111-111111111204")


def list_categories(
    db: Session, user_id: uuid.UUID, kind: str | None = None
) -> list[CategoryResponse]:
    query = select(Category).where(
        or_(
            Category.owner_user_id.is_(None),  # System category
            Category.owner_user_id == user_id,  # User custom category
        ),
        Category.is_archived.is_(False),
    )

    if kind:
        query = query.where(Category.kind == kind.upper())

    query = query.order_by(
        Category.owner_user_id.is_(None).desc(),  # System categories first
        Category.name.asc(),
    )

    categories = db.execute(query).scalars().all()
    return [
        CategoryResponse(
            id=cat.id,
            owner_user_id=cat.owner_user_id,
            name=cat.name,
            kind=cat.kind,
            icon_key=cat.icon_key,
            is_archived=cat.is_archived,
            is_system=cat.owner_user_id is None,
        )
        for cat in categories
    ]


def create_custom_category(
    db: Session, user_id: uuid.UUID, data: CategoryCreate
) -> Category:
    kind_upper = data.kind.upper()
    if kind_upper not in ("INCOME", "EXPENSE"):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Loại danh mục (kind) chỉ có thể là INCOME hoặc EXPENSE",
        )

    clean_name = data.name.strip()
    if not clean_name:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Tên danh mục không được để trống",
        )

    category = Category(
        owner_user_id=user_id,
        name=clean_name,
        kind=kind_upper,
        icon_key=data.icon_key,
        is_archived=False,
    )
    db.add(category)
    db.commit()
    db.refresh(category)
    return category


def update_custom_category(
    db: Session, user_id: uuid.UUID, category_id: uuid.UUID, data: CategoryUpdate
) -> Category:
    cat = db.execute(
        select(Category).where(
            Category.id == category_id,
            Category.is_archived.is_(False),
        )
    ).scalar_one_or_none()

    if not cat:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Danh mục không tồn tại",
        )

    if cat.owner_user_id is None:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Không thể chỉnh sửa danh mục mặc định của hệ thống",
        )

    if cat.owner_user_id != user_id:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Danh mục không tồn tại hoặc bạn không có quyền chỉnh sửa",
        )

    if data.name is not None:
        clean_name = data.name.strip()
        if not clean_name:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Tên danh mục không được để trống",
            )
        cat.name = clean_name

    if data.icon_key is not None:
        cat.icon_key = data.icon_key.strip() or None

    db.commit()
    db.refresh(cat)
    return cat


def delete_custom_category_safe(
    db: Session, user_id: uuid.UUID, category_id: uuid.UUID
) -> CategoryDeleteResponse:
    """
    Xóa danh mục tự do an toàn:
    Tất cả giao dịch & phần tách cũ thuộc danh mục này được chuyển tự động về
    'Chi tiêu khác' (EXPENSE) hoặc 'Thu nhập khác' (INCOME) để không mất tiền hay lệch báo cáo.
    """
    cat = db.execute(
        select(Category).where(
            Category.id == category_id,
            Category.is_archived.is_(False),
        )
    ).scalar_one_or_none()

    if not cat:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Danh mục không tồn tại",
        )

    if cat.owner_user_id is None:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Không thể xóa danh mục mặc định của hệ thống",
        )

    if cat.owner_user_id != user_id:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Danh mục không tồn tại hoặc bạn không có quyền xóa",
        )

    fallback_id = (
        DEFAULT_EXPENSE_OTHER_ID if cat.kind == "EXPENSE" else DEFAULT_INCOME_OTHER_ID
    )
    fallback_cat = db.get(Category, fallback_id)
    target_fallback_id = fallback_cat.id if fallback_cat else None
    fallback_name = (
        fallback_cat.name
        if fallback_cat
        else ("Chi tiêu khác" if cat.kind == "EXPENSE" else "Thu nhập khác")
    )

    tx_result = db.execute(
        update(WalletTransaction)
        .where(
            WalletTransaction.owner_user_id == user_id,
            WalletTransaction.category_id == category_id,
        )
        .values(category_id=target_fallback_id)
    )

    db.execute(
        update(WalletTransactionSplit)
        .where(WalletTransactionSplit.category_id == category_id)
        .values(category_id=target_fallback_id)
    )

    db.delete(cat)
    db.commit()

    return CategoryDeleteResponse(
        message=f"Đã xóa danh mục và chuyển các giao dịch cũ về '{fallback_name}'",
        reassigned_transactions=tx_result.rowcount or 0,
        fallback_category_name=fallback_name,
    )


def validate_category_accessible(
    db: Session, user_id: uuid.UUID, category_id: uuid.UUID, expected_kind: str | None = None
) -> Category:
    cat = db.execute(
        select(Category).where(
            Category.id == category_id,
            Category.is_archived.is_(False),
            or_(
                Category.owner_user_id.is_(None),
                Category.owner_user_id == user_id,
            ),
        )
    ).scalar_one_or_none()

    if not cat:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Danh mục không tồn tại hoặc bạn không có quyền sử dụng",
        )

    if expected_kind and cat.kind != expected_kind.upper():
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Danh mục '{cat.name}' là danh mục {cat.kind}, không phù hợp cho giao dịch {expected_kind}",
        )

    return cat
