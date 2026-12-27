import { useState } from 'react';

import { useImageRoute } from '@/lib/douban-proxy.client';

export default function RoutedImage({
  src,
  alt,
  className,
}: {
  src: string;
  alt: string;
  className: string;
}) {
  const route = useImageRoute(src);
  const [failed, setFailed] = useState('');
  const url = route.retry && failed === route.src ? route.retry : route.src;
  if (!url) return null;
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      key={url}
      src={url}
      alt={alt}
      className={className}
      referrerPolicy='no-referrer'
      onError={(event) => {
        if (route.retry && url !== route.retry) setFailed(url);
        else event.currentTarget.style.display = 'none';
      }}
    />
  );
}
