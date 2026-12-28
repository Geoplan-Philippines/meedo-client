import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  Injector,
  afterNextRender,
  computed,
  inject,
  output,
  signal,
  viewChild,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { FCanvasComponent, FCreateConnectionEvent, FDragStartedEvent, FFlowModule, FZoomDirective } from '@foblex/flow';
import { MessageService } from 'primeng/api';
import { ButtonModule } from 'primeng/button';
import { MessageModule } from 'primeng/message';
import { SelectModule } from 'primeng/select';
import { SkeletonModule } from 'primeng/skeleton';
import { TooltipModule } from 'primeng/tooltip';

import { EmptyState } from '../../../../shared/ui/empty-state/empty-state';
import { apiErrorMessage } from '../../../../shared/utils/api-error.utils';
import { Team } from '../models/teams.model';
import { layoutTeams, teamsUnder } from '../utils/team-hierarchy.util';
import { TeamChartStore } from './team-chart-store';
import { MatchText } from '../../../../shared/ui/match-text/match-text';

/** The dot on top of a box goes to the team it reports to; the dot below goes to a team under it. */
type DotSide = 'up' | 'down';

interface Dot {
  side: DotSide;
  teamId: string;
}

const FIT_PADDING = { x: 24, y: 72 };
const MAX_FIT_SCALE = 1;
const MIN_SCALE = 0.2;
const MAX_SCALE = 1.5;
/** An empty allow-list means "any" to the library, so a dot with no valid target gets this instead. */
const NO_TARGETS = ['none'];

const dotId = (side: DotSide, teamId: string): string => `${side}:${teamId}`;

function readDot(id: string): Dot {
  const [side, ...rest] = id.split(':');
  return { side: side === 'up' ? 'up' : 'down', teamId: rest.join(':') };
}

/**
 * The org chart as connected boxes. Dragging from a box's dot to another box
 * changes who reports to whom; the boxes arrange themselves after every change.
 */
@Component({
  selector: 'app-team-chart',
  imports: [
    MatchText,
    FFlowModule,
    FormsModule,
    ButtonModule,
    MessageModule,
    SelectModule,
    SkeletonModule,
    TooltipModule,
    EmptyState,
  ],
  templateUrl: './team-chart.html',
  styleUrl: './team-chart.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    '(keydown.escape)': 'onEscape($event)',
    // On the window: dragging with the mouse leaves the focus outside the chart.
    '(window:keydown)': 'onKeydown($event)',
  },
})
export class TeamChart {
  protected readonly minScale = MIN_SCALE;
  protected readonly maxScale = MAX_SCALE;

  readonly store = inject(TeamChartStore);
  private readonly messageService = inject(MessageService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly injector = inject(Injector);

  readonly editTeam = output<Team>();
  readonly manageMembers = output<Team>();
  readonly deleteTeam = output<Team>();
  /** A new team, under the given one or top-level. */
  readonly addTeam = output<Team | null>();

  private readonly canvas = viewChild(FCanvasComponent);
  private readonly zoomer = viewChild(FZoomDirective);
  private readonly frame = viewChild<ElementRef<HTMLElement>>('frame');

  readonly saving = signal(false);
  readonly selectedId = signal<string | null>(null);
  /** Read out by screen readers after each change. */
  readonly announcement = signal('');
  private readonly dragging = signal<Dot | null>(null);
  /** Once the admin pans or zooms, changes stop refitting the whole chart. */
  private viewMoved = false;

  readonly boxes = computed(() => {
    const parents = this.store.parents();
    const names = new Map(this.store.teams().map((team) => [team.id, team.name]));
    const changed = new Set(this.store.changes().map((change) => change.teamId));
    const ids = [...names.keys()];
    const under = new Map(ids.map((id) => [id, teamsUnder(id, parents)]));
    const canReport = (id: string, parentId: string) => id !== parentId && !under.get(id)?.has(parentId);
    const orNone = (targets: string[]) => (targets.length ? targets : NO_TARGETS);

    return layoutTeams(this.store.teams(), parents).map(({ team, x, y }) => {
      const parentId = parents.get(team.id) ?? null;
      return {
        team,
        position: { x, y },
        parentId,
        parentName: parentId ? (names.get(parentId) ?? null) : null,
        heads: (team.leads ?? []).map((lead) => lead.name || lead.email).join(', '),
        memberCount: team.memberCount ?? 0,
        changed: changed.has(team.id),
        hasReports: [...parents.values()].includes(team.id),
        upId: dotId('up', team.id),
        downId: dotId('down', team.id),
        upTargets: orNone(ids.filter((id) => canReport(team.id, id)).map((id) => dotId('down', id))),
        downTargets: orNone(ids.filter((id) => canReport(id, team.id)).map((id) => dotId('up', id))),
      };
    });
  });

  readonly lines = computed(() =>
    this.boxes()
      .filter((box) => box.parentId)
      .map((box) => ({ teamId: box.team.id, from: box.upId, to: dotId('down', box.parentId!) })),
  );

  readonly selected = computed(() => this.boxes().find((box) => box.team.id === this.selectedId()) ?? null);

  /** Teams the selected one may report to, for the panel's picker. */
  readonly parentOptions = computed(() => {
    const id = this.selectedId();
    if (!id) return [];
    const under = teamsUnder(id, this.store.parents());
    return this.store.teams().filter((team) => team.id !== id && !under.has(team.id));
  });

  /** While a line is being drawn: the boxes it cannot go to. */
  private readonly blockedIds = computed(() => {
    const dot = this.dragging();
    if (!dot) return new Set<string>();
    const parents = this.store.parents();
    return new Set(
      this.store
        .teams()
        .map((team) => team.id)
        .filter((id) =>
          dot.side === 'up'
            ? id === dot.teamId || teamsUnder(dot.teamId, parents).has(id)
            : id === dot.teamId || teamsUnder(id, parents).has(dot.teamId),
        ),
    );
  });

  constructor() {
    this.store.open();
  }

  isBlocked(teamId: string): boolean {
    return this.blockedIds().has(teamId);
  }

  /** The old line fades while its team is being moved somewhere else. */
  isBeingMoved(teamId: string): boolean {
    const dot = this.dragging();
    return dot?.side === 'up' && dot.teamId === teamId;
  }

  onDragStarted(event: FDragStartedEvent): void {
    const id = (event.data as { fOutputOrOutletId?: string } | undefined)?.fOutputOrOutletId;
    if (event.kind === 'create-connection' && id) this.dragging.set(readDot(id));
  }

  onDragEnded(): void {
    this.dragging.set(null);
  }

  onConnect(event: FCreateConnectionEvent): void {
    const from = readDot(event.sourceId);
    if (event.targetId) {
      const target = readDot(event.targetId).teamId;
      if (from.side === 'up') this.move(from.teamId, target);
      else this.move(target, from.teamId);
      return;
    }

    const droppedOn = this.teamAt(event.dropPosition.x, event.dropPosition.y);
    if (droppedOn) {
      if (droppedOn !== from.teamId) this.refuse(from.side === 'up' ? from.teamId : droppedOn);
    } else if (from.side === 'down') {
      this.addTeam.emit(this.team(from.teamId) ?? null);
    }
  }

  move(teamId: string, parentId: string | null): void {
    if (!this.store.move(teamId, parentId)) {
      this.refuse(teamId);
      return;
    }
    const name = this.team(teamId)?.name ?? 'Team';
    const parentName = parentId ? this.team(parentId)?.name : null;
    this.announcement.set(parentName ? `${name} now reports to ${parentName}.` : `${name} is now a top-level team.`);
    this.showAfterChange(teamId);
  }

  undo(): void {
    this.store.undo();
    this.announcement.set('Change undone.');
    this.showAfterChange();
  }

  redo(): void {
    this.store.redo();
    this.announcement.set('Change restored.');
    this.showAfterChange();
  }

  discard(): void {
    this.store.discard();
    this.announcement.set('Changes discarded.');
    this.showAfterChange();
  }

  save(): void {
    if (this.saving() || this.store.changes().length === 0) return;
    this.saving.set(true);
    this.store
      .save()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: () => {
          this.saving.set(false);
          this.messageService.add({ severity: 'success', summary: 'Org chart saved' });
        },
        error: (err: unknown) => {
          this.saving.set(false);
          this.messageService.add({
            severity: 'error',
            summary: 'Org chart not saved',
            detail: apiErrorMessage(err, 'Your changes are still here. Try again.'),
          });
          // Another admin may have changed the chart; show what is really there.
          this.store.reload();
        },
      });
  }

  select(teamId: string): void {
    this.selectedId.update((current) => (current === teamId ? null : teamId));
    this.showAfterChange(teamId);
  }

  closePanel(): void {
    const id = this.selectedId();
    this.selectedId.set(null);
    this.showAfterChange();
    if (id) this.boxElement(id)?.querySelector('button')?.focus();
  }

  onEscape(event: Event): void {
    if (this.selectedId() && !event.defaultPrevented) this.closePanel();
  }

  onKeydown(event: KeyboardEvent): void {
    if (!(event.ctrlKey || event.metaKey) || event.altKey || this.saving()) return;
    // Text fields and open dialogs keep their own undo.
    if (event.target instanceof Element && event.target.closest('input, textarea, [contenteditable], [role="dialog"]')) return;
    const key = event.key.toLowerCase();
    if (key === 'z' && !event.shiftKey && this.store.canUndo()) this.undo();
    else if ((key === 'y' || (key === 'z' && event.shiftKey)) && this.store.canRedo()) this.redo();
    else return;
    event.preventDefault();
  }

  onViewMoved(): void {
    this.viewMoved = true;
  }

  onRendered(): void {
    if (!this.viewMoved) this.canvas()?.fitToScreen(FIT_PADDING, false, false, MAX_FIT_SCALE);
  }

  fit(): void {
    this.viewMoved = false;
    this.canvas()?.fitToScreen(FIT_PADDING, true, false, MAX_FIT_SCALE);
  }

  zoom(direction: 1 | -1): void {
    this.viewMoved = true;
    if (direction > 0) this.zoomer()?.zoomIn();
    else this.zoomer()?.zoomOut();
  }

  private team(teamId: string): Team | undefined {
    return this.store.teams().find((team) => team.id === teamId);
  }

  private refuse(teamId: string): void {
    this.messageService.add({
      severity: 'warn',
      summary: 'Not connected',
      detail: `${this.team(teamId)?.name ?? 'A team'} can't report to a team that is under it.`,
    });
  }

  /** Keeps the whole chart in view, or only the moved team when the admin has zoomed in. */
  private showAfterChange(teamId?: string): void {
    if (this.viewMoved) {
      if (teamId) this.reveal(teamId);
      return;
    }
    afterNextRender(() => this.canvas()?.fitToScreen(FIT_PADDING, true, false, MAX_FIT_SCALE), { injector: this.injector });
  }

  private reveal(teamId: string): void {
    afterNextRender(
      () => {
        const box = this.boxElement(teamId)?.getBoundingClientRect();
        const frame = this.frame()?.nativeElement.getBoundingClientRect();
        if (!box || !frame) return;
        const inView = box.left >= frame.left && box.right <= frame.right && box.top >= frame.top && box.bottom <= frame.bottom;
        if (!inView) this.canvas()?.centerGroupOrNode(teamId, true, false);
      },
      { injector: this.injector },
    );
  }

  private boxElement(teamId: string): HTMLElement | null {
    return this.frame()?.nativeElement.querySelector<HTMLElement>(`[data-team-id="${CSS.escape(teamId)}"]`) ?? null;
  }

  private teamAt(x: number, y: number): string | null {
    const box = document.elementsFromPoint(x, y).find((element) => element.closest('[data-team-id]'));
    return box?.closest<HTMLElement>('[data-team-id]')?.dataset['teamId'] ?? null;
  }
}
