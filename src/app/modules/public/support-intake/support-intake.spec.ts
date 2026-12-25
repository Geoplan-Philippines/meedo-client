import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ActivatedRoute, convertToParamMap, provideRouter } from '@angular/router';

import { environment } from '../../../../environments/environment.dev';
import { PublicTicketAttachment, SubmitSupportTicketResponse, SupportLinkConfig } from '../services/public-ticketing.service';
import { SupportIntakePage } from './support-intake';

const TOKEN = 'secret-intake-token';
const BASE = `${environment.apiBaseUrl}/public/support/${TOKEN}`;

const CONFIG: SupportLinkConfig = {
  organization: { name: 'Geoplan Philippines', logo: null },
  client: { name: 'Acme Corp' },
  label: 'Acme support',
  lockedProject: null,
  projects: [
    { id: 'p1', name: 'Pipeline survey', workOrderNumber: 'WO-1001' },
    { id: 'p2', name: 'Road mapping', workOrderNumber: null },
  ],
  categories: [{ id: 'c1', name: 'Bug', description: 'Something is broken' }],
  hasDomainRestriction: false,
};

const SUBMITTED: SubmitSupportTicketResponse = {
  ticketNumber: 48213,
  title: 'Map does not load',
  trackingToken: 'track-tok',
  trackingUrl: 'https://meedo.example/track/track-tok',
  emailSent: true,
};

const UPLOADED: PublicTicketAttachment = {
  url: 'https://res.cloudinary.com/x/image/upload/v1/shot.png',
  name: 'shot.png', mimeType: 'image/png', bytes: 2048, resourceType: 'image',
};

describe('SupportIntakePage', () => {
  let http: HttpTestingController;
  let fixture: ComponentFixture<SupportIntakePage>;
  let page: SupportIntakePage;
  let el: HTMLElement;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [SupportIntakePage],
      providers: [
        provideRouter([]),
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: ActivatedRoute, useValue: { snapshot: { paramMap: convertToParamMap({ token: TOKEN }) } } },
      ],
    }).compileComponents();
    http = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(SupportIntakePage);
    page = fixture.componentInstance;
    el = fixture.nativeElement;
    fixture.detectChanges();
  });

  afterEach(() => {
    http.verify();
    Reflect.deleteProperty(navigator, 'clipboard');
  });

  const text = () => el.textContent!.replace(/\s+/g, ' ');
  const button = (label: string) => [...el.querySelectorAll('button')].find((item) => item.textContent?.includes(label))!;

  async function settle(): Promise<void> {
    await fixture.whenStable();
    fixture.detectChanges();
  }

  async function load(config: Partial<SupportLinkConfig> = {}): Promise<void> {
    http.expectOne(BASE).flush({ data: { ...CONFIG, ...config } });
    await settle();
  }

  async function fail(status: number, message: string | string[], url = BASE): Promise<void> {
    http.expectOne(url).flush({ statusCode: status, message, path: url }, { status, statusText: 'Error' });
    await settle();
  }

  function type(selector: string, value: string): void {
    const field = el.querySelector<HTMLInputElement | HTMLTextAreaElement>(selector)!;
    field.value = value;
    field.dispatchEvent(new Event('input'));
  }

  function fillForm(): void {
    type('#requester-name', '  Maria Cruz ');
    type('#requester-email', 'maria@acme.com');
    type('#request-title', ' Map does not load ');
    type('#request-description', ' It stays blank. ');
  }

  async function submit(): Promise<void> {
    el.querySelector('form')!.dispatchEvent(new Event('submit'));
    await settle();
  }

  async function submitSuccessfully(response: Partial<SubmitSupportTicketResponse> = {}): Promise<void> {
    fillForm();
    await submit();
    http.expectOne(`${BASE}/tickets`).flush({ data: { ...SUBMITTED, ...response } });
    await settle();
  }

  async function chooseFiles(...files: File[]): Promise<void> {
    const picker = el.querySelector<HTMLInputElement>('input[type=file]')!;
    Object.defineProperty(picker, 'files', { value: files, configurable: true });
    picker.dispatchEvent(new Event('change'));
    await settle();
  }

  const sizedFile = (name: string, bytes: number): File => {
    const file = new File(['x'], name);
    Object.defineProperty(file, 'size', { value: bytes });
    return file;
  };

  describe('loading the link', () => {
    it('shows a skeleton first, then the form with who it is for', async () => {
      expect(el.querySelector('p-skeleton')).toBeTruthy();
      await load();
      expect(el.querySelector('p-skeleton')).toBeNull();
      expect(text()).toContain('Geoplan Philippines');
      expect(text()).toContain('Acme Corp · Acme support');
      expect(el.querySelector('app-avatar')?.textContent?.trim()).toBe('GP');
    });

    it('explains a disabled link without showing its token', async () => {
      await fail(404, `Cannot GET /api/v1/public/support/${TOKEN}`);
      expect(text()).toContain(
        'This support link is no longer active. Please contact your support representative for an updated link.',
      );
      expect(el.innerHTML).not.toContain(TOKEN);
      expect(document.title).not.toContain(TOKEN);
      expect(el.querySelector('form')).toBeNull();
    });

    it('offers a retry when the problem is not the link', async () => {
      await fail(500, 'Meedo could not complete that request. Try again.');
      expect(text()).not.toContain('no longer active');
      button('Try again').click();
      await load();
      expect(el.querySelector('form')).toBeTruthy();
    });
  });

  describe('project and category', () => {
    it('shows a locked project as read-only and does not send one', async () => {
      await load({ lockedProject: CONFIG.projects[0], projects: [CONFIG.projects[0]] });
      expect(el.querySelector('.project-pill')?.textContent).toContain('Pipeline survey');
      expect(el.querySelector('.project-pill .ds-mono')?.textContent).toBe('WO-1001');
      expect(el.querySelector('#project')).toBeNull();
      fillForm();
      await submit();
      const request = http.expectOne(`${BASE}/tickets`);
      expect(request.request.body).not.toHaveProperty('projectId');
      request.flush({ data: SUBMITTED });
    });

    it('lets the client choose among several projects and sends the choice', async () => {
      await load();
      expect(page.form.controls.projectId.value).toBeNull();
      expect(el.querySelector('#project')).toBeTruthy();
      expect(page.projectOptions().map(({ label }) => label)).toEqual(['Pipeline survey WO-1001', 'Road mapping']);
      page.form.patchValue({ projectId: 'p1', categoryId: 'c1' });
      await settle();
      expect(el.querySelector('.project-option .ds-mono')?.textContent).toBe('WO-1001');
      expect(text()).toContain('Something is broken');
      fillForm();
      await submit();
      const request = http.expectOne(`${BASE}/tickets`);
      expect(request.request.body).toMatchObject({ projectId: 'p1', categoryId: 'c1' });
      request.flush({ data: SUBMITTED });
    });

    it('selects the only project and hides pickers that have no options', async () => {
      await load({ projects: [CONFIG.projects[1]], categories: [] });
      expect(page.form.controls.projectId.value).toBe('p2');
      expect(el.querySelector('#category')).toBeNull();
    });
  });

  describe('validation', () => {
    it('keeps an incomplete form, explains each field and focuses the first problem', async () => {
      await load();
      type('#requester-name', 'Maria');
      type('#requester-email', 'maria@acme');
      type('#request-title', '   ');
      await submit();
      http.expectNone(`${BASE}/tickets`);
      const shown = [...el.querySelectorAll<HTMLElement>('.field-error')].filter((item) => !item.hidden).map((item) => item.id);
      expect(shown).toEqual(['requester-email-error', 'request-title-error', 'request-description-error']);
      expect(el.querySelector('#request-title')?.getAttribute('aria-invalid')).toBe('true');
    });

    it('rejects text over the limits', async () => {
      await load();
      fillForm();
      page.form.patchValue({ title: 'x'.repeat(201) });
      expect(page.form.controls.title.valid).toBe(false);
      page.form.patchValue({ title: 'x'.repeat(200), description: 'x'.repeat(5001) });
      expect(page.form.controls.title.valid).toBe(true);
      expect(page.form.controls.description.valid).toBe(false);
    });

    it('counts the description', async () => {
      await load();
      type('#request-description', 'hello');
      await settle();
      expect(el.querySelector('#request-description-count')?.textContent).toBe('5/5000');
    });

    it('keeps the honeypot away from people and empty', async () => {
      await load();
      const trap = el.querySelector<HTMLInputElement>('[formcontrolname=website]')!;
      expect(trap.tabIndex).toBe(-1);
      expect(trap.autocomplete).toBe('off');
      expect(trap.closest('.ds-sr-only')?.getAttribute('aria-hidden')).toBe('true');
      expect(trap.value).toBe('');
    });
  });

  describe('submit errors', () => {
    it('hints at a domain restriction and shows the reason for a refused address', async () => {
      await load({ hasDomainRestriction: true });
      expect(text()).toContain('Use your authorized company email address.');
      fillForm();
      await submit();
      await fail(400, 'Please use an authorized company email address for this support link.', `${BASE}/tickets`);
      expect(el.querySelector('.alert[role=alert]')?.textContent).toContain('Please use an authorized company email address');
      expect(page.form.controls.description.value).toContain('It stays blank.');
      expect(button('Submit request').disabled).toBe(false);
    });

    it('has no domain hint on an open link', async () => {
      await load();
      expect(text()).not.toContain('authorized company email');
    });

    it.each([
      ['ThrottlerException: Too Many Requests', 'Too many attempts. Wait a minute and try again.'],
      ['Daily submit cap reached.', 'Daily submit cap reached.'],
    ])('explains the rate limit "%s"', async (message, shown) => {
      await load();
      fillForm();
      await submit();
      await fail(429, message, `${BASE}/tickets`);
      expect(el.querySelector('.alert')?.textContent).toBe(shown);
    });

    it('never repeats a 404 path that holds the token', async () => {
      await load();
      fillForm();
      await submit();
      await fail(404, `Cannot POST /api/v1/public/support/${TOKEN}/tickets`, `${BASE}/tickets`);
      expect(el.querySelector('.alert')?.textContent).toContain('no longer active');
      expect(el.innerHTML).not.toContain(TOKEN);
    });
  });

  describe('attachments', () => {
    it('uploads a file, blocks submit meanwhile, and sends the stored file', async () => {
      await load();
      fillForm();
      await chooseFiles(new File(['png'], 'shot.png'));
      const upload = http.expectOne(`${BASE}/attachments`);
      expect((upload.request.body as FormData).get('file')).toBeInstanceOf(File);
      expect(button('Uploading files').disabled).toBe(true);
      await submit();
      http.expectNone(`${BASE}/tickets`);

      upload.flush({ data: UPLOADED });
      await settle();
      expect(el.querySelector<HTMLImageElement>('img.thumb')?.getAttribute('src')).toBe(UPLOADED.url);
      expect(el.querySelector('.file .ds-mono')?.textContent).toBe('2 KB');
      await submit();
      const request = http.expectOne(`${BASE}/tickets`);
      expect(request.request.body.attachments).toEqual([UPLOADED]);
      request.flush({ data: SUBMITTED });
    });

    it('refuses large and extra files before uploading them', async () => {
      await load();
      await chooseFiles(sizedFile('huge.zip', 11 * 1024 * 1024), ...[1, 2, 3, 4, 5, 6].map((n) => new File(['x'], `${n}.txt`)));
      const uploads = http.match(`${BASE}/attachments`);
      expect(uploads).toHaveLength(5);
      const alert = el.querySelector('app-public-file-uploader [role=alert]')?.textContent;
      expect(alert).toContain('huge.zip is 11.0 MB. The limit is 10 MB per file.');
      expect(alert).toContain('You can attach up to 5 files.');
    });

    it('names the file that failed, and can cancel or remove files', async () => {
      await load();
      await chooseFiles(new File(['x'], 'bad.exe'));
      await fail(400, 'This file type is not allowed', `${BASE}/attachments`);
      expect(el.querySelector('app-public-file-uploader [role=alert]')?.textContent).toContain('bad.exe: This file type is not allowed');
      expect(page.isUploading()).toBe(false);

      await chooseFiles(new File(['x'], 'slow.txt'));
      const slow = http.expectOne(`${BASE}/attachments`);
      el.querySelector<HTMLButtonElement>('[aria-label="Cancel upload of slow.txt"]')!.click();
      await settle();
      expect(slow.cancelled).toBe(true);
      expect(page.isUploading()).toBe(false);

      await chooseFiles(new File(['x'], 'shot.png'));
      http.expectOne(`${BASE}/attachments`).flush({ data: UPLOADED });
      await settle();
      el.querySelector<HTMLButtonElement>('[aria-label="Remove shot.png"]')!.click();
      await settle();
      expect(page.attachments()).toEqual([]);
    });
  });

  describe('confirmation', () => {
    it('sends trimmed values once and confirms the ticket', async () => {
      await load();
      fillForm();
      await submit();
      await submit();
      const request = http.expectOne(`${BASE}/tickets`);
      expect(request.request.body).toEqual({
        requesterName: 'Maria Cruz', requesterEmail: 'maria@acme.com',
        title: 'Map does not load', description: 'It stays blank.', website: '',
      });
      request.flush({ data: SUBMITTED });
      await settle();

      expect(el.querySelector('form')).toBeNull();
      expect(el.querySelector('.sent-ticket .ds-mono')?.textContent).toBe('#48213');
      expect(text()).toContain('Map does not load');
      expect(text()).toContain('We sent a confirmation email to maria@acme.com');
      expect(el.querySelector('a[href="/track/track-tok"]')?.textContent).toContain('Track this ticket');
      expect(el.querySelector('.link-box code')?.textContent).toBe(SUBMITTED.trackingUrl);
    });

    it('asks the client to save the link when no email went out, and completes a relative URL', async () => {
      await load();
      await submitSuccessfully({ emailSent: false, trackingUrl: '/track/track-tok' });
      expect(text()).toContain('Save this tracking link to follow updates');
      expect(text()).not.toContain('We sent a confirmation email');
      expect(el.querySelector('.link-box code')?.textContent).toBe(`${window.location.origin}/track/track-tok`);
    });

    it('copies the link and says so', async () => {
      const writeText = vi.fn().mockResolvedValue(undefined);
      Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true });
      await load();
      await submitSuccessfully();
      button('Copy link').click();
      await settle();
      expect(writeText).toHaveBeenCalledWith(SUBMITTED.trackingUrl);
      expect(el.querySelector('[aria-live=polite]')?.textContent).toContain('Copied');
    });

    it('does not claim a copy that the browser blocked', async () => {
      Object.defineProperty(navigator, 'clipboard', { value: undefined, configurable: true });
      await load();
      await submitSuccessfully();
      button('Copy link').click();
      await settle();
      expect(el.querySelector('[aria-live=polite]')?.textContent).toContain('Copying is blocked here');
    });

    it('starts another request with the same requester', async () => {
      await load();
      await submitSuccessfully();
      button('Submit another request').click();
      await settle();
      expect(page.form.getRawValue()).toMatchObject({ requesterName: '  Maria Cruz ', title: '', description: '' });
      expect(page.descriptionLength()).toBe(0);
      expect([...el.querySelectorAll<HTMLElement>('.field-error')].every((item) => item.hidden)).toBe(true);
    });
  });
});
