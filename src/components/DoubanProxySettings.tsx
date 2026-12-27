'use client';

import { useState } from 'react';

import {
  defaults,
  ProxySettings,
  RouteKind,
  routeNames,
  validPrefix,
  validSettings,
} from '@/lib/douban-proxy';
import {
  readLocalRoutes,
  saveLocalRoutes,
  useSiteRoutes,
} from '@/lib/douban-proxy.client';

export function LocalProxySettings() {
  const site = useSiteRoutes();
  const [routes, setRoutes] = useState(readLocalRoutes);
  return (
    <DoubanProxySettings
      value={routes}
      base={site}
      local
      onChange={(next, editing) => {
        setRoutes(next);
        if (editing) return;
        // 其中一项还在填写时，也允许单独保存另一条线路。
        const saved = readLocalRoutes();
        const candidate = { ...next };
        if (next.data === 'custom' && !validPrefix(next.dataUrl)) {
          candidate.data = saved.data;
          candidate.dataUrl = saved.dataUrl;
        }
        if (next.image === 'custom' && !validPrefix(next.imageUrl)) {
          candidate.image = saved.image;
          candidate.imageUrl = saved.imageUrl;
        }
        if (validSettings(candidate)) saveLocalRoutes(candidate);
      }}
    />
  );
}

export default function DoubanProxySettings({
  value = defaults,
  base,
  local,
  onChange,
}: {
  value?: ProxySettings;
  base: ProxySettings;
  local?: boolean;
  onChange: (next: ProxySettings, editing?: boolean) => void;
}) {
  const field =
    'w-full min-w-0 rounded-xl border border-gray-300 bg-white px-3 py-2 text-sm text-gray-900 focus:border-green-500 focus:outline-none dark:border-gray-600 dark:bg-gray-800 dark:text-gray-100';
  function row(kind: RouteKind) {
    const image = kind === 'image';
    const label = image ? '豆瓣图片代理' : '豆瓣数据代理';
    const urlKey = image ? 'imageUrl' : 'dataUrl';
    const mode = value[kind];
    const url = value[urlKey];
    const inherited = local ? '跟随站点' : '沿用原配置';
    return (
      <div className='min-w-0 space-y-2'>
        <label className='block text-sm font-medium text-gray-700 dark:text-gray-300'>
          {label}
          <select
            aria-label={label}
            className={field + ' mt-2'}
            value={mode}
            onChange={(e) => onChange({ ...value, [kind]: e.target.value })}
          >
            <option value='inherit'>
              {inherited}（{routeNames[base[kind]]}）
            </option>
            {image && <option value='direct'>{routeNames.direct}</option>}
            <option value='server'>{routeNames.server}</option>
            <option value='ali'>{routeNames.ali}</option>
            <option value='tencent'>{routeNames.tencent}</option>
            <option value='custom'>{routeNames.custom}</option>
          </select>
        </label>
        {mode === 'custom' && (
          <>
            <input
              className={field}
              aria-label={label + '地址'}
              placeholder='https://proxy.example/?url='
              value={url}
              onChange={(e) =>
                onChange({ ...value, [urlKey]: e.target.value.trim() }, local)
              }
              onBlur={() => local && onChange(value)}
              onKeyDown={(e) => {
                if (local && e.key === 'Enter') e.currentTarget.blur();
              }}
            />
            <p
              className={
                validPrefix(url)
                  ? 'text-xs text-gray-500 dark:text-gray-400'
                  : 'text-xs text-amber-600 dark:text-amber-400'
              }
            >
              {validPrefix(url)
                ? '地址后会追加编码后的原始网址。'
                : '请填写有效的代理前缀，填写前保留上次设置。'}
            </p>
          </>
        )}
      </div>
    );
  }
  return (
    <div className='space-y-4'>
      {row('data')}
      {row('image')}
      <p className='text-xs leading-5 text-gray-500 dark:text-gray-400'>
        两条 CDN 均由 CMLiussss
        提供。选用后浏览器将直接请求第三方，失败时自动重试本站代理。
        {local
          ? '数据线路在下次加载时生效。'
          : '用户可在本地设置中覆盖站点默认值。'}
      </p>
    </div>
  );
}
