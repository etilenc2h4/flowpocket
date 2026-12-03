import uuid
import pytest
from fastapi.testclient import TestClient
from app.main import app
from app.core.vietqr import verify_vietqr_payload


def _register_client(display_name: str) -> tuple[TestClient, dict]:
    client = TestClient(app)
    unique_email = f"p2p_{uuid.uuid4().hex[:10]}@example.com"
    res = client.post(
        "/api/v1/auth/register",
        json={"email": unique_email, "password": "Password123!", "display_name": display_name},
    )
    assert res.status_code == 201
    return client, res.json()["user"]


def test_wallet_default_payout_spending_and_public_profile():
    client_a, _ = _register_client("Duy Nguyen")
    anon_client = TestClient(app)

    username = f"duy_{uuid.uuid4().hex[:6]}"
    prof_res = client_a.patch(
        "/api/v1/auth/profile",
        json={"username": username, "bio": "Chuyển khoản qua VietQR nhé!"},
    )
    assert prof_res.status_code == 200
    assert prof_res.json()["username"] == username
    assert prof_res.json()["bio"] == "Chuyển khoản qua VietQR nhé!"

    # Reserved username rejected
    bad_res = client_a.patch("/api/v1/auth/profile", json={"username": "admin"})
    assert bad_res.status_code == 400

    # Create Wallet 1 (MB Bank) as default payout + public
    w1 = client_a.post(
        "/api/v1/wallets",
        json={
            "name": "MB Bank Chính",
            "wallet_type": "BANK",
            "opening_balance": 2000000,
            "bank_code": "MB",
            "bank_name": "MBBank",
            "account_number": "0988777666",
            "account_holder_name": "NGUYEN VAN DUY",
            "is_default_payout": True,
            "is_default_spending": True,
            "is_public_visible": True,
        },
    ).json()
    assert w1["is_default_payout"] is True
    assert w1["is_default_spending"] is True
    assert w1["is_public_visible"] is True

    # Create Wallet 2 (VCB) as new default payout, private (not public)
    w2 = client_a.post(
        "/api/v1/wallets",
        json={
            "name": "VCB Bí Mật",
            "wallet_type": "BANK",
            "opening_balance": 5000000,
            "bank_code": "VCB",
            "bank_name": "Vietcombank",
            "account_number": "001100999888",
            "account_holder_name": "NGUYEN VAN DUY",
            "is_default_payout": True,
            "is_default_spending": False,
            "is_public_visible": False,
        },
    ).json()
    assert w2["is_default_payout"] is True
    assert w2["is_public_visible"] is False

    # Verify Wallet 1's is_default_payout was cleared automatically, while is_default_spending remains True
    w1_refreshed = client_a.get(f"/api/v1/wallets/{w1['id']}").json()
    assert w1_refreshed["is_default_payout"] is False
    assert w1_refreshed["is_default_spending"] is True

    # Public profile (no auth) must ONLY show public Wallet 1 (NEVER hidden Wallet 2 or balance!)
    pub_res = anon_client.get(f"/api/v1/public/users/{username}")
    assert pub_res.status_code == 200
    pub_data = pub_res.json()
    assert pub_data["username"] == username
    assert pub_data["display_name"] == "Duy Nguyen"
    assert len(pub_data["accounts"]) == 1
    acc = pub_data["accounts"][0]
    assert acc["account_number"] == "0988777666"
    assert "current_balance" not in acc
    assert "opening_balance" not in acc
    assert verify_vietqr_payload(acc["qr_payload"]) is True

    # Dynamic QR endpoint for public profile
    qr_res = anon_client.post(
        f"/api/v1/public/users/{username}/qr",
        json={"wallet_id": w1["id"], "amount": 150000, "memo": "Tien ca phe"},
    )
    assert qr_res.status_code == 200
    assert verify_vietqr_payload(qr_res.json()["qr_payload"]) is True
    assert "150000" in qr_res.json()["qr_payload"]


def test_custom_category_edit_and_safe_delete():
    client, _ = _register_client("Cat Tester")
    other_client, _ = _register_client("Other Cat User")

    w = client.post(
        "/api/v1/wallets",
        json={"name": "Ví Chính", "wallet_type": "CASH", "opening_balance": 500000},
    ).json()

    # Create custom category
    cat = client.post(
        "/api/v1/categories",
        json={"name": "Nuôi mèo", "kind": "EXPENSE", "icon_key": "heart"},
    ).json()

    # Record an expense under custom category
    tx = client.post(
        "/api/v1/transactions",
        json={
            "wallet_id": w["id"],
            "transaction_type": "EXPENSE",
            "amount": 120000,
            "category_id": cat["id"],
            "description": "Mua pate cho mèo",
        },
    ).json()
    assert tx["category_name"] == "Nuôi mèo"

    # Rename custom category
    renamed = client.patch(
        f"/api/v1/categories/{cat['id']}",
        json={"name": "Chăm sóc thú cưng"},
    )
    assert renamed.status_code == 200
    assert renamed.json()["name"] == "Chăm sóc thú cưng"

    # Other user cannot rename or delete
    assert other_client.patch(f"/api/v1/categories/{cat['id']}", json={"name": "Hack"}).status_code == 404
    assert other_client.delete(f"/api/v1/categories/{cat['id']}").status_code == 404

    # Cannot delete system category ("Ăn uống")
    sys_del = client.delete("/api/v1/categories/11111111-1111-1111-1111-111111111101")
    assert sys_del.status_code == 403

    # Safe delete custom category -> transaction moves to "Chi tiêu khác"
    del_res = client.delete(f"/api/v1/categories/{cat['id']}")
    assert del_res.status_code == 200
    del_data = del_res.json()
    assert del_data["reassigned_transactions"] == 1
    assert del_data["fallback_category_name"] == "Chi tiêu khác"

    # Balance preserved & transaction reassigned cleanly
    w_check = client.get(f"/api/v1/wallets/{w['id']}").json()
    assert w_check["current_balance"] == 380000
    txs = client.get(f"/api/v1/transactions?wallet_id={w['id']}").json()
    assert txs[0]["category_name"] == "Chi tiêu khác"


def test_transaction_split_into_category_and_peer_debt_net_worth():
    client, _ = _register_client("Split Tester")

    w = client.post(
        "/api/v1/wallets",
        json={"name": "Ví Bank", "wallet_type": "BANK", "opening_balance": 1000000},
    ).json()

    # Pay a 74,000 VND bill (17k own food + 57k bought for Nam)
    tx = client.post(
        "/api/v1/transactions",
        json={
            "wallet_id": w["id"],
            "transaction_type": "EXPENSE",
            "amount": 74000,
            "category_id": "11111111-1111-1111-1111-111111111101",
            "description": "Mua trà sữa cùng Nam",
        },
    ).json()

    # Mismatched sum fails
    bad_split = client.post(
        f"/api/v1/transactions/{tx['id']}/split",
        json={"splits": [{"amount": 50000, "note": "Thiếu tiền"}]},
    )
    assert bad_split.status_code == 400

    # Valid split: 17,000 own expense + 57,000 lent to Nam
    split_res = client.post(
        f"/api/v1/transactions/{tx['id']}/split",
        json={
            "splits": [
                {
                    "amount": 17000,
                    "category_id": "11111111-1111-1111-1111-111111111101",
                    "note": "Ly của mình",
                },
                {
                    "amount": 57000,
                    "create_peer_debt": True,
                    "counterparty_name": "Nam",
                    "note": "Mua hộ trà sữa cho Nam",
                },
            ]
        },
    )
    assert split_res.status_code == 201
    splits = split_res.json()
    assert len(splits) == 2
    debt_split = next(s for s in splits if s["peer_debt_id"] is not None)
    assert debt_split["amount"] == 57000
    assert debt_split["counterparty_name"] == "Nam"

    # Re-splitting a transaction with attached peer_debt is blocked
    dup_split = client.post(
        f"/api/v1/transactions/{tx['id']}/split",
        json={"splits": [{"amount": 74000, "note": "Ghi đè"}]},
    )
    assert dup_split.status_code == 400

    # Verify accounting integrity:
    # Wallet available balance = 1,000,000 - 74,000 = 926,000
    # Receivables = 57,000
    # Estimated Net Worth = 926,000 + 57,000 = 983,000 (true net cost = 17,000!)
    # True Net Expense = 17,000
    summary = client.get("/api/v1/transactions/summary").json()
    assert summary["total_assets"] == 926000
    assert summary["total_receivables"] == 57000
    assert summary["total_payables"] == 0
    assert summary["estimated_net_worth"] == 983000
    assert summary["total_expense"] == 17000


def test_manual_peer_debt_lifecycle_and_public_vietqr_card():
    client, _ = _register_client("Chủ Nợ A")
    anon = TestClient(app)

    w = client.post(
        "/api/v1/wallets",
        json={
            "name": "MB Nhận Nợ",
            "wallet_type": "BANK",
            "opening_balance": 1000000,
            "bank_code": "MB",
            "bank_name": "MBBank",
            "account_number": "0334455667",
            "account_holder_name": "CHU NO A",
            "is_default_payout": True,
        },
    ).json()

    # Lend 500,000 to Nam (outside FlowPocket), syncing wallet
    debt_res = client.post(
        "/api/v1/debts",
        json={
            "debt_type": "LENT",
            "amount": 500000,
            "counterparty_name": "Nam",
            "description": "Ăn lẩu tối thứ 7",
            "wallet_id": w["id"],
            "sync_wallet": True,
        },
    )
    assert debt_res.status_code == 201
    debt = debt_res.json()
    assert debt["status"] == "ACTIVE"
    assert debt["is_p2p"] is False
    assert debt["my_role"] == "CREDITOR"
    assert debt["remaining_amount"] == 500000
    assert debt["creditor_payout"]["account_number"] == "0334455667"
    assert verify_vietqr_payload(debt["creditor_payout"]["qr_payload"]) is True

    # Wallet balance decreased by 500k -> 500k, Net Worth unchanged (1,000,000)!
    summary = client.get("/api/v1/transactions/summary").json()
    assert summary["total_assets"] == 500000
    assert summary["total_receivables"] == 500000
    assert summary["estimated_net_worth"] == 1000000
    assert summary["total_expense"] == 0

    # Public debt card accessible without login
    pub_res = anon.get(f"/api/v1/public/debts/{debt['share_token']}")
    assert pub_res.status_code == 200
    pub_card = pub_res.json()
    assert pub_card["creditor_name"] == "Chủ Nợ A"
    assert pub_card["remaining_amount"] == 500000
    assert pub_card["payout_account"]["account_number"] == "0334455667"
    assert verify_vietqr_payload(pub_card["payout_account"]["qr_payload"]) is True

    # Partial payment of 200,000 into wallet
    settle1 = client.post(
        f"/api/v1/debts/{debt['id']}/settle",
        json={"amount": 200000, "wallet_id": w["id"], "note": "Đợt 1"},
    )
    assert settle1.status_code == 200
    assert settle1.json()["status"] == "PARTIALLY_SETTLED"
    assert settle1.json()["remaining_amount"] == 300000

    # Over-payment rejected
    over = client.post(
        f"/api/v1/debts/{debt['id']}/settle",
        json={"amount": 350000, "wallet_id": w["id"]},
    )
    assert over.status_code == 400

    # Final payment of 300,000
    settle2 = client.post(
        f"/api/v1/debts/{debt['id']}/settle",
        json={"amount": 300000, "wallet_id": w["id"], "note": "Trả nốt"},
    )
    assert settle2.status_code == 200
    assert settle2.json()["status"] == "SETTLED"
    assert settle2.json()["remaining_amount"] == 0

    # Wallet restored to 1,000,000; receivables back to 0
    summary2 = client.get("/api/v1/transactions/summary").json()
    assert summary2["total_assets"] == 1000000
    assert summary2["total_receivables"] == 0
    assert summary2["estimated_net_worth"] == 1000000


def test_p2p_two_way_debt_reminders_notifications_and_isolation():
    client_a, user_a = _register_client("An Creditor")
    client_b, user_b = _register_client("Binh Debtor")
    client_c, _ = _register_client("Cuong Outsider")

    uname_b = f"binh_{uuid.uuid4().hex[:6]}"
    client_b.patch("/api/v1/auth/profile", json={"username": uname_b})

    # User A searches for User B by username
    search_res = client_a.get(f"/api/v1/users/search?q={uname_b}")
    assert search_res.status_code == 200
    found = search_res.json()
    assert len(found) == 1
    assert found[0]["id"] == user_b["id"]
    assert "***" in found[0]["masked_email"]

    # Setup wallets for A and B
    w_a = client_a.post(
        "/api/v1/wallets",
        json={
            "name": "VCB An",
            "wallet_type": "BANK",
            "opening_balance": 1000000,
            "bank_code": "VCB",
            "account_number": "001100112233",
            "account_holder_name": "AN CREDITOR",
            "is_default_payout": True,
        },
    ).json()
    w_b = client_b.post(
        "/api/v1/wallets",
        json={"name": "MB Binh", "wallet_type": "BANK", "opening_balance": 800000, "is_default_spending": True},
    ).json()

    # A creates P2P debt to B (300,000 VND)
    debt = client_a.post(
        "/api/v1/debts",
        json={
            "debt_type": "LENT",
            "amount": 300000,
            "counterparty_user_id": user_b["id"],
            "description": "Đặt vé xem phim",
        },
    ).json()
    assert debt["status"] == "PENDING_APPROVAL"
    assert debt["is_p2p"] is True

    # User B received DEBT_REQUEST notification
    notifs_b = client_b.get("/api/v1/notifications").json()
    assert notifs_b["unread_count"] >= 1
    assert any(n["notification_type"] == "DEBT_REQUEST" for n in notifs_b["items"])

    # Security: A cannot approve own P2P debt; C cannot access it at all
    assert client_a.post(f"/api/v1/debts/{debt['id']}/approve").status_code == 403
    assert client_c.get(f"/api/v1/debts/{debt['id']}").status_code == 404
    assert client_c.post(f"/api/v1/debts/{debt['id']}/approve").status_code == 404

    # B approves -> ACTIVE
    approved = client_b.post(f"/api/v1/debts/{debt['id']}/approve")
    assert approved.status_code == 200
    assert approved.json()["status"] == "ACTIVE"
    assert approved.json()["my_role"] == "DEBTOR"

    # A reminds B -> 200 + notification created; second remind within 24h -> 429
    rem1 = client_a.post(f"/api/v1/debts/{debt['id']}/remind")
    assert rem1.status_code == 200
    assert rem1.json()["pushed_to_user"] is True

    rem2 = client_a.post(f"/api/v1/debts/{debt['id']}/remind")
    assert rem2.status_code == 429

    # Debtor B cannot remind Creditor A
    assert client_b.post(f"/api/v1/debts/{debt['id']}/remind").status_code == 403

    # B reports repayment of 300,000 from w_b -> PENDING_CONFIRMATION
    rep = client_b.post(
        f"/api/v1/debts/{debt['id']}/settle",
        json={"amount": 300000, "wallet_id": w_b["id"], "note": "Đã chuyển VCB"},
    )
    assert rep.status_code == 200
    rep_data = rep.json()
    assert rep_data["status"] == "ACTIVE"  # Still active until creditor confirms!
    assert len(rep_data["settlements"]) == 1
    settlement_id = rep_data["settlements"][0]["id"]
    assert rep_data["settlements"][0]["status"] == "PENDING_CONFIRMATION"

    # Debtor B cannot confirm own repayment
    assert (
        client_b.post(f"/api/v1/debts/{debt['id']}/settlements/{settlement_id}/confirm").status_code
        == 403
    )

    # Creditor A confirms receipt into w_a -> SETTLED + both wallets updated!
    conf = client_a.post(
        f"/api/v1/debts/{debt['id']}/settlements/{settlement_id}/confirm",
        json={"wallet_id": w_a["id"]},
    )
    assert conf.status_code == 200
    assert conf.json()["status"] == "SETTLED"
    assert conf.json()["remaining_amount"] == 0

    # Check wallets synced for both sides
    assert client_a.get(f"/api/v1/wallets/{w_a['id']}").json()["current_balance"] == 1300000
    assert client_b.get(f"/api/v1/wallets/{w_b['id']}").json()["current_balance"] == 500000

    # Notifications mark-all-read & push subscription lifecycle
    mark_all = client_b.post("/api/v1/notifications/read-all")
    assert mark_all.status_code == 200
    assert client_b.get("/api/v1/notifications").json()["unread_count"] == 0

    sub_res = client_b.post(
        "/api/v1/notifications/push-subscription",
        json={
            "endpoint": "https://fcm.googleapis.com/fcm/send/example-token-12345",
            "keys": {"p256dh": "test_p256dh_key", "auth": "test_auth_key"},
        },
    )
    assert sub_res.status_code == 200
    assert client_b.get("/api/v1/auth/me").json()["has_push_subscription"] is True

    del_sub = client_b.delete("/api/v1/notifications/push-subscription")
    assert del_sub.status_code == 200
    assert client_b.get("/api/v1/auth/me").json()["has_push_subscription"] is False
