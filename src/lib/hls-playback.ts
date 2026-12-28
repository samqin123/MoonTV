const hlsMime = 'application/vnd.apple.mpegurl';

export function supportsNativeHls(video: HTMLVideoElement) {
  return Boolean(
    video.canPlayType(hlsMime) || video.canPlayType('application/x-mpegURL')
  );
}

export type PlayerEngine = 'native' | 'hlsjs';
const preferenceKey = 'moontv.playerEngine';

export function readPlayerEngine(): PlayerEngine {
  try {
    return localStorage.getItem(preferenceKey) === 'hlsjs' ? 'hlsjs' : 'native';
  } catch {
    return 'native';
  }
}

export function savePlayerEngine(engine: PlayerEngine) {
  try {
    localStorage.setItem(preferenceKey, engine);
    return true;
  } catch {
    return false;
  }
}

export function resolvePlayerEngine(
  nativeSupported: boolean,
  hlsJsSupported: boolean,
  preference: PlayerEngine,
  nativeFailed: boolean
) {
  if (!nativeSupported && !hlsJsSupported) return null;
  if (!nativeSupported)
    return { mode: 'hlsjs', reason: '浏览器不支持原生 HLS' } as const;
  if (!hlsJsSupported)
    return { mode: 'native', reason: '浏览器不支持 HLS.js' } as const;
  if (nativeFailed)
    return {
      mode: 'hlsjs',
      reason: '当前视频原生加载失败，已自动回退',
    } as const;
  return { mode: preference, reason: '' };
}

// 有些浏览器声明支持 HLS，却无法加载某条播放列表。仅接管首次可播放前
// 的真实加载错误，避免与 Artplayer 的自动重试竞争，也不干预 AirPlay 交接。
export function watchNativeStartup(
  video: HTMLVideoElement,
  fallback: () => void
) {
  const cleanup = () => {
    video.removeEventListener('error', onError, true);
    video.removeEventListener('canplay', cleanup);
  };
  function onError(event: Event) {
    if (
      event.target !== video ||
      ![2, 3, 4].includes(video.error?.code ?? 0) ||
      (
        video as HTMLVideoElement & {
          webkitCurrentPlaybackTargetIsWireless?: boolean;
        }
      ).webkitCurrentPlaybackTargetIsWireless ||
      video.remote?.state === 'connected' ||
      video.remote?.state === 'connecting'
    )
      return;
    cleanup();
    event.stopImmediatePropagation();
    fallback();
  }
  video.addEventListener('error', onError, true);
  video.addEventListener('canplay', cleanup);
  return cleanup;
}

export function clearPlaybackAlternative(video: HTMLVideoElement) {
  video.querySelector('source[data-moon-hls]')?.remove();
}

// hls.js 1.6 在 ManagedMediaSource 下把 blob: 放在第一个 source 中。
// 保留其所有权和顺序，供 WebKit 在本地播放与 AirPlay 之间切换。
export function addPlaybackAlternative(video: HTMLVideoElement, url: string) {
  clearPlaybackAlternative(video);
  const alternative = document.createElement('source');
  alternative.dataset.moonHls = '';
  alternative.type = hlsMime;
  alternative.src = url;
  video.appendChild(alternative);
  video.disableRemotePlayback = false;
}

export function playbackStatus(video: HTMLVideoElement) {
  const media = video as HTMLVideoElement & {
    webkitCurrentPlaybackTargetIsWireless?: boolean;
    remote?: { state: string };
  };
  const source = video.currentSrc || video.src;
  const kind = source.startsWith('blob:')
    ? '本机 blob'
    : source.startsWith('https:')
    ? 'HTTPS'
    : source.startsWith('http:')
    ? 'HTTP'
    : '待加载';
  const wireless =
    media.webkitCurrentPlaybackTargetIsWireless ||
    media.remote?.state === 'connected';
  const remote = video.disableRemotePlayback
    ? '远程播放受限'
    : wireless
    ? '浏览器报告已连接'
    : media.remote?.state === 'connecting'
    ? '浏览器正在连接'
    : '浏览器未报告连接';
  const alternative = video.querySelector('source[data-moon-hls]')
    ? '有 HLS 备选地址'
    : '';
  const error =
    video.error && Number.isInteger(video.error.code)
      ? '媒体错误 ' + video.error.code
      : '';
  const { buffered, currentTime } = video;
  let seconds = 0;
  for (let i = 0; i < buffered.length; i++) {
    if (buffered.start(i) <= currentTime && buffered.end(i) >= currentTime) {
      seconds = Math.floor(buffered.end(i) - currentTime);
      break;
    }
  }
  return { kind, alternative, remote, wireless, seconds, error };
}
