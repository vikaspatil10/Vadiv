import { Component, OnInit, ChangeDetectionStrategy, inject, signal } from '@angular/core';
import { FormBuilder, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { ButtonModule } from 'primeng/button';
import { DynamicDialogConfig, DynamicDialogRef } from 'primeng/dynamicdialog';
import { InputTextModule } from 'primeng/inputtext';
import { TableService } from '../table.service';
import { ToastService } from '../../../core/services/toast.service';

@Component({
  selector: 'app-table-form',
  standalone: true,
  imports: [
    ReactiveFormsModule,
    ButtonModule,
    InputTextModule,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './table-form.component.html',
  styleUrls: ['./table-form.component.scss'],
})
export class TableFormComponent implements OnInit {
  private readonly fb = inject(FormBuilder);
  private readonly tableService = inject(TableService);
  private readonly toast = inject(ToastService);
  readonly dialogRef = inject(DynamicDialogRef);
  readonly config = inject(DynamicDialogConfig);
  readonly data: any = this.config.data;

  form!: FormGroup;
  readonly saving = signal(false);

  ngOnInit(): void {
    this.form = this.fb.group({
      tableNumber: [this.data?.tableNumber || '', Validators.required],
      capacity: [this.data?.capacity || 4, [Validators.required, Validators.min(1)]],
      section: [this.data?.section || ''],
    });
  }

  save(): void {
    if (this.form.invalid || this.saving()) return;
    this.saving.set(true);
    const obs = this.data
      ? this.tableService.updateTable(this.data._id, this.form.value)
      : this.tableService.createTable(this.form.value);
    obs.subscribe({
      next: () => {
        this.saving.set(false);
        this.dialogRef.close(true);
      },
      error: err => {
        this.saving.set(false);
        this.toast.error(err.userMessage || err.error?.message || 'Failed to save table');
      },
    });
  }
}
