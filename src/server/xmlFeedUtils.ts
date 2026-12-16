import type { NewsCategoryId } from '../types/domain';

const NAMED_ENTITIES: Record<string, string> = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  nbsp: ' ',
  ndash: '–',
  mdash: '—',
  hellip: '…',
  ldquo: '"',
  rdquo: '"',
  lsquo: "'",
  rsquo: "'",
  ccedil: 'ç',
  Ccedil: 'Ç',
  aacute: 'á',
  Aacute: 'Á',
  agrave: 'à',
  acirc: 'â',
  atilde: 'ã',
  Atilde: 'Ã',
  eacute: 'é',
  Eacute: 'É',
  ecirc: 'ê',
  iacute: 'í',
  oacute: 'ó',
  ocirc: 'ô',
  otilde: 'õ',
  uacute: 'ú',
  ordm: 'º',
  ordf: 'ª',
};

export function normalizeText(input: string): string {
  return input
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

export function unwrapCdata(raw: string): string {
  return raw.replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1');
}

export function decodeXmlEntities(input: string): string {
  return input.replace(/&(#x[0-9a-fA-F]+|#\d+|[a-zA-Z]+);/g, (full, entity: string) => {
    if (entity.startsWith('#x') || entity.startsWith('#X')) {
      const code = Number.parseInt(entity.slice(2), 16);
      if (Number.isFinite(code) && code > 0 && code <= 0x10ffff) {
        return String.fromCodePoint(code);
      }
      return full;
    }
    if (entity.startsWith('#')) {
      const code = Number.parseInt(entity.slice(1), 10);
      if (Number.isFinite(code) && code > 0 && code <= 0x10ffff) {
        return String.fromCodePoint(code);
      }
      return full;
    }
    return NAMED_ENTITIES[entity] ?? full;
  });
}

/**
 * Strips all HTML/script/style markup, decodes entities, collapses whitespace,
 * and caps length cleanly so only short editorial summaries are kept.
 */
export function sanitizePlainText(raw: string, maxLength?: number): string {
  const withoutCdata = unwrapCdata(raw);
  const withoutDangerousBlocks = withoutCdata
    .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, ' ')
    .replace(/<noscript\b[^>]*>[\s\S]*?<\/noscript>/gi, ' ');
  const withoutTags = withoutDangerousBlocks.replace(/<[^>]+>/g, ' ');
  const decoded = decodeXmlEntities(withoutTags)
    .replace(/\[\s*…\s*\]|\[\.\.\.\]/g, '…')
    .replace(/\s+/g, ' ')
    .trim();

  if (!maxLength || decoded.length <= maxLength) {
    return decoded;
  }

  const sliced = decoded.slice(0, maxLength);
  const lastSpace = sliced.lastIndexOf(' ');
  const cleanCut = lastSpace > Math.floor(maxLength * 0.6) ? sliced.slice(0, lastSpace) : sliced;
  return `${cleanCut.replace(/[,;:.!?-]+$/, '').trim()}…`;
}

const BLOCKED_HOSTS = new Set(['localhost', '127.0.0.1', '0.0.0.0', '::1', '169.254.169.254']);

export function sanitizeExternalHttpUrl(raw: string | null | undefined): string | null {
  if (!raw || typeof raw !== 'string') {
    return null;
  }
  const cleaned = decodeXmlEntities(unwrapCdata(raw)).trim();
  if (!cleaned) {
    return null;
  }
  try {
    const parsed = new URL(cleaned);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
      return null;
    }
    const host = parsed.hostname.toLowerCase();
    if (
      BLOCKED_HOSTS.has(host) ||
      host.startsWith('10.') ||
      host.startsWith('192.168.') ||
      /^172\.(1[6-9]|2\d|3[0-1])\./.test(host)
    ) {
      return null;
    }
    return parsed.toString();
  } catch {
    return null;
  }
}

export function extractTagContent(block: string, tagName: string): string | null {
  const escaped = tagName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const regex = new RegExp(`<${escaped}(?:\\s[^>]*)?>([\\s\\S]*?)<\\/${escaped}>`, 'i');
  const match = block.match(regex);
  return match ? match[1] : null;
}

export function extractAllTagContents(block: string, tagName: string): string[] {
  const escaped = tagName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const regex = new RegExp(`<${escaped}(?:\\s[^>]*)?>([\\s\\S]*?)<\\/${escaped}>`, 'gi');
  const results: string[] = [];
  let match: RegExpExecArray | null;
  while ((match = regex.exec(block)) !== null) {
    results.push(match[1]);
  }
  return results;
}

export function extractBlocks(xml: string, tagName: 'item' | 'entry'): string[] {
  const regex = new RegExp(`<${tagName}(?:\\s[^>]*)?>([\\s\\S]*?)<\\/${tagName}>`, 'gi');
  const blocks: string[] = [];
  let match: RegExpExecArray | null;
  while ((match = regex.exec(xml)) !== null) {
    blocks.push(match[1]);
  }
  return blocks;
}

export function extractImageUrlFromRssItem(itemXml: string): string | null {
  // 1. media:content / media:thumbnail
  const mediaMatch = itemXml.match(
    /<media:(?:content|thumbnail)\b[^>]*\burl=["']([^"']+)["'][^>]*>/i
  );
  if (mediaMatch) {
    const safe = sanitizeExternalHttpUrl(mediaMatch[1]);
    if (safe) {
      return safe;
    }
  }

  // 2. enclosure with image type
  const enclosureMatch = itemXml.match(/<enclosure\b[^>]*>/i);
  if (enclosureMatch && /type=["']image\//i.test(enclosureMatch[0])) {
    const urlMatch = enclosureMatch[0].match(/\burl=["']([^"']+)["']/i);
    if (urlMatch) {
      const safe = sanitizeExternalHttpUrl(urlMatch[1]);
      if (safe) {
        return safe;
      }
    }
  }

  // 3. First <img src="..."> inside description (or content:encoded fallback for image only)
  const desc = extractTagContent(itemXml, 'description');
  const contentEncoded = extractTagContent(itemXml, 'content:encoded');
  for (const candidate of [desc, contentEncoded]) {
    if (!candidate) {
      continue;
    }
    const unwrapped = unwrapCdata(candidate);
    const imgMatch = unwrapped.match(/<img\b[^>]*\bsrc=["']([^"']+)["']/i);
    if (imgMatch) {
      const safe = sanitizeExternalHttpUrl(imgMatch[1]);
      if (safe) {
        return safe;
      }
    }
  }

  return null;
}

export function parsePublishedIso(rawDate: string | null | undefined): string | null {
  if (!rawDate) {
    return null;
  }
  const clean = sanitizePlainText(rawDate);
  if (!clean) {
    return null;
  }
  const ms = Date.parse(clean);
  if (Number.isNaN(ms)) {
    return null;
  }
  return new Date(ms).toISOString();
}

const SPFC_CLUB_PATTERNS = [
  /\bsao paulo\b/,
  /\bspfc\b/,
  /\btricolor paulista\b/,
  /\bmorumbi\b/,
  /\bmorumbis\b/,
  /\bct da barra funda\b/,
  /\bbarra funda\b/,
  /\bmade in cotia\b/,
  /\bcalleri\b/,
  /\blucas moura\b/,
  /\bzubeldia\b/,
];

const NON_SPORTS_EXCLUSION_PATTERNS = [
  /\bprefeitura\b/,
  /\bgoverno de sao paulo\b/,
  /\bgovernador\b/,
  /\bmetro de sao paulo\b/,
  /\bcptm\b/,
  /\bdefesa civil\b/,
  /\bprevisao do tempo\b/,
  /\bchuva em sao paulo\b/,
  /\btransito\b/,
  /\brodizio\b/,
  /\bstf\b/,
  /\bsenado\b/,
  /\bcamara municipal\b/,
  /\bpolicia militar\b/,
  /\bministerio publico\b/,
];

export function isSpfcRelatedText(text: string): boolean {
  const norm = normalizeText(text);
  if (!norm) {
    return false;
  }
  if (NON_SPORTS_EXCLUSION_PATTERNS.some((rx) => rx.test(norm))) {
    return false;
  }
  return SPFC_CLUB_PATTERNS.some((rx) => rx.test(norm));
}

export function isUolSaoPauloFootballItem(
  title: string,
  summary: string,
  url: string
): boolean {
  const combined = `${title} ${summary}`;
  const norm = normalizeText(combined);
  const normUrl = url.toLowerCase();

  if (NON_SPORTS_EXCLUSION_PATTERNS.some((rx) => rx.test(norm))) {
    return false;
  }

  const isSportsSection =
    normUrl.includes('uol.com.br/esporte') ||
    normUrl.includes('esporte.uol.com.br') ||
    normUrl.includes('/futebol/');

  if (isSportsSection) {
    return /\bsao paulo\b|\bspfc\b|\btricolor\b|\bmorumbi\b|\bmorumbis\b|\bcotia\b/.test(norm);
  }

  // Outside explicit /esporte URLs, require unambiguous SPFC club references
  return /\bsao paulo fc\b|\bspfc\b|\btricolor paulista\b|\bmorumbis\b|\bct da barra funda\b/.test(
    norm
  );
}

export function classifyNewsCategory(
  sourceId: string,
  title: string,
  summary: string,
  categories: string[]
): Exclude<NewsCategoryId, 'todas'> {
  const haystack = normalizeText(`${title} ${summary} ${categories.join(' ')}`);

  if (/\bsub-?20\b|\bsub-?17\b|\bsub-?15\b|\bcotia\b|\bcopinha\b|\bbase\b/.test(haystack)) {
    return 'base';
  }
  if (
    /\bmercado\b|\bcontratac|\breforco|\bproposta\b|\bnegociac|\btransferencia|\bemprestimo|\bvenda de\b|\brenovac/.test(
      haystack
    )
  ) {
    return 'mercado';
  }
  if (
    sourceId === 'spfc-oficial' &&
    /\bsocio\b|\bingresso|\bnota oficial\b|\bcomunicado\b|\bfeminino\b|\bpaulistao f\b|\bbasquete\b|\bconselho\b/.test(
      haystack
    )
  ) {
    return 'clube';
  }
  return 'profissional';
}

export function canonicalizeUrlForDedup(url: string): string {
  try {
    const parsed = new URL(url);
    parsed.hash = '';
    const paramsToKeep = new URLSearchParams();
    for (const [k, v] of parsed.searchParams.entries()) {
      if (!k.toLowerCase().startsWith('utm_') && k !== 'fbclid' && k !== 'gclid') {
        paramsToKeep.set(k, v);
      }
    }
    parsed.search = paramsToKeep.toString();
    return parsed.toString().replace(/\/$/, '').toLowerCase();
  } catch {
    return url.trim().toLowerCase();
  }
}
