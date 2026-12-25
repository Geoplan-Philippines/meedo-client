import { ComponentFixture, TestBed } from '@angular/core/testing';

import { Avatar } from './avatar';

describe('Avatar', () => {
  let fixture: ComponentFixture<Avatar>;
  let host: HTMLElement;

  const render = (inputs: Record<string, unknown>) => {
    for (const [name, value] of Object.entries(inputs)) fixture.componentRef.setInput(name, value);
    fixture.detectChanges();
  };
  const photo = () => host.querySelector('img');
  const text = () => host.textContent?.trim();

  beforeEach(() => {
    fixture = TestBed.createComponent(Avatar);
    host = fixture.nativeElement;
  });

  it('shows two initials, or one at 24px', () => {
    render({ name: 'Ana Cruz' });
    expect(text()).toBe('AC');
    expect(host.classList).toContain('avatar-32');

    render({ size: 24 });
    expect(text()).toBe('A');
    expect(host.classList).toContain('avatar-24');
  });

  it('keeps the initials until the photo has loaded', () => {
    render({ name: 'Ana Cruz', image: '/ana.jpg' });
    expect(photo()?.getAttribute('src')).toBe('/ana.jpg');
    expect(text()).toBe('AC');

    photo()?.dispatchEvent(new Event('load'));
    fixture.detectChanges();
    expect(photo()?.classList).toContain('is-loaded');
    expect(text()).toBe('');
  });

  it('goes back to the initials when the photo is broken, and tries a new one', () => {
    render({ name: 'Ana Cruz', image: '/gone.jpg' });
    photo()?.dispatchEvent(new Event('error'));
    fixture.detectChanges();
    expect(photo()).toBeNull();
    expect(text()).toBe('AC');

    render({ image: '/ana.jpg' });
    expect(photo()?.getAttribute('src')).toBe('/ana.jpg');
  });

  it('is a rounded square for teams', () => {
    render({ name: 'Field Ops' });
    expect(host.classList).not.toContain('avatar-team');
    render({ kind: 'team' });
    expect(host.classList).toContain('avatar-team');
  });

  it('shows a status dot only when given a status', () => {
    render({ name: 'Ana Cruz' });
    expect(host.querySelector('.status')).toBeNull();

    render({ status: 'away', alt: 'Ana Cruz' });
    expect(host.querySelector('.status-away')).not.toBeNull();
    expect(host.getAttribute('aria-label')).toBe('Ana Cruz, away');
  });

  it('is hidden from screen readers unless it stands alone', () => {
    render({ name: 'Ana Cruz' });
    expect(host.getAttribute('aria-hidden')).toBe('true');

    render({ alt: 'Ana Cruz' });
    expect(host.getAttribute('aria-hidden')).toBeNull();
    expect(host.getAttribute('role')).toBe('img');
  });
});
