import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { Router } from '@angular/router';
import { ButtonModule } from 'primeng/button';
import { CardModule } from 'primeng/card';
import { InputTextModule } from 'primeng/inputtext';
import { PasswordModule } from 'primeng/password';
import { AuthService } from '../../../core/services/auth.service';

@Component({
  selector: 'app-login',
  standalone: true,
  imports: [
    ReactiveFormsModule,
    ButtonModule,
    CardModule,
    InputTextModule,
    PasswordModule,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './login.component.html',
  styleUrls: ['./login.component.scss'],
})
export class LoginComponent {
  private readonly fb = inject(FormBuilder);
  private readonly authService = inject(AuthService);
  private readonly router = inject(Router);

  readonly loading = signal(false);
  readonly errorMsg = signal('');

  readonly form = this.fb.group({
    email: ['', [Validators.required, Validators.email]],
    password: ['', Validators.required],
  });

  onSubmit(): void {
    if (this.form.invalid || this.loading()) return;
    this.loading.set(true);
    this.errorMsg.set('');
    const { email, password } = this.form.getRawValue();
    this.authService.login(email || '', password || '').subscribe({
      next: (res) => {
        this.loading.set(false);
        const role = res.data.user.role;
        const roleRoutes: Record<string, string> = {
          super_admin: '/orders',
          admin: '/orders',
          counter_staff: '/orders',
          waiter: '/orders/new',
          chef: '/kds',
        };
        this.router.navigate([roleRoutes[role] || '/orders']);
      },
      error: (err) => {
        this.loading.set(false);
        this.errorMsg.set(err.userMessage || err.error?.message || err.message || 'Login failed. Check your email and password.');
      },
    });
  }
}
