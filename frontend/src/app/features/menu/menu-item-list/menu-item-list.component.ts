import { Component, OnInit, OnDestroy, ChangeDetectionStrategy, ChangeDetectorRef } from '@angular/core';
import { FormControl } from '@angular/forms';
import { debounceTime, distinctUntilChanged, Subscription } from 'rxjs';
import { MenuService } from '../menu.service';
import { SocketService } from '../../../core/services/socket.service';

@Component({
  selector: 'app-menu-item-list',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div style="padding:24px">
      <div style="display:flex;gap:12px;margin-bottom:16px;flex-wrap:wrap;align-items:center">
        <h2 style="margin:0">Menu Items</h2>
        <span class="spacer"></span>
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
            <mat-slide-toggle [checked]="row.available" (change)="toggleAvail(row)"></mat-slide-toggle>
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
  cols = ['name', 'price', 'foodType', 'available'];
  searchCtrl = new FormControl('');
  foodTypeCtrl = new FormControl('');
  private subs: Subscription[] = [];

  constructor(
    private menuService: MenuService,
    private socketService: SocketService,
    private cdr: ChangeDetectorRef,
  ) {}

  ngOnInit(): void {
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
    this.menuService.toggleAvailability(item._id).subscribe(() => this.load());
  }

  ngOnDestroy(): void { this.subs.forEach(s => s.unsubscribe()); }
}
