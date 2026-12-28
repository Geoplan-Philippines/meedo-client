import { provideHttpClient } from '@angular/common/http';
import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { Observable, of, Subject } from 'rxjs';
import { vi } from 'vitest';

import { By } from '@angular/platform-browser';
import { AuthService } from '../../core/auth/auth.service';
import { MarkdownEditor } from '../../shared/ui/markdown-editor/markdown-editor';
import { DRAFT_SAVE_DELAY_MS } from '../../core/drafts/draft-storage';
import { NotificationsSocketService } from '../../core/notifications/notifications-socket.service';
import { TicketCategory, TicketCategoryEvent } from './models/ticket-categories.model';
import { TicketCategoryDialog } from './ticket-category-dialog/ticket-category-dialog';
import { ActiveMember, MemberDirectoryService, OrgMember } from '../../core/members/member-directory.service';
import { WorkspaceService } from '../clients/services/workspace.service';
import { Ticket, TicketFacets } from './models/ticket.model';
import { ProjectRecord } from './models/projects.model';
import { ProjectsService } from './services/projects.service';
import { StatusesService } from './services/statuses.service';
import { TicketCategoriesService } from './services/ticket-categories.service';
import { TicketsService } from './services/tickets.service';
import { TicketDepartmentService, TicketDepartmentOptions } from './services/ticket-department.service';
import { ClientOption } from '../settings/customers/models/client.model';
import { TicketClientFields } from './ticket-client-fields/ticket-client-fields';
import { Tickets } from './tickets';
import { TICKET_TITLE_MAX_LENGTH, TICKET_DESCRIPTION_MAX_LENGTH } from './tickets.constants';

const member: OrgMember = {
  id: 'org-member-id', userId: 'session-user-id', organizationId: 'org-id',
  role: 'member', createdAt: '2026-01-01', displayName: 'QA Member',
  user: { id: 'session-user-id', name: 'QA Member', email: 'qa@example.com', image: null },
};
const activeMember: ActiveMember = { id: member.id, userId: member.userId, organizationId: member.organizationId, role: 'member' };
const ticket: Ticket = {
  id: 'ticket-id', title: 'Ticket', ticketNumber: 123456, priority: 'MEDIUM',
  organizationId: 'org-id', createdAt: '2026-10-16T00:00:00Z', updatedAt: '2026-10-16T00:00:00Z',
};
const facets: TicketFacets = {
  views: { all: 0, open: 0, closed: 0 }, statuses: [], priorities: [],
};
const category = (id: string, name: string, titlePrefix: string | null): TicketCategory => ({
  id, name, titlePrefix, organizationId: 'org-id', createdAt: '', updatedAt: '',
});
const bugFix = category('bug-fix', 'Bug Fix', 'BUG');
const improvement = category('improvement', 'Improvement', 'IMPROV');
const page = <T>(data: T[], total = data.length) => ({ statusCode: 200, message: 'Success', data, meta: { total, page: 1, limit: 25, lastPage: Math.ceil(total / 25) } });

// The page renders many PrimeNG components (tabs, select button, icon field, paginator, dialogs),
// which jsdom renders slowly, so this file allows 15 s per test.
describe('Tickets', { timeout: 15_000 }, () => {
  let component: Tickets;
  let fixture: ComponentFixture<Tickets>;
  let service: {
    getAll: ReturnType<typeof vi.fn<TicketsService['getAll']>>;
    getFacets: ReturnType<typeof vi.fn<TicketsService['getFacets']>>;
    getById: ReturnType<typeof vi.fn>;
    createTicket: ReturnType<typeof vi.fn<TicketsService['createTicket']>>;
    updateTicket: ReturnType<typeof vi.fn<TicketsService['updateTicket']>>;
  };
  let department: TicketDepartmentOptions;
  let directory: { list: ReturnType<typeof vi.fn>; activeMember: ReturnType<typeof vi.fn<() => Observable<ActiveMember | null>>> };
  let workspace: { project: ReturnType<typeof vi.fn<(id: string) => Observable<ProjectRecord | null>>>; client: ReturnType<typeof vi.fn> };
  let projects: { search: ReturnType<typeof vi.fn>; invalidate: ReturnType<typeof vi.fn> };
  const admin = signal(true);
  let categoryChanges: Subject<TicketCategoryEvent>;
  let categoriesApi: { options: ReturnType<typeof vi.fn>; create: ReturnType<typeof vi.fn>; update: ReturnType<typeof vi.fn> };

  const settle = async () => {
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
  };

  /** Rebuilds the component so it reads the current URL and services on init. */
  const recreate = async () => {
    fixture.destroy();
    fixture = TestBed.createComponent(Tickets);
    component = fixture.componentInstance;
    await settle();
  };

  beforeEach(async () => {
    localStorage.clear();
    categoryChanges = new Subject();
    categoriesApi = { options: vi.fn().mockReturnValue(of([])), create: vi.fn().mockReturnValue(of(bugFix)), update: vi.fn() };
    department = { isAdmin: true, teams: [] };
    directory = {
      list: vi.fn().mockReturnValue(of(page([member]))),
      activeMember: vi.fn<() => Observable<ActiveMember | null>>().mockReturnValue(of(activeMember)),
    };
    workspace = { project: vi.fn<(id: string) => Observable<ProjectRecord | null>>().mockReturnValue(of(null)), client: vi.fn() };
    projects = { search: vi.fn().mockReturnValue(of(page([]))), invalidate: vi.fn() };
    admin.set(true);
    service = {
      getAll: vi.fn<TicketsService['getAll']>().mockReturnValue(of({ ...page([] as Ticket[], 100) })),
      getFacets: vi.fn<TicketsService['getFacets']>().mockReturnValue(of(facets)),
      getById: vi.fn().mockReturnValue(of(ticket)),
      createTicket: vi.fn<TicketsService['createTicket']>().mockReturnValue(of(ticket)),
      updateTicket: vi.fn<TicketsService['updateTicket']>().mockReturnValue(of(ticket)),
    };
    await TestBed.configureTestingModule({
      imports: [Tickets],
      providers: [
        provideRouter([]), provideHttpClient(),
        { provide: TicketsService, useValue: service },
        { provide: TicketDepartmentService, useValue: { load: () => of(department) } },
        { provide: AuthService, useValue: {
          isAdmin: admin, currentUser: () => ({ id: member.userId }), organizationId: () => member.organizationId,
        } },
        { provide: MemberDirectoryService, useValue: directory },
        { provide: WorkspaceService, useValue: workspace },
        { provide: ProjectsService, useValue: projects },
        { provide: StatusesService, useValue: { options: () => of([]) } },
        { provide: TicketCategoriesService, useValue: categoriesApi },
        { provide: NotificationsSocketService, useValue: { categoryChanges, connected: signal(true) } },
      ],
    }).compileComponents();
    fixture = TestBed.createComponent(Tickets);
    component = fixture.componentInstance;
    await settle();
  });

  it('should create and resolve the organization Member ID', () => {
    expect(component).toBeTruthy();
    expect(component.currentMemberId()).toBe(member.id);
    const button = fixture.nativeElement.querySelector('.my-issues-toggle') as HTMLButtonElement;
    expect(button.textContent).toContain('My tickets');
    expect(button.getAttribute('aria-pressed')).toBe('false');
  });

  it('asks the API for one page of open tickets, newest first, and loads no project or member lists up front', () => {
    expect(service.getAll).toHaveBeenCalledWith(expect.objectContaining({
      page: 1, limit: 25, view: 'open', sortField: 'createdAt', sortOrder: 'desc', assigneeId: undefined,
    }));
    expect(fixture.nativeElement.textContent).toContain('Showing 1 to 25 of 100 tickets');
    expect(projects.search).not.toHaveBeenCalled();
    expect(directory.list).not.toHaveBeenCalled();
  });

  it('takes tab, facets, search, sort and page from the URL', async () => {
    await TestBed.inject(Router).navigateByUrl('/?tab=open&status=s1&priority=HIGH&team=t1&team=t2&q=inspection&page=3&sort=dueDate&dir=asc');
    await settle();
    expect(service.getAll).toHaveBeenLastCalledWith(expect.objectContaining({
      page: 3, view: 'open', search: 'inspection', ticketStatusId: ['s1'], priority: ['HIGH'],
      teamId: ['t1', 't2'], sortField: 'dueDate', sortOrder: 'asc',
    }));
    expect(service.getFacets).toHaveBeenLastCalledWith({
      view: 'open', search: 'inspection', teamId: ['t1', 't2'], assigneeId: undefined, projectId: undefined,
    });
    expect(component.list.searchInput()).toBe('inspection');
  });

  it('renders project and client from the ticket response without a project list', async () => {
    service.getAll.mockReturnValue(of(page([{ ...ticket, project: { id: 'restricted', displayName: 'Restricted rollout',
      workOrderNumber: null, customerName: null, client: { displayName: 'Acme client', customerName: null } } }])));
    await recreate();
    expect(fixture.nativeElement.querySelector('.project-cell').textContent).toContain('Restricted rollout');
    expect(fixture.nativeElement.querySelector('[data-testid="ticket-client"]').textContent).toContain('Acme client');
    expect(fixture.nativeElement.querySelector('.project-cell a')).toBeNull();
  });

  it('keeps a non-member creator project read-only in the edit dialog and omits its link from PATCH', async () => {
    admin.set(false);
    workspace.project.mockReturnValue(of(null));
    component.openEditDialog({ ...ticket, createdById: member.userId, projectId: 'restricted',
      project: { id: 'restricted', displayName: 'Restricted rollout', workOrderNumber: null, customerName: null,
        client: { displayName: 'Acme client', customerName: null } } });
    await settle();
    expect(workspace.project).toHaveBeenCalledWith('restricted');
    expect(component.editProjectReadOnly()).toBe(true);
    const context = fixture.nativeElement.querySelector('[data-testid="edit-ticket-project-context"]');
    expect(context.textContent).toContain('Restricted rollout');
    expect(context.textContent).toContain('Acme client');
    expect(fixture.nativeElement.querySelector('#edit-ticket-project')).toBeNull();
    component.updateTicket();
    expect(service.updateTicket).toHaveBeenCalledWith(ticket.id, expect.objectContaining({ projectId: undefined }));
  });

  it('lets a member edit the project of a ticket on one of their own projects', async () => {
    admin.set(false);
    workspace.project.mockReturnValue(of({ id: 'own', name: 'Own project' } as ProjectRecord));
    component.openEditDialog({ ...ticket, createdById: member.userId, projectId: 'own',
      project: { id: 'own', displayName: 'Own project', workOrderNumber: null, customerName: null } });
    await settle();
    expect(component.editProjectReadOnly()).toBe(false);
    expect(component.editProjectOptions().map((option) => option.id)).toEqual(['own']);
  });

  it('searches projects and assignees on the server when the compose pickers open', async () => {
    component.openCreateDialog();
    component.composeProjects.open();
    component.composeAssignees.open();
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(projects.search).toHaveBeenCalledWith({ page: 1, limit: 20 });
    expect(directory.list).toHaveBeenCalledWith({ page: 1, limit: 20, sortField: 'name', sortOrder: 'asc', teamId: undefined });
    fixture.detectChanges();
    component.toggleAssigneeValue(member.id);
    expect(component.selectedAssignees()).toEqual([member]);
  });

  it('lets members create without a department and keeps existing department clearing protected in edit', () => {
    const own = { id: 'own-team', name: 'Own department', organizationId: 'org-id' } as never;
    department = { isAdmin: false, teams: [own] }; component.loadDropdowns(); component.ticketForm.controls.title.setValue('Example member ticket');
    expect(component.ticketForm.controls.teamId.hasError('required')).toBe(false);
    component.saveTicket(); expect(service.createTicket).toHaveBeenCalledWith(expect.objectContaining({ assigneeIds: undefined }));
    component.setTeamValue('foreign-team'); expect(component.ticketForm.controls.teamId.value).toBe('');
    component.setTeamValue('own-team'); component.setTeamValue('own-team'); expect(component.ticketForm.controls.teamId.value).toBe('');
    component.openEditDialog({ ...ticket, teamId: 'own-team' }); component.editTicketForm.controls.teamId.setValue(''); component.updateTicket(); expect(service.updateTicket).not.toHaveBeenCalled();
  });

  it('keeps the department empty state while allowing an independent member ticket', async () => {
    department = { isAdmin: false, teams: [] }; component.loadDropdowns(); await settle();
    expect(component.noDepartments()).toBe(true); expect(fixture.nativeElement.textContent).toContain('You are not assigned to a department.');
    expect(fixture.nativeElement.querySelector('.add-btn').disabled).toBe(false);
    component.ticketForm.controls.title.setValue('Example independent work'); component.saveTicket(); expect(service.createTicket).toHaveBeenCalled();
  });

  it('rejects whitespace-only titles and over-limit fields in both create and edit submission paths', () => {
    component.openEditDialog(ticket);
    for (const form of [component.ticketForm, component.editTicketForm]) {
      form.controls.title.setValue(' \t\n ');
      expect(form.controls.title.hasError('required')).toBe(true);
    }
    component.saveTicket(); component.updateTicket();
    expect(service.createTicket).not.toHaveBeenCalled();
    expect(service.updateTicket).not.toHaveBeenCalled();
    for (const form of [component.ticketForm, component.editTicketForm]) {
      form.controls.title.setValue('x'.repeat(TICKET_TITLE_MAX_LENGTH + 1));
      expect(form.invalid).toBe(true);
      form.controls.title.setValue('Title');
      form.controls.description.setValue('x'.repeat(TICKET_DESCRIPTION_MAX_LENGTH + 1));
      expect(form.invalid).toBe(true);
    }
    component.saveTicket(); component.updateTicket();
    expect(service.createTicket).not.toHaveBeenCalled();
    expect(service.updateTicket).not.toHaveBeenCalled();
  });

  it('accepts the exact limits and trims valid create/edit payloads', () => {
    const title = 'x'.repeat(TICKET_TITLE_MAX_LENGTH);
    const description = 'd'.repeat(TICKET_DESCRIPTION_MAX_LENGTH);
    component.ticketForm.patchValue({ title, description });
    expect(component.canCreate()).toBe(true);
    component.saveTicket();
    expect(service.createTicket).toHaveBeenCalledWith(expect.objectContaining({ title, description }));
    component.openEditDialog(ticket);
    component.editTicketForm.patchValue({ title: '  Edited title  ', description: '  Description  ' });
    component.updateTicket();
    expect(service.updateTicket).toHaveBeenCalledWith(ticket.id, expect.objectContaining({ title: 'Edited title', description: 'Description' }));
  });

  it('wires create/edit native limits, counters, and whitespace errors to their inputs', async () => {
    component.openCreateDialog();
    component.ticketForm.controls.title.setValue(' '.repeat(3));
    await settle();
    const title = fixture.nativeElement.querySelector('.compose-title') as HTMLInputElement;
    expect(title.maxLength).toBe(TICKET_TITLE_MAX_LENGTH);
    expect(title.getAttribute('aria-describedby')).toBe('create-title-feedback');
    expect(fixture.nativeElement.querySelector('#create-title-feedback').textContent).toContain('Title cannot be blank');
    expect(component.canCreate()).toBe(false);
    component.closeCreateDialog(); component.openEditDialog(ticket);
    await settle();
    expect((fixture.nativeElement.querySelector('#edit-ticket-title') as HTMLInputElement).maxLength).toBe(TICKET_TITLE_MAX_LENGTH);
    const description = fixture.debugElement.query(By.css('#edit-ticket-form app-markdown-editor')).componentInstance as MarkdownEditor;
    expect(description.maxLength()).toBe(TICKET_DESCRIPTION_MAX_LENGTH);
  });

  it('edits the description as formatted markdown and saves what the editor emits', async () => {
    component.openEditDialog({ ...ticket, description: '## Scope\n\n- [x] Done' });
    await settle();
    const form = fixture.nativeElement.querySelector('#edit-ticket-form') as HTMLElement;
    expect(form.querySelector('textarea')).toBeNull();
    expect(form.querySelector('h2')?.textContent).toBe('Scope');
    expect(form.querySelector<HTMLInputElement>('input[type="checkbox"]')?.checked).toBe(true);

    fixture.debugElement.query(By.css('#edit-ticket-form app-markdown-editor')).triggerEventHandler('contentChange', '## New scope');
    form.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', ctrlKey: true, bubbles: true, cancelable: true }));
    expect(service.updateTicket).toHaveBeenCalledExactlyOnceWith(ticket.id, expect.objectContaining({ description: '## New scope' }));
  });

  it.each([
    ['Create', () => component.openCreateDialog(), () => component.createDialogVisible(), '.ticket-compose'],
    ['Edit', () => component.openEditDialog(ticket), () => component.editDialogVisible(), '.p-dialog:has(#edit-ticket-form)'],
  ] as const)('closes the %s dialog on Esc, opens it again, and names its close button', async (_, open, isOpen, selector) => {
    for (let round = 0; round < 2; round++) {
      open();
      await settle();
      expect(document.querySelector(`${selector} .p-dialog-close-button`)?.getAttribute('aria-label')).toBe('Close');

      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
      expect(isOpen()).toBe(false);
      await vi.waitFor(() => expect(document.querySelector(selector)).toBeNull());
    }
  });

  it('moves from Title to Description on Enter and creates the ticket on Ctrl or Cmd+Enter only', async () => {
    component.openCreateDialog();
    component.ticketForm.controls.title.setValue('Broken login');
    await settle();
    const title = fixture.nativeElement.querySelector('.compose-title') as HTMLInputElement;
    const press = (init: KeyboardEventInit) => {
      const event = new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true, ...init });
      title.dispatchEvent(event);
      return event;
    };

    for (const init of [{}, { shiftKey: true }]) {
      title.focus();
      // Cancelling the key is what keeps the browser from submitting a form with one text field.
      expect(press(init).defaultPrevented).toBe(true);
      expect(document.activeElement?.getAttribute('aria-label')).toBe('Ticket description');
    }
    title.focus();
    expect(press({ isComposing: true }).defaultPrevented).toBe(false);
    expect(document.activeElement).toBe(title);
    expect(service.createTicket).not.toHaveBeenCalled();

    press({ metaKey: true });
    expect(service.createTicket).toHaveBeenCalledTimes(1);
  });

  it('asks for a title only after it was edited and left, or on submit', async () => {
    component.openCreateDialog();
    await settle();
    const title = fixture.nativeElement.querySelector('.compose-title') as HTMLInputElement;
    const error = () => fixture.nativeElement.querySelector('#create-title-feedback').textContent.includes('cannot be blank');

    // The dialog focuses the title, so opening a property chip blurs it untouched.
    title.dispatchEvent(new Event('blur'));
    await settle();
    expect(error()).toBe(false);
    expect(title.getAttribute('aria-invalid')).toBe('false');

    for (const value of ['Draft', '']) { title.value = value; title.dispatchEvent(new Event('input')); }
    await settle();
    expect(error()).toBe(false);
    title.dispatchEvent(new Event('blur'));
    await settle();
    expect(error()).toBe(true);

    component.discardDraft();
    await settle();
    expect(error()).toBe(false);
    component.saveTicket();
    await settle();
    expect(error()).toBe(true);
    expect(service.createTicket).not.toHaveBeenCalled();
  });

  it('switches List / Board in the URL, preserves other params, and follows navigation', async () => {
    const router = TestBed.inject(Router);
    expect(component.layout()).toBe('list');
    await router.navigateByUrl('/?keep=1');
    await settle();
    const boardButton = Array.from(fixture.nativeElement.querySelectorAll('[aria-label="Ticket layout"] [role="button"]'))
      .find((element) => (element as HTMLElement).textContent?.includes('Board')) as HTMLElement;
    boardButton.click();
    await settle();
    expect(router.parseUrl(router.url).queryParams).toEqual({ keep: '1', view: 'board' });
    expect(component.layout()).toBe('board');
    expect(fixture.nativeElement.querySelector('app-tickets-board')).toBeTruthy();
    expect(fixture.nativeElement.querySelector('p-table')).toBeNull();
    component.setLayout('list');
    await settle();
    expect(router.parseUrl(router.url).queryParams).toEqual({ keep: '1' });
    expect(fixture.nativeElement.querySelector('p-table')).toBeTruthy();
    await router.navigateByUrl('/?view=board');
    await recreate();
    expect(component.layout()).toBe('board');
    expect(fixture.nativeElement.querySelector('app-tickets-board')).toBeTruthy();
  });

  it('toggles My tickets for both requests, keeps filters and goes back to page 1', async () => {
    const router = TestBed.inject(Router);
    await router.navigateByUrl('/?tab=open&status=status-id&priority=HIGH&team=team-1&team=team-2&q=inspection&page=3');
    await settle();
    expect(service.getAll).toHaveBeenLastCalledWith(expect.objectContaining({ page: 3 }));

    const button = fixture.nativeElement.querySelector('.my-issues-toggle') as HTMLButtonElement;
    button.click();
    await settle();
    expect(router.parseUrl(router.url).queryParams).toEqual({
      tab: 'open', status: 'status-id', priority: 'HIGH', team: ['team-1', 'team-2'], q: 'inspection', assignee: 'me',
    });
    expect(service.getAll).toHaveBeenLastCalledWith(expect.objectContaining({
      page: 1, assigneeId: member.id, view: 'open', search: 'inspection',
      teamId: ['team-1', 'team-2'], ticketStatusId: ['status-id'], priority: ['HIGH'],
    }));
    expect(service.getFacets).toHaveBeenLastCalledWith({
      view: 'open', search: 'inspection', teamId: ['team-1', 'team-2'], assigneeId: member.id, projectId: undefined,
    });
    expect(button.getAttribute('aria-pressed')).toBe('true');

    button.click();
    await settle();
    expect(router.parseUrl(router.url).queryParams['assignee']).toBeUndefined();
    expect(service.getAll).toHaveBeenLastCalledWith(expect.objectContaining({ page: 1, assigneeId: undefined }));
    expect(service.getFacets).toHaveBeenLastCalledWith(expect.objectContaining({ assigneeId: undefined }));
    expect(button.getAttribute('aria-pressed')).toBe('false');
  });

  it('follows the sidebar between My tickets (?assignee=me) and Tickets without a remount', async () => {
    const router = TestBed.inject(Router);
    await router.navigateByUrl('/?assignee=me');
    await settle();
    expect(component.myIssues()).toBe(true);
    expect(service.getAll).toHaveBeenLastCalledWith(expect.objectContaining({ page: 1, assigneeId: member.id }));
    expect(service.getFacets).toHaveBeenLastCalledWith(expect.objectContaining({ assigneeId: member.id }));

    await router.navigateByUrl('/');
    await settle();
    expect(component.myIssues()).toBe(false);
    expect(service.getAll).toHaveBeenLastCalledWith(expect.objectContaining({ page: 1, assigneeId: undefined }));
    expect(service.getFacets).toHaveBeenLastCalledWith(expect.objectContaining({ assigneeId: undefined }));
  });

  it('opens from ?assignee=me and waits for the member ID instead of loading every ticket first', async () => {
    const router = TestBed.inject(Router);
    const member$ = new Subject<ActiveMember | null>();
    directory.activeMember.mockReturnValue(member$);
    await router.navigateByUrl('/?assignee=me');
    service.getAll.mockClear();
    service.getFacets.mockClear();
    fixture.destroy();
    fixture = TestBed.createComponent(Tickets);
    component = fixture.componentInstance;
    fixture.detectChanges();
    expect(component.myIssues()).toBe(true);
    expect(component.awaitingMember()).toBe(true);
    expect(service.getAll).not.toHaveBeenCalled();
    expect(service.getFacets).not.toHaveBeenCalled();

    member$.next(activeMember);
    member$.complete();
    await settle();
    expect(service.getAll).toHaveBeenCalled();
    expect(service.getAll.mock.calls.every(([params]) => params.assigneeId === member.id)).toBe(true);
    expect(service.getFacets).toHaveBeenLastCalledWith(expect.objectContaining({ assigneeId: member.id }));
    const button = fixture.nativeElement.querySelector('.my-issues-toggle') as HTMLButtonElement;
    expect(button.getAttribute('aria-pressed')).toBe('true');
  });

  it('drops ?assignee=me and lists every ticket when the user has no member ID in this organization', async () => {
    const router = TestBed.inject(Router);
    directory.activeMember.mockReturnValue(of(null));
    await router.navigateByUrl('/?assignee=me&keep=1');
    await recreate();
    await settle();
    expect(router.parseUrl(router.url).queryParams).toEqual({ keep: '1' });
    expect(component.myIssues()).toBe(false);
    expect(service.getAll).toHaveBeenLastCalledWith(expect.objectContaining({ assigneeId: undefined }));
    expect(fixture.nativeElement.querySelector('.my-issues-toggle')).toBeNull();
    component.toggleMyIssues();
    expect(component.myIssues()).toBe(false);
  });

  it('refreshes facet scope when teams are selected, removed, or cleared', async () => {
    component.toggleMyIssues();
    await settle();
    component.toggleTeam('team-1');
    await settle();
    expect(service.getFacets).toHaveBeenLastCalledWith(expect.objectContaining({ teamId: ['team-1'], assigneeId: member.id }));
    component.toggleTeam('team-2');
    await settle();
    component.removeTeam('team-1');
    await settle();
    expect(service.getFacets).toHaveBeenLastCalledWith(expect.objectContaining({ teamId: ['team-2'] }));
    component.toggleTeam('team-2');
    await settle();
    expect(service.getFacets).toHaveBeenLastCalledWith(expect.objectContaining({ teamId: undefined }));
    component.toggleTeam('team-1');
    await settle();
    component.clearFilters();
    await settle();
    expect(service.getFacets).toHaveBeenLastCalledWith(expect.objectContaining({ teamId: undefined, assigneeId: member.id }));
  });

  it('refreshes the list and facets after creating and editing a ticket', async () => {
    component.toggleMyIssues();
    await settle();
    service.getFacets.mockClear();
    service.getAll.mockClear();
    component.ticketForm.controls.title.setValue('New ticket');
    component.saveTicket();
    await settle();
    expect(service.createTicket).toHaveBeenCalledOnce();
    expect(service.getFacets).toHaveBeenCalled();
    expect(service.getAll).toHaveBeenCalled();
    expect(service.getFacets).toHaveBeenLastCalledWith(expect.objectContaining({ assigneeId: member.id }));
    const facetCalls = service.getFacets.mock.calls.length;
    component.openEditDialog(ticket);
    component.editTicketForm.controls.title.setValue('Edited ticket');
    component.updateTicket();
    await settle();
    expect(service.updateTicket).toHaveBeenCalledOnce();
    expect(service.getFacets.mock.calls.length).toBeGreaterThan(facetCalls);
  });

  it('does not replace scoped facets with a late response from the previous scope', async () => {
    const previous = new Subject<TicketFacets>();
    const tick = () => new Promise((resolve) => setTimeout(resolve, 20));
    service.getFacets.mockReturnValueOnce(previous);
    component.toggleTeam('team-1');
    // The first facets request stays open on purpose, so wait on timers rather than whenStable.
    await tick(); fixture.detectChanges();
    component.toggleMyIssues();
    await tick(); fixture.detectChanges();
    await tick();
    expect(service.getFacets).toHaveBeenLastCalledWith(expect.objectContaining({ teamId: ['team-1'], assigneeId: member.id }));
    previous.next({ ...facets, views: { ...facets.views, all: 99 } });
    expect(component.facets()).toEqual(facets);
    previous.complete();
  });

  describe('categories in the ticket dialogs', () => {
    const createdDialog = () => fixture.debugElement.query(By.directive(TicketCategoryDialog)).componentInstance as TicketCategoryDialog;

    it('creates "Bug Fix" with the BUG prefix from the empty picker, selects it and keeps the new-ticket dialog open', async () => {
      component.openCreateDialog();
      await settle();
      expect(component.categories()).toEqual([]);
      component.openCategoryCreate('compose', '');
      await settle();
      const dialog = createdDialog();
      dialog.form.controls.name.setValue('Bug Fix');
      expect(dialog.form.controls.titlePrefix.value).toBe('BUG');
      dialog.save();
      await settle();

      expect(categoriesApi.create).toHaveBeenCalledWith({ name: 'Bug Fix', description: '', titlePrefix: 'BUG' });
      expect(component.ticketForm.controls.categoryId.value).toBe('bug-fix');
      expect(component.createDialogVisible()).toBe(true);
      expect(component.categoryDialogFor()).toBeNull();

      component.ticketForm.controls.title.setValue('Login fails');
      await settle();
      expect(component.composeTitlePreview()).toBe('[BUG] Login fails');
      expect(fixture.nativeElement.textContent).toContain('Saved as [BUG] Login fails');
    });

    it('does not let members create categories', () => {
      admin.set(false);
      component.openCategoryCreate('compose', 'Anything');
      expect(component.categoryDialogFor()).toBeNull();
    });

    it('shows categories created, renamed or deleted by other users without a refresh', () => {
      categoryChanges.next({ type: 'created', category: bugFix });
      expect(component.categories()).toEqual([bugFix]);
      component.setCategoryValue('bug-fix');
      categoryChanges.next({ type: 'updated', category: { ...bugFix, name: 'Bugs' } });
      expect(component.selectedCategory()?.name).toBe('Bugs');
      categoryChanges.next({ type: 'deleted', id: 'bug-fix' });
      fixture.detectChanges();
      expect(component.categories()).toEqual([]);
      expect(component.ticketForm.controls.categoryId.value).toBe('');
    });

    it('previews the single prefix swap when the edit dialog changes category', () => {
      categoryChanges.next({ type: 'created', category: bugFix });
      categoryChanges.next({ type: 'created', category: improvement });
      component.openEditDialog({ ...ticket, title: '[BUG] Login fails', categoryId: 'bug-fix', appliedTitlePrefix: 'BUG' });
      expect(component.editTitlePreview()).toBeNull();
      component.editTicketForm.controls.categoryId.setValue('improvement');
      expect(component.editTitlePreview()).toBe('[IMPROV] Login fails');
      component.editTicketForm.controls.categoryId.setValue('');
      expect(component.editTitlePreview()).toBe('Login fails');
    });

    it('blocks a create whose prefix would push the title past the limit', () => {
      categoryChanges.next({ type: 'created', category: bugFix });
      component.ticketForm.patchValue({ title: 'x'.repeat(TICKET_TITLE_MAX_LENGTH), categoryId: 'bug-fix' });
      expect(component.composeTitleTooLong()).toBe(true);
      expect(component.canCreate()).toBe(false);
      component.saveTicket();
      expect(service.createTicket).not.toHaveBeenCalled();
    });
  });

  describe('new-ticket drafts', () => {
    const fillAndClose = async () => {
      component.openCreateDialog();
      component.ticketForm.patchValue({
        title: 'Half written',
        description: 'Steps\n\n![screenshot](https://res.example.test/a.png)',
        priority: 'HIGH',
        assigneeIds: [member.id],
      });
      component.toggleAssigneeValue(member.id);
      component.toggleAssigneeValue(member.id);
      component.closeCreateDialog();
      await settle();
    };

    it('restores what was typed after the dialog closes, even after a reload, and notes dropped attachments', async () => {
      await fillAndClose();
      await recreate();
      component.openCreateDialog();
      await settle();
      expect(component.ticketForm.getRawValue()).toMatchObject({ title: 'Half written', description: 'Steps', priority: 'HIGH', assigneeIds: [member.id] });
      expect(component.draftNotice()).toEqual({ hadAttachments: true });
      expect(document.body.textContent).toContain('Draft restored.');
      expect(document.body.textContent).toContain('add them again');
    });

    it('saves while typing without waiting for the dialog to close', async () => {
      vi.useFakeTimers();
      component.openCreateDialog();
      component.ticketForm.controls.title.setValue('Typed');
      vi.advanceTimersByTime(DRAFT_SAVE_DELAY_MS);
      vi.useRealTimers();
      await recreate();
      component.openCreateDialog();
      expect(component.ticketForm.controls.title.value).toBe('Typed');
    });

    it('Discard clears the draft and the form', async () => {
      await fillAndClose();
      component.openCreateDialog();
      component.discardDraft();
      expect(component.ticketForm.controls.title.value).toBe('');
      expect(component.draftNotice()).toBeNull();
      component.closeCreateDialog();
      component.openCreateDialog();
      expect(component.ticketForm.controls.title.value).toBe('');
    });

    it('creating the ticket clears the draft', async () => {
      await fillAndClose();
      component.openCreateDialog();
      component.saveTicket();
      expect(service.createTicket).toHaveBeenCalledWith(expect.objectContaining({ title: 'Half written', priority: 'HIGH' }));
      component.openCreateDialog();
      expect(component.ticketForm.controls.title.value).toBe('');
      expect(component.draftNotice()).toBeNull();
    });

    it('keeps one user\'s draft away from another user', async () => {
      await fillAndClose();
      const key = Object.keys(localStorage).find((name) => name.startsWith('meedo:draft:'));
      expect(key).toContain(encodeURIComponent(member.userId));
      expect(key).toContain(encodeURIComponent(member.organizationId));
    });
  });

  describe('client tickets', () => {
    const clientFields = () => fixture.debugElement.query(By.directive(TicketClientFields)).componentInstance as TicketClientFields;
    const fillRequester = () => clientFields().form.setValue({ requesterName: ' Maria Santos ', requesterEmail: 'maria@client.test', sendTrackingEmail: true });
    const openCreate = async () => {
      component.openCreateDialog();
      component.ticketForm.controls.title.setValue('Meter offline');
      await settle();
    };

    it('marks client tickets in the list and leaves internal ones unmarked', async () => {
      service.getAll.mockReturnValue(of(page([{ ...ticket, id: 'ext', source: 'EXTERNAL' as const }, { ...ticket, source: 'INTERNAL' as const }])));
      await recreate();
      const rows = [...fixture.nativeElement.querySelectorAll('tbody tr')] as HTMLElement[];
      expect(rows[0].querySelector('.source-badge')?.textContent).toContain('Client');
      expect(rows[1].querySelector('.source-badge')).toBeNull();
    });

    it('filters the list and the facets by source, and leaves it out otherwise', async () => {
      expect(service.getAll.mock.lastCall?.[0]).not.toHaveProperty('source');
      expect(service.getFacets.mock.lastCall?.[0]).not.toHaveProperty('source');
      await TestBed.inject(Router).navigateByUrl('/?source=EXTERNAL');
      await settle();
      expect(service.getAll).toHaveBeenLastCalledWith(expect.objectContaining({ source: 'EXTERNAL', page: 1 }));
      expect(service.getFacets).toHaveBeenLastCalledWith(expect.objectContaining({ source: 'EXTERNAL' }));
      expect(component.activeFilterCount()).toBe(1);
      component.clearFilters();
      await settle();
      expect(service.getAll.mock.lastCall?.[0]).not.toHaveProperty('source');
    });

    it('creates a ticket for the chosen client when the switch is on', async () => {
      await openCreate();
      clientFields().enabled.set(true);
      await settle();
      component.saveTicket();
      expect(service.createTicket).not.toHaveBeenCalled();
      fillRequester();
      clientFields().pickedClient.set({ id: 'c1', name: 'Meralco' } as ClientOption);
      component.saveTicket();
      expect(service.createTicket).toHaveBeenCalledWith(expect.objectContaining({
        title: 'Meter offline', source: 'EXTERNAL', clientId: 'c1',
        requesterName: 'Maria Santos', requesterEmail: 'maria@client.test', sendTrackingEmail: true,
      }));
    });

    it('takes the client from the project when it has one', async () => {
      await openCreate();
      projects.search.mockReturnValue(of(page([{ id: 'p1', name: 'Rollout', clientId: 'c9', clientName: 'Alpha' }])));
      component.composeProjects.open();
      await new Promise((resolve) => setTimeout(resolve, 20));
      component.ticketForm.controls.projectId.setValue('p1');
      clientFields().enabled.set(true);
      await settle();
      expect(fixture.nativeElement.ownerDocument.querySelector('[data-testid="project-client"]')?.textContent).toContain('Alpha');
      fillRequester();
      component.saveTicket();
      expect(service.createTicket).toHaveBeenCalledWith(expect.objectContaining({ projectId: 'p1', clientId: 'c9', source: 'EXTERNAL' }));
    });

    it('adds nothing to the request while the switch is off', async () => {
      await openCreate();
      component.saveTicket();
      const payload = service.createTicket.mock.lastCall?.[0];
      for (const key of ['source', 'clientId', 'requesterName', 'requesterEmail', 'sendTrackingEmail']) expect(payload).not.toHaveProperty(key);
    });
  });
});
