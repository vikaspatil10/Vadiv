import { Component, OnInit, OnDestroy, ChangeDetectionStrategy, ChangeDetectorRef } from '@angular/core';
import { FormControl } from '@angular/forms';
import { debounceTime, distinctUntilChanged, Subscription } from 'rxjs';
import { MatDialog } from '@angular/material/dialog';
import { MatSnackBar } from '@angular/material/snack-bar';
import { MenuService } from '../menu.service';
import { SocketService } from '../../../core/services/socket.service';
import { AuthService } from '../../../core/services/auth.service';
import { ConfirmDialogComponent } from '../../../shared/components/confirm-dialog/confirm-dialog.component';
import { MenuItemFormComponent } from '../menu-item-form/menu-item-form.component';

@Component({
  selector: 'app-menu-item-list',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div style="padding:24px">
      <div style="display:flex;gap:12px;margin-bottom:16px;flex-wrap:wrap;align-items:center">
        <h2 style="margin:0">Menu Items</h2>
        <span class="spacer"></span>
        <button *ngIf="isAdmin" mat-raised-button color="primary" (click)="openForm()" [disabled]="!categories.length">
          <mat-icon>add</mat-icon> Add item
        </button>
        <mat-form-field appearance="outline" style="width:220px">
          <mat-label>Search</mat-label>
          <input matInput [formControl]="searchCtrl">
          <mat-icon matSuffix>search</mat-icon>
        </mat-form-field>
        <mat-form-field appearance="outline" style="width:140px">
          <mat-label>Food Type</mat-label>
          <mat-select [formControl]="foodTypeCtrl">
            <mat-option value="">All</mat-option>
            <mat-option value="veg">Veg</mat-option>
            <mat-option value="non-veg">Non-Veg</mat-option>
            <mat-option value="vegan">Vegan</mat-option>
          </mat-select>
        </mat-form-field>
      </div>
      <mat-table [dataSource]="items">
        <ng-container matColumnDef="name">
          <mat-header-cell *matHeaderCellDef>Name</mat-header-cell>
          <mat-cell *matCellDef="let row">{{ row.name }}</mat-cell>
        </ng-container>
        <ng-container matColumnDef="price">
          <mat-header-cell *matHeaderCellDef>Price</mat-header-cell>
          <mat-cell *matCellDef="let row">₹{{ row.price }}</mat-cell>
        </ng-container>
        <ng-container matColumnDef="foodType">
          <mat-header-cell *matHeaderCellDef>Type</mat-header-cell>
          <mat-cell *matCellDef="let row"><app-status-badge [status]="row.foodType"></app-status-badge></mat-cell>
        </ng-container>
        <ng-container matColumnDef="available">
          <mat-header-cell *matHeaderCellDef>Available</mat-header-cell>
          <mat-cell *matCellDef="let row">
            <mat-slide-toggle *ngIf="isAdmin; else availabilityLabel" [checked]="row.available" (change)="toggleAvail(row)"></mat-slide-toggle>
            <ng-template #availabilityLabel><app-status-badge [status]="row.available ? 'available' : 'unavailable'"></app-status-badge></ng-template>
          </mat-cell>
        </ng-container>
        <ng-container matColumnDef="actions">
          <mat-header-cell *matHeaderCellDef>Actions</mat-header-cell>
          <mat-cell *matCellDef="let row">
            <button mat-icon-button (click)="openForm(row)" matTooltip="Edit menu item" aria-label="Edit menu item">
              <mat-icon>edit</mat-icon>
            </button>
            <button mat-icon-button color="warn" (click)="remove(row)" matTooltip="Remove menu item" aria-label="Remove menu item">
              <mat-icon>delete</mat-icon>
            </button>
          </mat-cell>
        </ng-container>
        <mat-header-row *matHeaderRowDef="cols"></mat-header-row>
        <mat-row *matRowDef="let row; columns: cols"></mat-row>
      </mat-table>
    </div>
  `,
})
export class MenuItemListComponent implements OnInit, OnDestroy {
  items: any[] = [];
  categories: any[] = [];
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
    this.isAdmin = this.authService.getCurrentUser()?.role === 'admin';
    if (this.isAdmin) this.cols = [...this.cols, 'actions'];
    this.menuService.getCategories().subscribe(res => {
      this.categories = (res.data as any[]) || [];
      this.cdr.markForCheck();
    });
    this.load();
    this.subs.push(
      this.searchCtrl.valueChanges.pipe(debounceTime(300), distinctUntilChanged()).subscribe(() => this.load()),
      this.foodTypeCtrl.valueChanges.subscribe(() => this.load()),
      this.socketService.onMenuItemAvailabilityChanged().subscribe(({ itemId, available }) => {
        const item = this.items.find(i => i._id === itemId);
        if (item) { item.available = available; this.cdr.markForCheck(); }
      }),
    );
  }

  load(): void {
    const params: Record<string, string> = {};
    if (this.searchCtrl.value) params['search'] = this.searchCtrl.value;
    if (this.foodTypeCtrl.value) params['foodType'] = this.foodTypeCtrl.value;
    this.menuService.getItems(params).subscribe(res => {
      this.items = (res.data as any) || [];
      this.cdr.markForCheck();
    });
  }

  toggleAvail(item: any): void {
    this.menuService.toggleAvailability(item._id).subscribe({
      next: () => this.load(),
      error: (error) => this.snack.open(error.error?.message || 'Could not update availability', 'Dismiss', { duration: 3500 }),
    });
  }

  openForm(item?: any): void {
    if (!this.isAdmin || !this.categories.length) return;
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
        error: (error) => this.snack.open(error.error?.message || 'Could not save menu item', 'Dismiss', { duration: 4000 }),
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
      this.menuService.deleteItem(item._id).subscribe({
        next: () => {
          this.snack.open('Menu item removed', 'OK', { duration: 2500 });
          this.load();
        },
        error: (error) => this.snack.open(error.error?.message || 'Could not remove menu item', 'Dismiss', { duration: 4000 }),
      });
    });
  }

  ngOnDestroy(): void { this.subs.forEach(s => s.unsubscribe()); }
}
