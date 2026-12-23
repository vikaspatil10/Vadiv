import { Component, OnInit, ChangeDetectionStrategy, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { CdkDragDrop, DragDropModule, moveItemInArray } from '@angular/cdk/drag-drop';
import { forkJoin } from 'rxjs';
import { ButtonModule } from 'primeng/button';
import { CardModule } from 'primeng/card';
import { DialogService } from 'primeng/dynamicdialog';
import { TooltipModule } from 'primeng/tooltip';
import { MenuService } from '../menu.service';
import { AuthService } from '../../../core/services/auth.service';
import { ToastService } from '../../../core/services/toast.service';
import { CategoryFormComponent } from '../category-form/category-form.component';
import { ConfirmDialogComponent } from '../../../shared/components/confirm-dialog/confirm-dialog.component';
import { LoadingSpinnerComponent } from '../../../shared/components/loading-spinner/loading-spinner.component';
import { StatusBadgeComponent } from '../../../shared/components/status-badge/status-badge.component';

@Component({
  selector: 'app-category-list',
  standalone: true,
  imports: [
    RouterLink,
    DragDropModule,
    ButtonModule,
    CardModule,
    TooltipModule,
    LoadingSpinnerComponent,
    StatusBadgeComponent,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './category-list.component.html',
  styleUrls: ['./category-list.component.scss'],
})
export class CategoryListComponent implements OnInit {
  private readonly menuService = inject(MenuService);
  private readonly authService = inject(AuthService);
  private readonly dialog = inject(DialogService);
  private readonly toast = inject(ToastService);

  readonly categories = signal<any[]>([]);
  readonly loading = signal(true);
  readonly busyCategoryId = signal<string | null>(null);
  isAdmin = false;

  ngOnInit(): void {
    const role = this.authService.getCurrentUser()?.role;
    this.isAdmin = role === 'admin' || role === 'super_admin' || role === 'counter_staff';
    this.load();
  }

  load(): void {
    this.loading.set(true);
    this.menuService.getCategories().subscribe({
      next: res => {
        this.categories.set((res.data as any) || []);
        this.loading.set(false);
      },
      error: () => this.loading.set(false),
    });
  }

  openForm(category?: any): void {
    if (!this.isAdmin) return;
    const ref = this.dialog.open(CategoryFormComponent, {
      header: category ? 'Edit Category' : 'Add Category',
      width: '440px',
      modal: true,
      dismissableMask: true,
      data: { category },
    });
    ref?.onClose.subscribe(val => {
      if (!val) return;
      const req = category
        ? this.menuService.updateCategory(category._id, val)
        : this.menuService.createCategory(val);
      req.subscribe({
        next: () => {
          this.toast.success(category ? 'Category updated' : 'Category added');
          this.load();
        },
        error: err => this.toast.error(err.userMessage || 'Failed to save category'),
      });
    });
  }

  remove(category: any): void {
    if (!this.isAdmin) return;
    const ref = this.dialog.open(ConfirmDialogComponent, {
      header: 'Delete Category',
      width: '380px',
      modal: true,
      data: { title: 'Delete Category', message: `Delete category "${category.name}"?`, confirmLabel: 'Delete' },
    });
    ref?.onClose.subscribe(ok => {
      if (!ok) return;
      this.busyCategoryId.set(category._id);
      this.menuService.deleteCategory(category._id).subscribe({
        next: () => {
          this.busyCategoryId.set(null);
          this.toast.success('Category deleted');
          this.load();
        },
        error: () => this.busyCategoryId.set(null),
      });
    });
  }

  drop(event: CdkDragDrop<any[]>): void {
    if (!this.isAdmin) return;
    const previous = this.categories();
    const updated = [...previous];
    moveItemInArray(updated, event.previousIndex, event.currentIndex);
    this.categories.set(updated);
    const updates = updated.map((cat, i) =>
      this.menuService.updateCategory(cat._id, { displayOrder: i })
    );
    if (updates.length === 0) return;
    forkJoin(updates).subscribe({
      error: err => {
        this.categories.set(previous);
        this.toast.error(err?.userMessage || 'Failed to reorder categories');
        this.load();
      },
    });
  }
}
