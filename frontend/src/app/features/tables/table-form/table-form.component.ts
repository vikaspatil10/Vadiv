import { Component, Inject, OnInit, ChangeDetectionStrategy, ChangeDetectorRef } from '@angular/core';
import { FormBuilder, FormGroup, Validators } from '@angular/forms';
import { MAT_DIALOG_DATA, MatDialogRef } from '@angular/material/dialog';
import { MatSnackBar } from '@angular/material/snack-bar';
import { TableService } from '../table.service';

@Component({
  selector: 'app-table-form',
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './table-form.component.html',
  styleUrls: ['./table-form.component.scss'],
})
export class TableFormComponent implements OnInit {
  form!: FormGroup;
  saving = false;
  constructor(
    private fb: FormBuilder,
    private tableService: TableService,
    private snack: MatSnackBar,
    private cdr: ChangeDetectorRef,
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
    if (this.form.invalid || this.saving) return;
    this.saving = true;
    this.cdr.markForCheck();
    const obs = this.data
      ? this.tableService.updateTable(this.data._id, this.form.value)
      : this.tableService.createTable(this.form.value);
    obs.subscribe({
      next: () => {
        this.saving = false;
        this.dialogRef.close(true);
      },
      error: err => {
        this.saving = false;
        this.snack.open(err.userMessage || err.error?.message || 'Failed to save table', 'OK', { duration: 4000 });
        this.cdr.markForCheck();
      },
    });
  }
}
