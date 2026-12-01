import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { of } from 'rxjs';
import { vi } from 'vitest';

import { Leads } from './leads';
import { CrmService } from '../services/crm.service';
import { Lead } from '../models/crm.model';

const page = (data: Lead[], total = data.length) => of({ data, meta: { total, page: 1, limit: 25, lastPage: Math.ceil(total / 25) } });

describe('Leads', () => {
  const crm = { listLeads: vi.fn(), getLeadsStats: vi.fn(), exportLeads: vi.fn() };
  let component: Leads;
  let fixture: ComponentFixture<Leads>;

  beforeEach(async () => {
    vi.clearAllMocks();
    localStorage.clear();
    crm.listLeads.mockReturnValue(page([]));
    crm.getLeadsStats.mockReturnValue(of({ data: { total: 4, new: 1, contacted: 1, qualified: 1, lost: 1 } }));
    crm.exportLeads.mockReturnValue(of({ body: new Blob(['email\n']), headers: { get: () => 'attachment; filename="leads.csv"' } }));
    await TestBed.configureTestingModule({
      imports: [Leads], providers: [provideRouter([{ path: 'crm/leads/new', children: [] }]), { provide: CrmService, useValue: crm }],
    }).compileComponents();
  });

  const render = async () => {
    fixture = TestBed.createComponent(Leads);
    component = fixture.componentInstance;
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
  };

  it('loads the four real lead status counts', async () => {
    await render();
    expect(crm.getLeadsStats).toHaveBeenCalled();
    expect(component.statItems().map((item) => item.value)).toEqual([4, 1, 1, 1, 1]);
    expect(fixture.nativeElement.textContent).toContain('New');
    expect(fixture.nativeElement.textContent).toContain('Contacted');
    expect(fixture.nativeElement.textContent).toContain('Lost');
    expect(fixture.nativeElement.textContent).not.toContain('Pending');
  });

  it('asks the API for one page, newest first, and shows its total', async () => {
    crm.listLeads.mockReturnValue(page([{ id: '1', firstName: 'Example', lastName: 'Lead', email: 'lead@example.test', createdAt: '2026-10-29' }], 60));
    await render();
    expect(crm.listLeads).toHaveBeenCalledWith({ page: 1, limit: 25, sortField: 'createdAt', sortOrder: 'desc', status: null, isArchived: false });
    expect(fixture.nativeElement.textContent).toContain('Showing 1 to 25 of 60 leads');
  });

  it('takes page, size, sort and search from the URL', async () => {
    crm.listLeads.mockReturnValue(page([], 100));
    await TestBed.inject(Router).navigateByUrl('/?page=2&size=10&sort=email&dir=asc&q=jane');
    await render();
    expect(crm.listLeads).toHaveBeenLastCalledWith({ page: 2, limit: 10, search: 'jane', sortField: 'email', sortOrder: 'asc', status: null, isArchived: false });
    expect(component.list.searchInput()).toBe('jane');
  });

  it('filters by status tab and archived view', async () => {
    await render();
    component.setTab('NEW');
    await fixture.whenStable();
    expect(crm.listLeads).toHaveBeenLastCalledWith(expect.objectContaining({ status: 'NEW', isArchived: false }));
    component.setTab('ARCHIVED');
    await fixture.whenStable();
    expect(crm.listLeads).toHaveBeenLastCalledWith(expect.objectContaining({ status: null, isArchived: true }));
  });

  it('exports the current filters as CSV', async () => {
    crm.exportLeads.mockReturnValue(of({ body: null, headers: { get: () => null } }));
    await render();
    component.exportCsv();
    expect(crm.exportLeads).toHaveBeenCalledWith(expect.objectContaining({ isArchived: false }));
  });

  it('links Add Lead to the create page', async () => {
    await render();
    const add = (fixture.nativeElement as HTMLElement).querySelector('a[href]');
    expect(add?.textContent).toContain('Add Lead');
  });

  it('applies the themed badge class for uppercase API statuses', async () => {
    crm.listLeads.mockReturnValue(page((['NEW', 'CONTACTED', 'QUALIFIED', 'LOST'] as const).map((status, index) => ({
      id: String(index), firstName: 'Example', lastName: status, email: `example${index}@example.test`, status, createdAt: '2026-10-29',
    }))));
    await render();
    const badges = [...(fixture.nativeElement as HTMLElement).querySelectorAll('.status-badge')];
    expect(badges.map(badge => [...badge.classList].find(name => name.startsWith('status-') && name !== 'status-badge')))
      .toEqual(['new', 'contacted', 'qualified', 'lost'].map(status => `status-${status}`));
    expect(badges.map(badge => [...badge.classList].find(name => name.startsWith('p-tag-') && name !== 'p-tag-rounded')))
      .toEqual(['p-tag-warn', 'p-tag-info', 'p-tag-success', 'p-tag-danger']);
  });
});
