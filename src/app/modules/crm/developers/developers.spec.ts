import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { of } from 'rxjs';
import { vi } from 'vitest';

import { Developers, agentPrompt, signatureSnippet, submitCurl, webhookPayloadSample } from './developers';
import { IntegrationService } from '../services/integration.service';

describe('Developers', () => {
  const api = {
    apiBaseUrl: 'http://localhost:8000/api/v1',
    docsUrl: 'http://localhost:8000/api/v1/docs/integration.md',
    getWebsite: vi.fn(),
    getOrganizationSlug: vi.fn(),
    getGuide: vi.fn(),
  };

  beforeEach(async () => {
    vi.clearAllMocks();
    api.getWebsite.mockReturnValue(of({
      slug: 'geoplan', hasKey: true, prefix: 'mdo_pk_abcd', createdAt: '2026-11-01', lastUsedAt: null,
    }));
    api.getOrganizationSlug.mockReturnValue(of('geoplan'));
    api.getGuide.mockReturnValue(of('# Meedo integration\nUse MEEDO_INTEGRATION_KEY'));
    await TestBed.configureTestingModule({
      imports: [Developers],
      providers: [provideRouter([]), { provide: IntegrationService, useValue: api }],
    }).compileComponents();
  });

  it('shows slug, prefix, paste-to-agent prompt, curls, and the signature snippet', async () => {
    const fixture = TestBed.createComponent(Developers);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
    const text = fixture.nativeElement.textContent as string;
    expect(text).toContain('geoplan');
    expect(text).toContain('mdo_pk_abcd');
    expect(text).toContain('Paste this to your AI agent');
    expect(text).toContain('MEEDO_INTEGRATION_KEY');
    expect(text).toContain('/public/geoplan/leads');
    expect(text).toContain('/public/geoplan/subscribers');
    expect(text).toContain('X-Meedo-Signature');
    expect(text).toContain('Use MEEDO_INTEGRATION_KEY');
  });

  it('shows sample bodies that match the public API', () => {
    const developers = TestBed.createComponent(Developers).componentInstance;
    const body = (curl: string) => JSON.parse(curl.match(/-d '(.*)'/)![1]) as unknown;

    expect(body(developers.leadCurl())).toEqual({
      values: { firstName: 'Ada', lastName: 'Lovelace', email: 'ada@example.com', message: 'Hello' },
    });
    expect(body(developers.subscriberCurl())).toEqual({
      values: { email: 'reader@example.test', name: 'Ada Lovelace' },
    });
    expect(developers.leadCurl()).toContain("'http://localhost:8000/api/v1/public/geoplan/leads'");
  });

  it('shows the connect state, the slug and the docs when there is no key', async () => {
    api.getWebsite.mockReturnValue(of({ slug: '', hasKey: false, prefix: null, createdAt: null, lastUsedAt: null }));
    const fixture = TestBed.createComponent(Developers);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
    const text = fixture.nativeElement.textContent as string;
    expect(text).toContain('No key yet.');
    expect(text).toContain('/public/geoplan/leads');
    expect(text).toContain('Use MEEDO_INTEGRATION_KEY');
    expect(text).not.toContain('could not be loaded');
  });
});

describe('developer snippets', () => {
  it('points the agent at the guide, env var, and signed webhooks', () => {
    const prompt = agentPrompt('http://localhost:8000/api/v1', 'geoplan', 'http://localhost:8000/api/v1/docs/integration.md');
    expect(prompt).toContain('docs/integration.md');
    expect(prompt).toContain('MEEDO_INTEGRATION_KEY');
    expect(prompt).toContain('x-integration-key');
    expect(prompt).toContain('sha256=');
  });

  it('puts the honeypot beside values in the agent prompt', () => {
    const prompt = agentPrompt('http://localhost:8000/api/v1', 'geoplan', 'docs');
    expect(prompt).toContain('"honeypot" field goes at the top level of the body, next to "values" and never inside it');
    expect(prompt).not.toContain('honeypot field in values');
  });

  it('describes the wrapped 201 success body in the agent prompt', () => {
    const prompt = agentPrompt('http://localhost:8000/api/v1', 'geoplan', 'docs');
    expect(prompt).toContain('Success is HTTP 201 with JSON body { "statusCode": 201, "message": "Success", "data": { "id": "..." } }.');
    expect(prompt).toContain('The id is at data.id, not at the top level.');
    expect(prompt).not.toContain('201 { "id"');
  });

  it('shows the webhook payload the server sends', () => {
    expect(JSON.parse(webhookPayloadSample())).toEqual({
      id: 'evt_123',
      type: 'lead.created',
      createdAt: '2026-11-26T00:00:00.000Z',
      data: { id: 'lead_123', organizationId: 'org_123' },
    });
  });

  it('builds curl examples for public submit', () => {
    expect(submitCurl('http://localhost:8000/api/v1', 'geoplan', 'leads', { email: 'a@b.test' }))
      .toContain('/public/geoplan/leads');
    expect(signatureSnippet()).toContain('createHmac');
  });
});
