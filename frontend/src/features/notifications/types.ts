export interface NotificationItem {
  id: string;
  recipient_user_id: string;
  sender_user_id: string | null;
  sender_name: string | null;
  notification_type: string;
  title: string;
  body: string;
  link_url: string | null;
  is_read: boolean;
  created_at: string;
}

export interface NotificationListResponse {
  items: NotificationItem[];
  unread_count: number;
  total: number;
}

export interface VapidKeyResponse {
  public_key: string | null;
  enabled: boolean;
}
