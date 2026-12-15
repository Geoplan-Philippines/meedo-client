import { DatePipe } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  OnInit,
  computed,
  inject,
  signal,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { MessageService } from 'primeng/api';
import { ButtonModule } from 'primeng/button';
import { MessageModule } from 'primeng/message';
import { SkeletonModule } from 'primeng/skeleton';
import { TabsModule } from 'primeng/tabs';
import { ToastModule } from 'primeng/toast';

import { EmptyState } from '../../../shared/ui/empty-state/empty-state';
import { PageLayout } from '../../../shared/ui/page-layout/page-layout';
import { apiErrorMessage } from '../../../shared/utils/api-error.utils';
import { getAvatarClass, resolveAvatarUrl } from '../../../shared/utils/avatar.utils';
import { OrgChartTree } from '../components/org-chart-tree/org-chart-tree';
import {
  OnboardingGuideResponse,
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
} from '../utils/company-format.util';

export type CompanyGuideTab =
  | 'org-chart'
  | 'overview'
  | 'my-team'
  | 'rules-schedule'
  | 'benefits'
  | 'meedo-guide';

export interface CompanyGuideTabDef {
  readonly value: CompanyGuideTab;
  readonly label: string;
  readonly icon: string;
}

const VALID_TABS = new Set<CompanyGuideTab>([
  'org-chart',
  'overview',
  'my-team',
  'rules-schedule',
  'benefits',
  'meedo-guide',
]);

@Component({
  selector: 'app-company-guide',
  imports: [
    DatePipe,
    RouterLink,
    ButtonModule,
    MessageModule,
    SkeletonModule,
    TabsModule,
    ToastModule,
    PageLayout,
    EmptyState,
    OrgChartTree,
  ],
  providers: [MessageService],
  templateUrl: './company-guide.html',
  styleUrl: './company-guide.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CompanyGuide implements OnInit {
  private readonly onboardingService = inject(OnboardingService);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  private readonly destroyRef = inject(DestroyRef);

  readonly tabs: readonly CompanyGuideTabDef[] = [
    { value: 'org-chart', label: 'Org Chart', icon: 'pi pi-sitemap' },
    { value: 'overview', label: 'Overview', icon: 'pi pi-building' },
    { value: 'my-team', label: 'My Team', icon: 'pi pi-users' },
    { value: 'rules-schedule', label: 'Rules & Schedule', icon: 'pi pi-clock' },
    { value: 'benefits', label: 'Benefits', icon: 'pi pi-heart' },
    { value: 'meedo-guide', label: 'Meedo Guide', icon: 'pi pi-compass' },
  ];

  readonly guide = signal<OnboardingGuideResponse | null>(null);
  readonly loading = signal(true);
  readonly error = signal<string | null>(null);
  readonly activeTab = signal<CompanyGuideTab>('org-chart');

  readonly pageSubtitle = computed(() => {
    const orgName = this.guide()?.organization.name;
    return orgName
      ? `${orgName} organization chart, workplace standards, and employee handbook.`
      : 'Organization chart, workplace standards, and employee handbook.';
  });

  readonly presentationActionLabel = computed(() =>
    this.guide()?.me.onboardingCompletedAt ? 'Replay Presentation' : 'Start Presentation',
  );

  readonly sortedScheduleDays = computed(() => {
    const days = this.guide()?.attendanceSummary.schedule?.days;
    return days ? sortScheduleDays(days) : [];
  });

  ngOnInit(): void {
    const tabParam = this.route.snapshot.queryParamMap.get('tab') as CompanyGuideTab | null;
    if (tabParam && VALID_TABS.has(tabParam)) {
      this.activeTab.set(tabParam);
    }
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
          this.loading.set(false);
        },
        error: (err: unknown) => {
          this.error.set(apiErrorMessage(err, 'Could not load the Company Guide.'));
          this.loading.set(false);
        },
      });
  }

  setTab(value: string | number | undefined): void {
    if (typeof value === 'string' && VALID_TABS.has(value as CompanyGuideTab)) {
      this.activeTab.set(value as CompanyGuideTab);
    }
  }

  openPresentation(): void {
    void this.router.navigateByUrl('/company/onboarding');
  }

  nonLeadMembers(team: OrgChartDepartment): OrgChartPerson[] {
    return nonLeadMembersOf(team);
  }

  resolvePhoto(image: string | null | undefined): string {
    return resolveAvatarUrl(image);
  }

  avatarClasses(name: string): string {
    return getAvatarClass(name);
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
}
