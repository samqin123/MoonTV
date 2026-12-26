'use client';

import { useSearchParams } from 'next/navigation';
import { Suspense, useEffect, useRef, useState } from 'react';

import { getAnimeDay } from '@/lib/anime-calendar';
import {
  getDoubanCategories,
  getDoubanList,
  getFilteredCatalog,
} from '@/lib/douban.client';
import { Catalog, emptyFilters } from '@/lib/douban-filters';
import { DoubanItem, DoubanResult } from '@/lib/types';

import DoubanCardSkeleton from '@/components/DoubanCardSkeleton';
import DoubanCustomSelector from '@/components/DoubanCustomSelector';
import DoubanSelector from '@/components/DoubanSelector';
import PageLayout from '@/components/PageLayout';
import VideoCard from '@/components/VideoCard';

const pageSize = 25;
const names = {
  movie: '电影',
  tv: '电视剧',
  show: '综艺',
  anime: '动漫',
  custom: '自定义',
};
type Category = { name: string; type: 'movie' | 'tv'; query: string };

function DoubanPageClient({ type }: { type: Catalog | 'custom' }) {
  const [customCategories, setCustomCategories] = useState<Category[] | null>(
    null
  );
  const [primary, setPrimary] = useState(
    type === 'custom' ? 'movie' : type === 'anime' ? '每日放送' : '热门'
  );
  const [secondary, setSecondary] = useState<string>(
    type === 'movie'
      ? '全部'
      : type === 'custom' || type === 'anime'
      ? ''
      : type
  );
  const [filters, setFilters] = useState(emptyFilters);
  const [items, setItems] = useState<DoubanItem[]>([]);
  const [page, setPage] = useState(0);
  const [loading, setLoading] = useState(true);
  const [more, setMore] = useState(false);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const sentinel = useRef<HTMLDivElement>(null);
  const calendar = type === 'anime' && primary === '每日放送';
  const animeFilm = type === 'anime' && primary === '剧场版';

  useEffect(() => {
    if (type === 'anime') setSecondary(String(new Date().getDay() || 7));
    if (type !== 'custom') return;
    const { RUNTIME_CONFIG } = window as Window & {
      RUNTIME_CONFIG?: { CUSTOM_CATEGORIES?: Category[] };
    };
    const categories = RUNTIME_CONFIG?.CUSTOM_CATEGORIES ?? [];
    setCustomCategories(categories);
    const initial = categories.find((c) => c.type === 'movie') || categories[0];
    if (initial) {
      setPrimary(initial.type);
      setSecondary(initial.query);
    } else setLoading(false);
  }, [type]);

  function resetPage() {
    setPage(0);
    setItems([]);
    setFailed(false);
    setMore(false);
    setLoading(true);
    setAttempt(0);
  }

  useEffect(() => {
    if (type === 'custom' && !customCategories?.length) return;
    if (calendar && !secondary) return;
    let active = true;
    const start = page * pageSize;
    async function fetchPage(): Promise<DoubanResult> {
      if (calendar) return getAnimeDay(Number(secondary));
      if (type === 'anime') {
        return getFilteredCatalog(
          animeFilm ? 'anime-film' : 'anime',
          filters,
          start,
          pageSize
        );
      }
      if (type === 'custom') {
        return getDoubanList({
          type: primary === 'movie' ? 'movie' : 'tv',
          tag: secondary,
          pageLimit: pageSize,
          pageStart: start,
        });
      }
      if (primary === '全部')
        return getFilteredCatalog(type, filters, start, pageSize);
      // 豆瓣最近热门接口没有独立的韩国综艺分类，改用地区筛选和近期热度排序。
      if (type === 'show' && secondary === '韩国') {
        return getFilteredCatalog(
          'show',
          { ...emptyFilters, region: '韩国', sort: 'U' },
          start,
          pageSize
        );
      }
      return getDoubanCategories({
        kind: type === 'movie' ? 'movie' : 'tv',
        category: type === 'movie' ? primary : type,
        type: secondary,
        pageLimit: pageSize,
        pageStart: start,
      });
    }
    setLoading(true);
    setFailed(false);
    const timer = setTimeout(
      async () => {
        try {
          const result = await fetchPage();
          if (!active) return;
          if (result.code !== 200) throw new Error(result.message);
          setItems((previous) => {
            if (page === 0) return result.list;
            const ids = new Set(previous.map((item) => item.id));
            return previous.concat(
              result.list.filter((item) => !ids.has(item.id))
            );
          });
          setMore(result.hasMore ?? result.list.length === pageSize);
        } catch {
          if (active) setFailed(true);
        } finally {
          if (active) setLoading(false);
        }
      },
      page === 0 ? 160 : 0
    );
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [
    type,
    customCategories,
    primary,
    secondary,
    filters,
    page,
    attempt,
    calendar,
    animeFilm,
  ]);

  useEffect(() => {
    const element = sentinel.current;
    if (
      !element ||
      !more ||
      failed ||
      loading ||
      typeof IntersectionObserver === 'undefined'
    )
      return;
    const observer = new IntersectionObserver(([entry]) => {
      if (entry.isIntersecting) {
        observer.disconnect();
        setPage(page + 1);
      }
    });
    observer.observe(element);
    return () => observer.disconnect();
  }, [page, loading, failed, more]);

  function selectPrimary(value: string) {
    if (value === primary) return;
    resetPage();
    setPrimary(value);
    if (type === 'anime') setFilters(emptyFilters);
    if (type === 'custom')
      setSecondary(
        customCategories?.find((c) => c.type === value)?.query ?? ''
      );
  }
  function selectSecondary(value: string) {
    if (value === secondary) return;
    resetPage();
    setSecondary(value);
  }

  return (
    <PageLayout activePath={'/douban?type=' + type}>
      <div className='px-4 sm:px-10 py-4 sm:py-8 overflow-visible'>
        <div className='mb-6 sm:mb-8 space-y-4 sm:space-y-6'>
          <div>
            <h1 className='text-2xl sm:text-3xl font-bold text-gray-800 mb-1 sm:mb-2 dark:text-gray-200'>
              {names[type]}
            </h1>
            <p className='text-sm sm:text-base text-gray-600 dark:text-gray-400'>
              {calendar
                ? '来自 Bangumi 的每周放送日历'
                : items[0]?.id.startsWith('tmdb:')
                ? '当前显示 TMDB 备用数据'
                : '来自豆瓣的精选内容'}
            </p>
          </div>
          <div className='bg-white/60 dark:bg-gray-800/40 rounded-2xl p-4 sm:p-6 border border-gray-200/30 dark:border-gray-700/30 backdrop-blur-sm'>
            {type === 'custom' ? (
              <DoubanCustomSelector
                customCategories={customCategories ?? []}
                primarySelection={primary}
                secondarySelection={secondary}
                onPrimaryChange={selectPrimary}
                onSecondaryChange={selectSecondary}
              />
            ) : (
              <DoubanSelector
                type={type}
                primarySelection={primary}
                secondarySelection={secondary}
                onPrimaryChange={selectPrimary}
                onSecondaryChange={selectSecondary}
                filters={filters}
                onFilter={(next) => {
                  resetPage();
                  setFilters(next);
                }}
              />
            )}
          </div>
        </div>
        <div
          className='max-w-[95%] mx-auto mt-8 overflow-visible'
          aria-busy={loading}
        >
          <div className='justify-start grid grid-cols-3 gap-x-2 gap-y-12 px-0 sm:px-2 sm:grid-cols-[repeat(auto-fill,minmax(160px,1fr))] sm:gap-x-8 sm:gap-y-20'>
            {loading && page === 0
              ? Array.from({ length: pageSize }, (_, i) => (
                  <DoubanCardSkeleton key={i} />
                ))
              : items.map((item) => (
                  <div key={item.id} className='w-full'>
                    <VideoCard
                      from='douban'
                      title={item.title}
                      poster={item.poster}
                      douban_id={item.id}
                      rate={item.rate}
                      year={item.year}
                      type={
                        type === 'movie' ||
                        animeFilm ||
                        (type === 'custom' && primary === 'movie')
                          ? 'movie'
                          : ''
                      }
                    />
                  </div>
                ))}
          </div>
          <div
            className='mt-12 py-6 text-center text-sm text-gray-500 dark:text-gray-400'
            role='status'
          >
            {failed ? (
              <>
                暂时无法加载{page ? '更多内容' : '当前分类'}
                <button
                  className='ml-3 font-medium text-green-600 dark:text-green-400'
                  onClick={() => setAttempt((value) => value + 1)}
                >
                  重试
                </button>
              </>
            ) : loading ? (
              page > 0 ? (
                '加载中…'
              ) : null
            ) : more ? (
              <div ref={sentinel}>
                <button onClick={() => setPage(page + 1)}>加载更多</button>
              </div>
            ) : items.length ? (
              '已加载全部内容'
            ) : (
              '暂无相关内容'
            )}
          </div>
        </div>
      </div>
    </PageLayout>
  );
}

function CatalogPage() {
  const param = useSearchParams().get('type');
  const type =
    param === 'tv' ||
    param === 'show' ||
    param === 'anime' ||
    param === 'custom'
      ? param
      : 'movie';
  return <DoubanPageClient key={type} type={type} />;
}

export default function DoubanPage() {
  return (
    <Suspense>
      <CatalogPage />
    </Suspense>
  );
}
