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
  jobTitle: 'System Developer', onboardingRequired: true, onboardingCompletedAt: '2026-01-05T08:00:00Z',
  user: { id: 'user-1', name: 'Ada', email: 'ada@example.com', image: null },
  deployments: [],
};

const deployedMember: OrgMember = {
  id: 'member-2', userId: 'user-2', organizationId: 'org-1', role: 'member', createdAt: '2026-01-02', displayName: 'Grace',
  onboardingRequired: true, onboardingCompletedAt: null,
  user: { id: 'user-2', name: 'Grace', email: 'grace@example.com', image: null },
  deployments: [{
    deploymentId: 'dep-1', deploymentName: 'GIS support 2026', clientId: 'client-1', clientName: 'Manila Electric Company', endDate: '2026-06-30',
  }],
};

const memberDetails: MemberDetails = {
  id: 'member-1', organizationId: 'org-1', userId: 'user-1', role: 'member', createdAt: '2026-01-01', teamId: null, team: null,
  jobTitle: 'System Developer', onboardingRequired: true, onboardingCompletedAt: '2026-01-05T08:00:00Z', isLead: false,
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
    uploadMemberPhoto: vi.fn(),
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
    users.uploadMemberPhoto.mockReset().mockReturnValue(of({ url: 'https://res.cloudinary.com/demo/avatar.jpg' }));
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

  it('shows who is deployed and until when, job titles, and onboarding statuses', () => {
    const rows = [...fixture.nativeElement.querySelectorAll('tbody tr')] as HTMLElement[];
    expect(rows[0].textContent).toContain('Internal');
    expect(rows[0].textContent).toContain('System Developer');
    expect(rows[0].textContent).toContain('Completed');
    expect(rows[1].textContent).toContain('Manila Electric Company · until Jun 30, 2026');
    expect(rows[1].textContent).toContain('Pending');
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

  it('shows the invite email error only after the email was edited and left, or on send', async () => {
    const settle = async () => { fixture.detectChanges(); await fixture.whenStable(); fixture.detectChanges(); };
    const error = () => !!document.querySelector('#invite-email-error');
    component.openInviteDialog();
    await settle();
    const email = document.querySelector('#invite-email') as HTMLInputElement;

    // The dialog focuses the email, so picking a role or team blurs it untouched.
    email.dispatchEvent(new Event('blur'));
    await settle();
    expect(error()).toBe(false);

    email.value = 'not-an-email';
    email.dispatchEvent(new Event('input'));
    email.dispatchEvent(new Event('blur'));
    await settle();
    expect(error()).toBe(true);

    component.openInviteDialog();
    await settle();
    expect(error()).toBe(false);
    component.sendInvite();
    await settle();
    expect(error()).toBe(true);
  });

  it('does not send an invite without a valid email', () => {
    component.openInviteDialog();
    component.inviteForm.patchValue({ email: 'not-an-email' });
    component.sendInvite();
    expect(users.inviteMember).not.toHaveBeenCalled();
    expect(component.isSendingInvite()).toBe(false);
  });

  it('sends an invite with a lowercase email, trimmed name, and optional job title', () => {
    component.openInviteDialog();
    component.inviteForm.patchValue({ email: 'Rene@Example.com', name: ' Rene ', jobTitle: ' Audio Visual Engineer ' });
    component.sendInvite();
    expect(users.inviteMember).toHaveBeenCalledWith({
      email: 'rene@example.com',
      role: 'member',
      name: 'Rene',
      teamId: undefined,
      jobTitle: 'Audio Visual Engineer',
    });
    expect(component.inviteLink()).toBe('https://meedo.test/accept/invite-1');
    expect(component.inviteEmailSent()).toBe(true);
    expect(component.isSendingInvite()).toBe(false);
  });

  it('saves an edit when the biometrics select was cleared to null and supports job title, department head, and orientation reset', () => {
    component.openEditDialog(member);
    expect(component.editMemberForm.controls.isLead.disabled).toBe(true);

    component.editMemberForm.patchValue({
      name: ' Ada ',
      jobTitle: ' Senior Developer ',
      employeeCode: ' E-2 ',
      teamId: 'team-1',
    });
    expect(component.editMemberForm.controls.isLead.enabled).toBe(true);
    component.editMemberForm.controls.isLead.setValue(true);
    component.editMemberForm.controls.resetOnboarding.setValue(true);
    component.editMemberForm.controls.biometricsId.setValue(null);
    component.saveMember();
    expect(users.updateMember).toHaveBeenCalledWith('member-1', {
      name: 'Ada',
      email: 'ada@example.com',
      employeeCode: 'E-2',
      biometricsId: null,
      teamId: 'team-1',
      jobTitle: 'Senior Developer',
      isLead: true,
      resetOnboarding: true,
      role: 'member',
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

  it('uploads a member photo to Cloudinary and empties the field when cleared', () => {
    component.openEditDialog(member);
    const file = new File(['img'], 'portrait.jpg', { type: 'image/jpeg' });
    const fakeInput = { files: [file], value: 'portrait.jpg' } as unknown as HTMLInputElement;
    component.onMemberPhotoSelect({ target: fakeInput } as unknown as Event);

    expect(users.uploadMemberPhoto).toHaveBeenCalledWith('member-1', file);
    expect(component.editMemberForm.controls.image.value).toBe('https://res.cloudinary.com/demo/avatar.jpg');

    component.clearMemberPhoto();
    expect(component.editMemberForm.controls.image.value).toBe('');
  });
});
