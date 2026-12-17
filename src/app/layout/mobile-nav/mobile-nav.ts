import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { RouterLink } from '@angular/router';

import { NotificationsSocketService } from '../../core/notifications/notifications-socket.service';
import { PrefetchLink } from '../../shared/ui/prefetch/prefetch-link';
import { injectCurrentUrl } from '../current-url';
import { LayoutService } from '../layout.service';
import { MobileTab, resolveMobileTab } from '../nav-items';

interface TabLink {
  id: MobileTab;
  label: string;
  route: string;
  icon: string;
}

/** Bottom tab bar for phones and tablets: the four daily screens plus the More sheet. */
@Component({
  selector: 'app-mobile-nav',
  imports: [RouterLink, PrefetchLink],
  templateUrl: './mobile-nav.html',
  styleUrl: './mobile-nav.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class MobileNav {
  protected readonly layoutService = inject(LayoutService);
  private readonly notifications = inject(NotificationsSocketService);
  private readonly currentUrl = injectCurrentUrl();

  readonly tabs: readonly TabLink[] = [
    { id: 'clock', label: 'Clock', route: '/timekeeping/attendance', icon: 'pi-clock' },
    { id: 'timesheet', label: 'Timesheet', route: '/timekeeping/timesheet', icon: 'pi-calendar' },
    { id: 'tickets', label: 'Tickets', route: '/tickets', icon: 'pi-list' },
    { id: 'alerts', label: 'Alerts', route: '/notifications', icon: 'pi-bell' },
  ];

  readonly activeTab = computed(() => resolveMobileTab(this.currentUrl()));
  readonly moreActive = computed(() => this.layoutService.moreSheetOpen() || this.activeTab() === 'more');

  readonly unread = this.notifications.unread;
  readonly unreadLabel = computed(() => (this.unread() > 99 ? '99+' : String(this.unread())));
}
