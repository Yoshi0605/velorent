import { useState } from 'react';
import { Eye, EyeOff } from 'lucide-react';

interface PasswordInputProps {
  id?: string;
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  autoComplete?: string;
  required?: boolean;
  invalid?: boolean;
  ariaDescribedBy?: string;
  className?: string;
}

export function PasswordInput({
  id,
  value,
  onChange,
  placeholder,
  autoComplete,
  required,
  invalid = false,
  ariaDescribedBy,
  className = 'h-10 w-full rounded-lg border border-[#D5D8DE] bg-[#F4F5F7] pr-16 pl-3 text-sm text-[#1C1F26]',
}: PasswordInputProps) {
  const [visible, setVisible] = useState(false);

  return (
    <div className="relative">
      <input
        id={id}
        type={visible ? 'text' : 'password'}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        autoComplete={autoComplete}
        required={required}
        aria-invalid={invalid || undefined}
        aria-describedby={ariaDescribedBy}
        className={`${className}${
          invalid ? ' border-[#B3261E] bg-[#FEF2F2]/50 focus:outline-none focus:ring-2 focus:ring-[#B3261E]/20' : ''
        }`}
      />
      <button
        type="button"
        onClick={() => setVisible((prev) => !prev)}
        aria-label={visible ? 'Hide password' : 'Show password'}
        className="absolute top-1/2 right-2.5 inline-flex -translate-y-1/2 items-center gap-1 rounded px-1.5 py-1 text-xs font-semibold text-[#5B606B] hover:text-[#1C1F26] cursor-pointer"
      >
        {visible ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
        <span>{visible ? 'Hide' : 'Show'}</span>
      </button>
    </div>
  );
}
