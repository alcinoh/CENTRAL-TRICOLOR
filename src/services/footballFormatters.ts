const BRAZIL_TZ = 'America/Sao_Paulo';

export function formatMatchDatePtBr(iso: string): string {
  try {
    return new Intl.DateTimeFormat('pt-BR', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      timeZone: BRAZIL_TZ,
    })
      .format(new Date(iso))
      .replace(/\./g, '');
  } catch {
    return iso;
  }
}

export function formatMatchTimePtBr(iso: string): string {
  try {
    return new Intl.DateTimeFormat('pt-BR', {
      hour: '2-digit',
      minute: '2-digit',
      timeZone: BRAZIL_TZ,
    }).format(new Date(iso));
  } catch {
    return '--:--';
  }
}

export function formatMatchDateTimePtBr(iso: string): string {
  try {
    const datePart = new Intl.DateTimeFormat('pt-BR', {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
      timeZone: BRAZIL_TZ,
    }).format(new Date(iso));
    const timePart = formatMatchTimePtBr(iso);
    return `${datePart} · ${timePart}`;
  } catch {
    return iso;
  }
}

export function formatCompetitionRoundPtBr(round: string | null): string | null {
  if (!round) {
    return null;
  }
  const regularMatch = round.match(/^Regular Season\s*-\s*(\d+)$/i);
  if (regularMatch) {
    return `Rodada ${regularMatch[1]}`;
  }
  const groupMatch = round.match(/^Group(?: Stage)?\s*-\s*(.+)$/i);
  if (groupMatch) {
    return `Fase de grupos · ${groupMatch[1]}`;
  }
  const firstStageMatch = round.match(/^1st Phase\s*-\s*(\d+)$/i);
  if (firstStageMatch) {
    return `1ª fase · Rodada ${firstStageMatch[1]}`;
  }
  const map: Record<string, string> = {
    'Round of 16': 'Oitavas de final',
    'Quarter-finals': 'Quartas de final',
    'Semi-finals': 'Semifinal',
    Final: 'Final',
    '3rd Round': '3ª fase',
  };
  return map[round] ?? round;
}

export function formatStatusPtBr(statusShort: string, elapsed: number | null): string {
  switch (statusShort) {
    case 'FT':
      return 'Encerrado';
    case 'AET':
      return 'Encerrado (Prorr.)';
    case 'PEN':
      return 'Encerrado (Pên.)';
    case 'NS':
      return 'Agendado';
    case 'TBD':
      return 'Horário a definir';
    case '1H':
      return elapsed !== null ? `1º tempo · ${elapsed}'` : '1º tempo';
    case 'HT':
      return 'Intervalo';
    case '2H':
      return elapsed !== null ? `2º tempo · ${elapsed}'` : '2º tempo';
    case 'ET':
      return elapsed !== null ? `Prorrogação · ${elapsed}'` : 'Prorrogação';
    case 'BT':
      return 'Intervalo (Prorr.)';
    case 'P':
      return 'Disputa de pênaltis';
    case 'PST':
      return 'Adiado';
    case 'CANC':
      return 'Cancelado';
    case 'SUSP':
      return 'Suspenso';
    case 'LIVE':
      return elapsed !== null ? `Ao vivo · ${elapsed}'` : 'Ao vivo';
    case 'INT':
      return 'Interrompido';
    default:
      return statusShort;
  }
}

export function formatEventLabelPtBr(type: string, detail: string): string {
  if (type === 'Goal') {
    if (detail.toLowerCase().includes('own')) {
      return 'Gol contra';
    }
    if (detail.toLowerCase().includes('penalty')) {
      return 'Gol de pênalti';
    }
    return 'Gol';
  }
  if (type === 'Card') {
    if (detail.toLowerCase().includes('red')) {
      return 'Cartão vermelho';
    }
    if (detail.toLowerCase().includes('yellow')) {
      return 'Cartão amarelo';
    }
    return 'Cartão';
  }
  if (type === 'subst') {
    return 'Substituição';
  }
  if (type === 'Var') {
    return `VAR · ${detail || 'Revisão'}`;
  }
  return detail || type;
}

export function formatGoalDiff(gd: number): string {
  if (gd > 0) {
    return `+${gd}`;
  }
  return String(gd);
}

export function formatVenue(name: string | null, city: string | null): string {
  if (name && city) {
    const cleanCity = city.split(',')[0]?.trim();
    if (cleanCity && !name.toLowerCase().includes(cleanCity.toLowerCase())) {
      return `${name} · ${cleanCity}`;
    }
    return name;
  }
  if (name) {
    return name;
  }
  if (city) {
    return city;
  }
  return 'Estádio não informado';
}

export function formatCompetitionNamePtBr(name: string): string {
  switch (name) {
    case 'Serie A':
      return 'Brasileirão Série A';
    case 'Paulista - A1':
      return 'Paulistão Série A1';
    case 'Copa Do Brasil':
      return 'Copa do Brasil';
    default:
      return name;
  }
}

export function formatSeasonLabelPtBr(
  season: number | null | undefined,
  isSeasonEnded?: boolean
): string {
  if (!season) {
    return isSeasonEnded ? '2026 (encerrada)' : '2026';
  }
  return isSeasonEnded ? `${season} (encerrada)` : String(season);
}
