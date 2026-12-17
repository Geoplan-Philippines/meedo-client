import { DatePipe } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  OnInit,
  computed,
  inject,
  signal,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormControl, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { MessageService } from 'primeng/api';
import { ButtonModule } from 'primeng/button';
import { CheckboxModule } from 'primeng/checkbox';
import { MessageModule } from 'primeng/message';
import { SkeletonModule } from 'primeng/skeleton';
import { TextareaModule } from 'primeng/textarea';
import { ToastModule } from 'primeng/toast';

import { AuthService } from '../../../core/auth/auth.service';
import { EmptyState } from '../../../shared/ui/empty-state/empty-state';
import { apiErrorMessage } from '../../../shared/utils/api-error.utils';
import { getAvatarClass, resolveAvatarUrl } from '../../../shared/utils/avatar.utils';
import {
  OrgChartCameraTour,
  buildOrgCameraStops,
} from '../components/org-chart-camera-tour/org-chart-camera-tour';
import {
  OnboardingBenefitItem,
  OnboardingGuideResponse,
  OnboardingRuleItem,
  OrgChartDepartment,
  OrgChartPerson,
} from '../models/onboarding.model';
import { OnboardingService } from '../services/onboarding.service';
import {
  expectedSourceBadgeClass,
  formatDayShort,
  formatExpectedSource,
  formatHolidayType,
  formatScheduleSource,
  formatShiftTime,
  getInitials,
  nonLeadMembersOf,
  normalizePrimeIcon,
  sortScheduleDays,
  updateMemberBioInDepartments,
  updateMemberImageInDepartments,
} from '../utils/company-format.util';
import { PresentationTheme } from './presentation-theme';

export type PresentationChapterId =
  | 'welcome'
  | 'org-chart'
  | 'my-team'
  | 'rules'
  | 'benefits'
  | 'sign-off';

export interface PresentationChapterDef {
  readonly id: PresentationChapterId;
  readonly label: string;
  readonly shortLabel: string;
  readonly moodIndex: number;
}

export type PresentationSlide =
  | { id: string; chapter: 'welcome'; kind: 'title'; label: string }
  | { id: string; chapter: 'welcome'; kind: 'leadership'; label: string }
  | { id: string; chapter: 'welcome'; kind: 'mission'; label: string }
  | { id: string; chapter: 'welcome'; kind: 'values'; label: string }
  | { id: string; chapter: 'org-chart'; kind: 'org-tour'; label: string; stopIndex: number }
  | { id: string; chapter: 'my-team'; kind: 'my-team'; label: string }
  | { id: string; chapter: 'rules'; kind: 'schedule'; label: string }
  | { id: string; chapter: 'rules'; kind: 'rule'; label: string; ruleIndex: number; rule: OnboardingRuleItem }
  | { id: string; chapter: 'benefits'; kind: 'benefit'; label: string; benefitIndex: number; benefit: OnboardingBenefitItem }
  | { id: string; chapter: 'sign-off'; kind: 'walkthrough'; label: string }
  | { id: string; chapter: 'sign-off'; kind: 'sign-off'; label: string };

const CHAPTERS: readonly PresentationChapterDef[] = [
  { id: 'welcome', label: 'Welcome & Overview', shortLabel: 'Welcome', moodIndex: 0 },
  { id: 'org-chart', label: 'Organization Tour', shortLabel: 'Org Chart', moodIndex: 1 },
  { id: 'my-team', label: 'Meet Your Team', shortLabel: 'Your Team', moodIndex: 2 },
  { id: 'rules', label: 'Schedule & Rules', shortLabel: 'Rules', moodIndex: 3 },
  { id: 'benefits', label: 'Benefits & Perks', shortLabel: 'Benefits', moodIndex: 4 },
  { id: 'sign-off', label: 'Meedo & Sign-Off', shortLabel: 'Sign-Off', moodIndex: 5 },
];

const SLIDE_PLAY_MS = 6_500;
const ORG_OVERVIEW_PLAY_MS = 4_800;
const ORG_PERSON_PLAY_MS = 4_200;
const SONAR_DURATION_MS = 980;

@Component({
  selector: 'app-onboarding-presentation',
  imports: [
    DatePipe,
    ReactiveFormsModule,
    RouterLink,
    ButtonModule,
    CheckboxModule,
    MessageModule,
    SkeletonModule,
    TextareaModule,
    ToastModule,
    EmptyState,
    OrgChartCameraTour,
    PresentationTheme,
  ],
  providers: [MessageService],
  templateUrl: './onboarding-presentation.html',
  styleUrl: './onboarding-presentation.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    class: 'presentation-stage',
    '(document:keydown)': 'onDocumentKeydown($event)',
    '(document:fullscreenchange)': 'onFullscreenChange()',
    '(document:visibilitychange)': 'onVisibilityChange()',
  },
})
export class OnboardingPresentation implements OnInit {
  private readonly onboardingService = inject(OnboardingService);
  private readonly authService = inject(AuthService);
  private readonly messageService = inject(MessageService);
  private readonly router = inject(Router);
  private readonly destroyRef = inject(DestroyRef);
  private readonly hostEl = inject<ElementRef<HTMLElement>>(ElementRef);

  readonly chapters = CHAPTERS;
  readonly bioMaxLength = 300;

  readonly guide = signal<OnboardingGuideResponse | null>(null);
  readonly loading = signal(true);
  readonly error = signal<string | null>(null);
  readonly currentSlideIndex = signal(0);
  readonly slideDirection = signal<'forward' | 'backward'>('forward');
  readonly slideAnimFlip = signal(false);
  readonly sonarActive = signal(false);
  readonly sonarParity = signal(false);
  readonly sonarDirection = signal<'forward' | 'backward'>('forward');
  readonly selectedTeamIndex = signal(0);

  readonly isPlaying = signal(false);
  readonly playFlip = signal(false);
  readonly isFullscreen = signal(false);
  readonly isTabHidden = signal(false);

  readonly savingBio = signal(false);
  readonly uploadingPhoto = signal(false);
  readonly photoUploadError = signal<string | null>(null);
  readonly completing = signal(false);
  readonly dismissing = signal(false);
  readonly justCompleted = signal(false);

  private autoPlayTimer: ReturnType<typeof setTimeout> | null = null;
  private sonarTimer: ReturnType<typeof setTimeout> | null = null;

  readonly bioForm = new FormGroup({
    bio: new FormControl('', {
      nonNullable: true,
      validators: [Validators.maxLength(300)],
    }),
  });

  readonly ackControl = new FormControl(false, { nonNullable: true });

  readonly bioLength = signal(0);
  readonly acknowledged = signal(false);

  /** Flattened one-idea-at-a-time presentation playlist built from live org data. */
  readonly slides = computed<PresentationSlide[]>(() => {
    const g = this.guide();
    if (!g) return [];

    const list: PresentationSlide[] = [
      { id: 'title', chapter: 'welcome', kind: 'title', label: 'Welcome' },
    ];

    if (g.content.ceoMessage) {
      list.push({ id: 'leadership', chapter: 'welcome', kind: 'leadership', label: 'Leadership Note' });
    }
    if (g.content.companyStory || g.content.mission || g.content.vision) {
      list.push({ id: 'mission', chapter: 'welcome', kind: 'mission', label: 'Mission & Vision' });
    }
    if (g.content.coreValues.length > 0) {
      list.push({ id: 'values', chapter: 'welcome', kind: 'values', label: 'Core Values' });
    }

    const cameraStops = buildOrgCameraStops(g.orgChart);
    for (const stop of cameraStops) {
      list.push({
        id: `org-stop-${stop.index}`,
        chapter: 'org-chart',
        kind: 'org-tour',
        label: stop.kind === 'overview' ? 'Full Org Chart' : stop.label,
        stopIndex: stop.index,
      });
    }

    list.push({ id: 'my-team', chapter: 'my-team', kind: 'my-team', label: 'Meet Your Team' });
    list.push({ id: 'schedule', chapter: 'rules', kind: 'schedule', label: 'Your Schedule' });

    g.content.rules.forEach((rule, ruleIndex) => {
      list.push({
        id: `rule-${rule.id}`,
        chapter: 'rules',
        kind: 'rule',
        label: rule.title,
        ruleIndex,
        rule,
      });
    });

    g.content.benefits.forEach((benefit, benefitIndex) => {
      list.push({
        id: `benefit-${benefit.id}`,
        chapter: 'benefits',
        kind: 'benefit',
        label: benefit.title,
        benefitIndex,
        benefit,
      });
    });

    if (g.content.walkthroughSteps.length > 0) {
      list.push({ id: 'walkthrough', chapter: 'sign-off', kind: 'walkthrough', label: 'How We Use Meedo' });
    }

    list.push({ id: 'sign-off', chapter: 'sign-off', kind: 'sign-off', label: 'Welcome Sign-Off' });
    return list;
  });

  readonly activeSlide = computed<PresentationSlide | null>(() => {
    const list = this.slides();
    if (list.length === 0) return null;
    const clamped = Math.max(0, Math.min(this.currentSlideIndex(), list.length - 1));
    return list[clamped] ?? list[0];
  });

  readonly activeChapter = computed<PresentationChapterDef>(() => {
    const chId = this.activeSlide()?.chapter ?? 'welcome';
    return CHAPTERS.find((c) => c.id === chId) ?? CHAPTERS[0];
  });

  readonly activeChapterIndex = computed(() =>
    CHAPTERS.findIndex((c) => c.id === this.activeChapter().id),
  );

  readonly isFirstSlide = computed(() => this.currentSlideIndex() === 0);
  readonly isLastSlide = computed(() => {
    const total = this.slides().length;
    return total === 0 || this.currentSlideIndex() >= total - 1;
  });

  readonly slideNumberLabel = computed(() =>
    String(this.currentSlideIndex() + 1).padStart(2, '0'),
  );
  readonly totalSlidesLabel = computed(() =>
    String(Math.max(this.slides().length, 1)).padStart(2, '0'),
  );

  readonly currentPlayDurationMs = computed(() => {
    const slide = this.activeSlide();
    if (slide?.kind !== 'org-tour') return SLIDE_PLAY_MS;
    return slide.stopIndex === 0 ? ORG_OVERVIEW_PLAY_MS : ORG_PERSON_PLAY_MS;
  });

  readonly geometryAngle = computed(() => this.currentSlideIndex() * 14);

  /** Matte architectural canvas world per slide (Keynote / Swiss editorial tonal rhythm). */
  readonly canvasWorld = computed<'cobalt' | 'paper' | 'ink' | 'ice' | 'sage'>(() => {
    const kind = this.activeSlide()?.kind;
    switch (kind) {
      case 'title':
      case 'sign-off':
        return 'cobalt';
      case 'values':
      case 'walkthrough':
        return 'ink';
      case 'schedule':
        return 'ice';
      case 'benefit':
        return 'sage';
      default:
        return 'paper';
    }
  });

  readonly isDarkWorld = computed(() => {
    const w = this.canvasWorld();
    return w === 'cobalt' || w === 'ink';
  });

  formatIndex(num: number): string {
    return String(num).padStart(2, '0');
  }

  /** Executive portrait pulled live from the root President/CEO node when available. */
  readonly executivePerson = computed<OrgChartPerson | null>(() => {
    const roots = this.guide()?.orgChart ?? [];
    const execRoot = roots.find((r) => r.children.length > 0) ?? roots[0];
    return execRoot?.leads[0] ?? execRoot?.members[0] ?? null;
  });

  readonly completedAt = computed(() => this.guide()?.me.onboardingCompletedAt ?? null);
  readonly isCompleted = computed(() => Boolean(this.completedAt()));
  readonly showRemindLater = computed(() => {
    const g = this.guide();
    return Boolean(g && !g.me.onboardingCompletedAt && g.me.onboardingRequired);
  });

  readonly sortedScheduleDays = computed(() => {
    const days = this.guide()?.attendanceSummary.schedule?.days;
    return days ? sortScheduleDays(days) : [];
  });

  readonly activeMyTeam = computed<OrgChartDepartment | null>(() => {
    const teams = this.guide()?.myTeams ?? [];
    if (teams.length === 0) return null;
    return teams[this.selectedTeamIndex()] ?? teams[0];
  });

  readonly firstName = computed(() => {
    const full = (this.guide()?.me.name ?? '').trim();
    return full.split(/\s+/)[0] || 'there';
  });

  readonly canSubmitCompletion = computed(
    () => this.acknowledged() && !this.completing() && !this.bioForm.invalid,
  );

  constructor() {
    this.bioForm.controls.bio.valueChanges
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((val) => this.bioLength.set(val.length));

    this.ackControl.valueChanges
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((checked) => this.acknowledged.set(checked));

    this.destroyRef.onDestroy(() => {
      this.clearAutoPlayTimer();
      this.clearSonarTimer();
    });
  }

  ngOnInit(): void {
    this.loadGuide();
  }

  loadGuide(): void {
    this.loading.set(true);
    this.error.set(null);

    this.onboardingService
      .getGuide()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (data) => {
          this.guide.set(data);
          this.currentSlideIndex.set(0);
          this.selectedTeamIndex.set(0);
          const initialBio = data.me.bio ?? '';
          this.bioForm.controls.bio.setValue(initialBio, { emitEvent: false });
          this.bioLength.set(initialBio.length);
          this.ackControl.setValue(Boolean(data.me.onboardingCompletedAt), { emitEvent: false });
          this.acknowledged.set(Boolean(data.me.onboardingCompletedAt));
          this.loading.set(false);
        },
        error: (err: unknown) => {
          this.error.set(apiErrorMessage(err, 'Unable to load the orientation presentation.'));
          this.loading.set(false);
        },
      });
  }

  goToSlide(index: number, fromAutoPlay = false): void {
    const list = this.slides();
    if (index < 0 || index >= list.length || index === this.currentSlideIndex()) return;

    const prevKind = this.activeSlide()?.kind;
    const nextKind = list[index]?.kind;
    const dir = index > this.currentSlideIndex() ? 'forward' : 'backward';
    this.slideDirection.set(dir);
    this.currentSlideIndex.set(index);

    // Flip animation parity and emit concentric sonar wave + zoom pulse between slides,
    // while keeping org-tour -> org-tour uninterrupted so the 2D camera glides smoothly.
    if (!(prevKind === 'org-tour' && nextKind === 'org-tour')) {
      this.slideAnimFlip.update((v) => !v);
      this.triggerSonarTransition(dir);
    }

    if (typeof window !== 'undefined' && typeof window.scrollTo === 'function') {
      window.scrollTo({ top: 0, behavior: 'auto' });
    }

    if (fromAutoPlay) {
      if (index >= list.length - 1) {
        this.pausePlayback();
      } else {
        this.scheduleNextSlide();
      }
    } else if (this.isPlaying()) {
      this.pausePlayback();
    }
  }

  goToChapter(chapterId: PresentationChapterId): void {
    const idx = this.slides().findIndex((s) => s.chapter === chapterId);
    if (idx >= 0) {
      this.goToSlide(idx);
    }
  }

  onOrgTourSelectStop(stopIndex: number): void {
    const idx = this.slides().findIndex(
      (s) => s.kind === 'org-tour' && s.stopIndex === stopIndex,
    );
    if (idx >= 0) {
      this.goToSlide(idx);
    }
  }

  nextSlide(): void {
    if (!this.isLastSlide()) {
      this.goToSlide(this.currentSlideIndex() + 1);
    }
  }

  prevSlide(): void {
    if (!this.isFirstSlide()) {
      this.goToSlide(this.currentSlideIndex() - 1);
    }
  }

  togglePlay(): void {
    if (this.isPlaying()) {
      this.pausePlayback();
      return;
    }
    if (this.isLastSlide()) {
      this.slideDirection.set('backward');
      this.currentSlideIndex.set(0);
    }
    this.isPlaying.set(true);
    this.scheduleNextSlide();
  }

  pausePlayback(): void {
    this.isPlaying.set(false);
    this.clearAutoPlayTimer();
  }

  selectMyTeam(index: number): void {
    this.selectedTeamIndex.set(index);
    this.pausePlayback();
  }

  /** Percentage fill (0..100) for a chapter segment in the top story progress bar. */
  chapterFillPercent(chapterId: PresentationChapterId): number {
    const list = this.slides();
    const indices: number[] = [];
    list.forEach((s, i) => {
      if (s.chapter === chapterId) indices.push(i);
    });
    if (indices.length === 0) return 0;

    const cur = this.currentSlideIndex();
    const first = indices[0];
    const last = indices[indices.length - 1];
    if (cur < first) return 0;
    if (cur > last) return 100;
    return Math.round(((cur - first + 1) / indices.length) * 100);
  }

  async toggleFullscreen(): Promise<void> {
    if (typeof document === 'undefined') return;
    try {
      if (document.fullscreenElement) {
        await document.exitFullscreen();
      } else if (this.hostEl.nativeElement.requestFullscreen) {
        await this.hostEl.nativeElement.requestFullscreen();
      }
    } catch {
      // Ignore browser fullscreen restriction gracefully.
    }
  }

  onFullscreenChange(): void {
    if (typeof document === 'undefined') return;
    this.isFullscreen.set(Boolean(document.fullscreenElement));
  }

  onVisibilityChange(): void {
    if (typeof document === 'undefined') return;
    const hidden = document.visibilityState === 'hidden';
    this.isTabHidden.set(hidden);
    if (hidden && this.isPlaying()) {
      this.pausePlayback();
    }
  }

  onDocumentKeydown(event: KeyboardEvent): void {
    if (this.loading() || !this.guide()) return;
    if (event.altKey || event.ctrlKey || event.metaKey) return;

    const target = event.target as HTMLElement | null;
    const tag = target?.tagName?.toUpperCase();
    const isEditable =
      tag === 'INPUT' ||
      tag === 'TEXTAREA' ||
      tag === 'SELECT' ||
      Boolean(target?.isContentEditable);

    if (isEditable) return;

    if (event.key === 'ArrowRight') {
      event.preventDefault();
      this.nextSlide();
    } else if (event.key === 'ArrowLeft') {
      event.preventDefault();
      this.prevSlide();
    } else if (event.key === ' ' && tag !== 'BUTTON' && tag !== 'A') {
      event.preventDefault();
      this.togglePlay();
    } else if ((event.key === 'f' || event.key === 'F') && tag !== 'BUTTON' && tag !== 'A') {
      event.preventDefault();
      void this.toggleFullscreen();
    } else if (event.key === 'Escape' && !this.isFullscreen()) {
      event.preventDefault();
      this.exitPresentation();
    }
  }

  saveIntroBio(): void {
    if (this.savingBio() || this.bioForm.invalid) return;
    this.pausePlayback();
    const trimmed = this.bioForm.controls.bio.value.trim();
    const payload = trimmed ? trimmed : null;

    this.savingBio.set(true);
    this.onboardingService
      .updateMyBio(payload)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (res) => {
          this.savingBio.set(false);
          this.applySavedBio(res.bio);
          this.messageService.add({
            severity: 'success',
            summary: 'Introduction saved',
            detail: 'Your short bio is now visible to your teammates.',
          });
        },
        error: (err: unknown) => {
          this.savingBio.set(false);
          this.messageService.add({
            severity: 'error',
            summary: 'Could not save intro',
            detail: apiErrorMessage(err, 'Please try again.'),
          });
        },
      });
  }

  completeOnboarding(): void {
    if (!this.canSubmitCompletion()) return;
    this.pausePlayback();
    const trimmed = this.bioForm.controls.bio.value.trim();
    const bioPayload = trimmed ? trimmed : null;

    this.completing.set(true);
    this.onboardingService
      .complete(bioPayload)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (res) => {
          this.completing.set(false);
          this.justCompleted.set(true);
          this.applySavedBio(res.bio);
          this.guide.update((current) => {
            if (!current) return current;
            return {
              ...current,
              me: {
                ...current.me,
                onboardingCompletedAt: res.onboardingCompletedAt ?? new Date().toISOString(),
                onboardingDismissedAt: null,
                shouldShowPrompt: false,
              },
            };
          });
          this.messageService.add({
            severity: 'success',
            summary: 'Orientation complete',
            detail: 'Welcome aboard! Your acknowledgment has been recorded.',
          });
        },
        error: (err: unknown) => {
          this.completing.set(false);
          this.messageService.add({
            severity: 'error',
            summary: 'Could not complete orientation',
            detail: apiErrorMessage(err, 'Please try again.'),
          });
        },
      });
  }

  remindLater(): void {
    if (this.dismissing()) return;
    this.pausePlayback();
    this.dismissing.set(true);

    this.onboardingService
      .dismiss()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: () => {
          this.dismissing.set(false);
          void this.exitFullscreenIfActive();
          this.router.navigateByUrl('/timekeeping/attendance');
        },
        error: (err: unknown) => {
          this.dismissing.set(false);
          this.messageService.add({
            severity: 'error',
            summary: 'Unable to dismiss orientation',
            detail: apiErrorMessage(err, 'Please try again.'),
          });
        },
      });
  }

  exitPresentation(): void {
    this.pausePlayback();
    void this.exitFullscreenIfActive();
    if (this.showRemindLater()) {
      this.remindLater();
      return;
    }
    this.router.navigateByUrl('/company');
  }

  backToCompanyGuide(): void {
    this.pausePlayback();
    void this.exitFullscreenIfActive();
    this.router.navigateByUrl('/company');
  }

  goToAttendance(): void {
    this.pausePlayback();
    void this.exitFullscreenIfActive();
    this.router.navigateByUrl('/timekeeping/attendance');
  }

  nonLeadMembers(dept: OrgChartDepartment): OrgChartPerson[] {
    return nonLeadMembersOf(dept);
  }

  avatarClasses(name: string): string {
    return getAvatarClass(name);
  }

  resolvePhoto(image: string | null | undefined): string {
    return resolveAvatarUrl(image);
  }

  onMyPhotoSelect(event: Event): void {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    input.value = '';
    if (!file || this.uploadingPhoto()) return;

    this.pausePlayback();
    this.uploadingPhoto.set(true);
    this.photoUploadError.set(null);

    this.onboardingService
      .uploadMyPhoto(file)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (res) => {
          this.guide.update((current) => {
            if (!current) return current;
            return {
              ...current,
              me: { ...current.me, image: res.image },
              orgChart: updateMemberImageInDepartments(current.orgChart, current.me.memberId, res.image),
              myTeams: updateMemberImageInDepartments(current.myTeams, current.me.memberId, res.image),
            };
          });
          this.authService.updateCurrentUserImage?.(res.image);
          this.uploadingPhoto.set(false);
          this.messageService.add({
            severity: 'success',
            summary: 'Photo updated',
            detail: 'Your profile photo has been uploaded.',
          });
        },
        error: (err: unknown) => {
          this.uploadingPhoto.set(false);
          this.photoUploadError.set(
            apiErrorMessage(err, 'Upload failed. Use a JPEG, PNG, or WebP image under 5 MB.'),
          );
        },
      });
  }

  initials(name: string): string {
    return getInitials(name);
  }

  iconClass(icon: string, fallback = 'pi-circle'): string {
    return normalizePrimeIcon(icon, fallback);
  }

  dayShort(day: string): string {
    return formatDayShort(day);
  }

  shiftTime(time: string | null | undefined): string {
    return formatShiftTime(time);
  }

  scheduleSourceLabel(source: 'employee' | 'team' | 'organization_default'): string {
    return formatScheduleSource(source);
  }

  expectedSourceText(source: string | null | undefined): string {
    return formatExpectedSource(source);
  }

  expectedSourceTone(source: string | null | undefined): string {
    return expectedSourceBadgeClass(source);
  }

  holidayTypeLabel(type: string): string {
    return formatHolidayType(type);
  }

  walkthroughLinkLabel(route: string): string {
    if (route.includes('attendance')) return 'Open Attendance';
    if (route.includes('timesheet')) return 'Open Timesheet';
    if (route.includes('tickets')) return 'Open Tickets';
    return `Open ${route}`;
  }

  private scheduleNextSlide(): void {
    this.clearAutoPlayTimer();
    this.playFlip.update((v) => !v);
    const delay = this.currentPlayDurationMs();
    this.autoPlayTimer = setTimeout(() => {
      if (!this.isPlaying() || this.isLastSlide()) {
        this.pausePlayback();
        return;
      }
      this.goToSlide(this.currentSlideIndex() + 1, true);
    }, delay);
  }

  private clearAutoPlayTimer(): void {
    if (this.autoPlayTimer !== null) {
      clearTimeout(this.autoPlayTimer);
      this.autoPlayTimer = null;
    }
  }

  private triggerSonarTransition(direction: 'forward' | 'backward'): void {
    this.clearSonarTimer();
    this.sonarDirection.set(direction);
    this.sonarActive.set(true);
    this.sonarParity.update((v) => !v);
    this.sonarTimer = setTimeout(() => {
      this.sonarActive.set(false);
      this.sonarTimer = null;
    }, SONAR_DURATION_MS);
  }

  private clearSonarTimer(): void {
    if (this.sonarTimer !== null) {
      clearTimeout(this.sonarTimer);
      this.sonarTimer = null;
    }
  }

  private async exitFullscreenIfActive(): Promise<void> {
    if (typeof document !== 'undefined' && document.fullscreenElement) {
      try {
        await document.exitFullscreen();
      } catch {
        // Ignore fullscreen exit failure.
      }
    }
  }

  private applySavedBio(bio: string | null): void {
    const normalized = bio ?? '';
    this.bioForm.controls.bio.setValue(normalized, { emitEvent: false });
    this.bioLength.set(normalized.length);
    this.guide.update((current) => {
      if (!current) return current;
      return {
        ...current,
        me: { ...current.me, bio },
        orgChart: updateMemberBioInDepartments(current.orgChart, current.me.memberId, bio),
        myTeams: updateMemberBioInDepartments(current.myTeams, current.me.memberId, bio),
      };
    });
  }
}
