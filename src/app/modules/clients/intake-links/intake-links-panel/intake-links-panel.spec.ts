import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Confirmation, ConfirmationService } from 'primeng/api';
import { of, throwError } from 'rxjs';
import { vi } from 'vitest';

import { ProjectAdminService } from '../../../settings/projects/services/project-admin.service';
import { TeamsService } from '../../../settings/teams/services/teams.service';
import { IntakeLink } from '../models/intake-link.model';
import { IntakeLinksService } from '../services/intake-links.service';
import { IntakeLinksPanel } from './intake-links-panel';
import { IntakeLinkFormDialog } from '../intake-link-form-dialog/intake-link-form-dialog';
import { By } from '@angular/platform-browser';

const link: IntakeLink = {
  id: 'l1', clientId: 'c1', projectId: null, project: null,
  defaultTeamId: 't1', defaultTeam: { id: 't1', name: 'GIS Support' }, defaultStatusId: null,
  token: 'tok1', shareUrl: '/support/tok1', label: 'Meralco support', isEnabled: true,
  allowedEmailDomains: ['meralco.com.ph', 'foo.com'], createdAt: '2026-12-01', updatedAt: '2026-12-01',
};
const locked: IntakeLink = {
  ...link, id: 'l2', projectId: 'p1', project: { id: 'p1', name: 'Rollout', workOrderNumber: 'WO-1' },
  defaultTeamId: null, defaultTeam: null, shareUrl: 'https://meedo.example.test/support/tok2',
  label: 'Rollout requests', isEnabled: false, allowedEmailDomains: [],
};
const page = <T>(data: T[]) => ({ statusCode: 200, message: 'ok', data, meta: { total: data.length, page: 1, limit: 20, lastPage: 1 } });

describe('IntakeLinksPanel', () => {
  let fixture: ComponentFixture<IntakeLinksPanel>;
  let component: IntakeLinksPanel;
  let service: Record<'list' | 'create' | 'update' | 'rotate' | 'delete', ReturnType<typeof vi.fn>>;
  let projects: { list: ReturnType<typeof vi.fn> };
  let teams: { list: ReturnType<typeof vi.fn> };
  let confirmation: Confirmation | null;
  const writeText = vi.fn(() => Promise.resolve());

  const settle = async () => { fixture.detectChanges(); await fixture.whenStable(); fixture.detectChanges(); };
  const rows = () => [...fixture.nativeElement.querySelectorAll('.link')] as HTMLElement[];
  const click = (root: ParentNode, text: string) => {
    const button = [...root.querySelectorAll('button')].find((item) => item.textContent?.trim() === text);
    expect(button, `button "${text}"`).toBeTruthy();
    button!.click();
  };
  const form = () => fixture.debugElement.query(By.directive(IntakeLinkFormDialog)).componentInstance as IntakeLinkFormDialog;

  const create = async (inputs: Record<string, unknown> = {}) => {
    fixture = TestBed.createComponent(IntakeLinksPanel);
    component = fixture.componentInstance;
    for (const [name, value] of Object.entries({ clientId: 'c1', isAdmin: true, ...inputs })) fixture.componentRef.setInput(name, value);
    confirmation = null;
    vi.spyOn(fixture.debugElement.injector.get(ConfirmationService), 'confirm').mockImplementation(function (this: ConfirmationService, options) {
      confirmation = options;
      return this;
    });
    await settle();
  };

  beforeEach(async () => {
    writeText.mockClear();
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText } });
    service = {
      list: vi.fn(() => of([link, locked])),
      create: vi.fn(() => of({ ...link, id: 'l3', label: 'New link' })),
      update: vi.fn((_client: string, id: string, patch: object) => of({ ...(id === 'l1' ? link : locked), ...patch })),
      rotate: vi.fn(() => of({ ...link, token: 'tok9', shareUrl: '/support/tok9' })),
      delete: vi.fn(() => of(undefined)),
    };
    projects = { list: vi.fn(() => of(page([{ id: 'p1', name: 'Rollout' }]))) };
    teams = { list: vi.fn(() => of(page([{ id: 't1', name: 'GIS Support' }]))) };
    await TestBed.configureTestingModule({ imports: [IntakeLinksPanel], providers: [
      { provide: IntakeLinksService, useValue: service },
      { provide: ProjectAdminService, useValue: projects },
      { provide: TeamsService, useValue: teams },
    ] }).compileComponents();
  });

  afterEach(() => { fixture.destroy(); Reflect.deleteProperty(navigator, 'clipboard'); });

  it('lists links with their status, scope, team, domain count and full URL', async () => {
    await create();
    expect(service.list).toHaveBeenCalledWith('c1', null);
    const [first, second] = rows();
    for (const text of ['Meralco support', 'Enabled', 'Client-wide', 'GIS Support', '2 domains', `${window.location.origin}/support/tok1`]) {
      expect(first.textContent).toContain(text);
    }
    for (const text of ['Rollout requests', 'Disabled', 'Project-locked', 'https://meedo.example.test/support/tok2']) {
      expect(second.textContent).toContain(text);
    }
    expect(second.textContent).not.toContain('domain');
    const open = first.querySelector('a')!;
    expect(open.getAttribute('href')).toBe(`${window.location.origin}/support/tok1`);
    expect(open.target).toBe('_blank');
    expect(open.rel).toBe('noopener noreferrer');
    // Nothing for the pickers loads before the dialog opens.
    expect(projects.list).not.toHaveBeenCalled();
    expect(teams.list).not.toHaveBeenCalled();
  });

  it('asks for nothing and shows nothing to people who are not admins', async () => {
    await create({ isAdmin: false });
    expect(service.list).not.toHaveBeenCalled();
    expect(fixture.nativeElement.textContent.trim()).toBe('');
  });

  it('shows a retry when the list fails', async () => {
    service.list.mockReturnValueOnce(throwError(() => new Error('offline')));
    await create();
    expect(fixture.nativeElement.querySelector('[role="alert"]').textContent).toContain('could not be loaded');
    click(fixture.nativeElement, 'Try again');
    await settle();
    expect(rows()).toHaveLength(2);
  });

  it('creates a link with a project, a team and cleaned-up domains', async () => {
    await create();
    component.openCreate();
    await settle();
    await new Promise((resolve) => setTimeout(resolve, 20));
    await settle();
    expect(projects.list).toHaveBeenCalledWith(expect.objectContaining({ clientId: 'c1', includeArchived: false, includeClosed: false }));
    expect(document.querySelector('#intake-project')).toBeTruthy();
    form().form.setValue({ label: ' New link ', projectId: 'p1', defaultTeamId: 't1', domains: '@Meralco.com.ph, foo.com\nfoo.com', isEnabled: true });
    form().submit();
    expect(service.create).toHaveBeenCalledWith('c1', {
      label: 'New link', projectId: 'p1', defaultTeamId: 't1', isEnabled: true, allowedEmailDomains: ['meralco.com.ph', 'foo.com'],
    });
    await settle();
    expect(component.formVisible()).toBe(false);
    expect(rows()[0].textContent).toContain('New link');
  });

  it('rejects a blank name and names the domain that is not valid', async () => {
    await create();
    component.openCreate();
    await settle();
    form().form.patchValue({ label: '  ', domains: 'foo.com, not-a-domain' });
    form().submit();
    await settle();
    expect(service.create).not.toHaveBeenCalled();
    expect(form().showError('label')).toBe(true);
    expect(form().domainsError()).toContain('"not-a-domain"');
  });

  it('locks new links to the project it is shown for, and leaves the project out of edits', async () => {
    await create({ projectId: 'p1', compact: true });
    expect(service.list).toHaveBeenCalledWith('c1', 'p1');
    component.openCreate();
    await settle();
    expect(document.querySelector('#intake-project')).toBeNull();
    form().form.patchValue({ label: 'Drawer link' });
    form().submit();
    expect(service.create).toHaveBeenCalledWith('c1', {
      label: 'Drawer link', projectId: 'p1', defaultTeamId: null, isEnabled: true, allowedEmailDomains: [],
    });

    await settle();
    component.openEdit(locked);
    await settle();
    expect(form().form.controls.label.value).toBe('Rollout requests');
    form().form.patchValue({ label: 'Renamed' });
    form().submit();
    expect(service.update).toHaveBeenCalledWith('c1', 'l2', {
      label: 'Renamed', defaultTeamId: null, isEnabled: false, allowedEmailDomains: [],
    });
  });

  it('keeps the dialog open with the server message when saving fails', async () => {
    service.create.mockReturnValue(throwError(() => ({ error: { message: 'This client is archived.' } })));
    await create();
    component.openCreate();
    await settle();
    form().form.patchValue({ label: 'X' });
    form().submit();
    await settle();
    expect(component.formVisible()).toBe(true);
    expect(form().saveError()).toBe('This client is archived.');
  });

  it('turns a link off and on, and puts the switch back when that fails', async () => {
    await create();
    (rows()[0].querySelector('input[role="switch"]') as HTMLInputElement).click();
    await settle();
    expect(service.update).toHaveBeenCalledWith('c1', 'l1', { isEnabled: false });
    expect(rows()[0].textContent).toContain('Disabled');

    service.update.mockReturnValue(throwError(() => new Error('offline')));
    component.setEnabled(component.links()[0], true);
    await settle();
    expect(component.links()[0].isEnabled).toBe(false);
    expect(fixture.nativeElement.querySelector('.error').textContent).toContain('not changed');
  });

  it('copies the full URL and says so', async () => {
    await create();
    click(rows()[0], 'Copy link');
    await new Promise((resolve) => setTimeout(resolve));
    await settle();
    expect(writeText).toHaveBeenCalledWith(`${window.location.origin}/support/tok1`);
    expect(rows()[0].textContent).toContain('Copied');
    expect(fixture.nativeElement.querySelector('[aria-live="polite"]').textContent).toContain('link copied');
  });

  it('rotates a link only after a warning that the old URL stops working', async () => {
    await create();
    click(rows()[0], 'Rotate link');
    expect(service.rotate).not.toHaveBeenCalled();
    expect(confirmation?.message).toContain('previous URL stops working immediately');
    confirmation?.accept?.();
    await settle();
    expect(service.rotate).toHaveBeenCalledWith('c1', 'l1');
    expect(rows()[0].textContent).toContain('/support/tok9');
  });

  it('deletes a link only after confirming', async () => {
    await create();
    click(rows()[0], 'Delete');
    expect(service.delete).not.toHaveBeenCalled();
    confirmation?.accept?.();
    await settle();
    expect(service.delete).toHaveBeenCalledWith('c1', 'l1');
    expect(rows()).toHaveLength(1);
    expect(rows()[0].textContent).toContain('Rollout requests');
  });
});
