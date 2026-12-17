import type { Team } from '../models/teams.model';
import { TEAM_BOX_WIDTH, canReportTo, layoutTeams, teamsUnder } from './team-hierarchy.util';

const team = (id: string, sortOrder = 0): Team => ({
  id,
  name: id,
  organizationId: 'org-1',
  createdAt: '2026-01-01',
  updatedAt: '2026-01-01',
  sortOrder,
});

const parents = new Map([
  ['ops', null],
  ['av', 'ops'],
  ['gis', 'ops'],
  ['maps', 'gis'],
]);
const teams = ['ops', 'av', 'gis', 'maps'].map((id) => team(id));

function place(list: Team[], map: ReadonlyMap<string, string | null>) {
  return new Map(layoutTeams(list, map).map((box) => [box.team.id, box]));
}

describe('team hierarchy', () => {
  it('finds teams at any depth under a team', () => {
    expect(teamsUnder('ops', parents)).toEqual(new Set(['av', 'gis', 'maps']));
    expect(teamsUnder('maps', parents)).toEqual(new Set());
  });

  it('refuses itself and teams under it as the parent', () => {
    expect(canReportTo('ops', 'ops', parents)).toBe(false);
    expect(canReportTo('ops', 'maps', parents)).toBe(false);
    expect(canReportTo('maps', 'av', parents)).toBe(true);
  });

  it('puts a parent above the middle of the teams under it', () => {
    const boxes = place(teams, parents);
    expect(boxes.get('ops')!.x).toBe((boxes.get('av')!.x + boxes.get('gis')!.x) / 2);
    expect(boxes.get('ops')!.y).toBeLessThan(boxes.get('av')!.y);
    expect(boxes.get('av')!.y).toBe(boxes.get('gis')!.y);
    expect(boxes.get('maps')!.x).toBe(boxes.get('gis')!.x);
  });

  it('lists a parent before the teams under it', () => {
    expect(layoutTeams(teams, parents).map((box) => box.team.id)).toEqual(['ops', 'av', 'gis', 'maps']);
  });

  it('orders teams by sort order, then name', () => {
    const boxes = place([team('ops'), team('b', 1), team('a', 2), team('c', 1)], new Map([['ops', null], ['a', 'ops'], ['b', 'ops'], ['c', 'ops']]));
    expect(boxes.get('b')!.x).toBeLessThan(boxes.get('c')!.x);
    expect(boxes.get('c')!.x).toBeLessThan(boxes.get('a')!.x);
  });

  it('wraps teams with no connection in rows below the chart', () => {
    const loose = ['u', 'v', 'w', 'x', 'y'];
    const boxes = place([...teams, ...loose.map((id) => team(id))], new Map([...parents, ...loose.map((id) => [id, null] as const)]));
    expect(boxes.get('u')!.y).toBeGreaterThan(boxes.get('maps')!.y);
    expect(boxes.get('x')!.y).toBe(boxes.get('u')!.y);
    expect(boxes.get('y')!.y).toBeGreaterThan(boxes.get('u')!.y);
  });

  it('never overlaps boxes in a row', () => {
    const rows = new Map<number, number[]>();
    for (const { x, y } of layoutTeams(teams, parents)) rows.set(y, [...(rows.get(y) ?? []), x]);
    for (const xs of rows.values()) {
      xs.sort((a, b) => a - b);
      for (let i = 1; i < xs.length; i++) expect(xs[i] - xs[i - 1]).toBeGreaterThanOrEqual(TEAM_BOX_WIDTH);
    }
  });

  it('still shows every team once when saved data has a loop or a missing parent', () => {
    const broken = new Map([['ops', 'av'], ['av', 'ops'], ['gis', 'gone'], ['maps', null]]);
    expect(layoutTeams(teams, broken).map((box) => box.team.id).sort()).toEqual(['av', 'gis', 'maps', 'ops']);
  });
});
