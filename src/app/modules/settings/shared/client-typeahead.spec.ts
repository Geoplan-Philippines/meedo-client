import { ComponentFixture, TestBed } from '@angular/core/testing';
import { of, throwError } from 'rxjs';
import { vi } from 'vitest';
import { ClientsService } from '../customers/services/clients.service';
import { ClientTypeahead } from './client-typeahead';
import { PICKER_SEARCH_DEBOUNCE_MS } from '../../../shared/data/paged-search';

const pause = () => new Promise((resolve) => setTimeout(resolve, PICKER_SEARCH_DEBOUNCE_MS + 50));

describe('ClientTypeahead', () => {
  const client = { id: 'example-client', name: 'Example Client', customerName: 'Example Client', isArchived: false };
  const second = { ...client, id: 'second', name: 'Second' };
  const page = (data: unknown[], total = data.length, number = 1) => of({ data, meta: { page: number, limit: 20, total, lastPage: Math.ceil(total / 20) } });
  const api = { options: vi.fn(), get: vi.fn() };
  let fixture: ComponentFixture<ClientTypeahead>;
  let picker: ClientTypeahead;

  const input = () => fixture.nativeElement.querySelector('input') as HTMLInputElement;
  // The results are on the page body, outside the component.
  const panel = () => document.querySelector('.cdk-overlay-container .results');
  const options = () => [...document.querySelectorAll<HTMLElement>('.cdk-overlay-container [role=option]')];
  const press = (key: string) => {
    const event = new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true });
    input().dispatchEvent(event);
    fixture.detectChanges();
    return event;
  };
  const openPicker = async () => { picker.show(); await pause(); fixture.detectChanges(); };

  beforeEach(() => {
    vi.clearAllMocks();
    api.options.mockReturnValue(page([client]));
    api.get.mockReturnValue(of(client));
    TestBed.configureTestingModule({ imports: [ClientTypeahead], providers: [{ provide: ClientsService, useValue: api }] });
    fixture = TestBed.createComponent(ClientTypeahead);
    picker = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('searches the lightweight picker rows server-side in pages of twenty and selects a result', async () => {
    const selected = vi.fn(); picker.valueChange.subscribe(selected);
    await openPicker();
    expect(api.options).toHaveBeenCalledWith({ page: 1, limit: 20, includeArchived: false });
    input().value = ' Example '; input().dispatchEvent(new Event('input'));
    // Typing is debounced: one request after the pause, not one per keystroke.
    expect(api.options).toHaveBeenCalledTimes(1);
    await pause(); fixture.detectChanges();
    expect(api.options).toHaveBeenLastCalledWith({ page: 1, limit: 20, search: 'Example', includeArchived: false });
    expect(options()[0].querySelector('b')?.textContent).toBe('Example');
    options()[0].click();
    expect(selected).toHaveBeenCalledWith(client);
  });

  it('opens the results outside the component, so a scrolling container cannot clip them', async () => {
    await openPicker();
    expect(panel()).toBeTruthy();
    expect(fixture.nativeElement.contains(panel())).toBe(false);
  });

  it('appends the next page on "Show more"', async () => {
    api.options.mockReturnValueOnce(page([client], 2));
    await openPicker();
    api.options.mockReturnValueOnce(page([second], 2, 2));
    picker.results.loadMore(); await pause();
    expect(api.options).toHaveBeenLastCalledWith(expect.objectContaining({ page: 2 }));
  });

  it('shows empty and error states', async () => {
    api.options.mockReturnValueOnce(page([]));
    await openPicker();
    expect(panel()?.textContent).toContain('No clients yet');
    api.options.mockReturnValueOnce(page([]));
    picker.results.search('zz'); await pause(); fixture.detectChanges();
    expect(panel()?.textContent).toContain('No clients found');
    api.options.mockReturnValueOnce(throwError(() => new Error('Invented failure')));
    picker.results.refresh(); await pause(); fixture.detectChanges();
    expect(panel()?.querySelector('[role=alert]')?.textContent).toContain('Could not load clients.');
  });

  it('moves through the results with the arrow keys and picks with Enter', async () => {
    api.options.mockReturnValue(page([client, second]));
    const selected = vi.fn(); picker.valueChange.subscribe(selected);
    await openPicker();
    expect(input().getAttribute('aria-activedescendant')).toBeNull();
    press('ArrowDown'); press('ArrowDown');
    expect(input().getAttribute('aria-activedescendant')).toBe(options()[1].id);
    press('ArrowDown');
    expect(input().getAttribute('aria-activedescendant')).toBe(options()[0].id);
    press('ArrowUp');
    expect(input().getAttribute('aria-activedescendant')).toBe(options()[1].id);
    // Enter picks; it must not submit the form around the field.
    expect(press('Enter').defaultPrevented).toBe(true);
    expect(selected).toHaveBeenCalledWith(second);
    expect(picker.open()).toBe(false);
    press('ArrowDown');
    expect(picker.open()).toBe(true);
  });

  it('highlights the best match once a search has answered', async () => {
    const selected = vi.fn(); picker.valueChange.subscribe(selected);
    await openPicker();
    input().value = 'Exa'; input().dispatchEvent(new Event('input'));
    press('Enter');
    expect(selected).not.toHaveBeenCalled();
    await pause(); fixture.detectChanges();
    press('Enter');
    expect(selected).toHaveBeenCalledWith(client);
  });

  it('closes on Escape without bubbling and closes on outside click', async () => {
    await openPicker();
    const parentEscape = vi.fn();
    fixture.nativeElement.addEventListener('keydown', parentEscape);
    press('Escape');
    expect(picker.open()).toBe(false);
    expect(parentEscape).not.toHaveBeenCalled();

    picker.show();
    fixture.detectChanges();
    input().click();
    expect(picker.open()).toBe(true);
    document.body.click();
    expect(picker.open()).toBe(false);
  });
});
