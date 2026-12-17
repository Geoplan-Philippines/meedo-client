import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';

import { environment } from '../../../../environments/environment.dev';
import { TicketFacetsParams } from '../models/ticket.model';
import { TicketsService, ticketView } from './tickets.service';

describe('TicketsService query parameters', () => {
  let service: TicketsService;
  let http: HttpTestingController;
  const url = `${environment.apiBaseUrl}/tickets`;

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    service = TestBed.inject(TicketsService);
    http = TestBed.inject(HttpTestingController);
  });
  afterEach(() => http.verify());

  for (const includeArchived of [true, false]) {
    it(`serializes list scope and repeated filters with includeArchived=${includeArchived}`, () => {
      service.getAll({
        page: 2, limit: 20, view: 'open', search: 'inspection',
        teamId: ['team-1', 'team-2'], assigneeId: 'member-id', categoryId: 'category-id',
        includeArchived, ticketStatusId: ['status-1', 'status-2'], priority: ['HIGH', 'URGENT'],
        sortField: 'createdAt', sortOrder: 'desc',
      }).subscribe();
      const req = http.expectOne((request) => request.url === url);
      expect(req.request.method).toBe('GET');
      expect(req.request.withCredentials).toBe(true);
      expect(req.request.params.getAll('teamId')).toEqual(['team-1', 'team-2']);
      expect(req.request.params.get('assigneeId')).toBe('member-id');
      expect(req.request.params.get('categoryId')).toBe('category-id');
      expect(req.request.params.get('includeArchived')).toBe(String(includeArchived));
      expect(req.request.params.getAll('ticketStatusId')).toEqual(['status-1', 'status-2']);
      expect(req.request.params.getAll('priority')).toEqual(['HIGH', 'URGENT']);
      expect(req.request.params.get('page')).toBe('2');
      expect(req.request.params.get('limit')).toBe('20');
      expect(req.request.params.get('view')).toBe('open');
      expect(req.request.params.get('search')).toBe('inspection');
      expect(req.request.params.get('sortField')).toBe('createdAt');
      expect(req.request.params.get('sortOrder')).toBe('desc');
      req.flush({ data: [], meta: { total: 0, page: 2, limit: 20, lastPage: 0 } });
    });

    it(`serializes facet context including board priority with includeArchived=${includeArchived}`, () => {
      // Extra runtime properties must never leak into the strictly validated facets endpoint.
      const params: TicketFacetsParams & { ticketStatusId: string[]; priority: string[] } = {
        view: 'open', search: 'inspection', teamId: ['team-1', 'team-2'],
        assigneeId: 'member-id', categoryId: 'category-id', includeArchived,
        ticketStatusId: ['status-id'], priority: ['HIGH'],
      };
      service.getFacets(params).subscribe();
      const req = http.expectOne((request) => request.url === `${url}/facets`);
      expect(req.request.method).toBe('GET');
      expect(req.request.withCredentials).toBe(true);
      expect(req.request.params.getAll('teamId')).toEqual(['team-1', 'team-2']);
      expect(req.request.params.get('assigneeId')).toBe('member-id');
      expect(req.request.params.get('categoryId')).toBe('category-id');
      expect(req.request.params.get('includeArchived')).toBe(String(includeArchived));
      expect(req.request.params.get('view')).toBe('open');
      expect(req.request.params.get('search')).toBe('inspection');
      expect(req.request.params.keys().sort()).toEqual([
        'assigneeId', 'categoryId', 'includeArchived', 'priority', 'search', 'teamId', 'view',
      ]);
      expect(req.request.params.getAll('priority')).toEqual(['HIGH']);
      req.flush({ data: { views: { all: 0, open: 0, closed: 0 }, statuses: [], priorities: [] } });
    });
  }

  it('omits unset scope parameters from list and facets requests', () => {
    service.getAll({ page: 1, limit: 10, teamId: [] }).subscribe();
    const list = http.expectOne((req) => req.url === url);
    expect(list.request.params.keys().sort()).toEqual(['limit', 'page']);
    list.flush({ data: [], meta: { total: 0, page: 1, limit: 10, lastPage: 0 } });
    service.getFacets({ teamId: [] }).subscribe();
    const facets = http.expectOne((req) => req.url === `${url}/facets`);
    expect(facets.request.params.keys()).toEqual([]);
    facets.flush({ data: { views: { all: 0, open: 0, closed: 0 }, statuses: [], priorities: [] } });
  });

  it('serializes no-status board requests through the existing list endpoint', () => {
    service.getAll({ page: 1, limit: 20, noStatus: true, sortField: 'board' }).subscribe();
    const req = http.expectOne(request => request.url === url);
    expect(req.request.params.get('noStatus')).toBe('true');
    expect(req.request.params.get('sortField')).toBe('board');
    expect(req.request.params.has('ticketStatusId')).toBe(false);
    req.flush({ data: [], meta: { total: 0, page: 1, limit: 20, lastPage: 0 } });
  });

  it('maps legacy view URLs to the new open state', () => {
    expect(ticketView('active')).toBe('open');
    expect(ticketView('backlog')).toBe('open');
  });

  it('sends the source filter only when one is chosen', () => {
    const list = { page: 1, limit: 20, sortField: 'createdAt', sortOrder: 'desc' } as const;
    service.getAll({ ...list, source: 'EXTERNAL' }).subscribe();
    expect(http.expectOne((request) => request.url === url).request.params.get('source')).toBe('EXTERNAL');
    service.getAll({ ...list }).subscribe();
    expect(http.expectOne((request) => request.url === url).request.params.has('source')).toBe(false);
    service.getFacets({ source: 'INTERNAL' }).subscribe();
    expect(http.expectOne((request) => request.url === `${url}/facets`).request.params.get('source')).toBe('INTERNAL');
  });

  it('rotates, revokes and resends a tracking link', () => {
    const state = { trackingToken: 'new', trackingRevokedAt: null, trackingUrl: '/track/new' };
    const results: unknown[] = [];
    service.rotateTrackingLink('t1').subscribe((value) => results.push(value));
    http.expectOne({ method: 'POST', url: `${url}/t1/tracking-link/rotate` }).flush({ data: state });
    service.revokeTrackingLink('t1').subscribe((value) => results.push(value));
    http.expectOne({ method: 'DELETE', url: `${url}/t1/tracking-link` }).flush({ data: state });
    service.resendTrackingLink('t1').subscribe((value) => results.push(value));
    http.expectOne({ method: 'POST', url: `${url}/t1/tracking-link/resend` }).flush({ data: { sent: true } });
    expect(results).toEqual([state, state, { sent: true }]);
  });
});
