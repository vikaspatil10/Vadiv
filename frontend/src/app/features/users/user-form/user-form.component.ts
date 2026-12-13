import { Component, Inject, OnInit, ChangeDetectionStrategy, ChangeDetectorRef } from '@angular/core';
import { FormBuilder, FormGroup, Validators } from '@angular/forms';
import { MAT_DIALOG_DATA, MatDialogRef } from '@angular/material/dialog';
import { MatSnackBar } from '@angular/material/snack-bar';
import { UserService } from '../user.service';
import { AuthService } from '../../../core/services/auth.service';
import { Branch } from '../../../core/models/user.model';

@Component({
  selector: 'app-user-form',
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './user.html',
})
export class UserFormComponent implements OnInit {
  form!: FormGroup;
  roles: Array<{ _id: string; name: string }> = [];
  branches: Branch[] = [];
  isSuperAdmin = false;
  saving = false;

  get selectedRoleName(): string {
    const roleId = this.form?.get('role')?.value;
    return this.roles.find(r => r._id === roleId)?.name || '';
  }

  constructor(
    private fb: FormBuilder,
    private userService: UserService,
    private authService: AuthService,
    private snack: MatSnackBar,
    private cdr: ChangeDetectorRef,
    public dialogRef: MatDialogRef<UserFormComponent>,
    @Inject(MAT_DIALOG_DATA) public data: any,
  ) {}

  ngOnInit(): void {
    this.isSuperAdmin = this.authService.isSuperAdmin();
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
      this.roles = (res.data || []).filter(r => this.isSuperAdmin || r.name !== 'super_admin');
      this.cdr.markForCheck();
    });

    if (this.isSuperAdmin) {
      this.authService.branches$.subscribe(branches => {
        this.branches = branches;
        this.cdr.markForCheck();
      });
    }
  }

  save(): void {
    if (this.form.invalid) return;
    this.saving = true;
    const val: any = { ...this.form.value };
    if (this.data && !val.password) delete val.password;
    if (!this.isSuperAdmin || this.selectedRoleName === 'super_admin' || !val.branchId) {
      delete val.branchId;
    }

    const obs = this.data
      ? this.userService.updateUser(this.data._id, val)
      : this.userService.createUser(val);

    obs.subscribe({
      next: () => {
        this.saving = false;
        this.dialogRef.close(true);
      },
      error: (err) => {
        this.saving = false;
        this.snack.open(err.userMessage || 'Failed to save user', 'OK', { duration: 4000 });
        this.cdr.markForCheck();
      },
    });
  }
}
