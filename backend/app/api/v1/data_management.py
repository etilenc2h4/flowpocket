from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from app.db.session import get_db
from app.models.user import User
from app.api.deps import get_current_active_user
from app.core.csrf import verify_csrf
from app.schemas.data_management import (
    DataCleanupOptions,
    DataCleanupExecuteRequest,
    DataCleanupPreviewResponse,
    DataCleanupExecuteResponse,
)
from app.services.data_management_service import (
    preview_cleanup,
    execute_cleanup,
)

router = APIRouter(prefix="/data-management", tags=["Data Cleanup & Reset"])


@router.post(
    "/preview",
    response_model=DataCleanupPreviewResponse,
    dependencies=[Depends(verify_csrf)],
)
def preview_data_cleanup(
    options: DataCleanupOptions,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_active_user),
):
    """Xem trước số lượng bản ghi sẽ bị xóa / đặt lại trước khi thực thi"""
    return preview_cleanup(db, current_user.id, options)


@router.post(
    "/cleanup",
    response_model=DataCleanupExecuteResponse,
    dependencies=[Depends(verify_csrf)],
)
def run_data_cleanup(
    req: DataCleanupExecuteRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_active_user),
):
    """Thực thi dọn dẹp / đặt lại sổ ghi chú theo từng hạng mục và phạm vi thời gian đã chọn"""
    return execute_cleanup(db, current_user.id, req)
