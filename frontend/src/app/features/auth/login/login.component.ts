import { Component, ChangeDetectionStrategy, OnInit } from '@angular/core';
import { FormBuilder, FormGroup, Validators } from '@angular/forms';
import { Router } from '@angular/router';
import { AuthService } from '../../../core/services/auth.service';
import { SocketService } from '../../../core/services/socket.service';

@Component({
  selector: 'app-login',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div style="display:flex;align-items:center;justify-content:center;height:100vh;background:#f5f5f5">
      <mat-card style="width:380px;padding:32px">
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
            <input matInput type="password" formControlName="password" autocomplete="current-password">
            <mat-error *ngIf="form.get('password')?.hasError('required')">Password is required</mat-error>
          </mat-form-field>
          <div *ngIf="errorMsg" style="color:red;margin:8px 0;font-size:13px">{{ errorMsg }}</div>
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

  constructor(
    private fb: FormBuilder,
    private authService: AuthService,
    private socketService: SocketService,
    private router: Router,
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
        this.socketService.connect();
        // Redirect based on role
        const role = res.data.user.role;
        const roleRoutes: Record<string, string> = {
          admin: '/dashboard',
          waiter: '/orders',
          chef: '/kds',
          counter_staff: '/billing',
        };
        this.router.navigate([roleRoutes[role] || '/orders']);
      },
      error: (err) => {
        this.loading = false;
        this.errorMsg = err.error?.message || 'Login failed';
      },
    });
  }
}
