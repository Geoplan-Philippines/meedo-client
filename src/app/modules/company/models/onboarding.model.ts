export interface OnboardingCoreValue {
  id: string;
  title: string;
  description: string;
  icon: string;
}

export interface OnboardingRuleItem {
  id: string;
  title: string;
  category: string;
  summary: string;
  points: string[];
  icon: string;
}

export interface OnboardingBenefitItem {
  id: string;
  title: string;
  category: string;
  description: string;
  highlights: string[];
  icon: string;
}

export interface OnboardingWalkthroughStep {
  id: string;
  title: string;
  route: string;
  summary: string;
  steps: string[];
  icon: string;
}

export interface OnboardingContent {
  isEnabled: boolean;
  welcomeHeadline: string;
  welcomeSubheadline: string;
  ceoMessage: string;
  ceoName: string;
  ceoTitle: string;
  companyStory: string;
  mission: string;
  vision: string;
  coreValues: OnboardingCoreValue[];
  rules: OnboardingRuleItem[];
  benefits: OnboardingBenefitItem[];
  walkthroughSteps: OnboardingWalkthroughStep[];
  acknowledgmentText: string;
}

export interface OrgChartPerson {
  memberId: string;
  userId: string;
  name: string;
  email: string;
  image: string | null;
  role: string;
  jobTitle: string | null;
  bio: string | null;
  isLead: boolean;
}

export interface OrgChartDepartment {
  id: string;
  name: string;
  parentTeamId: string | null;
  description: string | null;
  welcomeMessage: string | null;
  sortOrder: number;
  memberCount: number;
  leads: OrgChartPerson[];
  members: OrgChartPerson[];
  children: OrgChartDepartment[];
}

export interface OnboardingAttendancePolicySummary {
  timezone: string;
  standardHoursPerDay: number;
  standardHoursPerWeek: number;
  graceMinutes: number;
  lunchMinutes: number;
  lunchIsPaid: boolean;
  overtimeAfterHoursPerDay: number;
  overtimeMultiplier: number;
  restDayMultiplier: number;
  nightDifferentialMultiplier: number;
  nightDifferentialStart: string;
  nightDifferentialEnd: string;
}

export interface OnboardingScheduleDaySummary {
  dayOfWeek: string;
  isWorkingDay: boolean;
  expectedSource: string | null;
  trackLateness: boolean;
  shift: {
    name: string;
    startTime: string;
    endTime: string;
    breakMinutes: number;
    isFlexible: boolean;
  } | null;
}

export interface OnboardingScheduleSummary {
  name: string;
  source: 'employee' | 'team' | 'organization_default';
  days: OnboardingScheduleDaySummary[];
}

export interface OnboardingHolidaySummary {
  id: string;
  name: string;
  date: string;
  type: string;
}

export interface OnboardingAttendanceSummary {
  policy: OnboardingAttendancePolicySummary | null;
  schedule: OnboardingScheduleSummary | null;
  upcomingHolidays: OnboardingHolidaySummary[];
}

export interface OnboardingMemberProfile {
  memberId: string;
  userId: string;
  name: string;
  email: string;
  image: string | null;
  role: string;
  jobTitle: string | null;
  bio: string | null;
  onboardingRequired: boolean;
  onboardingCompletedAt: string | null;
  onboardingDismissedAt: string | null;
  shouldShowPrompt: boolean;
  teamIds: string[];
}

export interface OnboardingGuideResponse {
  organization: {
    id: string;
    name: string;
    logo: string | null;
  };
  content: OnboardingContent;
  me: OnboardingMemberProfile;
  orgChart: OrgChartDepartment[];
  myTeams: OrgChartDepartment[];
  attendanceSummary: OnboardingAttendanceSummary;
}

export interface OnboardingStatusResponse {
  isEnabled: boolean;
  onboardingRequired: boolean;
  onboardingCompletedAt: string | null;
  onboardingDismissedAt: string | null;
  shouldShowBanner: boolean;
  shouldAutoLaunch: boolean;
}
