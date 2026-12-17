import { ComponentFixture, TestBed } from '@angular/core/testing';
import { FCreateConnectionEvent } from '@foblex/flow';
import { MessageService } from 'primeng/api';
import { of } from 'rxjs';
import { vi } from 'vitest';

import type { Team } from '../models/teams.model';
import { TeamsService } from '../services/teams.service';
import { TeamChart } from './team-chart';
import { TeamChartStore } from './team-chart-store';

const team = (id: string, name: string, parentTeamId: string | null = null): Team => ({
  id,
  name,
  organizationId: 'org-1',
  createdAt: '2026-01-01',
  updatedAt: '2026-01-01',
  parentTeamId,
  memberCount: 2,
});

describe('TeamChart', () => {
  const service = { listAll: vi.fn(), updateHierarchy: vi.fn() };
  const messages = { add: vi.fn() };
  let fixture: ComponentFixture<TeamChart>;
  let chart: TeamChart;
  const host = () => fixture.nativeElement as HTMLElement;
  const drop = (from: string, to?: string) => chart.onConnect(new FCreateConnectionEvent(from, to, { x: 5, y: 5 }));

  beforeEach(async () => {
    // jsdom has no layout, so the chart's boxes never report a size.
    vi.stubGlobal('ResizeObserver', class { observe = vi.fn(); unobserve = vi.fn(); disconnect = vi.fn(); });
    messages.add.mockReset();
    service.updateHierarchy.mockReset().mockReturnValue(of({ updated: 1 }));
    const teams = [team('ops', 'Operations'), team('av', 'Audio Visual', 'ops'), team('gis', 'GIS')];
    service.listAll.mockReset().mockReturnValue(of({ data: teams, meta: { total: 3, page: 1, limit: 50, lastPage: 1 } }));
    document.elementsFromPoint = vi.fn(() => []);

    await TestBed.configureTestingModule({
      imports: [TeamChart],
      providers: [
        TeamChartStore,
        { provide: TeamsService, useValue: service },
        { provide: MessageService, useValue: messages },
      ],
    }).compileComponents();
    fixture = TestBed.createComponent(TeamChart);
    chart = fixture.componentInstance;
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
  });

  afterEach(() => vi.unstubAllGlobals());

  it('draws a box per team and a line per reporting team', () => {
    expect(host().querySelectorAll('.team-box')).toHaveLength(3);
    expect(host().querySelectorAll('f-connection')).toHaveLength(1);
    expect(host().textContent).toContain('Reports to Operations');
  });

  it('connects from the dot above a team to the team it reports to', () => {
    drop('up:gis', 'down:ops');
    expect(chart.store.parents().get('gis')).toBe('ops');
  });

  it('connects from the dot below a team to a team under it, replacing the old line', () => {
    drop('down:gis', 'up:av');
    expect(chart.store.parents().get('av')).toBe('gis');
    expect(chart.lines()).toEqual([{ teamId: 'av', from: 'up:av', to: 'down:gis' }]);
  });

  it('only offers dots that keep the chart free of loops', () => {
    const ops = chart.boxes().find((box) => box.team.id === 'ops')!;
    expect(ops.upTargets).toEqual(['down:gis']);
    expect(ops.downTargets).toEqual(['up:av', 'up:gis']);
  });

  it('explains a drop on a team that cannot be the parent', () => {
    const box = host().querySelector('[data-team-id="av"]')!;
    document.elementsFromPoint = vi.fn(() => [box]);
    drop('up:ops');
    expect(messages.add).toHaveBeenCalledWith(expect.objectContaining({ severity: 'warn' }));
    expect(chart.store.changes()).toEqual([]);
  });

  it('offers a new team when the lower dot is dropped on empty space', () => {
    const added = vi.fn();
    chart.addTeam.subscribe(added);
    drop('up:gis');
    expect(added).not.toHaveBeenCalled();
    drop('down:gis');
    expect(added).toHaveBeenCalledWith(expect.objectContaining({ id: 'gis' }));
  });

  it('disconnects a team from its box', () => {
    host().querySelector<HTMLButtonElement>('.team-unlink')!.click();
    expect(chart.store.parents().get('av')).toBeNull();
    expect(chart.announcement()).toBe('Audio Visual is now a top-level team.');
  });

  it('undoes and redoes from the keyboard', () => {
    chart.move('gis', 'ops');
    const press = (key: string, shiftKey = false) =>
      document.body.dispatchEvent(new KeyboardEvent('keydown', { key, ctrlKey: true, shiftKey, bubbles: true }));
    press('z');
    expect(chart.store.changes()).toHaveLength(0);
    press('Z', true);
    expect(chart.store.changes()).toHaveLength(1);
  });

  it('opens the details with only valid parents to choose from', () => {
    chart.select('ops');
    fixture.detectChanges();
    expect(host().querySelector('.team-panel-title')!.textContent).toContain('Operations');
    expect(chart.parentOptions().map((option) => option.id)).toEqual(['gis']);
  });

  it('saves once and says so', () => {
    chart.move('gis', 'ops');
    chart.save();
    chart.save();
    expect(service.updateHierarchy).toHaveBeenCalledTimes(1);
    expect(messages.add).toHaveBeenCalledWith(expect.objectContaining({ severity: 'success' }));
  });
});
