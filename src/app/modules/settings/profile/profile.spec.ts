import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { of } from 'rxjs';
import { vi } from 'vitest';

import { AuthService } from '../../../core/auth/auth.service';
import { ThemeService } from '../../../core/theme/theme.service';
import { MyProfile } from './models/profile.model';
import { ProfileSettings } from './profile';
import { ProfileSettingsService } from './services/profile-settings.service';

function buildProfile(overrides?: Partial<MyProfile>): MyProfile {
  return {
    userId: 'user-1',
    memberId: 'member-1',
    name: 'Miguel Santos',
    email: 'demo.miguel.santos@geoplanph.com',
    image: null,
    bio: 'Focuses on database performance.',
    role: 'member',
    jobTitle: 'Backend Developer',
    employeeCode: 'DEMO-SD-003',
    onboardingCompletedAt: '2026-12-15T03:00:00Z',
    hasPassword: true,
    teams: [{ id: 'team-dev', name: 'System Developers', isLead: false }],
    ...overrides,
  };
}

describe('ProfileSettings', () => {
  let fixture: ComponentFixture<ProfileSettings>;
  let component: ProfileSettings;

  const service = {
    getProfile: vi.fn(),
    updateProfile: vi.fn(),
    uploadPhoto: vi.fn(),
    clearPhoto: vi.fn(),
    updatePassword: vi.fn(),
  };

  const authService = {
    patchCurrentUser: vi.fn(),
  };

  const themeService = {
    isDark: () => false,
    toggle: vi.fn(),
  };

  beforeEach(async () => {
    vi.clearAllMocks();
    service.getProfile.mockReturnValue(of(buildProfile()));
    service.updateProfile.mockReturnValue(
      of(buildProfile({ name: 'Miguel S.', bio: 'Updated backend bio' })),
    );
    service.uploadPhoto.mockReturnValue(
      of({ image: 'https://res.cloudinary.com/demo/miguel.jpg' }),
    );
    service.clearPhoto.mockReturnValue(of({ image: null }));
    service.updatePassword.mockReturnValue(
      of({ message: 'Password updated.', hasPassword: true as const }),
    );

    await TestBed.configureTestingModule({
      imports: [ProfileSettings],
      providers: [
        provideRouter([]),
        { provide: ProfileSettingsService, useValue: service },
        { provide: AuthService, useValue: authService },
        { provide: ThemeService, useValue: themeService },
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(ProfileSettings);
    component = fixture.componentInstance;
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
  });

  const avatar = () => fixture.nativeElement.querySelector('app-avatar');

  it('loads the employee profile, shows initials without a photo, and renders workplace details', () => {
    expect(avatar().textContent.trim()).toBe('MS');
    expect(avatar().querySelector('img')).toBeNull();
    expect(component.profileForm.controls.name.value).toBe('Miguel Santos');
    expect(fixture.nativeElement.textContent).toContain('Backend Developer');
    expect(fixture.nativeElement.textContent).toContain('System Developers');
  });

  it('uploads a photo via Cloudinary, updates session avatar, and clears back to initials', () => {
    const file = new File(['img'], 'miguel.jpg', { type: 'image/jpeg' });
    const fakeInput = { files: [file], value: 'miguel.jpg' } as unknown as HTMLInputElement;

    component.onPhotoSelect({ target: fakeInput } as unknown as Event);
    expect(service.uploadPhoto).toHaveBeenCalledWith(file);
    fixture.detectChanges();
    expect(avatar().querySelector('img').getAttribute('src')).toBe('https://res.cloudinary.com/demo/miguel.jpg');
    expect(authService.patchCurrentUser).toHaveBeenCalledWith({
      image: 'https://res.cloudinary.com/demo/miguel.jpg',
    });

    component.clearPhoto();
    expect(service.clearPhoto).toHaveBeenCalledTimes(1);
    fixture.detectChanges();
    expect(avatar().querySelector('img')).toBeNull();
    expect(authService.patchCurrentUser).toHaveBeenLastCalledWith({ image: null });
  });

  it('saves updated full name and short bio and syncs the header name', () => {
    component.profileForm.controls.name.setValue('  Miguel S.  ');
    component.profileForm.controls.bio.setValue('  Updated backend bio  ');
    component.profileForm.markAsDirty();

    component.saveProfile();

    expect(service.updateProfile).toHaveBeenCalledWith({
      name: 'Miguel S.',
      bio: 'Updated backend bio',
    });
    expect(authService.patchCurrentUser).toHaveBeenCalledWith({
      name: 'Miguel S.',
      image: null,
    });
  });

  it('validates matching passwords and submits current + new password', () => {
    component.passwordForm.setValue({
      currentPassword: 'default123',
      newPassword: 'NewPassword123!',
      confirmPassword: 'MismatchPassword!',
    });
    component.savePassword();
    expect(service.updatePassword).not.toHaveBeenCalled();
    expect(component.passwordError()).toContain('do not match');

    component.passwordForm.controls.confirmPassword.setValue('NewPassword123!');
    component.savePassword();
    expect(service.updatePassword).toHaveBeenCalledWith({
      currentPassword: 'default123',
      newPassword: 'NewPassword123!',
    });
  });
});
