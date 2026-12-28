import { ChangeDetectionStrategy, Component, signal, viewChild } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { DatePickerModule } from 'primeng/datepicker';
import { Popover, PopoverModule } from 'primeng/popover';
import { vi } from 'vitest';

import { PickerNav } from './picker-nav';

@Component({
  imports: [PopoverModule, PickerNav],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <button #trigger type="button" id="trigger" (click)="pop.toggle($event)">Assignee</button>
    <p-popover #pop>
      <div appPickerNav>
        @if (searchable()) { <input type="search" aria-label="Search" /> }
        <ul role="menu">
          @for (name of names(); track name) {
            <li><button type="button" role="menuitemradio" [attr.aria-checked]="name === chosen()" (click)="chosen.set(name)">{{ name }}</button></li>
          }
        </ul>
        @if (more()) { <button type="button" data-picker-more (click)="loadMore()">Show more</button> }
      </div>
    </p-popover>
  `,
})
class Host {
  readonly pop = viewChild.required<Popover>('pop');
  readonly searchable = signal(true);
  readonly more = signal(false);
  readonly names = signal(['Ana', 'Ben', 'Carla']);
  readonly chosen = signal('');
  loadMore(): void { this.names.update((names) => [...names, 'Dino']); this.more.set(false); }
}

@Component({
  imports: [PopoverModule, DatePickerModule, PickerNav],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <button type="button" id="due" (click)="pop.toggle($event)">Due date</button>
    <p-popover #pop><div appPickerNav><p-datepicker [inline]="true" /></div></p-popover>
  `,
})
class CalendarHost {
  readonly pop = viewChild.required<Popover>('pop');
}

describe('PickerNav', () => {
  let fixture: ComponentFixture<Host>;
  let host: Host;

  const settle = async () => { fixture.detectChanges(); await fixture.whenStable(); fixture.detectChanges(); };
  const trigger = () => fixture.nativeElement.querySelector('#trigger') as HTMLButtonElement;
  const focused = () => document.activeElement as HTMLElement;
  const press = (key: string) => {
    const event = new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true });
    focused().dispatchEvent(event);
    fixture.detectChanges();
    return event;
  };
  const open = async () => { trigger().focus(); trigger().click(); await settle(); };

  beforeEach(() => {
    fixture = TestBed.createComponent(Host);
    host = fixture.componentInstance;
    document.body.appendChild(fixture.nativeElement);
    fixture.detectChanges();
  });
  afterEach(() => fixture.destroy());

  it('starts on the search field and walks the options with the arrow keys', async () => {
    await open();
    expect(focused().getAttribute('aria-label')).toBe('Search');
    press('ArrowDown');
    expect(focused().textContent).toBe('Ana');
    press('ArrowDown'); press('ArrowDown');
    expect(focused().textContent).toBe('Carla');
    press('ArrowDown');
    expect(focused().textContent).toBe('Ana');
    press('End');
    expect(focused().textContent).toBe('Carla');
    press('Home'); press('ArrowUp');
    expect(focused().getAttribute('aria-label')).toBe('Search');
  });

  it('starts on the chosen option when there is no search field', async () => {
    host.searchable.set(false);
    host.chosen.set('Ben');
    await open();
    expect(focused().textContent).toBe('Ben');
  });

  it('goes back to the search field when someone types on an option', async () => {
    await open();
    press('ArrowDown'); press('m');
    expect(focused().getAttribute('aria-label')).toBe('Search');
  });

  it('closes only the picker on Escape and returns focus to its trigger', async () => {
    const behind = vi.fn();
    document.addEventListener('keydown', behind);
    await open();
    press('ArrowDown');
    behind.mockClear();
    press('Escape');
    await settle();
    expect(host.pop().overlayVisible).toBe(false);
    expect(focused()).toBe(trigger());
    expect(behind).not.toHaveBeenCalled();
    document.removeEventListener('keydown', behind);
  });

  it('loads more with Enter and keeps the place in the list', async () => {
    host.more.set(true);
    await open();
    press('ArrowDown'); press('End');
    expect(focused().textContent).toBe('Show more');
    press('Enter');
    await settle();
    expect(focused().textContent).toBe('Carla');
    press('ArrowDown');
    expect(focused().textContent).toBe('Dino');
  });

  it('starts on today in a calendar, and Escape closes the popover', async () => {
    const calendar = TestBed.createComponent(CalendarHost);
    document.body.appendChild(calendar.nativeElement);
    const settleCalendar = async () => { calendar.detectChanges(); await new Promise((resolve) => setTimeout(resolve, 20)); calendar.detectChanges(); };
    calendar.detectChanges();
    const due = calendar.nativeElement.querySelector('#due') as HTMLButtonElement;
    due.click();
    await settleCalendar();
    expect(focused().closest('.p-datepicker-today')).toBeTruthy();
    press('Escape');
    await settleCalendar();
    expect(calendar.componentInstance.pop().overlayVisible).toBe(false);
    expect(focused()).toBe(due);
    calendar.destroy();
  });
});
