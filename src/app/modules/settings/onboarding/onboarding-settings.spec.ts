import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { of, throwError } from 'rxjs';
import { vi } from 'vitest';

import { OnboardingContent } from '../../company/models/onboarding.model';
import { OnboardingService } from '../../company/services/onboarding.service';
import { OnboardingSettings } from './onboarding-settings';

const sampleContent: OnboardingContent = {
  isEnabled: true,
  welcomeHeadline: 'Welcome to Geoplan',
  welcomeSubheadline: 'Everything you need for a confident start.',
  ceoName: 'Office of the President',
  ceoTitle: 'President & CEO',
  ceoMessage: 'Glad to have you aboard.',
  companyStory: 'Integrated technology and enterprise solutions.',
  mission: 'Deliver dependable solutions.',
  vision: 'Be the most trusted partner.',
  acknowledgmentText: 'I have read and understood the company guide.',
  coreValues: [
    { id: 'v1', title: 'Ownership', description: 'Follow through on commitments.', icon: 'pi-verified' },
  ],
  rules: [
    {
      id: 'r1',
      title: 'Attendance',
      category: 'Timekeeping',
      summary: 'Clock in daily.',
      points: ['Use biometrics in the office', 'Use Meedo Attendance in the field'],
      icon: 'pi-clock',
    },
  ],
  benefits: [
    {
      id: 'b1',
      title: 'HMO Coverage',
      category: 'Health',
      description: 'Medical protection upon regularization.',
      highlights: ['In-patient care', 'Annual physical exam'],
      icon: 'pi-heart-fill',
    },
  ],
  walkthroughSteps: [
    {
      id: 'w1',
      title: 'Daily Attendance',
      route: '/timekeeping/attendance',
      summary: 'Clock in and out.',
      steps: ['Open Attendance', 'Click Clock In'],
      icon: 'pi-clock',
    },
  ],
};

describe('OnboardingSettings', () => {
  let component: OnboardingSettings;
  let fixture: ComponentFixture<OnboardingSettings>;
  const onboardingService = {
    getSettings: vi.fn(),
    updateSettings: vi.fn(),
    resetDefaults: vi.fn(),
  };

  beforeEach(async () => {
    onboardingService.getSettings.mockReset().mockReturnValue(of(sampleContent));
    onboardingService.updateSettings.mockReset().mockImplementation((payload: OnboardingContent) => of(payload));
    onboardingService.resetDefaults.mockReset().mockReturnValue(of({
      ...sampleContent,
      welcomeHeadline: 'Default Welcome',
    }));

    await TestBed.configureTestingModule({
      imports: [OnboardingSettings],
      providers: [
        provideRouter([]),
        { provide: OnboardingService, useValue: onboardingService },
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(OnboardingSettings);
    component = fixture.componentInstance;
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
  });

  it('loads settings and populates all form sections and arrays', () => {
    expect(onboardingService.getSettings).toHaveBeenCalledTimes(1);
    expect(component.isLoading()).toBe(false);
    expect(component.form.controls.welcomeHeadline.value).toBe('Welcome to Geoplan');
    expect(component.coreValues.length).toBe(1);
    expect(component.rules.length).toBe(1);
    expect(component.rules.at(0).controls.pointsText.value).toBe(
      'Use biometrics in the office\nUse Meedo Attendance in the field',
    );
    expect(component.benefits.length).toBe(1);
    expect(component.walkthroughSteps.length).toBe(1);
  });

  it('supports adding, reordering, and removing dynamic items and parses multiline lists on save', () => {
    component.addCoreValue();
    expect(component.coreValues.length).toBe(2);
    component.coreValues.at(1).patchValue({
      title: 'Craft',
      description: 'Quality shows in the details.',
      icon: 'pi-wrench',
    });

    component.moveCoreValue(1, -1);
    expect(component.coreValues.at(0).controls.title.value).toBe('Craft');

    component.rules.at(0).controls.pointsText.setValue('  Point A \n\n  Point B  \n');
    component.benefits.at(0).controls.highlightsText.setValue('Highlight 1\n\nHighlight 2');
    component.walkthroughSteps.at(0).controls.stepsText.setValue('Step 1\nStep 2');

    component.save();

    expect(onboardingService.updateSettings).toHaveBeenCalledTimes(1);
    const saved = onboardingService.updateSettings.mock.calls[0][0] as OnboardingContent;
    expect(saved.coreValues.map((v) => v.title)).toEqual(['Craft', 'Ownership']);
    expect(saved.rules[0].points).toEqual(['Point A', 'Point B']);
    expect(saved.benefits[0].highlights).toEqual(['Highlight 1', 'Highlight 2']);
    expect(saved.walkthroughSteps[0].steps).toEqual(['Step 1', 'Step 2']);
  });

  it('switches to the tab with invalid fields and blocks saving when required fields are empty', () => {
    component.setActiveTab('general');
    component.addRule();
    component.save();

    expect(onboardingService.updateSettings).not.toHaveBeenCalled();
    expect(component.activeTab()).toBe('rules');
  });

  it('resets settings back to defaults when confirmed', () => {
    component.resetDefaults();

    expect(onboardingService.resetDefaults).toHaveBeenCalledTimes(1);
    expect(component.form.controls.welcomeHeadline.value).toBe('Default Welcome');
  });

  it('shows an error banner when loading fails and allows retrying', () => {
    onboardingService.getSettings.mockReturnValueOnce(throwError(() => new Error('Network error')));
    component.loadSettings();
    fixture.detectChanges();

    expect(component.loadError()).toBeTruthy();
    expect(component.isLoading()).toBe(false);
  });
});
