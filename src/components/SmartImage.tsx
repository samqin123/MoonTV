'use client';

import { ImageOff } from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

import {
  getImageProxyUrl,
  toProxyImageUrl,
  upgradeImageUrlToHttps,
} from '@/lib/utils';

import { ImagePlaceholder } from '@/components/ImagePlaceholder';

type Stage = 'direct' | 'proxy' | 'failed';

interface SmartImageProps {
  src: string;
  alt: string;
  /** 应用到 <img> 上的样式，例如 object-cover */
  className?: string;
  /** 应用到外层容器上的额外样式 */
  wrapperClassName?: string;
  /** 首屏/横向列表前几张建议设为 true，避免懒加载不触发 */
  eager?: boolean;
  /** 加载中占位骨架的比例，例如 aspect-[2/3] */
  placeholderAspect?: string;
}

/**
 * 统一图片组件：
 * 1. 默认直连原图（SSR 与首帧客户端一致，避免 hydration mismatch）
 * 2. 直连失败自动降级到同源图片代理 /api/image-proxy
 * 3. 代理仍失败则展示占位图标，不再无限骨架屏
 * 4. 兼容用户/站点显式开启的图片代理设置
 */
export default function SmartImage({
  src,
  alt,
  className = 'object-cover',
  wrapperClassName = '',
  eager = false,
  placeholderAspect = '',
}: SmartImageProps) {
  const [stage, setStage] = useState<Stage>('direct');
  const [loaded, setLoaded] = useState(false);
  // 直连地址：首帧与 SSR 保持一致，挂载后再做 https 升级
  const [directSrc, setDirectSrc] = useState(src);
  const imgRef = useRef<HTMLImageElement>(null);

  useEffect(() => {
    setDirectSrc(upgradeImageUrlToHttps(src));
    setLoaded(false);
    try {
      // 显式开启了图片代理时直接走代理，不再先尝试直连
      setStage(getImageProxyUrl() ? 'proxy' : 'direct');
    } catch {
      setStage('direct');
    }
  }, [src]);

  const finalSrc = useMemo(() => {
    if (!src) return '';
    if (stage === 'proxy') return toProxyImageUrl(src);
    return directSrc;
  }, [stage, src, directSrc]);

  // 缓存命中时 onLoad 可能不会触发，主动检查一次
  useEffect(() => {
    const img = imgRef.current;
    if (img && img.complete && img.naturalWidth > 0) {
      setLoaded(true);
    }
  }, [finalSrc, stage]);

  const handleLoad = useCallback(() => setLoaded(true), []);

  const handleError = useCallback(() => {
    setStage((prev) => (prev === 'direct' ? 'proxy' : 'failed'));
  }, []);

  return (
    <div className={`relative w-full h-full ${wrapperClassName}`.trim()}>
      {!loaded && stage !== 'failed' && src && (
        <ImagePlaceholder
          aspectRatio={placeholderAspect}
          className='absolute inset-0'
        />
      )}

      {!src || stage === 'failed' ? (
        <div className='absolute inset-0 flex items-center justify-center bg-gray-200/80 text-gray-400 dark:bg-gray-800 dark:text-gray-500'>
          <ImageOff size={20} aria-hidden='true' />
        </div>
      ) : (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          ref={imgRef}
          src={finalSrc}
          alt={alt}
          className={`absolute inset-0 w-full h-full ${className}`.trim()}
          loading={eager ? 'eager' : 'lazy'}
          decoding='async'
          referrerPolicy='no-referrer'
          draggable={false}
          onLoad={handleLoad}
          onError={handleError}
        />
      )}
    </div>
  );
}
