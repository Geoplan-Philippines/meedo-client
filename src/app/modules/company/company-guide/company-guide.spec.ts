import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { of, throwError } from 'rxjs';
import { vi } from 'vitest';

import { AuthService } from '../../../core/auth/auth.service';
import { OnboardingGuideResponse, OrgChartDepartment } from '../models/onboarding.model';
import { OnboardingService } from '../services/onboarding.service';
import { CompanyGuide } from './company-guide';

function buildMockGuide(overrides?: Partial<OnboardingGuideResponse>): OnboardingGuideResponse {
  const sysDevTeam: OrgChartDepartment = {
    id: 'team-sysdev',
    name: 'System Developers',
    parentTeamId: 'team-it',
    description: 'Internal software and enterprise platforms.',
    welcomeMessage: 'Welcome to System Developers! Ping the lead for repo access.',
    sortOrder: 2,
    memberCount: 2,
    leads: [
      {
        memberId: 'm-lead',
        userId: 'u-lead',
        name: 'Elena Reyes',
        email: 'elena@geoplan.test',
        image: null,
        role: 'admin',
        jobTitle: 'Lead Systems Engineer',
        bio: 'Leads architecture and platform reliability.',
        isLead: true,
      },
    ],
    members: [
      {
        memberId: 'm-lead',
        userId: 'u-lead',
        name: 'Elena Reyes',
        email: 'elena@geoplan.test',
        image: null,
        role: 'admin',
        jobTitle: 'Lead Systems Engineer',
        bio: 'Leads architecture and platform reliability.',
        isLead: true,
      },
      {
        memberId: 'm-me',
        userId: 'u-me',
        name: 'Alex Santos',
        email: 'alex@geoplan.test',
        image: null,
        role: 'member',
        jobTitle: 'Frontend Engineer',
        bio: 'Initial bio',
        isLead: false,
      },
    ],
    children: [],
  };

  const technicalTeam: OrgChartDepartment = {
    id: 'team-tech',
    name: 'Technical',
    parentTeamId: 'team-it',
    description: 'Field deployment and infrastructure support.',
    welcomeMessage: null,
    sortOrder: 1,
    memberCount: 1,
    leads: [],
    members: [
      {
        memberId: 'm-tech',
        userId: 'u-tech',
        name: 'Marco Cruz',
        email: 'marco@geoplan.test',
        image: null,
        role: 'member',
        jobTitle: 'Field Technician',
        bio: 'On-site installations.',
        isLead: false,
      },
    ],
    children: [],
  };

  const itOps: OrgChartDepartment = {
    id: 'team-it',
    name: 'IT & Operations',
    parentTeamId: 'team-ceo',
    description: 'Engineering and operational delivery.',
    welcomeMessage: null,
    sortOrder: 6,
    memberCount: 3,
    leads: [],
    members: [],
    children: [technicalTeam, sysDevTeam],
  };

  const ceoDept: OrgChartDepartment = {
    id: 'team-ceo',
    name: 'President/CEO',
    parentTeamId: null,
    description: 'Executive leadership.',
    welcomeMessage: 'Building dependable enterprise solutions together.',
    sortOrder: 0,
    memberCount: 1,
    leads: [
      {
        memberId: 'm-ceo',
        userId: 'u-ceo',
        name: 'Roberto Tan',
        email: 'ceo@geoplan.test',
        image: null,
        role: 'owner',
        jobTitle: 'President & CEO',
        bio: null,
        isLead: true,
      },
    ],
    members: [],
    children: [itOps],
  };

  return {
    organization: {
      id: 'org-1',
      name: 'Geoplan Inc.',
      logo: null,
    },
    content: {
      isEnabled: true,
      welcomeHeadline: 'Welcome to Geoplan Inc.',
      welcomeSubheadline: 'Everything you need for a confident start.',
      ceoMessage: 'Glad to have you on board with us.',
      ceoName: 'Roberto Tan',
      ceoTitle: 'President & CEO',
      companyStory: 'Integrated AV, Technical, and Software delivery.',
      mission: 'Deliver dependable engineered solutions.',
      vision: 'Be the most trusted enterprise technology partner.',
      coreValues: [
        {
          id: 'v1',
          title: 'Ownership & Accountability',
          description: 'Follow through on every commitment.',
          icon: 'pi-verified',
        },
      ],
      rules: [
        {
          id: 'r1',
          title: 'Work Hours & Timekeeping',
          category: 'Attendance',
          summary: 'Clock in and out daily.',
          points: ['Use biometrics or Meedo Attendance.'],
          icon: 'pi-clock',
        },
      ],
      benefits: [
        {
          id: 'b1',
          title: 'HMO & Healthcare Coverage',
          category: 'Health & Wellness',
          description: 'Comprehensive medical protection.',
          highlights: ['Annual physical exam'],
          icon: 'pi-heart-fill',
        },
      ],
      walkthroughSteps: [
        {
          id: 'w1',
          title: 'Track Your Daily Attendance',
          route: '/timekeeping/attendance',
          summary: 'Clock in/out daily.',
          steps: ['Open Timekeeping -> Attendance.'],
          icon: 'pi-clock',
        },
      ],
      acknowledgmentText: 'I have read and understood the company guide.',
    },
    me: {
      memberId: 'm-me',
      userId: 'u-me',
      name: 'Alex Santos',
      email: 'alex@geoplan.test',
      image: null,
      role: 'member',
      jobTitle: 'Frontend Engineer',
      bio: 'Initial bio',
      onboardingRequired: true,
      onboardingCompletedAt: null,
      onboardingDismissedAt: null,
      shouldShowPrompt: true,
      teamIds: ['team-sysdev'],
    },
    orgChart: [ceoDept],
    myTeams: [sysDevTeam],
    attendanceSummary: {
      policy: {
        timezone: 'Asia/Manila',
        standardHoursPerDay: 8,
        standardHoursPerWeek: 40,
        graceMinutes: 15,
        lunchMinutes: 60,
        lunchIsPaid: false,
        overtimeAfterHoursPerDay: 8,
        overtimeMultiplier: 1.25,
        restDayMultiplier: 1.3,
        nightDifferentialMultiplier: 1.1,
        nightDifferentialStart: '22:00',
        nightDifferentialEnd: '06:00',
      },
      schedule: {
        name: 'Standard Mon–Fri',
        source: 'team',
        days: [
          {
            dayOfWeek: 'MONDAY',
            isWorkingDay: true,
            expectedSource: 'OFFICE',
            trackLateness: true,
            shift: {
              name: 'Day Shift',
              startTime: '08:00',
              endTime: '17:00',
              breakMinutes: 60,
              isFlexible: false,
            },
          },
          {
            dayOfWeek: 'SUNDAY',
            isWorkingDay: false,
            expectedSource: null,
            trackLateness: false,
            shift: null,
          },
        ],
      },
      upcomingHolidays: [
        {
          id: 'h1',
          name: 'Independence Day',
          date: '2026-06-12',
          type: 'REGULAR',
        },
      ],
    },
    ...overrides,
  };
}

describe('CompanyGuide', () => {
  const onboardingService = {
    getGuide: vi.fn(),
    updateMyBio: vi.fn(),
    uploadMyPhoto: vi.fn(),
  };

  let fixture: ComponentFixture<CompanyGuide>;
  let component: CompanyGuide;

  beforeEach(async () => {
    vi.clearAllMocks();
    onboardingService.getGuide.mockReturnValue(of(buildMockGuide()));
    onboardingService.updateMyBio.mockReturnValue(of({ bio: 'Updated frontend bio' }));
    onboardingService.uploadMyPhoto.mockReturnValue(
      of({ image: 'https://res.cloudinary.com/demo/me.jpg' }),
    );

    await TestBed.configureTestingModule({
      imports: [CompanyGuide],
      providers: [
        provideRouter([]),
        { provide: OnboardingService, useValue: onboardingService },
        { provide: AuthService, useValue: { updateCurrentUserImage: vi.fn() } },
      ],
    }).compileComponents();
  });

  const render = async () => {
    fixture = TestBed.createComponent(CompanyGuide);
    component = fixture.componentInstance;
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
  };

  it('loads the guide and renders the Org Chart tab by default with Your Team highlight', async () => {
    await render();

    expect(onboardingService.getGuide).toHaveBeenCalledTimes(1);
    expect(component.activeTab()).toBe('org-chart');
    const text = fixture.nativeElement.textContent;
    expect(text).toContain('Company Guide');
    expect(text).toContain('President/CEO');
    expect(text).toContain('IT & Operations');
    expect(text).toContain('System Developers');
    expect(text).toContain('Your Team');
    expect(text).toContain('Start Presentation');
  });

  it('supports interactive org chart search, person selection, and sub-team breadcrumbs', async () => {
    await render();

    const searchInput = fixture.nativeElement.querySelector(
      'input[type="search"]',
    ) as HTMLInputElement;
    expect(searchInput).toBeTruthy();

    searchInput.value = 'Elena';
    searchInput.dispatchEvent(new Event('input'));
    fixture.detectChanges();

    expect(fixture.nativeElement.textContent).toContain('Matching people (1)');

    const personBtn = fixture.nativeElement.querySelector(
      '.org-person-chip',
    ) as HTMLButtonElement;
    expect(personBtn).toBeTruthy();
    personBtn.click();
    fixture.detectChanges();

    const detailPanel = fixture.nativeElement.querySelector('.org-detail-panel') as HTMLElement;
    expect(detailPanel.textContent).toContain('System Developers');
    expect(detailPanel.textContent).toContain('IT & Operations');
    expect(detailPanel.textContent).toContain('Elena Reyes');
    expect(detailPanel.textContent).toContain('Department Head');
    expect(detailPanel.textContent).toContain('Welcome to System Developers!');
  });

  it('switches across tabs and displays Overview, Rules & Schedule, Benefits, and Meedo Guide', async () => {
    await render();

    component.setTab('overview');
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('Welcome to Geoplan Inc.');
    expect(fixture.nativeElement.textContent).toContain('Ownership & Accountability');

    component.setTab('rules-schedule');
    fixture.detectChanges();
    const rulesText = fixture.nativeElement.textContent;
    expect(rulesText).toContain('Standard Mon–Fri');
    expect(rulesText).toContain('Team schedule');
    expect(rulesText).toContain('08:00 – 17:00');
    expect(rulesText).toContain('15 min');
    expect(rulesText).toContain('Independence Day');
    expect(rulesText).toContain('Work Hours & Timekeeping');

    component.setTab('benefits');
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('HMO & Healthcare Coverage');

    component.setTab('meedo-guide');
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('Track Your Daily Attendance');
    expect(fixture.nativeElement.textContent).toContain('Open Attendance');
  });

  it('renders the My Team profile summary with a link to Settings -> My profile', async () => {
    await render();

    component.setTab('my-team');
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('app-avatar.avatar-64').textContent.trim()).toBe('AS');
    expect(fixture.nativeElement.textContent).toContain('Elena Reyes');
    expect(fixture.nativeElement.textContent).toContain('Department Head');
    expect(fixture.nativeElement.textContent).toContain('Initial bio');

    const editLink = fixture.nativeElement.querySelector('a[href="/settings/profile"]');
    expect(editLink).toBeTruthy();
  });

  it('shows Replay Presentation when orientation is already completed and navigates to /company/onboarding', async () => {
    const completedGuide = buildMockGuide();
    completedGuide.me.onboardingCompletedAt = '2026-05-01T08:00:00Z';
    onboardingService.getGuide.mockReturnValue(of(completedGuide));

    const router = TestBed.inject(Router);
    const navSpy = vi.spyOn(router, 'navigateByUrl').mockResolvedValue(true);

    await render();

    expect(component.presentationActionLabel()).toBe('Replay Presentation');
    component.openPresentation();
    expect(navSpy).toHaveBeenCalledWith('/company/onboarding');
  });

  it('renders an error state and retries loading when requested', async () => {
    onboardingService.getGuide.mockReturnValueOnce(
      throwError(() => ({ error: { message: 'Guide service unavailable' } })),
    );
    await render();

    expect(fixture.nativeElement.textContent).toContain('Guide service unavailable');

    onboardingService.getGuide.mockReturnValueOnce(of(buildMockGuide()));
    component.loadGuide();
    await fixture.whenStable();
    fixture.detectChanges();

    expect(component.error()).toBeNull();
    expect(fixture.nativeElement.textContent).toContain('President/CEO');
  });
});
