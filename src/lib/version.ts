export const CURRENT_VERSION = '20250804231933';

export enum UpdateStatus {
  HAS_UPDATE = 'has_update',
  NO_UPDATE = 'no_update',
  FETCH_FAILED = 'fetch_failed',
}

export function compareVersions(remoteVersion: string): UpdateStatus {
  const version = remoteVersion.trim();
  if (!/^\d{14}$/.test(version)) return UpdateStatus.FETCH_FAILED;
  return version > CURRENT_VERSION
    ? UpdateStatus.HAS_UPDATE
    : UpdateStatus.NO_UPDATE;
}

// Version checks are optional for independently maintained deployments.
export async function checkForUpdates(): Promise<UpdateStatus> {
  const url = process.env.NEXT_PUBLIC_VERSION_CHECK_URL;
  if (!url) return UpdateStatus.FETCH_FAILED;
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 5000);
  try {
    const response = await fetch(url, { signal: controller.signal });
    if (!response.ok) return UpdateStatus.FETCH_FAILED;
    return compareVersions(await response.text());
  } catch {
    return UpdateStatus.FETCH_FAILED;
  } finally {
    clearTimeout(timeout);
  }
}
