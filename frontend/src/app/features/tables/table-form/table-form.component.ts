import { Component, Inject, OnInit, ChangeDetectionStrategy } from '@angular/core';
import { FormBuilder, FormGroup, Validators } from '@angular/forms';
import { MAT_DIALOG_DATA, MatDialogRef } from '@angular/material/dialog';
import { TableService } from '../table.service';

@Component({
  selector: 'app-table-form',
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './table-form.component.html',
  styleUrls: ['./table-form.component.scss'],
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
