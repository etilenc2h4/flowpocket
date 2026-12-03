"use client";

import React, { useState, useEffect } from "react";
import {
  X,
  Scissors,
  Plus,
  Trash2,
  Check,
  Loader2,
  AlertCircle,
  Tag,
  HandCoins,
} from "lucide-react";
import { Transaction, Category } from "../types";
import { personalFinanceService, SplitItemPayload } from "../personal-finance-service";
import { MoneyInput } from "@/components/ui/money-input";

interface SplitTransactionModalProps {
  transaction: Transaction | null;
  categories: Category[];
  onClose: () => void;
  onSuccess: () => void;
  formatVND: (v: number) => string;
}

interface DraftSplitRow {
  key: string;
  mode: "CATEGORY" | "DEBT";
  amount: number;
  category_id: string;
  counterparty_name: string;
  note: string;
}

export function SplitTransactionModal({
  transaction,
  categories,
  onClose,
  onSuccess,
  formatVND,
}: SplitTransactionModalProps) {
  const [tab, setTab] = useState<"edit" | "split">("edit");
  const [categoryId, setCategoryId] = useState("");
  const [description, setDescription] = useState("");
  const [rows, setRows] = useState<DraftSplitRow[]>([]);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!transaction) return;
    setError(null);
    setCategoryId(transaction.category_id || "");
    setDescription(transaction.description || "");
    const canSplit = transaction.transaction_type === "EXPENSE";
    setTab(canSplit && transaction.splits && transaction.splits.length > 0 ? "split" : "edit");

    if (transaction.splits && transaction.splits.length > 0) {
      setRows(
        transaction.splits.map((s) => ({
          key: s.id,
          mode: s.peer_debt_id ? "DEBT" : "CATEGORY",
          amount: s.amount,
          category_id: s.category_id || "",
          counterparty_name: s.counterparty_name || "",
          note: s.note || "",
        }))
      );
    } else {
      const half = Math.floor(transaction.amount / 2);
      setRows([
        {
          key: "row-1",
          mode: "CATEGORY",
          amount: transaction.amount - half,
          category_id: transaction.category_id || "",
          counterparty_name: "",
          note: "Phần chi của mình",
        },
        {
          key: "row-2",
          mode: "DEBT",
          amount: half,
          category_id: "",
          counterparty_name: "",
          note: "Mua hộ bạn",
        },
      ]);
    }
  }, [transaction]);

  if (!transaction) return null;

  const isExpense = transaction.transaction_type === "EXPENSE";
  const hasDebtSplitsAlready = Boolean(
    transaction.splits && transaction.splits.some((s) => Boolean(s.peer_debt_id))
  );
  const filteredCats = categories.filter(
    (c) => c.kind === (transaction.transaction_type === "INCOME" ? "INCOME" : "EXPENSE")
  );
  const expenseCats = categories.filter((c) => c.kind === "EXPENSE");

  const splitSum = rows.reduce((s, r) => s + (r.amount || 0), 0);
  const remaining = transaction.amount - splitSum;

  const handleSaveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError(null);
    const res = await personalFinanceService.updateTransaction(transaction.id, {
      category_id: categoryId || null,
      description: description.trim() || null,
    });
    setSaving(false);
    if (res.data) {
      onSuccess();
      onClose();
    } else {
      setError(res.error || "Không thể cập nhật giao dịch");
    }
  };

  const handleSaveSplit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (remaining !== 0) {
      setError(`Tổng các phần tách phải khớp đúng ${formatVND(transaction.amount)}`);
      return;
    }

    const payload: SplitItemPayload[] = [];
    for (const r of rows) {
      if (!r.amount || r.amount <= 0) {
        setError("Mỗi phần tách phải có số tiền lớn hơn 0 đ");
        return;
      }
      if (r.mode === "DEBT" && !r.counterparty_name.trim()) {
        setError("Vui lòng nhập tên người được mua hộ / cho mượn");
        return;
      }
      payload.push({
        amount: r.amount,
        category_id: r.mode === "CATEGORY" ? r.category_id || null : null,
        note: r.note.trim() || null,
        create_peer_debt: r.mode === "DEBT",
        counterparty_name: r.mode === "DEBT" ? r.counterparty_name.trim() : null,
      });
    }

    setSaving(true);
    const res = await personalFinanceService.splitTransaction(transaction.id, payload);
    setSaving(false);
    if (res.data) {
      onSuccess();
      onClose();
    } else {
      setError(res.error || "Không thể tách giao dịch");
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 backdrop-blur-sm p-4">
      <div className="w-full max-w-lg bg-white rounded-2xl shadow-2xl border border-slate-200 p-5 space-y-4 max-h-[90vh] flex flex-col">
        <div className="flex items-center justify-between pb-2.5 border-b border-slate-100 shrink-0">
          <div>
            <h3 className="text-sm font-bold text-slate-900">
              Chỉnh sửa & Tách hóa đơn ({formatVND(transaction.amount)})
            </h3>
            <p className="text-[11px] text-slate-500 truncate max-w-xs">
              {transaction.description || transaction.wallet_name}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 text-slate-400 hover:text-slate-600 rounded-lg hover:bg-slate-100 cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {isExpense && (
          <div className="flex p-1 bg-slate-100 rounded-xl text-xs font-bold shrink-0">
            <button
              type="button"
              onClick={() => setTab("edit")}
              className={`flex-1 py-1.5 rounded-lg flex items-center justify-center gap-1.5 transition cursor-pointer ${
                tab === "edit" ? "bg-white text-slate-900 shadow-2xs" : "text-slate-500"
              }`}
            >
              <Tag className="h-3.5 w-3.5" />
              <span>Đổi danh mục / Ghi chú</span>
            </button>
            <button
              type="button"
              onClick={() => setTab("split")}
              className={`flex-1 py-1.5 rounded-lg flex items-center justify-center gap-1.5 transition cursor-pointer ${
                tab === "split" ? "bg-white text-indigo-700 shadow-2xs" : "text-slate-500"
              }`}
            >
              <Scissors className="h-3.5 w-3.5" />
              <span>Tách hóa đơn / Mua hộ</span>
            </button>
          </div>
        )}

        {error && (
          <div className="p-2.5 text-xs bg-rose-50 text-rose-700 border border-rose-200 rounded-xl flex items-center gap-1.5 shrink-0">
            <AlertCircle className="h-4 w-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        <div className="flex-1 overflow-y-auto pr-1">
          {tab === "edit" ? (
            <form onSubmit={handleSaveEdit} className="space-y-3.5">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Danh mục phân loại
                </label>
                <select
                  value={categoryId}
                  onChange={(e) => setCategoryId(e.target.value)}
                  className="w-full px-3 py-2 text-xs bg-white border border-slate-200 rounded-xl"
                >
                  <option value="">-- Không phân loại --</option>
                  {filteredCats.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Ghi chú</label>
                <input
                  type="text"
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  maxLength={255}
                  className="w-full px-3 py-2 text-xs bg-white border border-slate-200 rounded-xl"
                />
              </div>
              <div className="flex items-center justify-between gap-2 pt-2">
                <button
                  type="button"
                  disabled={saving}
                  onClick={async () => {
                    if (!confirm(`Xóa vĩnh viễn giao dịch ${formatVND(transaction.amount)} này?`)) {
                      return;
                    }
                    setSaving(true);
                    setError(null);
                    const res = await personalFinanceService.deleteTransaction(transaction.id);
                    setSaving(false);
                    if (res.data) {
                      onSuccess();
                      onClose();
                    } else {
                      setError(res.error || "Không thể xóa giao dịch");
                    }
                  }}
                  className="px-3 py-2 text-xs font-bold text-rose-600 hover:bg-rose-50 border border-rose-200 rounded-xl flex items-center gap-1 cursor-pointer disabled:opacity-50"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  <span>Xóa giao dịch</span>
                </button>
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={onClose}
                    className="px-4 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-100 rounded-xl cursor-pointer"
                  >
                    Hủy
                  </button>
                  <button
                    type="submit"
                    disabled={saving}
                    className="px-4 py-2 bg-sky-600 hover:bg-sky-700 text-white text-xs font-bold rounded-xl flex items-center gap-1.5 disabled:opacity-50 cursor-pointer"
                  >
                    {saving ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Check className="h-3.5 w-3.5" />}
                    <span>Lưu thay đổi</span>
                  </button>
                </div>
              </div>
            </form>
          ) : (
            <form onSubmit={handleSaveSplit} className="space-y-3">
              {hasDebtSplitsAlready && (
                <div className="p-2.5 bg-amber-50 border border-amber-200 rounded-xl text-xs text-amber-800">
                  Hóa đơn này đã được tách tạo khoản nợ 1-1 trước đó. Bạn có thể xem chi tiết bên dưới.
                </div>
              )}

              <div className="p-2.5 bg-slate-50 border border-slate-200 rounded-xl flex items-center justify-between text-xs">
                <span className="text-slate-600">
                  Tổng hóa đơn: <strong>{formatVND(transaction.amount)}</strong>
                </span>
                <span
                  className={`font-bold ${
                    remaining === 0 ? "text-emerald-600" : "text-rose-600"
                  }`}
                >
                  {remaining === 0
                    ? "Khớp 100%"
                    : remaining > 0
                    ? `Còn thiếu ${formatVND(remaining)}`
                    : `Dư ${formatVND(Math.abs(remaining))}`}
                </span>
              </div>

              <div className="space-y-2.5">
                {rows.map((row, idx) => (
                  <div
                    key={row.key}
                    className="p-3 bg-white border border-slate-200 rounded-xl space-y-2"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex gap-1 bg-slate-100 p-0.5 rounded-lg text-[11px] font-bold">
                        <button
                          type="button"
                          disabled={hasDebtSplitsAlready}
                          onClick={() =>
                            setRows((prev) =>
                              prev.map((r, i) => (i === idx ? { ...r, mode: "CATEGORY" } : r))
                            )
                          }
                          className={`px-2 py-1 rounded-md cursor-pointer ${
                            row.mode === "CATEGORY" ? "bg-white text-slate-900 shadow-2xs" : "text-slate-500"
                          }`}
                        >
                          Chi tiêu của mình
                        </button>
                        <button
                          type="button"
                          disabled={hasDebtSplitsAlready}
                          onClick={() =>
                            setRows((prev) =>
                              prev.map((r, i) => (i === idx ? { ...r, mode: "DEBT" } : r))
                            )
                          }
                          className={`px-2 py-1 rounded-md flex items-center gap-1 cursor-pointer ${
                            row.mode === "DEBT" ? "bg-emerald-600 text-white shadow-2xs" : "text-slate-500"
                          }`}
                        >
                          <HandCoins className="h-3 w-3" />
                          <span>Mua hộ / Cho nợ</span>
                        </button>
                      </div>

                      {rows.length > 1 && !hasDebtSplitsAlready && (
                        <button
                          type="button"
                          onClick={() => setRows((prev) => prev.filter((_, i) => i !== idx))}
                          className="p-1 text-slate-400 hover:text-rose-600 cursor-pointer"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </div>

                    <MoneyInput
                      value={row.amount}
                      onChange={(val) =>
                        setRows((prev) =>
                          prev.map((r, i) => (i === idx ? { ...r, amount: val } : r))
                        )
                      }
                      placeholder="Số tiền phần này"
                    />

                    {row.mode === "CATEGORY" ? (
                      <select
                        value={row.category_id}
                        disabled={hasDebtSplitsAlready}
                        onChange={(e) =>
                          setRows((prev) =>
                            prev.map((r, i) =>
                              i === idx ? { ...r, category_id: e.target.value } : r
                            )
                          )
                        }
                        className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-200 rounded-lg"
                      >
                        <option value="">Chi tiêu khác</option>
                        {expenseCats.map((c) => (
                          <option key={c.id} value={c.id}>
                            {c.name}
                          </option>
                        ))}
                      </select>
                    ) : (
                      <input
                        type="text"
                        disabled={hasDebtSplitsAlready}
                        value={row.counterparty_name}
                        onChange={(e) =>
                          setRows((prev) =>
                            prev.map((r, i) =>
                              i === idx ? { ...r, counterparty_name: e.target.value } : r
                            )
                          )
                        }
                        placeholder="Tên người nợ (VD: Nam, Linh...)"
                        className="w-full px-2.5 py-1.5 text-xs bg-emerald-50/40 border border-emerald-200 rounded-lg"
                      />
                    )}

                    <input
                      type="text"
                      disabled={hasDebtSplitsAlready}
                      value={row.note}
                      onChange={(e) =>
                        setRows((prev) =>
                          prev.map((r, i) => (i === idx ? { ...r, note: e.target.value } : r))
                        )
                      }
                      placeholder="Ghi chú ngắn cho phần này..."
                      className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-200 rounded-lg"
                    />
                  </div>
                ))}
              </div>

              {!hasDebtSplitsAlready && (
                <>
                  <button
                    type="button"
                    onClick={() =>
                      setRows((prev) => [
                        ...prev,
                        {
                          key: `row-${Date.now()}`,
                          mode: "CATEGORY",
                          amount: Math.max(0, remaining),
                          category_id: "",
                          counterparty_name: "",
                          note: "",
                        },
                      ])
                    }
                    className="w-full py-2 border border-dashed border-slate-300 hover:border-indigo-400 text-indigo-600 text-xs font-bold rounded-xl flex items-center justify-center gap-1 cursor-pointer"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    <span>Thêm phần tách</span>
                  </button>

                  <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
                    <button
                      type="button"
                      onClick={onClose}
                      className="px-4 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-100 rounded-xl cursor-pointer"
                    >
                      Hủy
                    </button>
                    <button
                      type="submit"
                      disabled={saving || remaining !== 0}
                      className="px-4 py-2 bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold rounded-xl flex items-center gap-1.5 disabled:opacity-50 cursor-pointer"
                    >
                      {saving ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <Scissors className="h-3.5 w-3.5" />
                      )}
                      <span>Xác nhận tách hóa đơn</span>
                    </button>
                  </div>
                </>
              )}
            </form>
          )}
        </div>
      </div>
    </div>
  );
}
