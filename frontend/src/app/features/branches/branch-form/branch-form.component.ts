import { Component, OnInit, ChangeDetectionStrategy, DestroyRef, inject, signal } from '@angular/core';
import { FormBuilder, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ButtonModule } from 'primeng/button';
import { CheckboxModule } from 'primeng/checkbox';
import { DynamicDialogConfig, DynamicDialogRef } from 'primeng/dynamicdialog';
import { InputTextModule } from 'primeng/inputtext';
import { PasswordModule } from 'primeng/password';
import { ToggleSwitchModule } from 'primeng/toggleswitch';
import { BranchService } from '../branch.service';
import { ToastService } from '../../../core/services/toast.service';

@Component({
  selector: 'app-branch-form',
  standalone: true,
  imports: [
    ReactiveFormsModule,
    ButtonModule,
    CheckboxModule,
    InputTextModule,
    PasswordModule,
    ToggleSwitchModule,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './branch-form.component.html',
  styleUrls: ['./branch-form.component.scss'],
})
export class BranchFormComponent implements OnInit {
  private readonly fb = inject(FormBuilder);
  private readonly branchService = inject(BranchService);
  private readonly toast = inject(ToastService);
  private readonly destroyRef = inject(DestroyRef);
  readonly dialogRef = inject(DynamicDialogRef);
  readonly config = inject(DynamicDialogConfig);
  readonly data: any = this.config.data;

  form!: FormGroup;
  readonly saving = signal(false);

  ngOnInit(): void {
    this.form = this.fb.group({
      name: [this.data?.name || '', [Validators.required, Validators.minLength(2)]],
      code: [this.data?.code || '', [Validators.required, Validators.pattern(/^[A-Za-z0-9_-]{2,15}$/)]],
      address: [this.data?.address || ''],
      phone: [this.data?.phone || ''],
      gstNumber: [this.data?.gstNumber || ''],
      isActive: [this.data?.isActive ?? true],
      createAdmin: [!this.data],
      adminName: [''],
      adminEmail: [''],
      adminPassword: [''],
    });

    if (!this.data) {
      this.onToggleAdmin();
      this.form.get('code')?.valueChanges.pipe(takeUntilDestroyed(this.destroyRef)).subscribe((code: string) => {
        const emailCtrl = this.form.get('adminEmail');
        if (code && emailCtrl && !emailCtrl.dirty) {
          emailCtrl.setValue(`admin.${code.trim().toLowerCase()}@hotel.com`);
        }
      });
    }
  }

  onToggleAdmin(): void {
    const enabled = this.form.get('createAdmin')?.value;
    const emailCtrl = this.form.get('adminEmail');
    const passCtrl = this.form.get('adminPassword');
    if (enabled) {
      emailCtrl?.setValidators([Validators.required, Validators.email]);
      passCtrl?.setValidators([Validators.required, Validators.minLength(8)]);
    } else {
      emailCtrl?.clearValidators();
      passCtrl?.clearValidators();
    }
    emailCtrl?.updateValueAndValidity();
    passCtrl?.updateValueAndValidity();
  }

  save(): void {
    if (this.form.invalid || this.saving()) return;
    this.saving.set(true);
    const raw = this.form.value;
    const payload: any = {
      name: raw.name,
      code: String(raw.code).toUpperCase().trim(),
      address: raw.address,
      phone: raw.phone,
      gstNumber: raw.gstNumber,
      isActive: raw.isActive,
    };

    if (!this.data && raw.createAdmin) {
      payload.adminName = raw.adminName || `${raw.name} Admin`;
      payload.adminEmail = raw.adminEmail;
      payload.adminPassword = raw.adminPassword;
    }

    const obs = this.data
      ? this.branchService.updateBranch(this.data._id, payload)
      : this.branchService.createBranch(payload);

    obs.subscribe({
      next: () => {
        this.saving.set(false);
        this.dialogRef.close(true);
      },
      error: (err) => {
        this.saving.set(false);
        this.toast.error(err.userMessage || 'Failed to save branch');
      },
    });
  }
}
