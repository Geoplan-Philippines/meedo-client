import { ComponentFixture, TestBed } from '@angular/core/testing';
import { MessageService } from 'primeng/api';
import { of } from 'rxjs';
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
});
