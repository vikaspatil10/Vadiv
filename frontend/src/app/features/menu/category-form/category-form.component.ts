import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { FormBuilder, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { ButtonModule } from 'primeng/button';
import { DynamicDialogConfig, DynamicDialogRef } from 'primeng/dynamicdialog';
import { InputTextModule } from 'primeng/inputtext';
import { TextareaModule } from 'primeng/textarea';

@Component({
  selector: 'app-category-form',
  standalone: true,
  imports: [
    ReactiveFormsModule,
    ButtonModule,
    InputTextModule,
    TextareaModule,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './category-form.component.html',
  styleUrls: ['./category-form.component.scss'],
})
export class CategoryFormComponent {
  private readonly fb = inject(FormBuilder);
  readonly dialogRef = inject(DynamicDialogRef);
  readonly config = inject(DynamicDialogConfig);
  readonly data: { category?: any } = this.config.data || {};
  form: FormGroup;

  constructor() {
    const c = this.data?.category;
    this.form = this.fb.group({
      name: [c?.name || '', [Validators.required, Validators.maxLength(100)]],
      description: [c?.description || '', Validators.maxLength(500)],
      displayOrder: [c?.displayOrder ?? 0, [Validators.min(0)]],
    });
  }

  save(): void {
    if (this.form.invalid) return;
    const val = this.form.getRawValue();
    this.dialogRef.close({ ...val, displayOrder: Number(val.displayOrder || 0) });
  }
}
