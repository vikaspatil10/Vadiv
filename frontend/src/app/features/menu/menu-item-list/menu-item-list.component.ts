import { Component, OnInit, OnDestroy, ChangeDetectionStrategy, ChangeDetectorRef } from '@angular/core';
import { FormControl } from '@angular/forms';
import { debounceTime, distinctUntilChanged, of, Subject, Subscription, switchMap, catchError } from 'rxjs';
import { MatDialog } from '@angular/material/dialog';
import { MatSnackBar } from '@angular/material/snack-bar';
import { MenuService, matchesMenuSearch } from '../menu.service';
import { SocketService } from '../../../core/services/socket.service';
import { AuthService } from '../../../core/services/auth.service';
import { ConfirmDialogComponent } from '../../../shared/components/confirm-dialog/confirm-dialog.component';
import { MenuItemFormComponent } from '../menu-item-form/menu-item-form.component';
import { CategoryFormComponent } from '../category-form/category-form.component';

@Component({
  selector: 'app-menu-item-list',
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './menulist.html',
})
export class MenuItemListComponent implements OnInit, OnDestroy {
  items: any[] = [];
  private allItems: any[] = [];
  private useServerSearch = false;
  private serverSearch$ = new Subject<void>();
  categories: any[] = [];
  loading = true;
  busyItemId: string | null = null;
  isAdmin = false;
  cols = ['name', 'price', 'foodType', 'available'];
  searchCtrl = new FormControl('');
  foodTypeCtrl = new FormControl('');
  private subs: Subscription[] = [];

  constructor(
    private menuService: MenuService,
    private socketService: SocketService,
    private authService: AuthService,
    private dialog: MatDialog,
    private snack: MatSnackBar,
    private cdr: ChangeDetectorRef,
  ) {}

  ngOnInit(): void {
    const role = this.authService.getCurrentUser()?.role;
    this.isAdmin = role === 'admin' || role === 'super_admin' || role === 'counter_staff';
    if (this.isAdmin) this.cols = [...this.cols, 'actions'];
    this.subs.push(
      this.authService.activeBranchId$.pipe(
        distinctUntilChanged(),
      ).subscribe(branchId => {
        if (!branchId) {
          this.allItems = [];
          this.items = [];
          this.loading = false;
          this.cdr.markForCheck();
          return;
        }
        this.loadCategories();
        this.load();
      }),
      this.searchCtrl.valueChanges.pipe(debounceTime(150), distinctUntilChanged()).subscribe(() => this.onFilterChange()),
      this.foodTypeCtrl.valueChanges.subscribe(() => this.onFilterChange()),
      this.serverSearch$.pipe(
        switchMap(() => {
          this.loading = true;
          this.cdr.markForCheck();
          const params: Record<string, string> = { pageSize: '500' };
          const search = (this.searchCtrl.value || '').trim();
          const foodType = this.foodTypeCtrl.value || '';
          if (search) params['search'] = search;
          if (foodType) params['foodType'] = foodType;
          return this.menuService.getItems(params).pipe(catchError(() => of(null)));
        }),
      ).subscribe(res => {
        this.loading = false;
        if (res) {
          this.items = (res.data as any[]) || [];
        }
        this.cdr.markForCheck();
      }),
      this.socketService.onMenuItemAvailabilityChanged().subscribe(({ itemId, available }) => {
        const allMatch = this.allItems.find(i => i._id === itemId);
        if (allMatch) allMatch.available = available;
        const item = this.items.find(i => i._id === itemId);
        if (item) { item.available = available; this.cdr.markForCheck(); }
      }),
    );
  }

  loadCategories(): void {
    this.menuService.getCategories().subscribe(res => {
      this.categories = (res.data as any[]) || [];
      this.cdr.markForCheck();
    });
  }

  load(): void {
    this.loading = true;
    this.cdr.markForCheck();
    this.menuService.getItems({ pageSize: '500' }).subscribe({
      next: res => {
        const raw = (res.data as any[]) || [];
        const total = (res as any).pagination?.total ?? raw.length;
        this.allItems = raw;
        this.useServerSearch = total > raw.length;
        if (this.useServerSearch && ((this.searchCtrl.value || '').trim() || this.foodTypeCtrl.value)) {
          this.serverSearch$.next();
          return;
        }
        this.applyLocalFilter();
        this.loading = false;
        this.cdr.markForCheck();
      },
      error: () => {
        this.loading = false;
        this.cdr.markForCheck();
      },
    });
  }

  private onFilterChange(): void {
    if (this.useServerSearch) {
      this.serverSearch$.next();
    } else {
      this.applyLocalFilter();
    }
  }

  private applyLocalFilter(): void {
    const foodType = this.foodTypeCtrl.value || '';
    const query = this.searchCtrl.value || '';
    this.items = this.allItems.filter(item =>
      (!foodType || item.foodType === foodType) && matchesMenuSearch(item, query)
    );
    this.cdr.markForCheck();
  }

  toggleAvail(item: any): void {
    this.busyItemId = item._id;
    this.cdr.markForCheck();
    this.menuService.toggleAvailability(item._id).subscribe({
      next: () => {
        this.busyItemId = null;
        this.load();
      },
      error: (error) => {
        this.busyItemId = null;
        this.snack.open(error.userMessage || error.error?.message || 'Could not update availability', 'Dismiss', { duration: 3500 });
        this.cdr.markForCheck();
      },
    });
  }

  openCategoryForm(): void {
    if (!this.isAdmin) return;
    const ref = this.dialog.open(CategoryFormComponent, {
      width: '440px',
      maxWidth: 'calc(100vw - 32px)',
      data: {},
    });
    ref.afterClosed().subscribe(value => {
      if (!value) return;
      this.menuService.createCategory(value).subscribe({
        next: () => {
          this.snack.open('Category added', 'OK', { duration: 2500 });
          this.loadCategories();
        },
        error: (error) => this.snack.open(error.userMessage || error.error?.message || 'Could not add category', 'Dismiss', { duration: 4000 }),
      });
    });
  }

  openForm(item?: any): void {
    if (!this.isAdmin) return;
    if (!this.categories.length) {
      this.snack.open('Create a menu category first, then add items.', 'Add Category', { duration: 4000 })
        .onAction().subscribe(() => this.openCategoryForm());
      return;
    }
    const ref = this.dialog.open(MenuItemFormComponent, {
      width: '520px',
      maxWidth: 'calc(100vw - 32px)',
      data: { item, categories: this.categories },
    });
    ref.afterClosed().subscribe(value => {
      if (!value) return;
      const request = item
        ? this.menuService.updateItem(item._id, value)
        : this.menuService.createItem(value);
      request.subscribe({
        next: () => {
          this.snack.open(item ? 'Menu item updated' : 'Menu item added', 'OK', { duration: 2500 });
          this.load();
        },
        error: (error) => this.snack.open(error.userMessage || error.error?.message || 'Could not save menu item', 'Dismiss', { duration: 4000 }),
      });
    });
  }

  remove(item: any): void {
    if (!this.isAdmin) return;
    const ref = this.dialog.open(ConfirmDialogComponent, {
      data: {
        title: 'Remove menu item',
        message: `Remove ${item.name} from the menu?`,
        confirmLabel: 'Remove',
      },
    });
    ref.afterClosed().subscribe(confirmed => {
      if (!confirmed) return;
      this.busyItemId = item._id;
      this.cdr.markForCheck();
      this.menuService.deleteItem(item._id).subscribe({
        next: () => {
          this.busyItemId = null;
          this.snack.open('Menu item removed', 'OK', { duration: 2500 });
          this.load();
        },
        error: (error) => {
          this.busyItemId = null;
          this.snack.open(error.userMessage || error.error?.message || 'Could not remove menu item', 'Dismiss', { duration: 4000 });
          this.cdr.markForCheck();
        },
      });
    });
  }

  ngOnDestroy(): void { this.subs.forEach(s => s.unsubscribe()); }
}
