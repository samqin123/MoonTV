/**
 * 图片降级代理前缀：直连失败时由 SmartImage 自动切换到该同源代理。
 * 可在 config.json 的 site_config.image_proxy 或环境变量 NEXT_PUBLIC_IMAGE_PROXY 中覆盖。
 */
export const DEFAULT_IMAGE_PROXY_PREFIX = '/api/image-proxy?url=';

/** 登录态 / 认证 Cookie 名称 */
export const AUTH_COOKIE_NAME = 'auth';
/** 仅用于前端展示的轻量用户信息 Cookie（不含签名，非敏感） */
export const AUTH_META_COOKIE_NAME = 'auth_meta';
