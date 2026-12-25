import { compareVersions, CURRENT_VERSION, UpdateStatus } from '@/lib/version';

describe('version comparison', () => {
  it('recognizes the current version', () => {
    expect(compareVersions(CURRENT_VERSION)).toBe(UpdateStatus.NO_UPDATE);
  });

  it('recognizes a newer version', () => {
    expect(compareVersions('99991231235959')).toBe(UpdateStatus.HAS_UPDATE);
  });

  it('rejects invalid version responses', () => {
    expect(compareVersions('<html>Not found</html>')).toBe(
      UpdateStatus.FETCH_FAILED
    );
  });
});
