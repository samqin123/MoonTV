'use client';

import { useState } from 'react';
import Swal from 'sweetalert2';

import type { AdminConfig, UserGroup } from '@/lib/admin.types';

interface Props {
  config: AdminConfig;
  refreshConfig: () => Promise<void>;
}

const field =
  'rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm text-gray-900 dark:border-gray-600 dark:bg-gray-800 dark:text-gray-100';
const primary =
  'rounded-lg bg-green-600 px-3 py-1.5 text-sm text-white hover:bg-green-700 disabled:opacity-50';

async function updateGroup(body: object, refresh: Props['refreshConfig']) {
  try {
    const response = await fetch('/api/admin/group', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    if (!response.ok) throw new Error((await response.json()).error);
    await refresh();
    return true;
  } catch (err) {
    void Swal.fire({
      icon: 'error',
      title: '保存失败',
      text: err instanceof Error ? err.message : '请重试',
    });
    return false;
  }
}

export function GroupSelect({
  config,
  value,
  label,
  onSelect,
}: {
  config: AdminConfig;
  value?: string;
  label: string;
  onSelect: (id: string) => void | Promise<void>;
}) {
  const [pending, setPending] = useState(false);
  const groups = config.UserConfig.Groups ?? [];
  return (
    <select
      aria-label={label}
      className={field + ' max-w-full sm:max-w-[14rem]'}
      value={value ?? ''}
      disabled={pending}
      onChange={async (event) => {
        setPending(true);
        try {
          await onSelect(event.target.value);
        } finally {
          setPending(false);
        }
      }}
    >
      <option value=''>未分组（全部启用源）</option>
      {value && !groups.some((g) => g.id === value) && (
        <option disabled value={value}>
          组不存在（无可用源）
        </option>
      )}
      {groups.map((g) => (
        <option key={g.id} value={g.id}>
          {g.name}
        </option>
      ))}
    </select>
  );
}

export function AssignedGroup({
  config,
  refreshConfig,
  user,
}: Props & {
  user: AdminConfig['UserConfig']['Users'][number];
}) {
  if (user.role !== 'user')
    return (
      <span className='text-xs text-gray-500 dark:text-gray-400'>
        全部启用源
      </span>
    );
  return (
    <GroupSelect
      config={config}
      value={user.groupId}
      label={user.username + ' 的用户组'}
      onSelect={async (id) => {
        await updateGroup(
          { action: 'assign', username: user.username, groupId: id || null },
          refreshConfig
        );
      }}
    />
  );
}

export default function UserGroups({ config, refreshConfig }: Props) {
  const [draft, setDraft] = useState<UserGroup | null>(null);
  const [query, setQuery] = useState('');
  const [busy, setBusy] = useState(false);
  const { Groups: groups = [], Users, defaultGroupId } = config.UserConfig;
  const sources = config.SourceConfig;
  const visible = sources.filter((s) =>
    (s.name + ' ' + s.key).toLowerCase().includes(query.trim().toLowerCase())
  );
  const enabled = (group: UserGroup) =>
    sources.filter((s) => !s.disabled && group.sourceKeys.includes(s.key))
      .length;
  const selected = new Set(draft?.sourceKeys);
  function edit(group: UserGroup | null) {
    setQuery('');
    setDraft(group);
  }
  function toggle(keys: string[], checked: boolean) {
    if (!draft) return;
    const next = new Set(selected);
    keys.forEach((key) => (checked ? next.add(key) : next.delete(key)));
    setDraft({ ...draft, sourceKeys: Array.from(next) });
  }
  async function submit(body: object) {
    setBusy(true);
    if (await updateGroup(body, refreshConfig)) edit(null);
    setBusy(false);
  }
  return (
    <section
      className='space-y-3 text-sm text-gray-700 dark:text-gray-300'
      aria-label='用户组管理'
    >
      <div className='flex items-center justify-between gap-3'>
        <h4 className='font-medium'>用户组</h4>
        {!draft && (
          <button
            className={primary}
            disabled={busy}
            onClick={() => edit({ id: '', name: '', sourceKeys: [] })}
          >
            新建用户组
          </button>
        )}
      </div>
      <p className='text-xs leading-5 text-gray-500 dark:text-gray-400'>
        每位普通用户可加入一个组，只能使用组内勾选且已启用的视频源。未分组用户、站长和管理员可使用全部启用源。
      </p>
      {draft ? (
        <form
          className='space-y-3 rounded-lg border border-gray-200 p-4 dark:border-gray-700'
          onSubmit={(event) => {
            event.preventDefault();
            if (!busy && draft.name.trim())
              void submit({
                action: 'save',
                groupId: draft.id || undefined,
                name: draft.name.trim(),
                sourceKeys: draft.sourceKeys,
              });
          }}
        >
          <input
            className={field + ' w-full'}
            aria-label='用户组名称'
            placeholder='用户组名称，例如 家庭组'
            required
            maxLength={40}
            value={draft.name}
            onChange={(e) => setDraft({ ...draft, name: e.target.value })}
          />
          <div className='flex flex-wrap items-center gap-3'>
            <input
              type='search'
              aria-label='搜索视频源'
              className={field + ' min-w-0 flex-1'}
              placeholder='搜索名称或 KEY'
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
            <button
              type='button'
              className='text-green-600 dark:text-green-400'
              onClick={() =>
                toggle(
                  visible.filter((s) => !s.disabled).map((s) => s.key),
                  true
                )
              }
            >
              全选可用
            </button>
            <button
              type='button'
              onClick={() =>
                toggle(
                  visible.map((s) => s.key),
                  false
                )
              }
            >
              取消当前选择
            </button>
          </div>
          <div className='grid max-h-64 gap-1 overflow-y-auto sm:grid-cols-2 xl:grid-cols-3'>
            {visible.map((s) => (
              <label
                key={s.key}
                className='flex cursor-pointer items-center gap-2 rounded-lg p-2 hover:bg-gray-100 dark:hover:bg-gray-800'
              >
                <input
                  type='checkbox'
                  checked={selected.has(s.key)}
                  className='accent-green-600'
                  disabled={s.disabled && !selected.has(s.key)}
                  onChange={(e) => toggle([s.key], e.target.checked)}
                />
                <span className='min-w-0 break-all'>
                  {s.name}
                  {s.disabled && '（已禁用）'}
                  <span className='block text-xs text-gray-500 dark:text-gray-400'>
                    {s.key}
                  </span>
                </span>
              </label>
            ))}
            {!visible.length && <p className='p-2'>没有匹配的视频源</p>}
          </div>
          <div className='flex flex-wrap items-center gap-3'>
            <span
              className={
                'mr-auto text-xs ' +
                (enabled(draft) ? '' : 'text-amber-600 dark:text-amber-400')
              }
            >
              {enabled(draft)
                ? '已选 ' +
                  selected.size +
                  ' 个，当前可用 ' +
                  enabled(draft) +
                  ' 个'
                : '保存后，组内用户将没有可用视频源'}
            </span>
            <button type='button' disabled={busy} onClick={() => edit(null)}>
              取消
            </button>
            <button
              type='submit'
              className={primary}
              disabled={busy || !draft.name.trim()}
            >
              保存用户组
            </button>
          </div>
        </form>
      ) : (
        groups.length > 0 && (
          <div className='divide-y divide-gray-200 rounded-lg border border-gray-200 dark:divide-gray-700 dark:border-gray-700'>
            {groups.map((g) => {
              const count = Users.filter((u) => u.groupId === g.id).length;
              const inUse = !!count || defaultGroupId === g.id;
              return (
                <div
                  key={g.id}
                  className='flex flex-wrap items-center gap-3 px-4 py-3'
                >
                  <div className='mr-auto min-w-0 break-all'>
                    <span className='font-medium'>{g.name}</span>
                    <p className='mt-1 text-xs text-gray-500 dark:text-gray-400'>
                      {count} 名用户 · {enabled(g)} 个可用源
                      {defaultGroupId === g.id && ' · 新用户默认组'}
                    </p>
                  </div>
                  <button
                    disabled={busy}
                    className='text-green-600 dark:text-green-400'
                    onClick={() => edit(g)}
                  >
                    编辑
                  </button>
                  <button
                    className='text-red-600 disabled:opacity-40 dark:text-red-400'
                    disabled={busy || inUse}
                    title={
                      inUse ? '请先转移成员并取消默认组设置' : '删除用户组'
                    }
                    onClick={async () => {
                      const result = await Swal.fire({
                        title: '删除用户组？',
                        text: g.name,
                        showCancelButton: true,
                        confirmButtonText: '删除',
                        cancelButtonText: '取消',
                      });
                      if (result.isConfirmed)
                        await submit({ action: 'delete', groupId: g.id });
                    }}
                  >
                    删除
                  </button>
                </div>
              );
            })}
            <div className='flex flex-wrap items-center justify-between gap-2 px-4 py-3'>
              <span>新用户默认组</span>
              <GroupSelect
                config={config}
                value={defaultGroupId}
                label='新用户默认组'
                onSelect={(id) =>
                  submit({ action: 'default', groupId: id || null })
                }
              />
            </div>
          </div>
        )
      )}
    </section>
  );
}
