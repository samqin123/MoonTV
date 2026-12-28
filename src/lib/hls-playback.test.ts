import {
  addPlaybackAlternative,
  clearPlaybackAlternative,
  playbackStatus,
  readPlayerEngine,
  resolvePlayerEngine,
  savePlayerEngine,
  supportsNativeHls,
  watchNativeStartup,
} from './hls-playback';

afterEach(() => {
  jest.restoreAllMocks();
  localStorage.clear();
});

it('首次优先原生，手选 HLS.js 和切回原生都能记住', () => {
  expect(readPlayerEngine()).toBe('native');
  expect(resolvePlayerEngine(true, true, readPlayerEngine(), false)?.mode).toBe(
    'native'
  );
  expect(savePlayerEngine('hlsjs')).toBe(true);
  expect(resolvePlayerEngine(true, true, readPlayerEngine(), false)?.mode).toBe(
    'hlsjs'
  );
  savePlayerEngine('native');
  expect(readPlayerEngine()).toBe('native');
});

it('浏览器禁用存储时仍能读取安全默认值并提示保存失败', () => {
  jest.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
    throw new Error('denied');
  });
  jest.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
    throw new Error('denied');
  });
  expect(readPlayerEngine()).toBe('native');
  expect(savePlayerEngine('hlsjs')).toBe(false);
});

it('能力不足时选可用引擎并说明原因，临时回退不覆盖偏好', () => {
  const video = document.createElement('video');
  video.canPlayType = (mime) =>
    mime === 'application/x-mpegURL' ? 'maybe' : '';
  expect(supportsNativeHls(video)).toBe(true);
  expect(resolvePlayerEngine(true, false, 'hlsjs', false)).toEqual({
    mode: 'native',
    reason: '浏览器不支持 HLS.js',
  });
  expect(resolvePlayerEngine(false, true, 'native', false)).toEqual({
    mode: 'hlsjs',
    reason: '浏览器不支持原生 HLS',
  });
  expect(resolvePlayerEngine(false, false, 'native', false)).toBeNull();
  expect(resolvePlayerEngine(true, true, 'native', true)?.mode).toBe('hlsjs');
  expect(readPlayerEngine()).toBe('native');
});

it('原生启动失败只回退一次，已播放、主动中止、投屏和释放后不拦截错误', () => {
  const video = document.createElement('video');
  const fallback = jest.fn();
  const error = { code: 1 };
  Object.defineProperty(video, 'error', { value: error });
  const remote = { state: 'disconnected' };
  Object.defineProperty(video, 'remote', { value: remote });
  const fail = () => video.dispatchEvent(new Event('error'));
  watchNativeStartup(video, fallback);
  fail();
  error.code = 4;
  remote.state = 'connected';
  fail();
  remote.state = 'disconnected';
  video.dispatchEvent(new Event('canplay'));
  fail();
  watchNativeStartup(video, fallback)();
  fail();
  expect(fallback).not.toHaveBeenCalled();
  watchNativeStartup(video, fallback);
  fail();
  fail();
  expect(fallback).toHaveBeenCalledTimes(1);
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
  expect(playbackStatus(video)).toEqual({
    kind: '本机 blob',
    alternative: '有 HLS 备选地址',
    remote: '浏览器报告已连接',
    wireless: true,
    seconds: 0,
    error: '媒体错误 4',
  });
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
  expect(playbackStatus(video).seconds).toBe(3);
});
