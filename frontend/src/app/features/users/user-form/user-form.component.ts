import { Component, OnInit, ChangeDetectionStrategy, computed, inject, signal } from '@angular/core';
import { FormBuilder, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { ButtonModule } from 'primeng/button';
import { DynamicDialogConfig, DynamicDialogRef } from 'primeng/dynamicdialog';
import { InputTextModule } from 'primeng/inputtext';
import { PasswordModule } from 'primeng/password';
import { SelectModule } from 'primeng/select';
import { UserService } from '../user.service';
import { AuthService } from '../../../core/services/auth.service';
import { ToastService } from '../../../core/services/toast.service';

@Component({
  selector: 'app-user-form',
  standalone: true,
  imports: [
    ReactiveFormsModule,
    ButtonModule,
    InputTextModule,
    PasswordModule,
    SelectModule,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './user.html',
})
export class UserFormComponent implements OnInit {
  private readonly fb = inject(FormBuilder);
  private readonly userService = inject(UserService);
  private readonly authService = inject(AuthService);
  private readonly toast = inject(ToastService);
  readonly dialogRef = inject(DynamicDialogRef);
  readonly config = inject(DynamicDialogConfig);
  readonly data: any = this.config.data;

  form!: FormGroup;
  readonly roles = signal<Array<{ _id: string; name: string }>>([]);
  readonly branches = this.authService.branches;
  readonly isSuperAdmin = this.authService.isSuperAdminSignal;
  readonly saving = signal(false);

  readonly roleOptions = computed(() =>
    this.roles().map(r => ({
      _id: r._id,
      label: r.name.replace(/_/g, ' ').replace(/\b\w/g, c => c.toUpperCase()),
    })),
  );

  readonly branchOptions = computed(() =>
    this.branches().map(b => ({
      _id: b._id,
      label: `${b.name} (${b.code})`,
    })),
  );

  get selectedRoleName(): string {
    const roleId = this.form?.get('role')?.value;
    return this.roles().find(r => r._id === roleId)?.name || '';
  }

  ngOnInit(): void {
    const initialBranchId = this.data?.branchId?._id || this.data?.branchId || this.authService.getActiveBranchId() || '';

    this.form = this.fb.group({
      name: [this.data?.name || '', Validators.required],
      email: [this.data?.email || '', [Validators.required, Validators.email]],
      password: [this.data ? undefined : '', this.data ? [] : [Validators.required, Validators.minLength(8)]],
      phone: [this.data?.phone || ''],
      role: [this.data?.role?._id || this.data?.role || '', Validators.required],
      branchId: [initialBranchId],
    });

    this.userService.getRoles().subscribe(res => {
      this.roles.set((res.data || []).filter(r => this.isSuperAdmin() || r.name !== 'super_admin'));
    });
  }

  save(): void {
    if (this.form.invalid || this.saving()) return;
    this.saving.set(true);
    const val: any = { ...this.form.value };
    if (this.data && !val.password) delete val.password;
    if (!this.isSuperAdmin() || this.selectedRoleName === 'super_admin' || !val.branchId) {
      delete val.branchId;
    }

    const obs = this.data
      ? this.userService.updateUser(this.data._id, val)
      : this.userService.createUser(val);

    obs.subscribe({
      next: () => {
        this.saving.set(false);
        this.dialogRef.close(true);
      },
      error: (err) => {
        this.saving.set(false);
        this.toast.error(err.userMessage || 'Failed to save user');
      },
    });
  }
}
