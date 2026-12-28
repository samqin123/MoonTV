import Hls, { ErrorData, FragLoadedData } from 'hls.js';

import { playbackStatus } from './hls-playback';

export type DiagnosticMode = 'native' | 'hlsjs' | 'direct';
const engines = { native: '原生内置 HLS', hlsjs: 'HLS.js', direct: '原生直放' };

// 只采集当前播放器主轨的完整请求。使用 loader 的字节计数，避免
// payload 被 Worker 转移后长度为 0。请求耗时包含等待首字节的时间。
export function fragmentSample({ frag, part }: FragLoadedData) {
  if (frag.type !== 'main' || frag.sn === 'initSegment') return null;
  const { loaded, loading, aborted } = (part ?? frag).stats;
  const ms = loading.end - loading.start;
  if (
    aborted ||
    !Number.isFinite(loaded) ||
    loaded <= 0 ||
    !Number.isFinite(ms) ||
    loading.start < 0 ||
    ms <= 0
  )
    return null;
  return { bytesPerSecond: (loaded * 1000) / ms, end: loading.end };
}

function describeError(data: ErrorData) {
  const detail = Object.values(Hls.ErrorDetails).includes(data.details)
    ? data.details
    : 'unknown';
  const code = data.response?.code;
  const status =
    typeof code === 'number' &&
    Number.isInteger(code) &&
    code >= 0 &&
    code < 600
      ? ' · HTTP ' + code
      : '';
  return (data.fatal ? '致命' : '非致命') + ' · ' + detail + status;
}

function clock() {
  return new Date().toTimeString().slice(0, 8);
}

function stateOf(v: HTMLVideoElement) {
  if (v.error) return '播放错误';
  if (v.ended) return '已结束';
  if (v.seeking) return '跳转中';
  if (!v.readyState) return '加载中';
  if (v.paused) return '已暂停';
  return v.readyState < 3 ? '缓冲中' : '播放中';
}

function speedOf(sample: ReturnType<typeof fragmentSample>, localHls: boolean) {
  if (!localHls) return { speed: '无法获取', unit: '', age: '' };
  if (!sample) return { speed: '暂无样本', unit: '', age: '' };
  const age = Math.floor((performance.now() - sample.end) / 1000);
  if (age < 0 || age >= 60) return { speed: '样本过期', unit: '', age: '' };
  const bps = sample.bytesPerSecond;
  const [scale, unit] =
    bps >= 1e9
      ? ([1e9, 'GB/s'] as const)
      : bps >= 1e6
      ? ([1e6, 'MB/s'] as const)
      : ([1e3, 'KB/s'] as const);
  const value = bps / scale;
  return {
    speed:
      value < 0.01
        ? '<0.01'
        : value.toFixed(value >= 100 ? 0 : value >= 10 ? 1 : 2),
    unit,
    age: age ? age + ' 秒前' : '刚刚',
  };
}

// 每个播放页一个采集器。面板关闭时只响应播放事件，不轮询也不请求媒体。
export class PlayerDiagnostics {
  private sample: ReturnType<typeof fragmentSample> = null;
  private events: string[] = [];
  private issue = '';
  private cleanup: Array<() => void> = [];

  start(video: HTMLVideoElement, hls?: Hls) {
    this.stop();
    const record = (label: string) => {
      this.events = [clock() + '  ' + label, ...this.events.slice(0, 4)];
    };
    const listen = (target: EventTarget, name: string, fn: () => void) => {
      target.addEventListener(name, fn);
      this.cleanup.push(() => target.removeEventListener(name, fn));
    };
    for (const [name, label] of Object.entries({
      playing: '播放',
      pause: '暂停',
      waiting: '等待缓冲',
      stalled: '数据停滞',
      ended: '结束',
    }))
      listen(video, name, () => record(label));
    listen(video, 'error', () => {
      this.issue = playbackStatus(video).error || '媒体错误';
      record(this.issue);
    });
    const cast = () => {
      this.sample = null;
      record(playbackStatus(video).remote);
    };
    listen(video, 'webkitcurrentplaybacktargetiswirelesschanged', cast);
    if (video.remote) {
      for (const name of ['connect', 'disconnect', 'connecting'])
        listen(video.remote, name, cast);
    }
    if (!hls) return;
    const loaded = (_: unknown, data: FragLoadedData) => {
      if (data.frag.type === 'main' && data.frag.sn !== 'initSegment')
        this.sample = fragmentSample(data);
    };
    const error = (_: unknown, data: ErrorData) => {
      this.issue = describeError(data);
      record(this.issue);
    };
    hls.on(Hls.Events.FRAG_LOADED, loaded);
    hls.on(Hls.Events.ERROR, error);
    this.cleanup.push(() => {
      hls.off(Hls.Events.FRAG_LOADED, loaded);
      hls.off(Hls.Events.ERROR, error);
    });
  }

  stop() {
    this.cleanup.splice(0).forEach((remove) => remove());
    this.sample = null;
    this.issue = '';
    this.events = [];
  }

  snapshot(video: HTMLVideoElement, mode: DiagnosticMode) {
    const media = playbackStatus(video);
    return {
      ...media,
      ...speedOf(this.sample, mode === 'hlsjs' && !media.wireless),
      time: clock(),
      engine: engines[mode],
      state: stateOf(video),
      resolution:
        video.videoWidth && video.videoHeight
          ? video.videoWidth + '×' + video.videoHeight
          : '未知',
      issue: media.error || this.issue,
      events: this.events,
      ready: video.readyState,
      network: video.networkState,
    };
  }
}

export function diagnosticText(s: ReturnType<PlayerDiagnostics['snapshot']>) {
  return [
    [s.time, s.engine, s.state, s.kind, s.alternative]
      .filter(Boolean)
      .join(' · '),
    `${s.resolution} · 本机缓冲 ${s.seconds} 秒 · 本机最近分片 ${s.speed}${s.unit} ${s.age}`,
    `${s.remote} · ready=${s.ready} network=${s.network}`,
    s.issue,
    ...s.events,
  ]
    .filter(Boolean)
    .join('\n');
}
