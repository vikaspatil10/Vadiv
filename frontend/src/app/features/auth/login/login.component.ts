import { ChangeDetectionStrategy, ChangeDetectorRef, Component, OnInit } from '@angular/core';
import { FormBuilder, FormGroup, Validators } from '@angular/forms';
import { Router } from '@angular/router';
import { AuthService } from '../../../core/services/auth.service';

@Component({
  selector: 'app-login',
  changeDetection: ChangeDetectionStrategy.OnPush,
  styles: [`
    .login-card { width:min(380px, calc(100vw - 32px)); padding:clamp(20px, 6vw, 32px); box-sizing:border-box; }
    .login-page { display:flex; align-items:center; justify-content:center; min-height:100dvh; padding:16px; box-sizing:border-box; background:#f5f5f5; }
  `],
  template: `
    <div class="login-page">
      <mat-card class="login-card">
        <mat-card-title style="text-align:center;margin-bottom:24px">Restaurant POS</mat-card-title>
        <form [formGroup]="form" (ngSubmit)="onSubmit()">
          <mat-form-field appearance="outline" style="width:100%">
            <mat-label>Email</mat-label>
            <input matInput type="email" formControlName="email" autocomplete="email">
            <mat-error *ngIf="form.get('email')?.hasError('required')">Email is required</mat-error>
            <mat-error *ngIf="form.get('email')?.hasError('email')">Invalid email</mat-error>
          </mat-form-field>
          <mat-form-field appearance="outline" style="width:100%;margin-top:8px">
            <mat-label>Password</mat-label>
            <input matInput [type]="showPassword ? 'text' : 'password'" formControlName="password" autocomplete="current-password">
            <button mat-icon-button matSuffix type="button" (click)="showPassword = !showPassword"
              [attr.aria-label]="showPassword ? 'Hide password' : 'Show password'">
              <mat-icon>{{ showPassword ? 'visibility_off' : 'visibility' }}</mat-icon>
            </button>
            <mat-error *ngIf="form.get('password')?.hasError('required')">Password is required</mat-error>
          </mat-form-field>
          <div *ngIf="errorMsg" role="alert" aria-live="assertive" style="color:#b3261e;margin:8px 0;font-size:13px">{{ errorMsg }}</div>
          <button mat-raised-button color="primary" type="submit" style="width:100%;margin-top:16px"
            [disabled]="form.invalid || loading">
            {{ loading ? 'Signing in…' : 'Sign In' }}
          </button>
        </form>
      </mat-card>
    </div>
  `,
})
export class LoginComponent implements OnInit {
  form!: FormGroup;
  loading = false;
  errorMsg = '';
  showPassword = false;

  constructor(
    private fb: FormBuilder,
    private authService: AuthService,
    private router: Router,
    private cdr: ChangeDetectorRef,
  ) {}

  ngOnInit(): void {
    this.form = this.fb.group({
      email: ['', [Validators.required, Validators.email]],
      password: ['', Validators.required],
    });
  }

  onSubmit(): void {
    if (this.form.invalid) return;
    this.loading = true;
    this.errorMsg = '';
    const { email, password } = this.form.value;
    this.authService.login(email, password).subscribe({
      next: (res) => {
        this.loading = false;
        // Redirect based on role
        const role = res.data.user.role;
        const roleRoutes: Record<string, string> = {
          admin: '/dashboard',
          waiter: '/orders',
          chef: '/kds',
          counter_staff: '/billing',
        };
        this.router.navigate([roleRoutes[role] || '/orders']);
        this.cdr.markForCheck();
      },
      error: (err) => {
        this.loading = false;
        this.errorMsg = err.userMessage || err.error?.message || err.message || 'Login failed. Check your email and password.';
        this.cdr.markForCheck();
      },
    });
  }
}
