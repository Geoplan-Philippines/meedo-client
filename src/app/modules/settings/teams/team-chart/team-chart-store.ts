import { Injectable, computed, inject, signal } from '@angular/core';
import { Observable, tap } from 'rxjs';

import { pagedList } from '../../../../shared/data/paged-list';
import { Team, TeamParentChange } from '../models/teams.model';
import { TeamsService } from '../services/teams.service';
import { TeamParents, canReportTo } from '../utils/team-hierarchy.util';

/**
 * The org chart being edited. Moves stay here until they are saved, so an admin
 * can rearrange several teams, undo, and publish the new structure once.
 * Provided by the Teams page: switching to the list and back keeps the draft.
 */
@Injectable()
export class TeamChartStore {
  private readonly teamsService = inject(TeamsService);

  private readonly opened = signal(false);
  private readonly list = pagedList({
    params: () => (this.opened() ? {} : undefined),
    load: () => this.teamsService.listAll(),
    refreshOn: ['teams'],
  });
  /** Each step holds every unsaved move; the first is the saved chart. */
  private readonly steps = signal<readonly TeamParents[]>([new Map()]);
  private readonly step = signal(0);

  readonly teams = this.list.rows;
  readonly loading = this.list.loading;
  readonly loaded = this.list.loaded;
  readonly error = this.list.error;

  private readonly savedParents = computed<TeamParents>(() => {
    const ids = new Set(this.teams().map((team) => team.id));
    return new Map(
      this.teams().map((team) => [team.id, team.parentTeamId && ids.has(team.parentTeamId) ? team.parentTeamId : null]),
    );
  });

  /** Unsaved moves that still apply: a reload may have removed a team or already made the move. */
  readonly changes = computed<TeamParentChange[]>(() => {
    const saved = this.savedParents();
    return [...this.steps()[this.step()]]
      .filter(([teamId, parentId]) => saved.has(teamId) && saved.get(teamId) !== parentId && (!parentId || saved.has(parentId)))
      .map(([teamId, parentTeamId]) => ({ teamId, parentTeamId }));
  });

  /** The chart as it looks now, with the unsaved moves. */
  readonly parents = computed<TeamParents>(() => {
    const parents = new Map(this.savedParents());
    for (const { teamId, parentTeamId } of this.changes()) parents.set(teamId, parentTeamId);
    return parents;
  });

  readonly canUndo = computed(() => this.step() > 0);
  readonly canRedo = computed(() => this.step() < this.steps().length - 1);

  open(): void {
    this.opened.set(true);
  }

  reload(): void {
    this.list.reload();
  }

  /** Makes a team report to another, or top-level with `null`. False when that would form a loop. */
  move(teamId: string, parentId: string | null): boolean {
    if (parentId && !canReportTo(teamId, parentId, this.parents())) return false;
    if ((this.parents().get(teamId) ?? null) === parentId) return true;
    const next = new Map(this.steps()[this.step()]).set(teamId, parentId);
    this.steps.update((steps) => [...steps.slice(0, this.step() + 1), next]);
    this.step.update((step) => step + 1);
    return true;
  }

  undo(): void {
    if (this.canUndo()) this.step.update((step) => step - 1);
  }

  redo(): void {
    if (this.canRedo()) this.step.update((step) => step + 1);
  }

  discard(): void {
    this.steps.set([new Map()]);
    this.step.set(0);
  }

  save(): Observable<{ updated: number }> {
    const changes = this.changes();
    return this.teamsService.updateHierarchy(changes).pipe(
      tap(() => {
        const moved = new Map(changes.map((change) => [change.teamId, change.parentTeamId]));
        this.list.updateRows((rows) => rows.map((team: Team) => withParent(team, moved, rows)));
        this.discard();
      }),
    );
  }
}

/** Shows a saved move at once, before the reloaded teams arrive. */
function withParent(team: Team, moved: TeamParents, teams: readonly Team[]): Team {
  const parentTeamId = moved.get(team.id);
  if (parentTeamId === undefined) return team;
  const parent = teams.find((candidate) => candidate.id === parentTeamId);
  return { ...team, parentTeamId, parentTeam: parent ? { id: parent.id, name: parent.name } : null };
}
