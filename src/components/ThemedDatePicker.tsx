import { useEffect, useMemo, useRef, useState } from 'react';
import { Calendar, ChevronLeft, ChevronRight, X } from 'lucide-react';

interface ThemedDatePickerProps {
  id?: string;
  value: string;
  onChange: (nextIso: string) => void;
  min?: string;
  max?: string;
  blockedDates?: string[];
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
  rangeStart,
  rangeEnd,
  placeholder = 'Select date',
  allowClear = true,
  yearRange,
  surface = 'light',
  className = '',
}: ThemedDatePickerProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const todayObj = new Date();
  const todayIso = toISODate(
    todayObj.getFullYear(),
    todayObj.getMonth(),
    todayObj.getDate(),
  );

  const initialRef = parseISODate(value) || parseISODate(min) || {
    year: todayObj.getFullYear(),
    month: todayObj.getMonth(),
    day: todayObj.getDate(),
  };

  const [open, setOpen] = useState(false);
  const [viewYear, setViewYear] = useState(initialRef.year);
  const [viewMonth, setViewMonth] = useState(initialRef.month);

  useEffect(() => {
    const parsed = parseISODate(value);
    if (parsed) {
      setViewYear(parsed.year);
      setViewMonth(parsed.month);
    }
  }, [value]);

  useEffect(() => {
    if (!open) return;
    const handlePointerDown = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', handlePointerDown);
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [open]);

  const blockedSet = useMemo(() => new Set(blockedDates), [blockedDates]);

  const years = useMemo(() => {
    const minY = yearRange?.[0] ?? 1945;
    const maxY = yearRange?.[1] ?? todayObj.getFullYear() + 12;
    const list: number[] = [];
    for (let y = maxY; y >= minY; y--) {
      list.push(y);
    }
    return list;
  }, [yearRange, todayObj]);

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

  const goPrevMonth = () => {
    if (viewMonth === 0) {
      setViewMonth(11);
      setViewYear((y) => y - 1);
    } else {
      setViewMonth((m) => m - 1);
    }
  };

  const goNextMonth = () => {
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
    return false;
  };

  const todayAvailable = !isDisabled(todayIso);

  const bgClass = surface === 'white' ? 'bg-white' : 'bg-[#F4F5F7]';

  return (
    <div ref={containerRef} className={`relative ${className}`}>
      <div className="relative flex items-center">
        <button
          id={id}
          type="button"
          onClick={() => {
            if (!open) {
              const target = parseISODate(value) || parseISODate(min);
              if (target) {
                setViewYear(target.year);
                setViewMonth(target.month);
              }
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

      {open && (
        <div
          role="dialog"
          aria-label="Choose date"
          className="absolute left-0 z-50 mt-2 w-72 max-w-[calc(100vw-2rem)] rounded-2xl border border-[#DCE0E8] bg-white p-3.5 shadow-xl"
        >
          {/* Header: Month / Year navigation */}
          <div className="flex items-center justify-between gap-1.5 border-b border-[#ECEDF2] pb-2.5">
            <button
              type="button"
              onClick={goPrevMonth}
              aria-label="Previous month"
              className="flex h-8 w-8 items-center justify-center rounded-lg border border-[#E2E5EC] bg-[#F8F9FB] text-[#1C1F26] hover:border-[#6B47E9] hover:text-[#6B47E9] cursor-pointer"
            >
              <ChevronLeft className="h-4 w-4" />
            </button>

            <div className="flex items-center gap-1.5">
              <select
                aria-label="Month"
                value={viewMonth}
                onChange={(e) => setViewMonth(Number(e.target.value))}
                className="h-8 rounded-lg border border-[#E2E5EC] bg-[#F8F9FB] px-2 text-xs font-bold text-[#1C1F26] focus:border-[#6B47E9] focus:outline-none cursor-pointer"
              >
                {MONTHS.map((mName, idx) => (
                  <option key={mName} value={idx}>
                    {mName.slice(0, 3)}
                  </option>
                ))}
              </select>

              <select
                aria-label="Year"
                value={viewYear}
                onChange={(e) => setViewYear(Number(e.target.value))}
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
              onClick={goNextMonth}
              aria-label="Next month"
              className="flex h-8 w-8 items-center justify-center rounded-lg border border-[#E2E5EC] bg-[#F8F9FB] text-[#1C1F26] hover:border-[#6B47E9] hover:text-[#6B47E9] cursor-pointer"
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
        </div>
      )}
    </div>
  );
}
