import { HttpHeaders, HttpResponse } from '@angular/common/http';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { of } from 'rxjs';
import { vi } from 'vitest';

import { DeploymentsService } from '../../../core/deployments/deployments.service';
import { DeploymentReport } from './deployment-report';
import { DeploymentReport as DeploymentReportData, DeploymentReportPerson } from './models/deployment-report.model';
import { DeploymentReportService } from './services/deployment-report.service';

const hours = (total: number) => ({ regular: total, overtime: 0, nightDifferential: 0, restDay: 0, total });

function person(id: string, name: string, verifiedDays: number): DeploymentReportPerson {
  return {
    employee: { id, name, email: `${id}@example.com`, employeeCode: null },
    summary: { verifiedDays, reviewDays: 1, hours: hours(verifiedDays * 8) },
    days: [
      {
        date: '2026-06-01',
        weekday: 'Mon',
        deploymentName: 'GIS support',
        mark: 'VERIFIED',
        timeIn: { at: '2026-06-01T00:00:00.000Z', mode: 'Field' },
        timeOut: { at: '2026-06-01T09:00:00.000Z', mode: 'Field' },
        clockedHours: 9,
        timesheetHours: 8,
        counted: hours(8),
        projects: ['Meralco · WO-1'],
      },
    ],
  };
}

const report: DeploymentReportData = {
  client: { id: 'client-1', name: 'Manila Electric Company' },
  deployments: [{ id: 'dep-1', name: 'GIS support', startDate: '2026-01-01', endDate: '2026-12-31', isArchived: false }],
  from: '2026-06-01',
  to: '2026-06-30',
  people: [person('user-1', 'Ada', 2), person('user-2', 'Grace', 3)],
  totals: { verifiedDays: 5, reviewDays: 2, hours: hours(40) },
};

describe('DeploymentReport', () => {
  let fixture: ComponentFixture<DeploymentReport>;
  let component: DeploymentReport;
  const reportService = { getReport: vi.fn(), exportReport: vi.fn() };
  const deploymentsService = { getClientOptions: vi.fn(), getDeployments: vi.fn() };

  async function settle(): Promise<void> {
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
  }

  beforeEach(async () => {
    reportService.getReport.mockReset().mockReturnValue(of(report));
    reportService.exportReport.mockReset().mockReturnValue(
      of(new HttpResponse({ body: new Blob(['%PDF-']), headers: new HttpHeaders() })),
    );
    deploymentsService.getClientOptions.mockReset().mockReturnValue(of([{ id: 'client-1', name: 'Manila Electric Company' }]));
    deploymentsService.getDeployments.mockReset().mockReturnValue(of([]));

    await TestBed.configureTestingModule({
      imports: [DeploymentReport],
      providers: [
        provideRouter([]),
        { provide: DeploymentReportService, useValue: reportService },
        { provide: DeploymentsService, useValue: deploymentsService },
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(DeploymentReport);
    component = fixture.componentInstance;
    await settle();
  });

  it("opens the only client's report for the current month", () => {
    const query = reportService.getReport.mock.lastCall?.[0];
    expect(query).toMatchObject({ clientId: 'client-1', deploymentId: null });
    expect(query.from).toMatch(/^\d{4}-\d{2}-01$/);
    expect(deploymentsService.getDeployments).toHaveBeenCalledWith({ clientId: 'client-1', includeArchived: true });
    expect(fixture.nativeElement.textContent).toContain('Ada');
    expect(fixture.nativeElement.textContent).toContain('Grace');
  });

  it('refuses a range over 92 days without calling the API', async () => {
    reportService.getReport.mockClear();
    await TestBed.inject(Router).navigateByUrl('/?clientId=client-1&from=2026-01-01&to=2026-06-30');
    await settle();
    expect(component.rangeError()).toContain('92 days or less');
    expect(reportService.getReport).not.toHaveBeenCalled();
  });

  it('narrows the screen to one employee and exports with the same filters', async () => {
    await TestBed.inject(Router).navigateByUrl('/?clientId=client-1&from=2026-06-01&to=2026-06-30');
    await settle();
    component.setEmployee('user-2');
    await settle();

    expect(component.people().map((p) => p.employee.name)).toEqual(['Grace']);
    expect(component.totals()?.verifiedDays).toBe(3);

    const originalCreate = URL.createObjectURL;
    const originalRevoke = URL.revokeObjectURL;
    URL.createObjectURL = vi.fn(() => 'blob:report');
    URL.revokeObjectURL = vi.fn();
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => undefined);
    try {
      component.download('pdf');
      expect(click).toHaveBeenCalledTimes(1);
    } finally {
      URL.createObjectURL = originalCreate;
      URL.revokeObjectURL = originalRevoke;
      click.mockRestore();
    }
    expect(reportService.exportReport).toHaveBeenCalledWith(
      { clientId: 'client-1', deploymentId: null, employeeId: 'user-2', from: '2026-06-01', to: '2026-06-30' },
      'pdf',
    );
  });
});
