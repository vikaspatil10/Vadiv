import { Component, OnInit, ChangeDetectionStrategy, ChangeDetectorRef } from '@angular/core';
import { CdkDragDrop, moveItemInArray } from '@angular/cdk/drag-drop';
import { MatDialog } from '@angular/material/dialog';
import { MatSnackBar } from '@angular/material/snack-bar';
import { MenuService } from '../menu.service';
import { AuthService } from '../../../core/services/auth.service';
import { CategoryFormComponent } from '../category-form/category-form.component';
import { ConfirmDialogComponent } from '../../../shared/components/confirm-dialog/confirm-dialog.component';

@Component({
  selector: 'app-category-list',
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './category-list.component.html',
  styleUrls: ['./category-list.component.scss'],
})
export class CategoryListComponent implements OnInit {
  categories: any[] = [];
  isAdmin = false;

  constructor(
    private menuService: MenuService,
    private authService: AuthService,
    private dialog: MatDialog,
    private snack: MatSnackBar,
    private cdr: ChangeDetectorRef,
  ) {}

  ngOnInit(): void {
    const role = this.authService.getCurrentUser()?.role;
    this.isAdmin = role === 'admin' || role === 'super_admin' || role === 'counter_staff';
    this.load();
  }

  load(): void {
    this.menuService.getCategories().subscribe(res => {
      this.categories = (res.data as any) || [];
      this.cdr.markForCheck();
    });
  }

  openForm(category?: any): void {
    if (!this.isAdmin) return;
    const ref = this.dialog.open(CategoryFormComponent, {
      width: '440px',
      maxWidth: 'calc(100vw - 32px)',
      data: { category },
    });
    ref.afterClosed().subscribe(val => {
      if (!val) return;
      const req = category
        ? this.menuService.updateCategory(category._id, val)
        : this.menuService.createCategory(val);
      req.subscribe({
        next: () => {
          this.snack.open(category ? 'Category updated' : 'Category added', 'OK', { duration: 2500 });
          this.load();
        },
        error: err => this.snack.open(err.userMessage || 'Failed to save category', 'OK', { duration: 3500 }),
      });
    });
  }

  remove(category: any): void {
    if (!this.isAdmin) return;
    const ref = this.dialog.open(ConfirmDialogComponent, {
      data: { title: 'Delete Category', message: `Delete category "${category.name}"?`, confirmLabel: 'Delete' },
    });
    ref.afterClosed().subscribe(ok => {
      if (!ok) return;
      this.menuService.deleteCategory(category._id).subscribe(() => {
        this.snack.open('Category deleted', 'OK', { duration: 2500 });
        this.load();
      });
    });
  }

  drop(event: CdkDragDrop<any[]>): void {
    if (!this.isAdmin) return;
    moveItemInArray(this.categories, event.previousIndex, event.currentIndex);
    this.categories.forEach((cat, i) => {
      this.menuService.updateCategory(cat._id, { displayOrder: i }).subscribe();
    });
  }
}
