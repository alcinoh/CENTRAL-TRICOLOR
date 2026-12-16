import { ExternalLink, Search, ShieldCheck } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { MODULE_BY_ID } from '../config/navigation';
import type { AutoRefreshState } from '../hooks/useAutoRefresh';
import { useMediaData } from '../providers/MediaDataProvider';
import { formatSyncTimestamp } from '../services/dataClient';
import {
  EDITORIAL_CATEGORY_BY_ID,
  EDITORIAL_NEWS_CATEGORIES,
  MARKET_STATUS_BY_ID,
  MARKET_STATUS_DESCRIPTORS,
  enrichAndRankNews,
  type EditorialNewsCategoryId,
  type MarketStatusId,
} from '../services/editorialEngine';
import { DataStatusNotice } from '../components/common/DataStatusNotice';
import { ModuleHeader } from '../components/common/ModuleHeader';

interface NoticiasModuleProps {
  syncState: AutoRefreshState;
}

const INITIAL_VISIBLE_NEWS = 18;

function NewsThumbnail({ src, alt }: { src: string; alt: string }) {
  const [failed, setFailed] = useState(false);
  if (failed) {
    return null;
  }
  return (
    <div className="aspect-[16/9] w-full overflow-hidden rounded-xl border border-white/8 bg-[#0D0D10]">
      <img
        src={src}
        alt={alt}
        loading="lazy"
        referrerPolicy="no-referrer"
        onError={() => setFailed(true)}
        className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.02]"
      />
    </div>
  );
}

export function NoticiasModule({ syncState }: NoticiasModuleProps) {
  const { news, isLoadingNews, newsError, loadNews } = useMediaData();
  const [selectedCategory, setSelectedCategory] = useState<EditorialNewsCategoryId>('todas');
  const [selectedMarketStatus, setSelectedMarketStatus] = useState<MarketStatusId | 'todos'>(
    'todos'
  );
  const [selectedSourceId, setSelectedSourceId] = useState<string>('todas');
  const [spfcFocusOnly, setSpfcFocusOnly] = useState(true);
  const [searchQuery, setSearchQuery] = useState('');
  const [showAll, setShowAll] = useState(false);

  const mod = MODULE_BY_ID.noticias;

  useEffect(() => {
    void loadNews(false);
  }, [loadNews]);

  useEffect(() => {
    setShowAll(false);
  }, [selectedCategory, selectedMarketStatus, selectedSourceId, spfcFocusOnly, searchQuery]);

  // Reset market status filter when leaving Mercado / Contratações e saídas
  useEffect(() => {
    if (selectedCategory !== 'mercado' && selectedCategory !== 'contratacoes-saidas') {
      setSelectedMarketStatus('todos');
    }
  }, [selectedCategory]);

  const enrichedArticles = useMemo(
    () => enrichAndRankNews(news?.articles ?? []),
    [news]
  );

  const nonDirectCount = useMemo(
    () => enrichedArticles.filter((article) => !article.isDirectSpfcFocus).length,
    [enrichedArticles]
  );

  // Base pool respects SPFC focus toggle unless the user explicitly selected CONMEBOL source
  const scopePool = useMemo(() => {
    const bypassFocus = selectedSourceId === 'conmebol';
    if (!spfcFocusOnly || bypassFocus) {
      return enrichedArticles;
    }
    return enrichedArticles.filter((article) => article.isDirectSpfcFocus);
  }, [enrichedArticles, spfcFocusOnly, selectedSourceId]);

  const categoryCounts = useMemo(() => {
    const counts: Record<EditorialNewsCategoryId, number> = {
      todas: scopePool.length,
      oficiais: 0,
      bastidores: 0,
      mercado: 0,
      'contratacoes-saidas': 0,
      entrevistas: 0,
      'preparacao-2027': 0,
    };
    for (const article of scopePool) {
      for (const cat of article.editorialCategories) {
        counts[cat] += 1;
      }
    }
    return counts;
  }, [scopePool]);

  const isMarketView =
    selectedCategory === 'mercado' || selectedCategory === 'contratacoes-saidas';

  const marketStatusPool = useMemo(() => {
    if (!isMarketView) return [];
    return scopePool.filter((article) =>
      article.editorialCategories.includes(selectedCategory)
    );
  }, [scopePool, isMarketView, selectedCategory]);

  const marketStatusCounts = useMemo(() => {
    const counts: Record<MarketStatusId, number> = {
      confirmado: 0,
      negociacao: 0,
      rumor: 0,
      desmentido: 0,
    };
    for (const article of marketStatusPool) {
      if (article.marketStatus) {
        counts[article.marketStatus] += 1;
      }
    }
    return counts;
  }, [marketStatusPool]);

  const filteredArticles = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return scopePool.filter((article) => {
      const matchesCategory =
        selectedCategory === 'todas' ||
        article.editorialCategories.includes(selectedCategory);
      const matchesMarketStatus =
        !isMarketView ||
        selectedMarketStatus === 'todos' ||
        article.marketStatus === selectedMarketStatus;
      const matchesSource =
        selectedSourceId === 'todas' || article.sourceId === selectedSourceId;
      const matchesQuery =
        q.length === 0 ||
        article.title.toLowerCase().includes(q) ||
        article.summary.toLowerCase().includes(q) ||
        article.sourceName.toLowerCase().includes(q);
      return matchesCategory && matchesMarketStatus && matchesSource && matchesQuery;
    });
  }, [
    scopePool,
    selectedCategory,
    isMarketView,
    selectedMarketStatus,
    selectedSourceId,
    searchQuery,
  ]);

  const visibleArticles = showAll
    ? filteredArticles
    : filteredArticles.slice(0, INITIAL_VISIBLE_NEWS);

  const hasRecentInFilter = useMemo(
    () => filteredArticles.some((article) => article.freshness.isRecentWindow),
    [filteredArticles]
  );

  const unavailableSources = useMemo(
    () => (news?.sources ?? []).filter((s) => s.status === 'unavailable'),
    [news]
  );

  const activeCategoryMeta = EDITORIAL_CATEGORY_BY_ID[selectedCategory];

  return (
    <div className="space-y-8">
      <ModuleHeader
        title={mod.title}
        subtitle="Central editorial 2027 · cobertura real do São Paulo FC organizada por editorias e verificação de mercado"
        plannedIntegration={mod.plannedIntegration}
        syncState={syncState}
      />

      {/* Editorial Category Tabs + Search & Source Controls */}
      <div className="space-y-3">
        <div
          role="tablist"
          aria-label="Categorias editoriais de notícias"
          className="flex items-center gap-1.5 overflow-x-auto pb-1 md:flex-wrap md:overflow-visible md:pb-0"
        >
          {EDITORIAL_NEWS_CATEGORIES.map((category) => {
            const isActive = selectedCategory === category.id;
            const count = categoryCounts[category.id];
            return (
              <button
                key={category.id}
                type="button"
                role="tab"
                aria-selected={isActive}
                data-testid={`news-category-${category.id}`}
                onClick={() => setSelectedCategory(category.id)}
                className={`min-h-[44px] rounded-xl px-3.5 py-2 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-[#E10600] ${
                  isActive
                    ? 'bg-[#E10600] text-white'
                    : 'bg-[#121216] text-zinc-400 hover:bg-[#19191F] hover:text-white'
                }`}
              >
                {category.label}
                <span className="ml-1.5 font-mono text-[11px] opacity-80 tabular-nums">
                  ({count})
                </span>
              </button>
            );
          })}
        </div>

        <div className="flex flex-col gap-2.5 lg:flex-row lg:items-center lg:justify-between">
          {/* Source Filter Row (single scrollable strip on mobile, wraps cleanly on desktop) */}
          {news && news.sources.length > 0 && (
            <div
              role="group"
              aria-label="Filtrar por fonte RSS"
              className="flex items-center gap-2 overflow-x-auto pb-1 lg:flex-wrap lg:overflow-visible lg:pb-0"
            >
              <button
                type="button"
                aria-pressed={selectedSourceId === 'todas'}
                onClick={() => setSelectedSourceId('todas')}
                className={`min-h-[40px] shrink-0 rounded-xl border px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                  selectedSourceId === 'todas'
                    ? 'border-white/40 bg-white/10 text-white'
                    : 'border-white/10 bg-[#121216] text-zinc-400 hover:text-white'
                }`}
              >
                Todas as fontes
              </button>
              {news.sources.map((source) => {
                const isSelected = selectedSourceId === source.id;
                return (
                  <button
                    key={source.id}
                    type="button"
                    aria-pressed={isSelected}
                    onClick={() => setSelectedSourceId(source.id)}
                    className={`min-h-[40px] shrink-0 rounded-xl border px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                      isSelected
                        ? 'border-white/40 bg-white/10 text-white'
                        : 'border-white/10 bg-[#121216] text-zinc-400 hover:text-white'
                    }`}
                  >
                    {source.name}
                    <span className="ml-1.5 font-mono text-[11px] opacity-75 tabular-nums">
                      ({source.itemCount})
                    </span>
                  </button>
                );
              })}
            </div>
          )}

          {/* Search + Direct SPFC Focus Toggle */}
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center shrink-0">
            {nonDirectCount > 0 && selectedSourceId !== 'conmebol' && (
              <button
                type="button"
                aria-pressed={spfcFocusOnly}
                data-testid="spfc-focus-toggle"
                onClick={() => setSpfcFocusOnly((prev) => !prev)}
                className={`min-h-[44px] rounded-xl border px-3.5 py-2 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                  spfcFocusOnly
                    ? 'border-[#E10600]/60 bg-[#E10600]/15 text-white'
                    : 'border-white/10 bg-[#121216] text-zinc-400 hover:text-white'
                }`}
              >
                {spfcFocusOnly
                  ? `Foco SPFC (${nonDirectCount} gerais ocultas)`
                  : 'Incluindo gerais CONMEBOL'}
              </button>
            )}

            <div className="relative w-full sm:w-64 shrink-0">
              <label htmlFor="news-search-input" className="sr-only">
                Buscar notícias do São Paulo FC
              </label>
              <Search
                className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-500"
                aria-hidden="true"
              />
              <input
                id="news-search-input"
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Buscar manchete ou fonte..."
                className="min-h-[44px] w-full rounded-xl border border-white/10 bg-[#121216] py-2 pl-10 pr-4 text-sm text-white placeholder:text-zinc-500 focus:border-[#E10600] focus:outline-none"
              />
            </div>
          </div>
        </div>
      </div>

      {/* Mercado da Bola Editorial Verification Panel */}
      {isMarketView && (
        <section
          aria-label="Classificação editorial do Mercado da Bola"
          data-testid="mercado-verification-panel"
          className="space-y-4 rounded-2xl border border-white/12 bg-[#121216] p-5"
        >
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="space-y-1">
              <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-zinc-300">
                <ShieldCheck className="h-4 w-4 text-[#E10600]" aria-hidden="true" />
                <span>Verificação editorial · Mercado da Bola</span>
              </div>
              <p className="max-w-2xl text-xs leading-relaxed text-zinc-400">
                Cada publicação é classificada exclusivamente pelo que a fonte original sustenta.
                Rumores, sondagens e projeções de elenco nunca são tratados como fatos confirmados.
              </p>
            </div>
            {news?.fetchedAtIso && (
              <span className="font-mono text-[11px] text-zinc-500 tabular-nums">
                Atualizado: {formatSyncTimestamp(news.fetchedAtIso)}
              </span>
            )}
          </div>

          {/* 4-Status Interactive Filter Bar */}
          <div
            role="group"
            aria-label="Filtrar por status de verificação do Mercado da Bola"
            className="flex flex-wrap items-center gap-2"
          >
            <button
              type="button"
              aria-pressed={selectedMarketStatus === 'todos'}
              data-testid="market-status-todos"
              onClick={() => setSelectedMarketStatus('todos')}
              className={`min-h-[44px] rounded-xl border px-3.5 py-2 text-xs font-semibold transition-colors whitespace-nowrap ${
                selectedMarketStatus === 'todos'
                  ? 'border-white/40 bg-white/12 text-white'
                  : 'border-white/10 bg-[#0D0D10] text-zinc-400 hover:text-white'
              }`}
            >
              Todos os níveis
              <span className="ml-1.5 font-mono text-[11px] opacity-80 tabular-nums">
                ({marketStatusPool.length})
              </span>
            </button>

            {MARKET_STATUS_DESCRIPTORS.map((status) => {
              const isSelected = selectedMarketStatus === status.id;
              const count = marketStatusCounts[status.id];
              return (
                <button
                  key={status.id}
                  type="button"
                  aria-pressed={isSelected}
                  data-testid={`market-status-${status.id}`}
                  onClick={() => setSelectedMarketStatus(status.id)}
                  className={`min-h-[44px] rounded-xl border px-3.5 py-2 text-xs font-semibold transition-colors whitespace-nowrap ${
                    isSelected
                      ? 'border-[#E10600] bg-[#E10600]/20 text-white'
                      : 'border-white/10 bg-[#0D0D10] text-zinc-300 hover:border-white/25 hover:text-white'
                  }`}
                >
                  <span className={isSelected ? 'text-white' : status.toneClass}>
                    {status.label}
                  </span>
                  <span className="ml-1.5 font-mono text-[11px] text-zinc-400 tabular-nums">
                    ({count})
                  </span>
                </button>
              );
            })}
          </div>

          {/* Clear 4-Card Verification Legend */}
          <dl className="grid grid-cols-1 gap-3 border-t border-white/8 pt-4 sm:grid-cols-2 lg:grid-cols-4">
            {MARKET_STATUS_DESCRIPTORS.map((status) => (
              <div key={status.id} className="space-y-1">
                <dt className={`text-xs font-semibold ${status.toneClass}`}>{status.label}</dt>
                <dd className="text-[11px] leading-relaxed text-zinc-400">
                  {status.explanation}
                </dd>
              </div>
            ))}
          </dl>
        </section>
      )}

      {/* Partial Source Unavailability Notice */}
      {unavailableSources.length > 0 && news?.status === 'ready' && (
        <p className="rounded-2xl border border-white/10 bg-[#121216] px-4 py-3 text-xs leading-relaxed text-zinc-400">
          <span className="font-semibold text-zinc-200">Fonte temporariamente indisponível:</span>{' '}
          {unavailableSources
            .map((s) => `${s.name} (${s.errorMessage ?? 'sem resposta'})`)
            .join(' · ')}
          . As demais fontes continuam sendo exibidas normalmente.
        </p>
      )}

      {/* Loading / Full Error States */}
      {isLoadingNews && !news && (
        <div className="rounded-2xl border border-white/10 bg-[#121216] p-8 text-center text-sm text-zinc-400">
          Carregando notícias reais das fontes RSS oficiais...
        </div>
      )}

      {!isLoadingNews && (newsError || news?.status === 'unavailable') && (
        <DataStatusNotice
          title="Não foi possível carregar os feeds de notícias"
          description={newsError ?? news?.message ?? 'Fontes RSS temporariamente indisponíveis.'}
          sourceLabel="Feeds RSS oficiais"
          status="unavailable"
          checkedAtIso={news?.fetchedAtIso ?? null}
          onRetry={() => void loadNews(true)}
          isChecking={isLoadingNews}
        />
      )}

      {/* Honest Empty Filter / Status State */}
      {news?.status === 'ready' && filteredArticles.length === 0 && (
        <div
          data-testid="news-empty-state"
          className="rounded-2xl border border-white/10 bg-[#121216] p-8 text-center"
        >
          <p className="text-base font-semibold text-white">
            {isMarketView && selectedMarketStatus !== 'todos'
              ? `Nenhuma publicação classificada como "${MARKET_STATUS_BY_ID[selectedMarketStatus].label}" no momento`
              : `Nenhuma notícia disponível em "${activeCategoryMeta.label}" para o filtro atual`}
          </p>
          <p className="mx-auto mt-2 max-w-lg text-xs leading-relaxed text-zinc-400">
            A CENTRAL TRICOLOR exibe apenas matérias reais publicadas pelos feeds oficiais e
            jornalísticos monitorados, sem inventar manchetes ou antecipar confirmações.
          </p>
        </div>
      )}

      {/* Real News Feed Grid */}
      {news?.status === 'ready' && visibleArticles.length > 0 && (
        <section aria-label="Notícias recentes do São Paulo FC" className="space-y-4">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <div>
              <h2 className="font-display-tricolor text-2xl font-bold text-white">
                {selectedCategory === 'todas'
                  ? 'Últimas publicações do São Paulo FC'
                  : activeCategoryMeta.label}
              </h2>
              <p className="mt-0.5 text-xs text-zinc-400">{activeCategoryMeta.description}</p>
            </div>
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 font-mono text-xs text-zinc-400 tabular-nums">
              <span>
                Exibindo {visibleArticles.length} de {filteredArticles.length}{' '}
                {filteredArticles.length === 1 ? 'notícia' : 'notícias'}
              </span>
              {news.fetchedAtIso && (
                <span className="text-zinc-500">
                  · Atualizado {formatSyncTimestamp(news.fetchedAtIso)}
                </span>
              )}
            </div>
          </div>

          {!hasRecentInFilter && (
            <p className="rounded-2xl border border-white/10 bg-[#121216] px-4 py-3 text-xs leading-relaxed text-zinc-400">
              <span className="font-semibold text-zinc-200">Sem publicações nos últimos 14 dias:</span>{' '}
              exibindo registros anteriores disponíveis nos feeds monitorados com data de publicação
              original.
            </p>
          )}

          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            {visibleArticles.map((article) => {
              const marketMeta = article.marketStatus
                ? MARKET_STATUS_BY_ID[article.marketStatus]
                : null;
              return (
                <a
                  key={article.id}
                  href={article.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  data-testid="news-article-card"
                  data-market-status={article.marketStatus ?? ''}
                  className="group flex flex-col justify-between gap-4 rounded-2xl border border-white/10 bg-[#121216] p-5 transition-colors hover:border-white/25 hover:bg-[#16161C] focus-visible:outline-2 focus-visible:outline-[#E10600]"
                >
                  <div className="space-y-3">
                    {article.imageUrl && (
                      <NewsThumbnail src={article.imageUrl} alt={article.title} />
                    )}

                    <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-zinc-400">
                      <span
                        className={
                          article.sourceId === 'spfc-oficial'
                            ? 'font-semibold text-[#E10600]'
                            : 'font-semibold text-zinc-200'
                        }
                      >
                        {article.sourceName}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span>{EDITORIAL_CATEGORY_BY_ID[article.primaryCategory].shortLabel}</span>
                      {marketMeta && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className={`font-semibold ${marketMeta.toneClass}`}>
                            {marketMeta.label}
                          </span>
                        </>
                      )}
                      <span aria-hidden="true">·</span>
                      <span className="font-mono tabular-nums text-zinc-500">
                        {formatSyncTimestamp(article.publishedAtIso)}
                      </span>
                    </div>

                    <h3 className="text-base font-semibold leading-snug text-white transition-colors group-hover:text-[#F4F4F5]">
                      {article.title}
                    </h3>

                    {article.summary && (
                      <p className="line-clamp-3 text-sm leading-relaxed text-zinc-400">
                        {article.summary}
                      </p>
                    )}
                  </div>

                  <div className="flex items-center justify-between border-t border-white/8 pt-3 text-xs text-zinc-400">
                    <span>
                      {article.freshness.relativeLabel} · Abrir matéria original
                    </span>
                    <ExternalLink
                      className="h-3.5 w-3.5 text-zinc-500 transition-colors group-hover:text-white"
                      aria-hidden="true"
                    />
                  </div>
                </a>
              );
            })}
          </div>

          {!showAll && filteredArticles.length > INITIAL_VISIBLE_NEWS && (
            <div className="flex justify-center pt-2">
              <button
                type="button"
                onClick={() => setShowAll(true)}
                className="inline-flex min-h-[44px] items-center justify-center rounded-xl border border-white/15 bg-[#121216] px-6 py-2.5 text-xs font-semibold text-white transition-colors hover:border-white/30 hover:bg-[#19191F]"
              >
                Mostrar todas as {filteredArticles.length} notícias
              </button>
            </div>
          )}
        </section>
      )}

      {/* Transparent RSS Source Directory */}
      {news && news.sources.length > 0 && (
        <section aria-label="Status das fontes RSS" className="space-y-3">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h2 className="font-display-tricolor text-xl font-bold text-white">
              Fontes RSS monitoradas
            </h2>
            <span className="font-mono text-xs text-zinc-500 tabular-nums">
              Cache de {news.cacheTtlMinutes} min · Somente resumos e links oficiais
            </span>
          </div>

          <ul className="divide-y divide-white/8 rounded-2xl border border-white/10 bg-[#121216]">
            {news.sources.map((source) => (
              <li
                key={source.id}
                className="flex flex-col gap-1.5 px-5 py-3.5 sm:flex-row sm:items-center sm:justify-between"
              >
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-white">{source.name}</p>
                  <p className="truncate font-mono text-[11px] text-zinc-500">
                    {source.feedUrl}
                  </p>
                </div>
                <div className="shrink-0 text-xs text-zinc-400">
                  {source.status === 'ready' ? (
                    <span className="font-mono tabular-nums text-zinc-300">
                      Ativa · {source.itemCount}{' '}
                      {source.itemCount === 1 ? 'notícia' : 'notícias'}
                    </span>
                  ) : (
                    <span className="text-zinc-400">
                      Indisponível · {source.errorMessage ?? 'sem resposta'}
                    </span>
                  )}
                </div>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
