import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Calendar, ChevronLeft, ChevronRight, X } from 'lucide-react';

interface ThemedDatePickerProps {
  id?: string;
  value: string;
  onChange: (nextIso: string) => void;
  min?: string;
  max?: string;
  blockedDates?: string[];
  blockedRanges?: Array<{ start: string; end: string }>;
  rangeStart?: string;
  rangeEnd?: string;
  placeholder?: string;
  allowClear?: boolean;
  yearRange?: [number, number];
  surface?: 'light' | 'white';
  className?: string;
}

const WEEKDAYS = ['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa'];
const MONTHS = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

function toISODate(year: number, monthIndex: number, day: number): string {
  return `${year}-${pad2(monthIndex + 1)}-${pad2(day)}`;
}

function parseISODate(iso?: string): { year: number; month: number; day: number } | null {
  if (!iso || !/^\d{4}-\d{2}-\d{2}$/.test(iso)) return null;
  const [y, m, d] = iso.split('-').map(Number);
  if (!y || !m || !d) return null;
  return { year: y, month: m - 1, day: d };
}

function formatDisplayDate(iso: string): string {
  const parsed = parseISODate(iso);
  if (!parsed) return iso;
  const dt = new Date(parsed.year, parsed.month, parsed.day);
  return dt.toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
}

export function ThemedDatePicker({
  id,
  value,
  onChange,
  min,
  max,
  blockedDates = [],
  blockedRanges = [],
  rangeStart,
  rangeEnd,
  placeholder = 'Select date',
  allowClear = true,
  yearRange,
  surface = 'light',
  className = '',
}: ThemedDatePickerProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const popoverRef = useRef<HTMLDivElement>(null);

  const todayObj = new Date();
  const todayIso = toISODate(
    todayObj.getFullYear(),
    todayObj.getMonth(),
    todayObj.getDate(),
  );

  const minParsed = parseISODate(min);
  const maxParsed = parseISODate(max);

  const minBoundYear = yearRange?.[0] ?? minParsed?.year ?? 1945;
  const maxBoundYear = Math.max(
    minBoundYear,
    yearRange?.[1] ?? maxParsed?.year ?? todayObj.getFullYear() + 12,
  );
  const effectiveMinYm = minParsed
    ? { year: Math.max(minParsed.year, minBoundYear), month: minParsed.month }
    : { year: minBoundYear, month: 0 };
  const effectiveMaxYm = maxParsed
    ? { year: Math.min(maxParsed.year, maxBoundYear), month: maxParsed.month }
    : { year: maxBoundYear, month: 11 };

  const clampYearMonth = useCallback(
    (y: number, m: number): { year: number; month: number } => {
      const ym = y * 12 + m;
      const minYm = effectiveMinYm.year * 12 + effectiveMinYm.month;
      const maxYm = effectiveMaxYm.year * 12 + effectiveMaxYm.month;
      if (minYm <= maxYm) {
        const clamped = Math.min(maxYm, Math.max(minYm, ym));
        return { year: Math.floor(clamped / 12), month: clamped % 12 };
      }
      return { year: y, month: m };
    },
    [effectiveMinYm.year, effectiveMinYm.month, effectiveMaxYm.year, effectiveMaxYm.month],
  );

  const rawInitial = parseISODate(value) || parseISODate(min) || {
    year: todayObj.getFullYear(),
    month: todayObj.getMonth(),
    day: todayObj.getDate(),
  };
  const initialRef = clampYearMonth(rawInitial.year, rawInitial.month);

  const [open, setOpen] = useState(false);
  const [viewYear, setViewYear] = useState(initialRef.year);
  const [viewMonth, setViewMonth] = useState(initialRef.month);
  const [popoverCoords, setPopoverCoords] = useState<{
    top: number;
    left: number;
    width: number;
  } | null>(null);

  useEffect(() => {
    const parsed = parseISODate(value);
    if (parsed) {
      const clamped = clampYearMonth(parsed.year, parsed.month);
      setViewYear(clamped.year);
      setViewMonth(clamped.month);
    } else {
      const clamped = clampYearMonth(viewYear, viewMonth);
      if (clamped.year !== viewYear || clamped.month !== viewMonth) {
        setViewYear(clamped.year);
        setViewMonth(clamped.month);
      }
    }
  }, [value, clampYearMonth, viewYear, viewMonth]);

  const updatePopoverPosition = useCallback(() => {
    if (!triggerRef.current) return;
    const rect = triggerRef.current.getBoundingClientRect();
    const margin = 12;
    const targetWidth = Math.min(288, window.innerWidth - margin * 2);
    const measuredHeight = popoverRef.current?.offsetHeight || 340;

    const spaceBelow = window.innerHeight - rect.bottom - margin;
    const spaceAbove = rect.top - margin;

    let top = rect.bottom + 8;
    if (spaceBelow < measuredHeight && spaceAbove > spaceBelow) {
      top = Math.max(margin, rect.top - measuredHeight - 8);
    } else if (spaceBelow < measuredHeight) {
      top = Math.max(margin, window.innerHeight - measuredHeight - margin);
    }

    const left = Math.min(
      Math.max(margin, rect.left),
      Math.max(margin, window.innerWidth - targetWidth - margin),
    );

    setPopoverCoords({ top, left, width: targetWidth });
  }, []);

  useLayoutEffect(() => {
    if (!open) {
      setPopoverCoords(null);
      return;
    }
    updatePopoverPosition();
  }, [open, viewMonth, viewYear, updatePopoverPosition]);

  useEffect(() => {
    if (!open) return;

    const handlePointerDown = (e: MouseEvent) => {
      const target = e.target as Node;
      const inTrigger = containerRef.current?.contains(target);
      const inPopover = popoverRef.current?.contains(target);
      if (!inTrigger && !inPopover) {
        setOpen(false);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    const handleReposition = () => updatePopoverPosition();

    document.addEventListener('mousedown', handlePointerDown);
    window.addEventListener('keydown', handleKeyDown);
    window.addEventListener('resize', handleReposition);
    window.addEventListener('scroll', handleReposition, true);

    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('resize', handleReposition);
      window.removeEventListener('scroll', handleReposition, true);
    };
  }, [open, updatePopoverPosition]);

  const blockedSet = useMemo(() => new Set(blockedDates), [blockedDates]);

  const years = useMemo(() => {
    const minY = effectiveMinYm.year;
    const maxY = Math.max(minY, effectiveMaxYm.year);
    const list: number[] = [];
    // Show upcoming bounded ranges ascending (e.g. 2026, 2027), birth/history ranges descending
    if (minParsed && maxY - minY <= 5) {
      for (let y = minY; y <= maxY; y++) {
        list.push(y);
      }
    } else {
      for (let y = maxY; y >= minY; y--) {
        list.push(y);
      }
    }
    return list;
  }, [effectiveMinYm.year, effectiveMaxYm.year, minParsed]);

  const availableMonths = useMemo(() => {
    const minM = viewYear === effectiveMinYm.year ? effectiveMinYm.month : 0;
    const maxM = viewYear === effectiveMaxYm.year ? effectiveMaxYm.month : 11;
    return MONTHS.map((name, idx) => ({ name, idx })).filter(
      ({ idx }) => idx >= minM && idx <= maxM,
    );
  }, [viewYear, effectiveMinYm.year, effectiveMinYm.month, effectiveMaxYm.year, effectiveMaxYm.month]);

  const calendarCells = useMemo(() => {
    const firstWeekday = new Date(viewYear, viewMonth, 1).getDay();
    const daysInMonth = new Date(viewYear, viewMonth + 1, 0).getDate();
    const cells: Array<{ iso: string; day: number } | null> = [];

    for (let i = 0; i < firstWeekday; i++) {
      cells.push(null);
    }
    for (let d = 1; d <= daysInMonth; d++) {
      cells.push({
        iso: toISODate(viewYear, viewMonth, d),
        day: d,
      });
    }
    return cells;
  }, [viewYear, viewMonth]);

  const currentYmIndex = viewYear * 12 + viewMonth;
  const minYmIndex = effectiveMinYm.year * 12 + effectiveMinYm.month;
  const maxYmIndex = effectiveMaxYm.year * 12 + effectiveMaxYm.month;
  const canGoPrev = currentYmIndex > minYmIndex;
  const canGoNext = currentYmIndex < maxYmIndex;

  const goPrevMonth = () => {
    if (!canGoPrev) return;
    if (viewMonth === 0) {
      setViewMonth(11);
      setViewYear((y) => y - 1);
    } else {
      setViewMonth((m) => m - 1);
    }
  };

  const goNextMonth = () => {
    if (!canGoNext) return;
    if (viewMonth === 11) {
      setViewMonth(0);
      setViewYear((y) => y + 1);
    } else {
      setViewMonth((m) => m + 1);
    }
  };

  const isDisabled = (iso: string): boolean => {
    if (min && iso < min) return true;
    if (max && iso > max) return true;
    if (blockedSet.has(iso)) return true;
    if (blockedRanges.some((r) => r.start <= iso && iso <= r.end)) return true;
    return false;
  };

  const todayAvailable = !isDisabled(todayIso);
  const bgClass = surface === 'white' ? 'bg-white' : 'bg-[#F4F5F7]';

  const popoverNode =
    open && typeof document !== 'undefined'
      ? createPortal(
          <div
            ref={popoverRef}
            role="dialog"
            aria-label="Choose date"
            style={
              popoverCoords
                ? {
                    position: 'fixed',
                    top: `${popoverCoords.top}px`,
                    left: `${popoverCoords.left}px`,
                    width: `${popoverCoords.width}px`,
                    zIndex: 80,
                  }
                : {
                    position: 'fixed',
                    top: '-9999px',
                    left: '-9999px',
                    width: '288px',
                    zIndex: 80,
                  }
            }
            className="rounded-2xl border border-[#DCE0E8] bg-white p-3.5 text-[#1C1F26] shadow-2xl"
          >
            {/* Header: Month / Year navigation */}
            <div className="flex items-center justify-between gap-1.5 border-b border-[#ECEDF2] pb-2.5">
              <button
                type="button"
                disabled={!canGoPrev}
                onClick={goPrevMonth}
                aria-label="Previous month"
                className="flex h-8 w-8 items-center justify-center rounded-lg border border-[#E2E5EC] bg-[#F8F9FB] text-[#1C1F26] hover:border-[#6B47E9] hover:text-[#6B47E9] disabled:cursor-not-allowed disabled:opacity-35 cursor-pointer"
              >
                <ChevronLeft className="h-4 w-4" />
              </button>

              <div className="flex items-center gap-1.5">
                <select
                  aria-label="Month"
                  value={viewMonth}
                  onChange={(e) => {
                    const clamped = clampYearMonth(viewYear, Number(e.target.value));
                    setViewYear(clamped.year);
                    setViewMonth(clamped.month);
                  }}
                  className="h-8 rounded-lg border border-[#E2E5EC] bg-[#F8F9FB] px-2 text-xs font-bold text-[#1C1F26] focus:border-[#6B47E9] focus:outline-none cursor-pointer"
                >
                  {availableMonths.map(({ name, idx }) => (
                    <option key={name} value={idx}>
                      {name.slice(0, 3)}
                    </option>
                  ))}
                </select>

                <select
                  aria-label="Year"
                  value={viewYear}
                  onChange={(e) => {
                    const clamped = clampYearMonth(Number(e.target.value), viewMonth);
                    setViewYear(clamped.year);
                    setViewMonth(clamped.month);
                  }}
                  className="font-mono-num h-8 rounded-lg border border-[#E2E5EC] bg-[#F8F9FB] px-2 text-xs font-bold text-[#1C1F26] focus:border-[#6B47E9] focus:outline-none cursor-pointer"
                >
                  {years.map((y) => (
                    <option key={y} value={y}>
                      {y}
                    </option>
                  ))}
                </select>
              </div>

              <button
                type="button"
                disabled={!canGoNext}
                onClick={goNextMonth}
                aria-label="Next month"
                className="flex h-8 w-8 items-center justify-center rounded-lg border border-[#E2E5EC] bg-[#F8F9FB] text-[#1C1F26] hover:border-[#6B47E9] hover:text-[#6B47E9] disabled:cursor-not-allowed disabled:opacity-35 cursor-pointer"
              >
                <ChevronRight className="h-4 w-4" />
              </button>
            </div>

            {/* Weekday headings */}
            <div className="mt-2.5 grid grid-cols-7 gap-1 text-center text-[11px] font-semibold text-[#7B8190]">
              {WEEKDAYS.map((day) => (
                <span key={day} className="py-1">
                  {day}
                </span>
              ))}
            </div>

            {/* Days grid */}
            <div className="mt-1 grid grid-cols-7 gap-1">
              {calendarCells.map((cell, idx) => {
                if (!cell) {
                  return <span key={`empty-${idx}`} className="h-8" />;
                }
                const disabled = isDisabled(cell.iso);
                const selected = cell.iso === value;
                const isToday = cell.iso === todayIso;
                const inRange = Boolean(
                  rangeStart &&
                    rangeEnd &&
                    cell.iso >= rangeStart &&
                    cell.iso <= rangeEnd &&
                    !disabled,
                );

                return (
                  <button
                    key={cell.iso}
                    type="button"
                    disabled={disabled}
                    onClick={() => {
                      onChange(cell.iso);
                      setOpen(false);
                    }}
                    className={`flex h-8 w-full items-center justify-center rounded-lg text-xs tabular-nums transition-colors ${
                      disabled
                        ? 'cursor-not-allowed text-[#B8BEC9] line-through'
                        : selected
                        ? 'bg-[#6B47E9] font-bold text-white shadow-sm cursor-pointer'
                        : inRange
                        ? 'bg-[#EAE4FD] font-semibold text-[#5935D6] hover:bg-[#DDD3FC] cursor-pointer'
                        : isToday
                        ? 'border border-[#6B47E9] bg-[#F5F2FF] font-semibold text-[#6B47E9] cursor-pointer'
                        : 'text-[#1C1F26] hover:bg-[#F5F2FF] hover:text-[#6B47E9] cursor-pointer'
                    }`}
                  >
                    {cell.day}
                  </button>
                );
              })}
            </div>

            {/* Footer actions */}
            <div className="mt-2.5 flex items-center justify-between border-t border-[#ECEDF2] pt-2.5 text-xs">
              <button
                type="button"
                disabled={!todayAvailable}
                onClick={() => {
                  if (!todayAvailable) return;
                  onChange(todayIso);
                  setOpen(false);
                }}
                className="font-semibold text-[#6B47E9] hover:underline disabled:cursor-not-allowed disabled:opacity-40 cursor-pointer"
              >
                Today
              </button>
              {allowClear && value ? (
                <button
                  type="button"
                  onClick={() => {
                    onChange('');
                    setOpen(false);
                  }}
                  className="font-medium text-[#5B606B] hover:text-[#1C1F26] cursor-pointer"
                >
                  Clear
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => setOpen(false)}
                  className="font-medium text-[#5B606B] hover:text-[#1C1F26] cursor-pointer"
                >
                  Close
                </button>
              )}
            </div>
          </div>,
          document.body,
        )
      : null;

  return (
    <div ref={containerRef} className={`relative ${className}`}>
      <div className="relative flex items-center">
        <button
          ref={triggerRef}
          id={id}
          type="button"
          onClick={() => {
            if (!open) {
              const target = parseISODate(value) || parseISODate(min) || {
                year: todayObj.getFullYear(),
                month: todayObj.getMonth(),
                day: todayObj.getDate(),
              };
              const clamped = clampYearMonth(target.year, target.month);
              setViewYear(clamped.year);
              setViewMonth(clamped.month);
            }
            setOpen((prev) => !prev);
          }}
          aria-expanded={open}
          aria-haspopup="dialog"
          className={`flex h-10 w-full items-center justify-between gap-2 rounded-lg border px-3 text-left text-sm transition-colors cursor-pointer ${bgClass} ${
            open
              ? 'border-[#6B47E9] ring-2 ring-[#6B47E9]/15'
              : 'border-[#D5D8DE] hover:border-[#B8BECA]'
          }`}
        >
          <span
            className={`truncate tabular-nums ${
              value ? 'font-medium text-[#1C1F26]' : 'text-[#7B8190]'
            }`}
          >
            {value ? formatDisplayDate(value) : placeholder}
          </span>
          <Calendar className="h-4 w-4 shrink-0 text-[#6B47E9]" />
        </button>

        {allowClear && value && (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onChange('');
            }}
            aria-label="Clear selected date"
            className="absolute right-8 rounded p-1 text-[#7B8190] hover:bg-[#E4E0FA] hover:text-[#6B47E9] cursor-pointer"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        )}
      </div>

      {popoverNode}
    </div>
  );
}
