/**
 * 仅允许跳转到站内路径，防止开放重定向
 * 拒绝：空值、非 / 开头、//host、/\host、反斜杠、包含协议头的地址
 */
export function getSafeRedirect(raw: string | null | undefined): string {
  if (!raw) return '/';
  if (!raw.startsWith('/')) return '/';
  if (raw.startsWith('//') || raw.startsWith('/\\')) return '/';
  if (raw.includes('\\')) return '/';
  return raw;
}
