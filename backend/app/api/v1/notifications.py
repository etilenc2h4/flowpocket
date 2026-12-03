import uuid
from fastapi import APIRouter, Depends, Query
from sqlalchemy.orm import Session

from app.db.session import get_db
from app.models.user import User
from app.api.deps import get_current_active_user
from app.core.csrf import verify_csrf
from app.schemas.notification import (
    NotificationResponse,
    NotificationListResponse,
    PushSubscriptionRequest,
    VapidKeyResponse,
)
from app.services.notification_service import (
    get_vapid_info,
    list_notifications,
    mark_notification_read,
    mark_all_notifications_read,
    save_push_subscription,
    remove_push_subscription,
)

router = APIRouter(prefix="/notifications", tags=["Notifications & Web Push"])


@router.get("", response_model=NotificationListResponse)
def get_notifications(
    unread_only: bool = Query(False, description="Chỉ lấy thông báo chưa đọc"),
    limit: int = Query(50, ge=1, le=100),
    offset: int = Query(0, ge=0),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_active_user),
):
    """Lấy danh sách thông báo trong ứng dụng và số lượng chưa đọc"""
    return list_notifications(
        db=db,
        user_id=current_user.id,
        unread_only=unread_only,
        limit=limit,
        offset=offset,
    )


@router.post(
    "/{notification_id}/read",
    response_model=NotificationResponse,
    dependencies=[Depends(verify_csrf)],
)
def read_notification(
    notification_id: uuid.UUID,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_active_user),
):
    """Đánh dấu một thông báo là đã đọc"""
    return mark_notification_read(db, current_user.id, notification_id)


@router.post(
    "/read-all",
    dependencies=[Depends(verify_csrf)],
)
def read_all_notifications(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_active_user),
):
    """Đánh dấu toàn bộ thông báo của người dùng là đã đọc"""
    updated = mark_all_notifications_read(db, current_user.id)
    return {"message": "Đã đánh dấu tất cả thông báo là đã đọc", "updated_count": updated}


@router.get("/vapid-public-key", response_model=VapidKeyResponse)
def get_vapid_public_key(
    current_user: User = Depends(get_current_active_user),
):
    """Lấy VAPID Public Key để trình duyệt đăng ký nhận Web Push Notification"""
    return get_vapid_info()


@router.post(
    "/push-subscription",
    dependencies=[Depends(verify_csrf)],
)
def subscribe_push(
    data: PushSubscriptionRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_active_user),
):
    """Lưu thông tin Web Push Subscription cho thiết bị hiện tại"""
    return save_push_subscription(db, current_user, data)


@router.delete(
    "/push-subscription",
    dependencies=[Depends(verify_csrf)],
)
def unsubscribe_push(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_active_user),
):
    """Hủy đăng ký nhận Web Push Notification"""
    return remove_push_subscription(db, current_user)
