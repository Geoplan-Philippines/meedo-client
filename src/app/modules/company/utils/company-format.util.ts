import {
  OnboardingScheduleDaySummary,
  OnboardingScheduleSummary,
  OrgChartDepartment,
  OrgChartPerson,
} from '../models/onboarding.model';

export interface FlattenedOrgDepartment {
  department: OrgChartDepartment;
  breadcrumb: Array<{ id: string; name: string }>;
  depth: number;
  parentId: string | null;
}

const DAY_META: Record<string, { order: number; short: string; full: string }> = {
  MONDAY: { order: 0, short: 'Mon', full: 'Monday' },
  MON: { order: 0, short: 'Mon', full: 'Monday' },
  TUESDAY: { order: 1, short: 'Tue', full: 'Tuesday' },
  TUE: { order: 1, short: 'Tue', full: 'Tuesday' },
  WEDNESDAY: { order: 2, short: 'Wed', full: 'Wednesday' },
  WED: { order: 2, short: 'Wed', full: 'Wednesday' },
  THURSDAY: { order: 3, short: 'Thu', full: 'Thursday' },
  THU: { order: 3, short: 'Thu', full: 'Thursday' },
  FRIDAY: { order: 4, short: 'Fri', full: 'Friday' },
  FRI: { order: 4, short: 'Fri', full: 'Friday' },
  SATURDAY: { order: 5, short: 'Sat', full: 'Saturday' },
  SAT: { order: 5, short: 'Sat', full: 'Saturday' },
  SUNDAY: { order: 6, short: 'Sun', full: 'Sunday' },
  SUN: { order: 6, short: 'Sun', full: 'Sunday' },
};

export function getInitials(name: string | null | undefined): string {
  const safe = (name ?? '').trim();
  if (!safe) return '?';
  const parts = safe.split(/\s+/).filter(Boolean);
  if (parts.length === 1) {
    return parts[0].slice(0, 2).toUpperCase();
  }
  return `${parts[0][0] ?? ''}${parts[parts.length - 1][0] ?? ''}`.toUpperCase();
}

export function normalizePrimeIcon(icon: string | null | undefined, fallback = 'pi-circle'): string {
  const trimmed = (icon ?? '').trim();
  if (!trimmed) return `pi ${fallback}`;
  if (trimmed.startsWith('pi ')) return trimmed;
  if (trimmed.startsWith('pi-')) return `pi ${trimmed}`;
  return `pi pi-${trimmed}`;
}

export function sortScheduleDays(days: OnboardingScheduleDaySummary[]): OnboardingScheduleDaySummary[] {
  return [...days].sort((a, b) => {
    const orderA = DAY_META[a.dayOfWeek.toUpperCase()]?.order ?? 99;
    const orderB = DAY_META[b.dayOfWeek.toUpperCase()]?.order ?? 99;
    return orderA - orderB;
  });
}

export function formatDayShort(dayOfWeek: string): string {
  return DAY_META[dayOfWeek.toUpperCase()]?.short ?? dayOfWeek.slice(0, 3);
}

export function formatDayFull(dayOfWeek: string): string {
  return DAY_META[dayOfWeek.toUpperCase()]?.full ?? dayOfWeek;
}

export function formatShiftTime(time: string | null | undefined): string {
  if (!time) return '—';
  const parts = time.trim().split(':');
  if (parts.length >= 2) {
    return `${parts[0].padStart(2, '0')}:${parts[1].padStart(2, '0')}`;
  }
  return time;
}

export function formatScheduleSource(source: OnboardingScheduleSummary['source']): string {
  switch (source) {
    case 'employee':
      return 'Personal schedule';
    case 'team':
      return 'Team schedule';
    case 'organization_default':
      return 'Organization default';
  }
}

export function formatExpectedSource(expectedSource: string | null | undefined): string {
  switch ((expectedSource ?? '').toUpperCase()) {
    case 'OFFICE':
      return 'Office';
    case 'WFH':
      return 'WFH';
    case 'FIELD':
      return 'Field';
    case 'BIOMETRIC':
      return 'Biometric';
    default:
      return 'Flexible';
  }
}

export function expectedSourceBadgeClass(expectedSource: string | null | undefined): string {
  switch ((expectedSource ?? '').toUpperCase()) {
    case 'OFFICE':
      return 'bg-muted-success text-muted-success-foreground';
    case 'WFH':
      return 'bg-muted-warning text-muted-warning-foreground';
    case 'FIELD':
      return 'bg-muted-info text-muted-info-foreground';
    case 'BIOMETRIC':
      return 'bg-secondary text-secondary-foreground';
    default:
      return 'bg-badge-neutral text-badge-neutral-foreground';
  }
}

export function formatHolidayType(type: string | null | undefined): string {
  switch ((type ?? '').toUpperCase()) {
    case 'REGULAR':
      return 'Regular';
    case 'SPECIAL_NON_WORKING':
      return 'Special non-working';
    case 'SPECIAL_WORKING':
      return 'Special working';
    default: {
      const cleaned = (type ?? '').replace(/_/g, ' ').trim().toLowerCase();
      return cleaned ? cleaned.charAt(0).toUpperCase() + cleaned.slice(1) : 'Holiday';
    }
  }
}

export function nonLeadMembersOf(department: OrgChartDepartment): OrgChartPerson[] {
  const leadIds = new Set(department.leads.map((lead) => lead.memberId));
  return department.members.filter((member) => !leadIds.has(member.memberId));
}

export function flattenOrgDepartments(
  departments: OrgChartDepartment[],
  parentBreadcrumb: Array<{ id: string; name: string }> = [],
  depth = 0,
  parentId: string | null = null,
): FlattenedOrgDepartment[] {
  const result: FlattenedOrgDepartment[] = [];
  for (const dept of departments) {
    const breadcrumb = [...parentBreadcrumb, { id: dept.id, name: dept.name }];
    result.push({ department: dept, breadcrumb, depth, parentId });
    if (dept.children.length > 0) {
      result.push(...flattenOrgDepartments(dept.children, breadcrumb, depth + 1, dept.id));
    }
  }
  return result;
}

export function updateMemberBioInDepartments(
  departments: OrgChartDepartment[],
  memberId: string,
  bio: string | null,
): OrgChartDepartment[] {
  const updatePerson = (person: OrgChartPerson): OrgChartPerson =>
    person.memberId === memberId ? { ...person, bio } : person;

  return departments.map((dept) => ({
    ...dept,
    leads: dept.leads.map(updatePerson),
    members: dept.members.map(updatePerson),
    children: updateMemberBioInDepartments(dept.children, memberId, bio),
  }));
}

export function updateMemberImageInDepartments(
  departments: OrgChartDepartment[],
  memberId: string,
  image: string | null,
): OrgChartDepartment[] {
  const updatePerson = (person: OrgChartPerson): OrgChartPerson =>
    person.memberId === memberId ? { ...person, image } : person;

  return departments.map((dept) => ({
    ...dept,
    leads: dept.leads.map(updatePerson),
    members: dept.members.map(updatePerson),
    children: updateMemberImageInDepartments(dept.children, memberId, image),
  }));
}
