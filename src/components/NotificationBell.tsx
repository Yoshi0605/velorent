import { useEffect, useRef, useState } from 'react';
import {
  Bell,
  CalendarClock,
  CheckCheck,
  CheckCircle2,
  CreditCard,
  Info,
  RotateCcw,
  ShieldCheck,
  XCircle,
} from 'lucide-react';
import { AppNotification, NotificationKind } from '../types';
import { useNotifications } from '../context/NotificationContext';
import { formatPeso } from '../utils/rentalHelpers';

interface NotificationBellProps {
  onNavigate: (path: string) => void;
  align?: 'left' | 'right';
}

function KindIcon({ kind, title }: { kind: NotificationKind; title?: string }) {
  switch (kind) {
    case 'approved':
      return <CheckCircle2 className="h-4 w-4 text-[#1E6B34]" />;
    case 'rejected':
      return <XCircle className="h-4 w-4 text-[#B3261E]" />;
    case 'refunded':
      return <RotateCcw className="h-4 w-4 text-[#6B47E9]" />;
    case 'payment':
      return <CreditCard className="h-4 w-4 text-[#6B47E9]" />;
    case 'booking':
      return <CalendarClock className="h-4 w-4 text-[#B45309]" />;
    case 'license': {
      const lower = (title || '').toLowerCase();
      if (lower.includes('rejected') || lower.includes('resubmission')) {
        return <XCircle className="h-4 w-4 text-[#B3261E]" />;
      }
      if (
        lower.includes('pending') ||
        lower.includes('registered') ||
        lower.includes('updated') ||
        lower.includes('awaiting')
      ) {
        return <ShieldCheck className="h-4 w-4 text-[#B45309]" />;
      }
      return <ShieldCheck className="h-4 w-4 text-[#1E6B34]" />;
    }
    default:
      return <Info className="h-4 w-4 text-[#5B606B]" />;
  }
}

function formatTimeLabel(iso: string): string {
  if (!iso) return '';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return date.toLocaleString('en-PH', {
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });
}

export function NotificationBell({
  onNavigate,
  align = 'right',
}: NotificationBellProps) {
  const { notifications, unreadCount, markAsRead, markAllAsRead } =
    useNotifications();
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const displayUnread = unreadCount > 9 ? '9+' : String(unreadCount);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (e: MouseEvent) => {
      if (
        containerRef.current &&
        !containerRef.current.contains(e.target as Node)
      ) {
        setOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', onPointerDown);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onPointerDown);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [open]);

  const handleItemClick = (n: AppNotification) => {
    if (!n.read) {
      markAsRead(n.id);
    }
    setOpen(false);
    if (n.link) {
      onNavigate(n.link);
    }
  };

  return (
    <div ref={containerRef} className="relative shrink-0">
      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        aria-label={
          unreadCount > 0
            ? `Notifications (${unreadCount} unread)`
            : 'Notifications'
        }
        aria-expanded={open}
        className="relative flex h-9 w-9 items-center justify-center rounded-lg border border-[#D2D5DC] bg-white text-[#1C1F26] transition-colors hover:border-[#6B47E9] hover:text-[#6B47E9] cursor-pointer"
      >
        <Bell className="h-4 w-4" />
        {unreadCount > 0 && (
          <span
            aria-hidden="true"
            className="font-mono-num absolute -top-1.5 -right-1.5 flex h-5 min-w-[20px] items-center justify-center rounded-full bg-[#B3261E] px-1 text-[10px] font-bold text-white ring-2 ring-[#EAECEE]"
          >
            {displayUnread}
          </span>
        )}
      </button>

      {open && (
        <div
          role="dialog"
          aria-label="Notifications list"
          className={`absolute top-11 z-50 w-[min(92vw,360px)] overflow-hidden rounded-2xl border border-[#D5D8DE] bg-white shadow-2xl ${
            align === 'right' ? 'right-0' : 'left-0'
          }`}
        >
          <div className="flex items-center justify-between border-b border-[#ECEDF2] px-4 py-3">
            <div className="flex items-center gap-2">
              <h3 className="font-display text-sm font-bold text-[#1C1F26]">
                Notifications
              </h3>
              {unreadCount > 0 && (
                <span className="rounded-md bg-[#F3EFFE] px-1.5 py-0.5 text-[11px] font-semibold text-[#6B47E9]">
                  {displayUnread} new
                </span>
              )}
            </div>
            {unreadCount > 0 && (
              <button
                type="button"
                onClick={markAllAsRead}
                className="inline-flex items-center gap-1 text-xs font-semibold text-[#6B47E9] hover:underline cursor-pointer"
              >
                <CheckCheck className="h-3.5 w-3.5" />
                <span>Mark all read</span>
              </button>
            )}
          </div>

          <div className="max-h-96 overflow-y-auto divide-y divide-[#ECEDF2]">
            {notifications.length === 0 ? (
              <div className="px-4 py-8 text-center text-xs text-[#5B606B]">
                No notifications yet. Reservation, payment, and refund status updates appear here.
              </div>
            ) : (
              notifications.slice(0, 25).map((n) => (
                <button
                  key={n.id}
                  type="button"
                  onClick={() => handleItemClick(n)}
                  className={`flex w-full items-start gap-3 px-4 py-3 text-left transition-colors hover:bg-[#F8F9FB] cursor-pointer ${
                    !n.read ? 'bg-[#F8F6FF]' : 'bg-white'
                  }`}
                >
                  <div className="mt-0.5 shrink-0">
                    <KindIcon kind={n.kind} title={n.title} />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-start justify-between gap-2">
                      <p className="text-xs font-bold text-[#1C1F26] leading-snug">
                        {n.title}
                      </p>
                      {!n.read && (
                        <span
                          aria-label="Unread"
                          className="mt-1 h-2 w-2 shrink-0 rounded-full bg-[#6B47E9]"
                        />
                      )}
                    </div>
                    <p className="mt-0.5 text-xs text-[#4A4F5A] leading-relaxed">
                      {n.message}
                    </p>
                    {n.reason && (
                      <p className="mt-1.5 rounded-md border border-[#F2C6C2] bg-[#FEF2F2] px-2 py-1 text-[11px] font-medium text-[#991B1B]">
                        Reason: {n.reason}
                      </p>
                    )}
                    {n.refundAmount !== undefined && n.refundAmount > 0 && (
                      <p className="mt-1.5 rounded-md border border-[#D8CEF9] bg-[#F3EFFE] px-2 py-1 text-[11px] font-semibold text-[#5935D6]">
                        Refund issued: {formatPeso(n.refundAmount)}
                      </p>
                    )}
                    <p className="mt-1 text-[11px] text-[#7B8190]">
                      {formatTimeLabel(n.createdAt)}
                    </p>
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
