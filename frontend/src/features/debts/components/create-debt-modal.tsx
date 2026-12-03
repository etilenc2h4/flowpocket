"use client";

import React, { useState, useEffect } from "react";
import {
  X,
  Plus,
  Loader2,
  AlertCircle,
  User,
  Users,
  Search,
  ChevronDown,
  ChevronUp,
  Check,
  Wallet as WalletIcon,
} from "lucide-react";
import { MoneyInput } from "@/components/ui/money-input";
import { Wallet } from "@/features/personal-finance/types";
import { authService, UserSearchItem } from "@/features/auth/auth-service";
import { debtService } from "../debt-service";

interface CreateDebtModalProps {
  isOpen: boolean;
  wallets: Wallet[];
  onClose: () => void;
  onSuccess: () => void;
}

export function CreateDebtModal({
  isOpen,
  wallets,
  onClose,
  onSuccess,
}: CreateDebtModalProps) {
  const [debtType, setDebtType] = useState<"LENT" | "BORROWED">("LENT");
  const [entryMode, setEntryMode] = useState<"MANUAL" | "P2P">("MANUAL");
  const [counterpartyName, setCounterpartyName] = useState("");
  const [counterpartyPhone, setCounterpartyPhone] = useState("");
  const [searchTerm, setSearchTerm] = useState("");
  const [searchResults, setSearchResults] = useState<UserSearchItem[]>([]);
  const [searching, setSearching] = useState(false);
  const [selectedUser, setSelectedUser] = useState<UserSearchItem | null>(null);
  const [amount, setAmount] = useState<number>(0);
  const [description, setDescription] = useState("");
  const [dueDate, setDueDate] = useState("");
  const [showExtras, setShowExtras] = useState(false);
  const [syncWallet, setSyncWallet] = useState(false);
  const [walletId, setWalletId] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (isOpen && wallets.length > 0) {
      const preferred =
        debtType === "LENT"
          ? wallets.find((w) => w.is_default_spending) || wallets[0]
          : wallets.find((w) => w.is_default_payout) || wallets[0];
      setWalletId(preferred.id);
    }
  }, [isOpen, wallets, debtType]);

  // Debounced P2P user search
  useEffect(() => {
    if (entryMode !== "P2P") return;
    const q = searchTerm.trim();
    if (q.length < 2) {
      setSearchResults([]);
      return;
    }
    const timer = setTimeout(async () => {
      setSearching(true);
      const res = await authService.searchUsers(q);
      if (res.data) {
        setSearchResults(res.data);
      }
      setSearching(false);
    }, 300);
    return () => clearTimeout(timer);
  }, [searchTerm, entryMode]);

  if (!isOpen) return null;

  const resetForm = () => {
    setCounterpartyName("");
    setCounterpartyPhone("");
    setSearchTerm("");
    setSearchResults([]);
    setSelectedUser(null);
    setAmount(0);
    setDescription("");
    setDueDate("");
    setSyncWallet(false);
    setShowExtras(false);
    setError(null);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (!amount || amount <= 0) {
      setError("Vui lòng nhập số tiền lớn hơn 0 đ");
      return;
    }

    if (entryMode === "P2P" && !selectedUser) {
      setError("Vui lòng tìm và chọn bạn bè FlowPocket");
      return;
    }

    if (entryMode === "MANUAL" && !counterpartyName.trim()) {
      setError("Vui lòng nhập tên người vay hoặc người cho vay");
      return;
    }

    setSubmitting(true);
    const res = await debtService.create({
      debt_type: debtType,
      amount,
      counterparty_name: entryMode === "MANUAL" ? counterpartyName.trim() : selectedUser?.display_name,
      counterparty_phone: counterpartyPhone.trim() || null,
      counterparty_user_id: entryMode === "P2P" ? selectedUser?.id : null,
      description: description.trim() || null,
      due_date: dueDate || null,
      wallet_id: syncWallet && walletId ? walletId : null,
      sync_wallet: syncWallet,
    });
    setSubmitting(false);

    if (res.data) {
      resetForm();
      onSuccess();
      onClose();
    } else {
      setError(res.error || "Không thể ghi nhận khoản nợ");
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 backdrop-blur-sm p-4 overflow-y-auto">
      <div className="w-full max-w-md bg-white rounded-2xl shadow-2xl border border-slate-200 p-5 sm:p-6 space-y-4 max-h-[92vh] overflow-y-auto animate-in fade-in zoom-in-95 duration-150">
        <div className="flex items-center justify-between pb-2.5 border-b border-slate-100">
          <div>
            <h3 className="text-base font-bold text-slate-900">Ghi nhanh khoản nợ 1-1</h3>
            <p className="text-[11px] text-slate-500">
              Nguyên tắc 3 giây: Chọn chiều nợ → Tên → Số tiền → Lưu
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

        {error && (
          <div className="p-2.5 text-xs bg-rose-50 text-rose-700 border border-rose-200 rounded-xl flex items-center gap-2">
            <AlertCircle className="h-4 w-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-3.5">
          {/* 1. Chiều nợ: Cần đòi vs Cần trả */}
          <div className="grid grid-cols-2 gap-2 p-1 bg-slate-100 rounded-xl border border-slate-200/80">
            <button
              type="button"
              onClick={() => setDebtType("LENT")}
              className={`py-2 px-2 rounded-lg text-xs font-bold transition cursor-pointer ${
                debtType === "LENT"
                  ? "bg-emerald-600 text-white shadow-xs"
                  : "text-slate-600 hover:text-slate-900"
              }`}
            >
              Cần đòi (Cho vay)
            </button>
            <button
              type="button"
              onClick={() => setDebtType("BORROWED")}
              className={`py-2 px-2 rounded-lg text-xs font-bold transition cursor-pointer ${
                debtType === "BORROWED"
                  ? "bg-rose-600 text-white shadow-xs"
                  : "text-slate-600 hover:text-slate-900"
              }`}
            >
              Cần trả (Đi vay)
            </button>
          </div>

          {/* 2. Hình thức: Thủ công (người ngoài) vs P2P FlowPocket */}
          <div className="flex gap-1.5 text-[11px]">
            <button
              type="button"
              onClick={() => {
                setEntryMode("MANUAL");
                setSelectedUser(null);
              }}
              className={`flex-1 py-1.5 px-2.5 rounded-xl font-semibold border flex items-center justify-center gap-1.5 cursor-pointer transition ${
                entryMode === "MANUAL"
                  ? "bg-sky-50 border-sky-300 text-sky-800"
                  : "bg-white border-slate-200 text-slate-500 hover:bg-slate-50"
              }`}
            >
              <User className="h-3.5 w-3.5" />
              <span>Ghi sổ thủ công</span>
            </button>
            <button
              type="button"
              onClick={() => setEntryMode("P2P")}
              className={`flex-1 py-1.5 px-2.5 rounded-xl font-semibold border flex items-center justify-center gap-1.5 cursor-pointer transition ${
                entryMode === "P2P"
                  ? "bg-indigo-50 border-indigo-300 text-indigo-800"
                  : "bg-white border-slate-200 text-slate-500 hover:bg-slate-50"
              }`}
            >
              <Users className="h-3.5 w-3.5" />
              <span>Bạn FlowPocket (P2P)</span>
            </button>
          </div>

          {/* 3. Tên đối tác hoặc tìm kiếm P2P */}
          {entryMode === "MANUAL" ? (
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                {debtType === "LENT" ? "Tên người vay / mua hộ" : "Tên người bạn vay"}{" "}
                <span className="text-rose-500">*</span>
              </label>
              <input
                type="text"
                required
                autoFocus
                value={counterpartyName}
                onChange={(e) => setCounterpartyName(e.target.value)}
                placeholder="VD: Nam, Chị Linh, Anh Tuấn..."
                maxLength={100}
                className="w-full px-3 py-2 text-sm bg-white border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-sky-500"
              />
            </div>
          ) : (
            <div className="space-y-2">
              <label className="block text-xs font-semibold text-slate-700">
                Tìm bạn bè theo @username hoặc Email <span className="text-rose-500">*</span>
              </label>
              {selectedUser ? (
                <div className="p-2.5 bg-indigo-50 border border-indigo-200 rounded-xl flex items-center justify-between text-xs">
                  <div>
                    <span className="font-bold text-indigo-900 block">
                      {selectedUser.display_name}
                    </span>
                    <span className="text-[11px] text-indigo-600">
                      {selectedUser.username ? `@${selectedUser.username} • ` : ""}
                      {selectedUser.masked_email}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => setSelectedUser(null)}
                    className="text-xs font-semibold text-indigo-600 hover:text-indigo-800 px-2 py-1 rounded-lg hover:bg-indigo-100 cursor-pointer"
                  >
                    Đổi
                  </button>
                </div>
              ) : (
                <div className="space-y-1.5">
                  <div className="relative">
                    <Search className="h-3.5 w-3.5 text-slate-400 absolute left-3 top-2.5" />
                    <input
                      type="text"
                      value={searchTerm}
                      onChange={(e) => setSearchTerm(e.target.value)}
                      placeholder="Nhập @username, email hoặc tên..."
                      className="w-full pl-8 pr-3 py-2 text-xs bg-white border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-indigo-500"
                    />
                  </div>
                  {searching && (
                    <p className="text-[11px] text-slate-400 px-1">Đang tìm kiếm...</p>
                  )}
                  {!searching && searchResults.length > 0 && (
                    <div className="divide-y divide-slate-100 border border-slate-200 rounded-xl overflow-hidden max-h-36 overflow-y-auto">
                      {searchResults.map((u) => (
                        <button
                          key={u.id}
                          type="button"
                          onClick={() => {
                            setSelectedUser(u);
                            setSearchResults([]);
                          }}
                          className="w-full p-2 text-left hover:bg-indigo-50/70 transition flex items-center justify-between text-xs cursor-pointer"
                        >
                          <div>
                            <span className="font-bold text-slate-800 block">
                              {u.display_name}
                            </span>
                            <span className="text-[10px] text-slate-500">
                              {u.username ? `@${u.username} • ` : ""}
                              {u.masked_email}
                            </span>
                          </div>
                          <Check className="h-3.5 w-3.5 text-indigo-500" />
                        </button>
                      ))}
                    </div>
                  )}
                  {!searching && searchTerm.trim().length >= 2 && searchResults.length === 0 && (
                    <p className="text-[11px] text-slate-400 px-1">
                      Không tìm thấy tài khoản phù hợp. Bạn có thể chuyển sang &quot;Ghi sổ thủ công&quot; (không cần họ có app).
                    </p>
                  )}
                </div>
              )}
            </div>
          )}

          {/* 4. Số tiền */}
          <MoneyInput
            id="peer-debt-amount"
            label="Số tiền (VND)"
            required
            placeholder="0"
            value={amount}
            onChange={setAmount}
          />

          {/* 5. Ghi chú nhanh */}
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Lý do / Ghi chú ngắn
            </label>
            <input
              type="text"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="VD: Ăn lẩu cuối tuần, Mua hộ trà sữa, Cho mượn tạm..."
              maxLength={200}
              className="w-full px-3 py-2 text-xs bg-white border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-sky-500"
            />
          </div>

          {/* Tùy chọn mở rộng (Hạn trả, SĐT, Đồng bộ ví) */}
          <div className="pt-1">
            <button
              type="button"
              onClick={() => setShowExtras(!showExtras)}
              className="text-xs font-semibold text-slate-500 hover:text-slate-800 flex items-center gap-1 cursor-pointer"
            >
              {showExtras ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
              <span>Tùy chọn thêm (Hạn trả, SĐT, Đồng bộ số dư ví)</span>
            </button>

            {showExtras && (
              <div className="mt-2.5 p-3 bg-slate-50 border border-slate-200/80 rounded-xl space-y-3">
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                      Hạn thanh toán
                    </label>
                    <input
                      type="date"
                      value={dueDate}
                      onChange={(e) => setDueDate(e.target.value)}
                      className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-200 rounded-lg"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                      SĐT đối tác
                    </label>
                    <input
                      type="tel"
                      value={counterpartyPhone}
                      onChange={(e) => setCounterpartyPhone(e.target.value)}
                      placeholder="09xx..."
                      maxLength={20}
                      className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-200 rounded-lg"
                    />
                  </div>
                </div>

                {wallets.length > 0 && (
                  <div className="space-y-1.5 pt-1 border-t border-slate-200/70">
                    <label className="flex items-center gap-2 text-xs font-semibold text-slate-700 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={syncWallet}
                        onChange={(e) => setSyncWallet(e.target.checked)}
                        className="h-4 w-4 rounded text-sky-600"
                      />
                      <span className="flex items-center gap-1">
                        <WalletIcon className="h-3.5 w-3.5 text-slate-500" />
                        {debtType === "LENT"
                          ? "Tự động trừ tiền khỏi ví của bạn"
                          : "Tự động cộng tiền vào ví của bạn"}
                      </span>
                    </label>
                    {syncWallet && (
                      <select
                        value={walletId}
                        onChange={(e) => setWalletId(e.target.value)}
                        className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-200 rounded-lg"
                      >
                        {wallets.map((w) => (
                          <option key={w.id} value={w.id}>
                            {w.name} ({w.current_balance.toLocaleString("vi-VN")} đ)
                          </option>
                        ))}
                      </select>
                    )}
                  </div>
                )}
              </div>
            )}
          </div>

          <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-100 rounded-xl cursor-pointer"
            >
              Hủy
            </button>
            <button
              type="submit"
              disabled={submitting}
              className={`px-5 py-2.5 text-white text-xs font-bold rounded-xl shadow-xs flex items-center gap-1.5 disabled:opacity-50 cursor-pointer transition ${
                debtType === "LENT"
                  ? "bg-emerald-600 hover:bg-emerald-700"
                  : "bg-rose-600 hover:bg-rose-700"
              }`}
            >
              {submitting ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Plus className="h-4 w-4" />
              )}
              <span>{entryMode === "P2P" ? "Gửi xác nhận P2P" : "Lưu vào sổ nợ"}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
