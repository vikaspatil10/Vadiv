import { Component, OnInit, OnDestroy, ChangeDetectionStrategy, ChangeDetectorRef } from '@angular/core';
import { MatSnackBar } from '@angular/material/snack-bar';
import { MatDialog } from '@angular/material/dialog';
import { Subscription, interval } from 'rxjs';
import { v4 as uuidv4 } from 'uuid';
import { OrderService } from '../order.service';
import { MenuService } from '../../menu/menu.service';
import { TableService } from '../../tables/table.service';
import { SocketService } from '../../../core/services/socket.service';
import { ConfirmDialogComponent } from '../../../shared/components/confirm-dialog/confirm-dialog.component';

interface CartItem {
  menuItemId: string;
  name: string;
  price: number;
  gstRate: number;
  foodType: string;
  quantity: number;
  specialInstructions: string;
  showNote?: boolean;
}

@Component({
  selector: 'app-order-entry',
  changeDetection: ChangeDetectionStrategy.OnPush,
  styles: [`
    /* ── Layout ── */
    .pos-root { display:flex; flex-direction:column; height:calc(100dvh - 64px); min-height:420px; background:#f0f2f5; overflow:hidden; }

    /* ── Table Grid ── */
    .table-bar { background:#fff; border-bottom:2px solid #e0e0e0; padding:10px 16px; display:flex; gap:10px; flex-wrap:wrap; align-items:center; }
    .table-chip { display:flex; flex-direction:column; align-items:center; justify-content:center; width:80px; height:72px; border-radius:8px; cursor:pointer; border:2px solid transparent; transition:all 0.15s; font-size:12px; font-weight:500; position:relative; }
    .table-chip.available { background:#e8f5e9; color:#2e7d32; border-color:#a5d6a7; }
    .table-chip.occupied  { background:#fff3e0; color:#e65100; border-color:#ffcc80; }
    .table-chip.billing   { background:#e3f2fd; color:#1565c0; border-color:#90caf9; }
    .table-chip.reserved  { background:#f3e5f5; color:#6a1b9a; border-color:#ce93d8; }
    .table-chip.selected  { border-color:#1a237e !important; box-shadow:0 0 0 3px rgba(26,35,126,0.2); }
    .table-chip .t-num    { font-size:15px; font-weight:700; }
    .table-chip .t-sec    { font-size:10px; opacity:0.7; }
    .table-chip .t-badge  { position:absolute; top:-6px; right:-6px; background:#f44336; color:#fff; border-radius:10px; font-size:9px; padding:1px 5px; }

    /* ── POS Body ── */
    .pos-body { display:grid; grid-template-columns:160px 1fr 320px; flex:1; overflow:hidden; }

    /* ── Category Sidebar ── */
    .cat-sidebar { background:#6a4101; overflow-y:auto; display:flex; flex-direction:column; }
    .cat-item { padding:12px 14px; color:rgba(255,255,255,0.65); cursor:pointer; font-size:13px; border-left:3px solid transparent; }
    .cat-item:hover { background:rgba(255,255,255,0.1); color:#fff; }
    .cat-item.active { background:rgba(255,255,255,0.15); color:#fff; border-left-color:#ffab40; font-weight:500; }
    .cat-count { font-size:10px; opacity:0.5; margin-left:4px; }

    /* ── Menu Grid ── */
    .menu-area { display:flex; flex-direction:column; overflow:hidden; }
    .menu-toolbar { padding:8px 12px; background:#fff; border-bottom:1px solid #e0e0e0; display:flex; gap:8px; align-items:center; flex-wrap:wrap; }
    .menu-grid { flex:1; overflow-y:auto; padding:10px; display:grid; grid-template-columns:repeat(auto-fill,minmax(140px,1fr)); gap:8px; align-content:start; }
    .item-card { background:#fff; border-radius:8px; padding:10px; cursor:pointer; border:2px solid transparent; transition:all 0.12s; box-shadow:0 1px 3px rgba(0,0,0,0.07); }
    .item-card:hover { border-color:#1a237e; transform:translateY(-1px); box-shadow:0 3px 8px rgba(26,35,126,0.12); }
    .item-card.unavailable { opacity:0.4; cursor:not-allowed; }
    .food-dot { width:9px; height:9px; border-radius:50%; display:inline-block; margin-right:3px; flex-shrink:0; }
    .veg { background:#4caf50; } .non-veg { background:#f44336; } .vegan { background:#8bc34a; }

    /* ── Cart ── */
    .cart-panel { background:#fff; display:flex; flex-direction:column; border-left:1px solid #e0e0e0; }
    .cart-header { padding:10px 14px; background:#6a4101; color:#fff; font-weight:500; font-size:14px; display:flex; justify-content:space-between; align-items:center; }
    .order-info { padding:8px 12px; background:#f9f9f9; border-bottom:1px solid #eee; font-size:12px; color:#555; }
    .cart-items { flex:1; overflow-y:auto; padding:6px; }
    .cart-row { display:flex; align-items:center; padding:7px 6px; border-radius:6px; margin-bottom:4px; background:#f9f9f9; gap:6px; }
    .qty-ctrl { display:flex; align-items:center; gap:4px; }
    .qty-btn { width:26px; height:26px; border-radius:50%; border:1px solid #ddd; background:#fff; cursor:pointer; font-size:15px; line-height:1; display:flex; align-items:center; justify-content:center; }
    .qty-btn:hover { background:#1a237e; color:#fff; border-color:#1a237e; }
    .cart-footer { padding:10px 12px; border-top:2px solid #f0f0f0; }
    .total-line { display:flex; justify-content:space-between; font-size:12px; color:#666; margin-bottom:3px; }
    .grand-line { display:flex; justify-content:space-between; font-size:17px; font-weight:700; color:#1a237e; margin:6px 0 10px; }

    /* ── No table selected ── */
    .no-table { flex:1; display:flex; flex-direction:column; align-items:center; justify-content:center; color:#bbb; }

    .mobile-cart-button { display:none; }
    @media (min-width:761px) and (max-width:1050px) {
      .pos-body { grid-template-columns:120px minmax(0,1fr) 280px; }
      .menu-grid { grid-template-columns:repeat(auto-fill,minmax(125px,1fr)); }
      .table-bar { padding:8px 10px; }
      .table-chip { width:68px; height:64px; }
    }
    @media (max-width:760px) {
      .pos-root { height:calc(100dvh - 56px); min-height:0; }
      .table-bar { flex-wrap:nowrap; overflow-x:auto; overflow-y:hidden; padding:8px; gap:8px; min-height:78px; }
      .table-bar > span:first-child { position:sticky; left:0; z-index:2; background:#fff; padding:8px 4px; }
      .table-bar > div { flex:0 0 auto; }
      .table-bar > div > div:last-child { flex-wrap:nowrap !important; }
      .table-chip { width:62px; height:58px; border-width:1px; }
      .table-chip .t-num { font-size:13px; }
      .table-chip .t-sec { font-size:9px; }
      .pos-body { display:flex; flex-direction:column; position:relative; min-height:0; }
      .menu-area, .cart-panel { position:relative; inset:auto; width:100%; min-width:0; min-height:0; flex:1 1 auto; }
      .mobile-hidden { display:none !important; }
      .cat-sidebar { flex-direction:row; overflow-x:auto; overflow-y:hidden; flex:0 0 42px; }
      .cat-sidebar > div:first-child { display:none; }
      .cat-item { flex:0 0 auto; padding:10px 12px; border-left:0; border-bottom:3px solid transparent; white-space:nowrap; }
      .cat-item.active { border-left-color:transparent; border-bottom-color:#ffab40; }
      .menu-area { flex-direction:column; }
      .menu-toolbar { gap:6px; padding:7px; }
      .menu-toolbar mat-form-field { width:min(42vw, 190px) !important; }
      .menu-toolbar button { min-width:42px; padding:0 8px; }
      .mobile-cart-button { display:inline-flex; margin-left:auto; }
      .menu-grid { grid-template-columns:repeat(2,minmax(0,1fr)); gap:7px; padding:8px; }
      .item-card { min-width:0; padding:9px; }
      .cart-panel { border-left:0; }
      .cart-row { gap:8px; padding:9px 6px; }
      .qty-btn { width:36px; height:36px; font-size:19px; }
      .cart-footer { padding:12px; padding-bottom:max(12px, env(safe-area-inset-bottom)); }
      .cart-header { min-height:48px; }
    }
  `],
  template: `
    <div class="pos-root">

      <!-- ── Table Bar ── -->
      <div class="table-bar">
        <span style="font-size:12px;font-weight:500;color:#666;margin-right:4px">TABLES</span>
        <div *ngFor="let section of tableSections">
          <div style="font-size:10px;color:#999;text-transform:uppercase;letter-spacing:1px;margin-bottom:4px">{{ section.name }}</div>
          <div style="display:flex;gap:8px;flex-wrap:wrap">
            <div *ngFor="let t of section.tables"
              class="table-chip {{ t.status }}"
              [class.selected]="selectedTable?._id === t._id"
              (click)="selectTable(t)">
              <span class="t-num">{{ t.tableNumber }}</span>
              <span class="t-sec">{{ t.capacity }}p</span>
              <span *ngIf="t.activeOrderCount > 0" class="t-badge">{{ t.activeOrderCount }}</span>
            </div>
          </div>
        </div>
        <button mat-icon-button (click)="loadTables()" matTooltip="Refresh tables" style="margin-left:auto">
          <mat-icon>refresh</mat-icon>
        </button>
      </div>

      <!-- ── POS Body ── -->
      <div class="pos-body">

        <!-- Category Sidebar -->
        <div class="cat-sidebar">
          <div style="padding:10px 14px;color:rgba(255,255,255,0.4);font-size:14px;text-transform:uppercase;letter-spacing:1px">Menu</div>
          <div class="cat-item" [class.active]="selectedCatId===''" (click)="selectCat('')">
            All Items <span class="cat-count">({{ allItems.length }})</span>
          </div>
          <div *ngFor="let cat of categories" class="cat-item"
            [class.active]="selectedCatId===cat._id" (click)="selectCat(cat._id)">
            {{ cat.name }} <span class="cat-count">({{ countByCat(cat._id) }})</span>
          </div>
        </div>

        <!-- Menu Grid -->
        <div class="menu-area" [class.mobile-hidden]="mobileView === 'cart'">
          <div class="menu-toolbar">
            <mat-form-field appearance="outline" style="width:200px;margin:0" subscriptSizing="dynamic">
              <mat-label>Search…</mat-label>
              <input matInput [(ngModel)]="searchQ" (ngModelChange)="applyFilter()">
              <mat-icon matSuffix style="font-size:18px">search</mat-icon>
            </mat-form-field>
            <button mat-stroked-button [color]="foodF==='' ? 'primary' : ''" (click)="setFoodF('')">All</button>
            <button mat-stroked-button [color]="foodF==='veg' ? 'primary' : ''" (click)="setFoodF('veg')">
              <span class="food-dot veg"></span>Veg
            </button>
            <button mat-stroked-button [color]="foodF==='non-veg' ? 'primary' : ''" (click)="setFoodF('non-veg')">
              <span class="food-dot non-veg"></span>Non-Veg
            </button>
            <span class="spacer"></span>
            <span style="font-size:12px;color:#999">{{ filteredItems.length }} items</span>
            <button *ngIf="selectedTable" class="mobile-cart-button" mat-raised-button color="primary" (click)="mobileView = 'cart'">
              <mat-icon>shopping_cart</mat-icon> Cart {{ cart.length ? '(' + cart.length + ')' : '' }}
            </button>
          </div>

          <div class="menu-grid">
            <div *ngFor="let item of filteredItems"
              class="item-card" [class.unavailable]="!item.available"
              (click)="addToCart(item)">
              <div style="display:flex;align-items:center;margin-bottom:5px">
                <span class="food-dot" [class.veg]="item.foodType==='veg'" [class.non-veg]="item.foodType==='non-veg'" [class.vegan]="item.foodType==='vegan'"></span>
                <span style="font-size:10px;color:#aaa;text-transform:capitalize">{{ item.foodType }}</span>
              </div>
              <div style="font-size:12px;font-weight:500;line-height:1.3;margin-bottom:5px;color:#212121">{{ item.name }}</div>
              <div style="font-size:14px;font-weight:700;color:#1a237e">₹{{ item.price }}</div>
            </div>
            <div *ngIf="filteredItems.length===0" style="grid-column:1/-1;text-align:center;padding:40px;color:#bbb">
              <mat-icon style="font-size:36px;width:36px;height:36px">search_off</mat-icon>
              <p>No items found</p>
            </div>
          </div>
        </div>

        <!-- Cart Panel -->
        <div class="cart-panel" [class.mobile-hidden]="mobileView === 'menu'">
          <!-- No table selected -->
          <div *ngIf="!selectedTable" class="no-table" style="flex:1;display:flex;flex-direction:column;align-items:center;justify-content:center;color:#bbb;padding:32px;text-align:center">
            <mat-icon style="font-size:56px;width:56px;height:56px;margin-bottom:12px">table_restaurant</mat-icon>
            <div style="font-size:14px;font-weight:500">Select a table above</div>
            <div style="font-size:12px;margin-top:4px">to start or continue an order</div>
          </div>

          <!-- Table selected -->
          <ng-container *ngIf="selectedTable">
            <div class="cart-header">
              <span>Table {{ selectedTable.tableNumber }}</span>
              <div style="display:flex;align-items:center;gap:4px">
                <span style="font-size:11px;opacity:0.8">{{ selectedTable.section }}</span>
                <button class="mobile-cart-button" mat-icon-button style="color:#fff" (click)="mobileView = 'menu'" aria-label="Back to menu">
                  <mat-icon>restaurant_menu</mat-icon>
                </button>
                <button mat-icon-button style="color:#fff;width:28px;height:28px" (click)="clearCart()" matTooltip="Clear">
                  <mat-icon style="font-size:18px">delete_sweep</mat-icon>
                </button>
              </div>
            </div>

            <!-- Active order info -->
            <div *ngIf="activeOrder" class="order-info">
              <mat-icon style="font-size:13px;vertical-align:middle;color:#e65100">receipt_long</mat-icon>
              <strong>{{ activeOrder.orderNumber }}</strong>
              <app-status-badge [status]="activeOrder.status" style="margin-left:6px"></app-status-badge>
              <span style="float:right;color:#1565c0;cursor:pointer;font-size:11px" (click)="viewOrder()">View ›</span>
            </div>

            <!-- Cart items -->
            <div class="cart-items">
              <div *ngIf="cart.length===0" style="text-align:center;padding:24px;color:#ccc">
                <mat-icon style="font-size:36px;width:36px;height:36px">add_shopping_cart</mat-icon>
                <p style="font-size:12px;margin-top:6px">Tap items to add</p>
              </div>

              <div *ngFor="let item of cart; let i=index" class="cart-row">
                <div style="flex:1;min-width:0">
                  <div style="font-size:12px;font-weight:500;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">{{ item.name }}</div>
                  <div style="font-size:11px;color:#888">₹{{ item.price }} × {{ item.quantity }}</div>
                  <input *ngIf="item.showNote" [(ngModel)]="item.specialInstructions"
                    placeholder="Note…"
                    style="width:100%;border:1px solid #e0e0e0;border-radius:3px;padding:3px 6px;font-size:11px;margin-top:3px;outline:none">
                </div>
                <div class="qty-ctrl">
                  <button class="qty-btn" (click)="dec(item,i)">−</button>
                  <span style="font-size:13px;font-weight:700;min-width:18px;text-align:center">{{ item.quantity }}</span>
                  <button class="qty-btn" (click)="inc(item)">+</button>
                </div>
                <button mat-icon-button style="width:24px;height:24px" (click)="item.showNote=!item.showNote">
                  <mat-icon style="font-size:14px;color:#bbb">edit_note</mat-icon>
                </button>
              </div>
            </div>

            <!-- Footer -->
            <div class="cart-footer">
              <div class="total-line"><span>Subtotal</span><span>₹{{ subtotal | number:'1.2-2' }}</span></div>
              <div class="total-line"><span>GST</span><span>₹{{ totalGst | number:'1.2-2' }}</span></div>
              <div class="grand-line"><span>Total</span><span>₹{{ grandTotal | number:'1.2-2' }}</span></div>
              <button mat-raised-button color="primary"
                style="width:100%;height:44px;font-size:14px;font-weight:500;letter-spacing:0.5px"
                [disabled]="cart.length===0 || placing"
                (click)="placeOrder()">
                <mat-icon>{{ activeOrder ? 'add_circle' : 'send' }}</mat-icon>
                {{ placing ? 'Sending…' : (activeOrder ? 'Add to Order' : 'Place Order') }}
              </button>
            </div>
          </ng-container>
        </div>
      </div>
    </div>
  `,
})
export class OrderEntryComponent implements OnInit, OnDestroy {
  // Data
  categories: any[] = [];
  allItems: any[] = [];
  filteredItems: any[] = [];
  allTables: any[] = [];
  tableSections: { name: string; tables: any[] }[] = [];

  // State
  selectedTable: any = null;
  activeOrder: any = null;
  cart: CartItem[] = [];
  selectedCatId = '';
  searchQ = '';
  foodF = '';
  placing = false;
  mobileView: 'menu' | 'cart' = 'menu';

  private subs: Subscription[] = [];

  constructor(
    private orderService: OrderService,
    private menuService: MenuService,
    private tableService: TableService,
    private socketService: SocketService,
    private snack: MatSnackBar,
    private dialog: MatDialog,
    private cdr: ChangeDetectorRef,
  ) {}

  ngOnInit(): void {
    this.loadTables();

    this.menuService.getCategories().subscribe(r => {
      this.categories = (r.data as any) || [];
      this.cdr.markForCheck();
    });

    this.menuService.getItems({ pageSize: '500' } as any).subscribe(r => {
      const raw = r.data as any;
      this.allItems = (Array.isArray(raw) ? raw : []).filter((i: any) => !i.isDeleted);
      this.applyFilter();
      this.cdr.markForCheck();
    });

    // Real-time table status updates via Socket.IO
    this.subs.push(
      this.socketService.onTableStatusChanged().subscribe(({ tableId, status }) => {
        const t = this.allTables.find(x => x._id === tableId);
        if (t) {
          t.status = status;
          if (status === 'available') t.activeOrderCount = 0;
          this.buildSections();
          this.cdr.markForCheck();
        }
      }),
      this.socketService.onBillingCompleted().subscribe(({ tableId }) => {
        const t = this.allTables.find(x => x._id === tableId);
        if (t) {
          t.status = 'available';
          t.activeOrderCount = 0;
          if (this.selectedTable?._id === tableId) {
            this.activeOrder = null;
          }
          this.buildSections();
          this.cdr.markForCheck();
        }
      }),
      this.socketService.onOrderStatusChanged().subscribe(({ orderId, status }) => {
        if (this.activeOrder?._id === orderId) {
          this.activeOrder = { ...this.activeOrder, status };
          this.cdr.markForCheck();
        }
      }),
      this.socketService.onOrderUpdated().subscribe(({ orderId, changes }) => {
        if (this.activeOrder?._id === orderId) {
          this.activeOrder = { ...this.activeOrder, ...(changes as any) };
          this.cdr.markForCheck();
        }
      }),
      this.socketService.onOrderCancelled().subscribe(({ orderId }) => {
        if (this.activeOrder?._id === orderId) {
          this.activeOrder = { ...this.activeOrder, status: 'cancelled' };
          this.cdr.markForCheck();
        }
      }),
      this.socketService.connected.subscribe(connected => {
        if (connected && this.selectedTable) this.refreshActiveOrder(this.selectedTable);
      }),
      // Polling fallback — refresh tables every 15s (covers when Socket.IO is unavailable)
      interval(15000).subscribe(() => this.loadTables()),
    );
  }

  loadTables(): void {
    this.tableService.getTables().subscribe(r => {
      this.allTables = ((r.data as any) || []).filter((t: any) => !t.isDeleted);
      // Build sections immediately so tables show even if orders call fails
      this.buildSections();
      this.cdr.markForCheck();

      // Try to load active order counts (may fail for waiters — that's OK)
      this.orderService.getOrders({ pageSize: '200' } as any).subscribe({
        next: or => {
          const orders: any[] = (or.data as any) || [];
          this.allTables.forEach(t => {
            t.activeOrderCount = orders.filter((o: any) =>
              (o.tableId?._id || o.tableId) === t._id &&
              ['pending','accepted','preparing','ready','served'].includes(o.status)
            ).length;
          });
          this.buildSections();
          this.cdr.markForCheck();
        },
        error: () => {
          // Waiter doesn't have orders:read — tables still show, just no count badges
          this.cdr.markForCheck();
        },
      });
    });
  }

  buildSections(): void {
    const sectionMap = new Map<string, any[]>();
    this.allTables.forEach(t => {
      const sec = t.section || 'General';
      if (!sectionMap.has(sec)) sectionMap.set(sec, []);
      sectionMap.get(sec)!.push(t);
    });
    this.tableSections = Array.from(sectionMap.entries()).map(([name, tables]) => ({ name, tables }));
  }

  selectTable(table: any): void {
    this.selectedTable = table;
    this.cart = [];
    this.activeOrder = null;
    this.cdr.markForCheck();

    // Find active order for this table (best-effort — may not work for all roles)
    this.refreshActiveOrder(table);
  }

  private refreshActiveOrder(table: any): void {
    this.orderService.getOrders({ tableId: table._id, pageSize: '10' } as any).subscribe({
      next: r => {
        const orders: any[] = (r.data as any) || [];
        if (this.selectedTable?._id !== table._id) return;
        this.activeOrder = orders.find((o: any) =>
          ['pending', 'accepted', 'preparing', 'ready', 'served'].includes(o.status)
        ) || null;
        this.cdr.markForCheck();
      },
      error: () => {
        // If can't fetch orders, allow creating new order
        this.activeOrder = null;
        this.cdr.markForCheck();
      },
    });
  }

  viewOrder(): void {
    if (this.activeOrder) {
      window.open(`/orders`, '_self');
    }
  }

  // ── Menu ──
  selectCat(id: string): void { this.selectedCatId = id; this.applyFilter(); }
  setFoodF(f: string): void { this.foodF = f; this.applyFilter(); }

  applyFilter(): void {
    let items = this.allItems;
    if (this.selectedCatId) items = items.filter(i => (i.categoryId?._id || i.categoryId) === this.selectedCatId);
    if (this.foodF) items = items.filter(i => i.foodType === this.foodF);
    if (this.searchQ.trim()) {
      const q = this.searchQ.toLowerCase();
      items = items.filter(i => i.name.toLowerCase().includes(q));
    }
    this.filteredItems = items;
    this.cdr.markForCheck();
  }

  countByCat(catId: string): number {
    return this.allItems.filter(i => (i.categoryId?._id || i.categoryId) === catId).length;
  }

  // ── Cart ──
  addToCart(item: any): void {
    if (!item.available || !this.selectedTable) return;
    const ex = this.cart.find(c => c.menuItemId === item._id);
    if (ex) { ex.quantity++; }
    else {
      this.cart.push({
        menuItemId: item._id, name: item.name, price: item.price,
        gstRate: item.gstRate || 0, foodType: item.foodType,
        quantity: 1, specialInstructions: '', showNote: false,
      });
    }
    this.cdr.markForCheck();
  }

  inc(item: CartItem): void { item.quantity++; this.cdr.markForCheck(); }
  dec(item: CartItem, idx: number): void {
    if (item.quantity > 1) item.quantity--;
    else this.cart.splice(idx, 1);
    this.cdr.markForCheck();
  }

  clearCart(): void {
    if (!this.cart.length) return;
    const ref = this.dialog.open(ConfirmDialogComponent, {
      data: { title: 'Clear Cart', message: 'Remove all items?' },
    });
    ref.afterClosed().subscribe(ok => { if (ok) { this.cart = []; this.cdr.markForCheck(); } });
  }

  get subtotal(): number { return this.cart.reduce((s, i) => s + i.price * i.quantity, 0); }
  get totalGst(): number { return this.cart.reduce((s, i) => s + i.price * i.quantity * (i.gstRate || 0), 0); }
  get grandTotal(): number { return this.subtotal + this.totalGst; }

  // ── Place / Add Order ──
  placeOrder(): void {
    if (!this.selectedTable || !this.cart.length) return;
    this.placing = true;

    const items = this.cart.map(i => ({
      menuItemId: i.menuItemId,
      quantity: i.quantity,
      specialInstructions: i.specialInstructions || undefined,
    }));

    if (this.activeOrder) {
      // Add to existing order
      this.orderService.addItems(this.activeOrder._id, items).subscribe({
        next: (res: any) => {
          this.cart = [];
          this.activeOrder = res.data;
          this.placing = false;
          this.snack.open('✅ Items added to order!', 'OK', { duration: 2500 });
          this.cdr.markForCheck();
        },
        error: err => {
          this.placing = false;
          this.snack.open(err.error?.message || 'Failed', 'OK', { duration: 4000 });
          this.cdr.markForCheck();
        },
      });
    } else {
      // New order
      this.orderService.createOrder({
        tableId: this.selectedTable._id,
        idempotencyKey: uuidv4(),
        items,
      }).subscribe({
        next: (res: any) => {
          this.cart = [];
          this.activeOrder = res.data;
          this.placing = false;
          this.snack.open('✅ Order placed!', 'OK', { duration: 2500 });
          // Update table status in grid
          const t = this.allTables.find(x => x._id === this.selectedTable._id);
          if (t) { t.status = 'occupied'; t.activeOrderCount = (t.activeOrderCount || 0) + 1; }
          this.buildSections();
          this.cdr.markForCheck();
        },
        error: err => {
          this.placing = false;
          this.snack.open(err.error?.message || 'Failed', 'OK', { duration: 4000 });
          this.cdr.markForCheck();
        },
      });
    }
  }

  ngOnDestroy(): void { this.subs.forEach(s => s.unsubscribe()); }
}
