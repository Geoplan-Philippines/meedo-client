import type { Team } from '../models/teams.model';

/** Who each team reports to; `null` is a top-level team. */
export type TeamParents = ReadonlyMap<string, string | null>;

export interface TeamBox {
  team: Team;
  x: number;
  y: number;
}

/** Box size and spacing in chart units. `team-chart.css` draws the box at the same size. */
export const TEAM_BOX_WIDTH = 168;
export const TEAM_BOX_HEIGHT = 84;
const COLUMN_GAP = 16;
const ROW_GAP = 72;
const MIN_LOOSE_COLUMNS = 4;

/** Every team under `teamId`, at any depth. */
export function teamsUnder(teamId: string, parents: TeamParents): Set<string> {
  const under = new Set<string>();
  let grew = true;
  while (grew) {
    grew = false;
    for (const [id, parentId] of parents) {
      if (!parentId || id === teamId || under.has(id)) continue;
      if (parentId === teamId || under.has(parentId)) {
        under.add(id);
        grew = true;
      }
    }
  }
  return under;
}

/** A team can report to any team except itself and the teams under it. */
export function canReportTo(teamId: string, parentId: string, parents: TeamParents): boolean {
  return teamId !== parentId && !teamsUnder(teamId, parents).has(parentId);
}

/**
 * Places each team above the middle of the teams that report to it. Teams with
 * no connection at all sit in rows below, so a flat list stays readable.
 */
export function layoutTeams(teams: readonly Team[], parents: TeamParents): TeamBox[] {
  const ordered = [...teams].sort(
    (a, b) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0) || a.name.localeCompare(b.name),
  );
  const known = new Set(ordered.map((team) => team.id));
  const reports = new Map<string, Team[]>();
  const roots: Team[] = [];
  for (const team of ordered) {
    const parentId = parents.get(team.id);
    if (parentId && known.has(parentId)) reports.set(parentId, [...(reports.get(parentId) ?? []), team]);
    else roots.push(team);
  }

  const boxes: TeamBox[] = [];
  const placed = new Set<string>();

  /** Places a team and everything under it from `left`, and returns the width used. */
  const place = (team: Team, left: number, depth: number): number => {
    placed.add(team.id);
    const position = boxes.length;
    let cursor = left;
    for (const child of reports.get(team.id) ?? []) {
      if (!placed.has(child.id)) cursor += place(child, cursor, depth + 1) + COLUMN_GAP;
    }
    const width = Math.max(TEAM_BOX_WIDTH, cursor - COLUMN_GAP - left);
    // Before the teams under it, so the Tab key goes from the top down.
    boxes.splice(position, 0, { team, x: left + (width - TEAM_BOX_WIDTH) / 2, y: depth * (TEAM_BOX_HEIGHT + ROW_GAP) });
    return width;
  };

  let cursor = 0;
  for (const root of roots.filter((team) => reports.has(team.id))) cursor += place(root, cursor, 0) + COLUMN_GAP;
  // Only a loop leaves connected teams without a top; show them anyway so it can be fixed.
  for (const team of ordered) {
    if (!placed.has(team.id) && !roots.includes(team)) cursor += place(team, cursor, 0) + COLUMN_GAP;
  }

  const loose = roots.filter((team) => !reports.has(team.id));
  const step = TEAM_BOX_WIDTH + COLUMN_GAP;
  const columns = Math.max(MIN_LOOSE_COLUMNS, Math.floor(cursor / step));
  const top = boxes.length ? Math.max(...boxes.map((box) => box.y)) + TEAM_BOX_HEIGHT + ROW_GAP : 0;
  loose.forEach((team, index) => {
    boxes.push({
      team,
      x: (index % columns) * step,
      y: top + Math.floor(index / columns) * (TEAM_BOX_HEIGHT + ROW_GAP / 2),
    });
  });
  return boxes;
}
