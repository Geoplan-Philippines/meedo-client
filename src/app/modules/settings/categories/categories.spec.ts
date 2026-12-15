import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { Subject, of, throwError } from 'rxjs';
import { vi } from 'vitest';

import { Categories } from './categories';
import { AuthService } from '../../../core/auth/auth.service';
import { ApiCache } from '../../../core/http/api-cache';
import { NotificationsSocketService } from '../../../core/notifications/notifications-socket.service';
import { TicketCategoriesService } from '../../tickets/services/ticket-categories.service';
import { TicketCategoryStore } from '../../tickets/services/ticket-category-store';
import { TicketCategory, TicketCategoryEvent } from '../../tickets/models/ticket-categories.model';

const pageOf = (data: TicketCategory[]) => ({ data, meta: { total: data.length, page: 1, limit: 25, lastPage: 1 } });

const mockCategory: TicketCategory = {
  id: 'category-uuid-1',
  name: 'Hardware',
  description: 'Hardware tickets',
  titlePrefix: 'HW',
  organizationId: 'org-geo',
  createdAt: '2026-06-01T00:00:00.000Z',
  updatedAt: '2026-06-01T00:00:00.000Z',
};

describe('Categories', () => {
  let component: Categories;
  let fixture: ComponentFixture<Categories>;
  let serviceMock: {
    list: ReturnType<typeof vi.fn>;
    options: ReturnType<typeof vi.fn>;
    create: ReturnType<typeof vi.fn>;
    update: ReturnType<typeof vi.fn>;
    delete: ReturnType<typeof vi.fn>;
  };
  let changes: Subject<TicketCategoryEvent>;

  beforeEach(async () => {
    serviceMock = {
      list: vi.fn().mockReturnValue(of(pageOf([mockCategory]))),
      options: vi.fn().mockReturnValue(of([mockCategory])),
      create: vi.fn().mockReturnValue(of(mockCategory)),
      update: vi.fn().mockReturnValue(of(mockCategory)),
      delete: vi.fn().mockReturnValue(of(mockCategory)),
    };
    changes = new Subject();

    await TestBed.configureTestingModule({
      imports: [Categories],
      providers: [
        provideRouter([]),
        { provide: TicketCategoriesService, useValue: serviceMock },
        { provide: AuthService, useValue: { currentUser: () => ({ id: 'admin' }), organizationId: () => 'org-geo' } },
        { provide: NotificationsSocketService, useValue: { categoryChanges: changes, connected: signal(true) } },
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(Categories);
    component = fixture.componentInstance;
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
  });

  it('loads one page of categories, A–Z by name, with their title prefix', () => {
    expect(serviceMock.list).toHaveBeenCalledWith({ page: 1, limit: 25, sortField: 'name', sortOrder: 'asc' });
    expect(component.categories.rows()).toEqual([mockCategory]);
    expect(component.categories.total()).toBe(1);
    expect(fixture.nativeElement.textContent).toContain('Title prefix');
    expect(fixture.nativeElement.textContent).toContain('[HW]');
  });

  it('shows an error when a load fails', async () => {
    serviceMock.list.mockReturnValue(throwError(() => new Error('network error')));
    component.load();
    await fixture.whenStable();
    fixture.detectChanges();
    expect(component.categories.error()).toBeTruthy();
    expect(fixture.nativeElement.textContent).toContain('Couldn\'t load ticket categories. Try again.');
    expect(component.categories.loading()).toBe(false);
  });

  it('opens the shared dialog empty for create and with the category for edit', () => {
    component.openCreate();
    expect(component.isDialogOpen()).toBe(true);
    expect(component.editingCategory()).toBeNull();
    component.openEdit(mockCategory);
    expect(component.editingCategory()).toBe(mockCategory);
  });

  it('reloads the page from the server after a create', async () => {
    const created: TicketCategory = { ...mockCategory, id: 'category-uuid-2', name: 'Software', titlePrefix: 'SW' };
    serviceMock.list.mockReturnValue(of(pageOf([mockCategory, created])));
    component.openCreate();
    component.onSaved(created);
    await fixture.whenStable();
    expect(component.categories.rows()).toContain(created);
    expect(component.isDialogOpen()).toBe(false);
  });

  it('patches an edited category in place', () => {
    const updated: TicketCategory = { ...mockCategory, name: 'Hardware (updated)', titlePrefix: null };
    component.openEdit(mockCategory);
    component.onSaved(updated);
    expect(component.categories.rows()[0]).toEqual(updated);
    expect(component.isDialogOpen()).toBe(false);
  });

  it('reloads when another user changes categories, without a page refresh', async () => {
    const created: TicketCategory = { ...mockCategory, id: 'category-uuid-3', name: 'Network', titlePrefix: 'NET' };
    serviceMock.list.mockReturnValue(of(pageOf([mockCategory, created])));
    // The socket service invalidates cached lookups when a category event arrives.
    TestBed.inject(ApiCache).invalidate(['lookups']);
    await fixture.whenStable();
    expect(component.categories.rows()).toContain(created);
  });

  it('removes a category after confirming delete, here and in every open picker', async () => {
    const store = TestBed.inject(TicketCategoryStore);
    store.load();
    serviceMock.list.mockReturnValue(of(pageOf([])));
    component.askDelete(mockCategory);
    component.confirmDelete();
    await fixture.whenStable();

    expect(serviceMock.delete).toHaveBeenCalledWith(mockCategory.id);
    expect(component.categories.rows()).toEqual([]);
    expect(component.categoryToDelete()).toBeNull();
    expect(store.find(mockCategory.id)).toBeNull();
  });

  it('shows an error when delete fails and keeps the category in the list', () => {
    serviceMock.delete.mockReturnValue(throwError(() => new Error('boom')));

    component.askDelete(mockCategory);
    component.confirmDelete();

    expect(component.error()).toBe('Couldn\'t delete the category. Try again.');
    expect(component.categories.rows()).toEqual([mockCategory]);
    expect(component.isDeleting()).toBe(false);
  });
});
