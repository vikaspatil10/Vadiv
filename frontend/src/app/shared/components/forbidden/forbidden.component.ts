import { Component, ChangeDetectionStrategy, inject } from '@angular/core';
import { Router } from '@angular/router';
import { ButtonModule } from 'primeng/button';
import { CardModule } from 'primeng/card';
import { AuthService } from '../../../core/services/auth.service';

@Component({
  selector: 'app-forbidden',
  standalone: true,
  imports: [ButtonModule, CardModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div style="display:flex;align-items:center;justify-content:center;min-height:60vh;padding:1.5rem;">
      <p-card styleClass="w-full" [style]="{ maxWidth: '420px', textAlign: 'center' }">
        <i class="pi pi-lock" style="font-size:2.5rem;color:var(--p-red-500);margin-bottom:1rem;display:block;"></i>
        <h2 style="margin:0 0 0.5rem;">Access Denied</h2>
        <p style="margin:0 0 1.5rem;opacity:0.8;">
          You do not have permission to view this page.
        </p>
        <p-button label="Go to Home" icon="pi pi-home" (onClick)="goHome()" />
      </p-card>
    </div>
  `,
})
export class ForbiddenComponent {
  private readonly router = inject(Router);
  private readonly authService = inject(AuthService);

  goHome(): void {
    const user = this.authService.currentUser();
    const target = !user ? '/login' : user.role === 'waiter' ? '/orders/new' : '/orders';
    this.router.navigateByUrl(target);
  }
}
