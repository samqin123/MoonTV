import { EventEmitter } from 'events';
import Hls, { FragLoadedData } from 'hls.js';

import {
  diagnosticText,
  fragmentSample,
  PlayerDiagnostics,
} from './player-diagnostics';

const stats = {
  loaded: 500000,
  loading: { start: 1000, first: 1100, end: 1250 },
  bwEstimate: 8888,
  aborted: false,
};
const fragment = (overrides = {}) =>
  ({
    frag: { type: 'main', sn: 1, stats: { ...stats, ...overrides } },
    part: null,
  } as unknown as FragLoadedData);

it('主分片按实际字节和请求耗时计算，不用估算带宽、播放速度或影片码率', () => {
  const data = fragment();
  expect(fragmentSample(data)).toEqual({ bytesPerSecond: 2000000, end: 1250 });
  expect(
    fragmentSample({
      ...data,
      part: { stats: { ...stats, loaded: 250000 } },
    } as FragLoadedData)?.bytesPerSecond
  ).toBe(1000000);
  data.frag.sn = 'initSegment';
  expect(fragmentSample(data)).toBeNull();
  for (const override of [
    { loaded: 0 },
    { loaded: NaN },
    { aborted: true },
    { loading: { start: 0, end: 0 } },
    { loading: { start: 50, end: 20 } },
  ]) {
    expect(fragmentSample(fragment(override))).toBeNull();
  }
});

function setup() {
  const video = document.createElement('video');
  const hls = new EventEmitter();
  const diagnostics = new PlayerDiagnostics();
  diagnostics.start(video, hls as unknown as Hls);
  const snapshot = () => diagnostics.snapshot(video, 'hlsjs');
  const load = () => hls.emit(Hls.Events.FRAG_LOADED, null, fragment());
  return { video, hls, diagnostics, snapshot, load };
}
afterEach(() => jest.restoreAllMocks());

it('样本注明时间，原生和远程接收端不显示测速，六十秒后不复用旧分片', () => {
  const now = jest.spyOn(performance, 'now').mockReturnValue(3250);
  const { video, diagnostics, snapshot, load } = setup();
  expect(snapshot().speed).toBe('暂无样本');
  load();
  expect(snapshot()).toMatchObject({
    speed: '2.00',
    unit: 'MB/s',
    age: '2 秒前',
  });
  expect(diagnostics.snapshot(video, 'native').speed).toBe('无法获取');
  now.mockReturnValue(61250);
  expect(snapshot().speed).toBe('样本过期');
  now.mockReturnValue(3250);
  Object.defineProperty(video, 'webkitCurrentPlaybackTargetIsWireless', {
    value: true,
    configurable: true,
  });
  video.dispatchEvent(
    new Event('webkitcurrentplaybacktargetiswirelesschanged')
  );
  load();
  expect(snapshot().speed).toBe('无法获取');
  Object.defineProperty(video, 'webkitCurrentPlaybackTargetIsWireless', {
    value: false,
  });
  video.dispatchEvent(
    new Event('webkitcurrentplaybacktargetiswirelesschanged')
  );
  expect(snapshot().speed).toBe('暂无样本');
});

it('复制仅含状态和枚举错误，不含媒体、设备、账户和错误原文', () => {
  const { video, hls, snapshot } = setup();
  const secret = 'https://192.168.1.9/movie.m3u8?token=secret';
  video.src = secret;
  video.title = '私人片名';
  Object.defineProperty(video, 'remote', { value: { state: '私人设备' } });
  hls.emit(Hls.Events.ERROR, null, {
    details: Hls.ErrorDetails.MANIFEST_LOAD_ERROR,
    fatal: true,
    response: { code: 403, url: secret },
    error: new Error(secret),
  });
  expect(diagnosticText(snapshot())).toContain(
    '致命 · manifestLoadError · HTTP 403'
  );
  hls.emit(Hls.Events.ERROR, null, {
    details: secret,
    response: { code: '私人账号' },
  });
  Object.defineProperty(video, 'error', {
    value: { code: 4, message: secret },
  });
  video.dispatchEvent(new Event('error'));
  const text = diagnosticText(snapshot());
  expect(text).toContain('媒体错误 4');
  expect(text).not.toMatch(/私人|192\.168|secret|token|:\/\//);
});

it('换源、切引擎、销毁后释放旧监听器，清空事件、错误和分片', () => {
  jest.spyOn(performance, 'now').mockReturnValue(3250);
  const { video, hls, snapshot, diagnostics, load } = setup();
  load();
  for (let i = 0; i < 10; i++) video.dispatchEvent(new Event('playing'));
  expect(snapshot().events).toHaveLength(5);
  const next = document.createElement('video');
  diagnostics.start(next);
  expect(hls.eventNames()).toEqual([]);
  load();
  video.dispatchEvent(new Event('waiting'));
  expect(diagnostics.snapshot(next, 'hlsjs')).toMatchObject({
    events: [],
    issue: '',
    speed: '暂无样本',
  });
  diagnostics.stop();
  next.dispatchEvent(new Event('playing'));
  expect(diagnostics.snapshot(next, 'native').events).toHaveLength(0);
});
