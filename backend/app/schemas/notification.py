import uuid
from datetime import datetime
from typing import Any
from pydantic import BaseModel, Field, ConfigDict


class NotificationResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    recipient_user_id: uuid.UUID
    sender_user_id: uuid.UUID | None = None
    sender_name: str | None = None
    notification_type: str
    title: str
    body: str
    link_url: str | None = None
    is_read: bool
    created_at: datetime


class NotificationListResponse(BaseModel):
    items: list[NotificationResponse] = []
    unread_count: int = 0
    total: int = 0


class PushSubscriptionRequest(BaseModel):
    endpoint: str = Field(min_length=10, max_length=2000)
    keys: dict[str, str]
    expirationTime: Any = None


class VapidKeyResponse(BaseModel):
    public_key: str | None = None
    enabled: bool = False
