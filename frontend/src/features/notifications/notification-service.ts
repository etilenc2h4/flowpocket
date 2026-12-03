import { apiRequest } from "@/lib/api-client";
import {
  NotificationItem,
  NotificationListResponse,
  VapidKeyResponse,
} from "./types";

export const notificationService = {
  list: async (unreadOnly: boolean = false, limit: number = 30) => {
    return apiRequest<NotificationListResponse>(
      `/api/v1/notifications?unread_only=${unreadOnly}&limit=${limit}`
    );
  },

  markRead: async (id: string) => {
    return apiRequest<NotificationItem>(`/api/v1/notifications/${id}/read`, {
      method: "POST",
    });
  },

  markAllRead: async () => {
    return apiRequest<{ message: string; updated_count: number }>(
      "/api/v1/notifications/read-all",
      {
        method: "POST",
      }
    );
  },

  getVapidPublicKey: async () => {
    return apiRequest<VapidKeyResponse>("/api/v1/notifications/vapid-public-key");
  },

  savePushSubscription: async (subscription: PushSubscriptionJSON) => {
    return apiRequest<{ message: string; subscribed: boolean }>(
      "/api/v1/notifications/push-subscription",
      {
        method: "POST",
        body: JSON.stringify({
          endpoint: subscription.endpoint,
          keys: subscription.keys || {},
          expirationTime: subscription.expirationTime ?? null,
        }),
      }
    );
  },

  removePushSubscription: async () => {
    return apiRequest<{ message: string; subscribed: boolean }>(
      "/api/v1/notifications/push-subscription",
      {
        method: "DELETE",
      }
    );
  },
};
