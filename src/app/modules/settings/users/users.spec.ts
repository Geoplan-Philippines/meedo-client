import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { of } from 'rxjs';
import { vi } from 'vitest';
import { AuthService } from '../../../core/auth/auth.service';
import { DeploymentsService } from '../../../core/deployments/deployments.service';
import { MemberDirectoryService, OrgMember } from '../../../core/members/member-directory.service';
import { TeamsService } from '../teams/services/teams.service';
import { MemberDetails } from './models/users.model';
import { UserService } from './services/user.service';

import { Users } from './users';

const member: OrgMember = {
  id: 'member-1', userId: 'user-1', organizationId: 'org-1', role: 'member', createdAt: '2026-01-01', displayName: 'Ada',
  user: { id: 'user-1', name: 'Ada', email: 'ada@example.com', image: null },
  deployments: [],
};

const deployedMember: OrgMember = {
  id: 'member-2', userId: 'user-2', organizationId: 'org-1', role: 'member', createdAt: '2026-01-02', displayName: 'Grace',
  user: { id: 'user-2', name: 'Grace', email: 'grace@example.com', image: null },
  deployments: [{
    deploymentId: 'dep-1', deploymentName: 'GIS support 2026', clientId: 'client-1', clientName: 'Manila Electric Company', endDate: '2026-06-30',
  }],
};

const memberDetails: MemberDetails = {
  id: 'member-1', organizationId: 'org-1', userId: 'user-1', role: 'member', createdAt: '2026-01-01', teamId: null, team: null,
  user: { id: 'user-1', name: 'Ada', email: 'ada@example.com', employeeCode: 'E-1', biometricsId: '42' },
};

describe('Users', () => {
  let component: Users;
  let fixture: ComponentFixture<Users>;
  const directory = { list: vi.fn() };
  const teams = { list: vi.fn() };
  const deployments = { getClientOptions: vi.fn() };
  const users = {
    getHikvisionUsers: vi.fn(),
    getMember: vi.fn(),
    updateMember: vi.fn(),
    inviteMember: vi.fn(),
    listInvitations: vi.fn(),
    cancelInvitation: vi.fn(),
    deactivateMember: vi.fn(),
  };

  beforeEach(async () => {
    directory.list.mockReset().mockReturnValue(of({ data: [member, deployedMember], meta: { total: 40, page: 1, limit: 25, lastPage: 2 } }));
    deployments.getClientOptions.mockReset().mockReturnValue(of([{ id: 'client-1', name: 'Manila Electric Company' }]));
    teams.list.mockReset().mockReturnValue(of({ data: [], meta: { total: 0, page: 1, limit: 20, lastPage: 0 } }));
    users.getHikvisionUsers.mockReset().mockReturnValue(of({ users: [], lastSyncedAt: null }));
    users.getMember.mockReset().mockReturnValue(of(memberDetails));
    users.updateMember.mockReset().mockReturnValue(of(memberDetails));
    users.inviteMember.mockReset().mockReturnValue(of({
      id: 'invite-1', email: 'rene@example.com', role: 'member', status: 'pending', expiresAt: '2026-12-20',
      acceptUrl: 'https://meedo.test/accept/invite-1', emailSent: true,
    }));
    users.listInvitations.mockReset().mockReturnValue(of([]));
    await TestBed.configureTestingModule({
      imports: [Users],
      providers: [
        provideRouter([]),
        { provide: AuthService, useValue: {
          organizationId: () => 'org-1',
          currentUser: () => ({ id: 'owner-user' }),
          getActiveMemberRole: () => of('owner'),
        } },
        { provide: UserService, useValue: users },
        { provide: MemberDirectoryService, useValue: directory },
        { provide: TeamsService, useValue: teams },
        { provide: DeploymentsService, useValue: deployments },
      ],
    })
    .compileComponents();

    fixture = TestBed.createComponent(Users);
    component = fixture.componentInstance;
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
  });

  it('asks for one page of members, newest first, and shows the total', () => {
    expect(directory.list).toHaveBeenCalledWith({ page: 1, limit: 25, sortField: 'createdAt', sortOrder: 'desc', deployment: '' });
    expect(fixture.nativeElement.textContent).toContain('Showing 1 to 25 of 40 users');
    expect(teams.list).not.toHaveBeenCalled();
  });

  it('takes the page, sort and search from the URL', async () => {
    await TestBed.inject(Router).navigateByUrl('/?page=2&sort=name&dir=asc&q=ada');
    fixture.detectChanges();
    await fixture.whenStable();
    expect(directory.list).toHaveBeenLastCalledWith({ page: 2, limit: 25, search: 'ada', sortField: 'name', sortOrder: 'asc', deployment: '' });
    expect(component.list.searchInput()).toBe('ada');
  });

  it('shows who is deployed and until when, and Internal for everyone else', () => {
    const rows = [...fixture.nativeElement.querySelectorAll('tbody tr')] as HTMLElement[];
    expect(rows[0].textContent).toContain('Internal');
    expect(rows[1].textContent).toContain('Manila Electric Company · until Jun 30, 2026');
  });

  it('filters by deployment through the URL', async () => {
    expect(component.deploymentFilterOptions().map((option) => option.label)).toEqual([
      'Everyone', 'Internal only', 'Deployed', 'Deployed to Manila Electric Company',
    ]);
    component.setDeploymentFilter('client-1');
    await fixture.whenStable();
    fixture.detectChanges();
    expect(directory.list).toHaveBeenLastCalledWith(expect.objectContaining({ page: 1, deployment: 'client-1' }));
  });

  it('does not load synced Hikvision users until the edit dialog opens', () => {
    expect(users.getHikvisionUsers).not.toHaveBeenCalled();
    component.openEditDialog(member);
    expect(users.getHikvisionUsers).toHaveBeenCalledTimes(1);
    expect(component.editDialogVisible()).toBe(true);
    expect(component.hasLoadedBiometricUsers()).toBe(true);
    expect(component.biometricUsersSyncedLabel()).toBeNull();
  });

  it('tracks the synced timestamp returned by the biometric directory endpoint', () => {
    const syncedAt = '2026-12-15T00:30:00.000Z';
    users.getHikvisionUsers.mockReturnValue(of({
      users: [{ employeeNo: '42', name: 'Ada', userType: 'normal', enabled: true, displayName: '42 - Ada' }],
      lastSyncedAt: syncedAt,
    }));
    component.openEditDialog(member);
    expect(component.biometricUsers()).toHaveLength(1);
    expect(component.biometricUsersLastSyncedAt()).toBe(syncedAt);
    expect(component.biometricUsersSyncedLabel()).toContain('Synced from device · ');
  });

  it('does not send an invite without a valid email', () => {
    component.openInviteDialog();
    component.inviteForm.patchValue({ email: 'not-an-email' });
    component.sendInvite();
    expect(users.inviteMember).not.toHaveBeenCalled();
    expect(component.isSendingInvite()).toBe(false);
  });

  it('sends an invite with a lowercase email and trimmed name, then shows the result', () => {
    component.openInviteDialog();
    component.inviteForm.patchValue({ email: 'Rene@Example.com', name: ' Rene ' });
    component.sendInvite();
    expect(users.inviteMember).toHaveBeenCalledWith({ email: 'rene@example.com', role: 'member', name: 'Rene', teamId: undefined });
    expect(component.inviteLink()).toBe('https://meedo.test/accept/invite-1');
    expect(component.inviteEmailSent()).toBe(true);
    expect(component.isSendingInvite()).toBe(false);
  });

  it('saves an edit when the biometrics select was cleared to null', () => {
    component.openEditDialog(member);
    component.editMemberForm.patchValue({ name: ' Ada ', employeeCode: ' E-2 ' });
    component.editMemberForm.controls.biometricsId.setValue(null);
    component.saveMember();
    expect(users.updateMember).toHaveBeenCalledWith('member-1', {
      name: 'Ada', email: 'ada@example.com', employeeCode: 'E-2', biometricsId: null, teamId: null, role: 'member',
    });
    expect(component.isSaving()).toBe(false);
    expect(component.editDialogVisible()).toBe(false);
  });

  it('asks for confirmation before promoting a member to admin', () => {
    component.openEditDialog(member);
    component.editMemberForm.controls.role.setValue('admin');
    component.saveMember();
    expect(users.updateMember).not.toHaveBeenCalled();
    expect(component.rolePromoteConfirmVisible()).toBe(true);

    component.confirmRolePromotion();
    expect(users.updateMember).toHaveBeenCalledWith('member-1', expect.objectContaining({ role: 'admin' }));
    expect(component.rolePromoteConfirmVisible()).toBe(false);
  });
});
