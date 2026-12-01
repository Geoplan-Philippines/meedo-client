import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { of, throwError } from 'rxjs';
import { vi } from 'vitest';

import { WebhooksSettings } from './webhooks';
import { IntegrationService } from '../../../crm/services/integration.service';
import { AuthService } from '../../../../core/auth/auth.service';

describe('WebhooksSettings', () => {
  const api = { listWebhooks: vi.fn(), createWebhook: vi.fn() };
  const auth = { organizationId: () => 'org-1', getActiveMemberRole: vi.fn() };

  beforeEach(async () => {
    vi.clearAllMocks();
    auth.getActiveMemberRole.mockReturnValue(of('owner'));
    api.listWebhooks.mockReturnValue(of([
      { id: 'wh-1', url: 'https://example.test/hook', events: ['lead.created'], isEnabled: true, secretPrefix: 'whsec_abcd', createdAt: '2026-11-01' },
      { id: 'wh-3', url: 'https://example.test/off', events: ['lead.created'], isEnabled: false, secretPrefix: 'whsec_efgh', createdAt: '2026-10-01' },
    ]));
    await TestBed.configureTestingModule({
      imports: [WebhooksSettings],
      providers: [
        provideRouter([]),
        { provide: IntegrationService, useValue: api },
        { provide: AuthService, useValue: auth },
      ],
    }).compileComponents();
  });

  it('lists endpoints and lets an admin add one', async () => {
    api.createWebhook.mockReturnValue(of({
      id: 'wh-2', url: 'https://example.test/new', events: ['lead.created'], isEnabled: true, secretPrefix: 'whsec_once', createdAt: '2026-11-02', secret: 'whsec_once',
    }));
    const fixture = TestBed.createComponent(WebhooksSettings);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('https://example.test/hook');
    expect(fixture.nativeElement.textContent).toContain('Add webhook');
    const tags = [...(fixture.nativeElement as HTMLElement).querySelectorAll('p-tag')].map((tag) => tag.textContent?.trim());
    expect(tags).toEqual(['Enabled', 'Paused']);
    fixture.componentInstance.form.patchValue({ url: 'https://example.test/new' });
    fixture.componentInstance.save();
    await fixture.whenStable();
    fixture.detectChanges();
    expect(api.createWebhook).toHaveBeenCalledWith({
      url: 'https://example.test/new',
      events: ['lead.created', 'subscriber.created', 'subscriber.unsubscribed'],
    });
    expect(fixture.nativeElement.textContent).toContain('whsec_once');
  });

  const render = async () => {
    const fixture = TestBed.createComponent(WebhooksSettings);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
    return fixture;
  };

  it('tells a member the page is for owners and admins without calling the webhooks API', async () => {
    auth.getActiveMemberRole.mockReturnValue(of('member'));
    const text = (await render()).nativeElement.textContent as string;
    expect(auth.getActiveMemberRole).toHaveBeenCalledWith('org-1');
    expect(api.listWebhooks).not.toHaveBeenCalled();
    expect(text).toContain('Webhooks can only be managed by an owner or admin.');
    expect(text).not.toContain('Add webhook');
    expect(text).not.toContain('could not be loaded');
  });

  it.each(['list', 'role'])('keeps the error and Retry when the %s request fails', async (failing) => {
    const failure = throwError(() => new Error('offline'));
    if (failing === 'list') api.listWebhooks.mockReturnValue(failure);
    else auth.getActiveMemberRole.mockReturnValue(failure);
    const text = (await render()).nativeElement.textContent as string;
    expect(text).toContain('Webhooks could not be loaded.');
    expect(text).toContain('Retry');
    expect(text).not.toContain('owner or admin');
  });
});
