"use client";

import React, { useEffect, useState } from "react";
import { useParams } from "next/navigation";
import Link from "next/link";
import {
  Building2,
  Copy,
  Check,
  ExternalLink,
  AlertCircle,
  Loader2,
  QrCode,
  Sparkles,
  ArrowLeft,
  ShieldCheck,
} from "lucide-react";
import {
  authService,
  PublicUserProfile,
  PublicBankAccount,
} from "@/features/auth/auth-service";
import { QRCanvas } from "@/features/qr-payments/qr-canvas";
import { MoneyInput } from "@/components/ui/money-input";
import { POPULAR_BANK_APPS, openBankAppByScheme } from "@/features/qr-payments/bank-deeplinks";

export default function PublicUserProfilePage() {
  const params = useParams();
  const rawUsername = typeof params?.username === "string" ? decodeURIComponent(params.username) : "";
  const cleanUsername = rawUsername.replace(/^@/, "");

  const [profile, setProfile] = useState<PublicUserProfile | null>(null);
  const [selectedAccount, setSelectedAccount] = useState<PublicBankAccount | null>(null);
  const [amount, setAmount] = useState<number>(0);
  const [memo, setMemo] = useState<string>("");
  const [activeQR, setActiveQR] = useState<string>("");
  const [updatingQR, setUpdatingQR] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [copiedField, setCopiedField] = useState<string | null>(null);

  useEffect(() => {
    if (!cleanUsername) return;
    setLoading(true);
    setError(null);
    authService.getPublicProfile(cleanUsername).then((res) => {
      if (res.data) {
        setProfile(res.data);
        if (res.data.accounts.length > 0) {
          setSelectedAccount(res.data.accounts[0]);
          setActiveQR(res.data.accounts[0].qr_payload);
        }
      } else {
        setError(res.error || "Không tìm thấy hồ sơ thanh toán này");
      }
      setLoading(false);
    });
  }, [cleanUsername]);

  const handleSelectAccount = (acc: PublicBankAccount) => {
    setSelectedAccount(acc);
    setActiveQR(acc.qr_payload);
    if (amount > 0 || memo.trim()) {
      regenerateQR(acc.wallet_id, amount, memo);
    }
  };

  const regenerateQR = async (walletId: string, nextAmount: number, nextMemo: string) => {
    if (!cleanUsername) return;
    setUpdatingQR(true);
    const res = await authService.generatePublicQR(cleanUsername, {
      wallet_id: walletId,
      amount: nextAmount > 0 ? nextAmount : null,
      memo: nextMemo.trim() || null,
    });
    if (res.data) {
      setActiveQR(res.data.qr_payload);
    }
    setUpdatingQR(false);
  };

  const copyText = (text: string, field: string) => {
    if (!text) return;
    navigator.clipboard?.writeText(text);
    setCopiedField(field);
    setTimeout(() => setCopiedField(null), 2000);
  };

  return (
    <div className="min-h-screen bg-gradient-to-b from-sky-50 via-slate-50 to-white py-6 px-4">
      <div className="max-w-md mx-auto space-y-4">
        <div className="flex items-center justify-between">
          <Link
            href="/"
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-500 hover:text-slate-800 transition"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            <span>FlowPocket</span>
          </Link>
          <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-700 bg-emerald-50 px-2.5 py-1 rounded-full border border-emerald-200">
            <ShieldCheck className="h-3 w-3" />
            VietQR Chính Chủ
          </span>
        </div>

        {loading ? (
          <div className="bg-white border border-slate-200 rounded-3xl p-10 flex flex-col items-center justify-center gap-3 shadow-sm">
            <Loader2 className="h-7 w-7 text-sky-600 animate-spin" />
            <p className="text-xs text-slate-500">Đang tải hồ sơ thanh toán...</p>
          </div>
        ) : error || !profile ? (
          <div className="bg-white border border-slate-200 rounded-3xl p-8 text-center space-y-3 shadow-sm">
            <AlertCircle className="h-10 w-10 text-rose-400 mx-auto" />
            <h1 className="text-base font-bold text-slate-800">Không tìm thấy hồ sơ</h1>
            <p className="text-xs text-slate-500">{error || "Liên kết không hợp lệ."}</p>
            <Link
              href="/"
              className="inline-block px-4 py-2 bg-slate-900 text-white text-xs font-bold rounded-xl"
            >
              Về trang chủ FlowPocket
            </Link>
          </div>
        ) : (
          <div className="bg-white border border-slate-200/90 rounded-3xl p-5 sm:p-6 shadow-lg space-y-5">
            {/* Profile Header */}
            <div className="text-center space-y-1.5">
              <div className="h-14 w-14 mx-auto rounded-2xl bg-gradient-to-br from-sky-600 to-indigo-600 text-white flex items-center justify-center font-extrabold text-xl shadow-md">
                {profile.display_name.charAt(0).toUpperCase()}
              </div>
              <h1 className="text-lg font-extrabold text-slate-900">{profile.display_name}</h1>
              <p className="text-xs font-mono text-sky-600 font-semibold">@{profile.username}</p>
              {profile.bio && (
                <p className="text-xs text-slate-500 max-w-xs mx-auto leading-relaxed">
                  {profile.bio}
                </p>
              )}
            </div>

            {profile.accounts.length === 0 ? (
              <div className="p-6 text-center bg-slate-50 rounded-2xl border border-slate-200 text-xs text-slate-500">
                {profile.display_name} hiện chưa công khai tài khoản ngân hàng nào.
              </div>
            ) : (
              <>
                {/* Account switcher if multiple public bank accounts */}
                {profile.accounts.length > 1 && (
                  <div className="flex gap-1.5 overflow-x-auto pb-1">
                    {profile.accounts.map((acc) => {
                      const active = selectedAccount?.wallet_id === acc.wallet_id;
                      return (
                        <button
                          key={acc.wallet_id}
                          type="button"
                          onClick={() => handleSelectAccount(acc)}
                          className={`px-3 py-1.5 rounded-xl text-xs font-bold border whitespace-nowrap transition cursor-pointer ${
                            active
                              ? "bg-sky-600 text-white border-sky-600 shadow-xs"
                              : "bg-slate-50 text-slate-600 border-slate-200 hover:bg-slate-100"
                          }`}
                        >
                          {acc.bank_code} {acc.is_default_payout ? "★" : ""}
                        </button>
                      );
                    })}
                  </div>
                )}

                {selectedAccount && (
                  <div className="space-y-4">
                    {/* QR Card */}
                    <div className="flex flex-col items-center">
                      {updatingQR ? (
                        <div className="h-[240px] w-[240px] rounded-2xl bg-slate-50 border border-slate-200 flex items-center justify-center">
                          <Loader2 className="h-6 w-6 text-sky-600 animate-spin" />
                        </div>
                      ) : (
                        <QRCanvas
                          payload={activeQR || selectedAccount.qr_payload}
                          referenceCode={memo.trim() || profile.username.toUpperCase()}
                          bankName={selectedAccount.bank_name}
                          accountNumber={selectedAccount.account_number}
                          accountHolder={selectedAccount.account_holder_name || profile.display_name}
                          amount={amount}
                          size={220}
                        />
                      )}
                    </div>

                    {/* Bank Details + Copy */}
                    <div className="p-3.5 bg-slate-50 border border-slate-200/80 rounded-2xl space-y-2 text-xs">
                      <div className="flex items-center justify-between">
                        <span className="text-slate-500 flex items-center gap-1">
                          <Building2 className="h-3.5 w-3.5 text-sky-600" />
                          Ngân hàng
                        </span>
                        <span className="font-bold text-slate-900">
                          {selectedAccount.bank_name} ({selectedAccount.bank_code})
                        </span>
                      </div>
                      <div className="flex items-center justify-between">
                        <span className="text-slate-500">Số tài khoản</span>
                        <div className="flex items-center gap-1.5">
                          <span className="font-mono font-bold text-slate-900">
                            {selectedAccount.account_number}
                          </span>
                          <button
                            type="button"
                            onClick={() => copyText(selectedAccount.account_number, "stk")}
                            className="p-1 text-slate-400 hover:text-sky-600 cursor-pointer"
                            title="Sao chép STK"
                          >
                            {copiedField === "stk" ? (
                              <Check className="h-3.5 w-3.5 text-emerald-600" />
                            ) : (
                              <Copy className="h-3.5 w-3.5" />
                            )}
                          </button>
                        </div>
                      </div>
                      {selectedAccount.account_holder_name && (
                        <div className="flex items-center justify-between">
                          <span className="text-slate-500">Chủ tài khoản</span>
                          <span className="font-bold text-slate-900 uppercase">
                            {selectedAccount.account_holder_name}
                          </span>
                        </div>
                      )}
                    </div>

                    {/* Optional dynamic amount & memo */}
                    <div className="p-3.5 bg-sky-50/50 border border-sky-100 rounded-2xl space-y-2.5">
                      <div className="text-[11px] font-bold text-sky-800 flex items-center gap-1.5">
                        <Sparkles className="h-3.5 w-3.5 text-sky-600" />
                        <span>Tùy chọn điền sẵn số tiền & lời nhắn vào mã QR</span>
                      </div>
                      <MoneyInput
                        value={amount}
                        onChange={setAmount}
                        placeholder="Nhập số tiền muốn chuyển (tùy chọn)"
                      />
                      <input
                        type="text"
                        value={memo}
                        onChange={(e) => setMemo(e.target.value)}
                        maxLength={40}
                        placeholder="Nội dung chuyển khoản (VD: Chuyen tien ca phe)"
                        className="w-full px-3 py-2 text-xs bg-white border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-sky-500"
                      />
                      <button
                        type="button"
                        onClick={() => regenerateQR(selectedAccount.wallet_id, amount, memo)}
                        disabled={updatingQR}
                        className="w-full py-2 bg-sky-600 hover:bg-sky-700 text-white text-xs font-bold rounded-xl transition flex items-center justify-center gap-1.5 cursor-pointer"
                      >
                        <QrCode className="h-3.5 w-3.5" />
                        <span>Cập nhật mã QR</span>
                      </button>
                    </div>

                    {/* Quick Open Bank Apps */}
                    <div className="space-y-2">
                      <span className="text-[11px] font-bold text-slate-600 block">
                        Mở nhanh App Ngân hàng để chuyển khoản:
                      </span>
                      <div className="grid grid-cols-3 gap-1.5">
                        {POPULAR_BANK_APPS.slice(0, 9).map((b) => (
                          <button
                            key={b.code}
                            type="button"
                            onClick={() =>
                              openBankAppByScheme(b, {
                                bankCode: selectedAccount.bank_code,
                                accountNumber: selectedAccount.account_number,
                                accountHolderName: selectedAccount.account_holder_name,
                                amount: amount > 0 ? amount : undefined,
                                memo: memo.trim() || `Chuyen tien ${profile.username}`,
                              })
                            }
                            className="p-2 border border-slate-200 hover:border-sky-400 hover:bg-sky-50 rounded-xl text-[11px] font-semibold text-slate-700 flex items-center justify-between cursor-pointer transition bg-white"
                          >
                            <span className="truncate">{b.shortName}</span>
                            <ExternalLink className="h-3 w-3 text-slate-400 shrink-0" />
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>
                )}
              </>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
