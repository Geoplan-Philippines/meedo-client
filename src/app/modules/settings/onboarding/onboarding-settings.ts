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
import {
  AbstractControl,
  FormArray,
  FormControl,
  FormGroup,
  ReactiveFormsModule,
  Validators,
} from '@angular/forms';
import { RouterLink } from '@angular/router';

import { ConfirmationService, MessageService } from 'primeng/api';
import { ButtonModule } from 'primeng/button';
import { ConfirmDialogModule } from 'primeng/confirmdialog';
import { InputTextModule } from 'primeng/inputtext';
import { MessageModule } from 'primeng/message';
import { SelectModule } from 'primeng/select';
import { SkeletonModule } from 'primeng/skeleton';
import { TabsModule } from 'primeng/tabs';
import { TextareaModule } from 'primeng/textarea';
import { ToastModule } from 'primeng/toast';
import { ToggleSwitchModule } from 'primeng/toggleswitch';
import { TooltipModule } from 'primeng/tooltip';

import { PageLayout } from '../../../shared/ui/page-layout/page-layout';
import { EmptyState } from '../../../shared/ui/empty-state/empty-state';
import { apiErrorMessage } from '../../../shared/utils/api-error.utils';
import {
  OnboardingBenefitItem,
  OnboardingContent,
  OnboardingCoreValue,
  OnboardingRuleItem,
  OnboardingWalkthroughStep,
} from '../../company/models/onboarding.model';
import { OnboardingService } from '../../company/services/onboarding.service';
import { MatchText } from '../../../shared/ui/match-text/match-text';

export type OnboardingEditorTab = 'general' | 'values' | 'rules' | 'benefits' | 'walkthrough';

export interface IconOption {
  label: string;
  value: string;
}

export const CURATED_ONBOARDING_ICONS: readonly IconOption[] = [
  { label: 'Verified', value: 'pi-verified' },
  { label: 'Wrench', value: 'pi-wrench' },
  { label: 'Users', value: 'pi-users' },
  { label: 'Heart', value: 'pi-heart' },
  { label: 'Heart (filled)', value: 'pi-heart-fill' },
  { label: 'Star', value: 'pi-star' },
  { label: 'Shield', value: 'pi-shield' },
  { label: 'Bolt', value: 'pi-bolt' },
  { label: 'Compass', value: 'pi-compass' },
  { label: 'Clock', value: 'pi-clock' },
  { label: 'Calendar', value: 'pi-calendar' },
  { label: 'Calendar leave', value: 'pi-calendar-minus' },
  { label: 'ID card', value: 'pi-id-card' },
  { label: 'Wallet', value: 'pi-wallet' },
  { label: 'Sun', value: 'pi-sun' },
  { label: 'Sparkles', value: 'pi-sparkles' },
  { label: 'Inbox', value: 'pi-inbox' },
  { label: 'Briefcase', value: 'pi-briefcase' },
  { label: 'Building', value: 'pi-building' },
  { label: 'Check circle', value: 'pi-check-circle' },
  { label: 'Book', value: 'pi-book' },
  { label: 'Globe', value: 'pi-globe' },
  { label: 'Trophy', value: 'pi-trophy' },
];

type CoreValueFormGroup = FormGroup<{
  id: FormControl<string>;
  title: FormControl<string>;
  description: FormControl<string>;
  icon: FormControl<string>;
}>;

type RuleFormGroup = FormGroup<{
  id: FormControl<string>;
  title: FormControl<string>;
  category: FormControl<string>;
  summary: FormControl<string>;
  pointsText: FormControl<string>;
  icon: FormControl<string>;
}>;

type BenefitFormGroup = FormGroup<{
  id: FormControl<string>;
  title: FormControl<string>;
  category: FormControl<string>;
  description: FormControl<string>;
  highlightsText: FormControl<string>;
  icon: FormControl<string>;
}>;

type WalkthroughFormGroup = FormGroup<{
  id: FormControl<string>;
  title: FormControl<string>;
  route: FormControl<string>;
  summary: FormControl<string>;
  stepsText: FormControl<string>;
  icon: FormControl<string>;
}>;

let itemIdCounter = 0;

function generateItemId(prefix: string): string {
  itemIdCounter += 1;
  return `${prefix}-${Date.now()}-${itemIdCounter}`;
}

function linesToArray(value: string): string[] {
  return value
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line.length > 0);
}

function arrayToLines(items: readonly string[]): string {
  return (items ?? []).join('\n');
}

@Component({
  selector: 'app-onboarding-settings',
  imports: [
    MatchText,
    RouterLink,
    ReactiveFormsModule,
    PageLayout,
    EmptyState,
    ButtonModule,
    ConfirmDialogModule,
    InputTextModule,
    MessageModule,
    SelectModule,
    SkeletonModule,
    TabsModule,
    TextareaModule,
    ToastModule,
    ToggleSwitchModule,
    TooltipModule,
  ],
  providers: [ConfirmationService, MessageService],
  templateUrl: './onboarding-settings.html',
  styleUrl: './onboarding-settings.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class OnboardingSettings implements OnInit {
  private readonly onboardingService = inject(OnboardingService);
  private readonly confirmationService = inject(ConfirmationService);
  private readonly messageService = inject(MessageService);
  private readonly destroyRef = inject(DestroyRef);

  readonly isLoading = signal(true);
  readonly loadError = signal<string | null>(null);
  readonly isSaving = signal(false);
  readonly isResetting = signal(false);
  readonly saveError = signal<string | null>(null);
  readonly activeTab = signal<OnboardingEditorTab>('general');

  /** Bumped on FormArray mutations so tab counts stay reactive under OnPush. */
  private readonly arrayRevision = signal(0);
  private readonly extraIcons = signal<IconOption[]>([]);

  readonly iconOptions = computed<IconOption[]>(() => [
    ...CURATED_ONBOARDING_ICONS,
    ...this.extraIcons(),
  ]);

  readonly form = new FormGroup({
    isEnabled: new FormControl(true, { nonNullable: true }),
    welcomeHeadline: new FormControl('', {
      nonNullable: true,
      validators: [Validators.required, Validators.maxLength(200)],
    }),
    welcomeSubheadline: new FormControl('', {
      nonNullable: true,
      validators: [Validators.maxLength(500)],
    }),
    ceoName: new FormControl('', {
      nonNullable: true,
      validators: [Validators.maxLength(120)],
    }),
    ceoTitle: new FormControl('', {
      nonNullable: true,
      validators: [Validators.maxLength(120)],
    }),
    ceoMessage: new FormControl('', {
      nonNullable: true,
      validators: [Validators.maxLength(3000)],
    }),
    companyStory: new FormControl('', {
      nonNullable: true,
      validators: [Validators.maxLength(3000)],
    }),
    mission: new FormControl('', {
      nonNullable: true,
      validators: [Validators.maxLength(1000)],
    }),
    vision: new FormControl('', {
      nonNullable: true,
      validators: [Validators.maxLength(1000)],
    }),
    acknowledgmentText: new FormControl('', {
      nonNullable: true,
      validators: [Validators.required, Validators.maxLength(500)],
    }),
    coreValues: new FormArray<CoreValueFormGroup>([]),
    rules: new FormArray<RuleFormGroup>([]),
    benefits: new FormArray<BenefitFormGroup>([]),
    walkthroughSteps: new FormArray<WalkthroughFormGroup>([]),
  });

  readonly tabs = computed(() => {
    this.arrayRevision();
    return [
      { value: 'general' as const, label: 'General & Welcome' },
      { value: 'values' as const, label: 'Core Values', count: this.coreValues.length },
      { value: 'rules' as const, label: 'Company Rules', count: this.rules.length },
      { value: 'benefits' as const, label: 'Benefits & Perks', count: this.benefits.length },
      { value: 'walkthrough' as const, label: 'Meedo Walkthrough', count: this.walkthroughSteps.length },
    ];
  });

  get coreValues(): FormArray<CoreValueFormGroup> {
    return this.form.controls.coreValues;
  }

  get rules(): FormArray<RuleFormGroup> {
    return this.form.controls.rules;
  }

  get benefits(): FormArray<BenefitFormGroup> {
    return this.form.controls.benefits;
  }

  get walkthroughSteps(): FormArray<WalkthroughFormGroup> {
    return this.form.controls.walkthroughSteps;
  }

  ngOnInit(): void {
    this.loadSettings();
  }

  setActiveTab(value: string | number | undefined): void {
    if (
      value === 'general' ||
      value === 'values' ||
      value === 'rules' ||
      value === 'benefits' ||
      value === 'walkthrough'
    ) {
      this.activeTab.set(value);
    }
  }

  loadSettings(): void {
    this.isLoading.set(true);
    this.loadError.set(null);
    this.saveError.set(null);

    this.onboardingService
      .getSettings()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (content) => {
          this.populateForm(content);
          this.isLoading.set(false);
        },
        error: (err: unknown) => {
          this.loadError.set(apiErrorMessage(err, 'Failed to load staff onboarding settings. Please try again.'));
          this.isLoading.set(false);
        },
      });
  }

  // ---------------------------------------------------------------------------
  // Dynamic FormArray operations
  // ---------------------------------------------------------------------------

  addCoreValue(): void {
    this.coreValues.push(
      this.createCoreValueGroup({
        id: generateItemId('value'),
        title: '',
        description: '',
        icon: 'pi-star',
      }),
    );
    this.form.markAsDirty();
    this.bumpRevision();
  }

  removeCoreValue(index: number): void {
    this.coreValues.removeAt(index);
    this.form.markAsDirty();
    this.bumpRevision();
  }

  moveCoreValue(index: number, delta: -1 | 1): void {
    this.moveControl(this.coreValues, index, delta);
  }

  addRule(): void {
    this.rules.push(
      this.createRuleGroup({
        id: generateItemId('rule'),
        title: '',
        category: '',
        summary: '',
        points: [],
        icon: 'pi-shield',
      }),
    );
    this.form.markAsDirty();
    this.bumpRevision();
  }

  removeRule(index: number): void {
    this.rules.removeAt(index);
    this.form.markAsDirty();
    this.bumpRevision();
  }

  moveRule(index: number, delta: -1 | 1): void {
    this.moveControl(this.rules, index, delta);
  }

  addBenefit(): void {
    this.benefits.push(
      this.createBenefitGroup({
        id: generateItemId('benefit'),
        title: '',
        category: '',
        description: '',
        highlights: [],
        icon: 'pi-heart',
      }),
    );
    this.form.markAsDirty();
    this.bumpRevision();
  }

  removeBenefit(index: number): void {
    this.benefits.removeAt(index);
    this.form.markAsDirty();
    this.bumpRevision();
  }

  moveBenefit(index: number, delta: -1 | 1): void {
    this.moveControl(this.benefits, index, delta);
  }

  addWalkthroughStep(): void {
    this.walkthroughSteps.push(
      this.createWalkthroughGroup({
        id: generateItemId('walkthrough'),
        title: '',
        route: '/',
        summary: '',
        steps: [],
        icon: 'pi-compass',
      }),
    );
    this.form.markAsDirty();
    this.bumpRevision();
  }

  removeWalkthroughStep(index: number): void {
    this.walkthroughSteps.removeAt(index);
    this.form.markAsDirty();
    this.bumpRevision();
  }

  moveWalkthroughStep(index: number, delta: -1 | 1): void {
    this.moveControl(this.walkthroughSteps, index, delta);
  }

  // ---------------------------------------------------------------------------
  // Save & Reset
  // ---------------------------------------------------------------------------

  save(): void {
    if (this.isSaving() || this.isResetting() || this.isLoading()) return;

    this.form.markAllAsTouched();
    if (this.form.invalid) {
      const invalidTab = this.findFirstInvalidTab();
      if (invalidTab) this.activeTab.set(invalidTab);
      this.messageService.add({
        severity: 'warn',
        summary: 'Check required fields',
        detail: 'Fill in the highlighted fields before saving.',
      });
      return;
    }

    const payload = this.buildPayload();
    this.isSaving.set(true);
    this.saveError.set(null);

    this.onboardingService
      .updateSettings(payload)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (saved) => {
          this.populateForm(saved);
          this.isSaving.set(false);
          this.messageService.add({
            severity: 'success',
            summary: 'Onboarding settings saved',
            detail: 'Updates are now live in the orientation presentation and Company Guide.',
          });
        },
        error: (err: unknown) => {
          this.isSaving.set(false);
          this.saveError.set(apiErrorMessage(err, 'Could not save onboarding settings. Please try again.'));
        },
      });
  }

  confirmResetDefaults(): void {
    if (this.isSaving() || this.isResetting() || this.isLoading()) return;

    this.confirmationService.confirm({
      header: 'Reset to defaults',
      message:
        'Replace your current onboarding copy, core values, company rules, benefits, and Meedo walkthrough with the default content?',
      icon: 'pi pi-exclamation-triangle',
      acceptLabel: 'Reset to defaults',
      rejectLabel: 'Cancel',
      acceptButtonProps: { severity: 'danger' },
      rejectButtonProps: { severity: 'secondary', text: true },
      accept: () => this.resetDefaults(),
    });
  }

  resetDefaults(): void {
    this.isResetting.set(true);
    this.saveError.set(null);

    this.onboardingService
      .resetDefaults()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (defaults) => {
          this.populateForm(defaults);
          this.isResetting.set(false);
          this.messageService.add({
            severity: 'success',
            summary: 'Defaults restored',
            detail: 'Staff onboarding content has been reset to defaults.',
          });
        },
        error: (err: unknown) => {
          this.isResetting.set(false);
          this.saveError.set(apiErrorMessage(err, 'Could not reset onboarding settings. Please try again.'));
        },
      });
  }

  isInvalid(control: AbstractControl | null): boolean {
    return Boolean(control && control.invalid && control.touched);
  }

  // ---------------------------------------------------------------------------
  // Private helpers
  // ---------------------------------------------------------------------------

  private populateForm(content: OnboardingContent): void {
    this.registerExtraIcons([
      ...content.coreValues.map((v) => v.icon),
      ...content.rules.map((r) => r.icon),
      ...content.benefits.map((b) => b.icon),
      ...content.walkthroughSteps.map((w) => w.icon),
    ]);

    this.form.patchValue({
      isEnabled: content.isEnabled,
      welcomeHeadline: content.welcomeHeadline,
      welcomeSubheadline: content.welcomeSubheadline,
      ceoName: content.ceoName,
      ceoTitle: content.ceoTitle,
      ceoMessage: content.ceoMessage,
      companyStory: content.companyStory,
      mission: content.mission,
      vision: content.vision,
      acknowledgmentText: content.acknowledgmentText,
    });

    this.coreValues.clear();
    for (const value of content.coreValues) {
      this.coreValues.push(this.createCoreValueGroup(value));
    }

    this.rules.clear();
    for (const rule of content.rules) {
      this.rules.push(this.createRuleGroup(rule));
    }

    this.benefits.clear();
    for (const benefit of content.benefits) {
      this.benefits.push(this.createBenefitGroup(benefit));
    }

    this.walkthroughSteps.clear();
    for (const step of content.walkthroughSteps) {
      this.walkthroughSteps.push(this.createWalkthroughGroup(step));
    }

    this.form.markAsPristine();
    this.form.markAsUntouched();
    this.bumpRevision();
  }

  private buildPayload(): OnboardingContent {
    const raw = this.form.getRawValue();
    return {
      isEnabled: raw.isEnabled,
      welcomeHeadline: raw.welcomeHeadline.trim(),
      welcomeSubheadline: raw.welcomeSubheadline.trim(),
      ceoName: raw.ceoName.trim(),
      ceoTitle: raw.ceoTitle.trim(),
      ceoMessage: raw.ceoMessage.trim(),
      companyStory: raw.companyStory.trim(),
      mission: raw.mission.trim(),
      vision: raw.vision.trim(),
      acknowledgmentText: raw.acknowledgmentText.trim(),
      coreValues: raw.coreValues.map((item) => ({
        id: item.id || generateItemId('value'),
        title: item.title.trim(),
        description: item.description.trim(),
        icon: item.icon || 'pi-star',
      })),
      rules: raw.rules.map((item) => ({
        id: item.id || generateItemId('rule'),
        title: item.title.trim(),
        category: item.category.trim(),
        summary: item.summary.trim(),
        points: linesToArray(item.pointsText),
        icon: item.icon || 'pi-shield',
      })),
      benefits: raw.benefits.map((item) => ({
        id: item.id || generateItemId('benefit'),
        title: item.title.trim(),
        category: item.category.trim(),
        description: item.description.trim(),
        highlights: linesToArray(item.highlightsText),
        icon: item.icon || 'pi-heart',
      })),
      walkthroughSteps: raw.walkthroughSteps.map((item) => ({
        id: item.id || generateItemId('walkthrough'),
        title: item.title.trim(),
        route: item.route.trim() || '/',
        summary: item.summary.trim(),
        steps: linesToArray(item.stepsText),
        icon: item.icon || 'pi-compass',
      })),
    };
  }

  private createCoreValueGroup(item: OnboardingCoreValue): CoreValueFormGroup {
    return new FormGroup({
      id: new FormControl(item.id, { nonNullable: true }),
      title: new FormControl(item.title, {
        nonNullable: true,
        validators: [Validators.required, Validators.maxLength(120)],
      }),
      description: new FormControl(item.description, {
        nonNullable: true,
        validators: [Validators.required, Validators.maxLength(500)],
      }),
      icon: new FormControl(item.icon || 'pi-star', { nonNullable: true }),
    });
  }

  private createRuleGroup(item: OnboardingRuleItem): RuleFormGroup {
    return new FormGroup({
      id: new FormControl(item.id, { nonNullable: true }),
      title: new FormControl(item.title, {
        nonNullable: true,
        validators: [Validators.required, Validators.maxLength(140)],
      }),
      category: new FormControl(item.category, {
        nonNullable: true,
        validators: [Validators.required, Validators.maxLength(80)],
      }),
      summary: new FormControl(item.summary, {
        nonNullable: true,
        validators: [Validators.maxLength(500)],
      }),
      pointsText: new FormControl(arrayToLines(item.points), { nonNullable: true }),
      icon: new FormControl(item.icon || 'pi-shield', { nonNullable: true }),
    });
  }

  private createBenefitGroup(item: OnboardingBenefitItem): BenefitFormGroup {
    return new FormGroup({
      id: new FormControl(item.id, { nonNullable: true }),
      title: new FormControl(item.title, {
        nonNullable: true,
        validators: [Validators.required, Validators.maxLength(140)],
      }),
      category: new FormControl(item.category, {
        nonNullable: true,
        validators: [Validators.required, Validators.maxLength(80)],
      }),
      description: new FormControl(item.description, {
        nonNullable: true,
        validators: [Validators.maxLength(600)],
      }),
      highlightsText: new FormControl(arrayToLines(item.highlights), { nonNullable: true }),
      icon: new FormControl(item.icon || 'pi-heart', { nonNullable: true }),
    });
  }

  private createWalkthroughGroup(item: OnboardingWalkthroughStep): WalkthroughFormGroup {
    return new FormGroup({
      id: new FormControl(item.id, { nonNullable: true }),
      title: new FormControl(item.title, {
        nonNullable: true,
        validators: [Validators.required, Validators.maxLength(140)],
      }),
      route: new FormControl(item.route, {
        nonNullable: true,
        validators: [Validators.required, Validators.maxLength(200)],
      }),
      summary: new FormControl(item.summary, {
        nonNullable: true,
        validators: [Validators.maxLength(500)],
      }),
      stepsText: new FormControl(arrayToLines(item.steps), { nonNullable: true }),
      icon: new FormControl(item.icon || 'pi-compass', { nonNullable: true }),
    });
  }

  private moveControl<T extends AbstractControl>(array: FormArray<T>, index: number, delta: -1 | 1): void {
    const target = index + delta;
    if (target < 0 || target >= array.length) return;
    const control = array.at(index) as T;
    array.removeAt(index);
    array.insert(target, control);
    this.form.markAsDirty();
    this.bumpRevision();
  }

  private findFirstInvalidTab(): OnboardingEditorTab | null {
    const generalControls = [
      this.form.controls.welcomeHeadline,
      this.form.controls.welcomeSubheadline,
      this.form.controls.ceoName,
      this.form.controls.ceoTitle,
      this.form.controls.ceoMessage,
      this.form.controls.companyStory,
      this.form.controls.mission,
      this.form.controls.vision,
      this.form.controls.acknowledgmentText,
    ];
    if (generalControls.some((c) => c.invalid)) return 'general';
    if (this.coreValues.invalid) return 'values';
    if (this.rules.invalid) return 'rules';
    if (this.benefits.invalid) return 'benefits';
    if (this.walkthroughSteps.invalid) return 'walkthrough';
    return null;
  }

  private registerExtraIcons(icons: string[]): void {
    const known = new Set(CURATED_ONBOARDING_ICONS.map((opt) => opt.value));
    const extras: IconOption[] = [];
    for (const icon of icons) {
      if (icon && !known.has(icon)) {
        known.add(icon);
        extras.push({ label: icon.replace(/^pi-/, ''), value: icon });
      }
    }
    this.extraIcons.set(extras);
  }

  private bumpRevision(): void {
    this.arrayRevision.update((n) => n + 1);
  }
}
