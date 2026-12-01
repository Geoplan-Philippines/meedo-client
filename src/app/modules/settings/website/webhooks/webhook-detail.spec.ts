import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, convertToParamMap, provideRouter } from '@angular/router';
import { of, throwError } from 'rxjs';
import { vi } from 'vitest';

import { WebhookDetail } from './webhook-detail';
import { IntegrationService } from '../../../crm/services/integration.service';
import { AuthService } from '../../../../core/auth/auth.service';

describe('WebhookDetail', () => {
  const api = {
    getWebhook: vi.fn(),
    listDeliveries: vi.fn(),
    updateWebhook: vi.fn(),
    rotateWebhookSecret: vi.fn(),
    deleteWebhook: vi.fn(),
  };
  const auth = { organizationId: () => 'org-1', getActiveMemberRole: vi.fn() };
  const row = {
    id: 'wh-1', url: 'https://example.test/hook', events: ['lead.created'],
    isEnabled: false, secretPrefix: 'whsec_old', createdAt: '2026-11-01',
  };
  const delivery = { event: 'lead.created', createdAt: '2026-11-02' };

  beforeEach(async () => {
    vi.clearAllMocks();
    auth.getActiveMemberRole.mockReturnValue(of('admin'));
    api.getWebhook.mockReturnValue(of(row));
    api.listDeliveries.mockReturnValue(of({
      data: [
        { ...delivery, id: 'd1', status: 'DELIVERED', responseStatus: 204, attemptCount: 1, lastError: null },
        { ...delivery, id: 'd2', status: 'PENDING', responseStatus: null, attemptCount: 0, lastError: null },
        { ...delivery, id: 'd3', status: 'FAILED', responseStatus: 503, attemptCount: 4, lastError: 'HTTP 503' },
      ],
      meta: { total: 3, page: 1, limit: 25, lastPage: 1 },
    }));
    api.updateWebhook.mockReturnValue(of({ ...row, isEnabled: true }));
    api.rotateWebhookSecret.mockReturnValue(of({ ...row, secretPrefix: 'whsec_new', secret: 'rotated-secret' }));
    await TestBed.configureTestingModule({
      imports: [WebhookDetail],
      providers: [
        provideRouter([]),
        { provide: ActivatedRoute, useValue: {
          snapshot: { paramMap: convertToParamMap({ id: 'wh-1' }), queryParamMap: convertToParamMap({}) },
          queryParamMap: of(convertToParamMap({})),
        } },
        { provide: IntegrationService, useValue: api },
        { provide: AuthService, useValue: auth },
      ],
    }).compileComponents();
  });

  it('loads the endpoint, delivery log, and shows a rotated secret once', async () => {
    vi.spyOn(window, 'confirm').mockReturnValue(true);
    const fixture = TestBed.createComponent(WebhookDetail);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
    expect(api.getWebhook).toHaveBeenCalledWith('wh-1');
    expect(api.listDeliveries).toHaveBeenCalled();
    expect(fixture.nativeElement.textContent).toContain('Delivery log');
    expect(fixture.nativeElement.textContent).toContain('X-Meedo-Signature');
    fixture.componentInstance.rotateSecret();
    await fixture.whenStable();
    fixture.detectChanges();
    expect(api.rotateWebhookSecret).toHaveBeenCalledWith('wh-1');
    expect(fixture.nativeElement.textContent).toContain('rotated-secret');
    expect(fixture.nativeElement.textContent).toContain('whsec_new');
    expect(fixture.nativeElement.textContent).not.toContain('whsec_old');
  });

  it('shows the secret prefix and each delivery result, response status, attempt and error', async () => {
    const fixture = TestBed.createComponent(WebhookDetail);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('whsec_old');
    const rows = [...(fixture.nativeElement as HTMLElement).querySelectorAll('tbody tr')]
      .map((tr) => [...tr.querySelectorAll('td')].slice(1, 5).map((td) => td.textContent?.trim()));
    expect(rows).toEqual([
      ['Delivered', '204', '1', '—'],
      ['Pending', '—', '0', '—'],
      ['Failed', '503', '4', 'HTTP 503'],
    ]);
  });

  it('tells a member the page is for owners and admins without calling the webhooks API', async () => {
    auth.getActiveMemberRole.mockReturnValue(of('member'));
    const fixture = TestBed.createComponent(WebhookDetail);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
    const text = fixture.nativeElement.textContent as string;
    expect(api.getWebhook).not.toHaveBeenCalled();
    expect(api.listDeliveries).not.toHaveBeenCalled();
    expect(text).toContain('Webhooks can only be managed by an owner or admin.');
    for (const hidden of ['could not be loaded', 'Delivery log', 'Rotate secret', 'Delete']) {
      expect(text).not.toContain(hidden);
    }
  });

  it('keeps the error and Retry when an admin load fails', async () => {
    api.getWebhook.mockReturnValue(throwError(() => new Error('offline')));
    const fixture = TestBed.createComponent(WebhookDetail);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('The webhook could not be loaded.');
    expect(fixture.nativeElement.textContent).toContain('Retry');
    expect(api.listDeliveries).not.toHaveBeenCalled();
  });

  it('loads isEnabled into the toggle and saves it back as isEnabled', async () => {
    const fixture = TestBed.createComponent(WebhookDetail);
    fixture.detectChanges();
    await fixture.whenStable();
    expect(fixture.componentInstance.form.controls.enabled.value).toBe(false);
    fixture.componentInstance.form.controls.enabled.setValue(true);
    fixture.componentInstance.save();
    expect(api.updateWebhook).toHaveBeenCalledWith('wh-1', {
      url: 'https://example.test/hook', events: ['lead.created'], isEnabled: true,
    });
  });
});
