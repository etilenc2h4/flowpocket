import uuid
from datetime import datetime, date
from sqlalchemy import (
    String,
    BigInteger,
    Date,
    DateTime,
    Text,
    ForeignKey,
    CheckConstraint,
    Index,
)
from sqlalchemy.dialects.postgresql import UUID
from sqlalchemy.orm import Mapped, mapped_column, relationship
from sqlalchemy.sql import func
from app.db.session import Base


class PeerDebt(Base):
    __tablename__ = "peer_debts"

    id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        primary_key=True,
        default=uuid.uuid4,
    )
    creator_user_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("app_users.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    creditor_user_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("app_users.id", ondelete="SET NULL"),
        nullable=True,
        index=True,
    )
    debtor_user_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("app_users.id", ondelete="SET NULL"),
        nullable=True,
        index=True,
    )
    origin_transaction_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("wallet_transactions.id", ondelete="SET NULL"),
        nullable=True,
        index=True,
    )
    counterparty_name: Mapped[str] = mapped_column(
        String(100),
        nullable=False,
    )
    counterparty_phone: Mapped[str | None] = mapped_column(
        String(20),
        nullable=True,
    )
    amount: Mapped[int] = mapped_column(
        BigInteger,
        nullable=False,
    )
    remaining_amount: Mapped[int] = mapped_column(
        BigInteger,
        nullable=False,
    )
    # Creator perspective: LENT (Tôi cho vay) | BORROWED (Tôi đi vay)
    debt_type: Mapped[str] = mapped_column(
        String(20),
        nullable=False,
    )
    # PENDING_APPROVAL | ACTIVE | PARTIALLY_SETTLED | SETTLED | CANCELLED
    status: Mapped[str] = mapped_column(
        String(30),
        default="ACTIVE",
        nullable=False,
    )
    description: Mapped[str | None] = mapped_column(
        Text,
        nullable=True,
    )
    due_date: Mapped[date | None] = mapped_column(
        Date,
        nullable=True,
    )
    wallet_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("wallets.id", ondelete="SET NULL"),
        nullable=True,
    )
    counterparty_wallet_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("wallets.id", ondelete="SET NULL"),
        nullable=True,
    )
    share_token: Mapped[str] = mapped_column(
        String(64),
        unique=True,
        nullable=False,
        index=True,
    )
    last_reminded_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True),
        nullable=True,
    )
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        server_default=func.now(),
        nullable=False,
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        server_default=func.now(),
        onupdate=func.now(),
        nullable=False,
    )

    settlements: Mapped[list["PeerDebtSettlement"]] = relationship(
        "PeerDebtSettlement",
        back_populates="debt",
        cascade="all, delete-orphan",
        order_by="PeerDebtSettlement.created_at.desc()",
    )

    __table_args__ = (
        CheckConstraint("amount > 0", name="chk_peer_debt_amount_positive"),
        CheckConstraint(
            "remaining_amount >= 0 AND remaining_amount <= amount",
            name="chk_peer_debt_remaining_valid",
        ),
        Index("idx_peer_debts_creditor_status", "creditor_user_id", "status"),
        Index("idx_peer_debts_debtor_status", "debtor_user_id", "status"),
        Index("idx_peer_debts_creator_status", "creator_user_id", "status"),
    )


class PeerDebtSettlement(Base):
    __tablename__ = "peer_debt_settlements"

    id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        primary_key=True,
        default=uuid.uuid4,
    )
    debt_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("peer_debts.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    recorded_by_user_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("app_users.id", ondelete="CASCADE"),
        nullable=False,
    )
    amount: Mapped[int] = mapped_column(
        BigInteger,
        nullable=False,
    )
    note: Mapped[str | None] = mapped_column(
        String(255),
        nullable=True,
    )
    # CONFIRMED | PENDING_CONFIRMATION | REJECTED
    status: Mapped[str] = mapped_column(
        String(30),
        default="CONFIRMED",
        nullable=False,
    )
    payer_wallet_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("wallets.id", ondelete="SET NULL"),
        nullable=True,
    )
    receiver_wallet_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("wallets.id", ondelete="SET NULL"),
        nullable=True,
    )
    payer_transaction_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("wallet_transactions.id", ondelete="SET NULL"),
        nullable=True,
    )
    receiver_transaction_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("wallet_transactions.id", ondelete="SET NULL"),
        nullable=True,
    )
    confirmed_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True),
        nullable=True,
    )
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        server_default=func.now(),
        nullable=False,
    )

    debt: Mapped["PeerDebt"] = relationship(
        "PeerDebt",
        back_populates="settlements",
    )

    __table_args__ = (
        CheckConstraint("amount > 0", name="chk_peer_debt_settlement_amount_positive"),
    )
