interface SpfcCrestProps {
  size?: number;
  /** Mantida apenas por compatibilidade de assinatura; o escudo oficial institucional é exibido integralmente em todos os tamanhos. */
  showStars?: boolean;
  className?: string;
}

const OFFICIAL_CREST_SRC = '/assets/spfc-escudo-oficial.svg';
const OFFICIAL_CREST_RATIO = 59.76 / 59.546;

export function SpfcCrest({
  size = 44,
  className = '',
}: SpfcCrestProps) {
  const height = Math.round(size * OFFICIAL_CREST_RATIO);

  return (
    <img
      src={OFFICIAL_CREST_SRC}
      width={size}
      height={height}
      alt="Escudo oficial do São Paulo Futebol Clube"
      decoding="async"
      draggable={false}
      referrerPolicy="no-referrer"
      className={`inline-block shrink-0 select-none object-contain ${className}`}
    />
  );
}
