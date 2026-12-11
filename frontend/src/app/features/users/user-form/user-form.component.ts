import { Component, Inject, OnInit, ChangeDetectionStrategy } from '@angular/core';
import { FormBuilder, FormGroup, Validators } from '@angular/forms';
import { MAT_DIALOG_DATA, MatDialogRef } from '@angular/material/dialog';
import { UserService } from '../user.service';

@Component({
  selector: 'app-user-form',
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './user.html',
})
export class UserFormComponent implements OnInit {
  form!: FormGroup;

  constructor(
    private fb: FormBuilder,
    private userService: UserService,
    public dialogRef: MatDialogRef<UserFormComponent>,
    @Inject(MAT_DIALOG_DATA) public data: any,
  ) {}

  ngOnInit(): void {
    this.form = this.fb.group({
      name: [this.data?.name || '', Validators.required],
      email: [this.data?.email || '', [Validators.required, Validators.email]],
      password: [this.data ? undefined : '', this.data ? [] : [Validators.required, Validators.minLength(8)]],
      phone: [this.data?.phone || ''],
      role: [this.data?.role?._id || this.data?.role || '', Validators.required],
    });
  }

  save(): void {
    if (this.form.invalid) return;
    const val = { ...this.form.value };
    if (this.data && !val.password) delete val.password;
    const obs = this.data
      ? this.userService.updateUser(this.data._id, val)
      : this.userService.createUser(val);
    obs.subscribe(() => this.dialogRef.close(true));
  }
}
