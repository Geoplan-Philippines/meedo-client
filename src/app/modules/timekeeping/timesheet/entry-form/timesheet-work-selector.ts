import { ChangeDetectionStrategy, Component, DestroyRef, computed, effect, inject, input, output, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { SelectModule } from 'primeng/select';
import { TimesheetService } from '../services/timesheet.service';
import { TimesheetProject, TimesheetTicket } from '../models/timesheet.model';
import { TimesheetProjectPicker } from './timesheet-project-picker';
import { pagedSearch } from '../../../../shared/data/paged-search';
import { PickerMessagePipe } from '../../../../shared/pipes/picker-message';
import { MatchText } from '../../../../shared/ui/match-text/match-text';

export interface EntryWorkSelection {
  mode: 'ticket' | 'description';
  ticketId: string | null;
  projectId: string | null;
  description: string;
  ticket?: Pick<TimesheetTicket, 'id' | 'ticketNumber' | 'title'> | null;
}

@Component({
  selector: 'app-timesheet-work-selector', imports: [FormsModule, SelectModule, MatchText, PickerMessagePipe, TimesheetProjectPicker], changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <fieldset [disabled]="readonly() || creating()">
      <legend>Work description</legend>
      @if (!readonly()) { <div class="mode-buttons" role="group" aria-label="Entry mode"><button type="button" [attr.aria-pressed]="mode() === 'ticket'" (click)="setMode('ticket')">Pick a ticket</button><button type="button" [attr.aria-pressed]="mode() === 'description'" (click)="setMode('description')">Type a description</button></div> }
      @if (mode() === 'ticket') {
        @if (selected(); as ticket) { <p class="ticket-reference">Ticket #{{ ticket.ticketNumber }}  -  {{ ticket.title }}</p> }
        @if (!readonly()) {
          <label [for]="fieldId+'-ticket'">Ticket (required)</label>
          <p-select
            #ticketSelect
            [inputId]="fieldId+'-ticket'"
            [ngModel]="value().ticketId"
            (ngModelChange)="selectTicket($event)"
            [ngModelOptions]="{standalone:true}"
            [options]="options()"
            optionLabel="label"
            optionValue="id"
            placeholder="Choose a ticket"
            [filter]="true"
            filterBy="title"
            filterPlaceholder="Search by title"
            (onFilter)="results.search($event.filter)"
            (onShow)="openTickets()"
            [emptyMessage]="'tickets' | pickerMessage: results.state()"
            [emptyFilterMessage]="'tickets' | pickerMessage: results.state()"
            [disabled]="creating()"
            scrollHeight="min(18rem, 45dvh)"
            panelStyleClass="timesheet-project-panel"
            appendTo="body"
            [fluid]="true"
          >
            <ng-template #item let-ticket>
              <span class="p-select-option-label"><span class="ds-mono">#{{ ticket.ticketNumber }}</span> - <app-match-text [text]="ticket.title" [query]="ticketSelect.filterValue" /></span>
            </ng-template>
            <ng-template #footer>
              @if (results.hasMore()) {
                <div class="more"><span>{{ results.items().length }} of {{ results.total() }}</span><button type="button" [disabled]="results.loading()" (click)="results.loadMore()">Show more</button></div>
              }
            </ng-template>
          </p-select>
          <p>Shows tickets assigned to you or created by you (admins: any ticket). Not listed? Create one below.</p>
          <button type="button" (click)="quickCreate.set(!quickCreate())">Create ticket</button>
          @if (quickCreate()) {
            <section class="quick-create" aria-label="Quick create ticket"><label [for]="fieldId+'-title'">New ticket title (required)</label><input [id]="fieldId+'-title'" [(ngModel)]="newTitle" [ngModelOptions]="{standalone:true}" maxlength="200" />
              <label [for]="fieldId+'-new-project'">Ticket project (optional)</label><app-timesheet-project-picker [inputId]="fieldId+'-new-project'" [value]="newProjectId || null" placeholder="No project" ariaLabel="Ticket project" (changed)="newProjectId = $event?.id ?? ''" />
              <p>Members are assigned to their new ticket automatically. No approval is needed.</p><button type="button" (click)="createTicket()">{{ creating() ? 'Creating...' : 'Create and select ticket' }}</button>
            </section>
          }
        }
        <p>The ticket supplies the project and description. Its title is saved as a snapshot.</p>
        <label [for]="fieldId+'-snapshot'">Description from ticket</label><textarea [id]="fieldId+'-snapshot'" [value]="value().description" readonly></textarea>
      } @else {
        <label [for]="fieldId+'-description'">Description (required)</label><textarea [id]="fieldId+'-description'" [ngModel]="value().description" (ngModelChange)="describe($event)" [ngModelOptions]="{standalone:true}" maxlength="1000" [attr.aria-describedby]="fieldId+'-counter'" [readOnly]="readonly()"></textarea><small [id]="fieldId+'-counter'" aria-live="polite">{{ value().description.trim().length }} / 1000 characters</small>
        <label [for]="fieldId+'-project'">Project (optional)</label><app-timesheet-project-picker [inputId]="fieldId+'-project'" [value]="value().projectId" [known]="projects()" placeholder="No project" ariaLabel="Project" [disabled]="readonly()" (changed)="projectChanged($event?.id ?? '')" />
      }
      @if (error()) { <p role="alert">{{ error() }}</p> }
    </fieldset>
  `,
  styleUrl: './timesheet-entry-form.css',
})
export class TimesheetWorkSelector {
  private static nextId = 0;
  readonly fieldId = 'timesheet-work-' + TimesheetWorkSelector.nextId++;
  /** `projects`: projects already known from loaded entries, so the current one keeps its label. */
  readonly value = input.required<EntryWorkSelection>(); readonly projects = input<TimesheetProject[]>([]); readonly readonly = input(false);
  readonly changed = output<EntryWorkSelection>();
  private readonly api = inject(TimesheetService); private readonly destroy = inject(DestroyRef);
  readonly mode = signal<'ticket' | 'description'>('description'); readonly selected = signal<EntryWorkSelection['ticket']>(null);
  /** Tickets the person may log time on, searched by title on the server. */
  readonly results = pagedSearch<TimesheetTicket>({ fetch: ({ page, search }) => this.api.getTickets(page, search) });
  /** The chosen ticket stays an option when a search leaves it out, so the field never goes blank. */
  readonly options = computed(() => {
    const found = this.results.items(); const { ticketId, projectId } = this.value(); const current = this.selected();
    const tickets = current && current.id === ticketId && !found.some(ticket => ticket.id === ticketId) ? [{ ...current, projectId }, ...found] : found;
    return tickets.map(ticket => ({ ...ticket, label: `#${ticket.ticketNumber} - ${ticket.title}` }));
  });
  readonly creating = signal(false); readonly error = signal('');
  readonly quickCreate = signal(false);
  newTitle = ''; newProjectId = '';
  constructor() { effect(() => { const value = this.value(); this.mode.set(value.mode); this.selected.set(value.ticket); }); }
  setMode(mode: EntryWorkSelection['mode']) { this.mode.set(mode); this.error.set(''); this.changed.emit({ ...this.value(), mode, ticketId: null, ticket: null, description: mode === 'ticket' ? '' : this.value().description }); if (mode === 'ticket') { this.results.reset(); this.results.open(); } }
  describe(description: string) { this.changed.emit({ ...this.value(), mode: 'description', ticketId: null, ticket: null, description }); }
  projectChanged(id: string) { this.changed.emit({ ...this.value(), projectId: id || null }); }
  /** Loads the first page on the first open, and tries again after a failure. */
  openTickets() { if (this.results.failed()) this.results.refresh(); else this.results.open(); }
  selectTicket(id: string) { const ticket = this.options().find(item => item.id === id); if (ticket) this.pick(ticket); }
  private pick(ticket: TimesheetTicket) { this.selected.set(ticket); this.changed.emit({ mode: 'ticket', ticketId: ticket.id, projectId: ticket.projectId, description: ticket.title, ticket }); }
  createTicket() {
    const title = this.newTitle.trim(); if (!title || title.length > 200) { this.error.set('Enter a ticket title of at most 200 characters.'); return; }
    this.creating.set(true); this.error.set(''); this.api.createTicket(title, this.newProjectId || null).pipe(takeUntilDestroyed(this.destroy)).subscribe({ next: ticket => { this.pick(ticket); this.quickCreate.set(false); this.creating.set(false); this.newTitle = ''; }, error: () => { this.creating.set(false); this.error.set('Could not create a ticket. Check project membership and try again.'); } });
  }
}
