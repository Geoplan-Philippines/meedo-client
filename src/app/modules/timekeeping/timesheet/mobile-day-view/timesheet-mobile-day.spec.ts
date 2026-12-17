import { ComponentFixture, TestBed } from '@angular/core/testing';

import { MobileDay, MobileDayEntry, TimesheetMobileDay } from './timesheet-mobile-day';

const client = { deploymentId: 'dep-1', deploymentName: 'Example support', clientId: 'client-1', clientName: 'Example Client' };

/** Mon Dec 14 to Sun Dec 20, with "today" on Wednesday. */
const days: MobileDay[] = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map((weekday, index) => ({
  key: `2026-12-${14 + index}`,
  weekday,
  dayNumber: `${14 + index}`,
  label: `${weekday}, Dec ${14 + index}`,
  total: [8, 4.5, 0, 0, 0, 0, 0][index],
  isToday: index === 2,
  isFuture: index > 2,
  workingFor: index === 1 ? client : null,
}));

const entry = (overrides: Partial<MobileDayEntry>): MobileDayEntry => ({
  id: 'entry-1',
  date: '2026-12-14',
  projectId: 'project-1',
  projectName: 'Example Project',
  clientName: '',
  workOrder: 'WO-001',
  ticketNumber: null,
  hours: 8,
  workType: 'REGULAR',
  isOvertime: false,
  isNightDifferential: false,
  status: 'DRAFT',
  task: 'Site inspection',
  rejectionReason: null,
  canOpen: true,
  ...overrides,
});

const entries: MobileDayEntry[] = [
  entry({}),
  entry({ id: 'entry-2', date: '2026-12-15', projectName: 'Second Project', hours: 3, isOvertime: true }),
  entry({
    id: 'entry-3',
    date: '2026-12-15',
    projectName: 'Third Project',
    hours: 1.5,
    status: 'REJECTED',
    rejectionReason: 'Wrong work order',
    canOpen: false,
  }),
];

describe('TimesheetMobileDay', () => {
  let fixture: ComponentFixture<TimesheetMobileDay>;
  let root: HTMLElement;

  const set = (inputs: Record<string, unknown>) => {
    Object.entries(inputs).forEach(([name, value]) => fixture.componentRef.setInput(name, value));
    fixture.detectChanges();
  };
  const all = (selector: string) => [...root.querySelectorAll<HTMLElement>(selector)];
  const button = (selector: string) => root.querySelector<HTMLButtonElement>(selector);

  beforeEach(() => {
    TestBed.configureTestingModule({ imports: [TimesheetMobileDay] });
    fixture = TestBed.createComponent(TimesheetMobileDay);
    root = fixture.nativeElement;
    set({ days, entries, selectedKey: '2026-12-14' });
  });

  it('shows seven day pills with one selected, and emits the tapped day', () => {
    const selected: string[] = [];
    fixture.componentInstance.daySelected.subscribe((key) => selected.push(key));

    const pills = all('.day-pill');
    expect(pills.length).toBe(7);
    expect(pills.map((pill) => pill.getAttribute('aria-pressed'))).toEqual(['true', ...Array(6).fill('false')]);
    expect(pills[1].getAttribute('aria-label')).toBe('Tue, Dec 15, 4.5h logged, worked for Example Client');

    pills[1].click();
    expect(selected).toEqual(['2026-12-15']);

    set({ selectedKey: '2026-12-15' });
    expect(all('.day-pill[aria-pressed="true"]').length).toBe(1);
    expect(root.querySelector('.day-title')?.textContent).toContain('Tue, Dec 15');
    expect(root.querySelector('.day-total')?.textContent).toContain('4.5h');
  });

  it('lists only the entries of the selected day', () => {
    expect(all('.entry').length).toBe(1);
    expect(root.querySelector('.entry')?.textContent).toContain('Example Project');

    set({ selectedKey: '2026-12-15' });
    const rows = all('.entry');
    expect(rows.length).toBe(2);
    expect(rows[0].textContent).toContain('Second Project');
    expect(rows[0].textContent).toContain('OT');
    expect(rows[1].textContent).toContain('Wrong work order');
    expect(root.textContent).not.toContain('Example Project');
  });

  it('opens an editable entry, and leaves the others as plain rows', () => {
    const opened: string[] = [];
    fixture.componentInstance.entryOpened.subscribe((item) => opened.push(item.id));
    set({ selectedKey: '2026-12-15' });

    const rows = all('.entry');
    rows[0].querySelector('button')?.click();
    expect(opened).toEqual(['entry-2']);
    expect(rows[1].querySelector('button')).toBeNull();
  });

  it('names the client only on a day worked for one', () => {
    expect(root.querySelector('.day-client')).toBeNull();

    set({ selectedKey: '2026-12-15' });
    expect(root.querySelector('.day-client')?.textContent).toContain('Example Client');
  });

  it('says when a day has no hours, and offers projects added to the week', () => {
    const projects: string[] = [];
    fixture.componentInstance.projectOpened.subscribe((id) => projects.push(id));

    set({ selectedKey: '2026-12-16' });
    expect(root.querySelector('.day-empty')?.textContent).toContain('No hours logged for Wed, Dec 16.');

    set({ emptyProjects: [{ id: 'project-9', name: 'Added Project' }] });
    expect(root.querySelector('.day-empty')).toBeNull();
    button('.ds-rows .ds-row-btn')?.click();
    expect(projects).toEqual(['project-9']);
  });

  it('logs hours for the selected day, but not on a future day or a locked week', () => {
    const logged: string[] = [];
    fixture.componentInstance.logHours.subscribe((key) => logged.push(key));

    set({ selectedKey: '2026-12-16' });
    expect(button('.log-btn')?.textContent).toContain('Log hours for Wed');
    button('.log-btn')?.click();
    expect(logged).toEqual(['2026-12-16']);

    set({ selectedKey: '2026-12-17' });
    expect(button('.log-btn')?.disabled).toBe(true);

    set({ selectedKey: '2026-12-16', locked: true });
    expect(button('.log-btn')?.disabled).toBe(true);
  });

  it('offers Submit only while the open week has drafts', () => {
    let submitted = 0;
    fixture.componentInstance.submitWeek.subscribe(() => (submitted += 1));
    expect(button('.submit-btn')).toBeNull();

    set({ draftCount: 2 });
    expect(button('.submit-btn')?.textContent).toContain('Submit (2)');
    button('.submit-btn')?.click();
    expect(submitted).toBe(1);

    set({ locked: true });
    expect(button('.submit-btn')).toBeNull();
  });
});
