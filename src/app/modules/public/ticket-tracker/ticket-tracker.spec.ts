import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ActivatedRoute, convertToParamMap, provideRouter } from '@angular/router';

import { environment } from '../../../../environments/environment.dev';
import { PublicComment, TrackedTicket } from '../services/public-ticketing.service';
import { TicketTrackerPage } from './ticket-tracker';

const TOKEN = 'secret-track-token';
const BASE = `${environment.apiBaseUrl}/public/track/${TOKEN}`;

const STAFF_REPLY: PublicComment = {
  id: 'm2', body: 'We are on it.\n<b>Soon</b>', createdAt: '2026-12-11T02:00:00.000Z', authorType: 'staff', authorName: 'Ana Reyes',
  attachments: [
    { url: 'https://res.cloudinary.com/x/image/upload/v1/fix.png', name: 'fix.png', mimeType: 'image/png', bytes: 5000, resourceType: 'image' },
    // The host labels PDFs as images too; they can't be shown as one.
    { url: 'https://res.cloudinary.com/x/image/upload/v1/report.pdf', name: 'report.pdf', mimeType: 'application/pdf', bytes: 2_500_000, resourceType: 'image' },
  ],
};
const CLIENT_REPLY: PublicComment = {
  id: 'm1', body: 'Any news?', createdAt: '2026-12-10T02:00:00.000Z', authorType: 'client', authorName: 'Maria Cruz', attachments: [],
};

const OPEN_TICKET: TrackedTicket = {
  organization: { name: 'Geoplan Philippines', logo: 'https://res.cloudinary.com/x/logo.png' },
  ticketNumber: 48213,
  title: 'Map does not load',
  description: 'The **map** is blank.\n\n<img src=x onerror="alert(1)"><script>alert(2)</script>',
  projectName: 'Pipeline survey',
  clientName: 'Acme Corp',
  requesterName: 'Maria Cruz',
  status: { name: 'In progress', color: '#2563EB', category: 'STARTED' },
  createdAt: '2026-12-09T02:00:00.000Z',
  updatedAt: '2026-12-11T02:00:00.000Z',
  resolvedAt: null,
  canReply: true,
  canReopen: false,
  reopenWindowEndsAt: null,
  comments: [CLIENT_REPLY, STAFF_REPLY],
};
const RESOLVED_TICKET: TrackedTicket = {
  ...OPEN_TICKET,
  status: { name: 'Done', color: null, category: 'COMPLETED' },
  resolvedAt: '2026-12-12T02:00:00.000Z',
  canReply: false,
  canReopen: true,
  reopenWindowEndsAt: '2026-12-26T02:00:00.000Z',
};

describe('TicketTrackerPage', () => {
  let http: HttpTestingController;
  let fixture: ComponentFixture<TicketTrackerPage>;
  let page: TicketTrackerPage;
  let el: HTMLElement;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [TicketTrackerPage],
      providers: [
        provideRouter([]),
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: ActivatedRoute, useValue: { snapshot: { paramMap: convertToParamMap({ token: TOKEN }) } } },
      ],
    }).compileComponents();
    http = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(TicketTrackerPage);
    page = fixture.componentInstance;
    el = fixture.nativeElement;
    fixture.detectChanges();
  });

  afterEach(() => http.verify());

  const text = () => el.textContent!.replace(/\s+/g, ' ');
  const button = (label: string) => [...el.querySelectorAll('button')].find((item) => item.textContent?.includes(label))!;
  const comments = () => [...el.querySelectorAll<HTMLElement>('.comment')];

  async function settle(): Promise<void> {
    await fixture.whenStable();
    fixture.detectChanges();
  }

  async function load(ticket: TrackedTicket = OPEN_TICKET): Promise<void> {
    http.expectOne(BASE).flush({ data: ticket });
    await settle();
  }

  async function fail(url: string, status: number, message: string): Promise<void> {
    http.expectOne(url).flush({ statusCode: status, message, path: url }, { status, statusText: 'Error' });
    await settle();
  }

  async function submitForm(selector: string, value: string): Promise<void> {
    const field = el.querySelector<HTMLTextAreaElement>(selector)!;
    field.value = value;
    field.dispatchEvent(new Event('input'));
    field.form!.dispatchEvent(new Event('submit', { cancelable: true }));
    await settle();
  }

  it('shows a skeleton, then explains a revoked link without its token', async () => {
    expect(el.querySelector('p-skeleton')).toBeTruthy();
    await fail(BASE, 404, `Cannot GET /api/v1/public/track/${TOKEN}`);
    expect(text()).toContain('This ticket link is invalid or has been revoked. Contact support if you need a new link.');
    expect(el.innerHTML).not.toContain(TOKEN);
    expect(document.title).not.toContain(TOKEN);
  });

  it('offers a retry when loading failed for another reason', async () => {
    await fail(BASE, 429, 'ThrottlerException: Too Many Requests');
    expect(text()).toContain('Too many attempts. Wait a minute and try again.');
    expect(text()).not.toContain('revoked');
    button('Try again').click();
    await load();
    expect(el.querySelector('h1')?.textContent).toBe('Map does not load');
  });

  it('shows the ticket facts and its description without running typed HTML', async () => {
    await load();
    expect(el.querySelector('.number')?.textContent).toBe('#48213');
    expect(el.querySelector('.status')?.textContent).toContain('In progress');
    expect(el.querySelector('.facts')?.textContent).toContain('Pipeline survey');
    expect(el.querySelector('.facts')?.textContent).toContain('Maria Cruz');
    expect(el.querySelectorAll('.facts time.ds-mono')).toHaveLength(2);

    const description = el.querySelector('app-public-markdown')!;
    expect(description.querySelector('strong')?.textContent).toBe('map');
    expect(description.querySelector('script, img')).toBeNull();
    expect(description.textContent).toContain('<script>alert(2)</script>');
  });

  it('tells client and support replies apart, with their files', async () => {
    await load();
    const [client, staff] = comments();
    expect(client.textContent).toContain('You');
    expect(client.classList).not.toContain('is-staff');
    expect(staff.classList).toContain('is-staff');
    expect(staff.querySelector('.staff-pill')?.textContent).toBe('Support · Ana Reyes');
    expect(staff.querySelector('b')).toBeNull();
    expect(staff.querySelector('.comment-body')?.textContent).toBe('We are on it.\n<b>Soon</b>');
    expect(staff.querySelectorAll('img')).toHaveLength(1);
    expect(staff.querySelector('a.file')?.textContent).toContain('report.pdf');
    expect(staff.querySelector('a.file .ds-mono')?.textContent).toBe('2.4 MB');
    expect(staff.querySelector('a.file')?.getAttribute('rel')).toBe('noopener noreferrer');
  });

  it('says when there are no replies yet', async () => {
    await load({ ...OPEN_TICKET, comments: [] });
    expect(text()).toContain('No replies yet. Our team will respond here and by email.');
  });

  describe('replying', () => {
    it('sends the reply with its files, adds it to the thread and clears the form', async () => {
      await load();
      const attachment = STAFF_REPLY.attachments[0];
      const picker = el.querySelector<HTMLInputElement>('input[type=file]')!;
      Object.defineProperty(picker, 'files', { value: [new File(['x'], 'fix.png')], configurable: true });
      picker.dispatchEvent(new Event('change'));
      await settle();
      expect(button('Uploading files').disabled).toBe(true);
      http.expectOne(`${BASE}/attachments`).flush({ data: attachment });
      await settle();

      await submitForm('.composer textarea', '  Still blank  ');
      const request = http.expectOne(`${BASE}/replies`);
      expect(request.request.body).toEqual({ body: 'Still blank', attachments: [attachment] });
      request.flush({
        data: { ...CLIENT_REPLY, id: 'm3', body: 'Still blank', attachments: [attachment], createdAt: '2026-12-13T02:00:00.000Z' },
      });
      await settle();

      expect(comments()).toHaveLength(3);
      expect(comments()[2].textContent).toContain('Still blank');
      expect(el.querySelector<HTMLTextAreaElement>('.composer textarea')?.value).toBe('');
      expect(el.querySelector('#reply-count')?.textContent).toBe('0/5000');
      expect(page.attachments()).toEqual([]);
      expect(el.querySelector('#reply-text-error')?.textContent?.trim()).toBe('');
      expect(el.querySelector('[role=status]')?.textContent).toBe('Your reply was sent.');
    });

    it('asks for text before sending', async () => {
      await load();
      await submitForm('.composer textarea', '   ');
      http.expectNone(`${BASE}/replies`);
      expect(text()).toContain('Write a message before sending.');
    });

    it('keeps the text when the server refuses the reply', async () => {
      await load();
      await submitForm('.composer textarea', 'Hello');
      await fail(`${BASE}/replies`, 400, 'This request is resolved. Reopen it to reply.');
      expect(el.querySelector('.alert[role=alert]')?.textContent).toBe('This request is resolved. Reopen it to reply.');
      expect(el.querySelector<HTMLTextAreaElement>('.composer textarea')?.value).toBe('Hello');
      expect(comments()).toHaveLength(2);
    });
  });

  describe('a resolved ticket', () => {
    it('shows the deadline and no reply form until it is reopened', async () => {
      await load(RESOLVED_TICKET);
      expect(text()).toContain('This ticket is marked Done');
      expect(el.querySelector('time.deadline')?.getAttribute('datetime')).toBe(RESOLVED_TICKET.reopenWindowEndsAt);
      expect(el.querySelector('.composer')).toBeNull();
    });

    it.each([
      ['  It came back ', { reason: 'It came back' }],
      ['', {}],
    ])('reopens with the optional reason %j', async (reason, body) => {
      await load(RESOLVED_TICKET);
      button('Reopen ticket').click();
      await settle();
      await submitForm('#reopen-reason', reason);
      const request = http.expectOne(`${BASE}/reopen`);
      expect(request.request.body).toEqual(body);
      request.flush({ data: OPEN_TICKET });
      await settle();
      expect(el.querySelector('.composer')).toBeTruthy();
      expect(text()).not.toContain('marked Done');
      expect(text()).toContain('In progress');
    });

    it('shows why it could not be reopened, and can be cancelled', async () => {
      await load(RESOLVED_TICKET);
      button('Reopen ticket').click();
      await settle();
      await submitForm('#reopen-reason', 'x');
      await fail(`${BASE}/reopen`, 400, 'This request is already open.');
      expect(el.querySelector('.alert')?.textContent).toBe('This request is already open.');
      button('Cancel').click();
      await settle();
      expect(el.querySelector('#reopen-reason')).toBeNull();
    });
  });

  it('shows a closed notice when the client can neither reply nor reopen', async () => {
    await load({ ...RESOLVED_TICKET, status: { name: 'Canceled', color: null, category: 'CANCELED' }, canReopen: false });
    expect(el.querySelector('.closed')?.textContent).toContain('This ticket is closed and replies are turned off.');
    expect(el.querySelector('form')).toBeNull();
    expect(button('Reopen ticket')).toBeUndefined();
  });

  it('does not promise an answer on a ticket that is no longer open', async () => {
    await load({ ...RESOLVED_TICKET, comments: [] });
    expect(text()).toContain('No replies on this ticket.');
    expect(text()).not.toContain('Our team will respond');
  });

  describe('refreshing', () => {
    it('loads new replies in place and keeps an unsent reply', async () => {
      await load({ ...OPEN_TICKET, comments: [CLIENT_REPLY] });
      page.reply.setValue('Draft');
      button('Refresh').click();
      await settle();
      expect(el.querySelector('p-skeleton')).toBeNull();
      await load();
      expect(comments()).toHaveLength(2);
      expect(el.querySelector<HTMLTextAreaElement>('.composer textarea')?.value).toBe('Draft');
    });

    it('keeps the ticket on screen when the refresh fails, but not once the link is revoked', async () => {
      await load();
      button('Refresh').click();
      await fail(BASE, 500, 'Meedo could not complete that request. Try again.');
      expect(el.querySelector('.alert')?.textContent).toContain('could not complete');
      expect(comments()).toHaveLength(2);
      button('Refresh').click();
      await fail(BASE, 404, 'This tracking link is invalid or no longer active.');
      expect(comments()).toHaveLength(0);
      expect(text()).toContain('has been revoked');
    });
  });
});
