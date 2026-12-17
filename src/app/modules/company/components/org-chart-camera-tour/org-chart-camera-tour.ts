import {
  AfterViewInit,
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  computed,
  inject,
  input,
  output,
  signal,
  viewChild,
} from '@angular/core';

import { getAvatarClass, resolveAvatarUrl } from '../../../../shared/utils/avatar.utils';
import { OrgChartDepartment, OrgChartPerson } from '../../models/onboarding.model';
import { getInitials, nonLeadMembersOf } from '../../utils/company-format.util';

export interface CameraLayoutNode {
  id: string;
  department: OrgChartDepartment;
  parentId: string | null;
  depth: number;
  x: number;
  y: number;
  width: number;
  height: number;
  breadcrumb: string[];
  revealOrder: number;
  departmentOrder: number;
  firstStopIndex: number;
  lastStopIndex: number;
}

export interface CameraConnectorEdge {
  id: string;
  fromId: string;
  toId: string;
  path: string;
  revealOrder: number;
}

export interface OrgCameraTourStop {
  index: number;
  kind: 'overview' | 'person' | 'empty-department';
  label: string;
  department: OrgChartDepartment | null;
  node: CameraLayoutNode | null;
  person: OrgChartPerson | null;
  personIndex: number;
  personCount: number;
  departmentOrder: number;
}

export interface DepartmentPersonChip {
  person: OrgChartPerson;
  stopIndex: number;
  indexInDepartment: number;
}

const VIRTUAL_WIDTH = 1200;
const VIRTUAL_HEIGHT = 560;
const NODE_W = 160;
const NODE_H = 112;
const ROOT_W = 212;
const ROOT_H = 124;
const ROW_TOP = 82;
const ROW_STEP = 192;
const HORIZONTAL_PAD = 42;

function peopleInDepartment(dept: OrgChartDepartment): OrgChartPerson[] {
  return [...dept.leads, ...nonLeadMembersOf(dept)];
}

/** Builds deterministic 1-by-1 stops: full chart overview, then each employee in every department. */
export function buildOrgCameraStops(departments: OrgChartDepartment[]): OrgCameraTourStop[] {
  return computeOrgCameraLayout(departments).stops;
}

function measureSubtreeWidth(dept: OrgChartDepartment): number {
  if (dept.children.length === 0) return 1;
  return Math.max(
    1,
    dept.children.reduce((sum, child) => sum + measureSubtreeWidth(child), 0),
  );
}

function computeOrgCameraLayout(departments: OrgChartDepartment[]): {
  nodes: CameraLayoutNode[];
  edges: CameraConnectorEdge[];
  stops: OrgCameraTourStop[];
  canvasWidth: number;
  canvasHeight: number;
} {
  const nodes: CameraLayoutNode[] = [];
  const edges: CameraConnectorEdge[] = [];
  const nodeById = new Map<string, CameraLayoutNode>();

  if (departments.length === 0) {
    return {
      nodes,
      edges,
      stops: [
        {
          index: 0,
          kind: 'overview',
          label: 'Full Org Chart',
          department: null,
          node: null,
          person: null,
          personIndex: -1,
          personCount: 0,
          departmentOrder: 0,
        },
      ],
      canvasWidth: VIRTUAL_WIDTH,
      canvasHeight: VIRTUAL_HEIGHT,
    };
  }

  const totalUnits = departments.reduce((sum, root) => sum + measureSubtreeWidth(root), 0);
  const canvasWidth = Math.max(VIRTUAL_WIDTH, totalUnits * 184 + HORIZONTAL_PAD * 2);
  const usableWidth = canvasWidth - HORIZONTAL_PAD * 2;
  let maxDepth = 0;

  const place = (
    dept: OrgChartDepartment,
    depth: number,
    parentId: string | null,
    leftX: number,
    spanW: number,
    trail: string[],
  ): void => {
    maxDepth = Math.max(maxDepth, depth);
    const isRoot = depth === 0 && (departments.length === 1 || dept.children.length > 0);
    const width = isRoot ? ROOT_W : NODE_W;
    const height = isRoot ? ROOT_H : NODE_H;
    const x = leftX + spanW / 2;
    const y = ROW_TOP + depth * ROW_STEP;
    const breadcrumb = [...trail, dept.name];

    const layoutNode: CameraLayoutNode = {
      id: dept.id,
      department: dept,
      parentId,
      depth,
      x,
      y,
      width,
      height,
      breadcrumb,
      revealOrder: 0,
      departmentOrder: nodes.length + 1,
      firstStopIndex: 0,
      lastStopIndex: 0,
    };

    nodes.push(layoutNode);
    nodeById.set(dept.id, layoutNode);

    if (parentId) {
      const parent = nodeById.get(parentId);
      if (parent) {
        const x1 = parent.x;
        const y1 = parent.y + parent.height / 2;
        const x2 = layoutNode.x;
        const y2 = layoutNode.y - layoutNode.height / 2;
        const midY = (y1 + y2) / 2;
        edges.push({
          id: `${parentId}->${dept.id}`,
          fromId: parentId,
          toId: dept.id,
          path: `M ${x1} ${y1} C ${x1} ${midY}, ${x2} ${midY}, ${x2} ${y2}`,
          revealOrder: 0,
        });
      }
    }

    if (dept.children.length > 0) {
      const childUnits = dept.children.reduce((sum, c) => sum + measureSubtreeWidth(c), 0);
      let cursorX = leftX;
      for (const child of dept.children) {
        const weight = measureSubtreeWidth(child);
        const childSpan = (spanW * weight) / childUnits;
        place(child, depth + 1, dept.id, cursorX, childSpan, breadcrumb);
        cursorX += childSpan;
      }
    }
  };

  let cursorX = HORIZONTAL_PAD;
  for (const root of departments) {
    const weight = measureSubtreeWidth(root);
    const rootSpan = (usableWidth * weight) / totalUnits;
    place(root, 0, null, cursorX, rootSpan, []);
    cursorX += rootSpan;
  }

  // Assign level-by-level revealOrder (top-down, left-to-right) so the chart draws 1 by 1
  const byLevel = [...nodes].sort((a, b) => a.depth - b.depth || a.x - b.x);
  byLevel.forEach((node, idx) => {
    node.revealOrder = idx;
  });
  for (const edge of edges) {
    edge.revealOrder = nodeById.get(edge.toId)?.revealOrder ?? 1;
  }

  const canvasHeight = Math.max(VIRTUAL_HEIGHT, ROW_TOP + maxDepth * ROW_STEP + NODE_H / 2 + 44);
  const stops: OrgCameraTourStop[] = [
    {
      index: 0,
      kind: 'overview',
      label: 'Full Org Chart',
      department: null,
      node: null,
      person: null,
      personIndex: -1,
      personCount: 0,
      departmentOrder: 0,
    },
  ];

  // Expand each department into 1-by-1 person stops (preserving department pre-order)
  for (const node of nodes) {
    const people = peopleInDepartment(node.department);
    node.firstStopIndex = stops.length;

    if (people.length === 0) {
      stops.push({
        index: stops.length,
        kind: 'empty-department',
        label: node.department.name,
        department: node.department,
        node,
        person: null,
        personIndex: -1,
        personCount: 0,
        departmentOrder: node.departmentOrder,
      });
    } else {
      people.forEach((person, personIndex) => {
        stops.push({
          index: stops.length,
          kind: 'person',
          label: `${node.department.name} · ${person.name}`,
          department: node.department,
          node,
          person,
          personIndex,
          personCount: people.length,
          departmentOrder: node.departmentOrder,
        });
      });
    }

    node.lastStopIndex = stops.length - 1;
  }

  return { nodes, edges, stops, canvasWidth, canvasHeight };
}

@Component({
  selector: 'app-org-chart-camera-tour',
  templateUrl: './org-chart-camera-tour.html',
  styleUrl: './org-chart-camera-tour.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class OrgChartCameraTour implements AfterViewInit {
  private readonly destroyRef = inject(DestroyRef);
  private readonly viewportRef = viewChild<ElementRef<HTMLElement>>('cameraViewport');

  readonly departments = input.required<OrgChartDepartment[]>();
  readonly organizationName = input<string>('');
  readonly highlightTeamIds = input<string[]>([]);
  readonly currentMemberId = input<string | null>(null);
  readonly stopIndex = input.required<number>();
  readonly direction = input<'forward' | 'backward'>('forward');

  readonly selectStop = output<number>();
  readonly interacted = output<void>();

  readonly viewportSize = signal({ width: 1180, height: 520 });
  readonly overviewReplayParity = signal(false);

  readonly highlightSet = computed(() => new Set(this.highlightTeamIds()));
  readonly layout = computed(() => computeOrgCameraLayout(this.departments()));
  readonly stops = computed(() => this.layout().stops);

  readonly activeStop = computed<OrgCameraTourStop>(() => {
    const list = this.stops();
    const clamped = Math.max(0, Math.min(this.stopIndex(), list.length - 1));
    return list[clamped] ?? list[0];
  });

  readonly activeNode = computed<CameraLayoutNode | null>(() => this.activeStop().node);
  readonly activePerson = computed<OrgChartPerson | null>(() => this.activeStop().person);
  readonly isOverview = computed(() => this.activeStop().kind === 'overview');

  readonly fallbackBioLine = computed(() => {
    const node = this.activeNode();
    if (!node) return '';
    const org = this.organizationName().trim();
    if (!org) return `Part of the ${node.department.name} team.`;
    const suffix = org.endsWith('.') ? org : `${org}.`;
    return `Part of the ${node.department.name} team at ${suffix}`;
  });

  /** Parity toggles per stop so every 1-by-1 person transition triggers a crisp reveal cleanly. */
  readonly spotlightParity = computed(() => this.activeStop().index % 2 === 0);

  /** Horizontal zero-scroll teammate switcher chips for the currently zoomed department. */
  readonly activeDepartmentPeople = computed<DepartmentPersonChip[]>(() => {
    const node = this.activeNode();
    if (!node) return [];
    return peopleInDepartment(node.department).map((person, indexInDepartment) => ({
      person,
      stopIndex: node.firstStopIndex + indexInDepartment,
      indexInDepartment,
    }));
  });

  /** Ancestor chain + active node ids so the reporting path stays lit in cobalt on zoom. */
  readonly activePathIds = computed<ReadonlySet<string>>(() => {
    const current = this.activeNode();
    if (!current) return new Set<string>();
    const map = new Map(this.layout().nodes.map((n) => [n.id, n]));
    const set = new Set<string>();
    let cursor: CameraLayoutNode | undefined = current;
    while (cursor) {
      set.add(cursor.id);
      cursor = cursor.parentId ? map.get(cursor.parentId) : undefined;
    }
    return set;
  });

  /** Smooth 2D virtual camera transform framing either the full tree or the focused department. */
  readonly cameraTransform = computed(() => {
    const vp = this.viewportSize();
    const { canvasWidth, canvasHeight } = this.layout();
    const fitScale = Math.min(
      (vp.width - 28) / canvasWidth,
      (vp.height - 24) / canvasHeight,
      1.06,
    );

    const focused = this.activeNode();
    if (!focused) {
      const tx = (vp.width - canvasWidth * fitScale) / 2;
      const ty = (vp.height - canvasHeight * fitScale) / 2;
      return `translate3d(${tx.toFixed(1)}px, ${ty.toFixed(1)}px, 0) scale(${fitScale.toFixed(4)})`;
    }

    // In the clean 2-column split stage, the camera viewport IS the left column,
    // so center the focused department cleanly with room above for its lit parent connector.
    const zoom = Math.min(Math.max(vp.width / 350, 1.02), 1.38);
    const targetAnchorX = vp.width * 0.5;
    const targetAnchorY = focused.depth === 0 ? vp.height * 0.42 : vp.height * 0.6;
    const tx = targetAnchorX - focused.x * zoom;
    const ty = targetAnchorY - focused.y * zoom;

    return `translate3d(${tx.toFixed(1)}px, ${ty.toFixed(1)}px, 0) scale(${zoom.toFixed(4)})`;
  });

  readonly totalPeopleCount = computed(() => {
    const seen = new Set<string>();
    for (const node of this.layout().nodes) {
      for (const p of node.department.leads) seen.add(p.memberId);
      for (const p of node.department.members) seen.add(p.memberId);
    }
    return seen.size;
  });

  ngAfterViewInit(): void {
    const el = this.viewportRef()?.nativeElement;
    if (!el) return;

    const updateSize = () => {
      const rect = el.getBoundingClientRect();
      if (rect.width > 0 && rect.height > 0) {
        this.viewportSize.set({ width: rect.width, height: rect.height });
      }
    };
    updateSize();

    if (typeof ResizeObserver !== 'undefined') {
      const observer = new ResizeObserver(() => updateSize());
      observer.observe(el);
      this.destroyRef.onDestroy(() => observer.disconnect());
    }
  }

  jumpToStop(index: number): void {
    this.interacted.emit();
    this.selectStop.emit(index);
  }

  replayOverviewBuild(): void {
    this.interacted.emit();
    this.overviewReplayParity.update((v) => !v);
  }

  isEdgeHighlighted(edge: CameraConnectorEdge): boolean {
    const path = this.activePathIds();
    return path.has(edge.fromId) && path.has(edge.toId);
  }

  isNodeActive(nodeId: string): boolean {
    return this.activeNode()?.id === nodeId;
  }

  isNodeAncestor(nodeId: string): boolean {
    return !this.isNodeActive(nodeId) && this.activePathIds().has(nodeId);
  }

  isDepartmentCompleted(node: CameraLayoutNode): boolean {
    return !this.isOverview() && this.activeStop().index > node.lastStopIndex;
  }

  isUserTeam(teamId: string): boolean {
    return this.highlightSet().has(teamId);
  }

  isCurrentUser(person: OrgChartPerson): boolean {
    const myId = this.currentMemberId();
    return Boolean(myId && person.memberId === myId);
  }

  primaryPerson(dept: OrgChartDepartment): OrgChartPerson | null {
    return dept.leads[0] ?? dept.members[0] ?? null;
  }

  nodePreviewAvatars(dept: OrgChartDepartment): OrgChartPerson[] {
    const seen = new Set<string>();
    const list: OrgChartPerson[] = [];
    for (const p of peopleInDepartment(dept)) {
      if (seen.has(p.memberId)) continue;
      seen.add(p.memberId);
      list.push(p);
      if (list.length >= 4) break;
    }
    return list;
  }

  shortFirstName(name: string): string {
    return name.trim().split(/\s+/)[0] || name;
  }

  avatarClasses(name: string): string {
    return getAvatarClass(name);
  }

  resolvePhoto(image: string | null | undefined): string {
    return resolveAvatarUrl(image);
  }

  initials(name: string): string {
    return getInitials(name);
  }
}
