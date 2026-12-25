import { ComponentFixture, TestBed } from '@angular/core/testing';

import { AvatarStack } from './avatar-stack';

describe('AvatarStack', () => {
  let fixture: ComponentFixture<AvatarStack>;
  let host: HTMLElement;

  const render = (...names: string[]) => {
    fixture.componentRef.setInput('items', names.map((name) => ({ name })));
    fixture.detectChanges();
  };
  const more = () => host.querySelector('.avatar-more');

  beforeEach(() => {
    fixture = TestBed.createComponent(AvatarStack);
    fixture.componentRef.setInput('label', 'Assigned to');
    host = fixture.nativeElement;
  });

  it('shows up to four faces', () => {
    render('Ana', 'Ben', 'Cai', 'Dee');
    expect(host.querySelectorAll('app-avatar').length).toBe(4);
    expect(more()).toBeNull();
  });

  it('counts the rest after four, and still names everyone', () => {
    render('Ana', 'Ben', 'Cai', 'Dee', 'Eli', 'Fay');
    expect(host.querySelectorAll('app-avatar').length).toBe(4);
    expect(more()?.textContent).toBe('+2');
    expect(more()?.getAttribute('title')).toBe('Eli, Fay');
    expect(host.getAttribute('aria-label')).toBe('Assigned to Ana, Ben, Cai, Dee, Eli, Fay');
  });

  it('is nothing at all without anyone', () => {
    render();
    expect(host.textContent).toBe('');
    expect(host.getAttribute('role')).toBeNull();
    expect(host.getAttribute('aria-label')).toBeNull();
  });
});
