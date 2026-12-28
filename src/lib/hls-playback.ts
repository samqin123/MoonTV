const hlsMime = 'application/vnd.apple.mpegurl';

export function supportsNativeHls(video: HTMLVideoElement) {
  return Boolean(
    video.canPlayType(hlsMime) || video.canPlayType('application/x-mpegURL')
  );
}

export function shouldUseNativeHls(
  nativeSupported: boolean,
  hlsJsSupported: boolean,
  preferNative: boolean
) {
  return nativeSupported && (preferNative || !hlsJsSupported);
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
    ? '浏览器已连接'
    : '浏览器未报告连接';
  const alternative = video.querySelector('source[data-moon-hls]')
    ? '有 HLS 备选地址'
    : '';
  const error = video.error ? '媒体错误 ' + video.error.code : '';
  const { buffered, currentTime } = video;
  let seconds = 0;
  for (let i = 0; i < buffered.length; i++) {
    if (buffered.start(i) <= currentTime && buffered.end(i) >= currentTime) {
      seconds = Math.floor(buffered.end(i) - currentTime);
      break;
    }
  }
  return [kind, alternative, remote, '网页缓冲 ' + seconds + ' 秒', error]
    .filter(Boolean)
    .join(' · ');
}
