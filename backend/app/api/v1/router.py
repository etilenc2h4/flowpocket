from fastapi import APIRouter
from app.api.v1.auth import router as auth_router
from app.api.v1.wallets import router as wallets_router
from app.api.v1.categories import router as categories_router
from app.api.v1.transactions import router as transactions_router
from app.api.v1.groups import router as groups_router
from app.api.v1.group_finance import router as group_finance_router
from app.api.v1.qr_payments import router as qr_payments_router
from app.api.v1.profiles import router as profiles_router
from app.api.v1.debts import router as debts_router
from app.api.v1.notifications import router as notifications_router
from app.api.v1.data_management import router as data_management_router

api_v1_router = APIRouter(prefix="/api/v1")

# Mount sub-routers
api_v1_router.include_router(auth_router)
api_v1_router.include_router(wallets_router)
api_v1_router.include_router(categories_router)
api_v1_router.include_router(transactions_router)
api_v1_router.include_router(groups_router)
api_v1_router.include_router(group_finance_router, prefix="/groups", tags=["Group Finance"])
api_v1_router.include_router(qr_payments_router)
api_v1_router.include_router(profiles_router)
api_v1_router.include_router(debts_router)
api_v1_router.include_router(notifications_router)
api_v1_router.include_router(data_management_router)
