"use client";

import React, { useState, useEffect, useMemo } from "react";
import {
  X,
  Trash2,
  RotateCcw,
  AlertTriangle,
  Loader2,
  CheckCircle2,
  Sparkles,
  Calendar,
  Wallet as WalletIcon,
  Receipt,
  QrCode,
  BookOpen,
  Tag,
  Bell,
} from "lucide-react";
import { Wallet } from "../types";
import {
  personalFinanceService,
  DataCleanupOptions,
  DataCleanupPreviewResponse,
  CleanupTransactionScope,
} from "../personal-finance-service";

interface DataCleanupModalProps {
  isOpen: boolean;
  wallets: Wallet[];
  onClose: () => void;
  onSuccess: () => void;
}

const DEFAULT_OPTIONS: DataCleanupOptions = {
  clear_transactions: true,
  transaction_scope: "THIS_MONTH",
  from_date: null,
  to_date: null,
  timezone_offset_minutes: 420,
  wallet_ids: null,
  include_group_synced_transactions: false,
  reset_wallet_balances: false,
  delete_wallets: false,
  clear_qr_history: false,
  clear_manual_debts: false,
  clear_custom_categories: false,
  clear_notifications: false,
};

export function DataCleanupModal({
  isOpen,
  wallets,
  onClose,
  onSuccess,
}: DataCleanupModalProps) {
  const [options, setOptions] = useState<DataCleanupOptions>(DEFAULT_OPTIONS);
  const [selectedWalletIds, setSelectedWalletIds] = useState<string[]>([]);
  const [customFrom, setCustomFrom] = useState("");
  const [customTo, setCustomTo] = useState("");
  const [preview, setPreview] = useState<DataCleanupPreviewResponse | null>(null);
  const [loadingPreview, setLoadingPreview] = useState(false);
  const [executing, setExecuting] = useState(false);
  const [confirmStep, setConfirmStep] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  const tzOffset = useMemo(() => {
    if (typeof window === "undefined") return 420;
    return -new Date().getTimezoneOffset();
  }, []);

  const effectivePayload: DataCleanupOptions = useMemo(() => {
    return {
      ...options,
      timezone_offset_minutes: tzOffset,
      wallet_ids: selectedWalletIds.length > 0 ? selectedWalletIds : null,
      from_date:
        options.transaction_scope === "CUSTOM_RANGE" && customFrom
          ? `${customFrom}T00:00:00`
          : null,
      to_date:
        options.transaction_scope === "CUSTOM_RANGE" && customTo
          ? `${customTo}T23:59:59`
          : null,
    };
  }, [options, selectedWalletIds, customFrom, customTo, tzOffset]);

  const hasAnySelection =
    options.clear_transactions ||
    options.reset_wallet_balances ||
    options.delete_wallets ||
    options.clear_qr_history ||
    options.clear_manual_debts ||
    options.clear_custom_categories ||
    options.clear_notifications;

  // Reset modal state on open
  useEffect(() => {
    if (isOpen) {
      setError(null);
      setSuccessMsg(null);
      setConfirmStep(false);
    }
  }, [isOpen]);

  // Live preview whenever options change
  useEffect(() => {
    if (!isOpen || !hasAnySelection) {
      setPreview(null);
      return;
    }
    if (
      options.clear_transactions &&
      options.transaction_scope === "CUSTOM_RANGE" &&
      !customFrom &&
      !customTo
    ) {
      setPreview(null);
      return;
    }

    const timer = setTimeout(async () => {
      setLoadingPreview(true);
      setError(null);
      const res = await personalFinanceService.previewDataCleanup(effectivePayload);
      if (res.data) {
        setPreview(res.data);
      } else if (res.error) {
        setError(res.error);
      }
      setLoadingPreview(false);
    }, 250);

    return () => clearTimeout(timer);
  }, [isOpen, hasAnySelection, effectivePayload, options.clear_transactions, options.transaction_scope, customFrom, customTo]);

  if (!isOpen) return null;

  const applyPreset = (
    preset: "THIS_MONTH" | "RESET_BALANCE" | "FRESH_LEDGER" | "WIPE_ALL"
  ) => {
    setConfirmStep(false);
    setSuccessMsg(null);
    setError(null);
    setSelectedWalletIds([]);

    if (preset === "THIS_MONTH") {
      setOptions({
        ...DEFAULT_OPTIONS,
        clear_transactions: true,
        transaction_scope: "THIS_MONTH",
      });
    } else if (preset === "RESET_BALANCE") {
      setOptions({
        ...DEFAULT_OPTIONS,
        clear_transactions: false,
        reset_wallet_balances: true,
      });
    } else if (preset === "FRESH_LEDGER") {
      setOptions({
        ...DEFAULT_OPTIONS,
        clear_transactions: true,
        transaction_scope: "ALL_TIME",
        reset_wallet_balances: true,
        clear_qr_history: true,
      });
    } else {
      setOptions({
        ...DEFAULT_OPTIONS,
        clear_transactions: true,
        transaction_scope: "ALL_TIME",
        include_group_synced_transactions: false,
        reset_wallet_balances: false,
        delete_wallets: true,
        clear_qr_history: true,
        clear_manual_debts: true,
        clear_custom_categories: true,
        clear_notifications: true,
      });
    }
  };

  const toggleWalletFilter = (id: string) => {
    setConfirmStep(false);
    setSelectedWalletIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  };

  const handleExecute = async () => {
    setError(null);
    setSuccessMsg(null);
    setExecuting(true);
    const res = await personalFinanceService.executeDataCleanup({
      ...effectivePayload,
      confirm: true,
    });
    setExecuting(false);

    if (res.data) {
      setSuccessMsg(res.data.message);
      setConfirmStep(false);
      onSuccess();
      setTimeout(() => {
        onClose();
      }, 900);
    } else {
      setError(res.error || "Không thể dọn dẹp dữ liệu");
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/55 backdrop-blur-sm p-3 sm:p-4 overflow-y-auto">
      <div className="w-full max-w-xl bg-white rounded-3xl shadow-2xl border border-slate-200 p-5 sm:p-6 space-y-4 max-h-[92vh] flex flex-col animate-in fade-in zoom-in-95 duration-150">
        {/* Header */}
        <div className="flex items-center justify-between pb-3 border-b border-slate-100 shrink-0">
          <div className="flex items-center gap-2.5">
            <div className="h-9 w-9 rounded-xl bg-rose-100 text-rose-600 flex items-center justify-center shrink-0">
              <RotateCcw className="h-5 w-5" />
            </div>
            <div>
              <h3 className="text-base font-extrabold text-slate-900 leading-tight">
                Dọn dẹp & Đặt lại sổ ghi chú
              </h3>
              <p className="text-[11px] text-slate-500">
                Chọn chính xác dữ liệu muốn xóa hoặc đặt lại để ghi sổ mới gọn gàng
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 text-slate-400 hover:text-slate-600 rounded-xl hover:bg-slate-100 cursor-pointer"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Scrollable Content */}
        <div className="flex-1 overflow-y-auto space-y-4 pr-1">
          {/* 1. Quick Presets */}
          <div className="space-y-2">
            <span className="text-[11px] font-bold text-slate-500 uppercase tracking-wider flex items-center gap-1">
              <Sparkles className="h-3.5 w-3.5 text-amber-500" />
              Chọn nhanh theo nhu cầu
            </span>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => applyPreset("THIS_MONTH")}
                className="p-2.5 text-left rounded-xl border border-slate-200 hover:border-sky-300 hover:bg-sky-50/50 transition cursor-pointer"
              >
                <span className="text-xs font-bold text-slate-800 block">
                  Xóa giao dịch tháng này
                </span>
                <span className="text-[10px] text-slate-500">
                  Giữ nguyên cấu hình ví & các tháng cũ
                </span>
              </button>

              <button
                type="button"
                onClick={() => applyPreset("RESET_BALANCE")}
                className="p-2.5 text-left rounded-xl border border-slate-200 hover:border-amber-300 hover:bg-amber-50/50 transition cursor-pointer"
              >
                <span className="text-xs font-bold text-slate-800 block">
                  Đặt số dư ví về 0 đ
                </span>
                <span className="text-[10px] text-slate-500">
                  Giữ lịch sử giao dịch, chốt số dư về 0
                </span>
              </button>

              <button
                type="button"
                onClick={() => applyPreset("FRESH_LEDGER")}
                className="p-2.5 text-left rounded-xl border border-slate-200 hover:border-indigo-300 hover:bg-indigo-50/50 transition cursor-pointer"
              >
                <span className="text-xs font-bold text-slate-800 block">
                  Làm mới sổ (Giữ các ví)
                </span>
                <span className="text-[10px] text-slate-500">
                  Xóa giao dịch toàn thời gian + QR + về 0 đ
                </span>
              </button>

              <button
                type="button"
                onClick={() => applyPreset("WIPE_ALL")}
                className="p-2.5 text-left rounded-xl border border-rose-200 bg-rose-50/40 hover:bg-rose-50 transition cursor-pointer"
              >
                <span className="text-xs font-bold text-rose-700 block">
                  Xóa sạch làm lại từ đầu
                </span>
                <span className="text-[10px] text-rose-600/80">
                  Xóa giao dịch, cấu hình ví, sổ nợ thủ công, QR
                </span>
              </button>
            </div>
          </div>

          {/* 2. Optional Wallet Scope Filter */}
          {wallets.length > 0 && (
            <div className="p-3 bg-slate-50 border border-slate-200/80 rounded-2xl space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-bold text-slate-600 flex items-center gap-1">
                  <WalletIcon className="h-3.5 w-3.5 text-slate-500" />
                  Phạm vi ví áp dụng ({selectedWalletIds.length === 0 ? "Tất cả ví" : `${selectedWalletIds.length} ví đã chọn`})
                </span>
                {selectedWalletIds.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setSelectedWalletIds([])}
                    className="text-[11px] font-semibold text-sky-600 hover:underline cursor-pointer"
                  >
                    Chọn tất cả
                  </button>
                )}
              </div>
              <div className="flex flex-wrap gap-1.5">
                {wallets.map((w) => {
                  const active = selectedWalletIds.includes(w.id);
                  return (
                    <button
                      key={w.id}
                      type="button"
                      onClick={() => toggleWalletFilter(w.id)}
                      className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold border transition cursor-pointer ${
                        active
                          ? "bg-slate-900 text-white border-slate-900"
                          : "bg-white text-slate-600 border-slate-200 hover:border-slate-400"
                      }`}
                    >
                      {w.name}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* 3. Granular Checkboxes */}
          <div className="space-y-2.5">
            <span className="text-[11px] font-bold text-slate-500 uppercase tracking-wider block">
              Tùy chọn từng hạng mục dữ liệu
            </span>

            {/* A. Transactions */}
            <div className="p-3.5 bg-white border border-slate-200 rounded-2xl space-y-2.5">
              <label className="flex items-start gap-2.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={options.clear_transactions}
                  onChange={(e) => {
                    setConfirmStep(false);
                    setOptions((p) => ({ ...p, clear_transactions: e.target.checked }));
                  }}
                  className="mt-0.5 h-4 w-4 rounded text-rose-600"
                />
                <div className="text-xs flex-1">
                  <span className="font-bold text-slate-800 flex items-center gap-1.5">
                    <Receipt className="h-3.5 w-3.5 text-rose-500" />
                    Xóa lịch sử giao dịch (Thu / Chi / Chuyển ví)
                  </span>
                  <span className="text-[11px] text-slate-500 block">
                    Số dư ví sẽ tự động tính lại theo các giao dịch còn giữ.
                  </span>
                </div>
              </label>

              {options.clear_transactions && (
                <div className="pl-6 space-y-2.5 pt-1 border-t border-slate-100">
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
                    {(
                      [
                        { key: "THIS_MONTH", label: "Tháng này" },
                        { key: "LAST_MONTH", label: "Tháng trước" },
                        { key: "CUSTOM_RANGE", label: "Tùy chọn ngày" },
                        { key: "ALL_TIME", label: "Toàn thời gian" },
                      ] as { key: CleanupTransactionScope; label: string }[]
                    ).map((s) => (
                      <button
                        key={s.key}
                        type="button"
                        onClick={() => {
                          setConfirmStep(false);
                          setOptions((p) => ({ ...p, transaction_scope: s.key }));
                        }}
                        className={`py-1.5 px-2 rounded-lg text-[11px] font-bold border transition cursor-pointer ${
                          options.transaction_scope === s.key
                            ? "bg-rose-600 text-white border-rose-600"
                            : "bg-slate-50 text-slate-600 border-slate-200 hover:bg-slate-100"
                        }`}
                      >
                        {s.label}
                      </button>
                    ))}
                  </div>

                  {options.transaction_scope === "CUSTOM_RANGE" && (
                    <div className="grid grid-cols-2 gap-2">
                      <div>
                        <label className="block text-[10px] font-semibold text-slate-500 mb-0.5 flex items-center gap-1">
                          <Calendar className="h-3 w-3" /> Từ ngày
                        </label>
                        <input
                          type="date"
                          value={customFrom}
                          onChange={(e) => setCustomFrom(e.target.value)}
                          className="w-full px-2.5 py-1.5 text-xs border border-slate-200 rounded-lg"
                        />
                      </div>
                      <div>
                        <label className="block text-[10px] font-semibold text-slate-500 mb-0.5 flex items-center gap-1">
                          <Calendar className="h-3 w-3" /> Đến ngày
                        </label>
                        <input
                          type="date"
                          value={customTo}
                          onChange={(e) => setCustomTo(e.target.value)}
                          className="w-full px-2.5 py-1.5 text-xs border border-slate-200 rounded-lg"
                        />
                      </div>
                    </div>
                  )}

                  <label className="flex items-center gap-2 text-[11px] text-slate-600 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={Boolean(options.include_group_synced_transactions)}
                      onChange={(e) =>
                        setOptions((p) => ({
                          ...p,
                          include_group_synced_transactions: e.target.checked,
                        }))
                      }
                      className="h-3.5 w-3.5 rounded text-rose-600"
                    />
                    <span>Xóa luôn dòng giao dịch cá nhân đồng bộ từ Chi tiêu nhóm (không xóa dữ liệu trong Nhóm)</span>
                  </label>
                </div>
              )}
            </div>

            {/* B. Reset Wallet Balances */}
            <label className="p-3 bg-white border border-slate-200 rounded-2xl flex items-start gap-2.5 cursor-pointer">
              <input
                type="checkbox"
                checked={options.reset_wallet_balances}
                disabled={options.delete_wallets}
                onChange={(e) => {
                  setConfirmStep(false);
                  setOptions((p) => ({ ...p, reset_wallet_balances: e.target.checked }));
                }}
                className="mt-0.5 h-4 w-4 rounded text-amber-600"
              />
              <div className="text-xs">
                <span className="font-bold text-slate-800 block">
                  Đặt lại số dư các ví về 0 đ (giữ tên & STK ngân hàng)
                </span>
                <span className="text-[11px] text-slate-500">
                  Đưa số dư hiện tại của các ví đã chọn về đúng 0 đ để bạn nhập số dư thực tế mới.
                </span>
              </div>
            </label>

            {/* C. Delete Wallet Configs */}
            <label className="p-3 bg-white border border-slate-200 rounded-2xl flex items-start gap-2.5 cursor-pointer">
              <input
                type="checkbox"
                checked={options.delete_wallets}
                onChange={(e) => {
                  setConfirmStep(false);
                  setOptions((p) => ({
                    ...p,
                    delete_wallets: e.target.checked,
                    reset_wallet_balances: e.target.checked ? false : p.reset_wallet_balances,
                  }));
                }}
                className="mt-0.5 h-4 w-4 rounded text-rose-600"
              />
              <div className="text-xs">
                <span className="font-bold text-rose-700 block">
                  Xóa toàn bộ cấu hình các ví đã chọn (kèm giao dịch bên trong)
                </span>
                <span className="text-[11px] text-slate-500">
                  Nếu xóa hết tất cả ví, hệ thống sẽ tự tạo lại 1 ví &quot;Tiền mặt&quot; trống (0 đ).
                </span>
              </div>
            </label>

            {/* D. Compact grid for QR, Manual Debts, Custom Categories, Notifications */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <label className="p-3 bg-white border border-slate-200 rounded-2xl flex items-start gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={options.clear_qr_history}
                  onChange={(e) => {
                    setConfirmStep(false);
                    setOptions((p) => ({ ...p, clear_qr_history: e.target.checked }));
                  }}
                  className="mt-0.5 h-4 w-4 rounded text-rose-600"
                />
                <div className="text-xs">
                  <span className="font-bold text-slate-800 flex items-center gap-1">
                    <QrCode className="h-3.5 w-3.5 text-indigo-500" />
                    Lịch sử QR & Chờ xác nhận
                  </span>
                  <span className="text-[10px] text-slate-500">Xóa yêu cầu QR nhận/chi & đối soát</span>
                </div>
              </label>

              <label className="p-3 bg-white border border-slate-200 rounded-2xl flex items-start gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={options.clear_manual_debts}
                  onChange={(e) => {
                    setConfirmStep(false);
                    setOptions((p) => ({ ...p, clear_manual_debts: e.target.checked }));
                  }}
                  className="mt-0.5 h-4 w-4 rounded text-rose-600"
                />
                <div className="text-xs">
                  <span className="font-bold text-slate-800 flex items-center gap-1">
                    <BookOpen className="h-3.5 w-3.5 text-emerald-600" />
                    Sổ nợ 1-1 thủ công
                  </span>
                  <span className="text-[10px] text-slate-500">Giữ nguyên nợ P2P hai chiều đang mở</span>
                </div>
              </label>

              <label className="p-3 bg-white border border-slate-200 rounded-2xl flex items-start gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={options.clear_custom_categories}
                  onChange={(e) => {
                    setConfirmStep(false);
                    setOptions((p) => ({ ...p, clear_custom_categories: e.target.checked }));
                  }}
                  className="mt-0.5 h-4 w-4 rounded text-rose-600"
                />
                <div className="text-xs">
                  <span className="font-bold text-slate-800 flex items-center gap-1">
                    <Tag className="h-3.5 w-3.5 text-sky-600" />
                    Danh mục tự tạo
                  </span>
                  <span className="text-[10px] text-slate-500">Giữ lại danh mục mặc định hệ thống</span>
                </div>
              </label>

              <label className="p-3 bg-white border border-slate-200 rounded-2xl flex items-start gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={options.clear_notifications}
                  onChange={(e) => {
                    setConfirmStep(false);
                    setOptions((p) => ({ ...p, clear_notifications: e.target.checked }));
                  }}
                  className="mt-0.5 h-4 w-4 rounded text-rose-600"
                />
                <div className="text-xs">
                  <span className="font-bold text-slate-800 flex items-center gap-1">
                    <Bell className="h-3.5 w-3.5 text-amber-500" />
                    Lịch sử thông báo
                  </span>
                  <span className="text-[10px] text-slate-500">Xóa sạch danh sách chuông thông báo</span>
                </div>
              </label>
            </div>
          </div>

          {/* 4. Live Preview Summary Box */}
          {hasAnySelection && (
            <div className="p-3.5 bg-amber-50/80 border border-amber-200 rounded-2xl space-y-2 text-xs">
              <div className="flex items-center justify-between font-bold text-amber-900">
                <span className="flex items-center gap-1.5">
                  <AlertTriangle className="h-4 w-4 text-amber-600" />
                  Xem trước tác động (không thể hoàn tác)
                </span>
                {loadingPreview && <Loader2 className="h-3.5 w-3.5 animate-spin text-amber-600" />}
              </div>
              {preview ? (
                <div className="flex flex-wrap gap-1.5 text-[11px]">
                  {preview.transactions_affected > 0 && (
                    <span className="px-2 py-0.5 bg-white border border-amber-200 rounded-lg font-bold text-rose-700">
                      {preview.transactions_affected} giao dịch {preview.scope_label ? `(${preview.scope_label})` : ""}
                    </span>
                  )}
                  {preview.wallets_balance_reset > 0 && (
                    <span className="px-2 py-0.5 bg-white border border-amber-200 rounded-lg font-bold text-amber-800">
                      Đặt lại số dư {preview.wallets_balance_reset} ví → 0 đ
                    </span>
                  )}
                  {preview.wallets_deleted > 0 && (
                    <span className="px-2 py-0.5 bg-white border border-amber-200 rounded-lg font-bold text-rose-700">
                      Xóa {preview.wallets_deleted} ví
                    </span>
                  )}
                  {preview.qr_records_affected > 0 && (
                    <span className="px-2 py-0.5 bg-white border border-amber-200 rounded-lg font-bold text-slate-700">
                      {preview.qr_records_affected} bản ghi QR
                    </span>
                  )}
                  {preview.manual_debts_affected > 0 && (
                    <span className="px-2 py-0.5 bg-white border border-amber-200 rounded-lg font-bold text-slate-700">
                      {preview.manual_debts_affected} khoản nợ thủ công
                    </span>
                  )}
                  {preview.custom_categories_affected > 0 && (
                    <span className="px-2 py-0.5 bg-white border border-amber-200 rounded-lg font-bold text-slate-700">
                      {preview.custom_categories_affected} danh mục tự tạo
                    </span>
                  )}
                  {preview.notifications_affected > 0 && (
                    <span className="px-2 py-0.5 bg-white border border-amber-200 rounded-lg font-bold text-slate-700">
                      {preview.notifications_affected} thông báo
                    </span>
                  )}
                  {preview.total_items_affected === 0 && (
                    <span className="text-slate-500">
                      Không có dữ liệu nào khớp với các mục bạn đã chọn.
                    </span>
                  )}
                </div>
              ) : (
                <p className="text-[11px] text-amber-800/80">
                  Đang tính số lượng bản ghi bị ảnh hưởng...
                </p>
              )}
            </div>
          )}

          {error && (
            <div className="p-2.5 bg-rose-50 border border-rose-200 rounded-xl text-xs text-rose-700">
              {error}
            </div>
          )}
          {successMsg && (
            <div className="p-2.5 bg-emerald-50 border border-emerald-200 rounded-xl text-xs text-emerald-700 font-semibold flex items-center gap-1.5">
              <CheckCircle2 className="h-4 w-4 shrink-0" />
              <span>{successMsg}</span>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="pt-3 border-t border-slate-100 flex items-center justify-between gap-2 shrink-0">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-100 rounded-xl cursor-pointer"
          >
            Đóng
          </button>

          {!confirmStep ? (
            <button
              type="button"
              disabled={!hasAnySelection || loadingPreview || executing || (preview !== null && preview.total_items_affected === 0)}
              onClick={() => setConfirmStep(true)}
              className="px-5 py-2.5 bg-rose-600 hover:bg-rose-700 disabled:bg-slate-200 disabled:text-slate-400 text-white text-xs font-bold rounded-xl flex items-center gap-1.5 cursor-pointer transition"
            >
              <Trash2 className="h-4 w-4" />
              <span>Tiếp tục dọn dữ liệu</span>
            </button>
          ) : (
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setConfirmStep(false)}
                className="px-3 py-2 text-xs font-semibold text-slate-600 bg-slate-100 hover:bg-slate-200 rounded-xl cursor-pointer"
              >
                Quay lại
              </button>
              <button
                type="button"
                disabled={executing}
                onClick={handleExecute}
                className="px-5 py-2.5 bg-rose-700 hover:bg-rose-800 text-white text-xs font-extrabold rounded-xl flex items-center gap-1.5 shadow-sm disabled:opacity-50 cursor-pointer transition"
              >
                {executing ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Trash2 className="h-4 w-4" />
                )}
                <span>Xác nhận xóa ngay!</span>
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
