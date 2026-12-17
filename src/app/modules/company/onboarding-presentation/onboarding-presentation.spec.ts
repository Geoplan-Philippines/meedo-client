import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { of } from 'rxjs';
import { vi } from 'vitest';

import { AuthService } from '../../../core/auth/auth.service';
import { OnboardingGuideResponse } from '../models/onboarding.model';
import { OnboardingService } from '../services/onboarding.service';
import { OnboardingPresentation } from './onboarding-presentation';

function buildPresentationGuide(
  overrides?: Partial<OnboardingGuideResponse>,
): OnboardingGuideResponse {
  return {
    organization: {
      id: 'org-1',
      name: 'Geoplan Inc.',
      logo: null,
    },
    content: {
      isEnabled: true,
      welcomeHeadline: 'Welcome to Geoplan Inc.',
      welcomeSubheadline: 'Meet leadership, review policies, and explore your benefits.',
      ceoMessage: 'We are thrilled to welcome you aboard.',
      ceoName: 'Office of the President',
      ceoTitle: 'President & Chief Executive Officer',
      companyStory: 'Bringing AV, Technical, and Software together.',
      mission: 'Deliver dependable solutions.',
      vision: 'Be the most trusted partner in technology delivery.',
      coreValues: [
        {
          id: 'v1',
          title: 'Craft & Reliability',
          description: 'Quality shows up in the details.',
          icon: 'pi-wrench',
        },
      ],
      rules: [
        {
          id: 'r1',
          title: 'Workplace Conduct & Security',
          category: 'Conduct',
          summary: 'Protect client trust and equipment.',
          points: ['Keep credentials confidential.'],
          icon: 'pi-shield',
        },
      ],
      benefits: [
        {
          id: 'b1',
          title: 'Paid Leave Credits',
          category: 'Time Off',
          description: 'Annual vacation and sick leaves.',
          highlights: ['Vacation Leave', 'Sick Leave'],
          icon: 'pi-sun',
        },
      ],
      walkthroughSteps: [
        {
          id: 'w1',
          title: 'Log Weekly Timesheets',
          route: '/timekeeping/timesheet',
          summary: 'Record hours on projects and tickets.',
          steps: ['Navigate to Timekeeping -> Timesheet.'],
          icon: 'pi-calendar',
        },
      ],
      acknowledgmentText:
        'I have read and understood the company organization, rules, and benefits.',
    },
    me: {
      memberId: 'm-me',
      userId: 'u-me',
      name: 'Jamie Rivera',
      email: 'jamie@geoplan.test',
      image: null,
      role: 'member',
      jobTitle: 'System Developer',
      bio: null,
      onboardingRequired: true,
      onboardingCompletedAt: null,
      onboardingDismissedAt: null,
      shouldShowPrompt: true,
      teamIds: ['team-dev'],
    },
    orgChart: [
      {
        id: 'team-ceo',
        name: 'President/CEO',
        parentTeamId: null,
        description: 'Executive office.',
        welcomeMessage: null,
        sortOrder: 0,
        memberCount: 1,
        leads: [
          {
            memberId: 'm-ceo',
            userId: 'u-ceo',
            name: 'Geoplan Admin',
            email: 'admin@geoplan.test',
            image: null,
            role: 'owner',
            jobTitle: 'President & CEO',
            bio: 'Leading the org.',
            isLead: true,
          },
        ],
        members: [],
        children: [
          {
            id: 'team-dev',
            name: 'System Developers',
            parentTeamId: 'team-ceo',
            description: 'Core engineering team.',
            welcomeMessage: 'Ask us anything in standup.',
            sortOrder: 1,
            memberCount: 2,
            leads: [
              {
                memberId: 'm-head',
                userId: 'u-head',
                name: 'Dana Lim',
                email: 'dana@geoplan.test',
                image: null,
                role: 'admin',
                jobTitle: 'Engineering Manager',
                bio: 'Oversees engineering.',
                isLead: true,
              },
            ],
            members: [
              {
                memberId: 'm-me',
                userId: 'u-me',
                name: 'Jamie Rivera',
                email: 'jamie@geoplan.test',
                image: null,
                role: 'member',
                jobTitle: 'System Developer',
                bio: null,
                isLead: false,
              },
            ],
            children: [],
          },
        ],
      },
    ],
    myTeams: [
      {
        id: 'team-dev',
        name: 'System Developers',
        parentTeamId: 'team-ceo',
        description: 'Core engineering team.',
        welcomeMessage: 'Ask us anything in standup.',
        sortOrder: 1,
        memberCount: 2,
        leads: [
          {
            memberId: 'm-head',
            userId: 'u-head',
            name: 'Dana Lim',
            email: 'dana@geoplan.test',
            image: null,
            role: 'admin',
            jobTitle: 'Engineering Manager',
            bio: 'Oversees engineering.',
            isLead: true,
          },
        ],
        members: [
          {
            memberId: 'm-me',
            userId: 'u-me',
            name: 'Jamie Rivera',
            email: 'jamie@geoplan.test',
            image: null,
            role: 'member',
            jobTitle: 'System Developer',
            bio: null,
            isLead: false,
          },
        ],
        children: [],
      },
    ],
    attendanceSummary: {
      policy: {
        timezone: 'Asia/Manila',
        standardHoursPerDay: 8,
        standardHoursPerWeek: 40,
        graceMinutes: 10,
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
        name: 'Regular Shift',
        source: 'organization_default',
        days: [
          {
            dayOfWeek: 'MONDAY',
            isWorkingDay: true,
            expectedSource: 'OFFICE',
            trackLateness: true,
            shift: {
              name: 'Morning',
              startTime: '08:00',
              endTime: '17:00',
              breakMinutes: 60,
              isFlexible: false,
            },
          },
        ],
      },
      upcomingHolidays: [],
    },
    ...overrides,
  };
}

describe('OnboardingPresentation', () => {
  const onboardingService = {
    getGuide: vi.fn(),
    updateMyBio: vi.fn(),
    uploadMyPhoto: vi.fn(),
    complete: vi.fn(),
    dismiss: vi.fn(),
  };

  let fixture: ComponentFixture<OnboardingPresentation>;
  let component: OnboardingPresentation;

  beforeEach(async () => {
    vi.clearAllMocks();
    onboardingService.getGuide.mockReturnValue(of(buildPresentationGuide()));
    onboardingService.updateMyBio.mockReturnValue(of({ bio: 'Hello team!' }));
    onboardingService.uploadMyPhoto.mockReturnValue(
      of({ image: 'https://res.cloudinary.com/demo/jamie.jpg' }),
    );
    onboardingService.complete.mockReturnValue(
      of({
        isEnabled: true,
        onboardingRequired: true,
        onboardingCompletedAt: '2026-06-01T09:00:00Z',
        onboardingDismissedAt: null,
        shouldShowBanner: false,
        shouldAutoLaunch: false,
        bio: 'Hello team!',
      }),
    );
    onboardingService.dismiss.mockReturnValue(
      of({
        isEnabled: true,
        onboardingRequired: true,
        onboardingCompletedAt: null,
        onboardingDismissedAt: '2026-06-01T09:00:00Z',
        shouldShowBanner: true,
        shouldAutoLaunch: false,
      }),
    );

    await TestBed.configureTestingModule({
      imports: [OnboardingPresentation],
      providers: [
        provideRouter([]),
        { provide: OnboardingService, useValue: onboardingService },
        { provide: AuthService, useValue: { updateCurrentUserImage: vi.fn() } },
      ],
    }).compileComponents();
  });

  const render = async () => {
    fixture = TestBed.createComponent(OnboardingPresentation);
    component = fixture.componentInstance;
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
  };

  it('presents one focused slide at a time from title through leadership and org camera tour', async () => {
    await render();

    // Slide 0: Title card only
    expect(component.activeSlide()?.kind).toBe('title');
    expect(fixture.nativeElement.textContent).toContain('Welcome to Geoplan Inc.');

    // Slide 1: Leadership note with CEO portrait + triggers concentric sonar wave + zoom transition
    component.nextSlide();
    fixture.detectChanges();
    expect(component.activeSlide()?.kind).toBe('leadership');
    expect(component.sonarActive()).toBe(true);
    expect(fixture.nativeElement.textContent).toContain('Office of the President');

    // Jump to Org Chart chapter -> Overview, then zooms 1 by 1: CEO -> Dana Lim (1 of 2) -> Jamie Rivera (2 of 2)
    component.goToChapter('org-chart');
    fixture.detectChanges();
    expect(component.activeSlide()?.kind).toBe('org-tour');
    expect(fixture.nativeElement.textContent).toContain('Our Organization');

    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight' }));
    fixture.detectChanges();
    expect(component.activeSlide()?.kind).toBe('org-tour');
    expect(fixture.nativeElement.textContent).toContain('President/CEO');
    expect(fixture.nativeElement.textContent).toContain('Geoplan Admin');
    expect(fixture.nativeElement.textContent).toContain('Member 1 of 1');

    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight' }));
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('System Developers');
    expect(fixture.nativeElement.textContent).toContain('Dana Lim');
    expect(fixture.nativeElement.textContent).toContain('Member 1 of 2');

    // Next step stays on System Developers and spotlights teammate 2 of 2 individually
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight' }));
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('System Developers');
    expect(fixture.nativeElement.textContent).toContain('Jamie Rivera');
    expect(fixture.nativeElement.textContent).toContain('Member 2 of 2');
  });

  it('suppresses keyboard navigation while typing inside the intro bio textarea', async () => {
    await render();

    component.goToChapter('my-team');
    fixture.detectChanges();
    const myTeamIdx = component.currentSlideIndex();

    const textarea = fixture.nativeElement.querySelector('textarea') as HTMLTextAreaElement;
    expect(textarea).toBeTruthy();
    textarea.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));
    fixture.detectChanges();
    expect(component.currentSlideIndex()).toBe(myTeamIdx);
  });

  it('shows graceful unassigned fallback on Meet Your Team when myTeams is empty', async () => {
    onboardingService.getGuide.mockReturnValue(
      of(buildPresentationGuide({ myTeams: [] })),
    );
    await render();

    component.goToChapter('my-team');
    fixture.detectChanges();

    expect(fixture.nativeElement.textContent).toContain('No department assigned yet');
  });

  it('saves optional intro bio and updates live character counter', async () => {
    await render();

    component.goToChapter('my-team');
    fixture.detectChanges();

    component.bioForm.controls.bio.setValue('Hello team!');
    fixture.detectChanges();
    expect(component.bioLength()).toBe(11);
    expect(fixture.nativeElement.textContent).toContain('11 / 300');

    component.saveIntroBio();
    await fixture.whenStable();
    fixture.detectChanges();

    expect(onboardingService.updateMyBio).toHaveBeenCalledWith('Hello team!');
    expect(component.guide()?.me.bio).toBe('Hello team!');
  });

  it('gates Complete Onboarding on acknowledgment checkbox and submits bio on completion', async () => {
    await render();

    component.bioForm.controls.bio.setValue('Hello team!');
    component.goToSlide(component.slides().length - 1);
    fixture.detectChanges();

    expect(component.activeSlide()?.kind).toBe('sign-off');
    expect(component.canSubmitCompletion()).toBe(false);
    component.completeOnboarding();
    expect(onboardingService.complete).not.toHaveBeenCalled();

    component.ackControl.setValue(true);
    fixture.detectChanges();
    expect(component.canSubmitCompletion()).toBe(true);

    component.completeOnboarding();
    await fixture.whenStable();
    fixture.detectChanges();

    expect(onboardingService.complete).toHaveBeenCalledWith('Hello team!');
    expect(component.isCompleted()).toBe(true);
    expect(fixture.nativeElement.textContent).toContain('Orientation completed on');
  });

  it('calls dismiss and navigates to attendance on Remind me later when incomplete', async () => {
    const router = TestBed.inject(Router);
    const navSpy = vi.spyOn(router, 'navigateByUrl').mockResolvedValue(true);

    await render();
    expect(component.showRemindLater()).toBe(true);

    component.remindLater();
    await fixture.whenStable();

    expect(onboardingService.dismiss).toHaveBeenCalledTimes(1);
    expect(navSpy).toHaveBeenCalledWith('/timekeeping/attendance');
  });

  it('tracks forward and backward slide direction and toggles auto-play cleanly', async () => {
    await render();

    expect(component.isPlaying()).toBe(false);
    component.togglePlay();
    expect(component.isPlaying()).toBe(true);

    component.nextSlide();
    expect(component.currentSlideIndex()).toBe(1);
    expect(component.slideDirection()).toBe('forward');
    expect(component.isPlaying()).toBe(false);

    component.prevSlide();
    expect(component.currentSlideIndex()).toBe(0);
    expect(component.slideDirection()).toBe('backward');

    document.dispatchEvent(new KeyboardEvent('keydown', { key: ' ' }));
    expect(component.isPlaying()).toBe(true);
    component.pausePlayback();
    expect(component.isPlaying()).toBe(false);
  });
});
