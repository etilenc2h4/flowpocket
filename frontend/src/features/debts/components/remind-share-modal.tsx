"use client";

import React, { useState } from "react";
import {
  X,
  BellRing,
  Copy,
  Check,
  ExternalLink,
  Loader2,
  AlertCircle,
  HeartHandshake,
} from "lucide-react";
import { PeerDebt, RemindDebtResponse } from "../types";
import { debtService } from "../debt-service";

interface RemindShareModalProps {
  debt: PeerDebt | null;
  onClose: () => void;
  onReminded: () => void;
  formatVND: (v: number) => string;
}

export function RemindShareModal({
  debt,
  onClose,
  onReminded,
  formatVND,
}: RemindShareModalProps) {
  const [reminding, setReminding] = useState(false);
  const [remindResult, setRemindResult] = useState<RemindDebtResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  if (!debt) return null;

  const origin = typeof window !== "undefined" ? window.location.origin : "";
  const publicLink = `${origin}/p/debts/${debt.share_token}`;
  const defaultPoliteText =
    remindResult?.polite_text ||
    `Chào ${debt.other_party_name}! Mình gửi bạn tóm tắt khoản ${
      debt.description ? `"${debt.description}" ` : ""
    }(${formatVND(debt.remaining_amount)}) kèm mã VietQR tại đây để tiện chuyển lại nhé: ${publicLink}`;

  const copyText = (text: string, key: string) => {
    navigator.clipboard?.writeText(text);
    setCopiedKey(key);
    setTimeout(() => setCopiedKey(null), 2000);
  };

  const handleSendReminder = async () => {
    setError(null);
    setReminding(true);
    const res = await debtService.remind(debt.id);
    setReminding(false);
    if (res.data) {
      setRemindResult(res.data);
      onReminded();
    } else {
      setError(res.error || "Không thể gửi thông báo nhắc nợ");
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-sm p-4">
      <div className="w-full max-w-md bg-white rounded-2xl shadow-2xl border border-slate-200 p-5 space-y-4">
        <div className="flex items-center justify-between pb-2.5 border-b border-slate-100">
          <div className="flex items-center gap-2">
            <div className="h-8 w-8 rounded-lg bg-emerald-100 text-emerald-700 flex items-center justify-center">
              <HeartHandshake className="h-4 w-4" />
            </div>
            <div>
              <h3 className="text-sm font-bold text-slate-900">
                Gửi thiệp nhắc thanh toán tinh tế
              </h3>
              <p className="text-[11px] text-slate-500">
                {debt.other_party_name} • {formatVND(debt.remaining_amount)}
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

        {/* Polite message preview */}
        <div className="p-3.5 bg-emerald-50/60 border border-emerald-200 rounded-2xl space-y-2">
          <span className="text-[11px] font-bold text-emerald-800 block">
            Lời nhắn lịch sự (sẵn sàng gửi qua Zalo / Messenger):
          </span>
          <p className="text-xs text-slate-700 leading-relaxed bg-white p-2.5 rounded-xl border border-emerald-100">
            {defaultPoliteText}
          </p>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => copyText(defaultPoliteText, "msg")}
              className="flex-1 py-2 px-3 bg-white hover:bg-emerald-50 text-emerald-800 border border-emerald-200 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer transition"
            >
              {copiedKey === "msg" ? (
                <>
                  <Check className="h-3.5 w-3.5 text-emerald-600" />
                  <span>Đã sao chép lời nhắn</span>
                </>
              ) : (
                <>
                  <Copy className="h-3.5 w-3.5" />
                  <span>Chép lời nhắn</span>
                </>
              )}
            </button>
            <button
              type="button"
              onClick={() => copyText(publicLink, "link")}
              className="flex-1 py-2 px-3 bg-white hover:bg-sky-50 text-sky-800 border border-sky-200 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer transition"
            >
              {copiedKey === "link" ? (
                <>
                  <Check className="h-3.5 w-3.5 text-emerald-600" />
                  <span>Đã sao chép link</span>
                </>
              ) : (
                <>
                  <Copy className="h-3.5 w-3.5" />
                  <span>Chép link VietQR</span>
                </>
              )}
            </button>
          </div>
        </div>

        {/* Public Link Preview */}
        <a
          href={`/p/debts/${debt.share_token}`}
          target="_blank"
          rel="noopener noreferrer"
          className="w-full py-2 px-3 bg-slate-50 hover:bg-slate-100 border border-slate-200 rounded-xl text-xs font-semibold text-slate-700 flex items-center justify-center gap-1.5 transition"
        >
          <ExternalLink className="h-3.5 w-3.5 text-sky-600" />
          <span>Xem trước trang thiệp VietQR công khai</span>
        </a>

        {/* Push notification reminder action */}
        {debt.my_role === "CREDITOR" && (
          <div className="space-y-2 pt-1 border-t border-slate-100">
            <button
              type="button"
              disabled={reminding || !debt.can_remind}
              onClick={handleSendReminder}
              className="w-full py-2.5 px-4 bg-indigo-600 hover:bg-indigo-700 disabled:bg-slate-200 disabled:text-slate-400 text-white text-xs font-bold rounded-xl flex items-center justify-center gap-1.5 cursor-pointer transition"
            >
              {reminding ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <BellRing className="h-4 w-4" />
              )}
              <span>
                {!debt.can_remind
                  ? "Đã gửi lời nhắc trong 24 giờ qua"
                  : debt.is_p2p
                  ? `Bắn thông báo nhắc nhẹ tới ${debt.other_party_name}`
                  : "Ghi nhận đã nhắc thanh toán hôm nay"}
              </span>
            </button>
            <p className="text-[10px] text-slate-400 text-center">
              Giới hạn tối đa 1 lần / 24 giờ để giữ sự lịch sự và tránh làm phiền.
            </p>
          </div>
        )}

        {remindResult && (
          <div className="p-2.5 bg-emerald-50 border border-emerald-200 rounded-xl text-xs text-emerald-700 font-medium">
            {remindResult.message}
          </div>
        )}

        {error && (
          <div className="p-2.5 bg-rose-50 border border-rose-200 rounded-xl text-xs text-rose-700 flex items-center gap-1.5">
            <AlertCircle className="h-4 w-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}
      </div>
    </div>
  );
}
