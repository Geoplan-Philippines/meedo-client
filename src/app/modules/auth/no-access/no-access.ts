import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { Router } from '@angular/router';
import { Title } from '@angular/platform-browser';

import { ButtonModule } from 'primeng/button';

import { AuthService } from '../../../core/auth/auth.service';

@Component({
  selector: 'app-no-access',
  imports: [ButtonModule],
  templateUrl: './no-access.html',
  styleUrl: './no-access.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class NoAccess {
  private readonly title = inject(Title);
  private readonly authService = inject(AuthService);
  private readonly router = inject(Router);

  readonly isSigningOut = signal(false);

  constructor() {
    this.title.setTitle('No access | Meedo');
  }

  async signOut(): Promise<void> {
    if (this.isSigningOut()) return;
    this.isSigningOut.set(true);
    try {
      await this.authService.logout();
      await this.router.navigate(['/auth/login']);
    } catch {
      this.isSigningOut.set(false);
    }
  }
}
