import { TestBed } from '@angular/core/testing';
import { of, throwError } from 'rxjs';
import { vi } from 'vitest';

import { ClientsService } from '../customers/services/clients.service';
import { ProjectAdminService } from '../projects/services/project-admin.service';
import { NEW_RECORD_NAME_MAX_LENGTH, NewInternalRecordDialog } from './new-internal-record-dialog';

describe('NewInternalRecordDialog', () => {
  const clients = { create: vi.fn(), options: vi.fn(), get: vi.fn() };
  const projects = { create: vi.fn() };
  const fixedClient = { id: 'client-1', name: 'Abesamis Residence', customerName: null, isArchived: false };

  const createDialog = (kind: 'client' | 'project' = 'client') => {
    const fixture = TestBed.createComponent(NewInternalRecordDialog);
    fixture.componentRef.setInput('kind', kind);
    fixture.componentRef.setInput('visible', true);
    fixture.detectChanges();
    return fixture;
  };

  beforeEach(() => {
    vi.clearAllMocks();
    clients.create.mockReturnValue(of({}));
    clients.options.mockReturnValue(of({ data: [], meta: { total: 0, page: 1, limit: 20, lastPage: 0 } }));
    projects.create.mockReturnValue(of({}));
    TestBed.configureTestingModule({
      imports: [NewInternalRecordDialog],
      providers: [
        { provide: ClientsService, useValue: clients },
        { provide: ProjectAdminService, useValue: projects },
      ],
    });
  });

  it('caps names at 100 characters', () => {
    expect(NEW_RECORD_NAME_MAX_LENGTH).toBe(100);
    const dialog = createDialog().componentInstance;
    dialog.form.controls.name.setValue('x'.repeat(NEW_RECORD_NAME_MAX_LENGTH + 1));
    dialog.save();
    expect(clients.create).not.toHaveBeenCalled();
  });

  it('rejects whitespace-only names', () => {
    const dialog = createDialog().componentInstance;
    dialog.form.controls.name.setValue('   ');
    dialog.save();
    expect(clients.create).not.toHaveBeenCalled();
    expect(dialog.nameInvalid()).toBe(true);
  });

  it('trims the name, closes and reports success', () => {
    const fixture = createDialog();
    const dialog = fixture.componentInstance;
    const saved = vi.fn();
    dialog.saved.subscribe(saved);
    dialog.form.controls.name.setValue(' Example client ');
    dialog.save();
    expect(clients.create).toHaveBeenCalledWith('Example client');
    expect(saved).toHaveBeenCalled();
    expect(dialog.visible()).toBe(false);
  });

  it('shows the API message when creating fails and stays open', () => {
    clients.create.mockReturnValue(throwError(() => ({ error: { message: 'Name already used' } })));
    const dialog = createDialog().componentInstance;
    dialog.form.controls.name.setValue('Example client');
    dialog.save();
    expect(dialog.error()).toBe('Name already used');
    expect(dialog.busy()).toBe(false);
    expect(dialog.visible()).toBe(true);
  });

  it('requires a picked client for a project when none is fixed', () => {
    const dialog = createDialog('project').componentInstance;
    dialog.form.controls.name.setValue('Example project');
    dialog.save();
    expect(projects.create).not.toHaveBeenCalled();
    expect(dialog.clientInvalid()).toBe(true);

    dialog.form.controls.clientId.setValue('picked-client');
    dialog.save();
    expect(projects.create).toHaveBeenCalledWith('Example project', 'picked-client');
  });

  it('uses the fixed client for a project without asking for one', () => {
    const fixture = TestBed.createComponent(NewInternalRecordDialog);
    fixture.componentRef.setInput('kind', 'project');
    fixture.componentRef.setInput('client', fixedClient);
    fixture.detectChanges();
    const dialog = fixture.componentInstance;
    expect(dialog.needsClientPick()).toBe(false);

    dialog.form.controls.name.setValue(' Kitchen remodel ');
    dialog.save();
    expect(projects.create).toHaveBeenCalledWith('Kitchen remodel', fixedClient.id);
    expect(clients.options).not.toHaveBeenCalled();
  });
});
