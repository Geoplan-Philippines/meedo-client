import { DOCUMENT } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { ActivatedRouteSnapshot, RouterStateSnapshot } from '@angular/router';
import { vi } from 'vitest';

import { environment } from '../../../environments/environment.dev';
import { AuthService } from './auth.service';
import { onboardingHandoffGuard } from './onboarding-handoff.guard';

describe('onboardingHandoffGuard', () => {
  const assign = vi.fn();
  const run = (url: string, { signedIn = true, organizationId = 'org-1' as string | null } = {}) => {
    environment.onboardingUrl = url;
    TestBed.configureTestingModule({
      providers: [
        { provide: AuthService, useValue: { isAuthenticated: () => signedIn, organizationId: () => organizationId } },
        { provide: DOCUMENT, useValue: { location: { assign }, querySelectorAll: () => [] } },
      ],
    });
    return TestBed.runInInjectionContext(() =>
      onboardingHandoffGuard({} as ActivatedRouteSnapshot, {} as RouterStateSnapshot),
    );
  };

  beforeEach(() => assign.mockClear());
  afterEach(() => {
    environment.onboardingUrl = '';
  });

  it('keeps the built-in presentation when no onboarding app is configured', () => {
    expect(run('')).toBe(true);
    expect(assign).not.toHaveBeenCalled();
  });

  it('opens the onboarding app instead when one is configured', () => {
    expect(run('https://onboarding.example.test')).toBe(false);
    expect(assign).toHaveBeenCalledExactlyOnceWith('https://onboarding.example.test');
  });

  it.each([{ signedIn: false }, { organizationId: null }])('leaves %o to authGuard', (person) => {
    expect(run('https://onboarding.example.test', person)).toBe(true);
    expect(assign).not.toHaveBeenCalled();
  });
});
