import { useEffect, useState } from 'react';
import { VehicleCategory } from '../types';

interface VehicleMediaProps {
  src?: string;
  alt: string;
  brand: string;
  model: string;
  type: VehicleCategory;
  className?: string;
  emptyLabel?: string;
}

export function VehicleMedia({
  src,
  alt,
  brand,
  model,
  type,
  className = 'h-48 w-full',
  emptyLabel,
}: VehicleMediaProps) {
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setFailed(false);
  }, [src]);

  if (src && !failed) {
    return (
      <div className={`relative overflow-hidden bg-[#E6E8EE] ${className}`}>
        <img
          src={src}
          alt={alt}
          referrerPolicy="no-referrer"
          onError={() => setFailed(true)}
          className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.03]"
        />
      </div>
    );
  }

  return (
    <div
      className={`relative flex flex-col items-center justify-center overflow-hidden bg-gradient-to-br from-[#ECEEF4] via-[#E4E7EF] to-[#D9DDF0] px-6 text-center ${className}`}
    >
      <svg
        viewBox="0 0 220 90"
        className="h-20 w-44 text-[#34384A]/80"
        fill="none"
        aria-hidden="true"
      >
        <path
          d="M28 58h164c6 0 10-4 10-10v-5c0-5-3-9-8-10l-26-6-22-16c-5-4-11-6-18-6H82c-8 0-16 3-22 9L42 32l-18 4c-5 1-8 5-8 10v2c0 6 5 10 12 10Z"
          fill="currentColor"
          fillOpacity="0.14"
          stroke="currentColor"
          strokeWidth="2.2"
          strokeLinejoin="round"
        />
        <path
          d="M62 32l15-14c4-4 9-6 15-6h34c6 0 11 2 16 6l16 14H62Z"
          fill="#FFFFFF"
          fillOpacity="0.65"
          stroke="currentColor"
          strokeWidth="1.6"
          strokeLinejoin="round"
        />
        <circle cx="62" cy="58" r="13" fill="#1C1F26" />
        <circle cx="62" cy="58" r="6" fill="#E6E8EE" />
        <circle cx="158" cy="58" r="13" fill="#1C1F26" />
        <circle cx="158" cy="58" r="6" fill="#E6E8EE" />
      </svg>
      <span className="mt-1 text-xs font-medium text-[#5B606B]">
        {emptyLabel || `${brand} ${model} · ${type}`}
      </span>
    </div>
  );
}
