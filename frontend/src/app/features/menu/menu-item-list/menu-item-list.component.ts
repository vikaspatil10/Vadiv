import { Component, OnInit, ChangeDetectionStrategy, DestroyRef, inject, signal } from '@angular/core';
import { FormControl, FormsModule, ReactiveFormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { catchError, debounceTime, distinctUntilChanged, of, Subject, switchMap } from 'rxjs';
import { ButtonModule } from 'primeng/button';
import { CardModule } from 'primeng/card';
import { DialogService } from 'primeng/dynamicdialog';
import { IconFieldModule } from 'primeng/iconfield';
import { InputIconModule } from 'primeng/inputicon';
import { InputTextModule } from 'primeng/inputtext';
import { SelectModule } from 'primeng/select';
import { TableModule } from 'primeng/table';
import { ToggleSwitchModule } from 'primeng/toggleswitch';
import { TooltipModule } from 'primeng/tooltip';
import { MenuService, matchesMenuSearch } from '../menu.service';
import { SocketService } from '../../../core/services/socket.service';
import { AuthService } from '../../../core/services/auth.service';
import { ToastService } from '../../../core/services/toast.service';
import { ConfirmDialogComponent } from '../../../shared/components/confirm-dialog/confirm-dialog.component';
import { MenuItemFormComponent } from '../menu-item-form/menu-item-form.component';
import { CategoryFormComponent } from '../category-form/category-form.component';
import { LoadingSpinnerComponent } from '../../../shared/components/loading-spinner/loading-spinner.component';
import { StatusBadgeComponent } from '../../../shared/components/status-badge/status-badge.component';

@Component({
  selector: 'app-menu-item-list',
  standalone: true,
  imports: [
    RouterLink,
    FormsModule,
    ReactiveFormsModule,
    ButtonModule,
    CardModule,
    IconFieldModule,
    InputIconModule,
    InputTextModule,
    SelectModule,
    TableModule,
    ToggleSwitchModule,
    TooltipModule,
    LoadingSpinnerComponent,
    StatusBadgeComponent,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './menulist.html',
  styleUrls: ['./menu-item-list.component.scss'],
})
export class MenuItemListComponent implements OnInit {
  private readonly menuService = inject(MenuService);
  private readonly socketService = inject(SocketService);
  private readonly authService = inject(AuthService);
  private readonly dialog = inject(DialogService);
  private readonly toast = inject(ToastService);
  private readonly destroyRef = inject(DestroyRef);

  readonly items = signal<any[]>([]);
  readonly categories = signal<any[]>([]);
  readonly loading = signal(true);
  readonly busyItemId = signal<string | null>(null);
  private allItems: any[] = [];
  private useServerSearch = false;
  private readonly serverSearch$ = new Subject<void>();

  isAdmin = false;
  readonly searchCtrl = new FormControl('');
  readonly foodTypeCtrl = new FormControl('');
  readonly foodTypeOptions = [
    { label: 'All Types', value: '' },
    { label: 'Veg', value: 'veg' },
    { label: 'Non-Veg', value: 'non-veg' },
    { label: 'Vegan', value: 'vegan' },
  ];

  ngOnInit(): void {
    const role = this.authService.getCurrentUser()?.role;
    this.isAdmin = role === 'admin' || role === 'super_admin' || role === 'counter_staff';

    this.authService.activeBranchId$.pipe(
      distinctUntilChanged(),
      takeUntilDestroyed(this.destroyRef),
    ).subscribe(branchId => {
      if (!branchId) {
        this.allItems = [];
        this.items.set([]);
        this.loading.set(false);
        return;
      }
      this.loadCategories();
      this.load();
    });

    this.searchCtrl.valueChanges.pipe(
      debounceTime(150),
      distinctUntilChanged(),
      takeUntilDestroyed(this.destroyRef),
    ).subscribe(() => this.onFilterChange());

    this.foodTypeCtrl.valueChanges.pipe(takeUntilDestroyed(this.destroyRef)).subscribe(() => this.onFilterChange());

    this.serverSearch$.pipe(
      switchMap(() => {
        this.loading.set(true);
        const params: Record<string, string> = { pageSize: '500' };
        const search = (this.searchCtrl.value || '').trim();
        const foodType = this.foodTypeCtrl.value || '';
        if (search) params['search'] = search;
        if (foodType) params['foodType'] = foodType;
        return this.menuService.getItems(params).pipe(catchError(() => of(null)));
      }),
      takeUntilDestroyed(this.destroyRef),
    ).subscribe(res => {
      this.loading.set(false);
      if (res) {
        this.items.set((res.data as any[]) || []);
      }
    });

    this.socketService.onMenuItemAvailabilityChanged().pipe(takeUntilDestroyed(this.destroyRef)).subscribe(({ itemId, available }) => {
      this.allItems = this.allItems.map(i => i._id === itemId ? { ...i, available } : i);
      this.items.update(list => list.map(i => i._id === itemId ? { ...i, available } : i));
    });
  }

  loadCategories(): void {
    this.menuService.getCategories().subscribe(res => {
      this.categories.set((res.data as any[]) || []);
    });
  }

  load(): void {
    this.loading.set(true);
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
        this.loading.set(false);
      },
      error: () => this.loading.set(false),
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
    this.items.set(
      this.allItems.filter(item => (!foodType || item.foodType === foodType) && matchesMenuSearch(item, query)),
    );
  }

  toggleAvail(item: any): void {
    this.busyItemId.set(item._id);
    this.menuService.toggleAvailability(item._id).subscribe({
      next: () => {
        this.busyItemId.set(null);
        this.load();
      },
      error: (error) => {
        this.busyItemId.set(null);
        this.toast.error(error.userMessage || error.error?.message || 'Could not update availability');
      },
    });
  }

  openCategoryForm(): void {
    if (!this.isAdmin) return;
    const ref = this.dialog.open(CategoryFormComponent, {
      header: 'Add Category',
      width: '440px',
      modal: true,
      dismissableMask: true,
      data: {},
    });
    ref?.onClose.subscribe(value => {
      if (!value) return;
      this.menuService.createCategory(value).subscribe({
        next: () => {
          this.toast.success('Category added');
          this.loadCategories();
        },
        error: (error) => this.toast.error(error.userMessage || error.error?.message || 'Could not add category'),
      });
    });
  }

  openForm(item?: any): void {
    if (!this.isAdmin) return;
    if (!this.categories().length) {
      this.toast.info('Create a menu category first, then add items.');
      this.openCategoryForm();
      return;
    }
    const ref = this.dialog.open(MenuItemFormComponent, {
      header: item ? 'Edit menu item' : 'Add menu item',
      width: '520px',
      modal: true,
      dismissableMask: true,
      data: { item, categories: this.categories() },
    });
    ref?.onClose.subscribe(value => {
      if (!value) return;
      const request = item
        ? this.menuService.updateItem(item._id, value)
        : this.menuService.createItem(value);
      request.subscribe({
        next: () => {
          this.toast.success(item ? 'Menu item updated' : 'Menu item added');
          this.load();
        },
        error: (error) => this.toast.error(error.userMessage || error.error?.message || 'Could not save menu item'),
      });
    });
  }

  remove(item: any): void {
    if (!this.isAdmin) return;
    const ref = this.dialog.open(ConfirmDialogComponent, {
      header: 'Remove menu item',
      width: '380px',
      modal: true,
      data: {
        title: 'Remove menu item',
        message: `Remove ${item.name} from the menu?`,
        confirmLabel: 'Remove',
      },
    });
    ref?.onClose.subscribe(confirmed => {
      if (!confirmed) return;
      this.busyItemId.set(item._id);
      this.menuService.deleteItem(item._id).subscribe({
        next: () => {
          this.busyItemId.set(null);
          this.toast.success('Menu item removed');
          this.load();
        },
        error: (error) => {
          this.busyItemId.set(null);
          this.toast.error(error.userMessage || error.error?.message || 'Could not remove menu item');
        },
      });
    });
  }
}
