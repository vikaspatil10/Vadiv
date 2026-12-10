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
  template: `
    <h2 mat-dialog-title>{{ data.item ? 'Edit menu item' : 'Add menu item' }}</h2>
    <mat-dialog-content>
      <form [formGroup]="form" class="fields" (ngSubmit)="save()">
        <mat-form-field appearance="outline">
          <mat-label>Item name</mat-label>
          <input matInput formControlName="name" maxlength="200" autocomplete="off">
        </mat-form-field>
        <mat-form-field appearance="outline">
          <mat-label>Category</mat-label>
          <mat-select formControlName="categoryId">
            <mat-option *ngFor="let category of data.categories" [value]="category._id">{{ category.name }}</mat-option>
          </mat-select>
        </mat-form-field>
        <mat-form-field appearance="outline">
          <mat-label>Description</mat-label>
          <textarea matInput formControlName="description" rows="2" maxlength="1000"></textarea>
        </mat-form-field>
        <div class="pair">
          <mat-form-field appearance="outline">
            <mat-label>Price</mat-label>
            <input matInput type="number" formControlName="price" min="0" step="0.01">
            <span matPrefix>₹&nbsp;</span>
          </mat-form-field>
          <mat-form-field appearance="outline">
            <mat-label>GST</mat-label>
            <input matInput type="number" formControlName="gstPercent" min="0" max="100" step="0.01">
            <span matSuffix>%</span>
          </mat-form-field>
        </div>
        <mat-form-field appearance="outline">
          <mat-label>Food type</mat-label>
          <mat-select formControlName="foodType">
            <mat-option value="veg">Vegetarian</mat-option>
            <mat-option value="non-veg">Non-vegetarian</mat-option>
            <mat-option value="vegan">Vegan</mat-option>
          </mat-select>
        </mat-form-field>
        <mat-slide-toggle formControlName="available">Available to order</mat-slide-toggle>
      </form>
    </mat-dialog-content>
    <mat-dialog-actions align="end">
      <button mat-button type="button" (click)="dialogRef.close()">Cancel</button>
      <button mat-raised-button color="primary" type="button" [disabled]="form.invalid" (click)="save()">
        {{ data.item ? 'Save changes' : 'Add item' }}
      </button>
    </mat-dialog-actions>
  `,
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
