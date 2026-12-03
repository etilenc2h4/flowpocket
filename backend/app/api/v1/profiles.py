from fastapi import APIRouter, Depends, Query
from sqlalchemy.orm import Session

from app.db.session import get_db
from app.models.user import User
from app.api.deps import get_current_active_user
from app.schemas.profile import (
    UserSearchItem,
    PublicUserProfileResponse,
    PublicQRGenerateRequest,
    PublicQRGenerateResponse,
)
from app.services.profile_service import (
    search_users,
    get_public_user_profile,
    generate_public_user_qr,
)

router = APIRouter(tags=["Profiles & Directory"])


@router.get("/users/search", response_model=list[UserSearchItem])
def search_flowpocket_users(
    q: str = Query(..., min_length=2, max_length=100, description="Tìm theo @username, email hoặc tên hiển thị"),
    limit: int = Query(10, ge=1, le=20),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_active_user),
):
    """Tìm kiếm bạn bè trên FlowPocket theo username hoặc email để tạo nợ P2P hai chiều"""
    return search_users(db, current_user.id, q, limit=limit)


@router.get("/public/users/{username}", response_model=PublicUserProfileResponse)
def get_public_profile(
    username: str,
    db: Session = Depends(get_db),
):
    """Trang hồ sơ nhận tiền công khai (/u/@username) — không yêu cầu đăng nhập"""
    return get_public_user_profile(db, username)


@router.post("/public/users/{username}/qr", response_model=PublicQRGenerateResponse)
def create_public_profile_qr(
    username: str,
    req: PublicQRGenerateRequest,
    db: Session = Depends(get_db),
):
    """Sinh mã VietQR động với số tiền & nội dung tùy chọn cho hồ sơ công khai"""
    return generate_public_user_qr(db, username, req)
