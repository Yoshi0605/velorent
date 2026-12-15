import { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  Bell,
  CheckCircle2,
  CreditCard,
  RotateCcw,
  ShieldCheck,
  X,
  XCircle,
} from 'lucide-react';
import { AppNotification } from '../types';
import { formatPeso } from '../utils/rentalHelpers';

interface NotificationPopupProps {
  notification: AppNotification | null;
  onDismiss: () => void;
  onOpen: (notif: AppNotification) => void;
}

export function NotificationPopup({
  notification,
  onDismiss,
  onOpen,
}: NotificationPopupProps) {
  const [paused, setPaused] = useState(false);

  useEffect(() => {
    if (!notification || paused) return;
    const timer = window.setTimeout(() => {
      onDismiss();
    }, 7500);
    return () => window.clearTimeout(timer);
  }, [notification, paused, onDismiss]);

  const badgeStyle = (notif: AppNotification) => {
    if (notif.kind === 'license') {
      const lower = notif.title.toLowerCase();
      if (lower.includes('rejected') || lower.includes('resubmission')) {
        return {
          border: 'border-[#F2C6C2]',
          label: 'Action needed',
          accent: 'text-[#B3261E]',
          Icon: XCircle,
        };
      }
      if (
        lower.includes('pending') ||
        lower.includes('registered') ||
        lower.includes('updated') ||
        lower.includes('awaiting')
      ) {
        return {
          border: 'border-[#F3D8A8]',
          label: 'Verification review',
          accent: 'text-[#B45309]',
          Icon: ShieldCheck,
        };
      }
      return {
        border: 'border-[#BBE5C8]',
        label: 'Verification approved',
        accent: 'text-[#1E6B34]',
        Icon: ShieldCheck,
      };
    }
    if (notif.kind === 'approved') {
      return {
        border: 'border-[#BBE5C8]',
        label: 'Status approved',
        accent: 'text-[#1E6B34]',
        Icon: CheckCircle2,
      };
    }
    if (notif.kind === 'rejected') {
      return {
        border: 'border-[#F2C6C2]',
        label: 'Action needed',
        accent: 'text-[#B3261E]',
        Icon: XCircle,
      };
    }
    if (notif.kind === 'refunded') {
      return {
        border: 'border-[#D8CEF9]',
        label: 'Refund issued',
        accent: 'text-[#6B47E9]',
        Icon: RotateCcw,
      };
    }
    if (notif.kind === 'payment') {
      return {
        border: 'border-[#D8CEF9]',
        label: 'Payment update',
        accent: 'text-[#6B47E9]',
        Icon: CreditCard,
      };
    }
    return {
      border: 'border-[#D5D8DE]',
      label: 'Booking update',
      accent: 'text-[#6B47E9]',
      Icon: Bell,
    };
  };

  return (
    <div
      aria-live="polite"
      className="pointer-events-none fixed top-20 right-4 z-[95] w-[calc(100vw-2rem)] max-w-sm"
    >
      <AnimatePresence>
        {notification && (() => {
          const meta = badgeStyle(notification);
          const Icon = meta.Icon;
          return (
            <motion.div
              key={notification.id}
              initial={{ opacity: 0, y: -12, scale: 0.97 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: -10, scale: 0.97 }}
              transition={{ duration: 0.2 }}
              onMouseEnter={() => setPaused(true)}
              onMouseLeave={() => setPaused(false)}
              onClick={() => onOpen(notification)}
              className={`pointer-events-auto cursor-pointer rounded-2xl border ${meta.border} bg-white p-4 shadow-2xl transition-shadow hover:shadow-xl`}
            >
              <div className="flex items-start gap-3">
                <div className={`mt-0.5 shrink-0 ${meta.accent}`}>
                  <Icon className="h-5 w-5" />
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center justify-between gap-2">
                    <span className={`text-[11px] font-bold ${meta.accent}`}>
                      {meta.label}
                    </span>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onDismiss();
                      }}
                      aria-label="Dismiss notification"
                      className="rounded-md p-0.5 text-[#7B8190] hover:bg-[#F4F5F7] hover:text-[#1C1F26] cursor-pointer"
                    >
                      <X className="h-4 w-4" />
                    </button>
                  </div>

                  <p className="font-display mt-0.5 text-sm font-bold text-[#1C1F26]">
                    {notification.title}
                  </p>
                  <p className="mt-1 text-xs leading-relaxed text-[#4A4F5A]">
                    {notification.message}
                  </p>

                  {notification.reason && (
                    <div className="mt-2 rounded-lg border border-[#F2C6C2] bg-[#FEF2F2] px-2.5 py-1.5 text-[11px] text-[#991B1B]">
                      <strong>Reason:</strong> {notification.reason}
                    </div>
                  )}

                  {notification.refundAmount !== undefined &&
                    notification.refundAmount > 0 && (
                      <div className="mt-2 rounded-lg border border-[#D8CEF9] bg-[#F6F3FF] px-2.5 py-1.5 text-[11px] font-semibold text-[#5935D6]">
                        Auto-refund processed: {formatPeso(notification.refundAmount)}
                      </div>
                    )}

                  <div className="mt-3 flex items-center gap-2">
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onOpen(notification);
                      }}
                      className="h-8 rounded-lg bg-[#6B47E9] px-3 text-xs font-semibold text-white hover:bg-[#5935D6] cursor-pointer"
                    >
                      View details
                    </button>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onDismiss();
                      }}
                      className="h-8 rounded-lg border border-[#D5D8DE] bg-white px-3 text-xs font-semibold text-[#4A4F5A] hover:bg-[#F7F8FA] cursor-pointer"
                    >
                      Dismiss
                    </button>
                  </div>
                </div>
              </div>
            </motion.div>
          );
        })()}
      </AnimatePresence>
    </div>
  );
}
