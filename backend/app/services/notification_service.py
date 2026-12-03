import json
import logging
import uuid
from sqlalchemy.orm import Session
from sqlalchemy import select, func, update
from fastapi import HTTPException, status

from app.core.config import settings
from app.models.notification import Notification
from app.models.user import User
from app.schemas.notification import (
    NotificationResponse,
    NotificationListResponse,
    PushSubscriptionRequest,
    VapidKeyResponse,
)

logger = logging.getLogger(__name__)


def get_vapid_info() -> VapidKeyResponse:
    pub = (settings.VAPID_PUBLIC_KEY or "").strip()
    priv = (settings.VAPID_PRIVATE_KEY or "").strip()
    enabled = bool(pub and priv)
    return VapidKeyResponse(public_key=pub if enabled else None, enabled=enabled)


def send_web_push(
    db: Session,
    recipient: User,
    title: str,
    body: str,
    link_url: str | None = None,
) -> bool:
    """
    Gửi Web Push Notification tới thiết bị của người nhận nếu đã đăng ký push_subscription
    và hệ thống đã cấu hình VAPID keys + pywebpush. Luôn fail-safe để không gián đoạn luồng chính.
    """
    if not recipient.push_subscription:
        return False

    pub = (settings.VAPID_PUBLIC_KEY or "").strip()
    priv = (settings.VAPID_PRIVATE_KEY or "").strip()
    if not pub or not priv:
        logger.debug("Web Push skipped: VAPID keys are not configured")
        return False

    try:
        from pywebpush import webpush, WebPushException  # type: ignore
    except ImportError:
        logger.debug("Web Push skipped: pywebpush is not installed")
        return False

    payload = json.dumps(
        {
            "title": title,
            "body": body,
            "url": link_url or "/",
            "icon": "/icon-192.png",
            "badge": "/icon-192.png",
        },
        ensure_ascii=False,
    )

    try:
        webpush(
            subscription_info=recipient.push_subscription,
            data=payload,
            vapid_private_key=priv,
            vapid_claims={"sub": settings.VAPID_SUBJECT},
            ttl=86400,
        )
        return True
    except WebPushException as exc:
        resp_status = getattr(getattr(exc, "response", None), "status_code", None)
        if resp_status in (404, 410):
            recipient.push_subscription = None
            db.flush()
        logger.warning("Web Push failed for user %s: %s", recipient.id, exc)
        return False
    except Exception as exc:
        logger.warning("Unexpected Web Push error for user %s: %s", recipient.id, exc)
        return False


def create_notification(
    db: Session,
    recipient_user_id: uuid.UUID,
    notification_type: str,
    title: str,
    body: str,
    link_url: str | None = None,
    sender_user_id: uuid.UUID | None = None,
    send_push: bool = True,
    commit: bool = False,
) -> tuple[Notification, bool]:
    notif = Notification(
        recipient_user_id=recipient_user_id,
        sender_user_id=sender_user_id,
        notification_type=notification_type,
        title=title[:200],
        body=body,
        link_url=link_url[:255] if link_url else None,
        is_read=False,
    )
    db.add(notif)
    db.flush()

    pushed = False
    if send_push:
        recipient = db.get(User, recipient_user_id)
        if recipient:
            pushed = send_web_push(db, recipient, title, body, link_url)

    if commit:
        db.commit()
        db.refresh(notif)

    return notif, pushed


def list_notifications(
    db: Session,
    user_id: uuid.UUID,
    unread_only: bool = False,
    limit: int = 50,
    offset: int = 0,
) -> NotificationListResponse:
    base_filter = [Notification.recipient_user_id == user_id]
    if unread_only:
        base_filter.append(Notification.is_read.is_(False))

    rows = db.execute(
        select(Notification, User.display_name)
        .outerjoin(User, Notification.sender_user_id == User.id)
        .where(*base_filter)
        .order_by(Notification.created_at.desc())
        .limit(limit)
        .offset(offset)
    ).all()

    unread_count = db.execute(
        select(func.count(Notification.id)).where(
            Notification.recipient_user_id == user_id,
            Notification.is_read.is_(False),
        )
    ).scalar_one()

    total_count = db.execute(
        select(func.count(Notification.id)).where(
            Notification.recipient_user_id == user_id,
        )
    ).scalar_one()

    items = [
        NotificationResponse(
            id=n.id,
            recipient_user_id=n.recipient_user_id,
            sender_user_id=n.sender_user_id,
            sender_name=sender_name,
            notification_type=n.notification_type,
            title=n.title,
            body=n.body,
            link_url=n.link_url,
            is_read=n.is_read,
            created_at=n.created_at,
        )
        for n, sender_name in rows
    ]

    return NotificationListResponse(
        items=items,
        unread_count=int(unread_count),
        total=int(total_count),
    )


def mark_notification_read(
    db: Session, user_id: uuid.UUID, notification_id: uuid.UUID
) -> NotificationResponse:
    notif = db.execute(
        select(Notification).where(
            Notification.id == notification_id,
            Notification.recipient_user_id == user_id,
        )
    ).scalar_one_or_none()

    if not notif:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Thông báo không tồn tại",
        )

    if not notif.is_read:
        notif.is_read = True
        db.commit()
        db.refresh(notif)

    sender = db.get(User, notif.sender_user_id) if notif.sender_user_id else None
    return NotificationResponse(
        id=notif.id,
        recipient_user_id=notif.recipient_user_id,
        sender_user_id=notif.sender_user_id,
        sender_name=sender.display_name if sender else None,
        notification_type=notif.notification_type,
        title=notif.title,
        body=notif.body,
        link_url=notif.link_url,
        is_read=notif.is_read,
        created_at=notif.created_at,
    )


def mark_all_notifications_read(db: Session, user_id: uuid.UUID) -> int:
    result = db.execute(
        update(Notification)
        .where(
            Notification.recipient_user_id == user_id,
            Notification.is_read.is_(False),
        )
        .values(is_read=True)
    )
    db.commit()
    return result.rowcount or 0


def save_push_subscription(
    db: Session, user: User, data: PushSubscriptionRequest
) -> dict:
    if not data.keys.get("p256dh") or not data.keys.get("auth"):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Dữ liệu đăng ký Web Push thiếu khóa mã hóa p256dh hoặc auth",
        )

    user.push_subscription = {
        "endpoint": data.endpoint,
        "keys": {
            "p256dh": data.keys["p256dh"],
            "auth": data.keys["auth"],
        },
        "expirationTime": data.expirationTime,
    }
    db.commit()
    db.refresh(user)
    return {"message": "Đã bật nhận thông báo đẩy trên thiết bị này", "subscribed": True}


def remove_push_subscription(db: Session, user: User) -> dict:
    user.push_subscription = None
    db.commit()
    return {"message": "Đã tắt thông báo đẩy trên thiết bị này", "subscribed": False}
