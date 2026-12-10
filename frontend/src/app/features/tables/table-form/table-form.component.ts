import { Component, Inject, OnInit, ChangeDetectionStrategy } from '@angular/core';
import { FormBuilder, FormGroup, Validators } from '@angular/forms';
import { MAT_DIALOG_DATA, MatDialogRef } from '@angular/material/dialog';
import { TableService } from '../table.service';

@Component({
  selector: 'app-table-form',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <h2 mat-dialog-title>{{ data ? 'Edit' : 'Add' }} Table</h2>
    <mat-dialog-content>
      <form [formGroup]="form" style="display:flex;flex-direction:column;gap:12px;padding-top:8px">
        <mat-form-field appearance="outline">
          <mat-label>Table Number</mat-label>
          <input matInput formControlName="tableNumber">
        </mat-form-field>
        <mat-form-field appearance="outline">
          <mat-label>Capacity</mat-label>
          <input matInput type="number" formControlName="capacity">
        </mat-form-field>
        <mat-form-field appearance="outline">
          <mat-label>Section</mat-label>
          <input matInput formControlName="section">
        </mat-form-field>
      </form>
    </mat-dialog-content>
    <mat-dialog-actions align="end">
      <button mat-button (click)="dialogRef.close()">Cancel</button>
      <button mat-raised-button color="primary" [disabled]="form.invalid" (click)="save()">Save</button>
    </mat-dialog-actions>
  `,
})
export class TableFormComponent implements OnInit {
  form!: FormGroup;
  constructor(
    private fb: FormBuilder,
    private tableService: TableService,
    public dialogRef: MatDialogRef<TableFormComponent>,
    @Inject(MAT_DIALOG_DATA) public data: any,
  ) {}

  ngOnInit(): void {
    this.form = this.fb.group({
      tableNumber: [this.data?.tableNumber || '', Validators.required],
      capacity: [this.data?.capacity || 4, [Validators.required, Validators.min(1)]],
      section: [this.data?.section || ''],
    });
  }

  save(): void {
    if (this.form.invalid) return;
    const obs = this.data
      ? this.tableService.updateTable(this.data._id, this.form.value)
      : this.tableService.createTable(this.form.value);
    obs.subscribe(() => this.dialogRef.close(true));
  }
}
