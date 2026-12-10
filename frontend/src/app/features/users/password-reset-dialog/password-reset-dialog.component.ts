import { ChangeDetectionStrategy, ChangeDetectorRef, Component, Inject } from '@angular/core';
import { FormBuilder, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { MAT_DIALOG_DATA, MatDialogRef } from '@angular/material/dialog';
import { CommonModule } from '@angular/common';
import { MatButtonModule } from '@angular/material/button';
import { MatDialogModule } from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { UserService } from '../user.service';

@Component({
  selector: 'app-password-reset-dialog',
  standalone: true,
  imports: [CommonModule, ReactiveFormsModule, MatButtonModule, MatDialogModule, MatFormFieldModule, MatIconModule, MatInputModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <h2 mat-dialog-title>Change password</h2>
    <mat-dialog-content>
      <p class="target">{{ data.name }} <span>{{ data.email }}</span></p>
      <form [formGroup]="form" class="fields" (ngSubmit)="submit()">
        <mat-form-field appearance="outline">
          <mat-label>New password</mat-label>
          <input matInput [type]="showPassword ? 'text' : 'password'" formControlName="password" autocomplete="new-password">
          <button mat-icon-button matSuffix type="button" (click)="showPassword = !showPassword"
            [attr.aria-label]="showPassword ? 'Hide password' : 'Show password'">
            <mat-icon>{{ showPassword ? 'visibility_off' : 'visibility' }}</mat-icon>
          </button>
          <mat-hint>At least 8 characters</mat-hint>
        </mat-form-field>
        <mat-form-field appearance="outline">
          <mat-label>Confirm new password</mat-label>
          <input matInput [type]="showConfirmPassword ? 'text' : 'password'" formControlName="confirmPassword" autocomplete="new-password">
          <button mat-icon-button matSuffix type="button" (click)="showConfirmPassword = !showConfirmPassword"
            [attr.aria-label]="showConfirmPassword ? 'Hide confirmation password' : 'Show confirmation password'">
            <mat-icon>{{ showConfirmPassword ? 'visibility_off' : 'visibility' }}</mat-icon>
          </button>
        </mat-form-field>
      </form>
      <p class="error" *ngIf="errorMessage">{{ errorMessage }}</p>
    </mat-dialog-content>
    <mat-dialog-actions align="end">
      <button mat-button type="button" (click)="dialogRef.close()" [disabled]="busy">Cancel</button>
      <button mat-raised-button color="primary" type="button" (click)="submit()" [disabled]="busy || form.invalid">
        {{ busy ? 'Updating…' : 'Update password' }}
      </button>
    </mat-dialog-actions>
  `,
  styles: [`
    .target { margin: 0 0 12px; font-weight: 600; }
    .target span { display: block; margin-top: 3px; color: #64716d; font-size: 13px; font-weight: 400; }
    .hint { margin: 8px 0; color: #59645f; font-size: 13px; }
    .fields { display: flex; flex-direction: column; gap: 4px; padding-top: 8px; }
    .error { color: #b3261e; font-size: 13px; }
  `],
})
export class PasswordResetDialogComponent {
  busy = false;
  errorMessage = '';
  showPassword = false;
  showConfirmPassword = false;
  form: FormGroup;

  constructor(
    private fb: FormBuilder,
    private userService: UserService,
    private cdr: ChangeDetectorRef,
    public dialogRef: MatDialogRef<PasswordResetDialogComponent>,
    @Inject(MAT_DIALOG_DATA) public data: { _id: string; name: string; email: string },
  ) {
    this.form = this.fb.group({
      password: ['', [Validators.required, Validators.minLength(8), Validators.maxLength(128)]],
      confirmPassword: ['', Validators.required],
    });
  }

  submit(): void {
    if (this.busy || this.form.invalid) return;
    const { password, confirmPassword } = this.form.value;
    if (password !== confirmPassword) {
      this.errorMessage = 'Passwords do not match.';
      return;
    }

    this.busy = true;
    this.errorMessage = '';
    this.userService.resetPassword(this.data._id, { password }).subscribe({
      next: () => {
        this.dialogRef.close(true);
      },
      error: (error) => {
        this.errorMessage = error.error?.message || 'Could not change the password.';
        this.busy = false;
        this.cdr.markForCheck();
      },
    });
  }
}
