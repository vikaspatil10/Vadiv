import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { FormBuilder, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { ButtonModule } from 'primeng/button';
import { DynamicDialogConfig, DynamicDialogRef } from 'primeng/dynamicdialog';
import { PasswordModule } from 'primeng/password';
import { UserService } from '../user.service';

@Component({
  selector: 'app-password-reset-dialog',
  standalone: true,
  imports: [ReactiveFormsModule, ButtonModule, PasswordModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './password-reset-dialog.component.html',
  styleUrls: ['./password-reset-dialog.component.scss'],
})
export class PasswordResetDialogComponent {
  private readonly fb = inject(FormBuilder);
  private readonly userService = inject(UserService);
  readonly dialogRef = inject(DynamicDialogRef);
  readonly config = inject(DynamicDialogConfig);
  readonly data: { _id: string; name: string; email: string } = this.config.data;

  readonly busy = signal(false);
  readonly errorMessage = signal('');
  form: FormGroup = this.fb.group({
    password: ['', [Validators.required, Validators.minLength(8), Validators.maxLength(128)]],
    confirmPassword: ['', Validators.required],
  });

  submit(): void {
    if (this.busy() || this.form.invalid) return;
    const { password, confirmPassword } = this.form.value;
    if (password !== confirmPassword) {
      this.errorMessage.set('Passwords do not match.');
      return;
    }

    this.busy.set(true);
    this.errorMessage.set('');
    this.userService.resetPassword(this.data._id, { password }).subscribe({
      next: () => {
        this.dialogRef.close(true);
      },
      error: (error) => {
        this.errorMessage.set(error.error?.message || 'Could not change the password.');
        this.busy.set(false);
      },
    });
  }
}
