import uuid
from datetime import datetime
from typing import Literal
from pydantic import BaseModel, Field


class DataCleanupOptions(BaseModel):
    clear_transactions: bool = Field(
        default=False,
        description="Xóa giao dịch thu/chi/chuyển ví theo phạm vi thời gian đã chọn",
    )
    transaction_scope: Literal["THIS_MONTH", "LAST_MONTH", "CUSTOM_RANGE", "ALL_TIME"] = Field(
        default="THIS_MONTH",
        description="Phạm vi thời gian xóa giao dịch",
    )
    from_date: datetime | None = Field(
        default=None,
        description="Ngày bắt đầu (bắt buộc khi chọn CUSTOM_RANGE)",
    )
    to_date: datetime | None = Field(
        default=None,
        description="Ngày kết thúc (bắt buộc khi chọn CUSTOM_RANGE)",
    )
    timezone_offset_minutes: int = Field(
        default=420,
        ge=-720,
        le=840,
        description="Múi giờ tính ranh giới tháng (mặc định +420 phút = UTC+7 Việt Nam)",
    )
    wallet_ids: list[uuid.UUID] | None = Field(
        default=None,
        description="Danh sách ví áp dụng (bỏ trống = áp dụng cho tất cả các ví)",
    )
    include_group_synced_transactions: bool = Field(
        default=False,
        description="Có xóa luôn các dòng giao dịch đồng bộ từ Chi tiêu nhóm / Quỹ nhóm hay không",
    )
    reset_wallet_balances: bool = Field(
        default=False,
        description="Đặt lại số dư các ví đã chọn về 0 đ",
    )
    delete_wallets: bool = Field(
        default=False,
        description="Xóa cấu hình các ví đã chọn (tự cấp lại 1 ví Tiền mặt 0 đ nếu xóa hết)",
    )
    clear_qr_history: bool = Field(
        default=False,
        description="Xóa lịch sử yêu cầu QR nhận/chi, đối soát chênh lệch và tài khoản nhận QR rời",
    )
    clear_manual_debts: bool = Field(
        default=False,
        description="Xóa các khoản nợ 1-1 thủ công (giữ nguyên các khoản nợ P2P hai chiều đang hoạt động)",
    )
    clear_custom_categories: bool = Field(
        default=False,
        description="Xóa các danh mục cá nhân tự tạo (chuyển an toàn giao dịch còn lại về Khác)",
    )
    clear_notifications: bool = Field(
        default=False,
        description="Xóa toàn bộ lịch sử thông báo",
    )


class DataCleanupExecuteRequest(DataCleanupOptions):
    confirm: bool = Field(
        default=False,
        description="Phải đặt confirm=true để xác nhận thực thi xóa dữ liệu",
    )


class DataCleanupPreviewResponse(BaseModel):
    transactions_affected: int = 0
    wallets_balance_reset: int = 0
    wallets_deleted: int = 0
    qr_records_affected: int = 0
    manual_debts_affected: int = 0
    custom_categories_affected: int = 0
    notifications_affected: int = 0
    total_items_affected: int = 0
    scope_label: str = ""


class DataCleanupExecuteResponse(DataCleanupPreviewResponse):
    message: str
    auto_provisioned_wallet: bool = False
