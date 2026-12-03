"use client";

import React, { useState } from "react";
import { X, Tag, Plus, Pencil, Trash2, Check, Loader2, AlertCircle } from "lucide-react";
import { Category } from "../types";
import { personalFinanceService } from "../personal-finance-service";

interface CategoryManagerModalProps {
  isOpen: boolean;
  categories: Category[];
  onClose: () => void;
  onUpdated: () => void;
}

export function CategoryManagerModal({
  isOpen,
  categories,
  onClose,
  onUpdated,
}: CategoryManagerModalProps) {
  const [kind, setKind] = useState<"EXPENSE" | "INCOME">("EXPENSE");
  const [newName, setNewName] = useState("");
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editingName, setEditingName] = useState("");
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  if (!isOpen) return null;

  const customCats = categories.filter((c) => !c.is_system && c.kind === kind);
  const systemCats = categories.filter((c) => c.is_system && c.kind === kind);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newName.trim()) return;
    setBusy(true);
    setError(null);
    setFeedback(null);
    const res = await personalFinanceService.createCategory({
      name: newName.trim(),
      kind,
    });
    setBusy(false);
    if (res.data) {
      setNewName("");
      setFeedback(`Đã tạo danh mục "${res.data.name}"`);
      onUpdated();
    } else {
      setError(res.error || "Không thể tạo danh mục");
    }
  };

  const handleSaveEdit = async (id: string) => {
    if (!editingName.trim()) return;
    setBusy(true);
    setError(null);
    const res = await personalFinanceService.updateCategory(id, {
      name: editingName.trim(),
    });
    setBusy(false);
    if (res.data) {
      setEditingId(null);
      setFeedback("Đã đổi tên danh mục thành công");
      onUpdated();
    } else {
      setError(res.error || "Không thể cập nhật danh mục");
    }
  };

  const handleDelete = async (cat: Category) => {
    if (
      !confirm(
        `Xóa danh mục "${cat.name}"? Các giao dịch cũ thuộc danh mục này sẽ tự động chuyển an toàn về "${
          cat.kind === "EXPENSE" ? "Chi tiêu khác" : "Thu nhập khác"
        }".`
      )
    ) {
      return;
    }
    setBusy(true);
    setError(null);
    const res = await personalFinanceService.deleteCategory(cat.id);
    setBusy(false);
    if (res.data) {
      setFeedback(res.data.message);
      onUpdated();
    } else {
      setError(res.error || "Không thể xóa danh mục");
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 backdrop-blur-sm p-4">
      <div className="w-full max-w-md bg-white rounded-2xl shadow-2xl border border-slate-200 p-5 space-y-4 max-h-[88vh] flex flex-col">
        <div className="flex items-center justify-between pb-2.5 border-b border-slate-100 shrink-0">
          <div className="flex items-center gap-2">
            <div className="h-8 w-8 rounded-lg bg-sky-100 text-sky-700 flex items-center justify-center">
              <Tag className="h-4 w-4" />
            </div>
            <div>
              <h3 className="text-sm font-bold text-slate-900">Quản lý danh mục tự do</h3>
              <p className="text-[11px] text-slate-500">
                Tạo, đổi tên hoặc xóa an toàn mà không lệch báo cáo
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 text-slate-400 hover:text-slate-600 rounded-lg hover:bg-slate-100 cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Kind Switcher */}
        <div className="flex p-1 bg-slate-100 rounded-xl text-xs font-bold shrink-0">
          <button
            type="button"
            onClick={() => setKind("EXPENSE")}
            className={`flex-1 py-1.5 rounded-lg transition cursor-pointer ${
              kind === "EXPENSE" ? "bg-white text-rose-600 shadow-2xs" : "text-slate-500"
            }`}
          >
            Danh mục Chi tiêu
          </button>
          <button
            type="button"
            onClick={() => setKind("INCOME")}
            className={`flex-1 py-1.5 rounded-lg transition cursor-pointer ${
              kind === "INCOME" ? "bg-white text-emerald-600 shadow-2xs" : "text-slate-500"
            }`}
          >
            Danh mục Thu nhập
          </button>
        </div>

        {/* Create new */}
        <form onSubmit={handleCreate} className="flex gap-2 shrink-0">
          <input
            type="text"
            value={newName}
            onChange={(e) => setNewName(e.target.value)}
            placeholder="Nhập tên danh mục mới (VD: Nuôi mèo, Sửa xe)..."
            maxLength={60}
            className="flex-1 px-3 py-2 text-xs bg-white border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-sky-500"
          />
          <button
            type="submit"
            disabled={busy || !newName.trim()}
            className="px-3.5 py-2 bg-sky-600 hover:bg-sky-700 text-white text-xs font-bold rounded-xl disabled:opacity-50 flex items-center gap-1 cursor-pointer shrink-0"
          >
            {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Plus className="h-3.5 w-3.5" />}
            <span>Thêm</span>
          </button>
        </form>

        {feedback && (
          <div className="p-2.5 text-xs bg-emerald-50 text-emerald-700 border border-emerald-200 rounded-xl shrink-0">
            {feedback}
          </div>
        )}
        {error && (
          <div className="p-2.5 text-xs bg-rose-50 text-rose-700 border border-rose-200 rounded-xl flex items-center gap-1.5 shrink-0">
            <AlertCircle className="h-4 w-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        {/* Lists */}
        <div className="flex-1 overflow-y-auto space-y-3 pr-1">
          <div className="space-y-1.5">
            <span className="text-[11px] font-bold text-slate-500 uppercase tracking-wider">
              Danh mục của bạn ({customCats.length})
            </span>
            {customCats.length === 0 ? (
              <p className="text-xs text-slate-400 py-3 text-center bg-slate-50 rounded-xl border border-dashed border-slate-200">
                Chưa có danh mục tự tạo nào. Hãy thêm ở ô phía trên!
              </p>
            ) : (
              <div className="divide-y divide-slate-100 border border-slate-200 rounded-xl overflow-hidden">
                {customCats.map((cat) => (
                  <div
                    key={cat.id}
                    className="p-2.5 flex items-center justify-between gap-2 bg-white text-xs"
                  >
                    {editingId === cat.id ? (
                      <div className="flex-1 flex items-center gap-1.5">
                        <input
                          type="text"
                          value={editingName}
                          onChange={(e) => setEditingName(e.target.value)}
                          className="flex-1 px-2 py-1 text-xs border border-sky-300 rounded-lg focus:outline-none"
                          autoFocus
                        />
                        <button
                          type="button"
                          onClick={() => handleSaveEdit(cat.id)}
                          className="p-1.5 bg-emerald-600 text-white rounded-lg cursor-pointer"
                        >
                          <Check className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setEditingId(null)}
                          className="p-1.5 bg-slate-100 text-slate-500 rounded-lg cursor-pointer"
                        >
                          <X className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    ) : (
                      <>
                        <span className="font-semibold text-slate-800 truncate">{cat.name}</span>
                        <div className="flex items-center gap-1 shrink-0">
                          <button
                            type="button"
                            onClick={() => {
                              setEditingId(cat.id);
                              setEditingName(cat.name);
                            }}
                            className="p-1.5 text-slate-400 hover:text-sky-600 hover:bg-sky-50 rounded-lg cursor-pointer"
                            title="Đổi tên"
                          >
                            <Pencil className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDelete(cat)}
                            className="p-1.5 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded-lg cursor-pointer"
                            title="Xóa an toàn"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="space-y-1.5">
            <span className="text-[11px] font-bold text-slate-500 uppercase tracking-wider">
              Danh mục mặc định hệ thống ({systemCats.length})
            </span>
            <div className="flex flex-wrap gap-1.5">
              {systemCats.map((cat) => (
                <span
                  key={cat.id}
                  className="px-2.5 py-1 text-[11px] font-medium bg-slate-100 text-slate-600 rounded-lg border border-slate-200"
                >
                  {cat.name}
                </span>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
