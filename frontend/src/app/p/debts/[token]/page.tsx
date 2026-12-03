"use client";

import React, { useEffect, useState } from "react";
import { useParams } from "next/navigation";
import Link from "next/link";
import {
  HeartHandshake,
  CheckCircle2,
  Copy,
  Check,
  ExternalLink,
  AlertCircle,
  Loader2,
  Calendar,
  Building2,
  ArrowLeft,
} from "lucide-react";
import { debtService } from "@/features/debts/debt-service";
import { PublicPeerDebt } from "@/features/debts/types";
import { QRCanvas } from "@/features/qr-payments/qr-canvas";
import { POPULAR_BANK_APPS, openBankAppByScheme } from "@/features/qr-payments/bank-deeplinks";

export default function PublicDebtCardPage() {
  const params = useParams();
  const token = typeof params?.token === "string" ? params.token : "";

  const [debt, setDebt] = useState<PublicPeerDebt | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [copiedField, setCopiedField] = useState<string | null>(null);

  useEffect(() => {
    if (!token) return;
    setLoading(true);
    debtService.getPublicDebt(token).then((res) => {
      if (res.data) {
        setDebt(res.data);
      } else {
        setError(res.error || "Không tìm thấy phiếu thanh toán này");
      }
      setLoading(false);
    });
  }, [token]);

  const formatVND = (v: number) => new Intl.NumberFormat("vi-VN").format(v) + " đ";

  const copyText = (text: string, field: string) => {
    navigator.clipboard?.writeText(text);
    setCopiedField(field);
    setTimeout(() => setCopiedField(null), 2000);
  };

  return (
    <div className="min-h-screen bg-gradient-to-b from-emerald-50 via-slate-50 to-white py-6 px-4">
      <div className="max-w-md mx-auto space-y-4">
        <div className="flex items-center justify-between">
          <Link
            href="/"
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-500 hover:text-slate-800 transition"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            <span>FlowPocket</span>
          </Link>
          <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-700 bg-emerald-100/70 px-2.5 py-1 rounded-full">
            <HeartHandshake className="h-3.5 w-3.5" />
            Thiệp Thanh Toán 1-1
          </span>
        </div>

        {loading ? (
          <div className="bg-white border border-slate-200 rounded-3xl p-10 flex flex-col items-center gap-3 shadow-sm">
            <Loader2 className="h-7 w-7 text-emerald-600 animate-spin" />
            <p className="text-xs text-slate-500">Đang tải thông tin thanh toán...</p>
          </div>
        ) : error || !debt ? (
          <div className="bg-white border border-slate-200 rounded-3xl p-8 text-center space-y-3 shadow-sm">
            <AlertCircle className="h-10 w-10 text-rose-400 mx-auto" />
            <h1 className="text-base font-bold text-slate-800">Liên kết không tồn tại</h1>
            <p className="text-xs text-slate-500">{error || "Không tìm thấy dữ liệu."}</p>
            <Link
              href="/"
              className="inline-block px-4 py-2 bg-slate-900 text-white text-xs font-bold rounded-xl"
            >
              Về trang chủ FlowPocket
            </Link>
          </div>
        ) : (
          <div className="bg-white border border-slate-200/90 rounded-3xl p-5 sm:p-6 shadow-lg space-y-5">
            {/* Warm Header */}
            <div className="text-center space-y-2">
              <div
                className={`h-14 w-14 mx-auto rounded-2xl flex items-center justify-center shadow-sm ${
                  debt.status === "SETTLED"
                    ? "bg-emerald-100 text-emerald-600"
                    : "bg-gradient-to-br from-emerald-500 to-teal-600 text-white"
                }`}
              >
                {debt.status === "SETTLED" ? (
                  <CheckCircle2 className="h-8 w-8" />
                ) : (
                  <HeartHandshake className="h-7 w-7" />
                )}
              </div>

              <h1 className="text-lg font-extrabold text-slate-900">
                {debt.status === "SETTLED"
                  ? "Đã thanh toán hoàn tất!"
                  : `Gửi ${debt.counterparty_name}`}
              </h1>

              <p className="text-xs text-slate-600 leading-relaxed bg-emerald-50/70 border border-emerald-100 p-3 rounded-2xl">
                {debt.polite_message}
              </p>
            </div>

            {/* Amount Summary Box */}
            <div className="p-4 bg-slate-50 border border-slate-200/80 rounded-2xl text-center space-y-1">
              <span className="text-[11px] font-semibold text-slate-400 uppercase tracking-wider block">
                {debt.status === "SETTLED" ? "Tổng số tiền đã thanh toán" : "Số tiền cần gửi"}
              </span>
              <div
                className={`text-3xl font-extrabold tracking-tight ${
                  debt.status === "SETTLED" ? "text-emerald-600" : "text-slate-900"
                }`}
              >
                {formatVND(debt.status === "SETTLED" ? debt.amount : debt.remaining_amount)}
              </div>
              {debt.paid_amount > 0 && debt.remaining_amount > 0 && (
                <p className="text-[11px] text-emerald-600 font-semibold">
                  Đã gửi trước: {formatVND(debt.paid_amount)} / Tổng {formatVND(debt.amount)}
                </p>
              )}
              {debt.description && (
                <p className="text-xs font-medium text-slate-600 pt-1">
                  Nội dung: &quot;{debt.description}&quot;
                </p>
              )}
              {debt.due_date && debt.status !== "SETTLED" && (
                <p className="text-[11px] text-slate-500 inline-flex items-center gap-1 pt-0.5">
                  <Calendar className="h-3.5 w-3.5" />
                  Hạn dự kiến: {new Date(debt.due_date).toLocaleDateString("vi-VN")}
                </p>
              )}
            </div>

            {/* VietQR + Bank details if active */}
            {debt.status !== "SETTLED" && debt.status !== "CANCELLED" && (
              <>
                {debt.payout_account ? (
                  <div className="space-y-4">
                    <div className="flex justify-center">
                      <QRCanvas
                        payload={debt.payout_account.qr_payload}
                        referenceCode={debt.description?.slice(0, 18) || "FLOWPOCKET"}
                        bankName={debt.payout_account.bank_name}
                        accountNumber={debt.payout_account.account_number}
                        accountHolder={
                          debt.payout_account.account_holder_name || debt.creditor_name
                        }
                        amount={debt.remaining_amount}
                        size={220}
                      />
                    </div>

                    {/* Copyable Bank Info */}
                    <div className="p-3.5 bg-slate-50 border border-slate-200 rounded-2xl space-y-2 text-xs">
                      <div className="flex items-center justify-between">
                        <span className="text-slate-500 flex items-center gap-1">
                          <Building2 className="h-3.5 w-3.5 text-emerald-600" />
                          Người nhận
                        </span>
                        <span className="font-bold text-slate-900">{debt.creditor_name}</span>
                      </div>
                      <div className="flex items-center justify-between">
                        <span className="text-slate-500">Ngân hàng</span>
                        <span className="font-bold text-slate-900">
                          {debt.payout_account.bank_name} ({debt.payout_account.bank_code})
                        </span>
                      </div>
                      <div className="flex items-center justify-between">
                        <span className="text-slate-500">Số tài khoản</span>
                        <div className="flex items-center gap-1.5">
                          <span className="font-mono font-bold text-slate-900">
                            {debt.payout_account.account_number}
                          </span>
                          <button
                            type="button"
                            onClick={() => copyText(debt.payout_account!.account_number, "stk")}
                            className="p-1 text-slate-400 hover:text-emerald-600 cursor-pointer"
                          >
                            {copiedField === "stk" ? (
                              <Check className="h-3.5 w-3.5 text-emerald-600" />
                            ) : (
                              <Copy className="h-3.5 w-3.5" />
                            )}
                          </button>
                        </div>
                      </div>
                      <div className="flex items-center justify-between">
                        <span className="text-slate-500">Số tiền</span>
                        <div className="flex items-center gap-1.5">
                          <span className="font-bold text-emerald-700">
                            {formatVND(debt.remaining_amount)}
                          </span>
                          <button
                            type="button"
                            onClick={() => copyText(String(debt.remaining_amount), "amt")}
                            className="p-1 text-slate-400 hover:text-emerald-600 cursor-pointer"
                          >
                            {copiedField === "amt" ? (
                              <Check className="h-3.5 w-3.5 text-emerald-600" />
                            ) : (
                              <Copy className="h-3.5 w-3.5" />
                            )}
                          </button>
                        </div>
                      </div>
                    </div>

                    {/* 1-tap Bank App Deeplinks */}
                    <div className="space-y-2">
                      <span className="text-[11px] font-bold text-slate-600 block">
                        Chạm để mở nhanh App Ngân hàng:
                      </span>
                      <div className="grid grid-cols-3 gap-1.5">
                        {POPULAR_BANK_APPS.slice(0, 9).map((b) => (
                          <button
                            key={b.code}
                            type="button"
                            onClick={() =>
                              openBankAppByScheme(b, {
                                bankCode: debt.payout_account!.bank_code,
                                accountNumber: debt.payout_account!.account_number,
                                accountHolderName: debt.payout_account!.account_holder_name,
                                amount: debt.remaining_amount,
                                memo: debt.description || `Gui lai ${debt.creditor_name}`,
                              })
                            }
                            className="p-2 border border-slate-200 hover:border-emerald-400 hover:bg-emerald-50 rounded-xl text-[11px] font-semibold text-slate-700 flex items-center justify-between cursor-pointer transition bg-white"
                          >
                            <span className="truncate">{b.shortName}</span>
                            <ExternalLink className="h-3 w-3 text-slate-400 shrink-0" />
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>
                ) : (
                  <div className="p-4 bg-amber-50 border border-amber-200 rounded-2xl text-xs text-amber-800 text-center">
                    {debt.creditor_name} chưa thiết lập Tài khoản ngân hàng nhận tiền mặc định. Bạn có thể chuyển trực tiếp hoặc gửi tiền mặt cho {debt.creditor_name} nhé!
                  </div>
                )}
              </>
            )}

            <div className="pt-2 border-t border-slate-100 text-center text-[11px] text-slate-400">
              Không cần cài ứng dụng • Tạo bởi{" "}
              <Link href="/" className="font-bold text-sky-600 hover:underline">
                FlowPocket
              </Link>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
