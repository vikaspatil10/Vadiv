import { Component, OnInit, OnDestroy, ChangeDetectionStrategy, ChangeDetectorRef } from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';
import { MatSnackBar } from '@angular/material/snack-bar';
import { MatDialog } from '@angular/material/dialog';
import { Subscription, interval } from 'rxjs';
import { v4 as uuidv4 } from 'uuid';
import { OrderService } from '../order.service';
import { MenuService } from '../../menu/menu.service';
import { TableService } from '../../tables/table.service';
import { SocketService } from '../../../core/services/socket.service';
import { AuthService } from '../../../core/services/auth.service';
import { ConfirmDialogComponent } from '../../../shared/components/confirm-dialog/confirm-dialog.component';
import { KotPrintDialogComponent } from '../../../shared/components/kot-print-dialog/kot-print-dialog.component';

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
  templateUrl: './order-entry.component.html',
  styleUrls: ['./order-entry.component.scss'],
})
export class OrderEntryComponent implements OnInit, OnDestroy {
  categories: any[] = [];
  allItems: any[] = [];
  filteredItems: any[] = [];
  allTables: any[] = [];
  tableSections: { name: string; tables: any[] }[] = [];

  orderType: 'dine_in' | 'parcel' = 'dine_in';
  selectedTable: any = null;
  activeOrder: any = null;
  cart: CartItem[] = [];
  selectedCatId = '';
  searchQ = '';
  foodF = '';
  placing = false;
  loadingTables = true;
  refreshingTables = false;
  loadingMenu = true;
  loadingOrder = false;
  updatingItemId: string | null = null;
  mobileView: 'menu' | 'cart' = 'menu';
  canBill = false;

  private subs: Subscription[] = [];

  get canEditCart(): boolean {
    return this.orderType === 'parcel' || !!this.selectedTable || !!this.activeOrder;
  }

  get activeOrderItems(): any[] {
    const items = Array.isArray(this.activeOrder?.items) ? this.activeOrder.items : [];
    return items.filter((i: any) => i && i.status !== 'cancelled');
  }

  get activeOrderTotal(): number {
    return this.activeOrderItems.reduce((sum: number, i: any) => {
      const price = Number(i.menuItemSnapshot?.price) || 0;
      const gst = Number(i.menuItemSnapshot?.gstRate) || 0;
      return sum + price * i.quantity * (1 + gst);
    }, 0);
  }

  constructor(
    private route: ActivatedRoute,
    private router: Router,
    private orderService: OrderService,
    private menuService: MenuService,
    private tableService: TableService,
    private socketService: SocketService,
    private authService: AuthService,
    private snack: MatSnackBar,
    private dialog: MatDialog,
    private cdr: ChangeDetectorRef,
  ) {}

  ngOnInit(): void {
    const role = this.authService.getCurrentUser()?.role || '';
    this.canBill = ['counter_staff', 'admin', 'super_admin'].includes(role);

    this.loadTables();

    const orderIdParam = this.route.snapshot.queryParamMap.get('orderId');
    if (orderIdParam) {
      this.loadOrderById(orderIdParam);
    }

    this.menuService.getCategories().subscribe(r => {
      this.categories = (r.data as any) || [];
      this.cdr.markForCheck();
    });

    this.menuService.getItems({ pageSize: '500' } as any).subscribe({
      next: r => {
        const raw = r.data as any;
        this.allItems = (Array.isArray(raw) ? raw : []).filter((i: any) => !i.isDeleted);
        this.loadingMenu = false;
        this.applyFilter();
        this.cdr.markForCheck();
      },
      error: () => {
        this.loadingMenu = false;
        this.cdr.markForCheck();
      },
    });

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
      interval(15000).subscribe(() => this.loadTables(true)),
    );
  }

  private loadOrderById(orderId: string): void {
    this.loadingOrder = true;
    this.cdr.markForCheck();
    this.orderService.getOrder(orderId).subscribe({
      next: (r: any) => {
        this.loadingOrder = false;
        const order = r.data;
        if (!order) {
          this.cdr.markForCheck();
          return;
        }
        this.activeOrder = order;
        this.orderType = order.orderType === 'parcel' || !order.tableId ? 'parcel' : 'dine_in';
        if (this.orderType === 'dine_in' && order.tableId) {
          const tableIdStr = order.tableId?._id || order.tableId;
          this.selectedTable = this.allTables.find(t => t._id === tableIdStr) || order.tableId;
        } else {
          this.selectedTable = null;
        }
        this.cdr.markForCheck();
      },
      error: () => {
        this.loadingOrder = false;
        this.snack.open('Could not load order', 'OK', { duration: 3000 });
        this.cdr.markForCheck();
      },
    });
  }

  loadTables(silent = false): void {
    if (!silent) {
      if (this.allTables.length === 0) this.loadingTables = true;
      else this.refreshingTables = true;
      this.cdr.markForCheck();
    }
    this.tableService.getTables(undefined, silent).subscribe({
      next: r => {
        this.allTables = ((r.data as any) || []).filter((t: any) => !t.isDeleted);
        this.loadingTables = false;
        this.refreshingTables = false;
        if (this.selectedTable?._id) {
          const match = this.allTables.find(t => t._id === this.selectedTable._id);
          if (match) this.selectedTable = match;
        }
        this.buildSections();
        this.cdr.markForCheck();

        this.orderService.getOrders(
          { status: 'pending,accepted,preparing,ready,served', pageSize: '100' },
          silent,
        ).subscribe({
          next: or => {
            const orders: any[] = (or.data as any) || [];
            this.allTables.forEach(t => {
              t.activeOrderCount = orders.filter((o: any) =>
                (o.tableId?._id || o.tableId) === t._id &&
                ['pending', 'accepted', 'preparing', 'ready', 'served'].includes(o.status)
              ).length;
            });
            this.buildSections();
            this.cdr.markForCheck();
          },
          error: () => {
            this.cdr.markForCheck();
          },
        });
      },
      error: () => {
        this.loadingTables = false;
        this.refreshingTables = false;
        this.cdr.markForCheck();
      },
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

  selectParcel(): void {
    this.orderType = 'parcel';
    this.selectedTable = null;
    this.cart = [];
    this.activeOrder = null;
    this.mobileView = 'menu';
    this.cdr.markForCheck();
  }

  startNewParcel(): void {
    this.activeOrder = null;
    this.cart = [];
    this.mobileView = 'menu';
    this.cdr.markForCheck();
  }

  selectTable(table: any): void {
    this.orderType = 'dine_in';
    this.selectedTable = table;
    this.cart = [];
    this.activeOrder = null;
    this.mobileView = 'menu';
    this.cdr.markForCheck();

    this.refreshActiveOrder(table);
  }

  backToTableSelection(): void {
    this.orderType = 'dine_in';
    this.selectedTable = null;
    this.activeOrder = null;
    this.cart = [];
    this.mobileView = 'menu';
    if (this.route.snapshot.queryParamMap.has('orderId')) {
      this.router.navigate(['/orders/new'], { replaceUrl: true });
    }
    this.cdr.markForCheck();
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
        this.activeOrder = null;
        this.cdr.markForCheck();
      },
    });
  }

  viewOrder(): void {
    this.router.navigate(['/orders']);
  }

  goToBill(): void {
    if (!this.activeOrder) return;
    this.router.navigate(['/billing', 'generate'], { queryParams: { orderId: this.activeOrder._id } });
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

  // ── Existing Order Item Edits ──
  incExisting(item: any): void {
    if (!this.activeOrder) return;
    this.updatingItemId = item._id;
    this.orderService.updateItem(this.activeOrder._id, item._id, item.quantity + 1).subscribe({
      next: (res: any) => {
        this.activeOrder = res.data;
        this.updatingItemId = null;
        this.cdr.markForCheck();
      },
      error: err => {
        this.updatingItemId = null;
        this.snack.open(err.userMessage || err.error?.message || 'Could not update item', 'OK', { duration: 3000 });
        this.cdr.markForCheck();
      },
    });
  }

  decExisting(item: any): void {
    if (!this.activeOrder) return;
    if (item.quantity <= 1) {
      this.updatingItemId = item._id;
      this.orderService.cancelItem(this.activeOrder._id, item._id).subscribe({
        next: (res: any) => {
          this.activeOrder = res.data;
          this.updatingItemId = null;
          this.snack.open('Item removed from order', 'OK', { duration: 2000 });
          this.cdr.markForCheck();
        },
        error: err => {
          this.updatingItemId = null;
          this.snack.open(err.userMessage || err.error?.message || 'Could not remove item', 'OK', { duration: 3000 });
          this.cdr.markForCheck();
        },
      });
      return;
    }
    this.updatingItemId = item._id;
    this.orderService.updateItem(this.activeOrder._id, item._id, item.quantity - 1).subscribe({
      next: (res: any) => {
        this.activeOrder = res.data;
        this.updatingItemId = null;
        this.cdr.markForCheck();
      },
      error: err => {
        this.updatingItemId = null;
        this.snack.open(err.userMessage || err.error?.message || 'Could not update item', 'OK', { duration: 3000 });
        this.cdr.markForCheck();
      },
    });
  }

  // ── New Cart ──
  getCartQty(menuItemId: string): number {
    return this.cart.find(c => c.menuItemId === menuItemId)?.quantity || 0;
  }

  formatTableLabel(tableNumber: any): string {
    const raw = String(tableNumber ?? '').trim();
    if (!raw) return 'Table';
    return /^table\b/i.test(raw) ? raw : `Table ${raw}`;
  }

  addToCart(item: any): void {
    if (!item.available || !this.canEditCart) return;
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

  incMenu(item: any, event: Event): void {
    event.stopPropagation();
    this.addToCart(item);
  }

  decMenu(item: any, event: Event): void {
    event.stopPropagation();
    const idx = this.cart.findIndex(c => c.menuItemId === item._id);
    if (idx < 0) return;
    this.dec(this.cart[idx], idx);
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
      data: { title: 'Clear Cart', message: 'Remove all new items?' },
    });
    ref.afterClosed().subscribe(ok => { if (ok) { this.cart = []; this.cdr.markForCheck(); } });
  }

  get subtotal(): number { return this.cart.reduce((s, i) => s + i.price * i.quantity, 0); }
  get totalGst(): number { return this.cart.reduce((s, i) => s + i.price * i.quantity * (i.gstRate || 0), 0); }
  get grandTotal(): number { return this.subtotal + this.totalGst; }

  // ── Place / Add Order ──
  printActiveKot(): void {
    if (!this.activeOrder) return;
    this.dialog.open(KotPrintDialogComponent, {
      width: '400px',
      maxWidth: 'calc(100vw - 32px)',
      data: { order: this.activeOrder },
    });
  }

  placeOrder(openKotPrint = true): void {
    if (!this.canEditCart || !this.cart.length) return;
    this.placing = true;

    const addedSnapshot = this.cart.map(i => ({
      name: i.name,
      quantity: i.quantity,
      specialInstructions: i.specialInstructions || undefined,
    }));

    const items = this.cart.map(i => ({
      menuItemId: i.menuItemId,
      quantity: i.quantity,
      specialInstructions: i.specialInstructions || undefined,
    }));

    if (this.activeOrder) {
      this.orderService.addItems(this.activeOrder._id, items).subscribe({
        next: (res: any) => {
          this.cart = [];
          this.activeOrder = res.data;
          this.placing = false;
          this.snack.open('✅ Items added — KOT ready!', 'OK', { duration: 2500 });
          if (openKotPrint) {
            this.dialog.open(KotPrintDialogComponent, {
              width: '400px',
              maxWidth: 'calc(100vw - 32px)',
              data: { order: this.activeOrder, items: addedSnapshot, isSupplementary: true },
            });
          }
          this.cdr.markForCheck();
        },
        error: err => {
          this.placing = false;
          this.snack.open(err.userMessage || err.error?.message || 'Failed', 'OK', { duration: 4000 });
          this.cdr.markForCheck();
        },
      });
    } else {
      const payload: any = {
        orderType: this.orderType,
        idempotencyKey: uuidv4(),
        items,
      };
      if (this.orderType === 'dine_in' && this.selectedTable) {
        payload.tableId = this.selectedTable._id;
      }

      this.orderService.createOrder(payload).subscribe({
        next: (res: any) => {
          this.cart = [];
          this.activeOrder = res.data;
          this.placing = false;
          this.snack.open(
            this.orderType === 'parcel' ? '✅ Parcel order placed — KOT ready!' : '✅ Order placed — KOT ready!',
            'OK',
            { duration: 2500 }
          );
          if (this.orderType === 'dine_in' && this.selectedTable) {
            const t = this.allTables.find(x => x._id === this.selectedTable._id);
            if (t) { t.status = 'occupied'; t.activeOrderCount = (t.activeOrderCount || 0) + 1; }
            this.buildSections();
          }
          if (openKotPrint) {
            this.dialog.open(KotPrintDialogComponent, {
              width: '400px',
              maxWidth: 'calc(100vw - 32px)',
              data: { order: this.activeOrder },
            });
          }
          this.cdr.markForCheck();
        },
        error: err => {
          this.placing = false;
          this.snack.open(err.userMessage || err.error?.message || 'Failed', 'OK', { duration: 4000 });
          this.cdr.markForCheck();
        },
      });
    }
  }

  ngOnDestroy(): void { this.subs.forEach(s => s.unsubscribe()); }
}
