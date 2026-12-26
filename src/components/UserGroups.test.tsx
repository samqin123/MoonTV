import { fireEvent, render, screen, waitFor } from '@testing-library/react';

import type { AdminConfig } from '@/lib/admin.types';

import UserGroups, { AssignedGroup } from './UserGroups';

jest.mock('sweetalert2', () => ({ fire: jest.fn() }));

const config = {
  UserConfig: {
    Groups: [{ id: 'g', name: '家庭组', sourceKeys: ['a'] }],
    Users: [{ username: 'test', role: 'user', groupId: 'g' }],
    AllowRegister: false,
  },
  SourceConfig: [
    { key: 'a', name: '同名', from: 'config', api: 'https://a.example' },
    { key: 'b', name: '同名', from: 'subscription', api: 'https://b.example' },
    {
      key: 'c',
      name: '其他',
      from: 'custom',
      api: 'https://c.example',
      disabled: true,
    },
  ],
} as AdminConfig;
const original = global.fetch;
const send = jest.fn();
beforeEach(() => {
  send.mockReset().mockResolvedValue({ ok: true });
  global.fetch = send;
});
afterEach(() => {
  global.fetch = original;
});

it('编辑组时按 KEY 区分同名源，筛选不改变其他勾选项', async () => {
  const refreshConfig = jest.fn();
  render(<UserGroups config={config} refreshConfig={refreshConfig} />);
  expect((screen.getByText('删除') as HTMLButtonElement).disabled).toBe(true);
  fireEvent.click(screen.getByText('编辑'));
  fireEvent.change(screen.getByLabelText('搜索视频源'), {
    target: { value: 'b' },
  });
  fireEvent.click(screen.getByText('全选可用'));
  fireEvent.click(screen.getByText('保存用户组'));
  await waitFor(() => expect(refreshConfig).toHaveBeenCalled());
  expect(JSON.parse(send.mock.calls[0][1].body)).toEqual({
    action: 'save',
    groupId: 'g',
    name: '家庭组',
    sourceKeys: ['a', 'b'],
  });
});

it('创建空组时提示无可用源，分配和默认组分别提交', async () => {
  const refreshConfig = jest.fn();
  render(
    <>
      <UserGroups config={config} refreshConfig={refreshConfig} />
      <AssignedGroup
        config={config}
        user={config.UserConfig.Users[0]}
        refreshConfig={refreshConfig}
      />
    </>
  );
  fireEvent.click(screen.getByText('新建用户组'));
  expect(screen.getByText(/没有可用视频源/)).toBeTruthy();
  fireEvent.click(screen.getByText('取消'));
  fireEvent.change(screen.getByLabelText('新用户默认组'), {
    target: { value: 'g' },
  });
  await waitFor(() => expect(refreshConfig).toHaveBeenCalledTimes(1));
  fireEvent.change(screen.getByLabelText('test 的用户组'), {
    target: { value: '' },
  });
  await waitFor(() => expect(refreshConfig).toHaveBeenCalledTimes(2));
  expect(
    send.mock.calls.map(([, options]) => JSON.parse(options.body))
  ).toEqual([
    { action: 'default', groupId: 'g' },
    { action: 'assign', username: 'test', groupId: null },
  ]);
});
