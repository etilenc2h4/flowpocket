import uuid
from datetime import datetime, timezone, timedelta
from fastapi.testclient import TestClient
from app.main import app


def _register_client(display_name: str) -> tuple[TestClient, dict]:
    client = TestClient(app)
    unique_email = f"cleanup_{uuid.uuid4().hex[:10]}@example.com"
    res = client.post(
        "/api/v1/auth/register",
        json={"email": unique_email, "password": "Password123!", "display_name": display_name},
    )
    assert res.status_code == 201
    return client, res.json()["user"]


def test_delete_single_transfer_and_bulk_transactions_with_isolation():
    client_a, _ = _register_client("Delete User A")
    client_b, _ = _register_client("Delete User B")

    w1 = client_a.post(
        "/api/v1/wallets",
        json={"name": "Ví Tiền Mặt", "wallet_type": "CASH", "opening_balance": 1000000},
    ).json()
    w2 = client_a.post(
        "/api/v1/wallets",
        json={"name": "Ví Bank", "wallet_type": "BANK", "opening_balance": 500000},
    ).json()

    # 1. Single expense delete restores wallet balance
    tx1 = client_a.post(
        "/api/v1/transactions",
        json={"wallet_id": w1["id"], "transaction_type": "EXPENSE", "amount": 150000, "description": "Ăn sáng"},
    ).json()
    assert client_a.get(f"/api/v1/wallets/{w1['id']}").json()["current_balance"] == 850000

    # User B cannot delete User A's transaction
    assert client_b.delete(f"/api/v1/transactions/{tx1['id']}").status_code == 404

    del1 = client_a.delete(f"/api/v1/transactions/{tx1['id']}")
    assert del1.status_code == 200
    assert del1.json()["deleted_count"] == 1
    assert client_a.get(f"/api/v1/wallets/{w1['id']}").json()["current_balance"] == 1000000

    # 2. Transfer pair atomic deletion (deleting TRANSFER_OUT also deletes TRANSFER_IN)
    pair = client_a.post(
        "/api/v1/transactions/transfer",
        json={"source_wallet_id": w1["id"], "destination_wallet_id": w2["id"], "amount": 200000},
    ).json()
    assert client_a.get(f"/api/v1/wallets/{w1['id']}").json()["current_balance"] == 800000
    assert client_a.get(f"/api/v1/wallets/{w2['id']}").json()["current_balance"] == 700000

    del_transfer = client_a.delete(f"/api/v1/transactions/{pair[0]['id']}")
    assert del_transfer.status_code == 200
    assert del_transfer.json()["deleted_count"] == 2
    assert client_a.get(f"/api/v1/wallets/{w1['id']}").json()["current_balance"] == 1000000
    assert client_a.get(f"/api/v1/wallets/{w2['id']}").json()["current_balance"] == 500000

    # 3. Bulk delete
    t_a = client_a.post(
        "/api/v1/transactions",
        json={"wallet_id": w1["id"], "transaction_type": "EXPENSE", "amount": 50000},
    ).json()
    t_b = client_a.post(
        "/api/v1/transactions",
        json={"wallet_id": w1["id"], "transaction_type": "INCOME", "amount": 100000},
    ).json()
    bulk_res = client_a.post(
        "/api/v1/transactions/bulk-delete",
        json={"transaction_ids": [t_a["id"], t_b["id"]]},
    )
    assert bulk_res.status_code == 200
    assert bulk_res.json()["deleted_count"] == 2
    assert client_a.get(f"/api/v1/wallets/{w1['id']}").json()["current_balance"] == 1000000


def test_reconcile_wallet_balance_and_delete_wallet_with_qr_requests():
    client, _ = _register_client("Wallet Reconcile User")

    # Fetch auto-provisioned default wallet and create a bank wallet
    initial_wallets = client.get("/api/v1/wallets").json()
    assert len(initial_wallets) == 1
    cash_w = initial_wallets[0]

    bank_w = client.post(
        "/api/v1/wallets",
        json={
            "name": "MB Bank",
            "wallet_type": "BANK",
            "opening_balance": 300000,
            "bank_code": "MB",
            "account_number": "0999888777",
            "account_holder_name": "TEST USER",
        },
    ).json()

    # Record an expense then reconcile balance to 500,000 and then reset to 0
    client.post(
        "/api/v1/transactions",
        json={"wallet_id": bank_w["id"], "transaction_type": "EXPENSE", "amount": 100000},
    )
    assert client.get(f"/api/v1/wallets/{bank_w['id']}").json()["current_balance"] == 200000

    rec1 = client.post(
        f"/api/v1/wallets/{bank_w['id']}/reconcile-balance",
        json={"target_balance": 500000, "note": "Khớp app ngân hàng"},
    )
    assert rec1.status_code == 200
    assert rec1.json()["current_balance"] == 500000

    rec0 = client.post(
        f"/api/v1/wallets/{bank_w['id']}/reconcile-balance",
        json={"target_balance": 0},
    )
    assert rec0.status_code == 200
    assert rec0.json()["current_balance"] == 0

    # Create an Incoming QR Payment Request on bank_w (tests RESTRICT FK handling!)
    qr_req = client.post(
        "/api/v1/qr-payments/requests",
        json={"target_wallet_id": bank_w["id"], "expected_amount": 120000},
    )
    assert qr_req.status_code == 201

    # Delete bank_w must succeed cleanly despite IncomingPaymentRequest RESTRICT FK
    del_bank = client.delete(f"/api/v1/wallets/{bank_w['id']}")
    assert del_bank.status_code == 200
    assert del_bank.json()["auto_provisioned_wallet_id"] is None

    # Deleting the last remaining wallet auto-provisions a fresh 0 VND Tiền mặt wallet
    del_last = client.delete(f"/api/v1/wallets/{cash_w['id']}")
    assert del_last.status_code == 200
    assert del_last.json()["auto_provisioned_wallet_id"] is not None
    remaining = client.get("/api/v1/wallets").json()
    assert len(remaining) == 1
    assert remaining[0]["current_balance"] == 0


def test_data_cleanup_preview_by_month_and_full_notebook_reset():
    client_a, _ = _register_client("Cleanup User A")
    client_b, _ = _register_client("Cleanup User B")

    # User B has data that must NEVER be touched by User A's cleanup
    w_b = client_b.post(
        "/api/v1/wallets",
        json={"name": "Ví B", "wallet_type": "CASH", "opening_balance": 999000},
    ).json()
    client_b.post(
        "/api/v1/transactions",
        json={"wallet_id": w_b["id"], "transaction_type": "INCOME", "amount": 1000},
    )

    # User A sets up wallets, transactions in THIS_MONTH and LAST_MONTH, custom category, manual debt
    w_a = client_a.post(
        "/api/v1/wallets",
        json={"name": "VCB A", "wallet_type": "BANK", "opening_balance": 500000},
    ).json()
    cat_a = client_a.post(
        "/api/v1/categories",
        json={"name": "Sở thích riêng", "kind": "EXPENSE"},
    ).json()

    now = datetime.now(timezone.utc)
    # Force an old transaction clearly in a prior month (45 days ago)
    old_date = (now - timedelta(days=45)).isoformat()

    client_a.post(
        "/api/v1/transactions",
        json={
            "wallet_id": w_a["id"],
            "transaction_type": "EXPENSE",
            "amount": 100000,
            "category_id": cat_a["id"],
            "description": "Chi tháng này",
            "transaction_date": now.isoformat(),
        },
    )
    client_a.post(
        "/api/v1/transactions",
        json={
            "wallet_id": w_a["id"],
            "transaction_type": "EXPENSE",
            "amount": 80000,
            "description": "Chi tháng trước",
            "transaction_date": old_date,
        },
    )
    manual_debt = client_a.post(
        "/api/v1/debts",
        json={"debt_type": "LENT", "amount": 250000, "counterparty_name": "Tùng"},
    ).json()

    # 1. Preview THIS_MONTH only -> should match 1 transaction (not the 45-day-old one!)
    prev_month = client_a.post(
        "/api/v1/data-management/preview",
        json={"clear_transactions": True, "transaction_scope": "THIS_MONTH"},
    )
    assert prev_month.status_code == 200
    assert prev_month.json()["transactions_affected"] == 1

    # Require confirm=True to execute
    unconfirmed = client_a.post(
        "/api/v1/data-management/cleanup",
        json={"clear_transactions": True, "transaction_scope": "THIS_MONTH", "confirm": False},
    )
    assert unconfirmed.status_code == 400

    # Execute THIS_MONTH cleanup -> old transaction remains!
    exec_month = client_a.post(
        "/api/v1/data-management/cleanup",
        json={"clear_transactions": True, "transaction_scope": "THIS_MONTH", "confirm": True},
    )
    assert exec_month.status_code == 200
    assert exec_month.json()["transactions_affected"] == 1
    remaining_txs = client_a.get("/api/v1/transactions").json()
    assert len(remaining_txs) == 1
    assert remaining_txs[0]["description"] == "Chi tháng trước"

    # 2. Test full notebook wipe (ALL_TIME tx + delete wallets + manual debts + custom categories + QR)
    exec_full = client_a.post(
        "/api/v1/data-management/cleanup",
        json={
            "clear_transactions": True,
            "transaction_scope": "ALL_TIME",
            "delete_wallets": True,
            "clear_qr_history": True,
            "clear_manual_debts": True,
            "clear_custom_categories": True,
            "clear_notifications": True,
            "confirm": True,
        },
    )
    assert exec_full.status_code == 200
    data = exec_full.json()
    assert data["auto_provisioned_wallet"] is True
    assert data["manual_debts_affected"] == 1
    assert data["custom_categories_affected"] == 1

    # Verify User A has a clean fresh ledger with 1 default 0 VND wallet & 0 debts/txs
    assert len(client_a.get("/api/v1/transactions").json()) == 0
    wallets_after = client_a.get("/api/v1/wallets").json()
    assert len(wallets_after) == 1
    assert wallets_after[0]["current_balance"] == 0
    assert len(client_a.get("/api/v1/debts").json()["items"]) == 0
    assert client_a.get(f"/api/v1/debts/{manual_debt['id']}").status_code == 404

    # Verify User B's data is 100% intact!
    assert client_b.get(f"/api/v1/wallets/{w_b['id']}").json()["current_balance"] == 1000000
    assert len(client_b.get("/api/v1/transactions").json()) == 1
