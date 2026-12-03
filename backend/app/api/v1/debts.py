import uuid
from fastapi import APIRouter, Depends, Query, status
from sqlalchemy.orm import Session

from app.db.session import get_db
from app.models.user import User
from app.api.deps import get_current_active_user
from app.core.csrf import verify_csrf
from app.schemas.peer_debt import (
    PeerDebtCreate,
    PeerDebtUpdate,
    PeerDebtApproveRequest,
    PeerDebtSettleRequest,
    ConfirmPeerDebtSettlementRequest,
    PeerDebtResponse,
    PeerDebtSummaryResponse,
    RemindDebtResponse,
    PublicPeerDebtResponse,
)
from app.services.peer_debts import (
    create_debt,
    list_debts,
    get_debt_detail,
    update_debt,
    cancel_debt,
    delete_debt_permanently,
    approve_debt,
    reject_debt,
    settle_debt,
    confirm_debt_settlement,
    reject_debt_settlement,
    remind_debt,
    get_public_debt,
)

router = APIRouter(tags=["Peer Debts (1-1 Ledger)"])


@router.get("/debts", response_model=PeerDebtSummaryResponse)
def get_debts(
    perspective: str | None = Query(
        None, description="Lọc góc nhìn: RECEIVABLE (Cần đòi) hoặc PAYABLE (Cần trả)"
    ),
    status_filter: str | None = Query(
        None,
        alias="status",
        description="Lọc trạng thái: OPEN, PENDING_APPROVAL, ACTIVE, PARTIALLY_SETTLED, SETTLED, CANCELLED",
    ),
    search: str | None = Query(None, max_length=100, description="Tìm theo tên đối tác hoặc ghi chú"),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_active_user),
):
    """Lấy danh sách và tổng quan Sổ ghi nợ 1-1 (Cần đòi / Cần trả)"""
    return list_debts(
        db=db,
        user_id=current_user.id,
        perspective=perspective,
        status_filter=status_filter,
        search=search,
    )


@router.post(
    "/debts",
    response_model=PeerDebtResponse,
    status_code=status.HTTP_201_CREATED,
    dependencies=[Depends(verify_csrf)],
)
def create_peer_debt(
    data: PeerDebtCreate,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_active_user),
):
    """Tạo nhanh khoản ghi nợ 1-1 (thủ công với người ngoài hoặc P2P hai chiều với bạn bè FlowPocket)"""
    return create_debt(db, current_user.id, data)


@router.get("/debts/{debt_id}", response_model=PeerDebtResponse)
def get_peer_debt(
    debt_id: uuid.UUID,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_active_user),
):
    """Xem chi tiết một khoản nợ 1-1 kèm lịch sử thanh toán và mã VietQR"""
    return get_debt_detail(db, current_user.id, debt_id)


@router.patch(
    "/debts/{debt_id}",
    response_model=PeerDebtResponse,
    dependencies=[Depends(verify_csrf)],
)
def patch_peer_debt(
    debt_id: uuid.UUID,
    data: PeerDebtUpdate,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_active_user),
):
    """Cập nhật ghi chú, hạn trả hoặc số điện thoại đối tác của khoản nợ"""
    return update_debt(db, current_user.id, debt_id, data)


@router.post(
    "/debts/{debt_id}/cancel",
    response_model=PeerDebtResponse,
    dependencies=[Depends(verify_csrf)],
)
def cancel_peer_debt(
    debt_id: uuid.UUID,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_active_user),
):
    """Hủy khoản nợ chưa phát sinh thanh toán"""
    return cancel_debt(db, current_user.id, debt_id)


@router.delete(
    "/debts/{debt_id}",
    dependencies=[Depends(verify_csrf)],
)
def delete_peer_debt(
    debt_id: uuid.UUID,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_active_user),
):
    """Xóa hẳn khoản nợ thủ công (hoặc nợ P2P đã hủy) khỏi sổ"""
    return delete_debt_permanently(db, current_user.id, debt_id)


@router.post(
    "/debts/{debt_id}/approve",
    response_model=PeerDebtResponse,
    dependencies=[Depends(verify_csrf)],
)
def approve_peer_debt(
    debt_id: uuid.UUID,
    data: PeerDebtApproveRequest | None = None,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_active_user),
):
    """Đối tác P2P xác nhận đồng ý khoản nợ để kích hoạt đồng bộ hai chiều"""
    return approve_debt(db, current_user.id, debt_id, data)


@router.post(
    "/debts/{debt_id}/reject",
    response_model=PeerDebtResponse,
    dependencies=[Depends(verify_csrf)],
)
def reject_peer_debt(
    debt_id: uuid.UUID,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_active_user),
):
    """Đối tác P2P từ chối khoản nợ đang chờ xác nhận"""
    return reject_debt(db, current_user.id, debt_id)


@router.post(
    "/debts/{debt_id}/settle",
    response_model=PeerDebtResponse,
    dependencies=[Depends(verify_csrf)],
)
def settle_peer_debt(
    debt_id: uuid.UUID,
    data: PeerDebtSettleRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_active_user),
):
    """Ghi nhận thanh toán một phần hoặc toàn bộ khoản nợ (trả góp hoặc gạch nợ ngay)"""
    return settle_debt(db, current_user.id, debt_id, data)


@router.post(
    "/debts/{debt_id}/settlements/{settlement_id}/confirm",
    response_model=PeerDebtResponse,
    dependencies=[Depends(verify_csrf)],
)
def confirm_peer_debt_settlement(
    debt_id: uuid.UUID,
    settlement_id: uuid.UUID,
    data: ConfirmPeerDebtSettlementRequest | None = None,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_active_user),
):
    """Chủ nợ xác nhận đã nhận tiền thanh toán từ con nợ P2P"""
    return confirm_debt_settlement(db, current_user.id, debt_id, settlement_id, data)


@router.post(
    "/debts/{debt_id}/settlements/{settlement_id}/reject",
    response_model=PeerDebtResponse,
    dependencies=[Depends(verify_csrf)],
)
def reject_peer_debt_settlement(
    debt_id: uuid.UUID,
    settlement_id: uuid.UUID,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_active_user),
):
    """Chủ nợ từ chối yêu cầu báo đã trả của con nợ P2P"""
    return reject_debt_settlement(db, current_user.id, debt_id, settlement_id)


@router.post(
    "/debts/{debt_id}/remind",
    response_model=RemindDebtResponse,
    dependencies=[Depends(verify_csrf)],
)
def remind_peer_debt(
    debt_id: uuid.UUID,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_active_user),
):
    """Gửi thông báo nhắc nợ lịch sự (giới hạn 1 lần / 24 giờ) kèm link thiệp VietQR"""
    return remind_debt(db, current_user.id, debt_id)


@router.get("/public/debts/{share_token}", response_model=PublicPeerDebtResponse)
def get_public_peer_debt(
    share_token: str,
    db: Session = Depends(get_db),
):
    """Xem thiệp tóm tắt khoản nợ và mã VietQR công khai (không cần cài app hay đăng nhập)"""
    return get_public_debt(db, share_token)
