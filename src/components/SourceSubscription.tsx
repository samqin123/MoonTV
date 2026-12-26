import { useState } from 'react';
import Swal from 'sweetalert2';

import type { AdminConfig } from '@/lib/admin.types';
import { mergeSubscription } from '@/lib/source-subscription';
import { readSubscription } from '@/lib/source-subscription.client';

type Preview = Awaited<ReturnType<typeof readSubscription>> &
  ReturnType<typeof mergeSubscription>;

export default function SourceSubscription({
  config,
  save,
  orderChanged,
}: {
  config: AdminConfig;
  save: (body: Record<string, unknown>) => Promise<void>;
  orderChanged: boolean;
}) {
  const saved = config.SourceSubscription;
  const [url, setUrl] = useState(saved?.url ?? '');
  const [preview, setPreview] = useState<Preview>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const count = config.SourceConfig.filter(
    (s) => s.from === 'subscription'
  ).length;

  async function check() {
    setBusy(true);
    setError('');
    setPreview(undefined);
    try {
      const feed = await readSubscription(url);
      setPreview({
        ...feed,
        ...mergeSubscription(config.SourceConfig, feed.sites),
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : '读取失败，请重试');
    } finally {
      setBusy(false);
    }
  }

  async function apply(remove: boolean) {
    if (!remove && !preview) return;
    if (remove) {
      const result = await Swal.fire({
        title: '取消视频源订阅？',
        text: '将移除 ' + count + ' 个订阅源。内置源和手动添加的源会保留。',
        showCancelButton: true,
        confirmButtonText: '取消订阅',
        cancelButtonText: '保留',
        icon: 'warning',
      });
      if (!result.isConfirmed) return;
    }
    setBusy(true);
    try {
      await save({
        action: remove ? 'unsubscribe' : 'subscribe',
        previous: saved?.updatedAt ?? null,
        url: remove ? undefined : preview?.url,
        sites: remove ? undefined : preview?.sites,
      });
      setPreview(undefined);
      setUrl(remove ? '' : preview?.url ?? '');
      setError('');
    } catch {
      // 保存失败时由视频源管理组件显示错误。
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className='space-y-3 rounded-lg border border-gray-200 p-4 text-sm dark:border-gray-700'>
      <div className='flex flex-wrap items-center justify-between gap-2'>
        <h4 className='font-medium text-gray-900 dark:text-gray-100'>
          视频源订阅
        </h4>
        {saved && (
          <button
            disabled={busy || orderChanged}
            onClick={() => apply(true)}
            className='text-red-600 hover:underline disabled:opacity-50 dark:text-red-400'
          >
            取消订阅
          </button>
        )}
      </div>
      {saved && (
        <p className='text-green-700 dark:text-green-400' role='status'>
          已订阅 {count} 个源 · 上次同步{' '}
          {new Date(saved.updatedAt).toLocaleString()}
        </p>
      )}
      <p className='text-gray-500 dark:text-gray-400'>
        支持一个公开的 HTTPS 订阅链接（JSON 或 Base58
        TXT）。仅在确认后更新，保留内置源和手动添加的源。
      </p>
      <div className='flex flex-col gap-2 sm:flex-row'>
        <input
          aria-label='视频源订阅地址'
          type='url'
          value={url}
          disabled={busy}
          placeholder='https://raw.githubusercontent.com/…'
          onChange={(e) => {
            setUrl(e.target.value);
            setPreview(undefined);
            setError('');
          }}
          className='min-w-0 flex-1 rounded-lg border border-gray-300 bg-white px-3 py-2 dark:border-gray-600 dark:bg-gray-800 dark:text-gray-100'
        />
        <button
          type='button'
          onClick={check}
          disabled={busy || !url.trim() || orderChanged}
          className='rounded-lg bg-green-600 px-4 py-2 text-white hover:bg-green-700 disabled:opacity-50'
        >
          {busy ? '处理中…' : saved ? '检查更新' : '预览订阅'}
        </button>
      </div>
      {orderChanged && <p>请先保存视频源排序。</p>}
      {error && (
        <p role='alert' className='text-red-600 dark:text-red-400'>
          {error}
        </p>
      )}
      {preview && (
        <div className='space-y-3 border-t border-gray-200 pt-3 dark:border-gray-700'>
          <p role='status'>
            新增 {preview.added.length} · 更新 {preview.changed.length} · 移除{' '}
            {preview.removed.length} · 跳过重复 {preview.skipped}
          </p>
          <div className='max-h-48 space-y-1 overflow-y-auto text-xs text-gray-600 dark:text-gray-300'>
            {(
              [
                ['新增', preview.added],
                ['更新', preview.changed],
                ['移除', preview.removed],
              ] as const
            ).map(([label, items]) =>
              items.map((item) => (
                <p className='break-all' key={item.key}>
                  {label} · {item.name} · {item.api}
                  {item.detail && ' · 详情 ' + item.detail}
                </p>
              ))
            )}
          </div>
          <p className='text-xs text-gray-500 dark:text-gray-400'>
            新增源会在全站启用。请确认来源可信，搜索词将发送至启用的源。移除源可能影响对应收藏的播放。
          </p>
          <div className='flex gap-3'>
            <button
              onClick={() => apply(false)}
              disabled={busy || orderChanged}
              className='rounded-lg bg-green-600 px-4 py-2 text-white hover:bg-green-700 disabled:opacity-50'
            >
              {saved ? '确认更新' : '确认订阅'}
            </button>
            <button
              onClick={() => setPreview(undefined)}
              disabled={busy}
              className='text-gray-600 dark:text-gray-300'
            >
              取消
            </button>
          </div>
        </div>
      )}
    </section>
  );
}
