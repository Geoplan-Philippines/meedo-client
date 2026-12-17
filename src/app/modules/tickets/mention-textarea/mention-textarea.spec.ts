import { Component, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { FormControl, ReactiveFormsModule } from '@angular/forms';
import { of } from 'rxjs';
import { vi } from 'vitest';

import { MentionCandidate } from '../models/ticket-comment.model';
import { CommentsService } from '../services/comments.service';
import { MentionTextarea } from './mention-textarea';

const people: MentionCandidate[] = [
  { memberId: 'm1', userId: 'user_123', name: 'Chester Luke Maligaso', email: 'chester@example.test', image: null },
  { memberId: 'm2', userId: 'user_456', name: null, email: 'ana@example.test', image: null },
];

@Component({
  selector: 'app-mention-host',
  imports: [MentionTextarea, ReactiveFormsModule],
  template: `<app-mention-textarea [formControl]="control" [ticketId]="ticketId()" ariaLabel="Add a comment" [mentionsEnabled]="mentionsEnabled()" [submitOnEnter]="submitOnEnter()" (submitted)="submitted = submitted + 1" (escaped)="escaped = escaped + 1" />`,
})
class MentionHost {
  readonly control = new FormControl('', { nonNullable: true });
  readonly ticketId = signal('ticket-1');
  readonly mentionsEnabled = signal(true);
  readonly submitOnEnter = signal(true);
  submitted = 0;
  escaped = 0;
}

describe('MentionTextarea', () => {
  let fixture: ComponentFixture<MentionHost>;
  let host: MentionHost;
  let candidates: ReturnType<typeof vi.fn>;
  const field = () => fixture.nativeElement.querySelector('textarea') as HTMLTextAreaElement;
  const options = () => [...fixture.nativeElement.querySelectorAll('[role="option"]')] as HTMLElement[];

  const type = (value: string) => {
    const element = field();
    element.focus();
    element.value = value;
    element.setSelectionRange(value.length, value.length);
    element.dispatchEvent(new Event('input'));
    fixture.detectChanges();
  };
  const press = (key: string, init: KeyboardEventInit = {}) => {
    const event = new KeyboardEvent('keydown', { key, cancelable: true, bubbles: true, ...init });
    field().dispatchEvent(event);
    fixture.detectChanges();
    return event;
  };
  const search = async (value: string) => {
    type(value);
    await vi.advanceTimersByTimeAsync(200);
    fixture.detectChanges();
  };

  beforeEach(async () => {
    vi.useFakeTimers();
    // jsdom has no layout, so it does not implement scrollIntoView.
    Element.prototype.scrollIntoView = vi.fn();
    candidates = vi.fn().mockReturnValue(of(people));
    await TestBed.configureTestingModule({
      imports: [MentionHost],
      providers: [{ provide: CommentsService, useValue: { mentionCandidates: candidates } }],
    }).compileComponents();
    fixture = TestBed.createComponent(MentionHost);
    host = fixture.componentInstance;
    fixture.detectChanges();
  });

  afterEach(() => vi.useRealTimers());

  it('lists people as you type after @, with combobox semantics on the box', async () => {
    await search('noiceee @ch');
    expect(candidates).toHaveBeenLastCalledWith('ticket-1', 'ch');
    expect(options().map((option) => option.querySelector('.mention-option__name')?.textContent?.trim())).toEqual([
      'Chester Luke Maligaso',
      'ana@example.test',
    ]);
    expect(field().getAttribute('aria-autocomplete')).toBe('list');
    expect(field().getAttribute('aria-activedescendant')).toBe(options()[0].id);
    expect(options()[0].getAttribute('aria-selected')).toBe('true');
  });

  it('picks with the keyboard and stores the mention as a token with the user id', async () => {
    await search('noiceee @ch');
    press('ArrowDown');
    press('ArrowUp');
    const enter = press('Enter');
    expect(enter.defaultPrevented).toBe(true);
    expect(host.submitted).toBe(0);
    expect(field().value).toBe('noiceee @Chester Luke Maligaso ');
    expect(host.control.value).toBe('noiceee @[Chester Luke Maligaso](user_123) ');
    expect(options()).toEqual([]);
  });

  it('uses the email for someone without a name and can pick by click', async () => {
    await search('@an');
    options()[1].click();
    fixture.detectChanges();
    expect(host.control.value).toBe('@[ana@example.test](user_456) ');
  });

  it('closes the list on Esc without leaving the box, and sends on Enter once closed', async () => {
    await search('hi @ch');
    const escape = press('Escape');
    expect(escape.defaultPrevented).toBe(true);
    expect(host.escaped).toBe(0);
    expect(options()).toEqual([]);
    press('Enter');
    expect(host.submitted).toBe(1);
    press('Escape');
    expect(host.escaped).toBe(1);
  });

  it('keeps Shift+Enter for new lines', async () => {
    const event = press('Enter', { shiftKey: true });
    expect(event.defaultPrevented).toBe(false);
    expect(host.submitted).toBe(0);
  });

  it('shows saved mentions by name and removes one whole with Backspace', () => {
    host.control.setValue('cc @[Chester](user_123)');
    fixture.detectChanges();
    expect(field().value).toBe('cc @Chester');
    field().focus();
    field().setSelectionRange(11, 11);
    const backspace = press('Backspace');
    expect(backspace.defaultPrevented).toBe(true);
    expect(field().value).toBe('cc ');
    expect(host.control.value).toBe('cc ');
  });

  it('turns a mention back into plain text when its name is edited', () => {
    host.control.setValue('cc @[Chester](user_123) ok');
    fixture.detectChanges();
    type('cc @Chestr ok');
    expect(host.control.value).toBe('cc @Chestr ok');
  });

  it('does not search for email addresses', async () => {
    await search('mail ana@example');
    expect(candidates).not.toHaveBeenCalled();
    expect(options()).toEqual([]);
  });

  it('treats @ as plain text while mentions are off, and closes an open list', async () => {
    await search('hi @che');
    expect(options().length).toBeGreaterThan(0);
    host.mentionsEnabled.set(false);
    fixture.detectChanges();
    expect(options()).toEqual([]);
    candidates.mockClear();
    await search('hi @ana');
    expect(candidates).not.toHaveBeenCalled();
    expect(host.control.value).toBe('hi @ana');
    expect(field().hasAttribute('aria-autocomplete')).toBe(false);
  });

  it('submits on Ctrl or Cmd + Enter only when plain Enter adds a line', () => {
    host.submitOnEnter.set(false);
    fixture.detectChanges();
    type('Dear client,');
    expect(press('Enter').defaultPrevented).toBe(false);
    expect(host.submitted).toBe(0);
    press('Enter', { ctrlKey: true });
    press('Enter', { metaKey: true });
    expect(host.submitted).toBe(2);
  });
});
