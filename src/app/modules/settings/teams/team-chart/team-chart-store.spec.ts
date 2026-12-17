import { TestBed } from '@angular/core/testing';
import { of, throwError } from 'rxjs';
import { vi } from 'vitest';

import type { Team } from '../models/teams.model';
import { TeamsService } from '../services/teams.service';
import { TeamChartStore } from './team-chart-store';

const team = (id: string, parentTeamId: string | null = null): Team => ({
  id,
  name: id,
  organizationId: 'org-1',
  createdAt: '2026-01-01',
  updatedAt: '2026-01-01',
  parentTeamId,
});
const page = (teams: Team[]) => of({ data: teams, meta: { total: teams.length, page: 1, limit: 50, lastPage: 1 } });

describe('TeamChartStore', () => {
  const service = { listAll: vi.fn(), updateHierarchy: vi.fn() };
  let store: TeamChartStore;

  beforeEach(async () => {
    service.listAll.mockReset().mockReturnValue(page([team('ops'), team('av', 'ops'), team('gis')]));
    service.updateHierarchy.mockReset().mockReturnValue(of({ updated: 1 }));
    TestBed.configureTestingModule({ providers: [TeamChartStore, { provide: TeamsService, useValue: service }] });
    store = TestBed.inject(TeamChartStore);
    store.open();
    TestBed.tick();
    await vi.waitFor(() => expect(store.loaded()).toBe(true));
  });

  it('loads teams only once the chart is opened', () => {
    expect(service.listAll).toHaveBeenCalledTimes(1);
    expect(store.parents().get('av')).toBe('ops');
  });

  it('keeps moves as a draft with undo and redo', () => {
    expect(store.move('gis', 'ops')).toBe(true);
    expect(store.move('av', null)).toBe(true);
    expect(store.changes()).toEqual([{ teamId: 'gis', parentTeamId: 'ops' }, { teamId: 'av', parentTeamId: null }]);

    store.undo();
    expect(store.parents().get('av')).toBe('ops');
    expect(store.changes()).toHaveLength(1);
    store.redo();
    expect(store.parents().get('av')).toBeNull();

    store.undo();
    store.move('av', 'gis');
    expect(store.canRedo()).toBe(false);
    expect(service.updateHierarchy).not.toHaveBeenCalled();
  });

  it('has nothing to save after a team is moved back', () => {
    store.move('av', null);
    store.move('av', 'ops');
    expect(store.changes()).toEqual([]);
  });

  it('refuses a loop, also one made by unsaved moves', () => {
    expect(store.move('ops', 'av')).toBe(false);
    store.move('gis', 'av');
    expect(store.move('ops', 'gis')).toBe(false);
    expect(store.changes()).toHaveLength(1);
  });

  it('saves every move together and shows the result at once', () => {
    store.move('gis', 'ops');
    store.move('av', 'gis');
    store.save().subscribe();
    expect(service.updateHierarchy).toHaveBeenCalledWith([
      { teamId: 'gis', parentTeamId: 'ops' },
      { teamId: 'av', parentTeamId: 'gis' },
    ]);
    expect(store.changes()).toEqual([]);
    expect(store.canUndo()).toBe(false);
    expect(store.parents().get('av')).toBe('gis');
  });

  it('keeps the draft when saving fails', () => {
    service.updateHierarchy.mockReturnValue(throwError(() => new Error('offline')));
    store.move('gis', 'ops');
    store.save().subscribe({ error: () => undefined });
    expect(store.changes()).toHaveLength(1);
  });

  it('drops moves of teams that no longer exist', async () => {
    store.move('gis', 'ops');
    service.listAll.mockReturnValue(page([team('ops'), team('av', 'ops')]));
    store.reload();
    TestBed.tick();
    await vi.waitFor(() => expect(store.teams()).toHaveLength(2));
    expect(store.changes()).toEqual([]);
  });
});
