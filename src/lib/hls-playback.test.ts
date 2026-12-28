import {
  addPlaybackAlternative,
  clearPlaybackAlternative,
  playbackStatus,
  shouldUseNativeHls,
  supportsNativeHls,
} from './hls-playback';

it('原生模式需要浏览器支持，默认保留 HLS.js，缺少 MSE 时自动使用原生 HLS', () => {
  const video = document.createElement('video');
  video.canPlayType = (mime) =>
    mime === 'application/x-mpegURL' ? 'maybe' : '';
  expect(supportsNativeHls(video)).toBe(true);
  expect(shouldUseNativeHls(true, true, false)).toBe(false);
  expect(shouldUseNativeHls(true, true, true)).toBe(true);
  expect(shouldUseNativeHls(true, false, false)).toBe(true);
  expect(shouldUseNativeHls(false, true, true)).toBe(false);
});

it('保留 ManagedMediaSource 的首个 blob，换集或重新挂载只更新备选地址', () => {
  const video = document.createElement('video');
  const managed = document.createElement('source');
  managed.src = 'blob:https://test.invalid/local';
  managed.type = 'video/mp4';
  video.appendChild(managed);
  const url = 'https://media.invalid/next.m3u8?k=demo%2Btest&n=2';
  video.disableRemotePlayback = true;
  addPlaybackAlternative(video, 'https://media.invalid/first.m3u8');
  addPlaybackAlternative(video, url);
  addPlaybackAlternative(video, url);
  expect(video.firstElementChild).toBe(managed);
  expect(video.children.length).toBe(2);
  const fallback = video.children[1] as HTMLSourceElement;
  expect(fallback.src).toBe(url);
  expect(fallback.type).toBe('application/vnd.apple.mpegurl');
  expect(video.disableRemotePlayback).toBe(false);
  clearPlaybackAlternative(video);
  expect(video.children.length).toBe(1);
  expect(video.firstElementChild).toBe(managed);
});

it('常规 MSE 不覆盖 src，诊断只显示状态，不暴露地址或媒体错误详情', () => {
  const video = document.createElement('video');
  video.src = 'blob:https://test.invalid/private';
  addPlaybackAlternative(
    video,
    'https://test.invalid/episode.m3u8?key=private'
  );
  expect(video.src).toBe('blob:https://test.invalid/private');
  Object.defineProperty(video, 'error', {
    value: { code: 4, message: 'private' },
  });
  Object.defineProperty(video, 'webkitCurrentPlaybackTargetIsWireless', {
    value: true,
  });
  expect(playbackStatus(video)).toBe(
    '本机 blob · 有 HLS 备选地址 · 浏览器已连接 · 网页缓冲 0 秒 · 媒体错误 4'
  );
});

it('网页缓冲只统计当前连续区间，不包含跳转前后断开的分片', () => {
  const video = document.createElement('video');
  video.currentTime = 11;
  Object.defineProperty(video, 'buffered', {
    value: {
      length: 3,
      start: (i: number) => [0, 10, 25][i],
      end: (i: number) => [3, 14.7, 38][i],
    },
  });
  expect(playbackStatus(video)).toContain('网页缓冲 3 秒');
});
