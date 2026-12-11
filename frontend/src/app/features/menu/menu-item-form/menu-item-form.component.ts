import { ChangeDetectionStrategy, Component, Inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormBuilder, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MAT_DIALOG_DATA, MatDialogRef } from '@angular/material/dialog';
import { MatDialogModule } from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatSelectModule } from '@angular/material/select';
import { MatSlideToggleModule } from '@angular/material/slide-toggle';

interface MenuCategoryOption {
  _id: string;
  name: string;
}

@Component({
  selector: 'app-menu-item-form',
  standalone: true,
  imports: [
    CommonModule,
    MatDialogModule,
    MatButtonModule,
    MatFormFieldModule,
    MatInputModule,
    MatSelectModule,
    MatSlideToggleModule,
    ReactiveFormsModule,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './menuform.html',
  styles: [`
    .fields { display: flex; flex-direction: column; gap: 4px; padding-top: 8px; min-width: min(440px, calc(100vw - 80px)); }
    .pair { display: grid; grid-template-columns: 1fr 1fr; gap: 12px; }
    @media (max-width: 480px) { .fields { min-width: 0; } .pair { gap: 8px; } }
  `],
})
export class MenuItemFormComponent {
  form: FormGroup;

  constructor(
    private fb: FormBuilder,
    public dialogRef: MatDialogRef<MenuItemFormComponent>,
    @Inject(MAT_DIALOG_DATA) public data: { item?: any; categories: MenuCategoryOption[] },
  ) {
    const item = data.item;
    this.form = this.fb.group({
      name: [item?.name || '', [Validators.required, Validators.maxLength(200)]],
      categoryId: [item?.categoryId?._id || item?.categoryId || '', Validators.required],
      description: [item?.description || '', Validators.maxLength(1000)],
      price: [item?.price ?? 0, [Validators.required, Validators.min(0)]],
      gstPercent: [item?.gstRate != null ? item.gstRate * 100 : 0, [Validators.required, Validators.min(0), Validators.max(100)]],
      foodType: [item?.foodType || 'veg', Validators.required],
      available: [item?.available ?? true],
    });
  }

  save(): void {
    if (this.form.invalid) return;
    const { gstPercent, ...item } = this.form.getRawValue();
    this.dialogRef.close({ ...item, gstRate: Number(gstPercent) / 100, price: Number(item.price) });
  }
}
