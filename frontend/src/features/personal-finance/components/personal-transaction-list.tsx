"use client";

import React, { useState } from "react";
import {
  Clock,
  ArrowLeftRight,
  ArrowDownLeft,
  ArrowUpRight,
  Scissors,
  Pencil,
  Trash2,
  CheckSquare,
  X,
  Loader2,
} from "lucide-react";
import { Transaction } from "../types";
import { personalFinanceService } from "../personal-finance-service";

interface PersonalTransactionListProps {
  displayedTransactions: Transaction[];
  filteredTotalExpense: number;
  filteredTotalIncome: number;
  hasActiveFilters: boolean;
  onResetFilters: () => void;
  onEditOrSplitTransaction?: (tx: Transaction) => void;
  onTransactionDeleted?: () => void;
  formatVND: (amount: number) => string;
  formatAuditDateTime: (dt: string) => string;
  formatFullAuditTimestamp: (dt: string) => string;
}

const PROTECTED_GROUP_SOURCES = new Set([
  "GROUP_EXPENSE",
  "GROUP_SETTLEMENT",
  "GROUP_FUND",
  "GROUP_EXPENSE_REFUND",
]);

function isTransactionDeletable(tx: Transaction): boolean {
  if (tx.source_type && PROTECTED_GROUP_SOURCES.has(tx.source_type)) return false;
  if (tx.transaction_type.startsWith("GROUP_") || tx.transaction_type.startsWith("FUND_")) {
    return false;
  }
  return true;
}

export function PersonalTransactionList({
  displayedTransactions,
  filteredTotalExpense,
  filteredTotalIncome,
  hasActiveFilters,
  onResetFilters,
  onEditOrSplitTransaction,
  onTransactionDeleted,
  formatVND,
  formatAuditDateTime,
  formatFullAuditTimestamp,
}: PersonalTransactionListProps) {
  const [selectMode, setSelectMode] = useState(false);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [bulkDeleting, setBulkDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  const deletableTxs = displayedTransactions.filter(isTransactionDeletable);

  const toggleSelect = (id: string) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  };

  const handleDeleteSingle = async (tx: Transaction) => {
    const isTransfer = tx.transaction_type.startsWith("TRANSFER");
    const msg = isTransfer
      ? `Xóa cặp giao dịch chuyển ví ${formatVND(tx.amount)}? Số dư cả 2 ví sẽ tự động tính lại.`
      : `Xóa giao dịch "${tx.description || tx.category_name || formatVND(tx.amount)}" (${formatVND(
          tx.amount
        )})? Số dư ví sẽ tự động cập nhật lại.`;
    if (!confirm(msg)) return;

    setDeleteError(null);
    setDeletingId(tx.id);
    const res = await personalFinanceService.deleteTransaction(tx.id);
    setDeletingId(null);
    if (res.data) {
      onTransactionDeleted?.();
    } else {
      setDeleteError(res.error || "Không thể xóa giao dịch");
    }
  };

  const handleBulkDelete = async () => {
    if (selectedIds.length === 0) return;
    if (
      !confirm(
        `Xóa vĩnh viễn ${selectedIds.length} giao dịch đã chọn? Số dư ví sẽ tự động được tính lại.`
      )
    ) {
      return;
    }

    setDeleteError(null);
    setBulkDeleting(true);
    const res = await personalFinanceService.bulkDeleteTransactions(selectedIds);
    setBulkDeleting(false);
    if (res.data) {
      setSelectedIds([]);
      setSelectMode(false);
      onTransactionDeleted?.();
    } else {
      setDeleteError(res.error || "Không thể xóa hàng loạt giao dịch");
    }
  };

  return (
    <div className="space-y-2.5 pt-1">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between px-1 gap-1.5 sm:gap-2">
        <div className="flex items-center gap-2">
          <span className="text-xs font-bold text-slate-700 uppercase tracking-wider flex items-center gap-1.5 shrink-0">
            <Clock className="h-3.5 w-3.5 text-slate-500" />
            <span>Giao dịch gần đây ({displayedTransactions.length})</span>
          </span>

          {deletableTxs.length > 0 && onTransactionDeleted && (
            <button
              type="button"
              onClick={() => {
                setSelectMode(!selectMode);
                setSelectedIds([]);
                setDeleteError(null);
              }}
              className={`text-[11px] font-semibold px-2 py-0.5 rounded-lg border transition flex items-center gap-1 cursor-pointer ${
                selectMode
                  ? "bg-rose-50 text-rose-700 border-rose-200"
                  : "bg-white text-slate-500 hover:text-slate-800 border-slate-200"
              }`}
            >
              {selectMode ? (
                <>
                  <X className="h-3 w-3" />
                  <span>Hủy chọn</span>
                </>
              ) : (
                <>
                  <CheckSquare className="h-3 w-3" />
                  <span>Chọn xóa</span>
                </>
              )}
            </button>
          )}
        </div>

        {/* Quick stats for current filtered list */}
        <div className="flex items-center gap-2.5 text-[11px] whitespace-nowrap overflow-x-auto">
          {filteredTotalExpense > 0 && (
            <span className="text-rose-600 font-bold whitespace-nowrap">
              Chi: -{formatVND(filteredTotalExpense)}
            </span>
          )}
          {filteredTotalExpense > 0 && filteredTotalIncome > 0 && (
            <span className="text-slate-200">•</span>
          )}
          {filteredTotalIncome > 0 && (
            <span className="text-emerald-600 font-bold whitespace-nowrap">
              Thu: +{formatVND(filteredTotalIncome)}
            </span>
          )}
        </div>
      </div>

      {/* Bulk Delete Action Bar */}
      {selectMode && (
        <div className="p-2.5 bg-rose-50/80 border border-rose-200 rounded-xl flex items-center justify-between gap-2 text-xs">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() =>
                setSelectedIds(
                  selectedIds.length === deletableTxs.length
                    ? []
                    : deletableTxs.map((t) => t.id)
                )
              }
              className="px-2.5 py-1 bg-white border border-rose-200 text-rose-700 font-bold rounded-lg text-[11px] cursor-pointer"
            >
              {selectedIds.length === deletableTxs.length ? "Bỏ chọn hết" : "Chọn tất cả"}
            </button>
            <span className="text-rose-800 font-semibold">
              Đã chọn {selectedIds.length} / {deletableTxs.length}
            </span>
          </div>

          <button
            type="button"
            disabled={selectedIds.length === 0 || bulkDeleting}
            onClick={handleBulkDelete}
            className="px-3 py-1.5 bg-rose-600 hover:bg-rose-700 disabled:opacity-40 text-white font-bold rounded-lg text-[11px] flex items-center gap-1 cursor-pointer"
          >
            {bulkDeleting ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Trash2 className="h-3.5 w-3.5" />
            )}
            <span>Xóa đã chọn</span>
          </button>
        </div>
      )}

      {deleteError && (
        <div className="p-2.5 text-xs bg-rose-50 text-rose-700 border border-rose-200 rounded-xl">
          {deleteError}
        </div>
      )}

      {displayedTransactions.length === 0 ? (
        <div className="p-8 text-center border border-slate-200 rounded-xl bg-slate-50 text-xs text-slate-400 space-y-1">
          <p>Không có giao dịch nào phù hợp với bộ lọc.</p>
          {hasActiveFilters && (
            <button
              onClick={onResetFilters}
              className="text-sky-600 hover:underline font-semibold mt-1 cursor-pointer"
            >
              Xóa bộ lọc để xem tất cả
            </button>
          )}
        </div>
      ) : (
        <div className="divide-y divide-slate-100 border border-slate-200/90 rounded-2xl bg-white overflow-hidden shadow-2xs">
          {displayedTransactions.map((tx) => {
            const isIncome =
              tx.transaction_type === "INCOME" ||
              tx.transaction_type === "TRANSFER_IN" ||
              tx.transaction_type === "GROUP_SETTLEMENT_RECEIVED" ||
              tx.transaction_type === "FUND_WITHDRAWAL" ||
              tx.transaction_type === "DEBT_BORROWED" ||
              tx.transaction_type === "DEBT_REPAYMENT_RECEIVED" ||
              tx.transaction_type === "ADJUSTMENT_IN";
            const isTransfer = tx.transaction_type.startsWith("TRANSFER");
            const isAdjustment = tx.transaction_type.startsWith("ADJUSTMENT_");
            const isPeerDebt =
              tx.transaction_type.startsWith("DEBT_") ||
              tx.source_type === "PEER_DEBT" ||
              tx.source_type === "PEER_DEBT_SETTLEMENT";
            const isGroupExpense = tx.source_type === "GROUP_EXPENSE";
            const isGroupSettlement =
              tx.source_type === "GROUP_SETTLEMENT" ||
              tx.transaction_type.startsWith("GROUP_SETTLEMENT");
            const isFund =
              tx.transaction_type.startsWith("FUND_") ||
              tx.source_type === "GROUP_FUND";
            const canEditOrSplit =
              (tx.transaction_type === "EXPENSE" || tx.transaction_type === "INCOME") &&
              Boolean(onEditOrSplitTransaction);
            const canDelete = isTransactionDeletable(tx) && Boolean(onTransactionDeleted);
            const isChecked = selectedIds.includes(tx.id);

            return (
              <div
                key={tx.id}
                className={`p-3 hover:bg-slate-50/80 transition-colors text-xs space-y-1.5 ${
                  isChecked ? "bg-rose-50/40" : ""
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2.5 min-w-0">
                    {selectMode && (
                      <input
                        type="checkbox"
                        disabled={!canDelete}
                        checked={isChecked}
                        onChange={() => toggleSelect(tx.id)}
                        className="h-4 w-4 rounded text-rose-600 shrink-0 cursor-pointer disabled:opacity-30"
                      />
                    )}
                    <div
                      className={`h-7 w-7 rounded-lg flex items-center justify-center shrink-0 ${
                        isTransfer
                          ? "bg-indigo-50 text-indigo-600"
                          : isAdjustment
                          ? "bg-amber-50 text-amber-600"
                          : isPeerDebt
                          ? "bg-teal-50 text-teal-600"
                          : isFund
                          ? "bg-purple-50 text-purple-600"
                          : isGroupSettlement
                          ? "bg-amber-50 text-amber-600"
                          : isIncome
                          ? "bg-emerald-50 text-emerald-600"
                          : "bg-rose-50 text-rose-600"
                      }`}
                    >
                      {isTransfer ? (
                        <ArrowLeftRight className="h-3.5 w-3.5" />
                      ) : isIncome ? (
                        <ArrowDownLeft className="h-3.5 w-3.5" />
                      ) : (
                        <ArrowUpRight className="h-3.5 w-3.5" />
                      )}
                    </div>
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span className="font-semibold text-slate-800 truncate max-w-[140px] sm:max-w-[260px]">
                          {tx.description || tx.category_name || tx.transaction_type}
                        </span>
                        {isAdjustment && (
                          <span className="text-[9px] px-1.5 py-0.2 rounded bg-amber-50 text-amber-700 font-medium border border-amber-200 shrink-0">
                            Điều chỉnh số dư
                          </span>
                        )}
                        {isPeerDebt && (
                          <span className="text-[9px] px-1.5 py-0.2 rounded bg-teal-50 text-teal-700 font-medium border border-teal-200 shrink-0">
                            Sổ nợ 1-1
                          </span>
                        )}
                        {isGroupExpense && (
                          <span className="text-[9px] px-1.5 py-0.2 rounded bg-sky-50 text-sky-700 font-medium border border-sky-200 shrink-0">
                            Chi nhóm
                          </span>
                        )}
                        {isGroupSettlement && (
                          <span className="text-[9px] px-1.5 py-0.2 rounded bg-amber-50 text-amber-700 font-medium border border-amber-200 shrink-0">
                            Quyết toán nợ
                          </span>
                        )}
                        {isFund && (
                          <span className="text-[9px] px-1.5 py-0.2 rounded bg-purple-50 text-purple-700 font-medium border border-purple-200 shrink-0">
                            Quỹ nhóm
                          </span>
                        )}
                      </div>
                      <span
                        className="text-[10px] text-slate-400 block"
                        title={`Thời gian ghi nhận: ${formatFullAuditTimestamp(tx.created_at || tx.transaction_date)}`}
                      >
                        {tx.wallet_name} • {formatAuditDateTime(tx.transaction_date || tx.created_at)}
                      </span>
                    </div>
                  </div>

                  <div className="flex items-center gap-1 shrink-0">
                    <div className="text-right mr-1">
                      <span
                        className={`font-bold block ${
                          isTransfer
                            ? "text-indigo-600"
                            : isIncome
                            ? "text-emerald-600"
                            : "text-rose-600"
                        }`}
                      >
                        {isIncome ? "+" : "-"}
                        {formatVND(tx.amount)}
                      </span>
                      {tx.category_name && !isTransfer && !isPeerDebt && !isAdjustment && (
                        <span className="text-[10px] text-slate-400 block truncate max-w-[120px]">
                          {tx.category_name}
                        </span>
                      )}
                    </div>

                    {!selectMode && canEditOrSplit && (
                      <button
                        type="button"
                        onClick={() => onEditOrSplitTransaction!(tx)}
                        title={
                          tx.transaction_type === "EXPENSE"
                            ? "Sửa danh mục hoặc tách hóa đơn / mua hộ"
                            : "Sửa danh mục / ghi chú"
                        }
                        className="p-1.5 text-slate-400 hover:text-indigo-600 hover:bg-indigo-50 rounded-lg transition cursor-pointer"
                      >
                        {tx.transaction_type === "EXPENSE" ? (
                          <Scissors className="h-3.5 w-3.5" />
                        ) : (
                          <Pencil className="h-3.5 w-3.5" />
                        )}
                      </button>
                    )}

                    {!selectMode && canDelete && (
                      <button
                        type="button"
                        disabled={deletingId === tx.id}
                        onClick={() => handleDeleteSingle(tx)}
                        title="Xóa giao dịch này"
                        className="p-1.5 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded-lg transition cursor-pointer disabled:opacity-40"
                      >
                        {deletingId === tx.id ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        ) : (
                          <Trash2 className="h-3.5 w-3.5" />
                        )}
                      </button>
                    )}
                  </div>
                </div>

                {/* Split detail pills */}
                {tx.splits && tx.splits.length > 0 && (
                  <div className="pl-9 flex flex-wrap gap-1.5">
                    {tx.splits.map((sp) => (
                      <span
                        key={sp.id}
                        className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-semibold border ${
                          sp.peer_debt_id
                            ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                            : "bg-slate-50 text-slate-600 border-slate-200"
                        }`}
                      >
                        <span>
                          {sp.peer_debt_id
                            ? `Cho ${sp.counterparty_name || "bạn"} nợ`
                            : sp.category_name || "Chi tiêu khác"}
                          :
                        </span>
                        <span>{formatVND(sp.amount)}</span>
                      </span>
                    ))}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
