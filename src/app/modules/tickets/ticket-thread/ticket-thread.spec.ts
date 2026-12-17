import { ComponentFixture, TestBed } from '@angular/core/testing';
import { MessageService } from 'primeng/api';
import { Subject, of } from 'rxjs';
import { vi } from 'vitest';
import { AuthService } from '../../../core/auth/auth.service';
import { DRAFT_SAVE_DELAY_MS } from '../../../core/drafts/draft-storage';
import { ActivityService } from '../services/activity.service';
import { CommentsService } from '../services/comments.service';
import { TicketComment } from '../models/ticket-comment.model';
import { TicketActivity } from '../models/ticket-activity.model';
import { TICKET_COMMENT_MAX_LENGTH } from '../tickets.constants';
import { TicketThread } from './ticket-thread';

const comment: TicketComment = { id: 'comment', ticketId: 'ticket', authorMemberId: null, author: null,
  parentId: null, body: 'Original comment', canModify: true, createdAt: '2026-10-16', updatedAt: '2026-10-16', replies: [] };
const page = { data: [comment], meta: { page: 1, limit: 50, total: 1, lastPage: 1 } };
const chester = { userId: 'user_123', user: { id: 'user_123', name: 'Chester L. Maligaso', email: 'chester@example.test', image: null } };

describe('TicketThread', () => {
  let fixture: ComponentFixture<TicketThread>;
  let component: TicketThread;
  let service: { getComments: ReturnType<typeof vi.fn>; addComment: ReturnType<typeof vi.fn>; updateComment: ReturnType<typeof vi.fn>; mentionCandidates: ReturnType<typeof vi.fn> };
  let activities: TicketActivity[];

  const create = async (ticketId = 'ticket') => {
    fixture = TestBed.createComponent(TicketThread); component = fixture.componentInstance;
    fixture.componentRef.setInput('ticketId', ticketId);
    fixture.detectChanges(); await fixture.whenStable(); fixture.detectChanges();
  };
  const settle = async () => { fixture.detectChanges(); await fixture.whenStable(); fixture.detectChanges(); };
  const box = (label: string) => fixture.nativeElement.querySelector(`textarea[aria-label="${label}"]`) as HTMLTextAreaElement;
  const enterOn = (element: HTMLTextAreaElement) => {
    const event = new KeyboardEvent('keydown', { key: 'Enter', cancelable: true, bubbles: true });
    element.dispatchEvent(event);
    return event;
  };

  beforeEach(async () => {
    localStorage.clear();
    activities = [];
    service = {
      getComments: vi.fn().mockReturnValue(of(page)),
      addComment: vi.fn().mockReturnValue(of(comment)),
      updateComment: vi.fn().mockReturnValue(of(comment)),
      mentionCandidates: vi.fn().mockReturnValue(of([])),
    };
    await TestBed.configureTestingModule({ imports: [TicketThread], providers: [MessageService,
      { provide: CommentsService, useValue: service },
      { provide: ActivityService, useValue: { getActivity: () => of({ ...page, data: activities, meta: { ...page.meta, total: activities.length } }) } },
      { provide: AuthService, useValue: { currentUser: () => ({ id: 'user-qa', name: 'QA' }), organizationId: () => 'org-1' } },
    ] }).compileComponents();
    await create();
  });

  afterEach(() => vi.useRealTimers());

  it.each(['comment', 'reply', 'edit'] as const)('rejects blank and oversized %s through submit and keyboard paths', async kind => {
    if (kind === 'reply') component.startReply(comment);
    if (kind === 'edit') component.startEditComment(comment);
    await settle();
    const control = kind === 'comment' ? component.commentControl : kind === 'reply' ? component.replyControl : component.editCommentControl;
    const submit = () => kind === 'comment' ? component.postComment() : kind === 'reply' ? component.postReply(comment) : component.saveEditComment(comment);
    const field = box(kind === 'comment' ? 'Add a comment' : kind === 'reply' ? 'Write a reply' : 'Edit comment');
    for (const value of ['', ' \n\t ', 'x'.repeat(TICKET_COMMENT_MAX_LENGTH + 1)]) {
      control.setValue(value); submit();
      expect(enterOn(field).defaultPrevented).toBe(true);
    }
    expect(service.addComment).not.toHaveBeenCalled(); expect(service.updateComment).not.toHaveBeenCalled();
  });

  it.each(['comment', 'reply', 'edit'] as const)('accepts the exact limit for %s and trims submitted whitespace', kind => {
    const control = kind === 'comment' ? component.commentControl : kind === 'reply' ? component.replyControl : component.editCommentControl;
    const submit = () => kind === 'comment' ? component.postComment() : kind === 'reply' ? component.postReply(comment) : component.saveEditComment(comment);
    control.setValue('x'.repeat(TICKET_COMMENT_MAX_LENGTH)); submit();
    const request = kind === 'edit' ? service.updateComment : service.addComment;
    expect(request).toHaveBeenCalledOnce();
    expect(request.mock.calls[0].at(-1).body).toHaveLength(TICKET_COMMENT_MAX_LENGTH);
    control.setValue('  Valid text  '); submit();
    expect(request.mock.calls.at(-1)?.at(-1).body).toBe('Valid text');
  });

  it('renders native limits and live feedback, disabling invalid comment, reply and edit buttons', async () => {
    component.startReply(comment); component.startEditComment(comment);
    component.commentControl.setValue(' '); component.replyControl.setValue(' '); component.editCommentControl.setValue(' ');
    await settle();
    const areas = fixture.nativeElement.querySelectorAll('textarea') as NodeListOf<HTMLTextAreaElement>;
    expect(areas.length).toBe(3);
    for (const area of areas) {
      expect(area.maxLength).toBe(TICKET_COMMENT_MAX_LENGTH);
      const feedback = fixture.nativeElement.querySelector('#' + area.getAttribute('aria-describedby'));
      expect(feedback.textContent).toContain('cannot be blank');
      expect(feedback.getAttribute('aria-live')).toBe('polite');
    }
    for (const label of ['Post comment', 'Send reply']) {
      expect((fixture.nativeElement.querySelector(`button[aria-label="${label}"]`) as HTMLButtonElement).disabled).toBe(true);
    }
    const save = Array.from(fixture.nativeElement.querySelectorAll('button')).find((button: any) => button.textContent.includes('Save')) as HTMLButtonElement;
    expect(save.disabled).toBe(true);
  });

  it('sends the people mentioned with the comment, reply and edit', () => {
    const body = 'noiceee @[Chester Luke Maligaso](user_123) can you check?';
    component.commentControl.setValue(body); component.postComment();
    expect(service.addComment).toHaveBeenLastCalledWith('ticket', { body, mentionUserIds: ['user_123'] });
    component.replyControl.setValue(body); component.postReply(comment);
    expect(service.addComment).toHaveBeenLastCalledWith('ticket', { body, parentId: 'comment', mentionUserIds: ['user_123'] });
    component.editCommentControl.setValue('no one'); component.saveEditComment(comment);
    expect(service.updateComment).toHaveBeenLastCalledWith('ticket', 'comment', { body: 'no one', mentionUserIds: [] });
  });

  it('highlights mentions with the current name in comments and the activity feed', async () => {
    const mentioned = { ...comment, body: 'hey @[Chester](user_123) look', mentions: [chester] };
    service.getComments.mockReturnValue(of({ ...page, data: [mentioned] }));
    activities = [{ id: 'a1', ticketId: 'ticket', actorMemberId: null, actor: null, type: 'COMMENTED', meta: { commentId: 'comment' },
      comment: { id: 'comment', body: mentioned.body, mentions: [chester] }, createdAt: '2026-10-16' }];
    fixture.destroy();
    await create();
    component.activityOpen.set(true);
    await settle();
    const highlights = [...fixture.nativeElement.querySelectorAll('.mention')].map((element: Element) => element.textContent);
    expect(highlights).toEqual(['@Chester L. Maligaso', '@Chester L. Maligaso']);
    expect(fixture.nativeElement.querySelector('.c-text').textContent).toBe('hey @Chester L. Maligaso look');
  });

  it('edits a comment showing today\'s names in its mentions', () => {
    component.startEditComment({ ...comment, body: 'hey @[Chester](user_123)', mentions: [chester] });
    expect(component.editCommentControl.value).toBe('hey @[Chester L. Maligaso](user_123)');
  });

  it('keeps an unsent comment per ticket, restores it, and clears it after sending', async () => {
    vi.useFakeTimers();
    component.commentControl.setValue('Half written');
    vi.advanceTimersByTime(DRAFT_SAVE_DELAY_MS);
    fixture.destroy();
    vi.useRealTimers();

    await create('other-ticket');
    expect(component.commentControl.value).toBe('');
    fixture.destroy();

    await create('ticket');
    expect(component.commentControl.value).toBe('Half written');
    expect(box('Add a comment').value).toBe('Half written');
    component.postComment();
    fixture.destroy();

    await create('ticket');
    expect(component.commentControl.value).toBe('');
  });

  it('keeps an unsent reply when the reply box closes and drops it once sent', async () => {
    component.startReply(comment);
    component.replyControl.setValue('Reply draft');
    component.cancelReply();
    expect(component.replyingToId()).toBeNull();
    component.startReply(comment);
    expect(component.replyControl.value).toBe('Reply draft');
    component.postReply(comment);
    component.startReply(comment);
    expect(component.replyControl.value).toBe('');
  });

  describe('on a client ticket', () => {
    const note: TicketComment = { ...comment, id: 'note', body: 'Team only', visibility: 'INTERNAL',
      author: { id: 'm1', user: { id: 'u1', name: 'Ana Reyes', email: 'ana@example.test', image: null } } };
    const staffReply: TicketComment = { ...note, id: 'staff', body: 'We are on it', visibility: 'PUBLIC',
      attachments: [{ url: 'https://files.example.test/plan.pdf', name: 'plan.pdf', mimeType: 'application/pdf', bytes: 2048, resourceType: 'raw' }] };
    const clientReply: TicketComment = { ...comment, id: 'client', body: 'Still broken', visibility: 'PUBLIC', canModify: false,
      author: null, externalAuthorName: 'Maria Santos', externalAuthorEmail: 'maria@client.test' };
    const file = { url: 'https://files.example.test/a.png', name: 'a.png', mimeType: 'image/png', bytes: 10, resourceType: 'image' as const };
    const upload = vi.fn();
    const tab = (name: string) => [...fixture.nativeElement.querySelectorAll('[role="tab"]')].find((item) => (item as HTMLElement).textContent?.includes(name)) as HTMLButtonElement;
    const row = (id: number) => fixture.nativeElement.querySelectorAll('.thread')[id] as HTMLElement;
    const pick = async (...files: File[]) => {
      const input = fixture.nativeElement.querySelector('input[type="file"]') as HTMLInputElement;
      Object.defineProperty(input, 'files', { configurable: true, value: files });
      input.dispatchEvent(new Event('change'));
      await settle();
    };

    beforeEach(async () => {
      upload.mockReset().mockReturnValue(of(file));
      service.getComments.mockReturnValue(of({ ...page, data: [note, staffReply, clientReply] }));
      service.addComment.mockReturnValue(of(staffReply));
      fixture.destroy();
      fixture = TestBed.createComponent(TicketThread); component = fixture.componentInstance;
      fixture.componentRef.setInput('ticketId', 'ticket');
      fixture.componentRef.setInput('isExternal', true);
      fixture.componentRef.setInput('requesterEmail', 'maria@client.test');
      fixture.componentRef.setInput('upload', upload);
      await settle();
    });

    it('starts on the internal note, with mentions on and the usual payload', async () => {
      expect(tab('Internal note').getAttribute('aria-selected')).toBe('true');
      expect(tab('Reply to client').getAttribute('aria-selected')).toBe('false');
      const field = box('Write an internal note');
      expect(field.placeholder).toContain('Only visible to your team');
      expect(field.getAttribute('aria-autocomplete')).toBe('list');
      expect(fixture.nativeElement.textContent).not.toContain('Visible to client');
      component.commentControl.setValue('For us');
      component.postComment();
      expect(service.addComment).toHaveBeenCalledWith('ticket', { body: 'For us', mentionUserIds: [] });
    });

    it('replies to the client without mentions, as a public comment with its files', async () => {
      tab('Reply to client').click();
      await settle();
      expect(fixture.nativeElement.querySelector('.client-banner').textContent).toContain('Visible to client & sent by email to maria@client.test');
      expect(box('Reply to client').hasAttribute('aria-autocomplete')).toBe(false);
      await pick(new File(['x'], 'a.png', { type: 'image/png' }));
      expect(upload).toHaveBeenCalledOnce();
      expect(fixture.nativeElement.querySelector('.chip').textContent).toContain('a.png');
      component.clientReplyControl.setValue(' Fixed now ');
      await settle();
      const send = [...fixture.nativeElement.querySelectorAll('button')].find((button: HTMLElement) => button.textContent?.includes('Send to client')) as HTMLButtonElement;
      send.click();
      expect(service.addComment).toHaveBeenCalledWith('ticket', { body: 'Fixed now', visibility: 'PUBLIC', attachments: [file] });
      await settle();
      expect(component.clientReplyControl.value).toBe('');
      expect(component.replyFiles()).toEqual([]);

      component.clientReplyControl.setValue('No files');
      component.sendToClient();
      expect(service.addComment).toHaveBeenLastCalledWith('ticket', { body: 'No files', visibility: 'PUBLIC' });
    });

    it('never carries a note over into the client reply', async () => {
      component.commentControl.setValue('The client is wrong');
      tab('Reply to client').click();
      await settle();
      expect(box('Reply to client').value).toBe('');
      component.clientReplyControl.setValue('Dear client');
      tab('Internal note').click();
      await settle();
      expect(box('Write an internal note').value).toBe('The client is wrong');

      tab('Reply to client').click();
      fixture.componentRef.setInput('ticketId', 'other-ticket');
      await settle();
      expect(component.composerMode()).toBe('note');
      expect(component.clientReplyControl.value).toBe('');
      fixture.componentRef.setInput('ticketId', 'ticket');
      await settle();
      expect(component.clientReplyControl.value).toBe('Dear client');
    });

    it('holds the reply while a file uploads, and refuses files that are too big or too many', async () => {
      const pending = new Subject<typeof file>();
      upload.mockReturnValue(pending);
      component.setComposerMode('client');
      component.clientReplyControl.setValue('With a file');
      await settle();
      await pick(new File(['x'], 'slow.png'));
      component.sendToClient();
      expect(service.addComment).not.toHaveBeenCalled();
      pending.next(file); pending.complete();
      await settle();
      expect(component.isUploadingFiles()).toBe(false);

      const big = new File(['x'], 'big.zip');
      Object.defineProperty(big, 'size', { value: 10 * 1024 * 1024 + 1 });
      upload.mockClear().mockImplementation((picked: File) => of({ ...file, url: picked.name, name: picked.name }));
      await pick(big);
      expect(upload).not.toHaveBeenCalled();
      expect(fixture.nativeElement.querySelector('.errors').textContent).toContain('10 MB');
      await pick(...Array.from({ length: 6 }, (_, index) => new File(['x'], `f${index}.png`)));
      expect(component.replyFiles()).toHaveLength(5);
      expect(fixture.nativeElement.querySelector('.errors').textContent).toContain('up to 5 files');
    });

    it('warns when the tracking link is revoked', async () => {
      fixture.componentRef.setInput('trackingActive', false);
      component.setComposerMode('client');
      await settle();
      const banner = fixture.nativeElement.querySelector('.client-banner').textContent;
      expect(banner).toContain('Tracking link revoked');
      expect(banner).not.toContain('sent by email to');
    });

    it('marks notes, sent replies and client replies apart, and only notes take replies', () => {
      expect(row(0).classList).toContain('thread--note');
      expect(row(0).querySelector('.c-pill')?.textContent).toContain('Internal');
      expect(row(0).querySelector('.reply-open')).toBeTruthy();

      expect(row(1).classList).toContain('thread--staff');
      expect(row(1).querySelector('.c-pill')?.textContent).toContain('Sent to client');
      expect(row(1).querySelector('.c-author')?.textContent).toBe('Ana Reyes');
      expect(row(1).querySelector('a[href="https://files.example.test/plan.pdf"]')?.textContent).toContain('plan.pdf');
      expect(row(1).querySelector('.reply-open')).toBeNull();

      expect(row(2).classList).toContain('thread--client');
      expect(row(2).querySelector('.c-pill')?.textContent?.trim()).toBe('Client');
      expect(row(2).querySelector('.c-author')?.textContent).toBe('Maria Santos');
      expect(row(2).querySelector('[aria-label="Edit"]')).toBeNull();
      expect(row(2).querySelector('.reply-open')).toBeNull();
    });

    it('keeps a removed staff public reply marked as staff rather than client', async () => {
      const formerStaffReply: TicketComment = { ...comment, id: 'former-staff', body: 'Earlier update', visibility: 'PUBLIC',
        canModify: false, authorMemberId: null, author: null, externalAuthorName: null, externalAuthorEmail: null };
      service.getComments.mockReturnValue(of({ ...page, data: [formerStaffReply] }));
      fixture.destroy();
      fixture = TestBed.createComponent(TicketThread); component = fixture.componentInstance;
      fixture.componentRef.setInput('ticketId', 'ticket');
      fixture.componentRef.setInput('isExternal', true);
      await settle();

      expect(row(0).classList).toContain('thread--staff');
      expect(row(0).querySelector('.c-pill')?.textContent).toContain('Sent to client');
      expect(row(0).querySelector('.c-author')?.textContent).toBe('Unknown');
    });

    it('names the client in activity that has no staff actor', async () => {
      activities = [
        { id: 'a0', ticketId: 'ticket', actorMemberId: null, actor: null, type: 'CREATED', meta: { source: 'EXTERNAL' }, createdAt: '2026-10-16' },
        { id: 'a1', ticketId: 'ticket', actorMemberId: null, actor: null, type: 'CLIENT_REPLIED', meta: null, createdAt: '2026-10-16' },
        { id: 'a2', ticketId: 'ticket', actorMemberId: null, actor: null, type: 'CLIENT_REOPENED', meta: null, createdAt: '2026-10-16' },
      ];
      fixture.destroy();
      await create();
      component.activityOpen.set(true);
      await settle();
      const lines = [...fixture.nativeElement.querySelectorAll('.activity-main')].map((item: Element) => item.textContent?.trim());
      expect(lines).toEqual(['Client created the ticket', 'Client replied', 'Client reopened this ticket']);
    });
  });

  it('hides only the activity until it is opened, and closes it again on another ticket', async () => {
    activities = [{ id: 'a1', ticketId: 'ticket', actorMemberId: null, actor: null, type: 'CREATED', meta: null, createdAt: '2026-10-16' }];
    fixture.destroy();
    await create();
    const toggle = () => fixture.nativeElement.querySelector('.activity-toggle') as HTMLButtonElement;
    expect(toggle().textContent).toContain('Show activity (1)');
    expect(toggle().getAttribute('aria-expanded')).toBe('false');
    expect(fixture.nativeElement.querySelector('.activity-row')).toBeNull();
    expect(fixture.nativeElement.querySelector('.c-text').textContent).toContain('Original comment');
    expect(box('Add a comment')).toBeTruthy();

    toggle().click();
    await settle();
    expect(toggle().textContent).toContain('Hide activity (1)');
    expect(toggle().getAttribute('aria-expanded')).toBe('true');
    expect(fixture.nativeElement.querySelectorAll('.activity-row').length).toBe(1);

    fixture.componentRef.setInput('ticketId', 'other-ticket');
    await settle();
    expect(fixture.nativeElement.querySelector('.activity-row')).toBeNull();
  });

  it('shows no client marking or switch on an internal ticket', () => {
    expect(fixture.nativeElement.querySelector('[role="tablist"]')).toBeNull();
    expect(fixture.nativeElement.querySelector('.c-pill')).toBeNull();
    expect(box('Add a comment')).toBeTruthy();
    expect(fixture.nativeElement.querySelector('button[aria-label="Post comment"]')).toBeTruthy();
  });
});
