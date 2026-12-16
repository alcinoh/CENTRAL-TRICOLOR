import { useEffect, useMemo, useState } from 'react';
import {
  resolveClubCrestRenderState,
  type ClubLookupQuery,
  type ClubRegistryEntry,
} from '../../config/clubRegistrySeed';
import { useOptionalClubRegistryClubs } from '../../providers/FootballDataProvider';
import { SpfcCrest } from '../brand/SpfcCrest';

export interface ClubCrestProps {
  name: string;
  canonicalId?: string | null;
  dadosFutebolId?: number | null;
  apiFootballId?: number | null;
  state?: string | null;
  competitionContext?: string | null;
  abbr?: string | null;
  crestUrl?: string | null;
  isSpfc?: boolean;
  size?: number;
  className?: string;
  clubsOverride?: readonly ClubRegistryEntry[];
}

export function ClubCrest({
  name,
  canonicalId,
  dadosFutebolId,
  apiFootballId,
  state,
  competitionContext,
  abbr,
  crestUrl,
  isSpfc,
  size = 32,
  className = '',
  clubsOverride,
}: ClubCrestProps) {
  const contextClubs = useOptionalClubRegistryClubs();
  const clubs = clubsOverride ?? contextClubs;
  const [imageFailed, setImageFailed] = useState(false);

  const query = useMemo<ClubLookupQuery>(
    () => ({
      name,
      canonicalId,
      dadosFutebolId,
      apiFootballId,
      state,
      competitionContext,
      abbr,
      directVerifiedCrestUrl: crestUrl,
      isSpfcHint: isSpfc,
    }),
    [
      name,
      canonicalId,
      dadosFutebolId,
      apiFootballId,
      state,
      competitionContext,
      abbr,
      crestUrl,
      isSpfc,
    ]
  );

  const baseState = useMemo(
    () => resolveClubCrestRenderState(clubs, query, false),
    [clubs, query]
  );

  useEffect(() => {
    setImageFailed(false);
  }, [baseState.src]);

  const renderState = useMemo(
    () => (imageFailed ? resolveClubCrestRenderState(clubs, query, true) : baseState),
    [clubs, query, imageFailed, baseState]
  );

  // Absolute SPFC invariant: ALWAYS render the official local SVG via <SpfcCrest />
  if (renderState.mode === 'official_spfc_svg') {
    return (
      <span
        data-crest-mode="official_spfc_svg"
        data-club-id="sao-paulo"
        className={`inline-flex shrink-0 items-center justify-center ${className}`}
      >
        <SpfcCrest size={size} />
      </span>
    );
  }

  if (renderState.mode === 'verified_image' && renderState.src) {
    return (
      <span
        style={{ width: size, height: size }}
        data-crest-mode="verified_image"
        data-club-id={renderState.canonicalId ?? undefined}
        className={`inline-flex shrink-0 items-center justify-center ${className}`}
      >
        <img
          src={renderState.src}
          alt={renderState.alt}
          width={size}
          height={size}
          loading="lazy"
          decoding="async"
          draggable={false}
          referrerPolicy="no-referrer"
          onError={() => setImageFailed(true)}
          className="h-full w-full select-none object-contain"
        />
      </span>
    );
  }

  const monogramTextSize = size <= 24 ? 'text-[9px]' : size <= 30 ? 'text-[10px]' : 'text-[11px]';

  return (
    <span
      role="img"
      aria-label={renderState.alt}
      title={name}
      style={{ width: size, height: size }}
      data-crest-mode="monogram_fallback"
      data-club-id={renderState.canonicalId ?? undefined}
      className={`inline-flex shrink-0 select-none items-center justify-center rounded-full border border-white/15 bg-white/[0.05] font-mono font-semibold tracking-tight text-zinc-200 ${monogramTextSize} ${className}`}
    >
      {renderState.monogram}
    </span>
  );
}
