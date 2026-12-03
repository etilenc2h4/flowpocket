"use client";

import { useState, useCallback, useEffect } from "react";
import { notificationService } from "../notification-service";
import { NotificationItem } from "../types";

export function useNotifications(enabled: boolean) {
  const [items, setItems] = useState<NotificationItem[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [loading, setLoading] = useState(false);

  const fetchNotifications = useCallback(async () => {
    if (!enabled) return;
    setLoading(true);
    try {
      const res = await notificationService.list(false, 25);
      if (res.data) {
        setItems(res.data.items);
        setUnreadCount(res.data.unread_count);
      }
    } catch {
      // Ignore transient errors
    } finally {
      setLoading(false);
    }
  }, [enabled]);

  useEffect(() => {
    if (!enabled) {
      setItems([]);
      setUnreadCount(0);
      return;
    }
    fetchNotifications();
    const interval = setInterval(fetchNotifications, 60000);
    return () => clearInterval(interval);
  }, [enabled, fetchNotifications]);

  const markRead = async (id: string) => {
    const res = await notificationService.markRead(id);
    if (res.data) {
      setItems((prev) =>
        prev.map((n) => (n.id === id ? { ...n, is_read: true } : n))
      );
      setUnreadCount((c) => Math.max(0, c - 1));
    }
  };

  const markAllRead = async () => {
    const res = await notificationService.markAllRead();
    if (res.data) {
      setItems((prev) => prev.map((n) => ({ ...n, is_read: true })));
      setUnreadCount(0);
    }
  };

  return {
    items,
    unreadCount,
    loading,
    fetchNotifications,
    markRead,
    markAllRead,
  };
}
