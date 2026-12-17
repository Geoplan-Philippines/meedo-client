import { HttpErrorResponse, provideHttpClient } from '@angular/common/http';
import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { ActivatedRoute, convertToParamMap, Navigation, provideRouter, Router } from '@angular/router';
import { Confirmation, ConfirmationService } from 'primeng/api';
import { BehaviorSubject, of, Subject } from 'rxjs';
import { vi } from 'vitest';

import { AuthService } from '../../../core/auth/auth.service';
import { NotificationsSocketService } from '../../../core/notifications/notifications-socket.service';
import { Team } from '../../settings/teams/models/teams.model';
import { MemberDirectoryService } from '../../../core/members/member-directory.service';
import { WorkspaceService } from '../../clients/services/workspace.service';
import { TicketCategory } from '../models/ticket-categories.model';
import { Ticket } from '../models/ticket.model';
import { ProjectsService } from '../services/projects.service';
import { StatusesService } from '../services/statuses.service';
import { TicketCategoriesService } from '../services/ticket-categories.service';
import { TicketDepartmentService } from '../services/ticket-department.service';
import { TicketsService } from '../services/tickets.service';
import { TicketRequesterSection } from '../ticket-requester-section/ticket-requester-section';
import { TicketThread } from '../ticket-thread/ticket-thread';
import { TicketDetail } from './ticket-detail';

const seed: Ticket = { id: 'ticket', title: 'Seeded confidential ticket', ticketNumber: 123456,
  organizationId: 'org', teamId: 'own', priority: 'HIGH', createdAt: '', updatedAt: '' };
const own = { id: 'own', name: 'Own department', organizationId: 'org' } as Team;
const bugFix: TicketCategory = { id: 'bug-fix', name: 'Bug Fix', titlePrefix: 'BUG', organizationId: 'org', createdAt: '', updatedAt: '' };
const improvement: TicketCategory = { id: 'improvement', name: 'Improvement', titlePrefix: 'IMPROV', organizationId: 'org', createdAt: '', updatedAt: '' };
const general: TicketCategory = { id: 'general', name: 'General', titlePrefix: null, organizationId: 'org', createdAt: '', updatedAt: '' };
const categories = [bugFix, improvement, general];

describe('TicketDetail department access', () => {
  let response: Subject<Ticket>;
  let update: ReturnType<typeof vi.fn>;
  let admin: boolean;
  let tracking: Record<'rotateTrackingLink' | 'revokeTrackingLink' | 'resendTrackingLink', ReturnType<typeof vi.fn>>;
  const queryParams = new BehaviorSubject(convertToParamMap({}));
  const emptyPage = { data: [], meta: { total: 0, page: 1, limit: 20, lastPage: 0 } };
  const directoryList = vi.fn(() => of(emptyPage));
  const projectSearch = vi.fn(() => of(emptyPage));

  beforeEach(async () => {
    response = new Subject<Ticket>();
    update = vi.fn(() => of(seed));
    admin = true;
    tracking = {
      rotateTrackingLink: vi.fn(() => of({ trackingToken: 'tok2', trackingRevokedAt: null, trackingUrl: '/track/tok2' })),
      revokeTrackingLink: vi.fn(() => of({ trackingToken: 'tok2', trackingRevokedAt: '2026-12-16', trackingUrl: null })),
      resendTrackingLink: vi.fn(() => of({ sent: true })),
    };
    queryParams.next(convertToParamMap({}));
    directoryList.mockClear();
    projectSearch.mockClear();
    await TestBed.configureTestingModule({ imports: [TicketDetail], providers: [provideRouter([]), provideHttpClient(),
      { provide: ActivatedRoute, useValue: {
        paramMap: of(convertToParamMap({ id: seed.id })), queryParamMap: queryParams, snapshot: { queryParamMap: queryParams.value },
      } },
      { provide: TicketsService, useValue: { getById: () => response, getAll: () => of({ data: [] }), updateTicket: update, ...tracking } },
      { provide: TicketDepartmentService, useValue: { load: () => of({ isAdmin: false, teams: [own] }) } },
      { provide: AuthService, useValue: { isAdmin: () => admin, organizationId: () => 'org', currentUser: () => ({ id: 'u' }) } },
      { provide: MemberDirectoryService, useValue: { list: directoryList } },
      { provide: WorkspaceService, useValue: { project: () => of(null) } },
      { provide: ProjectsService, useValue: { search: projectSearch } },
      { provide: StatusesService, useValue: { options: () => of([]) } },
      { provide: TicketCategoriesService, useValue: { options: () => of(categories) } },
      { provide: NotificationsSocketService, useValue: { categoryChanges: new Subject(), connected: signal(true) } },
    ] }).compileComponents();
    vi.spyOn(TestBed.inject(Router), 'getCurrentNavigation').mockReturnValue({ extras: { state: { ticket: seed } } } as unknown as Navigation);
  });

  for (const status of [403, 404]) {
    it(`clears seeded content and renders not available on ${status}`, async () => {
      const fixture = TestBed.createComponent(TicketDetail);
      expect(fixture.componentInstance.ticket()).toEqual(seed);
      response.error(new HttpErrorResponse({ status }));
      fixture.detectChanges();
      await fixture.whenStable();
      expect(fixture.componentInstance.ticket()).toBeNull();
      expect(fixture.nativeElement.textContent).toContain('Ticket not available');
      expect(fixture.nativeElement.textContent).not.toContain(seed.title);
      expect(fixture.nativeElement.querySelector('app-ticket-thread')).toBeNull();
    });
  }

  it('uses restricted detail team options and refuses a forged team selection', () => {
    const fixture = TestBed.createComponent(TicketDetail);
    expect(fixture.componentInstance.teams()).toEqual([own]);
    fixture.componentInstance.setTeam({ ...own, id: 'other' });
    expect(update).not.toHaveBeenCalled();
    fixture.componentInstance.setTeam(own);
    expect(update).toHaveBeenCalledWith(seed.id, { teamId: own.id });
    fixture.destroy();
  });

  for (const creator of [false, true]) {
    it(`renders ticket project and client as read-only context for a non-member ${creator ? 'creator' : 'assignee'}`, async () => {
      admin = false;
      const fixture = TestBed.createComponent(TicketDetail);
      response.next({ ...seed, createdById: creator ? 'u' : 'admin', projectId: 'private-project',
        project: { id: 'private-project', displayName: 'Restricted rollout', customerName: null, workOrderNumber: null,
          client: { displayName: 'Acme client', customerName: null } } });
      fixture.detectChanges();
      await fixture.whenStable();
      expect(fixture.nativeElement.textContent).toContain('Restricted rollout');
      expect(fixture.nativeElement.querySelector('[data-testid="ticket-client"]').textContent).toContain('Acme client');
      expect(fixture.nativeElement.querySelector('[aria-label="Ticket project"]').disabled).toBe(true);
      expect(fixture.componentInstance.projectOptions()).toEqual([]);
      expect(fixture.componentInstance.canEditProject()).toBe(false);
      fixture.componentInstance.clearProject();
      expect(update).not.toHaveBeenCalled();
      expect(fixture.nativeElement.querySelector('a[href*="private-project"]')).toBeNull();
      fixture.destroy();
    });
  }

  it('links back to the list the ticket was opened from', async () => {
    const fixture = TestBed.createComponent(TicketDetail);
    response.next(seed);
    fixture.detectChanges();
    await fixture.whenStable();
    const back = fixture.nativeElement.querySelector('.crumbs .crumb-link') as HTMLAnchorElement;
    expect(back.textContent).toBe('Tickets');
    expect(back.getAttribute('href')).toBe('/tickets');

    queryParams.next(convertToParamMap({ from: 'my' }));
    fixture.detectChanges();
    expect(back.textContent).toBe('My tickets');
    expect(back.getAttribute('href')).toBe('/tickets?assignee=me');
    fixture.destroy();
  });

  it('searches assignees within the ticket team on the server only when the picker opens', async () => {
    const fixture = TestBed.createComponent(TicketDetail);
    response.next(seed);
    fixture.detectChanges();
    await fixture.whenStable();
    expect(directoryList).not.toHaveBeenCalled();
    expect(projectSearch).not.toHaveBeenCalled();
    fixture.componentInstance.assignees.open();
    fixture.componentInstance.projectPicker.open();
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(directoryList).toHaveBeenCalledWith({ page: 1, limit: 20, sortField: 'name', sortOrder: 'asc', teamId: 'own' });
    expect(projectSearch).toHaveBeenCalledWith({ page: 1, limit: 20 });
    fixture.destroy();
  });

  it('swaps the bracketed prefix when the category changes, and removes it for a category without one', async () => {
    const fixture = TestBed.createComponent(TicketDetail);
    const prefixed = { ...seed, title: '[BUG] Login fails', categoryId: 'bug-fix', appliedTitlePrefix: 'BUG' };
    response.next(prefixed);
    fixture.detectChanges();
    await fixture.whenStable();
    update.mockReturnValueOnce(of({ ...prefixed, title: '[IMPROV] Login fails', categoryId: 'improvement', appliedTitlePrefix: 'IMPROV' }));
    fixture.componentInstance.setCategory(improvement);
    expect(update).toHaveBeenLastCalledWith(seed.id, { categoryId: 'improvement' });
    expect(fixture.componentInstance.ticket()?.title).toBe('[IMPROV] Login fails');

    update.mockReturnValueOnce(of({ ...prefixed, title: 'Login fails', categoryId: 'general', appliedTitlePrefix: null }));
    fixture.componentInstance.setCategory(general);
    expect(fixture.componentInstance.ticket()).toMatchObject({ title: 'Login fails', appliedTitlePrefix: null });
    fixture.destroy();
  });

  it('renders all ticket properties directly without a scrollable mobile chip bar', async () => {
    const fixture = TestBed.createComponent(TicketDetail);
    response.next(seed);
    fixture.detectChanges();
    await fixture.whenStable();
    const host: HTMLElement = fixture.nativeElement;

    expect(host.querySelector('.prop-chips')).toBeNull();
    const panel = host.querySelector('#ticket-properties');
    expect(panel).not.toBeNull();
    expect(panel?.textContent).toContain('Status');
    expect(panel?.textContent).toContain('Priority');
    expect(panel?.textContent).toContain('Assignees');
    expect(panel?.textContent).toContain('Project');
    expect(panel?.textContent).toContain('Due date');
    fixture.destroy();
  });

  describe('client tickets', () => {
    const external: Ticket = { ...seed, source: 'EXTERNAL', clientId: 'c1',
      client: { id: 'c1', customerName: 'MERALCO', displayName: 'Meralco' },
      requesterName: 'Maria Santos', requesterEmail: 'maria@client.test',
      trackingToken: 'tok', trackingUrl: '/track/tok', trackingRevokedAt: null };
    const show = async (ticket: Ticket) => {
      const fixture = TestBed.createComponent(TicketDetail);
      response.next(ticket);
      fixture.detectChanges();
      await fixture.whenStable();
      fixture.detectChanges();
      return fixture;
    };
    const section = (fixture: ComponentFixture<TicketDetail>) => fixture.debugElement.query(By.directive(TicketRequesterSection));
    const button = (fixture: ComponentFixture<TicketDetail>, label: string) =>
      [...section(fixture).nativeElement.querySelectorAll('button')].find((item: HTMLElement) => item.textContent?.trim() === label) as HTMLButtonElement;

    it('shows the requester, the badge and the client of a ticket without a project', async () => {
      const fixture = await show(external);
      const host: HTMLElement = fixture.nativeElement;
      expect(host.querySelector('#ticket-properties app-ticket-requester-section')?.textContent).toContain('Maria Santos');
      expect(host.querySelector('app-ticket-requester-section .ds-mono')?.textContent).toBe('maria@client.test');
      expect(host.querySelector('[data-testid="tracking-status"]')?.textContent).toContain('Active');
      expect(host.querySelector('.source-badge')?.textContent).toContain('Client');
      expect(host.querySelector('[data-testid="ticket-client"]')?.textContent).toContain('Meralco');
      expect(fixture.debugElement.query(By.directive(TicketThread)).componentInstance.isExternal()).toBe(true);
      fixture.destroy();
    });

    it('leaves all of that out of internal tickets', async () => {
      const fixture = await show(seed);
      expect(section(fixture)).toBeNull();
      expect(fixture.nativeElement.querySelector('.source-badge')).toBeNull();
      expect(fixture.debugElement.query(By.directive(TicketThread)).componentInstance.isExternal()).toBe(false);
      fixture.destroy();
    });

    it('rotates, revokes and resends the tracking link, and shows the new state at once', async () => {
      const fixture = await show(external);
      const confirmations: Confirmation[] = [];
      const confirmation = section(fixture).injector.get(ConfirmationService);
      vi.spyOn(confirmation, 'confirm').mockImplementation((options) => { confirmations.push(options); return confirmation; });

      button(fixture, 'Resend email').click();
      expect(tracking.resendTrackingLink).toHaveBeenCalledWith(seed.id);

      button(fixture, 'Rotate link').click();
      expect(tracking.rotateTrackingLink).not.toHaveBeenCalled();
      confirmations[0].accept?.();
      expect(tracking.rotateTrackingLink).toHaveBeenCalledWith(seed.id);
      expect(fixture.componentInstance.ticket()).toMatchObject({ trackingToken: 'tok2', trackingUrl: '/track/tok2' });

      fixture.detectChanges();
      button(fixture, 'Revoke').click();
      confirmations[1].accept?.();
      expect(tracking.revokeTrackingLink).toHaveBeenCalledWith(seed.id);
      fixture.detectChanges();
      expect(fixture.nativeElement.querySelector('[data-testid="tracking-status"]').textContent).toContain('Revoked');
      expect(button(fixture, 'Copy link')).toBeUndefined();
      expect(button(fixture, 'Resend email')).toBeUndefined();
      expect(button(fixture, 'Create new link').disabled).toBe(false);
      fixture.destroy();
    });

    it('lets someone who cannot edit copy the link but not change it', async () => {
      admin = false;
      const fixture = await show({ ...external, createdById: 'someone-else' });
      expect(button(fixture, 'Copy link').disabled).toBe(false);
      for (const label of ['Resend email', 'Rotate link', 'Revoke']) expect(button(fixture, label).disabled).toBe(true);
      fixture.destroy();
    });
  });
});
