import { createContext, useContext } from 'react';
import { AppNotification } from '../types';

export interface NotificationContextValue {
  notifications: AppNotification[];
  unreadCount: number;
  markAsRead: (notifId: string) => void;
  markAllAsRead: () => void;
}

export const NotificationContext = createContext<NotificationContextValue>({
  notifications: [],
  unreadCount: 0,
  markAsRead: () => undefined,
  markAllAsRead: () => undefined,
});

export function useNotifications() {
  return useContext(NotificationContext);
}
