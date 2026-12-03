"use client";

import React, { useState } from "react";
import {
  Plus,
  Search,
  RefreshCw,
  BookOpen,
  ArrowDownLeft,
  ArrowUpRight,
  Clock,
  CheckCircle2,
  AlertCircle,
} from "lucide-react";
import { useDebts, DebtTabFilter } from "./hooks/use-debts";
import { PeerDebt } from "./types";
import { DebtCard } from "./components/debt-card";
import { CreateDebtModal } from "./components/create-debt-modal";
import { SettleDebtModal } from "./components/settle-debt-modal";
import { RemindShareModal } from "./components/remind-share-modal";

export function DebtDashboard() {
  const {
    summary,
    wallets,
    loading,
    error,
    activeFilter,
    setActiveFilter,
    searchQuery,
    setSearchQuery,
    fetchData,
  } = useDebts();

  const [createOpen, setCreateOpen] = useState(false);
  const [settlingDebt, setSettlingDebt] = useState<PeerDebt | null>(null);
  const [remindingDebt, setRemindingDebt] = useState<PeerDebt | null>(null);

  const formatVND = (v: number) => new Intl.NumberFormat("vi-VN").format(v) + " đ";

  const tabs: { key: DebtTabFilter; label: string; count?: number }[] = [
    { key: "ALL", label: "Tất cả" },
    { key: "RECEIVABLE", label: "Cần đòi" },
    { key: "PAYABLE", label: "Cần trả" },
    {
      key: "PENDING_APPROVAL",
      label: "Chờ duyệt P2P",
      count: summary?.pending_approval_count,
    },
    { key: "SETTLED", label: "Đã xong" },
  ];

  return (
    <div className="space-y-4 animate-in fade-in duration-150">
      {/* Top 2-Color Human-First Notebook Summary */}
      <div className="bg-white border border-slate-200/90 rounded-2xl p-4 sm:p-5 shadow-xs space-y-4">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <div className="h-9 w-9 rounded-xl bg-emerald-600 text-white flex items-center justify-center shadow-2xs">
              <BookOpen className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-base font-extrabold text-slate-900 leading-tight">
                Sổ Ghi Nợ 1-1
              </h2>
              <p className="text-[11px] text-slate-500">
                Ghi nhanh trong 3 giây • Nhắc lịch sự bằng thiệp VietQR
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={fetchData}
              title="Làm mới"
              className="p-2 text-slate-500 hover:text-slate-800 bg-white border border-slate-200 rounded-xl cursor-pointer"
            >
              <RefreshCw className={`h-4 w-4 ${loading ? "animate-spin" : ""}`} />
            </button>
            <button
              type="button"
              onClick={() => setCreateOpen(true)}
              className="px-3.5 py-2 bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold rounded-xl shadow-xs flex items-center gap-1.5 cursor-pointer transition"
            >
              <Plus className="h-4 w-4" />
              <span>Ghi nợ mới</span>
            </button>
          </div>
        </div>

        {/* 2 Visual Notebook Cards */}
        <div className="grid grid-cols-2 gap-3">
          <button
            type="button"
            onClick={() => setActiveFilter("RECEIVABLE")}
            className="p-3.5 rounded-2xl bg-emerald-50/80 hover:bg-emerald-50 border border-emerald-200/90 text-left transition cursor-pointer"
          >
            <div className="flex items-center gap-1.5 text-[11px] font-bold text-emerald-700 uppercase tracking-wider">
              <ArrowDownLeft className="h-3.5 w-3.5" />
              <span>Cần đòi (Cho vay)</span>
            </div>
            <div className="text-lg sm:text-2xl font-extrabold text-emerald-700 mt-1 truncate">
              +{formatVND(summary?.total_receivable || 0)}
            </div>
            <span className="text-[10px] text-emerald-600/80 block mt-0.5">
              Người ta đang nợ bạn
            </span>
          </button>

          <button
            type="button"
            onClick={() => setActiveFilter("PAYABLE")}
            className="p-3.5 rounded-2xl bg-rose-50/80 hover:bg-rose-50 border border-rose-200/90 text-left transition cursor-pointer"
          >
            <div className="flex items-center gap-1.5 text-[11px] font-bold text-rose-700 uppercase tracking-wider">
              <ArrowUpRight className="h-3.5 w-3.5" />
              <span>Cần trả (Đi vay)</span>
            </div>
            <div className="text-lg sm:text-2xl font-extrabold text-rose-600 mt-1 truncate">
              -{formatVND(summary?.total_payable || 0)}
            </div>
            <span className="text-[10px] text-rose-600/80 block mt-0.5">
              Bạn đang nợ người ta
            </span>
          </button>
        </div>

        {/* Pending P2P alert if any */}
        {(summary?.pending_approval_count || 0) > 0 && activeFilter !== "PENDING_APPROVAL" && (
          <button
            type="button"
            onClick={() => setActiveFilter("PENDING_APPROVAL")}
            className="w-full p-2.5 bg-amber-50 hover:bg-amber-100/80 border border-amber-200 rounded-xl text-xs font-bold text-amber-800 flex items-center justify-between cursor-pointer transition"
          >
            <span className="flex items-center gap-1.5">
              <Clock className="h-4 w-4 text-amber-600" />
              Có {summary?.pending_approval_count} khoản nợ P2P đang chờ xác nhận
            </span>
            <span className="underline">Xem ngay</span>
          </button>
        )}
      </div>

      {/* Filter Tabs + Search */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
        <div className="flex items-center gap-1 overflow-x-auto bg-white p-1 rounded-xl border border-slate-200/90">
          {tabs.map((t) => (
            <button
              key={t.key}
              type="button"
              onClick={() => setActiveFilter(t.key)}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold whitespace-nowrap transition flex items-center gap-1 cursor-pointer ${
                activeFilter === t.key
                  ? "bg-slate-900 text-white shadow-2xs"
                  : "text-slate-500 hover:text-slate-900 hover:bg-slate-100"
              }`}
            >
              <span>{t.label}</span>
              {t.count !== undefined && t.count > 0 && (
                <span className="px-1.5 py-0.2 rounded-full text-[10px] bg-amber-500 text-white">
                  {t.count}
                </span>
              )}
            </button>
          ))}
        </div>

        <div className="relative sm:w-64">
          <Search className="h-3.5 w-3.5 text-slate-400 absolute left-3 top-2.5" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Tìm theo tên hoặc ghi chú..."
            className="w-full pl-8 pr-3 py-2 text-xs bg-white border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-sky-500"
          />
        </div>
      </div>

      {error && (
        <div className="p-3 bg-rose-50 border border-rose-200 rounded-xl text-xs text-rose-700 flex items-center gap-2">
          <AlertCircle className="h-4 w-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {/* Debt List */}
      {loading && !summary ? (
        <div className="p-10 text-center bg-white border border-slate-200 rounded-2xl text-xs text-slate-400">
          Đang mở Sổ ghi nợ...
        </div>
      ) : !summary || summary.items.length === 0 ? (
        <div className="p-10 text-center bg-white border border-dashed border-slate-300 rounded-2xl space-y-3">
          <CheckCircle2 className="h-10 w-10 text-emerald-400 mx-auto" />
          <div>
            <p className="text-sm font-bold text-slate-700">Sổ nợ đang rất gọn gàng!</p>
            <p className="text-xs text-slate-400 mt-1">
              Không có khoản nợ nào trong mục này. Bấm &quot;Ghi nợ mới&quot; để lưu nhanh trong 3 giây.
            </p>
          </div>
          <button
            type="button"
            onClick={() => setCreateOpen(true)}
            className="px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold rounded-xl inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Plus className="h-4 w-4" />
            <span>Ghi khoản nợ đầu tiên</span>
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {summary.items.map((debt) => (
            <DebtCard
              key={debt.id}
              debt={debt}
              wallets={wallets}
              onOpenSettle={setSettlingDebt}
              onOpenRemind={setRemindingDebt}
              onUpdated={fetchData}
              formatVND={formatVND}
            />
          ))}
        </div>
      )}

      {/* Modals */}
      <CreateDebtModal
        isOpen={createOpen}
        wallets={wallets}
        onClose={() => setCreateOpen(false)}
        onSuccess={fetchData}
      />

      <SettleDebtModal
        debt={settlingDebt}
        wallets={wallets}
        onClose={() => setSettlingDebt(null)}
        onSuccess={fetchData}
        formatVND={formatVND}
      />

      <RemindShareModal
        debt={remindingDebt}
        onClose={() => setRemindingDebt(null)}
        onReminded={fetchData}
        formatVND={formatVND}
      />
    </div>
  );
}
