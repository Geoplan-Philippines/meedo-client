import { TicketDraft, fromDateKey, isBlankTicketDraft, readTicketDraft, stripAttachments, toDateKey } from './ticket-draft';

const blank: TicketDraft = {
  title: '', description: '', priority: 'MEDIUM', ticketStatusId: '', categoryId: '', projectId: '', teamId: '',
  assigneeIds: [], dueDate: null, project: null, assignees: [], hadAttachments: false,
};

describe('ticket drafts', () => {
  it('strips uploaded images and file chips and says so', () => {
    const markdown = 'Steps:\n\n![screenshot](https://res.example.test/a.png)\n\n\n<a data-file="true" href="https://res.example.test/log.txt" data-name="log.txt">log.txt</a>\n\nThen it fails.';
    expect(stripAttachments(markdown)).toEqual({ text: 'Steps:\n\nThen it fails.', removed: true });
    expect(stripAttachments('No files [link](https://example.test)')).toEqual({ text: 'No files [link](https://example.test)', removed: false });
  });

  it('stores due dates as local calendar days', () => {
    const date = new Date(2026, 11, 31);
    expect(toDateKey(date)).toBe('2026-12-31');
    expect(fromDateKey('2026-12-31')?.getTime()).toBe(date.getTime());
    expect(fromDateKey('not a date')).toBeNull();
  });

  it('treats an untouched form as blank, including the page project', () => {
    expect(isBlankTicketDraft(blank, null)).toBe(true);
    expect(isBlankTicketDraft({ ...blank, projectId: 'p1' }, 'p1')).toBe(true);
    expect(isBlankTicketDraft({ ...blank, projectId: 'p1' }, null)).toBe(false);
    expect(isBlankTicketDraft({ ...blank, title: 'x' }, null)).toBe(false);
    expect(isBlankTicketDraft({ ...blank, hadAttachments: true }, null)).toBe(false);
    expect(isBlankTicketDraft({ ...blank, priority: 'HIGH' }, null)).toBe(false);
  });

  it('reads only well-formed fields from storage', () => {
    expect(readTicketDraft(null)).toBeNull();
    expect(readTicketDraft({ title: 'Kept', priority: 'NOPE', assigneeIds: ['a', 4], assignees: [{ id: 'x' }], hadAttachments: 'yes' })).toEqual({
      ...blank, title: 'Kept', assigneeIds: ['a'],
    });
  });
});
