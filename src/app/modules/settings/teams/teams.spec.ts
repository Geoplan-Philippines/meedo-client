import { WritableSignal, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { ConfirmationService } from 'primeng/api';
import { of } from 'rxjs';
import { vi } from 'vitest';

import { AuthService } from '../../../core/auth/auth.service';
import { MemberDirectoryService } from '../../../core/members/member-directory.service';
import { Team, TeamMember } from './models/teams.model';
import { TeamsService } from './services/teams.service';
import { TeamChartStore } from './team-chart/team-chart-store';
import { Teams } from './teams';

const parentDept: Team = {
  id: 'team-ops',
  name: 'Operations',
  organizationId: 'org-1',
  createdAt: '2026-01-01',
  updatedAt: '2026-01-01',
  memberCount: 5,
  parentTeamId: null,
  parentTeam: null,
  description: 'Core operational units',
  welcomeMessage: 'Welcome to Operations',
  sortOrder: 1,
  leads: [{ userId: 'u1', name: 'Elena Cruz', email: 'elena@geoplan.test', image: null }],
};

const childDept: Team = {
  id: 'team-av',
  name: 'Audio Visual',
  organizationId: 'org-1',
  createdAt: '2026-01-02',
  updatedAt: '2026-01-02',
  memberCount: 3,
  parentTeamId: 'team-ops',
  parentTeam: { id: 'team-ops', name: 'Operations' },
  description: 'AV engineering and deployments',
  welcomeMessage: 'Welcome to AV!',
  sortOrder: 2,
  leads: [{ userId: 'u2', name: 'Marco Reyes', email: 'marco@geoplan.test', image: null }],
};

const avMembers: TeamMember[] = [
  {
    id: 'tm-1',
    teamId: 'team-av',
    userId: 'u2',
    createdAt: '2026-01-02',
    isLead: true,
    jobTitle: 'AV Lead',
    user: { id: 'u2', name: 'Marco Reyes', email: 'marco@geoplan.test', image: null },
  },
];

describe('Teams', () => {
  let component: Teams;
  let fixture: ComponentFixture<Teams>;

  const teamsService = {
    list: vi.fn(),
    listAll: vi.fn(),
    createTeam: vi.fn(),
    updateTeamDetails: vi.fn(),
    deleteTeam: vi.fn(),
    listTeamMembers: vi.fn(),
    addTeamMember: vi.fn(),
    removeTeamMember: vi.fn(),
    setTeamMemberLead: vi.fn(),
  };

  const memberDirectory = {
    list: vi.fn(),
  };

  beforeEach(async () => {
    // jsdom has no layout, so the chart's boxes never report a size.
    vi.stubGlobal('ResizeObserver', class { observe = vi.fn(); unobserve = vi.fn(); disconnect = vi.fn(); });
    teamsService.list.mockReset().mockReturnValue(
      of({ data: [parentDept, childDept], meta: { total: 2, page: 1, limit: 25, lastPage: 1 } }),
    );
    teamsService.listAll.mockReset().mockReturnValue(
      of({ data: [parentDept, childDept], meta: { total: 2, page: 1, limit: 50, lastPage: 1 } }),
    );
    teamsService.createTeam.mockReset().mockReturnValue(
      of({ id: 'team-new', name: 'Marketing', organizationId: 'org-1', createdAt: '2026-02-01', updatedAt: '2026-02-01' }),
    );
    teamsService.updateTeamDetails.mockReset().mockReturnValue(of(childDept));
    teamsService.deleteTeam.mockReset().mockReturnValue(of(undefined));
    teamsService.listTeamMembers.mockReset().mockReturnValue(of(avMembers));
    teamsService.addTeamMember.mockReset().mockReturnValue(
      of({
        id: 'tm-2',
        teamId: 'team-av',
        userId: 'u3',
        createdAt: '2026-02-01',
        isLead: false,
        user: { id: 'u3', name: 'Liza Tan', email: 'liza@geoplan.test', image: null },
      }),
    );
    teamsService.removeTeamMember.mockReset().mockReturnValue(of({ data: { teamId: 'team-av', userId: 'u2' } }));
    teamsService.setTeamMemberLead.mockReset().mockReturnValue(of({ ...avMembers[0], isLead: false }));

    memberDirectory.list.mockReset().mockReturnValue(
      of({
        data: [
          {
            id: 'm2',
            userId: 'u2',
            organizationId: 'org-1',
            role: 'member',
            createdAt: '2026-01-01',
            displayName: 'Marco Reyes',
            user: { id: 'u2', name: 'Marco Reyes', email: 'marco@geoplan.test', image: null },
          },
          {
            id: 'm3',
            userId: 'u3',
            organizationId: 'org-1',
            role: 'member',
            createdAt: '2026-01-03',
            displayName: 'Liza Tan',
            user: { id: 'u3', name: 'Liza Tan', email: 'liza@geoplan.test', image: null },
          },
        ],
        meta: { total: 2, page: 1, limit: 20, lastPage: 1 },
      }),
    );

    await TestBed.configureTestingModule({
      imports: [Teams],
      providers: [
        provideRouter([]),
        {
          provide: AuthService,
          useValue: {
            isAdmin: signal(true),
            organizationId: () => 'org-1',
          },
        },
        { provide: TeamsService, useValue: teamsService },
        { provide: MemberDirectoryService, useValue: memberDirectory },
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(Teams);
    component = fixture.componentInstance;
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
  });

  afterEach(() => vi.unstubAllGlobals());

  it('displays parent departments and department heads in the teams table', () => {
    const text = (fixture.nativeElement as HTMLElement).textContent ?? '';
    expect(text).toContain('Operations');
    expect(text).toContain('Elena Cruz');
    expect(text).toContain('Audio Visual');
    expect(text).toContain('Marco Reyes');
  });

  it('creates a team and follows up with updateTeamDetails when metadata is provided', () => {
    component.openCreateDialog();
    component.teamForm.patchValue({
      name: 'Marketing',
      parentTeamId: 'team-ops',
      sortOrder: 4,
      description: 'Brand & campaigns',
      welcomeMessage: 'Welcome to Marketing!',
    });

    component.saveTeam();

    expect(teamsService.createTeam).toHaveBeenCalledWith({
      name: 'Marketing',
      organizationId: 'org-1',
    });
    expect(teamsService.updateTeamDetails).toHaveBeenCalledWith('team-new', {
      parentTeamId: 'team-ops',
      description: 'Brand & campaigns',
      welcomeMessage: 'Welcome to Marketing!',
      sortOrder: 4,
    });
  });

  it('excludes self from parent options and calls updateTeamDetails when editing', async () => {
    component.openEditDialog(childDept);
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(component.parentTeamOptions().map((t) => t.id)).toEqual(['team-ops']);

    component.teamForm.patchValue({
      name: 'Audio Visual Systems',
      sortOrder: 3,
    });
    component.saveTeam();

    expect(teamsService.updateTeamDetails).toHaveBeenCalledWith('team-av', {
      name: 'Audio Visual Systems',
      parentTeamId: 'team-ops',
      description: 'AV engineering and deployments',
      welcomeMessage: 'Welcome to AV!',
      sortOrder: 3,
    });
  });

  it('manages team members and toggles department head status in the Members & Heads dialog', async () => {
    component.openMembersDialog(childDept);
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(teamsService.listTeamMembers).toHaveBeenCalledWith('team-av');
    expect(component.teamMembers().length).toBe(1);
    expect(component.availableOrgMembers().map((m) => m.userId)).toEqual(['u3']);

    component.toggleMemberLead(avMembers[0], false);
    expect(teamsService.setTeamMemberLead).toHaveBeenCalledWith('team-av', 'u2', false);

    component.selectedMemberUserId.set('u3');
    component.addSelectedMember();
    expect(teamsService.addTeamMember).toHaveBeenCalledWith('team-av', 'u3');

    component.removeMemberFromTeam(avMembers[0]);
    expect(teamsService.removeTeamMember).toHaveBeenCalledWith('team-av', 'u2');
  });

  describe('chart view', () => {
    const openChart = async () => {
      component.setView('chart');
      await fixture.whenStable();
    };

    it('shows the list first, and no chart for members', async () => {
      expect(component.view()).toBe('list');
      (TestBed.inject(AuthService).isAdmin as unknown as WritableSignal<boolean>).set(false);
      await openChart();
      expect(component.view()).toBe('list');
    });

    it('leaves the parent out when details are edited from the chart', async () => {
      await openChart();
      expect(component.view()).toBe('chart');
      component.openEditDialog(childDept);
      component.saveTeam();
      expect(teamsService.updateTeamDetails.mock.calls[0][1]).not.toHaveProperty('parentTeamId');
    });

    it('creates a team under the one it was started from', async () => {
      await openChart();
      component.openCreateDialog(parentDept);
      component.teamForm.patchValue({ name: 'Marketing' });
      component.saveTeam();
      expect(teamsService.updateTeamDetails).toHaveBeenCalledWith('team-new', expect.objectContaining({ parentTeamId: 'team-ops' }));
    });

    it('asks in a dialog before leaving with unsaved moves', async () => {
      const injector = fixture.debugElement.injector;
      const ask = vi.spyOn(injector.get(ConfirmationService), 'confirm');
      expect(component.confirmDiscardChanges()).toBe(true);
      expect(ask).not.toHaveBeenCalled();

      const store = injector.get(TeamChartStore);
      store.open();
      await fixture.whenStable();
      store.move('team-av', null);

      const stay = component.confirmDiscardChanges();
      ask.mock.lastCall![0].reject!();
      await expect(stay).resolves.toBe(false);

      const leave = component.confirmDiscardChanges();
      ask.mock.lastCall![0].accept!();
      await expect(leave).resolves.toBe(true);
    });
  });
});
