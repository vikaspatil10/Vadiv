import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { FormBuilder, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { ButtonModule } from 'primeng/button';
import { DynamicDialogConfig, DynamicDialogRef } from 'primeng/dynamicdialog';
import { InputGroupModule } from 'primeng/inputgroup';
import { InputGroupAddonModule } from 'primeng/inputgroupaddon';
import { InputTextModule } from 'primeng/inputtext';
import { SelectModule } from 'primeng/select';
import { TextareaModule } from 'primeng/textarea';
import { ToggleSwitchModule } from 'primeng/toggleswitch';

interface MenuCategoryOption {
  _id: string;
  name: string;
}

@Component({
  selector: 'app-menu-item-form',
  standalone: true,
  imports: [
    ReactiveFormsModule,
    ButtonModule,
    InputGroupModule,
    InputGroupAddonModule,
    InputTextModule,
    SelectModule,
    TextareaModule,
    ToggleSwitchModule,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './menuform.html',
  styleUrls: ['./menu-item-form.component.scss'],
})
export class MenuItemFormComponent {
  private readonly fb = inject(FormBuilder);
  readonly dialogRef = inject(DynamicDialogRef);
  readonly config = inject(DynamicDialogConfig);
  readonly data: { item?: any; categories: MenuCategoryOption[] } = this.config.data || { categories: [] };

  readonly foodTypeOptions = [
    { label: 'Vegetarian', value: 'veg' },
    { label: 'Non-vegetarian', value: 'non-veg' },
    { label: 'Vegan', value: 'vegan' },
  ];

  form: FormGroup;

  constructor() {
    const item = this.data?.item;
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
