import { TestBed } from '@angular/core/testing';
import { of, throwError } from 'rxjs';
import { vi } from 'vitest';
import { TimesheetService } from '../services/timesheet.service';
import { PICKER_SEARCH_DEBOUNCE_MS } from '../../../../shared/data/paged-search';
import { EntryWorkSelection, TimesheetWorkSelector } from './timesheet-work-selector';

const pause = (ms = PICKER_SEARCH_DEBOUNCE_MS + 50) => new Promise((resolve) => setTimeout(resolve, ms));

describe('two-mode work selection and quick ticket creation', () => {
  const api = { getTickets: vi.fn(), createTicket: vi.fn() };
  const ticket = { id: 'example-ticket', ticketNumber: 123456, title: 'Example ticket', projectId: 'example-project' };
  const value: EntryWorkSelection = { mode: 'description', description: '', ticketId: null, projectId: null };
  beforeEach(() => { vi.clearAllMocks(); api.getTickets.mockReturnValue(of({ data: [ticket], meta: { page: 1, limit: 20, total: 2, lastPage: 2 } })); api.createTicket.mockReturnValue(of(ticket)); TestBed.configureTestingModule({ imports: [TimesheetWorkSelector], providers: [{ provide: TimesheetService, useValue: api }] }); });
  function setup() { const fixture = TestBed.createComponent(TimesheetWorkSelector); fixture.componentRef.setInput('value', value); fixture.componentInstance.changed.subscribe(next => fixture.componentRef.setInput('value', next)); fixture.detectChanges(); return fixture; }
  it('supports free text without a project and exposes a live counter and maxlength', () => {
    const fixture = setup(); fixture.componentInstance.describe(' Example work '); fixture.detectChanges(); expect(fixture.componentInstance.value().projectId).toBeNull(); expect(fixture.nativeElement.textContent).toContain('12 / 1000'); expect(fixture.nativeElement.querySelector('textarea').maxLength).toBe(1000);
  });
  it('searches eligible tickets on the server, selects the derived description and prevents typing it', async () => {
    const fixture = setup(); const selector = fixture.componentInstance;
    expect(api.getTickets).not.toHaveBeenCalled();
    selector.setMode('ticket'); await pause(10); fixture.detectChanges();
    expect(api.getTickets).toHaveBeenCalledWith(1, undefined);
    selector.selectTicket(ticket.id); fixture.detectChanges();
    expect(selector.value()).toMatchObject({ ticketId: ticket.id, projectId: ticket.projectId, description: ticket.title });
    expect(fixture.nativeElement.querySelector('textarea').readOnly).toBe(true);

    const other = { id: 'other-ticket', ticketNumber: 654321, title: 'Other ticket', projectId: null };
    api.getTickets.mockReturnValue(of({ data: [other], meta: { page: 1, limit: 20, total: 1, lastPage: 1 } }));
    selector.results.search('Oth'); selector.results.search('Other');
    await pause(); fixture.detectChanges();
    expect(api.getTickets).toHaveBeenCalledTimes(2);
    expect(api.getTickets).toHaveBeenLastCalledWith(1, 'Other');
    // The chosen ticket keeps its label although the search left it out.
    expect(selector.options().map((option) => option.label)).toEqual(['#123456 - Example ticket', '#654321 - Other ticket']);
    expect(fixture.nativeElement.querySelector('p-select').textContent).toContain('#123456 - Example ticket');
  });
  it('loads tickets when the picker of an existing entry opens, adds pages, and tries again after a failure', async () => {
    const fixture = setup(); const selector = fixture.componentInstance;
    api.getTickets.mockReturnValueOnce(throwError(() => new Error('Example outage')));
    selector.openTickets(); await pause(10);
    expect(selector.results.failed()).toBe(true);
    selector.openTickets(); await pause(10);
    expect(selector.options().map((option) => option.id)).toEqual([ticket.id]);
    selector.results.loadMore(); await pause(10);
    expect(api.getTickets).toHaveBeenLastCalledWith(2, undefined);
  });
  it('creates a ticket inside the form and immediately selects it', () => {
    const fixture = setup(); fixture.componentInstance.setMode('ticket'); fixture.detectChanges(); fixture.componentInstance.newTitle = ' Example quick ticket '; fixture.componentInstance.newProjectId = 'example-project'; fixture.componentInstance.createTicket(); fixture.detectChanges(); expect(api.createTicket).toHaveBeenCalledWith('Example quick ticket', 'example-project'); expect(fixture.componentInstance.value().ticketId).toBe(ticket.id); expect(fixture.nativeElement.textContent).toContain('#123456');
  });
  it('rejects blank quick titles and exposes server membership errors', () => {
    const fixture = setup(); fixture.componentInstance.newTitle = '   '; fixture.componentInstance.createTicket(); expect(api.createTicket).not.toHaveBeenCalled(); api.createTicket.mockReturnValue(throwError(() => new Error('Example denied membership'))); fixture.componentInstance.newTitle = 'Example ticket'; fixture.componentInstance.createTicket(); fixture.detectChanges(); expect(fixture.nativeElement.querySelector('[role=alert]')).toBeTruthy();
  });
  it('keeps submitted/approved detail selectors read-only', () => {
    const fixture = setup(); fixture.componentRef.setInput('readonly', true); fixture.detectChanges(); expect(fixture.nativeElement.querySelector('fieldset').disabled).toBe(true); expect(fixture.nativeElement.querySelector('.mode-buttons')).toBeNull();
  });
});
