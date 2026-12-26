import { fireEvent, render, screen, waitFor } from '@testing-library/react';

import type { AdminConfig } from '@/lib/admin.types';
import { readSubscription } from '@/lib/source-subscription.client';

import SourceSubscription from './SourceSubscription';

jest.mock('sweetalert2', () => ({ fire: jest.fn() }));
jest.mock('@/lib/source-subscription.client', () => ({
  readSubscription: jest.fn(),
}));

it('预览不写入，修改链接清空预览，确认后只提交预览过的数据', async () => {
  const save = jest.fn().mockResolvedValue(undefined);
  const config = { SourceConfig: [] } as unknown as AdminConfig;
  const url = 'https://feed.example/list.txt';
  const sites = { abc: { name: '测试源', api: 'https://example.org/api' } };
  (readSubscription as jest.Mock).mockResolvedValue({ url, sites });
  render(
    <SourceSubscription config={config} save={save} orderChanged={false} />
  );
  const input = screen.getByLabelText('视频源订阅地址');
  fireEvent.change(input, { target: { value: url } });
  fireEvent.click(screen.getByText('预览订阅'));
  await screen.findByText(/测试源/);
  expect(save).not.toHaveBeenCalled();
  fireEvent.change(input, { target: { value: '' } });
  expect(screen.queryByText('确认订阅')).toBeNull();
  fireEvent.change(input, { target: { value: url } });
  fireEvent.click(screen.getByText('预览订阅'));
  fireEvent.click(await screen.findByText('确认订阅'));
  await waitFor(() => expect(screen.queryByText('确认订阅')).toBeNull());
  expect(save).toHaveBeenCalledWith({
    action: 'subscribe',
    previous: null,
    url,
    sites,
  });
});
