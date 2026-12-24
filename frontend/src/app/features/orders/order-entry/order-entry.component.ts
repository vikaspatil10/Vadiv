import { Component, OnInit, ChangeDetectionStrategy, DestroyRef, computed, inject, signal } from '@angular/core';
import { DecimalPipe, TitleCasePipe } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ButtonModule } from 'primeng/button';
import { DialogService } from 'primeng/dynamicdialog';
import { IconFieldModule } from 'primeng/iconfield';
import { InputIconModule } from 'primeng/inputicon';
import { InputTextModule } from 'primeng/inputtext';
import { SelectModule } from 'primeng/select';
import { v4 as uuidv4 } from 'uuid';
import { OrderService } from '../order.service';
import { MenuService, matchesMenuSearch } from '../../menu/menu.service';
import { TableService } from '../../tables/table.service';
import { SocketService } from '../../../core/services/socket.service';
import { AuthService } from '../../../core/services/auth.service';
import { OrderChangeRequest, OrderChangeRequestService } from '../../../core/services/order-change-request.service';
import { ToastService } from '../../../core/services/toast.service';
import { ChangeRequestDialogComponent } from '../../../shared/components/change-request-dialog/change-request-dialog.component';
import { ConfirmDialogComponent } from '../../../shared/components/confirm-dialog/confirm-dialog.component';
import { KotPrintDialogComponent } from '../../../shared/components/kot-print-dialog/kot-print-dialog.component';
import { LoadingSpinnerComponent } from '../../../shared/components/loading-spinner/loading-spinner.component';
import { StatusBadgeComponent } from '../../../shared/components/status-badge/status-badge.component';
import {
  formatElapsedTimer,
  getEarliestActiveOrderTime,
  getOrderTimerDisplay,
  isOrderTimerStopped,
} from '../../../core/utils/table-timer.helper';

interface CartItem {
  menuItemId: string;
  name: string;
  price: number;
  gstRate: number;
  gstType?: 'exclusive' | 'inclusive' | 'none';
  foodType: string;
  quantity: number;
  specialInstructions: string;
  showNote?: boolean;
}

const ACTIVE_STATUSES = ['pending', 'accepted', 'preparing', 'ready', 'served'];

@Component({
  selector: 'app-order-entry',
  standalone: true,
  imports: [
    DecimalPipe,
    TitleCasePipe,
    FormsModule,
    RouterLink,
    ButtonModule,
    IconFieldModule,
    InputIconModule,
    InputTextModule,
    SelectModule,
    LoadingSpinnerComponent,
    StatusBadgeComponent,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './order-entry.component.html',
  styleUrls: ['./order-entry.component.scss'],
})
export class OrderEntryComponent implements OnInit {
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly orderService = inject(OrderService);
  private readonly menuService = inject(MenuService);
  private readonly tableService = inject(TableService);
  private readonly socketService = inject(SocketService);
  private readonly authService = inject(AuthService);
  private readonly changeReqService = inject(OrderChangeRequestService);
  private readonly toast = inject(ToastService);
  private readonly dialog = inject(DialogService);
  private readonly destroyRef = inject(DestroyRef);

  readonly categories = signal<any[]>([]);
  readonly allItems = signal<any[]>([]);
  readonly allTables = signal<any[]>([]);
  readonly tableSections = signal<{ name: string; tables: any[] }[]>([]);

  readonly orderType = signal<'dine_in' | 'parcel'>('dine_in');
  readonly selectedTable = signal<any>(null);
  readonly activeOrder = signal<any>(null);
  readonly tableActiveOrders = signal<any[]>([]);
  readonly isSharingTable = signal(false);
  readonly shareLabelInput = signal('');
  readonly cart = signal<CartItem[]>([]);
  readonly selectedCatId = signal('');
  readonly searchQ = signal('');
  readonly foodF = signal('');
  readonly placing = signal(false);
  readonly loadingTables = signal(true);
  readonly refreshingTables = signal(false);
  readonly loadingMenu = signal(true);
  readonly loadingOrder = signal(false);
  readonly updatingItemId = signal<string | null>(null);
  readonly pendingItemReqIds = signal<Set<string>>(new Set());
  readonly pendingItemReqs = signal<Record<string, OrderChangeRequest>>({});
  readonly mobileView = signal<'menu' | 'cart'>('menu');
  readonly nowMs = signal(Date.now());
  readonly canBill = computed(() => ['counter_staff', 'admin', 'super_admin'].includes(this.authService.currentUser()?.role || ''));
  readonly isAdmin = computed(() => ['admin', 'super_admin'].includes(this.authService.currentUser()?.role || ''));

  readonly foodTypeOptions = [
    { label: 'All Types', value: '', dot: '' },
    { label: 'Veg', value: 'veg', dot: '#4caf50' },
    { label: 'Non-Veg', value: 'non-veg', dot: '#f44336' },
    { label: 'Vegan', value: 'vegan', dot: '#8bc34a' },
  ];

  readonly categoryOptions = computed(() => [
    { label: `All Items (${this.allItems().length})`, value: '' },
    ...this.categories().map(c => ({
      label: `${c.name} (${this.countByCat(c._id)})`,
      value: c._id,
    })),
  ]);

  readonly canEditCart = computed(() =>
    this.orderType() === 'parcel' || !!this.selectedTable() || !!this.activeOrder(),
  );

  readonly filteredItems = computed(() => {
    const catId = this.selectedCatId();
    const food = this.foodF();
    const q = this.searchQ();
    return this.allItems().filter(i => {
      if (catId && (i.categoryId?._id || i.categoryId) !== catId) return false;
      if (food && i.foodType !== food) return false;
      return matchesMenuSearch(i, q);
    });
  });

  readonly groupedMenuItems = computed<Array<{ id: string; name: string; items: any[] }>>(() => {
    const items = this.filteredItems();
    const cats = this.categories();
    const map = new Map<string, { id: string; name: string; items: any[] }>();

    for (const c of cats) {
      map.set(c._id, { id: c._id, name: c.name, items: [] });
    }

    const others: any[] = [];
    for (const item of items) {
      const catId = item.categoryId?._id || item.categoryId;
      if (catId && map.has(catId)) {
        map.get(catId)!.items.push(item);
      } else if (catId) {
        const catName = item.categoryId?.name || 'Other';
        if (!map.has(catId)) {
          map.set(catId, { id: catId, name: catName, items: [] });
        }
        map.get(catId)!.items.push(item);
      } else {
        others.push(item);
      }
    }

    const groups = Array.from(map.values()).filter(g => g.items.length > 0);
    if (others.length > 0) {
      groups.push({ id: '__other__', name: 'Other', items: others });
    }
    return groups;
  });

  readonly activeOrderItems = computed(() => {
    const items = Array.isArray(this.activeOrder()?.items) ? this.activeOrder().items : [];
    return items.filter((i: any) => i && i.status !== 'cancelled');
  });

  readonly activeOrderTotal = computed(() =>
    this.activeOrderItems().reduce((sum: number, i: any) => {
      const price = Number(i.menuItemSnapshot?.price) || 0;
      const gstType = i.menuItemSnapshot?.gstType || 'inclusive';
      const gst = gstType === 'none' ? 0 : (Number(i.menuItemSnapshot?.gstRate) || 0);
      const gross = gstType === 'inclusive' || gstType === 'none' ? price : price * (1 + gst);
      return sum + gross * i.quantity;
    }, 0),
  );

  readonly subtotal = computed(() => this.cart().reduce((s, i) => {
    const qty = i.quantity;
    const type = i.gstType || 'inclusive';
    const rate = type === 'none' ? 0 : (i.gstRate || 0);
    const lineBase = type === 'inclusive' && rate > 0
      ? (i.price * qty) / (1 + rate)
      : i.price * qty;
    return s + lineBase;
  }, 0));

  readonly totalGst = computed(() => this.cart().reduce((s, i) => {
    const qty = i.quantity;
    const type = i.gstType || 'inclusive';
    const rate = type === 'none' ? 0 : (i.gstRate || 0);
    if (rate <= 0) return s;
    const gross = i.price * qty;
    const lineGst = type === 'inclusive' ? gross - gross / (1 + rate) : gross * rate;
    return s + lineGst;
  }, 0));

  readonly grandTotal = computed(() => this.subtotal() + this.totalGst());

  ngOnInit(): void {
    this.loadTables();

    const timerId = setInterval(() => this.nowMs.set(Date.now()), 1000);
    this.destroyRef.onDestroy(() => clearInterval(timerId));

    const orderIdParam = this.route.snapshot.queryParamMap.get('orderId');
    if (orderIdParam) {
      this.loadOrderById(orderIdParam);
    }

    this.menuService.getCategories().subscribe(r => {
      this.categories.set((r.data as any) || []);
    });

    this.menuService.getItems({ pageSize: '500' }).subscribe({
      next: r => {
        const raw = r.data as any;
        this.allItems.set((Array.isArray(raw) ? raw : []).filter((i: any) => !i.isDeleted));
        this.loadingMenu.set(false);
      },
      error: () => this.loadingMenu.set(false),
    });

    this.socketService.onTableStatusChanged().pipe(takeUntilDestroyed(this.destroyRef)).subscribe(({ tableId, status }) => {
      this.allTables.update(list => list.map(x => {
        if (x._id !== tableId) return x;
        return status === 'available'
          ? { ...x, status, activeOrderCount: 0, occupiedSince: null }
          : { ...x, status };
      }));
      this.buildSections();
    });

    this.socketService.onOrderNew().pipe(takeUntilDestroyed(this.destroyRef)).subscribe(({ order }) => {
      const o: any = order;
      const tId = o?.tableId?._id || o?.tableId;
      if (!tId || o?.orderType === 'parcel') return;
      const createdAt = o?.createdAt || new Date().toISOString();
      this.allTables.update(list => list.map(x => {
        if (x._id !== tId) return x;
        return {
          ...x,
          status: x.status === 'available' ? 'occupied' : x.status,
          activeOrderCount: (x.activeOrderCount || 0) + 1,
          occupiedSince: x.occupiedSince || createdAt,
        };
      }));
      this.buildSections();
    });

    this.socketService.onBillingCompleted().pipe(takeUntilDestroyed(this.destroyRef)).subscribe(({ tableId }) => {
      this.allTables.update(list => list.map(x => x._id === tableId ? { ...x, status: 'available', activeOrderCount: 0, occupiedSince: null } : x));
      if (this.selectedTable()?._id === tableId) {
        this.activeOrder.set(null);
      }
      this.buildSections();
    });

    this.socketService.onOrderStatusChanged().pipe(takeUntilDestroyed(this.destroyRef)).subscribe(({ orderId, status }) => {
      if (this.activeOrder()?._id === orderId) {
        this.activeOrder.update(o => ({ ...o, status }));
      }
    });

    this.socketService.onOrderUpdated().pipe(takeUntilDestroyed(this.destroyRef)).subscribe(({ orderId, changes }) => {
      if (this.activeOrder()?._id === orderId) {
        this.activeOrder.update(o => ({ ...o, ...(changes as any) }));
      }
    });

    this.socketService.onOrderCancelled().pipe(takeUntilDestroyed(this.destroyRef)).subscribe(({ orderId }) => {
      if (this.activeOrder()?._id === orderId) {
        this.activeOrder.update(o => ({ ...o, status: 'cancelled' }));
      }
    });

    this.socketService.on<{ request: any; order?: any }>('order:change_resolved').pipe(
      takeUntilDestroyed(this.destroyRef),
    ).subscribe(({ request, order }) => {
      if (String(this.activeOrder()?._id) === String(request?.orderId)) {
        if (order && request?.status === 'approved') this.activeOrder.set(order);
        this.loadPendingItemRequests(request.orderId);
      }
    });

    this.socketService.on<{ request: any }>('order:change_requested').pipe(
      takeUntilDestroyed(this.destroyRef),
    ).subscribe(({ request }) => {
      if (String(this.activeOrder()?._id) === String(request?.orderId)) {
        this.loadPendingItemRequests(request.orderId);
      }
    });

    this.socketService.connected.pipe(takeUntilDestroyed(this.destroyRef)).subscribe(connected => {
      const table = this.selectedTable();
      if (connected && table) this.refreshActiveOrder(table);
    });

    this.socketService.fallbackPoll(15000, 45000).pipe(takeUntilDestroyed(this.destroyRef)).subscribe(() => this.loadTables(true));
  }

  private loadOrderById(orderId: string): void {
    this.loadingOrder.set(true);
    this.orderService.getOrder(orderId).subscribe({
      next: (r: any) => {
        this.loadingOrder.set(false);
        const order = r.data;
        if (!order) return;
        this.activeOrder.set(order);
        this.loadPendingItemRequests(order._id);
        this.orderType.set(order.orderType || (order.tableId ? 'dine_in' : 'parcel'));
        this.mobileView.set('menu');
        if (order.orderType !== 'parcel' && order.tableId) {
          this.selectedTable.set(order.tableId);
          this.loadTableActiveOrders(order.tableId, order._id);
        } else {
          this.selectedTable.set(null);
          this.tableActiveOrders.set([]);
        }
      },
      error: () => {
        this.loadingOrder.set(false);
        this.toast.error('Could not load order');
      },
    });
  }

  loadTables(silent = false): void {
    if (!silent) {
      if (this.allTables().length === 0) this.loadingTables.set(true);
      else this.refreshingTables.set(true);
    }
    this.tableService.getTables(undefined, silent).subscribe({
      next: r => {
        const tables = ((r.data as any) || []).filter((t: any) => !t.isDeleted);
        this.allTables.set(tables);
        this.loadingTables.set(false);
        this.refreshingTables.set(false);
        const selId = this.selectedTable()?._id;
        if (selId) {
          const match = tables.find((t: any) => t._id === selId);
          if (match) this.selectedTable.set(match);
        }
        this.buildSections();

        this.orderService.getOrders(
          { status: 'pending,accepted,preparing,ready,served', pageSize: '100' },
          silent,
        ).subscribe({
          next: or => {
            const orders: any[] = (or.data as any) || [];
            this.allTables.update(list => list.map(t => {
              const activeForTable = orders.filter((o: any) =>
                (o.tableId?._id || o.tableId) === t._id && ACTIVE_STATUSES.includes(o.status),
              );
              return {
                ...t,
                activeOrderCount: activeForTable.length,
                occupiedSince: getEarliestActiveOrderTime(activeForTable, t._id),
              };
            }));
            this.buildSections();
          },
          error: () => { /* ignore */ },
        });
      },
      error: () => {
        this.loadingTables.set(false);
        this.refreshingTables.set(false);
      },
    });
  }

  private buildSections(): void {
    const sectionMap = new Map<string, any[]>();
    this.allTables().forEach(t => {
      const sec = t.section || 'General';
      if (!sectionMap.has(sec)) sectionMap.set(sec, []);
      sectionMap.get(sec)!.push(t);
    });
    this.tableSections.set(Array.from(sectionMap.entries()).map(([name, tables]) => ({ name, tables })));
  }

  selectParcel(): void {
    this.orderType.set('parcel');
    this.selectedTable.set(null);
    this.tableActiveOrders.set([]);
    this.isSharingTable.set(false);
    this.shareLabelInput.set('');
    this.cart.set([]);
    this.activeOrder.set(null);
    this.mobileView.set('menu');
  }

  startNewParcel(): void {
    this.activeOrder.set(null);
    this.cart.set([]);
    this.mobileView.set('menu');
  }

  selectTable(table: any): void {
    this.orderType.set('dine_in');
    this.selectedTable.set(table);
    this.tableActiveOrders.set([]);
    this.isSharingTable.set(false);
    this.shareLabelInput.set('');
    this.cart.set([]);
    this.activeOrder.set(null);
    this.mobileView.set('menu');
    this.refreshActiveOrder(table);
  }

  startSharedOrder(): void {
    if (this.orderType() !== 'dine_in' || !this.selectedTable()) return;
    this.isSharingTable.set(true);
    this.activeOrder.set(null);
    this.shareLabelInput.set('');
    this.cart.set([]);
    this.mobileView.set('menu');
  }

  switchTableOrder(order: any): void {
    this.isSharingTable.set(false);
    this.shareLabelInput.set('');
    this.activeOrder.set(order);
    this.cart.set([]);
    this.mobileView.set('menu');
  }

  backToTableSelection(): void {
    this.orderType.set('dine_in');
    this.selectedTable.set(null);
    this.activeOrder.set(null);
    this.tableActiveOrders.set([]);
    this.isSharingTable.set(false);
    this.shareLabelInput.set('');
    this.cart.set([]);
    this.mobileView.set('menu');
    if (this.route.snapshot.queryParamMap.has('orderId')) {
      this.router.navigate(['/orders/new'], { replaceUrl: true });
    }
  }

  private loadTableActiveOrders(table: any, preferredOrderId?: string): void {
    const tId = table?._id || table;
    if (!tId) return;
    this.orderService.getOrders({ tableId: tId, pageSize: '20' } as any, true).subscribe({
      next: r => {
        const orders: any[] = (r.data as any) || [];
        if ((this.selectedTable()?._id || this.selectedTable()) !== tId) return;
        const activeList = orders
          .filter((o: any) => ACTIVE_STATUSES.includes(o.status))
          .sort((a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime());
        this.tableActiveOrders.set(activeList);
        if (preferredOrderId) {
          const found = activeList.find(o => o._id === preferredOrderId);
          if (found) this.activeOrder.set(found);
        }
      },
      error: () => { /* ignore */ },
    });
  }

  private refreshActiveOrder(table: any): void {
    this.orderService.getOrders({ tableId: table._id, pageSize: '20' } as any).subscribe({
      next: r => {
        const orders: any[] = (r.data as any) || [];
        if (this.selectedTable()?._id !== table._id) return;
        const activeList = orders
          .filter((o: any) => ACTIVE_STATUSES.includes(o.status))
          .sort((a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime());
        this.tableActiveOrders.set(activeList);
        if (!this.isSharingTable()) {
          this.activeOrder.set(activeList[0] || null);
        }
      },
      error: () => {
        this.tableActiveOrders.set([]);
        this.activeOrder.set(null);
      },
    });
  }

  viewOrder(): void {
    this.router.navigate(['/orders']);
  }

  goToBill(): void {
    const order = this.activeOrder();
    if (!order) return;
    this.router.navigate(['/billing', 'generate'], { queryParams: { orderId: order._id } });
  }

  selectCat(id: string): void { this.selectedCatId.set(id); }
  setFoodF(f: string): void { this.foodF.set(f); }

  countByCat(catId: string): number {
    return this.allItems().filter(i => (i.categoryId?._id || i.categoryId) === catId).length;
  }

  private loadPendingItemRequests(orderId: string): void {
    if (!orderId) {
      this.pendingItemReqIds.set(new Set());
      this.pendingItemReqs.set({});
      return;
    }
    this.changeReqService.list({ status: 'pending', orderId }, true).subscribe({
      next: res => {
        const list = res.data || [];
        const map: Record<string, OrderChangeRequest> = {};
        const ids = new Set<string>();
        for (const r of list) {
          if (r.itemId) {
            map[r.itemId] = r;
            ids.add(r.itemId);
          }
        }
        this.pendingItemReqs.set(map);
        this.pendingItemReqIds.set(ids);
      },
      error: () => { /* ignore */ },
    });
  }

  pendingReqFor(item: any): OrderChangeRequest | null {
    if (!item?._id) return null;
    return this.pendingItemReqs()[item._id] || null;
  }

  displayExistingQty(item: any): number {
    const req = this.pendingReqFor(item);
    if (!req) return Number(item?.quantity) || 0;
    if (req.requestType === 'remove_item') return 0;
    if (req.requestType === 'update_quantity' && req.requestedQuantity != null) {
      return Number(req.requestedQuantity);
    }
    return Number(item?.quantity) || 0;
  }

  isPendingItemChange(item: any): boolean {
    return !!this.pendingReqFor(item);
  }

  private submitWaiterItemChange(order: any, item: any, nextQty: number): void {
    if (nextQty < 0) return;
    this.updatingItemId.set(item._id);
    const payload = nextQty === 0
      ? {
          requestType: 'remove_item' as const,
          itemId: item._id,
          reason: 'Removed by waiter',
        }
      : {
          requestType: 'update_quantity' as const,
          itemId: item._id,
          requestedQuantity: nextQty,
          reason: 'Quantity updated by waiter',
        };
    this.changeReqService.create(order._id, payload).subscribe({
      next: () => {
        this.updatingItemId.set(null);
        this.loadPendingItemRequests(order._id);
      },
      error: err => {
        this.updatingItemId.set(null);
        this.toast.error(err?.userMessage || err?.error?.message || 'Could not update item');
      },
    });
  }

  requestItemChange(item: any): void {
    const order = this.activeOrder();
    if (!order || !item) return;
    const ref = this.dialog.open(ChangeRequestDialogComponent, {
      header: 'Request Change (Admin Approval)',
      width: '400px',
      modal: true,
      dismissableMask: true,
      data: { orderId: order._id, item },
    });
    ref?.onClose.subscribe(created => {
      if (created) this.loadPendingItemRequests(order._id);
    });
  }

  incExisting(item: any): void {
    const order = this.activeOrder();
    if (!order) return;
    if (!this.isAdmin()) {
      this.submitWaiterItemChange(order, item, this.displayExistingQty(item) + 1);
      return;
    }
    this.updatingItemId.set(item._id);
    this.orderService.updateItem(order._id, item._id, item.quantity + 1).subscribe({
      next: (res: any) => {
        this.activeOrder.set(res.data);
        this.updatingItemId.set(null);
      },
      error: err => {
        this.updatingItemId.set(null);
        this.toast.error(err.userMessage || err.error?.message || 'Could not update item');
      },
    });
  }

  decExisting(item: any): void {
    const order = this.activeOrder();
    if (!order) return;
    if (!this.isAdmin()) {
      this.submitWaiterItemChange(order, item, this.displayExistingQty(item) - 1);
      return;
    }
    if (item.quantity <= 1) {
      this.updatingItemId.set(item._id);
      this.orderService.cancelItem(order._id, item._id).subscribe({
        next: (res: any) => {
          this.activeOrder.set(res.data);
          this.updatingItemId.set(null);
          this.toast.info('Item removed from order');
        },
        error: err => {
          this.updatingItemId.set(null);
          this.toast.error(err.userMessage || err.error?.message || 'Could not remove item');
        },
      });
      return;
    }
    this.updatingItemId.set(item._id);
    this.orderService.updateItem(order._id, item._id, item.quantity - 1).subscribe({
      next: (res: any) => {
        this.activeOrder.set(res.data);
        this.updatingItemId.set(null);
      },
      error: err => {
        this.updatingItemId.set(null);
        this.toast.error(err.userMessage || err.error?.message || 'Could not update item');
      },
    });
  }

  getCartQty(menuItemId: string): number {
    return this.cart().find(c => c.menuItemId === menuItemId)?.quantity || 0;
  }

  formatTableLabel(tableNumber: any): string {
    const raw = String(tableNumber ?? '').trim();
    if (!raw) return 'Table';
    return /^table\b/i.test(raw) ? raw : `Table ${raw}`;
  }

  formatOccupiedTimer(table: any): string {
    if (!table?.occupiedSince) return '';
    return formatElapsedTimer(table.occupiedSince, this.nowMs());
  }

  isActiveTimerStopped(): boolean {
    return isOrderTimerStopped(this.activeOrder());
  }

  activeTableTimer(): string {
    return getOrderTimerDisplay(this.activeOrder(), this.nowMs(), this.selectedTable()?.occupiedSince);
  }

  addToCart(item: any): void {
    if (!item.available || !this.canEditCart()) return;
    this.cart.update(list => {
      const idx = list.findIndex(c => c.menuItemId === item._id);
      if (idx >= 0) {
        return list.map((c, i) => i === idx ? { ...c, quantity: c.quantity + 1 } : c);
      }
      return [
        ...list,
        {
          menuItemId: item._id, name: item.name, price: item.price,
          gstRate: item.gstType === 'none' ? 0 : (item.gstRate || 0),
          gstType: item.gstType || 'inclusive',
          foodType: item.foodType,
          quantity: 1, specialInstructions: '', showNote: false,
        },
      ];
    });
  }

  incMenu(item: any, event: Event): void {
    event.stopPropagation();
    this.addToCart(item);
  }

  decMenu(item: any, event: Event): void {
    event.stopPropagation();
    const idx = this.cart().findIndex(c => c.menuItemId === item._id);
    if (idx < 0) return;
    this.dec(this.cart()[idx], idx);
  }

  inc(item: CartItem): void {
    this.cart.update(list => list.map(c => c === item ? { ...c, quantity: c.quantity + 1 } : c));
  }

  dec(item: CartItem, idx: number): void {
    if (item.quantity > 1) {
      this.cart.update(list => list.map((c, i) => i === idx ? { ...c, quantity: c.quantity - 1 } : c));
    } else {
      this.cart.update(list => list.filter((_, i) => i !== idx));
    }
  }

  clearCart(): void {
    if (!this.cart().length) return;
    const ref = this.dialog.open(ConfirmDialogComponent, {
      header: 'Clear Cart',
      width: '360px',
      modal: true,
      data: { message: 'Remove all new items?' },
    });
    ref?.onClose.subscribe(ok => { if (ok) this.cart.set([]); });
  }

  printActiveKot(): void {
    const order = this.activeOrder();
    if (!order) return;
    this.dialog.open(KotPrintDialogComponent, {
      header: 'Kitchen Order Ticket (KOT)',
      width: '400px',
      modal: true,
      dismissableMask: true,
      data: { order },
    });
  }

  placeOrder(openKotPrint = true): void {
    const currentCart = this.cart();
    if (!this.canEditCart() || !currentCart.length || this.placing()) return;
    this.placing.set(true);

    const addedSnapshot = currentCart.map(i => ({
      name: i.name,
      quantity: i.quantity,
      specialInstructions: i.specialInstructions || undefined,
    }));

    const items = currentCart.map(i => ({
      menuItemId: i.menuItemId,
      quantity: i.quantity,
      specialInstructions: i.specialInstructions || undefined,
    }));

    const currentActiveOrder = this.activeOrder();
    if (currentActiveOrder) {
      this.orderService.addItems(currentActiveOrder._id, items).subscribe({
        next: (res: any) => {
          this.cart.set([]);
          this.activeOrder.set(res.data);
          this.placing.set(false);
          this.toast.success('Items added — KOT ready!');
          if (openKotPrint) {
            this.dialog.open(KotPrintDialogComponent, {
              header: 'Supplementary KOT',
              width: '400px',
              modal: true,
              dismissableMask: true,
              data: { order: res.data, items: addedSnapshot, isSupplementary: true },
            });
          }
        },
        error: err => {
          this.placing.set(false);
          this.toast.error(err.userMessage || err.error?.message || 'Failed');
        },
      });
    } else {
      const payload: any = {
        orderType: this.orderType(),
        idempotencyKey: uuidv4(),
        items,
      };
      const table = this.selectedTable();
      if (this.orderType() === 'dine_in' && table) {
        payload.tableId = table._id;
        if (this.isSharingTable()) {
          payload.shareTable = true;
          const lbl = this.shareLabelInput().trim();
          if (lbl) payload.shareLabel = lbl;
        }
      }

      this.orderService.createOrder(payload).subscribe({
        next: (res: any) => {
          const created = res.data;
          const wasSharing = this.isSharingTable();
          this.cart.set([]);
          this.isSharingTable.set(false);
          this.shareLabelInput.set('');
          this.activeOrder.set(created);
          if (this.orderType() === 'dine_in' && table && created) {
            this.tableActiveOrders.update(list =>
              list.some(o => o._id === created._id) ? list : [...list, created],
            );
          }
          this.placing.set(false);
          this.toast.success(
            this.orderType() === 'parcel'
              ? 'Parcel order placed — KOT ready!'
              : wasSharing
                ? `Shared bill ${created?.shareLabel || ''} placed — KOT ready!`
                : 'Order placed — KOT ready!',
          );
          if (this.orderType() === 'dine_in' && table) {
            const startedAt = res.data?.createdAt || new Date().toISOString();
            this.allTables.update(list => list.map(t =>
              t._id === table._id
                ? {
                    ...t,
                    status: 'occupied',
                    activeOrderCount: (t.activeOrderCount || 0) + 1,
                    occupiedSince: t.occupiedSince || startedAt,
                  }
                : t,
            ));
            this.selectedTable.update(cur => cur && cur._id === table._id
              ? { ...cur, status: 'occupied', occupiedSince: cur.occupiedSince || startedAt }
              : cur);
            this.buildSections();
          }
          if (openKotPrint) {
            this.dialog.open(KotPrintDialogComponent, {
              header: 'Kitchen Order Ticket (KOT)',
              width: '400px',
              modal: true,
              dismissableMask: true,
              data: { order: res.data },
            });
          }
        },
        error: err => {
          this.placing.set(false);
          this.toast.error(err.userMessage || err.error?.message || 'Failed');
        },
      });
    }
  }
}
