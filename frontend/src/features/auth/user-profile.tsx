"use client";

import React, { useState, useEffect } from "react";
import { useAuth } from "./auth-context";
import { notificationService } from "@/features/notifications/notification-service";
import { personalFinanceService } from "@/features/personal-finance/personal-finance-service";
import { Wallet } from "@/features/personal-finance/types";
import { DataCleanupModal } from "@/features/personal-finance/components/data-cleanup-modal";
import {
  LogOut,
  ShieldAlert,
  CheckCircle2,
  AtSign,
  Copy,
  Check,
  ExternalLink,
  Bell,
  BellOff,
  Save,
  Loader2,
  AlertCircle,
  RotateCcw,
} from "lucide-react";

function urlBase64ToUint8Array(base64String: string): Uint8Array {
  const padding = "=".repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, "+").replace(/_/g, "/");
  const rawData = window.atob(base64);
  const outputArray = new Uint8Array(rawData.length);
  for (let i = 0; i < rawData.length; ++i) {
    outputArray[i] = rawData.charCodeAt(i);
  }
  return outputArray;
}

export function UserProfile() {
  const { user, logout, revokeAllSessions, updateProfile, refreshUser } = useAuth();
  const [displayName, setDisplayName] = useState(user?.display_name || "");
  const [username, setUsername] = useState(user?.username || "");
  const [bio, setBio] = useState(user?.bio || "");
  const [saving, setSaving] = useState(false);
  const [loadingAction, setLoadingAction] = useState(false);
  const [pushLoading, setPushLoading] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);
  const [cleanupOpen, setCleanupOpen] = useState(false);
  const [wallets, setWallets] = useState<Wallet[]>([]);
  const [msg, setMsg] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (user) {
      setDisplayName(user.display_name || "");
      setUsername(user.username || "");
      setBio(user.bio || "");
    }
  }, [user]);

  if (!user) return null;

  const publicProfilePath = user.username ? `/u/@${user.username}` : null;
  const publicProfileUrl =
    publicProfilePath && typeof window !== "undefined"
      ? `${window.location.origin}${publicProfilePath}`
      : publicProfilePath;

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setMsg(null);
    setError(null);
    setSaving(true);
    const res = await updateProfile({
      display_name: displayName.trim(),
      username: username.trim().replace(/^@/, "").toLowerCase(),
      bio: bio.trim(),
    });
    setSaving(false);
    if (res.success) {
      setMsg("Đã cập nhật hồ sơ thanh toán thành công!");
    } else {
      setError(res.error || "Không thể cập nhật hồ sơ");
    }
  };

  const handleCopyPublicLink = () => {
    if (!publicProfileUrl) return;
    navigator.clipboard?.writeText(publicProfileUrl);
    setCopiedLink(true);
    setTimeout(() => setCopiedLink(false), 2000);
  };

  const handleToggleWebPush = async () => {
    setError(null);
    setMsg(null);
    setPushLoading(true);
    try {
      if (user.has_push_subscription) {
        await notificationService.removePushSubscription();
        await refreshUser();
        setMsg("Đã tắt thông báo đẩy trên thiết bị này.");
        return;
      }

      if (!("Notification" in window) || !("serviceWorker" in navigator)) {
        setError("Trình duyệt hiện tại không hỗ trợ Web Push Notification.");
        return;
      }

      const permission = await Notification.requestPermission();
      if (permission !== "granted") {
        setError("Bạn đã từ chối quyền hiển thị thông báo trên trình duyệt.");
        return;
      }

      const vapidRes = await notificationService.getVapidPublicKey();
      if (!vapidRes.data?.enabled || !vapidRes.data.public_key) {
        setMsg(
          "Quyền thông báo trình duyệt đã sẵn sàng! Máy chủ chưa cấu hình VAPID keys nên thông báo sẽ hoạt động qua chuông In-app."
        );
        return;
      }

      const reg = await navigator.serviceWorker.register("/sw.js");
      await navigator.serviceWorker.ready;
      const appServerKey = urlBase64ToUint8Array(vapidRes.data.public_key);
      const sub = await reg.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: appServerKey.buffer as ArrayBuffer,
      });

      const saveRes = await notificationService.savePushSubscription(sub.toJSON());
      if (saveRes.data) {
        await refreshUser();
        setMsg(saveRes.data.message);
      } else {
        setError(saveRes.error || "Không thể lưu đăng ký Web Push");
      }
    } catch (err: any) {
      setError(err?.message || "Không thể kích hoạt Web Push");
    } finally {
      setPushLoading(false);
    }
  };

  const handleRevokeAll = async () => {
    if (!confirm("Bạn có chắc chắn muốn thu hồi toàn bộ phiên đăng nhập trên mọi thiết bị?")) return;
    setLoadingAction(true);
    const res = await revokeAllSessions();
    if (res.message) setMsg(res.message);
    setLoadingAction(false);
  };

  return (
    <div className="space-y-4">
      {/* Header info */}
      <div className="bg-slate-50 border border-slate-200 rounded-xl p-4 space-y-3">
        <div className="flex items-center gap-3">
          <div className="h-12 w-12 rounded-full bg-emerald-100 text-emerald-700 flex items-center justify-center font-bold text-lg border border-emerald-200 shrink-0">
            {user.display_name.charAt(0).toUpperCase()}
          </div>
          <div className="min-w-0">
            <h3 className="text-sm font-bold text-slate-800 flex items-center gap-1.5 flex-wrap">
              <span className="truncate">{user.display_name}</span>
              <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-emerald-600 bg-emerald-50 px-2 py-0.5 rounded-full border border-emerald-200">
                <CheckCircle2 className="h-3 w-3" /> Đã xác thực
              </span>
            </h3>
            <p className="text-xs text-slate-500 truncate">{user.email}</p>
            {user.username && (
              <p className="text-[11px] font-mono text-sky-600 font-semibold">@{user.username}</p>
            )}
          </div>
        </div>

        {/* Public payment profile link */}
        {publicProfilePath && (
          <div className="p-2.5 bg-white border border-sky-200 rounded-xl flex items-center justify-between gap-2">
            <div className="min-w-0">
              <span className="text-[10px] font-bold text-sky-700 uppercase block">
                Trang nhận tiền VietQR công khai
              </span>
              <span className="text-xs font-mono text-slate-700 truncate block">
                {publicProfilePath}
              </span>
            </div>
            <div className="flex items-center gap-1 shrink-0">
              <button
                type="button"
                onClick={handleCopyPublicLink}
                className="p-1.5 rounded-lg bg-sky-50 hover:bg-sky-100 text-sky-700 cursor-pointer"
                title="Sao chép link trang nhận tiền"
              >
                {copiedLink ? <Check className="h-3.5 w-3.5 text-emerald-600" /> : <Copy className="h-3.5 w-3.5" />}
              </button>
              <a
                href={publicProfilePath}
                target="_blank"
                rel="noopener noreferrer"
                className="p-1.5 rounded-lg bg-sky-600 hover:bg-sky-700 text-white"
                title="Mở trang nhận tiền công khai"
              >
                <ExternalLink className="h-3.5 w-3.5" />
              </a>
            </div>
          </div>
        )}
      </div>

      {/* Edit Profile Form */}
      <form onSubmit={handleSaveProfile} className="bg-white border border-slate-200 rounded-xl p-4 space-y-3">
        <span className="text-xs font-bold text-slate-700 block">
          Thiết lập Hồ sơ & Username công khai
        </span>

        <div>
          <label className="block text-[11px] font-semibold text-slate-600 mb-1">Tên hiển thị</label>
          <input
            type="text"
            required
            minLength={2}
            maxLength={100}
            value={displayName}
            onChange={(e) => setDisplayName(e.target.value)}
            className="w-full px-3 py-1.5 text-xs bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-sky-500"
          />
        </div>

        <div>
          <label className="block text-[11px] font-semibold text-slate-600 mb-1">
            Username duy nhất (dùng cho link /u/@username & tìm bạn P2P)
          </label>
          <div className="relative">
            <AtSign className="h-3.5 w-3.5 text-slate-400 absolute left-2.5 top-2" />
            <input
              type="text"
              value={username}
              onChange={(e) => setUsername(e.target.value.replace(/[^a-zA-Z0-9_-]/g, "").toLowerCase())}
              placeholder="vd: duynguyen"
              maxLength={30}
              className="w-full pl-8 pr-3 py-1.5 text-xs font-mono bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-sky-500"
            />
          </div>
        </div>

        <div>
          <label className="block text-[11px] font-semibold text-slate-600 mb-1">
            Lời giới thiệu ngắn (Bio)
          </label>
          <input
            type="text"
            value={bio}
            onChange={(e) => setBio(e.target.value)}
            placeholder="VD: Quét mã QR bên dưới để chuyển khoản cho mình nhé!"
            maxLength={200}
            className="w-full px-3 py-1.5 text-xs bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-sky-500"
          />
        </div>

        <button
          type="submit"
          disabled={saving}
          className="w-full py-2 px-3 bg-sky-600 hover:bg-sky-700 text-white text-xs font-bold rounded-lg transition flex items-center justify-center gap-1.5 disabled:opacity-50 cursor-pointer"
        >
          {saving ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Save className="h-3.5 w-3.5" />}
          <span>Lưu hồ sơ thanh toán</span>
        </button>
      </form>

      {/* Web Push Toggle */}
      <div className="bg-slate-50 border border-slate-200 rounded-xl p-3.5 flex items-center justify-between gap-3">
        <div className="text-xs">
          <span className="font-bold text-slate-800 block">Thông báo đẩy nhắc nợ (Web Push)</span>
          <span className="text-[11px] text-slate-500">
            {user.has_push_subscription
              ? "Đã bật nhận thông báo nổi trên thiết bị này"
              : "Nhận thông báo khi có khoản nợ mới hoặc lời nhắc thanh toán"}
          </span>
        </div>
        <button
          type="button"
          onClick={handleToggleWebPush}
          disabled={pushLoading}
          className={`px-3 py-1.5 rounded-lg text-xs font-bold flex items-center gap-1.5 shrink-0 cursor-pointer transition ${
            user.has_push_subscription
              ? "bg-slate-200 hover:bg-slate-300 text-slate-700"
              : "bg-indigo-600 hover:bg-indigo-700 text-white"
          }`}
        >
          {pushLoading ? (
            <Loader2 className="h-3.5 w-3.5 animate-spin" />
          ) : user.has_push_subscription ? (
            <>
              <BellOff className="h-3.5 w-3.5" />
              <span>Tắt</span>
            </>
          ) : (
            <>
              <Bell className="h-3.5 w-3.5" />
              <span>Bật ngay</span>
            </>
          )}
        </button>
      </div>

      {msg && (
        <div className="p-2.5 text-xs bg-emerald-50 text-emerald-700 border border-emerald-200 rounded-lg">
          {msg}
        </div>
      )}

      {error && (
        <div className="p-2.5 text-xs bg-rose-50 text-rose-700 border border-rose-200 rounded-lg flex items-center gap-1.5">
          <AlertCircle className="h-4 w-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {/* Data Cleanup & Reset Center shortcut */}
      <div className="bg-rose-50/60 border border-rose-200/80 rounded-xl p-3.5 flex items-center justify-between gap-3">
        <div className="text-xs">
          <span className="font-bold text-rose-900 block">Dọn dẹp & Đặt lại sổ ghi chú</span>
          <span className="text-[11px] text-rose-700/80">
            Xóa giao dịch theo tháng/toàn bộ, đặt lại số dư ví về 0 đ hoặc xóa cấu hình ví
          </span>
        </div>
        <button
          type="button"
          onClick={async () => {
            const res = await personalFinanceService.getWallets(true);
            if (res.data) setWallets(res.data);
            setCleanupOpen(true);
          }}
          className="px-3 py-1.5 rounded-lg text-xs font-bold bg-rose-600 hover:bg-rose-700 text-white flex items-center gap-1.5 shrink-0 cursor-pointer transition"
        >
          <RotateCcw className="h-3.5 w-3.5" />
          <span>Mở dọn sổ</span>
        </button>
      </div>

      {/* Session controls */}
      <div className="flex flex-col sm:flex-row items-center gap-2 pt-1">
        <button
          type="button"
          onClick={logout}
          disabled={loadingAction}
          className="w-full sm:w-1/2 flex items-center justify-center gap-1.5 py-2 px-3 bg-white hover:bg-slate-100 text-slate-700 text-xs font-semibold rounded-lg border border-slate-300 transition-colors cursor-pointer"
        >
          <LogOut className="h-3.5 w-3.5 text-slate-500" />
          <span>Đăng xuất</span>
        </button>

        <button
          type="button"
          onClick={handleRevokeAll}
          disabled={loadingAction}
          className="w-full sm:w-1/2 flex items-center justify-center gap-1.5 py-2 px-3 bg-rose-50 hover:bg-rose-100 text-rose-700 text-xs font-semibold rounded-lg border border-rose-200 transition-colors cursor-pointer"
        >
          <ShieldAlert className="h-3.5 w-3.5 text-rose-500" />
          <span>Thu hồi mọi phiên</span>
        </button>
      </div>

      <DataCleanupModal
        isOpen={cleanupOpen}
        wallets={wallets}
        onClose={() => setCleanupOpen(false)}
        onSuccess={() => {
          setMsg("Đã dọn dẹp dữ liệu sổ thành công!");
          if (typeof window !== "undefined") {
            window.location.reload();
          }
        }}
      />
    </div>
  );
}
