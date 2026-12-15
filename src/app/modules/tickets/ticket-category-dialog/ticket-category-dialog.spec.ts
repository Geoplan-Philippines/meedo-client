import { HttpErrorResponse } from '@angular/common/http';
import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Subject, of, throwError } from 'rxjs';
import { vi } from 'vitest';

import { AuthService } from '../../../core/auth/auth.service';
import { NotificationsSocketService } from '../../../core/notifications/notifications-socket.service';
import { TicketCategory } from '../models/ticket-categories.model';
import { TicketCategoriesService } from '../services/ticket-categories.service';
import { TicketCategoryStore } from '../services/ticket-category-store';
import { TicketCategoryDialog, cleanPrefixInput } from './ticket-category-dialog';

const bugFix: TicketCategory = { id: 'bug-fix', name: 'Bug Fix', titlePrefix: 'BUG', organizationId: 'org-1', createdAt: '', updatedAt: '' };

describe('TicketCategoryDialog', () => {
  let fixture: ComponentFixture<TicketCategoryDialog>;
  let component: TicketCategoryDialog;
  let service: { create: ReturnType<typeof vi.fn>; update: ReturnType<typeof vi.fn>; options: ReturnType<typeof vi.fn> };

  const open = (inputs: { category?: TicketCategory | null; initialName?: string } = {}) => {
    fixture.componentRef.setInput('category', inputs.category ?? null);
    fixture.componentRef.setInput('initialName', inputs.initialName ?? '');
    fixture.componentRef.setInput('visible', true);
    fixture.detectChanges();
  };
  const typePrefix = (value: string) => {
    const field = document.getElementById('ticket-category-prefix') as HTMLInputElement;
    field.value = value;
    field.dispatchEvent(new Event('input'));
    fixture.detectChanges();
  };

  beforeEach(async () => {
    service = { create: vi.fn().mockReturnValue(of(bugFix)), update: vi.fn().mockReturnValue(of(bugFix)), options: vi.fn().mockReturnValue(of([])) };
    await TestBed.configureTestingModule({
      imports: [TicketCategoryDialog],
      providers: [
        { provide: TicketCategoriesService, useValue: service },
        { provide: AuthService, useValue: { currentUser: () => ({ id: 'admin' }), organizationId: () => 'org-1' } },
        { provide: NotificationsSocketService, useValue: { categoryChanges: new Subject(), connected: signal(true) } },
      ],
    }).compileComponents();
    fixture = TestBed.createComponent(TicketCategoryDialog);
    component = fixture.componentInstance;
  });

  it('shows the prefix field with its help text and suggests a prefix from the name while creating', () => {
    open();
    expect(document.body.textContent).toContain('Title prefix');
    expect(document.body.textContent).toContain('Added to the start of ticket titles, e.g. BUG becomes [BUG]');
    component.form.controls.name.setValue('Improvement');
    expect(component.form.controls.titlePrefix.value).toBe('IMPROV');
    component.form.controls.name.setValue('Bug Fix');
    expect(component.form.controls.titlePrefix.value).toBe('BUG');
  });

  it('starts from the typed picker search and stops following the name once the prefix is edited', () => {
    open({ initialName: '  Bug Fix  ' });
    expect(component.form.getRawValue()).toMatchObject({ name: 'Bug Fix', titlePrefix: 'BUG' });
    typePrefix('[ops]');
    component.form.controls.name.setValue('Operations');
    expect(component.form.controls.titlePrefix.value).toBe('OPS');
  });

  it('keeps prefix input to letters and digits, uppercased, at most 10', () => {
    expect(cleanPrefixInput('[bug-1 x]')).toBe('BUG1X');
    expect(cleanPrefixInput('abcdefghijkl')).toBe('ABCDEFGHIJ');
  });

  it('rejects a one-character prefix and allows none', () => {
    open({ initialName: 'Bug Fix' });
    typePrefix('B');
    component.save();
    expect(service.create).not.toHaveBeenCalled();
    fixture.detectChanges();
    expect(document.body.textContent).toContain('Use 2 to 10 letters or digits, like BUG.');
    typePrefix('');
    component.save();
    expect(service.create).toHaveBeenCalledWith({ name: 'Bug Fix', description: '', titlePrefix: null });
  });

  it('creates the documented payload, adds it to the shared list and reports it', () => {
    const saved = vi.fn();
    component.saved.subscribe(saved);
    open({ initialName: 'Bug Fix' });
    component.save();
    expect(service.create).toHaveBeenCalledWith({ name: 'Bug Fix', description: '', titlePrefix: 'BUG' });
    expect(saved).toHaveBeenCalledWith(bugFix);
    expect(TestBed.inject(TicketCategoryStore).find('bug-fix')).toEqual(bugFix);
  });

  it('puts a prefix conflict under the prefix field and a name conflict under the name', () => {
    open({ initialName: 'Defect' });
    const conflict = (message: string) => new HttpErrorResponse({ status: 409, error: { message } });
    service.create.mockReturnValue(throwError(() => conflict('The prefix DEFECT is already used by "Bug Fix". Choose another prefix.')));
    component.save();
    expect(component.prefixError()).toContain('already used by "Bug Fix"');
    expect(component.nameError()).toBeNull();
    service.create.mockReturnValue(throwError(() => conflict('A category named "Defect" already exists. Choose another name.')));
    component.save();
    expect(component.nameError()).toContain('already exists');
    expect(component.isSaving()).toBe(false);
  });

  it('edits without auto-filling, offers the suggestion, and clears the prefix with null', () => {
    open({ category: { ...bugFix, titlePrefix: null, name: 'Improvement' } });
    expect(component.form.controls.titlePrefix.value).toBe('');
    expect(component.showSuggestion()).toBe(true);
    component.useSuggestion();
    expect(component.form.controls.titlePrefix.value).toBe('IMPROV');
    typePrefix('');
    component.save();
    expect(service.update).toHaveBeenCalledWith('bug-fix', { name: 'Improvement', description: '', titlePrefix: null });
  });
});
