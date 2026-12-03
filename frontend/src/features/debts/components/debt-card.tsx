"use client";

import React, { useState } from "react";
import {
  CheckCircle2,
  BellRing,
  Share2,
  QrCode,
  Calendar,
  Users,
  XCircle,
  Check,
  Clock,
  Ban,
  Trash2,
} from "lucide-react";
import { PeerDebt } from "../types";
import { Wallet } from "@/features/personal-finance/types";
import { debtService } from "../debt-service";

interface DebtCardProps {
  debt: PeerDebt;
  wallets: Wallet[];
  onOpenSettle: (debt: PeerDebt) => void;
  onOpenRemind: (debt: PeerDebt) => void;
  onUpdated: () => void;
  formatVND: (v: number) => string;
}

export function DebtCard({
  debt,
  wallets,
  onOpenSettle,
  onOpenRemind,
  onUpdated,
  formatVND,
}: DebtCardProps) {
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [confirmWalletId, setConfirmWalletId] = useState<string>(
    wallets.find((w) => w.is_default_payout)?.id || wallets[0]?.id || ""
  );

  const isCreditor = debt.my_role === "CREDITOR";
  const progressPct =
    debt.amount > 0 ? Math.min(100, Math.round((debt.paid_amount / debt.amount) * 100)) : 0;

  const isOverdue =
    Boolean(debt.due_date) &&
    debt.status !== "SETTLED" &&
    debt.status !== "CANCELLED" &&
    new Date(debt.due_date!) < new Date(new Date().toISOString().split("T")[0]);

  const pendingSettlements = debt.settlements.filter(
    (s) => s.status === "PENDING_CONFIRMATION"
  );

  const handleApprove = async () => {
    setBusyAction("approve");
    await debtService.approve(debt.id);
    setBusyAction(null);
    onUpdated();
  };

  const handleReject = async () => {
    if (!confirm("Từ chối xác nhận khoản nợ P2P này?")) return;
    setBusyAction("reject");
    await debtService.reject(debt.id);
    setBusyAction(null);
    onUpdated();
  };

  const handleCancel = async () => {
    if (!confirm("Hủy bỏ khoản nợ này?")) return;
    setBusyAction("cancel");
    await debtService.cancel(debt.id);
    setBusyAction(null);
    onUpdated();
  };

  const handleDeletePermanent = async () => {
    if (!confirm(`Xóa hẳn khoản nợ với "${debt.other_party_name}" khỏi sổ?`)) return;
    setBusyAction("delete");
    await debtService.delete(debt.id);
    setBusyAction(null);
    onUpdated();
  };

  const canDeletePermanent = !debt.is_p2p || debt.status === "CANCELLED";

  const handleConfirmSettlement = async (settlementId: string) => {
    setBusyAction(`confirm-${settlementId}`);
    await debtService.confirmSettlement(debt.id, settlementId, {
      wallet_id: confirmWalletId || null,
    });
    setBusyAction(null);
    onUpdated();
  };

  const handleRejectSettlement = async (settlementId: string) => {
    setBusyAction(`reject-${settlementId}`);
    await debtService.rejectSettlement(debt.id, settlementId);
    setBusyAction(null);
    onUpdated();
  };

  const statusBadge = () => {
    switch (debt.status) {
      case "PENDING_APPROVAL":
        return (
          <span className="px-2 py-0.5 text-[10px] font-bold rounded-full bg-amber-50 text-amber-700 border border-amber-200 flex items-center gap-1">
            <Clock className="h-3 w-3" /> Chờ xác nhận P2P
          </span>
        );
      case "PARTIALLY_SETTLED":
        return (
          <span className="px-2 py-0.5 text-[10px] font-bold rounded-full bg-sky-50 text-sky-700 border border-sky-200">
            Trả góp ({progressPct}%)
          </span>
        );
      case "SETTLED":
        return (
          <span className="px-2 py-0.5 text-[10px] font-bold rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200 flex items-center gap-1">
            <CheckCircle2 className="h-3 w-3" /> Đã tất toán
          </span>
        );
      case "CANCELLED":
        return (
          <span className="px-2 py-0.5 text-[10px] font-bold rounded-full bg-slate-100 text-slate-500 border border-slate-200">
            Đã hủy
          </span>
        );
      default:
        return null;
    }
  };

  return (
    <div
      className={`p-4 bg-white rounded-2xl border shadow-2xs space-y-3 transition ${
        debt.status === "SETTLED" || debt.status === "CANCELLED"
          ? "border-slate-200/80 opacity-85"
          : isCreditor
          ? "border-emerald-200/90 hover:border-emerald-300"
          : "border-rose-200/90 hover:border-rose-300"
      }`}
    >
      {/* Top row: Party & Amount */}
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-start gap-2.5 min-w-0">
          <div
            className={`h-9 w-9 rounded-xl flex items-center justify-center font-extrabold text-sm shrink-0 ${
              isCreditor
                ? "bg-emerald-100 text-emerald-700"
                : "bg-rose-100 text-rose-700"
            }`}
          >
            {debt.other_party_name.charAt(0).toUpperCase()}
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-1.5 flex-wrap">
              <span className="text-sm font-bold text-slate-900 truncate">
                {debt.other_party_name}
              </span>
              {debt.is_p2p && (
                <span className="inline-flex items-center gap-0.5 text-[10px] font-bold px-1.5 py-0.5 rounded bg-indigo-50 text-indigo-700 border border-indigo-200">
                  <Users className="h-2.5 w-2.5" />
                  {debt.other_party_username ? `@${debt.other_party_username}` : "P2P"}
                </span>
              )}
              {statusBadge()}
            </div>
            <p className="text-xs text-slate-500 mt-0.5 line-clamp-2">
              {debt.description ||
                (isCreditor ? "Khoản người ta nợ bạn" : "Khoản bạn cần trả")}
            </p>
            <div className="flex items-center gap-2 mt-1 flex-wrap text-[10px] text-slate-400">
              <span
                className={`font-bold ${
                  isCreditor ? "text-emerald-600" : "text-rose-600"
                }`}
              >
                {isCreditor ? "Cần đòi" : "Cần trả"}
              </span>
              {debt.due_date && (
                <span
                  className={`inline-flex items-center gap-0.5 px-1.5 py-0.2 rounded ${
                    isOverdue
                      ? "bg-rose-50 text-rose-600 font-bold"
                      : "text-slate-500"
                  }`}
                >
                  <Calendar className="h-3 w-3" />
                  Hạn: {new Date(debt.due_date).toLocaleDateString("vi-VN")}
                  {isOverdue ? " (Quá hạn)" : ""}
                </span>
              )}
            </div>
          </div>
        </div>

        <div className="text-right shrink-0">
          <span
            className={`text-base font-extrabold block ${
              debt.status === "SETTLED"
                ? "text-slate-400 line-through"
                : isCreditor
                ? "text-emerald-600"
                : "text-rose-600"
            }`}
          >
            {isCreditor ? "+" : "-"}
            {formatVND(debt.status === "SETTLED" ? debt.amount : debt.remaining_amount)}
          </span>
          {debt.paid_amount > 0 && debt.remaining_amount > 0 && (
            <span className="text-[10px] text-slate-400 block">
              Gốc: {formatVND(debt.amount)}
            </span>
          )}
        </div>
      </div>

      {/* Progress bar if partially paid */}
      {debt.paid_amount > 0 && debt.remaining_amount > 0 && (
        <div className="space-y-1">
          <div className="flex justify-between text-[10px] text-slate-500 font-medium">
            <span>Đã trả: {formatVND(debt.paid_amount)}</span>
            <span>{progressPct}%</span>
          </div>
          <div className="h-1.5 w-full bg-slate-100 rounded-full overflow-hidden">
            <div
              className="h-full bg-emerald-500 rounded-full transition-all"
              style={{ width: `${progressPct}%` }}
            />
          </div>
        </div>
      )}

      {/* P2P Pending Approval Banner */}
      {debt.can_approve && (
        <div className="p-3 bg-amber-50 border border-amber-200 rounded-xl flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <span className="text-xs font-semibold text-amber-900">
            {debt.other_party_name} muốn đồng bộ khoản nợ này với bạn.
          </span>
          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              disabled={busyAction !== null}
              onClick={handleApprove}
              className="px-3 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold rounded-lg flex items-center gap-1 cursor-pointer"
            >
              <Check className="h-3.5 w-3.5" />
              <span>Đồng ý</span>
            </button>
            <button
              type="button"
              disabled={busyAction !== null}
              onClick={handleReject}
              className="px-3 py-1.5 bg-white hover:bg-rose-50 text-rose-600 border border-rose-200 text-xs font-bold rounded-lg flex items-center gap-1 cursor-pointer"
            >
              <XCircle className="h-3.5 w-3.5" />
              <span>Từ chối</span>
            </button>
          </div>
        </div>
      )}

      {/* Pending P2P Repayment Confirmations */}
      {pendingSettlements.length > 0 && (
        <div className="space-y-2">
          {pendingSettlements.map((s) => (
            <div
              key={s.id}
              className="p-3 bg-sky-50 border border-sky-200 rounded-xl space-y-2 text-xs"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="font-bold text-sky-900">
                  {s.recorded_by_name || "Đối tác"} đã báo chuyển {formatVND(s.amount)}
                </span>
                <span className="text-[10px] font-semibold text-sky-700 bg-white px-2 py-0.5 rounded-full border border-sky-200">
                  Chờ xác nhận
                </span>
              </div>
              {s.note && <p className="text-[11px] text-slate-600">Ghi chú: {s.note}</p>}
              {isCreditor && (
                <div className="flex flex-col sm:flex-row gap-2 pt-1">
                  {wallets.length > 0 && (
                    <select
                      value={confirmWalletId}
                      onChange={(e) => setConfirmWalletId(e.target.value)}
                      className="flex-1 px-2 py-1.5 text-xs bg-white border border-sky-200 rounded-lg"
                    >
                      <option value="">Không cộng vào ví</option>
                      {wallets.map((w) => (
                        <option key={w.id} value={w.id}>
                          Cộng vào: {w.name}
                        </option>
                      ))}
                    </select>
                  )}
                  <div className="flex gap-1.5 shrink-0">
                    <button
                      type="button"
                      disabled={busyAction !== null}
                      onClick={() => handleConfirmSettlement(s.id)}
                      className="px-3 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white font-bold rounded-lg cursor-pointer"
                    >
                      Đã nhận tiền
                    </button>
                    <button
                      type="button"
                      disabled={busyAction !== null}
                      onClick={() => handleRejectSettlement(s.id)}
                      className="px-2.5 py-1.5 bg-white hover:bg-rose-50 text-rose-600 border border-rose-200 font-bold rounded-lg cursor-pointer"
                    >
                      Chưa nhận
                    </button>
                  </div>
                </div>
              )}
            </div>
          ))}
        </div>
      )}

      {/* Action Bar for ACTIVE / PARTIALLY_SETTLED debts */}
      {(debt.status === "ACTIVE" || debt.status === "PARTIALLY_SETTLED") && (
        <div className="flex items-center gap-1.5 flex-wrap pt-2 border-t border-slate-100">
          <button
            type="button"
            onClick={() => onOpenSettle(debt)}
            className={`px-3 py-1.5 rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer transition ${
              isCreditor
                ? "bg-emerald-600 hover:bg-emerald-700 text-white"
                : "bg-rose-600 hover:bg-rose-700 text-white"
            }`}
          >
            {isCreditor ? (
              <>
                <CheckCircle2 className="h-3.5 w-3.5" />
                <span>Ghi nhận đã thu</span>
              </>
            ) : (
              <>
                <QrCode className="h-3.5 w-3.5" />
                <span>Trả nợ / Mở QR</span>
              </>
            )}
          </button>

          {isCreditor && (
            <button
              type="button"
              onClick={() => onOpenRemind(debt)}
              className="px-3 py-1.5 bg-indigo-50 hover:bg-indigo-100 text-indigo-700 border border-indigo-200 rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer transition"
            >
              {debt.is_p2p ? (
                <BellRing className="h-3.5 w-3.5" />
              ) : (
                <Share2 className="h-3.5 w-3.5" />
              )}
              <span>Nhắc nợ / Link QR</span>
            </button>
          )}

          {debt.paid_amount === 0 && (
            <button
              type="button"
              disabled={busyAction !== null}
              onClick={handleCancel}
              className="ml-auto px-2.5 py-1.5 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded-xl text-[11px] font-semibold flex items-center gap-1 cursor-pointer transition"
              title="Hủy khoản nợ"
            >
              <Ban className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Hủy</span>
            </button>
          )}

          {canDeletePermanent && (
            <button
              type="button"
              disabled={busyAction !== null}
              onClick={handleDeletePermanent}
              className={`${debt.paid_amount === 0 ? "" : "ml-auto "}px-2.5 py-1.5 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded-xl text-[11px] font-semibold flex items-center gap-1 cursor-pointer transition`}
              title="Xóa hẳn khoản nợ khỏi sổ"
            >
              <Trash2 className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Xóa</span>
            </button>
          )}
        </div>
      )}

      {/* Allow deleting settled/cancelled manual debt cards */}
      {(debt.status === "SETTLED" || debt.status === "CANCELLED") && canDeletePermanent && (
        <div className="flex justify-end pt-2 border-t border-slate-100">
          <button
            type="button"
            disabled={busyAction !== null}
            onClick={handleDeletePermanent}
            className="px-2.5 py-1 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded-lg text-[11px] font-semibold flex items-center gap-1 cursor-pointer transition"
          >
            <Trash2 className="h-3.5 w-3.5" />
            <span>Xóa khỏi sổ</span>
          </button>
        </div>
      )}
    </div>
  );
}
