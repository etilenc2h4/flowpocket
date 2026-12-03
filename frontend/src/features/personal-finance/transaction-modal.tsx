"use client";

import React, { useState, useEffect } from "react";
import { personalFinanceService } from "./personal-finance-service";
import { Wallet, Category } from "./types";
import {
  X,
  Loader2,
  AlertCircle,
  PlusCircle,
  TrendingDown,
  TrendingUp,
  Tag,
  Wallet as WalletIcon,
  Calendar,
  Plus,
  Check,
} from "lucide-react";
import { MoneyInput } from "@/components/ui/money-input";

interface TransactionModalProps {
  isOpen: boolean;
  wallets: Wallet[];
  categories: Category[];
  onClose: () => void;
  onSuccess: () => void;
}

export function TransactionModal({
  isOpen,
  wallets,
  categories,
  onClose,
  onSuccess,
}: TransactionModalProps) {
  const getNowLocalString = () => {
    const now = new Date();
    const offset = now.getTimezoneOffset();
    const localDate = new Date(now.getTime() - offset * 60 * 1000);
    return localDate.toISOString().slice(0, 16);
  };

  const [txType, setTxType] = useState<"EXPENSE" | "INCOME">("EXPENSE");
  const [walletId, setWalletId] = useState("");
  const [categoryId, setCategoryId] = useState("");
  const [localCategories, setLocalCategories] = useState<Category[]>(categories);
  const [addingCategory, setAddingCategory] = useState(false);
  const [newCategoryName, setNewCategoryName] = useState("");
  const [creatingCat, setCreatingCat] = useState(false);
  const [amount, setAmount] = useState<number>(0);
  const [description, setDescription] = useState("");
  const [transactionDate, setTransactionDate] = useState<string>(getNowLocalString());
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setLocalCategories(categories);
  }, [categories]);

  // Ưu tiên chọn ví chi tiêu mặc định cho EXPENSE hoặc ví nhận tiền mặc định cho INCOME
  useEffect(() => {
    if (!isOpen || wallets.length === 0) return;
    const preferred =
      txType === "EXPENSE"
        ? wallets.find((w) => w.is_default_spending) || wallets[0]
        : wallets.find((w) => w.is_default_payout) || wallets[0];
    setWalletId(preferred.id);
  }, [isOpen, wallets, txType]);

  if (!isOpen) return null;

  const filteredCategories = localCategories.filter((c) => c.kind === txType);

  const handleQuickCreateCategory = async () => {
    const trimmed = newCategoryName.trim();
    if (!trimmed) return;
    setCreatingCat(true);
    setError(null);
    const res = await personalFinanceService.createCategory({
      name: trimmed,
      kind: txType,
    });
    setCreatingCat(false);
    if (res.data) {
      setLocalCategories((prev) => [...prev, res.data!]);
      setCategoryId(res.data.id);
      setNewCategoryName("");
      setAddingCategory(false);
    } else {
      setError(res.error || "Không thể tạo danh mục mới");
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (!amount || amount <= 0) {
      setError("Số tiền phải lớn hơn 0 VND");
      return;
    }
    if (!walletId) {
      setError("Vui lòng chọn ví thanh toán");
      return;
    }

    setLoading(true);
    const txDateIso = transactionDate
      ? new Date(transactionDate).toISOString()
      : new Date().toISOString();

    const res = await personalFinanceService.createTransaction({
      wallet_id: walletId,
      transaction_type: txType,
      amount: amount,
      category_id: categoryId || null,
      description: description.trim() || null,
      transaction_date: txDateIso,
    });

    setLoading(false);
    if (res.data) {
      setAmount(0);
      setDescription("");
      setCategoryId("");
      setAddingCategory(false);
      setNewCategoryName("");
      setTransactionDate(getNowLocalString());
      onSuccess();
      onClose();
    } else {
      setError(res.error || "Không thể lưu giao dịch cá nhân");
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 backdrop-blur-sm p-4 overflow-y-auto">
      <div className="w-full max-w-md bg-white rounded-2xl shadow-2xl border border-slate-200 p-5 sm:p-6 space-y-4 max-h-[90vh] overflow-y-auto animate-in fade-in zoom-in-95 duration-150">
        {/* Header */}
        <div className="flex items-center justify-between pb-3 border-b border-slate-100">
          <div>
            <h3 className="text-base font-bold text-slate-800">Ghi nhận giao dịch cá nhân</h3>
            <p className="text-xs text-slate-500">
              Quản lý dòng tiền thu và chi cho riêng bạn
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="text-slate-400 hover:text-slate-600 p-1 rounded-lg hover:bg-slate-100 transition-colors cursor-pointer"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Error Alert */}
        {error && (
          <div className="flex items-center gap-2 p-2.5 text-xs bg-rose-50 text-rose-700 border border-rose-200 rounded-xl">
            <AlertCircle className="h-4 w-4 shrink-0 text-rose-500" />
            <span>{error}</span>
          </div>
        )}

        {/* Form Body */}
        <form onSubmit={handleSubmit} className="space-y-4">
          {/* Switcher Thu nhập vs Chi tiêu */}
          <div className="flex p-1 bg-slate-100 rounded-xl border border-slate-200/80 text-xs font-bold">
            <button
              type="button"
              onClick={() => {
                setTxType("EXPENSE");
                setCategoryId("");
                setAddingCategory(false);
              }}
              className={`flex-1 py-2 rounded-lg transition-all flex items-center justify-center gap-1.5 cursor-pointer ${
                txType === "EXPENSE"
                  ? "bg-white text-rose-600 shadow-xs"
                  : "text-slate-500 hover:text-slate-800"
              }`}
            >
              <TrendingDown className="h-4 w-4" />
              <span>Chi tiêu (-)</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setTxType("INCOME");
                setCategoryId("");
                setAddingCategory(false);
              }}
              className={`flex-1 py-2 rounded-lg transition-all flex items-center justify-center gap-1.5 cursor-pointer ${
                txType === "INCOME"
                  ? "bg-white text-emerald-600 shadow-xs"
                  : "text-slate-500 hover:text-slate-800"
              }`}
            >
              <TrendingUp className="h-4 w-4" />
              <span>Thu nhập (+)</span>
            </button>
          </div>

          <MoneyInput
            id="personal-tx-amount"
            label="Số tiền (VND)"
            required
            placeholder="0"
            value={amount}
            onChange={(val) => setAmount(val)}
          />

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1 flex items-center gap-1.5">
              <WalletIcon className="h-3.5 w-3.5 text-slate-500" />
              <span>
                Ví giao dịch <span className="text-rose-500">*</span>
              </span>
            </label>
            <select
              value={walletId}
              onChange={(e) => setWalletId(e.target.value)}
              className="w-full px-3 py-2 text-sm bg-white border border-slate-200 rounded-xl focus:outline-hidden focus:ring-2 focus:ring-sky-500 text-slate-900 font-medium"
            >
              {wallets.map((w) => (
                <option key={w.id} value={w.id}>
                  {w.name}
                  {w.is_default_spending && txType === "EXPENSE" ? " ★Chi tiêu" : ""}
                  {w.is_default_payout && txType === "INCOME" ? " ★Nhận tiền" : ""} (
                  {w.current_balance.toLocaleString("vi-VN")} đ)
                </option>
              ))}
            </select>
          </div>

          {/* Chọn danh mục + Nút Thêm nhanh danh mục */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <label className="text-xs font-semibold text-slate-700 flex items-center gap-1.5">
                <Tag className="h-3.5 w-3.5 text-slate-500" />
                <span>Danh mục phân loại</span>
              </label>
              <button
                type="button"
                onClick={() => setAddingCategory(!addingCategory)}
                className="text-[11px] font-bold text-sky-600 hover:text-sky-700 flex items-center gap-0.5 cursor-pointer"
              >
                <Plus className="h-3 w-3" />
                <span>{addingCategory ? "Đóng" : "Thêm danh mục"}</span>
              </button>
            </div>

            {addingCategory && (
              <div className="flex items-center gap-1.5 p-2 bg-sky-50 border border-sky-200 rounded-xl">
                <input
                  type="text"
                  value={newCategoryName}
                  onChange={(e) => setNewCategoryName(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") {
                      e.preventDefault();
                      handleQuickCreateCategory();
                    }
                  }}
                  placeholder="VD: Nuôi mèo, Sửa xe, Đám cưới..."
                  maxLength={60}
                  className="flex-1 px-2.5 py-1.5 text-xs bg-white border border-sky-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-sky-500"
                />
                <button
                  type="button"
                  disabled={creatingCat || !newCategoryName.trim()}
                  onClick={handleQuickCreateCategory}
                  className="px-2.5 py-1.5 bg-sky-600 hover:bg-sky-700 text-white text-xs font-bold rounded-lg disabled:opacity-50 flex items-center gap-1 cursor-pointer"
                >
                  {creatingCat ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Check className="h-3.5 w-3.5" />
                  )}
                  <span>Tạo</span>
                </button>
              </div>
            )}

            <select
              value={categoryId}
              onChange={(e) => setCategoryId(e.target.value)}
              className="w-full px-3 py-2 text-sm bg-white border border-slate-200 rounded-xl focus:outline-hidden focus:ring-2 focus:ring-sky-500 text-slate-900"
            >
              <option value="">-- Không phân loại --</option>
              {filteredCategories.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name} {!c.is_system ? "(Tự tạo)" : ""}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Ghi chú / Diễn giải
            </label>
            <input
              type="text"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="VD: Cà phê sáng, Đổ xăng xe, Mua sách..."
              className="w-full px-3 py-2 text-sm bg-white border border-slate-200 rounded-xl focus:outline-hidden focus:ring-2 focus:ring-sky-500 text-slate-900"
            />
          </div>

          <div>
            <div className="flex items-center justify-between mb-1">
              <label className="text-xs font-semibold text-slate-700 flex items-center gap-1.5">
                <Calendar className="h-3.5 w-3.5 text-slate-500" />
                <span>Thời gian giao dịch</span>
              </label>
              <button
                type="button"
                onClick={() => setTransactionDate(getNowLocalString())}
                className="text-[11px] text-sky-600 hover:text-sky-700 font-semibold cursor-pointer"
              >
                Bây giờ
              </button>
            </div>
            <input
              type="datetime-local"
              value={transactionDate}
              onChange={(e) => setTransactionDate(e.target.value)}
              className="w-full px-3 py-2 text-sm bg-white border border-slate-200 rounded-xl focus:outline-hidden focus:ring-2 focus:ring-sky-500 text-slate-900"
            />
          </div>

          <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
            <button
              type="button"
              onClick={onClose}
              disabled={loading}
              className="px-4 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-100 rounded-xl transition cursor-pointer"
            >
              Hủy
            </button>
            <button
              type="submit"
              disabled={loading}
              className="flex items-center gap-1.5 px-5 py-2.5 bg-sky-600 hover:bg-sky-700 text-white text-xs font-bold rounded-xl shadow-xs transition disabled:opacity-50 cursor-pointer"
            >
              {loading ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  <span>Đang lưu...</span>
                </>
              ) : (
                <>
                  <PlusCircle className="h-4 w-4" />
                  <span>Lưu giao dịch</span>
                </>
              )}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
