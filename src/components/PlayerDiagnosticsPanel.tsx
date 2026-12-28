import { Activity, Check, Copy, X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';

import styles from './PlayerDiagnosticsPanel.module.css';

import {
  DiagnosticMode,
  diagnosticText,
  PlayerDiagnostics,
} from '@/lib/player-diagnostics';

interface Props {
  host: HTMLElement;
  video: HTMLVideoElement;
  mode: DiagnosticMode;
  reason: string;
  diagnostics: PlayerDiagnostics;
  onClose: () => void;
}

export default function PlayerDiagnosticsPanel({
  host,
  video,
  mode,
  reason,
  diagnostics,
  onClose,
}: Props) {
  const close = useRef<HTMLButtonElement>(null);
  const [stats, setStats] = useState(() => diagnostics.snapshot(video, mode));
  const [copy, setCopy] = useState('');
  useEffect(() => {
    close.current?.focus({ preventScroll: true });
    const interval = window.setInterval(() => {
      if (!document.hidden) setStats(diagnostics.snapshot(video, mode));
    }, 1000);
    return () => window.clearInterval(interval);
  }, [diagnostics, mode, video]);
  useEffect(() => {
    if (copy !== '已复制') return;
    const timer = window.setTimeout(() => setCopy(''), 1800);
    return () => window.clearTimeout(timer);
  }, [copy]);

  async function copyReport() {
    const text = diagnosticText(diagnostics.snapshot(video, mode));
    try {
      await navigator.clipboard.writeText(text);
      setCopy('已复制');
    } catch {
      setCopy(text);
    }
  }

  const local = mode === 'hlsjs' && !stats.wireless;
  return createPortal(
    <section
      role='dialog'
      aria-label='播放诊断'
      className={styles.panel}
      onClick={(e) => e.stopPropagation()}
      onKeyDown={(e) => {
        e.stopPropagation();
        if (e.key === 'Escape') {
          e.preventDefault();
          onClose();
        }
      }}
    >
      <header>
        <Activity size={17} />
        <strong>播放诊断</strong>
        <span
          className={stats.state === '播放中' ? styles.live : styles.status}
        >
          {stats.state}
        </span>
        <button
          type='button'
          aria-label='复制脱敏诊断'
          title='复制脱敏诊断'
          onClick={copyReport}
        >
          {copy === '已复制' ? <Check size={16} /> : <Copy size={16} />}
        </button>
        <button
          type='button'
          ref={close}
          aria-label='关闭诊断'
          onClick={onClose}
        >
          <X size={19} />
        </button>
      </header>
      <div className={styles.body}>
        <div className={styles.row}>
          <span>
            {stats.engine} · {stats.kind}
          </span>
          <span>{stats.remote}</span>
        </div>
        <dl>
          <div>
            <dt>视频分辨率</dt>
            <dd>{stats.resolution}</dd>
          </div>
          <div>
            <dt>本机缓冲</dt>
            <dd>
              {stats.seconds} <small>秒</small>
            </dd>
          </div>
          <div>
            <dt>下载均速</dt>
            <dd className={stats.unit ? styles.speed : styles.unknown}>
              {stats.speed} <small>{stats.unit}</small>
            </dd>
          </div>
        </dl>
        <div className={styles.row}>
          <span>
            {local
              ? '本机最近分片' + (stats.age ? ' · ' + stats.age : '')
              : stats.wireless
              ? '接收端速度无法获取'
              : '原生引擎不提供分片数据'}
          </span>
          <span role='status'>
            {copy === '已复制' ? '已复制' : stats.time + ' 更新'}
          </span>
        </div>
        {reason && <p className={styles.warning}>{reason}</p>}
        {stats.issue && (
          <p className={styles.warning}>最近异常 · {stats.issue}</p>
        )}
        {copy && copy !== '已复制' && (
          <textarea
            autoFocus
            aria-label='手动复制诊断'
            readOnly
            onFocus={(e) => e.currentTarget.select()}
            value={copy}
          />
        )}
        <details>
          <summary>最近事件与说明</summary>
          {stats.events.map((event, index) => (
            <p key={index}>{event}</p>
          ))}
          <p>
            {stats.alternative || '媒体直连'} · 就绪 {stats.ready} · 网络{' '}
            {stats.network}
          </p>
          <p>
            速度按最近主分片字节数和请求耗时计算，含首字节等待。投屏连接由浏览器报告，无法确认电视出画。复制内容不含地址或片名。
          </p>
        </details>
      </div>
    </section>,
    host
  );
}
