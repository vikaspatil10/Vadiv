import { Component, Inject, OnInit, ChangeDetectionStrategy, ChangeDetectorRef } from '@angular/core';
import { FormBuilder, FormGroup, Validators } from '@angular/forms';
import { MAT_DIALOG_DATA, MatDialogRef } from '@angular/material/dialog';
import { MatSnackBar } from '@angular/material/snack-bar';
import { BranchService } from '../branch.service';

@Component({
  selector: 'app-branch-form',
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './branch-form.component.html',
  styleUrls: ['./branch-form.component.scss'],
})
export class BranchFormComponent implements OnInit {
  form!: FormGroup;
  saving = false;

  constructor(
    private fb: FormBuilder,
    private branchService: BranchService,
    private snack: MatSnackBar,
    private cdr: ChangeDetectorRef,
    public dialogRef: MatDialogRef<BranchFormComponent>,
    @Inject(MAT_DIALOG_DATA) public data: any,
  ) {}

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
      this.form.get('code')?.valueChanges.subscribe((code: string) => {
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
    this.cdr.markForCheck();
  }

  save(): void {
    if (this.form.invalid) return;
    this.saving = true;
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
        this.saving = false;
        this.dialogRef.close(true);
      },
      error: (err) => {
        this.saving = false;
        this.snack.open(err.userMessage || 'Failed to save branch', 'OK', { duration: 4000 });
        this.cdr.markForCheck();
      },
    });
  }
}
