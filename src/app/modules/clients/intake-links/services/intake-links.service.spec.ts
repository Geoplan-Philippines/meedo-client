import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';

import { environment } from '../../../../../environments/environment.dev';
import { isEmailDomain, parseEmailDomains } from '../models/intake-link.model';
import { IntakeLinksService } from './intake-links.service';

describe('IntakeLinksService', () => {
  it('calls the intake link endpoints and unwraps their data', () => {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    const service = TestBed.inject(IntakeLinksService);
    const http = TestBed.inject(HttpTestingController);
    const url = `${environment.apiBaseUrl}/clients/c1/intake-links`;
    const results: unknown[] = [];
    const answer = (method: string, path: string, data: unknown) => {
      const request = http.expectOne((item) => item.method === method && item.urlWithParams === path);
      expect(request.request.withCredentials).toBe(true);
      request.flush(data === null ? null : { statusCode: 200, message: 'ok', data });
      return request.request;
    };

    service.list('c1').subscribe((value) => results.push(value));
    answer('GET', url, ['all']);
    service.list('c1', 'p1').subscribe((value) => results.push(value));
    answer('GET', `${url}?projectId=p1`, ['project']);
    service.create('c1', { label: 'A' }).subscribe((value) => results.push(value));
    expect(answer('POST', url, 'created').body).toEqual({ label: 'A' });
    service.update('c1', 'l1', { isEnabled: false }).subscribe((value) => results.push(value));
    expect(answer('PATCH', `${url}/l1`, 'updated').body).toEqual({ isEnabled: false });
    service.rotate('c1', 'l1').subscribe((value) => results.push(value));
    answer('POST', `${url}/l1/rotate`, 'rotated');
    service.delete('c1', 'l1').subscribe(() => results.push('deleted'));
    answer('DELETE', `${url}/l1`, null);

    expect(results).toEqual([['all'], ['project'], 'created', 'updated', 'rotated', 'deleted']);
    http.verify();
  });

  it('reads and checks typed email domains', () => {
    expect(parseEmailDomains(' @Foo.com,\nbar.ph; foo.com ')).toEqual(['foo.com', 'bar.ph']);
    expect(parseEmailDomains('')).toEqual([]);
    expect(isEmailDomain('meralco.com.ph')).toBe(true);
    expect(isEmailDomain('a@b.com')).toBe(false);
    expect(isEmailDomain('localhost')).toBe(false);
  });
});
