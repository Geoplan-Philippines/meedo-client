import { Injector } from '@angular/core';
import { UrlTree } from '@angular/router';
import { of } from 'rxjs';
import { vi } from 'vitest';

import { AuthService } from '../../core/auth/auth.service';
import { IntegrationService } from '../../modules/crm/services/integration.service';
import { ROUTE_PREFETCHERS } from './route-prefetchers';

describe('webhook route prefetchers', () => {
  const integrations = {
    listWebhooks: vi.fn(() => of([])),
    getWebhook: vi.fn(() => of(null)),
    listDeliveries: vi.fn(() => of(null)),
  };

  const prefetch = (isAdmin: boolean) => {
    const injector = Injector.create({
      providers: [
        { provide: AuthService, useValue: { isAdmin: () => isAdmin } },
        { provide: IntegrationService, useValue: integrations },
      ],
    });
    for (const url of ['settings/website/webhooks', 'settings/website/webhooks/wh-1']) {
      const segments = url.split('/');
      for (const prefetcher of ROUTE_PREFETCHERS.filter((item) => item.match(segments))) {
        prefetcher.prefetch(injector, {} as UrlTree, segments);
      }
    }
  };

  beforeEach(() => vi.clearAllMocks());

  it('warms the webhook screens for an owner or admin', () => {
    prefetch(true);
    expect(integrations.listWebhooks).toHaveBeenCalledTimes(1);
    expect(integrations.getWebhook).toHaveBeenCalledWith('wh-1');
    expect(integrations.listDeliveries).toHaveBeenCalledTimes(1);
  });

  it('makes no webhooks request for a member', () => {
    prefetch(false);
    for (const request of Object.values(integrations)) expect(request).not.toHaveBeenCalled();
  });
});
