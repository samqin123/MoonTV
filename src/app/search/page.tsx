/* eslint-disable react-hooks/exhaustive-deps, @typescript-eslint/no-explicit-any */
'use client';

import { ChevronUp, Search, X } from 'lucide-react';
import { useRouter, useSearchParams } from 'next/navigation';
import { Suspense, useEffect, useMemo, useState } from 'react';

import {
  addSearchHistory,
  clearSearchHistory,
  deleteSearchHistory,
  getSearchHistory,
  subscribeToDataUpdates,
} from '@/lib/db.client';
import {
  defaultSearchFilters,
  filterSearch,
  groupSearch,
  matchingTitles,
  searchChoices,
} from '@/lib/search-filters';
import { readSearchStream, SearchProgress } from '@/lib/search-stream';
import { SearchResult } from '@/lib/types';
import { yellowWords } from '@/lib/yellow';

import FilterBar from '@/components/FilterBar';
import PageLayout from '@/components/PageLayout';
import VideoCard from '@/components/VideoCard';

function SearchToggle({
  label,
  checked,
  toggle,
}: {
  label: string;
  checked: boolean;
  toggle: () => void;
}) {
  return (
    <label className='flex cursor-pointer select-none items-center gap-2 text-sm text-gray-700 dark:text-gray-300'>
      {label}
      <input
        type='checkbox'
        className='peer sr-only'
        checked={checked}
        onChange={toggle}
      />
      <span className='relative h-5 w-9 rounded-full bg-gray-300 transition-colors after:absolute after:left-0.5 after:top-0.5 after:h-4 after:w-4 after:rounded-full after:bg-white after:transition-transform peer-checked:bg-green-500 peer-checked:after:translate-x-4 peer-focus-visible:ring-2 peer-focus-visible:ring-green-500 dark:bg-gray-600' />
    </label>
  );
}

function SearchPageClient() {
  // 搜索历史
  const [searchHistory, setSearchHistory] = useState<string[]>([]);
  // 返回顶部按钮显示状态
  const [showBackToTop, setShowBackToTop] = useState(false);

  const router = useRouter();
  const searchParams = useSearchParams();
  const [searchQuery, setSearchQuery] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [progress, setProgress] = useState<SearchProgress | null>(null);
  const [searchError, setSearchError] = useState('');
  const [showResults, setShowResults] = useState(false);
  const [searchResults, setSearchResults] = useState<SearchResult[]>([]);

  // 获取默认聚合设置：只读取用户本地设置，默认为 true
  const getDefaultAggregate = () => {
    if (typeof window !== 'undefined') {
      const userSetting = localStorage.getItem('defaultAggregateSearch');
      if (userSetting !== null) {
        return JSON.parse(userSetting);
      }
    }
    return true; // 默认启用聚合
  };

  const [viewMode, setViewMode] = useState<'agg' | 'all'>(() => {
    return getDefaultAggregate() ? 'agg' : 'all';
  });

  const submittedQuery = searchParams.get('q')?.trim() || '';
  const [refresh, setRefresh] = useState(0);
  const [filters, setFilters] = useState(defaultSearchFilters);
  const [precise, setPrecise] = useState(true);
  const visibleResults = useMemo(
    () =>
      precise ? matchingTitles(searchResults, submittedQuery) : searchResults,
    [precise, searchResults, submittedQuery]
  );
  const choices = useMemo(
    () => searchChoices(visibleResults, submittedQuery),
    [visibleResults, submittedQuery]
  );
  const filtered = useMemo(
    () => filterSearch(visibleResults, submittedQuery, filters),
    [visibleResults, submittedQuery, filters]
  );
  const togglePrecise = () => {
    if (!precise) {
      const matches = matchingTitles(searchResults, submittedQuery);
      if (!filterSearch(matches, submittedQuery, filters).length)
        setFilters({ ...defaultSearchFilters, order: filters.order });
    }
    setPrecise(!precise);
  };
  const aggregatedResults = useMemo(
    () => (viewMode === 'agg' ? groupSearch(filtered) : []),
    [viewMode, filtered]
  );
  const resultCount =
    viewMode === 'agg' ? aggregatedResults.length : filtered.length;

  useEffect(() => {
    // 无搜索参数时聚焦搜索框
    !searchParams.get('q') && document.getElementById('searchInput')?.focus();

    // 初始加载搜索历史
    getSearchHistory().then(setSearchHistory);

    // 监听搜索历史更新事件
    const unsubscribe = subscribeToDataUpdates(
      'searchHistoryUpdated',
      (newHistory: string[]) => {
        setSearchHistory(newHistory);
      }
    );

    // 获取滚动位置的函数 - 专门针对 body 滚动
    const getScrollTop = () => {
      return document.body.scrollTop || 0;
    };

    // 使用 requestAnimationFrame 持续检测滚动位置
    let isRunning = false;
    const checkScrollPosition = () => {
      if (!isRunning) return;

      const scrollTop = getScrollTop();
      const shouldShow = scrollTop > 300;
      setShowBackToTop(shouldShow);

      requestAnimationFrame(checkScrollPosition);
    };

    // 启动持续检测
    isRunning = true;
    checkScrollPosition();

    // 监听 body 元素的滚动事件
    const handleScroll = () => {
      const scrollTop = getScrollTop();
      setShowBackToTop(scrollTop > 300);
    };

    document.body.addEventListener('scroll', handleScroll, { passive: true });

    return () => {
      unsubscribe();
      isRunning = false; // 停止 requestAnimationFrame 循环

      // 移除 body 滚动事件监听器
      document.body.removeEventListener('scroll', handleScroll);
    };
  }, []);

  useEffect(() => {
    setSearchQuery(submittedQuery);
    setShowResults(Boolean(submittedQuery));
    setFilters(defaultSearchFilters);
    setSearchResults([]);
    setProgress(null);
    setSearchError('');
    if (!submittedQuery) {
      setIsLoading(false);
      return;
    }
    const controller = new AbortController();
    fetchSearchResults(submittedQuery, controller.signal);
    addSearchHistory(submittedQuery);
    return () => controller.abort();
  }, [submittedQuery, refresh]);

  const fetchSearchResults = async (query: string, signal: AbortSignal) => {
    let received = false;
    const show = (items: SearchResult[]) => {
      const results = (window as any).RUNTIME_CONFIG?.DISABLE_YELLOW_FILTER
        ? items
        : items.filter(
            (result) =>
              !yellowWords.some((word) => result.type_name?.includes(word))
          );
      received = results.length > 0;
      setSearchResults(results);
    };
    try {
      setIsLoading(true);
      const url = '/api/search?q=' + encodeURIComponent(query);
      const saved = localStorage.getItem('fluidSearch');
      const mode = saved === 'true' ? '1' : 'auto';
      const stream =
        saved !== 'false' &&
        typeof ReadableStream !== 'undefined' &&
        typeof TextDecoder !== 'undefined';
      const options = { signal, cache: 'no-store' as const };
      const response = await fetch(
        stream ? url + '&stream=' + mode : url,
        options
      );
      if (!response.ok) throw new Error('搜索失败');
      if (
        response.body &&
        response.headers.get('content-type')?.includes('text/event-stream')
      ) {
        const { total, failed } = await readSearchStream(
          response.body,
          signal,
          (results, info) => {
            show(results);
            setProgress(info);
          }
        );
        if (!signal.aborted && total > 0 && failed === total)
          setSearchError('所有视频源暂时无法访问，请稍后重试');
        return;
      }
      const data = await response.json();
      if (signal.aborted) return;
      if (data.failedSources > 0) {
        window.dispatchEvent(
          new CustomEvent('globalError', {
            detail: { message: '部分视频源暂时无法访问，结果可能不完整' },
          })
        );
      }
      show(data.results);
    } catch (error) {
      if (signal.aborted) return;
      setSearchError(
        received ? '连接中断，已保留收到的结果' : '搜索失败，请稍后重试'
      );
    } finally {
      if (!signal.aborted) setIsLoading(false);
    }
  };

  const handleSearch = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = searchQuery.trim().replace(/\s+/g, ' ');
    if (!trimmed) return;

    if (trimmed === submittedQuery) setRefresh((value) => value + 1);
    else router.push(`/search?q=${encodeURIComponent(trimmed)}`);
  };

  // 返回顶部功能
  const scrollToTop = () => {
    try {
      // 根据调试结果，真正的滚动容器是 document.body
      document.body.scrollTo({
        top: 0,
        behavior: 'smooth',
      });
    } catch (error) {
      // 如果平滑滚动完全失败，使用立即滚动
      document.body.scrollTop = 0;
    }
  };

  return (
    <PageLayout activePath='/search'>
      <div className='px-4 sm:px-10 py-4 sm:py-8 overflow-visible mb-10'>
        {/* 搜索框 */}
        <div className='mb-8'>
          <form onSubmit={handleSearch} className='max-w-2xl mx-auto'>
            <div className='relative'>
              <Search className='absolute left-3 top-1/2 h-5 w-5 -translate-y-1/2 text-gray-400 dark:text-gray-500' />
              <input
                id='searchInput'
                type='text'
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder='搜索电影、电视剧...'
                className='w-full h-12 rounded-lg bg-gray-50/80 py-3 pl-10 pr-4 text-sm text-gray-700 placeholder-gray-400 focus:outline-none focus:ring-2 focus:ring-green-400 focus:bg-white border border-gray-200/50 shadow-sm dark:bg-gray-800 dark:text-gray-300 dark:placeholder-gray-500 dark:focus:bg-gray-700 dark:border-gray-700'
              />
            </div>
          </form>
        </div>

        {/* 搜索结果或搜索历史 */}
        <div className='max-w-[95%] mx-auto mt-12 overflow-visible'>
          {isLoading && !progress ? (
            <div className='flex justify-center items-center h-40'>
              <div className='animate-spin rounded-full h-8 w-8 border-b-2 border-green-500'></div>
            </div>
          ) : showResults ? (
            <section className='mb-12'>
              <div className='mb-4 flex flex-wrap items-center justify-between gap-3'>
                <h2 className='text-xl font-bold text-gray-800 dark:text-gray-200'>
                  搜索结果
                  <span
                    aria-live='polite'
                    className='ml-2 text-sm font-normal text-gray-500 dark:text-gray-400'
                  >
                    {resultCount} {viewMode === 'agg' ? '部' : '条'}
                  </span>
                </h2>
                <div className='ml-auto flex items-center gap-4'>
                  <SearchToggle
                    label='精准搜索'
                    checked={precise}
                    toggle={togglePrecise}
                  />
                  <SearchToggle
                    label='聚合'
                    checked={viewMode === 'agg'}
                    toggle={() =>
                      setViewMode(viewMode === 'agg' ? 'all' : 'agg')
                    }
                  />
                </div>
              </div>
              {progress && !searchError && (
                <div
                  role='status'
                  className='mb-4 text-sm text-gray-500 dark:text-gray-400'
                >
                  {progress.total === 0 ? (
                    '当前账号暂无可用视频源'
                  ) : (
                    <>
                      {isLoading ? '正在搜索' : '搜索完成'} ·{' '}
                      {progress.completed}/{progress.total} 个视频源
                      {progress.failed > 0 &&
                        '，' + progress.failed + ' 个暂时无法访问'}
                    </>
                  )}
                  {isLoading && progress.total > 0 && (
                    <progress
                      aria-label='搜索进度'
                      className='mt-2 block h-1 w-full accent-green-500'
                      value={progress.completed}
                      max={progress.total}
                    />
                  )}
                </div>
              )}
              {searchError && (
                <div
                  role='alert'
                  className='mb-4 text-sm text-amber-700 dark:text-amber-400'
                >
                  {searchError}
                  <button
                    className='ml-3 text-green-600 dark:text-green-400'
                    onClick={() => setRefresh((n) => n + 1)}
                  >
                    重试
                  </button>
                </div>
              )}
              {visibleResults.length > 0 && (
                <div className='mb-6'>
                  <FilterBar
                    fields={[
                      {
                        label: '视频源',
                        placeholder: '全部来源',
                        value: filters.source,
                        options: choices.sources,
                        select: (source) => setFilters({ ...filters, source }),
                      },
                      {
                        label: '片名',
                        placeholder: '全部片名',
                        value: filters.title,
                        options: choices.titles,
                        select: (title) => setFilters({ ...filters, title }),
                      },
                      {
                        label: '年份',
                        placeholder: '全部年份',
                        value: filters.year,
                        options: choices.years,
                        select: (year) => setFilters({ ...filters, year }),
                      },
                      {
                        label: '排序',
                        placeholder: '默认排序',
                        value: filters.order,
                        options: [
                          { value: 'desc', label: '年份从新到旧' },
                          { value: 'asc', label: '年份从旧到新' },
                        ],
                        select: (order) => setFilters({ ...filters, order }),
                      },
                    ]}
                    reset={() => setFilters(defaultSearchFilters)}
                  />
                </div>
              )}
              <div
                key={`search-results-${viewMode}`}
                className='justify-start grid grid-cols-3 gap-x-2 gap-y-14 sm:gap-y-20 px-0 sm:px-2 sm:grid-cols-[repeat(auto-fill,_minmax(11rem,_1fr))] sm:gap-x-8'
              >
                {viewMode === 'agg'
                  ? aggregatedResults.map(([mapKey, group]) => {
                      return (
                        <div key={`agg-${mapKey}`} className='w-full'>
                          <VideoCard
                            from='search'
                            items={group}
                            preferBest={!filters.source}
                            source_name={
                              filters.source ? group[0].source_name : undefined
                            }
                            query={
                              submittedQuery !== group[0].title
                                ? submittedQuery
                                : ''
                            }
                          />
                        </div>
                      );
                    })
                  : filtered.map((item) => (
                      <div
                        key={`all-${item.source}-${item.id}`}
                        className='w-full'
                      >
                        <VideoCard
                          id={item.id}
                          title={item.title}
                          typeName={item.type_name}
                          poster={item.poster}
                          episodes={item.episodes.length}
                          source={item.source}
                          source_name={item.source_name}
                          douban_id={item.douban_id?.toString()}
                          query={
                            submittedQuery !== item.title ? submittedQuery : ''
                          }
                          year={item.year}
                          from='search'
                          type={item.episodes.length > 1 ? 'tv' : 'movie'}
                        />
                      </div>
                    ))}
                {!isLoading &&
                  !searchError &&
                  progress?.total !== 0 &&
                  resultCount === 0 && (
                    <div className='col-span-full text-center text-gray-500 py-8 dark:text-gray-400'>
                      {precise && searchResults.length && !visibleResults.length
                        ? '没有片名包含完整关键词，关闭「精准搜索」可查看其他结果'
                        : searchResults.length
                        ? '没有符合筛选条件的结果，请调整条件或重置筛选'
                        : '未找到相关结果'}
                    </div>
                  )}
              </div>
            </section>
          ) : searchHistory.length > 0 ? (
            // 搜索历史
            <section className='mb-12'>
              <h2 className='mb-4 text-xl font-bold text-gray-800 text-left dark:text-gray-200'>
                搜索历史
                {searchHistory.length > 0 && (
                  <button
                    onClick={() => {
                      clearSearchHistory(); // 事件监听会自动更新界面
                    }}
                    className='ml-3 text-sm text-gray-500 hover:text-red-500 transition-colors dark:text-gray-400 dark:hover:text-red-500'
                  >
                    清空
                  </button>
                )}
              </h2>
              <div className='flex flex-wrap gap-2'>
                {searchHistory.map((item) => (
                  <div key={item} className='relative group'>
                    <button
                      onClick={() => {
                        setSearchQuery(item);
                        router.push(
                          `/search?q=${encodeURIComponent(item.trim())}`
                        );
                      }}
                      className='px-4 py-2 bg-gray-500/10 hover:bg-gray-300 rounded-full text-sm text-gray-700 transition-colors duration-200 dark:bg-gray-700/50 dark:hover:bg-gray-600 dark:text-gray-300'
                    >
                      {item}
                    </button>
                    {/* 删除按钮 */}
                    <button
                      aria-label='删除搜索历史'
                      onClick={(e) => {
                        e.stopPropagation();
                        e.preventDefault();
                        deleteSearchHistory(item); // 事件监听会自动更新界面
                      }}
                      className='absolute -top-1 -right-1 w-4 h-4 opacity-0 group-hover:opacity-100 bg-gray-400 hover:bg-red-500 text-white rounded-full flex items-center justify-center text-[10px] transition-colors'
                    >
                      <X className='w-3 h-3' />
                    </button>
                  </div>
                ))}
              </div>
            </section>
          ) : null}
        </div>
      </div>

      {/* 返回顶部悬浮按钮 */}
      <button
        onClick={scrollToTop}
        className={`fixed bottom-20 md:bottom-6 right-6 z-[500] w-12 h-12 bg-green-500/90 hover:bg-green-500 text-white rounded-full shadow-lg backdrop-blur-sm transition-all duration-300 ease-in-out flex items-center justify-center group ${
          showBackToTop
            ? 'opacity-100 translate-y-0 pointer-events-auto'
            : 'opacity-0 translate-y-4 pointer-events-none'
        }`}
        aria-label='返回顶部'
      >
        <ChevronUp className='w-6 h-6 transition-transform group-hover:scale-110' />
      </button>
    </PageLayout>
  );
}

export default function SearchPage() {
  return (
    <Suspense>
      <SearchPageClient />
    </Suspense>
  );
}
