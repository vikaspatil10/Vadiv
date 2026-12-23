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

  readonly gstTypeOptions = [
    { label: 'Excluding GST (added on top)', value: 'exclusive' },
    { label: 'Including GST (included in price)', value: 'inclusive' },
    { label: 'No GST (0%)', value: 'none' },
  ];

  form: FormGroup;

  constructor() {
    const item = this.data?.item;
    const initialGstType: 'exclusive' | 'inclusive' | 'none' =
      item?.gstType || ((item?.gstRate ?? 0) === 0 ? 'none' : 'inclusive');
    const initialGstPercent = initialGstType === 'none'
      ? 0
      : (item?.gstRate != null ? item.gstRate * 100 : 5);

    this.form = this.fb.group({
      name: [item?.name || '', [Validators.required, Validators.maxLength(200)]],
      categoryId: [item?.categoryId?._id || item?.categoryId || '', Validators.required],
      description: [item?.description || '', Validators.maxLength(1000)],
      price: [item?.price ?? 0, [Validators.required, Validators.min(0)]],
      parcelCharge: [item?.parcelCharge ?? 0, [Validators.min(0)]],
      gstType: [initialGstType, Validators.required],
      gstPercent: [{ value: initialGstPercent, disabled: initialGstType === 'none' }, [Validators.required, Validators.min(0), Validators.max(100)]],
      foodType: [item?.foodType || 'veg', Validators.required],
      available: [item?.available ?? true],
    });
  }

  onGstTypeChange(type: string): void {
    const pctCtrl = this.form.get('gstPercent');
    if (type === 'none') {
      pctCtrl?.setValue(0);
      pctCtrl?.disable();
    } else {
      pctCtrl?.enable();
      if ((Number(pctCtrl?.value) || 0) === 0) {
        pctCtrl?.setValue(5);
      }
    }
  }

  get pricePreview(): string {
    const raw = this.form.getRawValue();
    const price = Number(raw.price) || 0;
    const type = raw.gstType || 'exclusive';
    const rate = type === 'none' ? 0 : (Number(raw.gstPercent) || 0) / 100;
    if (price <= 0) return '';
    if (type === 'none' || rate === 0) {
      return `Customer pays ₹${price.toFixed(2)} (No GST)`;
    }
    if (type === 'inclusive') {
      const base = price / (1 + rate);
      const gst = price - base;
      return `Customer pays ₹${price.toFixed(2)} (Base ₹${base.toFixed(2)} + GST ₹${gst.toFixed(2)} incl.)`;
    }
    const gst = price * rate;
    return `Customer pays ₹${(price + gst).toFixed(2)} (Base ₹${price.toFixed(2)} + GST ₹${gst.toFixed(2)})`;
  }

  save(): void {
    if (this.form.invalid) return;
    const { gstPercent, gstType, ...item } = this.form.getRawValue();
    const resolvedType = gstType || 'exclusive';
    const gstRate = resolvedType === 'none' ? 0 : Number(gstPercent) / 100;
    this.dialogRef.close({
      ...item,
      gstType: resolvedType,
      gstRate,
      price: Number(item.price),
      parcelCharge: Math.max(0, Number(item.parcelCharge) || 0),
    });
  }
}
