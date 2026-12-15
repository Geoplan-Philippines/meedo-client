import { NgTemplateOutlet } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, input, output, signal } from '@angular/core';
import { ButtonModule } from 'primeng/button';
import { IconFieldModule } from 'primeng/iconfield';
import { InputIconModule } from 'primeng/inputicon';
import { InputTextModule } from 'primeng/inputtext';

import { EmptyState } from '../../../../shared/ui/empty-state/empty-state';
import { getAvatarClass, resolveAvatarUrl } from '../../../../shared/utils/avatar.utils';
import { OrgChartDepartment, OrgChartPerson } from '../../models/onboarding.model';
import {
  FlattenedOrgDepartment,
  flattenOrgDepartments,
  getInitials,
  nonLeadMembersOf,
} from '../../utils/company-format.util';

export interface OrgPersonSearchMatch {
  person: OrgChartPerson;
  departmentId: string;
  departmentName: string;
}

@Component({
  selector: 'app-org-chart-tree',
  imports: [
    NgTemplateOutlet,
    ButtonModule,
    IconFieldModule,
    InputIconModule,
    InputTextModule,
    EmptyState,
  ],
  templateUrl: './org-chart-tree.html',
  styleUrl: './org-chart-tree.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class OrgChartTree {
  readonly departments = input.required<OrgChartDepartment[]>();
  readonly highlightTeamIds = input<string[]>([]);
  readonly initialSelectedId = input<string | null>(null);
  readonly compact = input(false);
  readonly animated = input(false);
  readonly interacted = output<void>();

  readonly searchQuery = signal('');
  readonly highlightedPersonId = signal<string | null>(null);
  private readonly userSelectedId = signal<string | null>(null);
  private readonly collapsedIds = signal<ReadonlySet<string>>(new Set());

  readonly highlightTeamSet = computed(() => new Set(this.highlightTeamIds()));

  readonly flattened = computed<FlattenedOrgDepartment[]>(() =>
    flattenOrgDepartments(this.departments()),
  );

  readonly departmentById = computed(() => {
    const map = new Map<string, FlattenedOrgDepartment>();
    for (const item of this.flattened()) {
      map.set(item.department.id, item);
    }
    return map;
  });

  readonly selectedDepartmentId = computed<string | null>(() => {
    const map = this.departmentById();
    const userPicked = this.userSelectedId();
    if (userPicked && map.has(userPicked)) {
      return userPicked;
    }
    const initial = this.initialSelectedId();
    if (initial && map.has(initial)) {
      return initial;
    }
    const preferred =
      this.flattened().find((entry) => entry.department.children.length > 0) ??
      this.flattened().find((entry) => entry.department.memberCount > 0) ??
      this.flattened()[0];
    return preferred ? preferred.department.id : null;
  });

  readonly selectedEntry = computed<FlattenedOrgDepartment | null>(() => {
    const id = this.selectedDepartmentId();
    return id ? (this.departmentById().get(id) ?? null) : null;
  });

  readonly selectedNonLeadMembers = computed<OrgChartPerson[]>(() => {
    const entry = this.selectedEntry();
    return entry ? nonLeadMembersOf(entry.department) : [];
  });

  readonly normalizedQuery = computed(() => this.searchQuery().trim().toLowerCase());

  readonly personMatches = computed<OrgPersonSearchMatch[]>(() => {
    const q = this.normalizedQuery();
    if (!q) return [];

    const matches: OrgPersonSearchMatch[] = [];
    for (const entry of this.flattened()) {
      const dept = entry.department;
      const seen = new Set<string>();
      const allPeople = [...dept.leads, ...dept.members];
      for (const person of allPeople) {
        if (seen.has(person.memberId)) continue;
        seen.add(person.memberId);

        const haystack = [person.name, person.jobTitle ?? '', person.email]
          .join(' ')
          .toLowerCase();
        if (haystack.includes(q)) {
          matches.push({
            person,
            departmentId: dept.id,
            departmentName: dept.name,
          });
        }
      }
    }
    return matches.slice(0, 8);
  });

  readonly matchedDepartmentIds = computed<ReadonlySet<string>>(() => {
    const q = this.normalizedQuery();
    if (!q) return new Set<string>();

    const directMatches = new Set<string>();
    for (const entry of this.flattened()) {
      const dept = entry.department;
      const deptText = `${dept.name} ${dept.description ?? ''}`.toLowerCase();
      if (deptText.includes(q)) {
        directMatches.add(dept.id);
        continue;
      }
      const people = [...dept.leads, ...dept.members];
      if (
        people.some((p) =>
          `${p.name} ${p.jobTitle ?? ''} ${p.email}`.toLowerCase().includes(q),
        )
      ) {
        directMatches.add(dept.id);
      }
    }
    return directMatches;
  });

  readonly ancestorOfMatchIds = computed<ReadonlySet<string>>(() => {
    const matches = this.matchedDepartmentIds();
    if (matches.size === 0) return new Set<string>();

    const ancestors = new Set<string>();
    for (const entry of this.flattened()) {
      if (!matches.has(entry.department.id)) continue;
      for (const crumb of entry.breadcrumb) {
        if (crumb.id !== entry.department.id) {
          ancestors.add(crumb.id);
        }
      }
    }
    return ancestors;
  });

  readonly hasSearchMiss = computed(
    () =>
      this.normalizedQuery().length > 0 &&
      this.matchedDepartmentIds().size === 0 &&
      this.personMatches().length === 0,
  );

  readonly totalDepartmentCount = computed(() => this.flattened().length);

  readonly totalMemberCount = computed(() => {
    const uniqueIds = new Set<string>();
    for (const entry of this.flattened()) {
      for (const p of entry.department.leads) uniqueIds.add(p.memberId);
      for (const p of entry.department.members) uniqueIds.add(p.memberId);
    }
    if (uniqueIds.size > 0) return uniqueIds.size;
    return this.flattened().reduce((sum, entry) => sum + entry.department.memberCount, 0);
  });

  readonly isSingleRoot = computed(() => this.departments().length === 1);

  onSearchInput(event: Event): void {
    const value = (event.target as HTMLInputElement).value;
    this.searchQuery.set(value);
    if (!value.trim()) {
      this.highlightedPersonId.set(null);
    } else {
      this.interacted.emit();
    }
  }

  clearSearch(): void {
    this.searchQuery.set('');
    this.highlightedPersonId.set(null);
  }

  selectDepartment(departmentId: string): void {
    this.userSelectedId.set(departmentId);
    this.highlightedPersonId.set(null);
    this.expandAncestors(departmentId);
    this.interacted.emit();
  }

  selectPersonMatch(match: OrgPersonSearchMatch): void {
    this.userSelectedId.set(match.departmentId);
    this.highlightedPersonId.set(match.person.memberId);
    this.expandAncestors(match.departmentId);
    this.interacted.emit();
  }

  toggleExpand(departmentId: string): void {
    this.interacted.emit();
    this.collapsedIds.update((prev) => {
      const next = new Set(prev);
      if (next.has(departmentId)) {
        next.delete(departmentId);
      } else {
        next.add(departmentId);
      }
      return next;
    });
  }

  isExpanded(departmentId: string): boolean {
    if (this.ancestorOfMatchIds().has(departmentId)) {
      return true;
    }
    return !this.collapsedIds().has(departmentId);
  }

  isSelected(departmentId: string): boolean {
    return this.selectedDepartmentId() === departmentId;
  }

  isUserTeam(departmentId: string): boolean {
    return this.highlightTeamSet().has(departmentId);
  }

  isSearchMatch(departmentId: string): boolean {
    return this.matchedDepartmentIds().has(departmentId);
  }

  isDimmedBySearch(departmentId: string): boolean {
    return (
      this.normalizedQuery().length > 0 &&
      !this.matchedDepartmentIds().has(departmentId) &&
      !this.ancestorOfMatchIds().has(departmentId)
    );
  }

  primaryLeadSummary(dept: OrgChartDepartment): string {
    if (dept.leads.length === 0) return 'Department team';
    if (dept.leads.length === 1) return dept.leads[0].name;
    return `${dept.leads[0].name} +${dept.leads.length - 1}`;
  }

  primaryPerson(dept: OrgChartDepartment): OrgChartPerson | null {
    return dept.leads[0] ?? dept.members[0] ?? null;
  }

  nodeAvatars(dept: OrgChartDepartment): OrgChartPerson[] {
    const seen = new Set<string>();
    const list: OrgChartPerson[] = [];
    for (const person of [...dept.leads, ...dept.members]) {
      if (seen.has(person.memberId)) continue;
      seen.add(person.memberId);
      list.push(person);
      if (list.length >= 3) break;
    }
    return list;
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

  memberCountLabel(count: number): string {
    return `${count} ${count === 1 ? 'member' : 'members'}`;
  }

  private expandAncestors(departmentId: string): void {
    const entry = this.departmentById().get(departmentId);
    if (!entry) return;
    const ancestorIds = entry.breadcrumb
      .filter((c) => c.id !== departmentId)
      .map((c) => c.id);
    if (ancestorIds.length === 0) return;

    this.collapsedIds.update((prev) => {
      const next = new Set(prev);
      for (const id of ancestorIds) {
        next.delete(id);
      }
      return next;
    });
  }
}
