/* eslint-disable no-console */

'use client';

const CURRENT_VERSION = '20261226224853';

// 版本检查结果枚举
export enum UpdateStatus {
  HAS_UPDATE = 'has_update', // 有新版本
  NO_UPDATE = 'no_update', // 无新版本
  FETCH_FAILED = 'fetch_failed', // 获取失败
}

// 远程版本检查URL配置（仅官方源，不再经过第三方镜像）
const VERSION_CHECK_URL =
  'https://raw.githubusercontent.com/senshinya/MoonTV/main/VERSION.txt';

// 版本检查结果本地缓存 24 小时，避免每次进入页面都发起外部请求
const VERSION_CACHE_KEY = 'moontv_version_check_v1';
const VERSION_CACHE_TTL = 24 * 60 * 60 * 1000;

/**
 * 检查是否有新版本可用
 * @returns Promise<UpdateStatus> - 返回版本检查状态
 */
export async function checkForUpdates(): Promise<UpdateStatus> {
  try {
    if (typeof window !== 'undefined') {
      try {
        const raw = window.localStorage.getItem(VERSION_CACHE_KEY);
        if (raw) {
          const cached = JSON.parse(raw) as {
            ts: number;
            status: UpdateStatus;
          };
          if (cached && Date.now() - cached.ts < VERSION_CACHE_TTL) {
            return cached.status;
          }
        }
      } catch {
        /* ignore cache errors */
      }
    }

    let status: UpdateStatus = UpdateStatus.FETCH_FAILED;
    const version = await fetchVersionFromUrl(VERSION_CHECK_URL);
    if (version) {
      status = compareVersions(version);
    }

    if (typeof window !== 'undefined' && status !== UpdateStatus.FETCH_FAILED) {
      try {
        window.localStorage.setItem(
          VERSION_CACHE_KEY,
          JSON.stringify({ ts: Date.now(), status })
        );
      } catch {
        /* ignore cache errors */
      }
    }

    return status;
  } catch (error) {
    console.error('版本检查失败:', error);
    return UpdateStatus.FETCH_FAILED;
  }
}

/**
 * 从指定URL获取版本信息
 * @param url - 版本信息URL
 * @returns Promise<string | null> - 版本字符串或null
 */
async function fetchVersionFromUrl(url: string): Promise<string | null> {
  try {
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 5000); // 5秒超时

    const response = await fetch(url, {
      method: 'GET',
      signal: controller.signal,
      headers: {
        'Content-Type': 'text/plain',
      },
    });

    clearTimeout(timeoutId);

    if (!response.ok) {
      throw new Error(`HTTP error! status: ${response.status}`);
    }

    const version = await response.text();
    return version.trim();
  } catch (error) {
    console.warn(`从 ${url} 获取版本信息失败:`, error);
    return null;
  }
}

/**
 * 比较版本号
 * @param remoteVersion - 远程版本号
 * @returns UpdateStatus - 返回版本比较结果
 */
function compareVersions(remoteVersion: string): UpdateStatus {
  try {
    // 将版本号转换为数字进行比较
    const current = parseInt(CURRENT_VERSION, 10);
    const remote = parseInt(remoteVersion, 10);

    return remote > current ? UpdateStatus.HAS_UPDATE : UpdateStatus.NO_UPDATE;
  } catch (error) {
    console.error('版本比较失败:', error);
    return UpdateStatus.FETCH_FAILED;
  }
}

// 导出当前版本号供其他地方使用
export { CURRENT_VERSION };
