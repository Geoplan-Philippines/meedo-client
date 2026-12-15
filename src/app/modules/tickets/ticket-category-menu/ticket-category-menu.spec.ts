import { ComponentFixture, TestBed } from '@angular/core/testing';
import { vi } from 'vitest';

import { TicketCategory } from '../models/ticket-categories.model';
import { TicketCategoryMenu } from './ticket-category-menu';

const category = (id: string, name: string, titlePrefix: string | null = null): TicketCategory => ({
  id, name, titlePrefix, organizationId: 'org-1', createdAt: '', updatedAt: '',
});

describe('TicketCategoryMenu', () => {
  let fixture: ComponentFixture<TicketCategoryMenu>;
  let component: TicketCategoryMenu;
  const text = () => (fixture.nativeElement as HTMLElement).textContent ?? '';
  const search = (value: string) => {
    const input = fixture.nativeElement.querySelector('input') as HTMLInputElement;
    input.value = value;
    input.dispatchEvent(new Event('input'));
    fixture.detectChanges();
  };

  beforeEach(() => {
    fixture = TestBed.createComponent(TicketCategoryMenu);
    component = fixture.componentInstance;
  });

  it('makes creating the main action when there are no categories', () => {
    const create = vi.fn();
    component.createRequested.subscribe(create);
    fixture.componentRef.setInput('categories', []);
    fixture.componentRef.setInput('canCreate', true);
    fixture.detectChanges();
    expect(text()).toContain('No categories yet');
    (fixture.nativeElement.querySelector('p-button button') as HTMLButtonElement).click();
    expect(create).toHaveBeenCalledWith('');
  });

  it('tells members to ask an admin instead of offering create', () => {
    fixture.componentRef.setInput('categories', []);
    fixture.componentRef.setInput('canCreate', false);
    fixture.detectChanges();
    expect(text()).toContain('Ask an organization owner or admin');
    expect(fixture.nativeElement.querySelector('button')).toBeNull();
  });

  it('filters by name or prefix, keeps Create at the bottom, and fills it with an unmatched search', () => {
    const create = vi.fn();
    const picked = vi.fn();
    component.createRequested.subscribe(create);
    component.picked.subscribe(picked);
    fixture.componentRef.setInput('categories', [category('b', 'Bug Fix', 'BUG'), category('i', 'Improvement', 'IMPROV')]);
    fixture.componentRef.setInput('canCreate', true);
    fixture.detectChanges();
    const buttons = () => [...fixture.nativeElement.querySelectorAll('button')] as HTMLButtonElement[];
    expect(buttons().at(-1)?.textContent).toContain('Create category');

    search('improv');
    expect(buttons().map((button) => button.textContent?.replace(/\s+/g, ''))).toEqual(['Improvement[IMPROV]', 'Createcategory']);
    component.onSearchEnter(new KeyboardEvent('keydown', { key: 'Enter' }));
    expect(picked).toHaveBeenCalledWith(expect.objectContaining({ id: 'i' }));

    search('Security');
    expect(text()).toContain('No categories match "Security"');
    buttons().at(-1)?.click();
    expect(create).toHaveBeenCalledWith('Security');
  });
});
