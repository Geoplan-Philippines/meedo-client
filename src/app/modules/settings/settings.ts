import { ChangeDetectionStrategy, Component, DestroyRef, OnInit, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';
import { PageLayout } from '../../shared/ui/page-layout/page-layout';
import { catchError, EMPTY } from 'rxjs';

import { ApptivoSyncPanel } from './shared/apptivo-sync-panel';
import { AuthService } from '../../core/auth/auth.service';
import { isOrganizationAdmin } from '../../core/auth/org-admin.guard';

interface SettingsCard {
  label: string;
  description: string;
  route?: string;
  icon: string;
}

interface SettingsGroup {
  label: string;
  cards: SettingsCard[];
}

@Component({
  selector: 'app-settings',
  imports: [RouterLink, ApptivoSyncPanel, PageLayout],
  templateUrl: './settings.html',
  styleUrl: './settings.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Settings implements OnInit {
  private readonly authService = inject(AuthService);
  private readonly destroyRef = inject(DestroyRef);

  readonly canManageUsers = signal(false);

  // Clients, Users and Teams live in the sidebar's Workspace section, not here.
  readonly groups = signal<SettingsGroup[]>([
    {
      label: 'Account',
      cards: [
        {
          label: 'My profile',
          description: 'Photo, display name, bio, password, and appearance',
          route: 'profile',
          icon: 'pi-user',
        },
      ],
    },
    {
      label: 'General',
      cards: [
        { label: 'Organization', description: 'Company info and branding', route: 'organization', icon: 'pi-globe' },
      ],
    },
    {
      label: 'Timekeeping',
      cards: [
        {
          label: 'Attendance',
          description: 'Shifts, schedules, holidays and policy',
          route: 'attendance',
          icon: 'pi-clock',
        },
      ],
    },
    {
      label: 'Tickets',
      cards: [
        { label: 'Categories', description: 'Groups used to classify tickets', route: 'categories', icon: 'pi-tags' },
        { label: 'Statuses', description: 'Stages a ticket moves through', route: 'statuses', icon: 'pi-flag' },
      ],
    },
    {
      label: 'Website',
      cards: [
        { label: 'Lead fields', description: 'Fields collected from website lead forms', route: 'website/lead-fields', icon: 'pi-list' },
        { label: 'Subscriber fields', description: 'Fields collected from newsletter sign-up forms', route: 'website/subscriber-fields', icon: 'pi-inbox' },
        { label: 'Integration key', description: 'Website key for submitting leads and subscribers', route: 'website/integration-key', icon: 'pi-key' },
        { label: 'Webhooks', description: 'Signed event deliveries to your site', route: 'website/webhooks', icon: 'pi-send' },
      ],
    },
  ]);

  ngOnInit(): void {
    const organizationId = this.authService.organizationId();
    if (!organizationId) return;

    this.authService
      .getActiveMemberRole(organizationId)
      .pipe(
        catchError(() => EMPTY),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe((role) => {
        const isAdmin = isOrganizationAdmin(role);
        this.canManageUsers.set(isAdmin);
        if (isAdmin) {
          this.groups.update((groups) => [
            ...groups,
            {
              label: 'Administration',
              cards: [
                {
                  label: 'Staff onboarding',
                  description: 'Welcome message, company rules, benefits, and walkthrough',
                  route: 'onboarding',
                  icon: 'pi-compass',
                },
                {
                  label: 'Audit log',
                  description: 'A timestamped record of all activity in your organization',
                  route: 'audit-log',
                  icon: 'pi-history',
                },
              ],
            },
          ]);
        }
      });
  }
}
