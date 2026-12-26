import { fireEvent, render, screen } from '@testing-library/react';

import SmartImage from '@/components/SmartImage';

describe('SmartImage', () => {
  beforeEach(() => {
    localStorage.clear();
    delete (window as unknown as { RUNTIME_CONFIG?: unknown }).RUNTIME_CONFIG;
  });

  it('默认直连原图', () => {
    render(<SmartImage src='https://img.example.com/a.jpg' alt='海报' />);
    const img = screen.getByRole('img');
    expect(img).toHaveAttribute('src', 'https://img.example.com/a.jpg');
    expect(img).toHaveAttribute('referrerpolicy', 'no-referrer');
  });

  it('直连失败后自动降级到内置图片代理', () => {
    render(<SmartImage src='https://img.example.com/a.jpg' alt='海报' />);
    const img = screen.getByRole('img');

    fireEvent.error(img);

    const proxied = screen.getByRole('img');
    expect(proxied.getAttribute('src')).toBe(
      `/api/image-proxy?url=${encodeURIComponent(
        'https://img.example.com/a.jpg'
      )}`
    );
  });

  it('代理仍失败后展示占位图标而不是无限骨架屏', () => {
    const { container } = render(
      <SmartImage src='https://img.example.com/a.jpg' alt='海报' />
    );
    fireEvent.error(screen.getByRole('img'));
    fireEvent.error(screen.getByRole('img'));

    expect(screen.queryByRole('img')).toBeNull();
    expect(container.querySelector('.image-skeleton')).toBeNull();
  });

  it('用户显式开启图片代理时直接走代理', () => {
    localStorage.setItem('enableImageProxy', 'true');
    localStorage.setItem('imageProxyUrl', 'https://proxy.example.com/?url=');

    render(<SmartImage src='https://img.example.com/a.jpg' alt='海报' />);

    expect(screen.getByRole('img').getAttribute('src')).toBe(
      `https://proxy.example.com/?url=${encodeURIComponent(
        'https://img.example.com/a.jpg'
      )}`
    );
  });

  it('空地址直接显示占位图标', () => {
    const { container } = render(<SmartImage src='' alt='海报' />);
    expect(screen.queryByRole('img')).toBeNull();
    expect(container.querySelector('.image-skeleton')).toBeNull();
  });
});
