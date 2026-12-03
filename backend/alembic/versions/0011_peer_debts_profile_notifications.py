"""0011_peer_debts_profile_notifications

Revision ID: 0011_peer_debts_notifications
Revises: 0010_invitation_reusable
Create Date: 2026-12-03 11:22:00.000000

"""
from typing import Sequence, Union
from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

# revision identifiers, used by Alembic.
revision: str = "0011_peer_debts_notifications"
down_revision: Union[str, None] = "0010_invitation_reusable"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    # 1. Extend wallets table with payout / spending defaults and public visibility
    op.add_column(
        "wallets",
        sa.Column("is_default_payout", sa.Boolean(), server_default=sa.text("false"), nullable=False),
    )
    op.add_column(
        "wallets",
        sa.Column("is_default_spending", sa.Boolean(), server_default=sa.text("false"), nullable=False),
    )
    op.add_column(
        "wallets",
        sa.Column("is_public_visible", sa.Boolean(), server_default=sa.text("true"), nullable=False),
    )

    # 2. Extend app_users table with username, bio, and Web Push subscription
    op.add_column(
        "app_users",
        sa.Column("username", sa.String(length=50), nullable=True),
    )
    op.add_column(
        "app_users",
        sa.Column("bio", sa.Text(), nullable=True),
    )
    op.add_column(
        "app_users",
        sa.Column("push_subscription", postgresql.JSONB(astext_type=sa.Text()), nullable=True),
    )
    op.create_index("ix_app_users_username", "app_users", ["username"], unique=True)

    # 3. Create peer_debts table (1-1 Manual & P2P Debt Ledger)
    op.create_table(
        "peer_debts",
        sa.Column("id", postgresql.UUID(as_uuid=True), primary_key=True),
        sa.Column(
            "creator_user_id",
            postgresql.UUID(as_uuid=True),
            sa.ForeignKey("app_users.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column(
            "creditor_user_id",
            postgresql.UUID(as_uuid=True),
            sa.ForeignKey("app_users.id", ondelete="SET NULL"),
            nullable=True,
        ),
        sa.Column(
            "debtor_user_id",
            postgresql.UUID(as_uuid=True),
            sa.ForeignKey("app_users.id", ondelete="SET NULL"),
            nullable=True,
        ),
        sa.Column(
            "origin_transaction_id",
            postgresql.UUID(as_uuid=True),
            sa.ForeignKey("wallet_transactions.id", ondelete="SET NULL"),
            nullable=True,
        ),
        sa.Column("counterparty_name", sa.String(length=100), nullable=False),
        sa.Column("counterparty_phone", sa.String(length=20), nullable=True),
        sa.Column("amount", sa.BigInteger(), nullable=False),
        sa.Column("remaining_amount", sa.BigInteger(), nullable=False),
        sa.Column("debt_type", sa.String(length=20), nullable=False),
        sa.Column("status", sa.String(length=30), server_default="ACTIVE", nullable=False),
        sa.Column("description", sa.Text(), nullable=True),
        sa.Column("due_date", sa.Date(), nullable=True),
        sa.Column(
            "wallet_id",
            postgresql.UUID(as_uuid=True),
            sa.ForeignKey("wallets.id", ondelete="SET NULL"),
            nullable=True,
        ),
        sa.Column(
            "counterparty_wallet_id",
            postgresql.UUID(as_uuid=True),
            sa.ForeignKey("wallets.id", ondelete="SET NULL"),
            nullable=True,
        ),
        sa.Column("share_token", sa.String(length=64), nullable=False),
        sa.Column("last_reminded_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.CheckConstraint("amount > 0", name="chk_peer_debt_amount_positive"),
        sa.CheckConstraint(
            "remaining_amount >= 0 AND remaining_amount <= amount",
            name="chk_peer_debt_remaining_valid",
        ),
    )
    op.create_index("ix_peer_debts_creator_user_id", "peer_debts", ["creator_user_id"])
    op.create_index("ix_peer_debts_creditor_user_id", "peer_debts", ["creditor_user_id"])
    op.create_index("ix_peer_debts_debtor_user_id", "peer_debts", ["debtor_user_id"])
    op.create_index("ix_peer_debts_origin_transaction_id", "peer_debts", ["origin_transaction_id"])
    op.create_index("ix_peer_debts_share_token", "peer_debts", ["share_token"], unique=True)
    op.create_index("idx_peer_debts_creditor_status", "peer_debts", ["creditor_user_id", "status"])
    op.create_index("idx_peer_debts_debtor_status", "peer_debts", ["debtor_user_id", "status"])
    op.create_index("idx_peer_debts_creator_status", "peer_debts", ["creator_user_id", "status"])

    # 4. Create peer_debt_settlements table
    op.create_table(
        "peer_debt_settlements",
        sa.Column("id", postgresql.UUID(as_uuid=True), primary_key=True),
        sa.Column(
            "debt_id",
            postgresql.UUID(as_uuid=True),
            sa.ForeignKey("peer_debts.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column(
            "recorded_by_user_id",
            postgresql.UUID(as_uuid=True),
            sa.ForeignKey("app_users.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column("amount", sa.BigInteger(), nullable=False),
        sa.Column("note", sa.String(length=255), nullable=True),
        sa.Column("status", sa.String(length=30), server_default="CONFIRMED", nullable=False),
        sa.Column(
            "payer_wallet_id",
            postgresql.UUID(as_uuid=True),
            sa.ForeignKey("wallets.id", ondelete="SET NULL"),
            nullable=True,
        ),
        sa.Column(
            "receiver_wallet_id",
            postgresql.UUID(as_uuid=True),
            sa.ForeignKey("wallets.id", ondelete="SET NULL"),
            nullable=True,
        ),
        sa.Column(
            "payer_transaction_id",
            postgresql.UUID(as_uuid=True),
            sa.ForeignKey("wallet_transactions.id", ondelete="SET NULL"),
            nullable=True,
        ),
        sa.Column(
            "receiver_transaction_id",
            postgresql.UUID(as_uuid=True),
            sa.ForeignKey("wallet_transactions.id", ondelete="SET NULL"),
            nullable=True,
        ),
        sa.Column("confirmed_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.CheckConstraint("amount > 0", name="chk_peer_debt_settlement_amount_positive"),
    )
    op.create_index("ix_peer_debt_settlements_debt_id", "peer_debt_settlements", ["debt_id"])

    # 5. Create wallet_transaction_splits table
    op.create_table(
        "wallet_transaction_splits",
        sa.Column("id", postgresql.UUID(as_uuid=True), primary_key=True),
        sa.Column(
            "parent_transaction_id",
            postgresql.UUID(as_uuid=True),
            sa.ForeignKey("wallet_transactions.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column(
            "category_id",
            postgresql.UUID(as_uuid=True),
            sa.ForeignKey("categories.id", ondelete="SET NULL"),
            nullable=True,
        ),
        sa.Column("amount", sa.BigInteger(), nullable=False),
        sa.Column("note", sa.String(length=255), nullable=True),
        sa.Column(
            "peer_debt_id",
            postgresql.UUID(as_uuid=True),
            sa.ForeignKey("peer_debts.id", ondelete="SET NULL"),
            nullable=True,
        ),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.CheckConstraint("amount > 0", name="chk_tx_split_amount_positive"),
    )
    op.create_index(
        "ix_wallet_transaction_splits_parent_transaction_id",
        "wallet_transaction_splits",
        ["parent_transaction_id"],
    )
    op.create_index(
        "ix_wallet_transaction_splits_peer_debt_id",
        "wallet_transaction_splits",
        ["peer_debt_id"],
    )

    # 6. Create notifications table
    op.create_table(
        "notifications",
        sa.Column("id", postgresql.UUID(as_uuid=True), primary_key=True),
        sa.Column(
            "recipient_user_id",
            postgresql.UUID(as_uuid=True),
            sa.ForeignKey("app_users.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column(
            "sender_user_id",
            postgresql.UUID(as_uuid=True),
            sa.ForeignKey("app_users.id", ondelete="SET NULL"),
            nullable=True,
        ),
        sa.Column("notification_type", sa.String(length=50), nullable=False),
        sa.Column("title", sa.String(length=200), nullable=False),
        sa.Column("body", sa.Text(), nullable=False),
        sa.Column("link_url", sa.String(length=255), nullable=True),
        sa.Column("is_read", sa.Boolean(), server_default=sa.text("false"), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
    )
    op.create_index("ix_notifications_recipient_user_id", "notifications", ["recipient_user_id"])
    op.create_index(
        "idx_notifications_recipient_read_created",
        "notifications",
        ["recipient_user_id", "is_read", "created_at"],
    )


def downgrade() -> None:
    op.drop_table("notifications")
    op.drop_table("wallet_transaction_splits")
    op.drop_table("peer_debt_settlements")
    op.drop_table("peer_debts")
    op.drop_index("ix_app_users_username", table_name="app_users")
    op.drop_column("app_users", "push_subscription")
    op.drop_column("app_users", "bio")
    op.drop_column("app_users", "username")
    op.drop_column("wallets", "is_public_visible")
    op.drop_column("wallets", "is_default_spending")
    op.drop_column("wallets", "is_default_payout")
