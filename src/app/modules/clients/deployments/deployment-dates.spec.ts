import { deploymentStatus, formatDateRange } from './deployment-dates';

describe('deployment dates', () => {
  const dates = { isArchived: false, startDate: '2026-06-01', endDate: '2026-06-30' };

  it.each([
    ['2026-05-31', 'UPCOMING'],
    ['2026-06-01', 'ACTIVE'],
    ['2026-06-30', 'ACTIVE'],
    ['2026-07-01', 'ENDED'],
  ])('reads a deployment on %s as %s', (today, status) => {
    expect(deploymentStatus(dates, today)).toBe(status);
  });

  it('reads an archived deployment as archived, whatever the dates', () => {
    expect(deploymentStatus({ ...dates, isArchived: true }, '2026-06-15')).toBe('ARCHIVED');
  });

  it('formats calendar dates without shifting them across time zones', () => {
    expect(formatDateRange('2026-06-01', '2026-06-30')).toBe('Jun 1, 2026 – Jun 30, 2026');
  });
});
