"use client";

import React, { useState, useEffect } from "react";
import { personalFinanceService } from "./personal-finance-service";
import {
  Wallet as WalletIcon,
  Plus,
  X,
  Loader2,
  AlertCircle,
  Building2,
  Pencil,
  Check,
  ArrowDownToLine,
  ArrowUpFromLine,
  Globe,
  Trash2,
  RotateCcw,
} from "lucide-react";
import { MoneyInput } from "@/components/ui/money-input";
import { qrPaymentService } from "@/features/qr-payments/qr-service";
import { SupportedBank } from "@/features/qr-payments/types";
import { Wallet } from "./types";

interface WalletModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSuccess: () => void;
  walletToEdit?: Wallet | null;
}

export function WalletModal({ isOpen, onClose, onSuccess, walletToEdit }: WalletModalProps) {
  const [name, setName] = useState("");
  const [walletType, setWalletType] = useState("CASH");
  const [openingBalance, setOpeningBalance] = useState<number>(0);
  const [banks, setBanks] = useState<SupportedBank[]>([]);
  const [bankCode, setBankCode] = useState("VCB");
  const [accountNumber, setAccountNumber] = useState("");
  const [accountHolderName, setAccountHolderName] = useState("");
  const [isDefaultPayout, setIsDefaultPayout] = useState(false);
  const [isDefaultSpending, setIsDefaultSpending] = useState(false);
  const [isPublicVisible, setIsPublicVisible] = useState(true);
  const [loading, setLoading] = useState(false);
  const [reconciling, setReconciling] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [targetBalance, setTargetBalance] = useState<number>(0);
  const [showReconcile, setShowReconcile] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (isOpen && banks.length === 0) {
      qrPaymentService.getSupportedBanks().then((res) => {
        if (res.data && res.data.length > 0) {
          setBanks(res.data);
          if (!walletToEdit?.bank_code) {
            setBankCode(res.data[0].code);
          }
        }
      });
    }
  }, [isOpen, banks.length, walletToEdit]);

  useEffect(() => {
    if (isOpen) {
      setError(null);
      if (walletToEdit) {
        setName(walletToEdit.name);
        setWalletType(walletToEdit.wallet_type);
        setOpeningBalance(walletToEdit.opening_balance);
        setBankCode(walletToEdit.bank_code || "VCB");
        setAccountNumber(walletToEdit.account_number || "");
        setAccountHolderName(walletToEdit.account_holder_name || "");
        setIsDefaultPayout(Boolean(walletToEdit.is_default_payout));
        setIsDefaultSpending(Boolean(walletToEdit.is_default_spending));
        setIsPublicVisible(walletToEdit.is_public_visible ?? true);
        setTargetBalance(walletToEdit.current_balance);
        setShowReconcile(false);
      } else {
        setName("");
        setWalletType("CASH");
        setOpeningBalance(0);
        setBankCode(banks.length > 0 ? banks[0].code : "VCB");
        setAccountNumber("");
        setAccountHolderName("");
        setIsDefaultPayout(false);
        setIsDefaultSpending(false);
        setIsPublicVisible(true);
      }
    }
  }, [isOpen, walletToEdit, banks]);

  if (!isOpen) return null;

  const isEditing = Boolean(walletToEdit);
  const supportsBanking = walletType === "BANK" || walletType === "E_WALLET";

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (!name.trim()) {
      setError("Vui lòng nhập tên ví");
      return;
    }

    if (walletType === "BANK") {
      if (!accountNumber.trim()) {
        setError("Vui lòng nhập số tài khoản ngân hàng");
        return;
      }
      if (!accountHolderName.trim()) {
        setError("Vui lòng nhập tên chủ tài khoản");
        return;
      }
    }

    setLoading(true);

    const selectedBank = banks.find((b) => b.code === bankCode);
    const hasBankDetails =
      walletType === "BANK" || (walletType === "E_WALLET" && accountNumber.trim().length > 0);

    const payload = {
      name: name.trim(),
      wallet_type: walletType,
      ...(isEditing ? {} : { opening_balance: openingBalance || 0, currency: "VND" }),
      bank_code: hasBankDetails ? bankCode : null,
      bank_name: hasBankDetails ? (selectedBank ? selectedBank.name : bankCode) : null,
      account_number: hasBankDetails ? accountNumber.trim() : null,
      account_holder_name: hasBankDetails && accountHolderName.trim()
        ? accountHolderName.trim().toUpperCase()
        : null,
      is_default_payout: supportsBanking ? isDefaultPayout : false,
      is_default_spending: isDefaultSpending,
      is_public_visible: supportsBanking ? isPublicVisible : false,
    };

    const res = isEditing
      ? await personalFinanceService.updateWallet(walletToEdit!.id, payload)
      : await personalFinanceService.createWallet(payload);

    if (res.data) {
      onSuccess();
      onClose();
    } else {
      setError(res.error || (isEditing ? "Không thể cập nhật ví" : "Không thể tạo ví mới"));
    }
    setLoading(false);
  };

  const handleReconcileBalance = async (newBal: number) => {
    if (!walletToEdit) return;
    setError(null);
    setReconciling(true);
    const res = await personalFinanceService.reconcileWalletBalance(walletToEdit.id, newBal);
    setReconciling(false);
    if (res.data) {
      onSuccess();
      onClose();
    } else {
      setError(res.error || "Không thể điều chỉnh số dư ví");
    }
  };

  const handleDeleteWallet = async () => {
    if (!walletToEdit) return;
    if (
      !confirm(
        `Xóa vĩnh viễn ví "${walletToEdit.name}" cùng toàn bộ giao dịch trong ví này? (Nếu đây là ví cuối cùng, hệ thống sẽ tự tạo lại ví Tiền mặt 0 đ).`
      )
    ) {
      return;
    }
    setError(null);
    setDeleting(true);
    const res = await personalFinanceService.deleteWallet(walletToEdit.id);
    setDeleting(false);
    if (res.data) {
      onSuccess();
      onClose();
    } else {
      setError(res.error || "Không thể xóa ví");
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 backdrop-blur-sm p-4">
      <div className="w-full max-w-md bg-white rounded-2xl shadow-2xl border border-slate-200 p-6 space-y-4 max-h-[90vh] overflow-y-auto">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <div
              className={`h-8 w-8 rounded-lg flex items-center justify-center font-bold ${
                isEditing ? "bg-amber-100 text-amber-700" : "bg-sky-100 text-sky-700"
              }`}
            >
              {isEditing ? <Pencil className="h-4 w-4" /> : <WalletIcon className="h-4 w-4" />}
            </div>
            <h3 className="text-base font-bold text-slate-800">
              {isEditing ? "Chỉnh sửa thông tin ví" : "Thêm ví tài chính"}
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="text-slate-400 hover:text-slate-600 transition-colors cursor-pointer"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {error && (
          <div className="flex items-center gap-2 p-2.5 text-xs bg-rose-50 text-rose-700 border border-rose-200 rounded-lg">
            <AlertCircle className="h-4 w-4 shrink-0 text-rose-500" />
            <span>{error}</span>
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-3">
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Tên ví / Tài khoản
            </label>
            <input
              type="text"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Ví dụ: Tiền mặt, Techcombank, MBBank"
              className="w-full px-3 py-2 text-sm bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-sky-500 text-slate-900"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Loại ví</label>
            <select
              value={walletType}
              onChange={(e) => setWalletType(e.target.value)}
              className="w-full px-3 py-2 text-sm bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-sky-500 text-slate-900 font-medium"
            >
              <option value="CASH">Tiền mặt (CASH)</option>
              <option value="BANK">Tài khoản Ngân hàng (BANK)</option>
              <option value="E_WALLET">Ví điện tử (E-WALLET)</option>
              <option value="OTHER">Khác (OTHER)</option>
            </select>
          </div>

          {walletType === "BANK" && (
            <div className="p-3.5 bg-sky-50/70 border border-sky-100 rounded-xl space-y-3">
              <div className="flex items-center gap-1.5 text-xs font-semibold text-sky-800">
                <Building2 className="h-4 w-4 text-sky-600" />
                <span>Thông tin ngân hàng nhận tiền (VietQR)</span>
              </div>

              <div>
                <label className="block text-[11px] font-medium text-slate-600 mb-1">
                  Ngân hàng thụ hưởng
                </label>
                <select
                  value={bankCode}
                  onChange={(e) => setBankCode(e.target.value)}
                  className="w-full px-3 py-2 text-xs bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-sky-500 text-slate-900 font-medium"
                >
                  {banks.map((b) => (
                    <option key={b.code} value={b.code}>
                      {b.short_name} - {b.name}
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <div>
                  <label className="block text-[11px] font-medium text-slate-600 mb-1">
                    Số tài khoản (STK)
                  </label>
                  <input
                    type="text"
                    required
                    value={accountNumber}
                    onChange={(e) => setAccountNumber(e.target.value.replace(/\s+/g, ""))}
                    placeholder="VD: 0011004321..."
                    className="w-full px-3 py-2 text-xs bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-sky-500 text-slate-900 font-mono"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-medium text-slate-600 mb-1">
                    Tên chủ tài khoản
                  </label>
                  <input
                    type="text"
                    required
                    value={accountHolderName}
                    onChange={(e) => setAccountHolderName(e.target.value.toUpperCase())}
                    placeholder="VD: NGUYEN VAN A"
                    className="w-full px-3 py-2 text-xs bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-sky-500 text-slate-900 uppercase font-medium"
                  />
                </div>
              </div>
            </div>
          )}

          {/* Thiết lập vai trò mặc định & công khai */}
          <div className="p-3 bg-slate-50 border border-slate-200/80 rounded-xl space-y-2.5">
            <span className="text-[11px] font-bold text-slate-600 uppercase tracking-wider block">
              Thiết lập Nhận / Chuyển mặc định
            </span>

            {supportsBanking && (
              <label className="flex items-start gap-2.5 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={isDefaultPayout}
                  onChange={(e) => setIsDefaultPayout(e.target.checked)}
                  className="mt-0.5 h-4 w-4 rounded text-emerald-600 focus:ring-emerald-500"
                />
                <div className="text-xs">
                  <span className="font-semibold text-slate-800 flex items-center gap-1">
                    <ArrowDownToLine className="h-3.5 w-3.5 text-emerald-600" />
                    Tài khoản NHẬN tiền mặc định
                  </span>
                  <span className="text-[11px] text-slate-500 block">
                    Tự động dùng để sinh mã VietQR khi bạn bè trả nợ hoặc nhận tiền QR.
                  </span>
                </div>
              </label>
            )}

            <label className="flex items-start gap-2.5 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={isDefaultSpending}
                onChange={(e) => setIsDefaultSpending(e.target.checked)}
                className="mt-0.5 h-4 w-4 rounded text-indigo-600 focus:ring-indigo-500"
              />
              <div className="text-xs">
                <span className="font-semibold text-slate-800 flex items-center gap-1">
                  <ArrowUpFromLine className="h-3.5 w-3.5 text-indigo-600" />
                  Tài khoản CHUYỂN tiền / Chi tiêu mặc định
                </span>
                <span className="text-[11px] text-slate-500 block">
                  Tự động ưu tiên chọn khi bạn quét QR hóa đơn, ghi chi tiêu hoặc đi trả nợ.
                </span>
              </div>
            </label>

            {supportsBanking && (
              <label className="flex items-start gap-2.5 cursor-pointer select-none pt-1 border-t border-slate-200/70">
                <input
                  type="checkbox"
                  checked={isPublicVisible}
                  onChange={(e) => setIsPublicVisible(e.target.checked)}
                  className="mt-0.5 h-4 w-4 rounded text-sky-600 focus:ring-sky-500"
                />
                <div className="text-xs">
                  <span className="font-semibold text-slate-800 flex items-center gap-1">
                    <Globe className="h-3.5 w-3.5 text-sky-600" />
                    Hiển thị trên hồ sơ công khai (/u/@username)
                  </span>
                  <span className="text-[11px] text-slate-500 block">
                    Chỉ hiển thị số tài khoản & mã QR nhận tiền, không bao giờ lộ số dư ví.
                  </span>
                </div>
              </label>
            )}
          </div>

          {!isEditing && (
            <MoneyInput
              id="wallet-opening-balance"
              label="Số dư ban đầu (VND)"
              placeholder="0"
              value={openingBalance}
              onChange={(val) => setOpeningBalance(val)}
            />
          )}

          {/* Chốt lại số dư thực tế / Đặt về 0 đ khi chỉnh sửa ví */}
          {isEditing && walletToEdit && (
            <div className="p-3 bg-amber-50/70 border border-amber-200/80 rounded-xl space-y-2.5">
              <div className="flex items-center justify-between gap-2 text-xs">
                <div>
                  <span className="font-bold text-amber-950 block">Số dư hiện tại trong sổ</span>
                  <span className="font-extrabold text-sm text-slate-900">
                    {walletToEdit.current_balance.toLocaleString("vi-VN")} đ
                  </span>
                </div>
                <div className="flex items-center gap-1.5">
                  {walletToEdit.current_balance !== 0 && (
                    <button
                      type="button"
                      disabled={reconciling}
                      onClick={() => handleReconcileBalance(0)}
                      className="px-2.5 py-1.5 bg-white hover:bg-amber-100 text-amber-800 border border-amber-300 rounded-lg text-[11px] font-bold flex items-center gap-1 cursor-pointer transition"
                    >
                      <RotateCcw className="h-3 w-3" />
                      <span>Đặt về 0 đ</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setShowReconcile(!showReconcile)}
                    className="px-2.5 py-1.5 bg-amber-600 hover:bg-amber-700 text-white rounded-lg text-[11px] font-bold cursor-pointer transition"
                  >
                    {showReconcile ? "Ẩn" : "Chốt số dư"}
                  </button>
                </div>
              </div>

              {showReconcile && (
                <div className="pt-2 border-t border-amber-200/70 space-y-2">
                  <MoneyInput
                    label="Nhập số dư thực tế mới (VND)"
                    value={targetBalance}
                    onChange={setTargetBalance}
                    placeholder="0"
                  />
                  <button
                    type="button"
                    disabled={reconciling}
                    onClick={() => handleReconcileBalance(targetBalance)}
                    className="w-full py-2 bg-amber-600 hover:bg-amber-700 text-white text-xs font-bold rounded-lg flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
                  >
                    {reconciling ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Check className="h-3.5 w-3.5" />
                    )}
                    <span>Cập nhật số dư ví thành {targetBalance.toLocaleString("vi-VN")} đ</span>
                  </button>
                </div>
              )}
            </div>
          )}

          <div className="flex items-center justify-between gap-2 pt-2">
            {isEditing ? (
              <button
                type="button"
                disabled={deleting || loading}
                onClick={handleDeleteWallet}
                className="px-3 py-2 text-xs font-bold text-rose-600 hover:bg-rose-50 border border-rose-200 rounded-lg flex items-center gap-1 transition cursor-pointer disabled:opacity-50"
              >
                {deleting ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Trash2 className="h-3.5 w-3.5" />
                )}
                <span>Xóa ví</span>
              </button>
            ) : (
              <span />
            )}

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-100 rounded-lg transition-colors cursor-pointer"
              >
                Hủy
              </button>
              <button
                type="submit"
                disabled={loading || deleting}
                className={`flex items-center gap-1.5 px-4 py-2 text-white text-xs font-semibold rounded-lg shadow-sm transition-colors disabled:opacity-50 cursor-pointer ${
                  isEditing ? "bg-amber-600 hover:bg-amber-700" : "bg-sky-600 hover:bg-sky-700"
                }`}
              >
                {loading ? (
                  <>
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    <span>Đang lưu...</span>
                  </>
                ) : isEditing ? (
                  <>
                    <Check className="h-3.5 w-3.5" />
                    <span>Lưu thay đổi</span>
                  </>
                ) : (
                  <>
                    <Plus className="h-3.5 w-3.5" />
                    <span>Tạo ví</span>
                  </>
                )}
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}
