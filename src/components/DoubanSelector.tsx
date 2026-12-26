'use client';

import { weekdays } from '@/lib/anime-calendar';
import {
  Catalog,
  CatalogFilters,
  emptyFilters,
  genres,
  getPeriods,
  platforms,
  regions,
} from '@/lib/douban-filters';

import FilterBar from '@/components/FilterBar';

const presets = {
  anime: ['每日放送', '番剧', '剧场版'].map((label) => [label, label]),
  movie: [
    ['热门电影', '热门'],
    ['最新电影', '最新'],
    ['豆瓣高分', '豆瓣高分'],
    ['冷门佳片', '冷门佳片'],
    ['全部电影', '全部'],
  ],
  tv: [
    ['最近热门', '热门'],
    ['全部剧集', '全部'],
  ],
  show: [
    ['最近热门', '热门'],
    ['全部综艺', '全部'],
  ],
};
const quickChoices = {
  anime: weekdays.map((day, index) => [day, String(index + 1)]),
  movie: ['全部', '华语', '欧美', '韩国', '日本'].map((label) => [
    label,
    label,
  ]),
  tv: [
    ['全部', 'tv'],
    ['国产', 'tv_domestic'],
    ['欧美', 'tv_american'],
    ['日本', 'tv_japanese'],
    ['韩国', 'tv_korean'],
    ['动漫', 'tv_animation'],
    ['纪录片', 'tv_documentary'],
  ],
  show: [
    ['全部', 'show'],
    ['国内', 'show_domestic'],
    ['国外', 'show_foreign'],
    ['韩国', '韩国'],
  ],
};

function ChoiceRow({
  label,
  choices,
  value,
  onChange,
}: {
  label: string;
  choices: string[][];
  value: string;
  onChange: (value: string) => void;
}) {
  return (
    <div
      className='flex flex-col gap-2 sm:flex-row sm:items-center'
      role='group'
      aria-label={label}
    >
      <span className='min-w-[48px] text-xs font-medium text-gray-600 dark:text-gray-400 sm:text-sm'>
        {label}
      </span>
      <div className='flex w-fit max-w-full flex-wrap gap-1 rounded-2xl bg-gray-200/60 p-1 dark:bg-gray-700/60 sm:rounded-full'>
        {choices.map(([name, key]) => (
          <button
            type='button'
            key={key}
            aria-pressed={key === value}
            onClick={() => onChange(key)}
            className={`rounded-full px-3 py-2 text-xs font-medium transition-colors sm:px-4 sm:text-sm ${
              key === value
                ? 'bg-white text-green-700 shadow-sm dark:bg-gray-600 dark:text-green-300'
                : 'text-gray-700 hover:text-green-700 dark:text-gray-300 dark:hover:text-green-400'
            }`}
          >
            {name}
          </button>
        ))}
      </div>
    </div>
  );
}

interface Props {
  type: Catalog;
  primarySelection: string;
  secondarySelection: string;
  onPrimaryChange: (value: string) => void;
  onSecondaryChange: (value: string) => void;
  filters: CatalogFilters;
  onFilter: (value: CatalogFilters) => void;
}

export default function DoubanSelector({
  type,
  primarySelection,
  secondarySelection,
  onPrimaryChange,
  onSecondaryChange,
  filters,
  onFilter,
}: Props) {
  const anime = type === 'anime';
  const filterType =
    anime && primarySelection === '剧场版' ? 'anime-film' : type;
  const movie = filterType === 'movie' || filterType === 'anime-film';
  const field = (
    key: keyof CatalogFilters,
    label: string,
    options: string[]
  ) => ({
    label,
    placeholder: '全部' + label,
    value: filters[key],
    options: options.map((value) => ({ value, label: value })),
    select: (value: string) => onFilter({ ...filters, [key]: value }),
  });
  return (
    <div className='space-y-4'>
      <ChoiceRow
        label='分类'
        choices={presets[type]}
        value={primarySelection}
        onChange={onPrimaryChange}
      />
      {primarySelection === '全部' ||
      (anime && primarySelection !== '每日放送') ? (
        <div className='flex flex-col gap-2 sm:flex-row sm:items-center'>
          <span className='min-w-[48px] text-xs font-medium text-gray-600 dark:text-gray-400 sm:text-sm'>
            筛选
          </span>
          <FilterBar
            fields={[
              field('genre', '类型', genres[filterType]),
              field('region', '地区', regions),
              field('year', '年代', getPeriods()),
              ...(movie ? [] : [field('platform', '平台', platforms)]),
              {
                label: '排序',
                placeholder: '综合排序',
                value: filters.sort,
                options: [
                  { value: 'U', label: '近期热度' },
                  {
                    value: 'R',
                    label: movie ? '首映时间' : '首播时间',
                  },
                  { value: 'S', label: '高分优先' },
                ],
                select: (sort) => onFilter({ ...filters, sort }),
              },
            ]}
            reset={() => onFilter(emptyFilters)}
          />
        </div>
      ) : (
        <ChoiceRow
          label={anime ? '星期' : type === 'tv' ? '类型' : '地区'}
          choices={quickChoices[type]}
          value={secondarySelection}
          onChange={onSecondaryChange}
        />
      )}
    </div>
  );
}
