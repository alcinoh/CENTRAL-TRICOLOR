import { useState } from 'react';
import { SpfcCrest } from '../brand/SpfcCrest';

interface EditorialImageProps {
  src: string;
  alt: string;
  fill?: boolean;
  aspectClassName?: string;
  className?: string;
  fallbackLabel?: string;
}

export function EditorialImage({
  src,
  alt,
  fill = false,
  aspectClassName = 'aspect-[16/9]',
  className = '',
  fallbackLabel = 'São Paulo Futebol Clube',
}: EditorialImageProps) {
  const [failed, setFailed] = useState(false);

  const containerPositionClass = fill
    ? 'absolute inset-0 h-full w-full overflow-hidden'
    : `relative overflow-hidden ${aspectClassName}`;

  if (failed) {
    return (
      <div
        className={`flex flex-col items-center justify-center bg-gradient-to-br from-[#18181D] via-[#0F0F13] to-[#210708] ${containerPositionClass} ${className}`}
      >
        <SpfcCrest size={52} />
        <span className="mt-3 text-xs font-medium text-zinc-400">{fallbackLabel}</span>
      </div>
    );
  }

  return (
    <div className={`bg-[#121216] ${containerPositionClass} ${className}`}>
      <img
        src={src}
        alt={alt}
        referrerPolicy="no-referrer"
        onError={() => setFailed(true)}
        className="h-full w-full object-cover"
      />
    </div>
  );
}
