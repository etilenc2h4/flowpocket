"use client";

import React, { useState, useEffect } from "react";
import {
  X,
  CheckCircle2,
  Loader2,
  AlertCircle,
  ExternalLink,
  Copy,
  Check,
  Wallet as WalletIcon,
} from "lucide-react";
import { PeerDebt } from "../types";
import { debtService } from "../debt-service";
import { Wallet } from "@/features/personal-finance/types";
import { MoneyInput } from "@/components/ui/money-input";
import { QRCanvas } from "@/features/qr-payments/qr-canvas";
import { POPULAR_BANK_APPS, openBankAppByScheme } from "@/features/qr-payments/bank-deeplinks";

interface SettleDebtModalProps {
  debt: PeerDebt | null;
  wallets: Wallet[];
  onClose: () => void;
  onSuccess: () => void;
  formatVND: (v: number) => string;
}

export function SettleDebtModal({
  debt,
  wallets,
  onClose,
  onSuccess,
  formatVND,
}: SettleDebtModalProps) {
  const [amount, setAmount] = useState<number>(0);
  const [walletId, setWalletId] = useState<string>("");
  const [syncWallet, setSyncWallet] = useState<boolean>(true);
  const [note, setNote] = useState<string>("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copiedStk, setCopiedStk] = useState(false);

  useEffect(() => {
    if (!debt) return;
    setAmount(debt.remaining_amount);
    setNote("");
    setError(null);
    setSyncWallet(wallets.length > 0);
    if (wallets.length > 0) {
      const preferred =
        debt.my_role === "CREDITOR"
          ? wallets.find((w) => w.is_default_payout) || wallets[0]
          : wallets.find((w) => w.is_default_spending) || wallets[0];
      setWalletId(preferred.id);
    }
  }, [debt, wallets]);

  if (!debt) return null;

  const isCreditor = debt.my_role === "CREDITOR";
  const isP2PDebtor = debt.is_p2p && !isCreditor;
  const payout = debt.creditor_payout;
  const selectedWallet = wallets.find((w) => w.id === walletId);
  const preferredBankApp =
    POPULAR_BANK_APPS.find(
      (b) => b.code.toUpperCase() === selectedWallet?.bank_code?.toUpperCase()
    ) || POPULAR_BANK_APPS[0];

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (!amount || amount <= 0) {
      setError("Số tiền thanh toán phải lớn hơn 0 đ");
      return;
    }
    if (amount > debt.remaining_amount) {
      setError(`Số tiền không được vượt quá số nợ còn lại (${formatVND(debt.remaining_amount)})`);
      return;
    }

    setSubmitting(true);
    const res = await debtService.settle(debt.id, {
      amount,
      wallet_id: syncWallet && walletId ? walletId : null,
      note: note.trim() || null,
    });
    setSubmitting(false);

    if (res.data) {
      onSuccess();
      onClose();
    } else {
      setError(res.error || "Không thể ghi nhận thanh toán");
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-sm p-4 overflow-y-auto">
      <div className="w-full max-w-md bg-white rounded-2xl shadow-2xl border border-slate-200 p-5 space-y-4 max-h-[92vh] overflow-y-auto">
        <div className="flex items-center justify-between pb-2.5 border-b border-slate-100">
          <div>
            <h3 className="text-base font-bold text-slate-900">
              {isCreditor
                ? `Ghi nhận ${debt.other_party_name} đã trả`
                : `Thanh toán nợ cho ${debt.other_party_name}`}
            </h3>
            <p className="text-[11px] text-slate-500">
              Còn lại: <strong className="text-slate-800">{formatVND(debt.remaining_amount)}</strong>
              {debt.description ? ` • ${debt.description}` : ""}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 text-slate-400 hover:text-slate-600 rounded-lg hover:bg-slate-100 cursor-pointer"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* If DEBTOR and creditor has VietQR payout info -> display QR & quick bank deeplink */}
        {!isCreditor && payout && (
          <div className="p-3.5 bg-sky-50/70 border border-sky-200 rounded-2xl space-y-3">
            <div className="text-xs font-bold text-sky-900 text-center">
              Quét mã VietQR để chuyển cho {debt.other_party_name}
            </div>
            <div className="flex justify-center">
              <QRCanvas
                payload={payout.qr_payload}
                referenceCode={`DEBT-${debt.id.slice(0, 6).toUpperCase()}`}
                bankName={payout.bank_name}
                accountNumber={payout.account_number}
                accountHolder={payout.account_holder_name || debt.other_party_name}
                amount={amount || debt.remaining_amount}
                size={180}
              />
            </div>
            <div className="p-2.5 bg-white rounded-xl border border-sky-100 text-xs flex items-center justify-between">
              <div>
                <span className="font-bold text-slate-800 block">{payout.bank_name}</span>
                <span className="font-mono text-slate-600">{payout.account_number}</span>
              </div>
              <button
                type="button"
                onClick={() => {
                  navigator.clipboard?.writeText(payout.account_number);
                  setCopiedStk(true);
                  setTimeout(() => setCopiedStk(false), 2000);
                }}
                className="px-2.5 py-1 bg-sky-50 hover:bg-sky-100 text-sky-700 rounded-lg font-semibold flex items-center gap-1 cursor-pointer"
              >
                {copiedStk ? <Check className="h-3.5 w-3.5 text-emerald-600" /> : <Copy className="h-3.5 w-3.5" />}
                <span>{copiedStk ? "Đã chép" : "Chép STK"}</span>
              </button>
            </div>
            <button
              type="button"
              onClick={() =>
                openBankAppByScheme(preferredBankApp, {
                  bankCode: payout.bank_code,
                  accountNumber: payout.account_number,
                  accountHolderName: payout.account_holder_name,
                  amount: amount || debt.remaining_amount,
                  memo: debt.description || `Tra no ${debt.other_party_name}`,
                })
              }
              className="w-full py-2 bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold rounded-xl flex items-center justify-center gap-1.5 cursor-pointer transition"
            >
              <ExternalLink className="h-3.5 w-3.5" />
              <span>Mở App {preferredBankApp.shortName} chuyển khoản ngay</span>
            </button>
          </div>
        )}

        {error && (
          <div className="p-2.5 text-xs bg-rose-50 text-rose-700 border border-rose-200 rounded-xl flex items-center gap-2">
            <AlertCircle className="h-4 w-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-3.5">
          <div>
            <div className="flex items-center justify-between mb-1">
              <span className="text-xs font-semibold text-slate-700">Số tiền thanh toán</span>
              {amount !== debt.remaining_amount && (
                <button
                  type="button"
                  onClick={() => setAmount(debt.remaining_amount)}
                  className="text-[11px] font-bold text-sky-600 hover:underline cursor-pointer"
                >
                  Trả đủ ({formatVND(debt.remaining_amount)})
                </button>
              )}
            </div>
            <MoneyInput value={amount} onChange={setAmount} placeholder="Nhập số tiền" />
          </div>

          {wallets.length > 0 && (
            <div className="p-3 bg-slate-50 border border-slate-200 rounded-xl space-y-2">
              <label className="flex items-center gap-2 text-xs font-semibold text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={syncWallet}
                  onChange={(e) => setSyncWallet(e.target.checked)}
                  className="h-4 w-4 rounded text-emerald-600"
                />
                <span className="flex items-center gap-1">
                  <WalletIcon className="h-3.5 w-3.5 text-slate-500" />
                  {isCreditor ? "Cộng tiền thu hồi vào ví:" : "Trừ tiền trả nợ từ ví:"}
                </span>
              </label>
              {syncWallet && (
                <select
                  value={walletId}
                  onChange={(e) => setWalletId(e.target.value)}
                  className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-200 rounded-lg font-medium"
                >
                  {wallets.map((w) => (
                    <option key={w.id} value={w.id}>
                      {w.name}
                      {isCreditor && w.is_default_payout ? " ★Nhận mặc định" : ""}
                      {!isCreditor && w.is_default_spending ? " ★Chi tiêu mặc định" : ""} (
                      {formatVND(w.current_balance)})
                    </option>
                  ))}
                </select>
              )}
            </div>
          )}

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Ghi chú</label>
            <input
              type="text"
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="VD: Chuyển khoản VCB, Đưa tiền mặt..."
              maxLength={200}
              className="w-full px-3 py-2 text-xs bg-white border border-slate-200 rounded-xl"
            />
          </div>

          {isP2PDebtor && (
            <p className="text-[11px] text-amber-700 bg-amber-50 border border-amber-200 p-2.5 rounded-xl">
              Sau khi bạn bấm gửi, hệ thống sẽ thông báo để <strong>{debt.other_party_name}</strong> kiểm tra và xác nhận gạch nợ tự động cho cả hai bên.
            </p>
          )}

          <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-100 rounded-xl cursor-pointer"
            >
              Đóng
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="px-5 py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold rounded-xl flex items-center gap-1.5 disabled:opacity-50 cursor-pointer"
            >
              {submitting ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <CheckCircle2 className="h-4 w-4" />
              )}
              <span>{isP2PDebtor ? "Báo đã chuyển tiền" : "Xác nhận gạch nợ"}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
