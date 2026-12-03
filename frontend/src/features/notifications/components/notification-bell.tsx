"use client";

import React, { useState, useRef, useEffect } from "react";
import {
  Bell,
  CheckCheck,
  BellRing,
  CheckCircle2,
  HandCoins,
  XCircle,
} from "lucide-react";
import { useNotifications } from "../hooks/use-notifications";
import { NotificationItem } from "../types";

interface NotificationBellProps {
  onNavigateTab?: (tab: "personal" | "debts" | "groups") => void;
}

export function NotificationBell({ onNavigateTab }: NotificationBellProps) {
  const { items, unreadCount, loading, fetchNotifications, markRead, markAllRead } =
    useNotifications(true);
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  const handleToggle = () => {
    const next = !open;
    setOpen(next);
    if (next) {
      fetchNotifications();
    }
  };

  const handleClickItem = async (notif: NotificationItem) => {
    if (!notif.is_read) {
      await markRead(notif.id);
    }
    setOpen(false);

    if (notif.link_url) {
      if (notif.link_url.startsWith("/p/")) {
        window.open(notif.link_url, "_blank", "noopener,noreferrer");
        return;
      }
      if (notif.link_url.includes("tab=debts")) {
        onNavigateTab?.("debts");
        return;
      }
      if (notif.link_url.includes("tab=groups")) {
        onNavigateTab?.("groups");
        return;
      }
    }
    if (notif.notification_type.startsWith("DEBT_")) {
      onNavigateTab?.("debts");
    }
  };

  const renderIcon = (type: string) => {
    switch (type) {
      case "DEBT_REMINDER":
        return <BellRing className="h-4 w-4 text-amber-600" />;
      case "DEBT_SETTLED":
      case "DEBT_ACCEPTED":
        return <CheckCircle2 className="h-4 w-4 text-emerald-600" />;
      case "DEBT_REJECTED":
      case "DEBT_SETTLEMENT_REJECTED":
        return <XCircle className="h-4 w-4 text-rose-500" />;
      default:
        return <HandCoins className="h-4 w-4 text-indigo-600" />;
    }
  };

  return (
    <div ref={containerRef} className="relative">
      <button
        type="button"
        onClick={handleToggle}
        title="Thông báo"
        aria-label="Thông báo"
        className="relative p-1.5 rounded-lg text-slate-500 hover:text-slate-900 hover:bg-slate-100 transition cursor-pointer"
      >
        <Bell className="h-4.5 w-4.5" />
        {unreadCount > 0 && (
          <span className="absolute -top-0.5 -right-0.5 min-w-[16px] h-4 px-1 rounded-full bg-rose-600 text-white text-[10px] font-extrabold flex items-center justify-center shadow-xs">
            {unreadCount > 9 ? "9+" : unreadCount}
          </span>
        )}
      </button>

      {open && (
        <div className="absolute right-0 mt-2 w-80 sm:w-96 bg-white border border-slate-200 rounded-2xl shadow-2xl z-50 overflow-hidden animate-in fade-in zoom-in-95 duration-150">
          <div className="px-4 py-3 border-b border-slate-100 flex items-center justify-between bg-slate-50/70">
            <span className="text-xs font-bold text-slate-800">
              Thông báo ({unreadCount} chưa đọc)
            </span>
            {unreadCount > 0 && (
              <button
                type="button"
                onClick={markAllRead}
                className="text-[11px] font-bold text-sky-600 hover:text-sky-700 flex items-center gap-1 cursor-pointer"
              >
                <CheckCheck className="h-3.5 w-3.5" />
                <span>Đọc tất cả</span>
              </button>
            )}
          </div>

          <div className="max-h-80 overflow-y-auto divide-y divide-slate-100">
            {loading && items.length === 0 ? (
              <div className="p-6 text-center text-xs text-slate-400">Đang tải thông báo...</div>
            ) : items.length === 0 ? (
              <div className="p-8 text-center text-xs text-slate-400 space-y-1">
                <Bell className="h-7 w-7 mx-auto text-slate-300" />
                <p>Bạn chưa có thông báo nào.</p>
              </div>
            ) : (
              items.map((n) => (
                <button
                  key={n.id}
                  type="button"
                  onClick={() => handleClickItem(n)}
                  className={`w-full p-3 text-left hover:bg-slate-50 transition flex items-start gap-2.5 cursor-pointer ${
                    !n.is_read ? "bg-sky-50/50" : "bg-white"
                  }`}
                >
                  <div className="h-8 w-8 rounded-xl bg-white border border-slate-200/80 flex items-center justify-center shrink-0 mt-0.5 shadow-2xs">
                    {renderIcon(n.notification_type)}
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-start justify-between gap-2">
                      <span className="text-xs font-bold text-slate-900 leading-snug">
                        {n.title}
                      </span>
                      {!n.is_read && (
                        <span className="h-2 w-2 rounded-full bg-sky-600 shrink-0 mt-1" />
                      )}
                    </div>
                    <p className="text-[11px] text-slate-600 mt-0.5 line-clamp-2 leading-relaxed">
                      {n.body}
                    </p>
                    <span className="text-[10px] text-slate-400 block mt-1">
                      {new Date(n.created_at).toLocaleString("vi-VN")}
                    </span>
                  </div>
                </button>
              ))
            )}
          </div>
        </div>
      )}
    </div>
  );
}
