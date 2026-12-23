import { Injectable, NgZone, OnDestroy, inject, signal } from '@angular/core';
import { BehaviorSubject, Observable, Subject, interval } from 'rxjs';
import { filter } from 'rxjs/operators';
import { io, Socket } from 'socket.io-client';
import { environment } from '../../../environments/environment';
import { AuthService } from './auth.service';

@Injectable({ providedIn: 'root' })
export class SocketService implements OnDestroy {
  private readonly authService = inject(AuthService);
  private readonly ngZone = inject(NgZone);

  private socket!: Socket;
  private connectedToken: string | null = null;
  private connectedBranchId: string | null = null;
  private refreshingSocketToken = false;
  private connected$ = new BehaviorSubject<boolean>(false);
  private eventSubjects = new Map<string, Subject<unknown>>();

  /** Angular 21 Signal tracking real-time socket connectivity */
  readonly connectedSignal = signal(false);
  connected = this.connected$.asObservable();

  get isConnected(): boolean {
    return this.connectedSignal();
  }

  /**
   * Emits fallback refresh ticks while the browser tab is visible.
   * Uses a slower cadence (default 45s) when Socket.IO is healthy, and faster when disconnected.
   */
  fallbackPoll(disconnectedMs = 15000, connectedMs = 45000): Observable<number> {
    const tickMs = Math.min(disconnectedMs, 15000);
    let lastEmittedAt = Date.now();
    return interval(tickMs).pipe(
      filter(() => {
        if (typeof document !== 'undefined' && document.hidden) return false;
        const requiredGap = this.isConnected ? connectedMs : disconnectedMs;
        if (Date.now() - lastEmittedAt < requiredGap - 500) return false;
        lastEmittedAt = Date.now();
        return true;
      }),
    );
  }

  constructor() {}

  connect(): void {
    const token = this.authService.token;
    if (!token) return;
    const branchId = this.authService.getActiveBranchId();

    if (
      this.socket &&
      (this.socket.connected || this.socket.active) &&
      this.connectedToken === token &&
      this.connectedBranchId === branchId
    ) {
      return;
    }

    if (this.socket?.connected && this.connectedToken === token && this.connectedBranchId !== branchId) {
      this.switchBranch(branchId);
      return;
    }

    this.socket?.disconnect();
    this.connectedToken = token;
    this.connectedBranchId = branchId;

    const socket = io(environment.socketUrl, {
      auth: (cb) => {
        cb({
          token: this.authService.token || this.connectedToken,
          branchId: this.authService.getActiveBranchId(),
        });
      },
      transports: ['polling', 'websocket'],
      reconnection: true,
      reconnectionAttempts: Infinity,
      reconnectionDelay: 1000,
      reconnectionDelayMax: 10000,
    });
    this.socket = socket;

    this.socket.on('connect', () => {
      this.refreshingSocketToken = false;
      this.connectedToken = this.authService.token;
      const currentBranchId = this.authService.getActiveBranchId();
      if (this.authService.isSuperAdmin() && currentBranchId && currentBranchId !== this.connectedBranchId) {
        this.connectedBranchId = currentBranchId;
        socket.emit('branch:switch', { branchId: currentBranchId });
      }
      this.ngZone.run(() => {
        this.connectedSignal.set(true);
        this.connected$.next(true);
      });
    });

    this.socket.on('disconnect', () => {
      this.ngZone.run(() => {
        this.connectedSignal.set(false);
        this.connected$.next(false);
      });
    });

    this.socket.onAny((event: string, payload: unknown) => {
      const subject = this.eventSubjects.get(event);
      if (subject) {
        this.ngZone.run(() => subject.next(payload));
      }
    });

    this.socket.on('connect_error', (error: Error) => {
      if (!/invalid or expired token|token required/i.test(error.message) || this.refreshingSocketToken) return;
      this.refreshingSocketToken = true;
      this.authService.refresh().subscribe({
        next: (res) => {
          this.refreshingSocketToken = false;
          if (this.socket !== socket) return;
          this.connectedToken = res.data.accessToken;
          socket.connect();
        },
        error: () => {
          this.refreshingSocketToken = false;
          if (this.socket !== socket) return;
          this.authService.logout();
        },
      });
    });
  }

  switchBranch(branchId: string | null): void {
    this.connectedBranchId = branchId;
    if (!this.socket?.connected) {
      this.connect();
      return;
    }
    this.socket.emit('branch:switch', { branchId });
  }

  disconnect(): void {
    this.socket?.disconnect();
    this.connectedToken = null;
    this.connectedBranchId = null;
    this.ngZone.run(() => {
      this.connectedSignal.set(false);
      this.connected$.next(false);
    });
  }

  on<T>(event: string): Observable<T> {
    let subject = this.eventSubjects.get(event);
    if (!subject) {
      subject = new Subject<unknown>();
      this.eventSubjects.set(event, subject);
    }
    return subject.asObservable() as Observable<T>;
  }

  emit(event: string, data?: unknown): void {
    this.socket?.emit(event, data);
  }

  onOrderNew() { return this.on<{ order: unknown }>('order:new'); }
  onOrderUpdated() { return this.on<{ orderId: string; changes: unknown }>('order:updated'); }
  onOrderStatusChanged() { return this.on<{ orderId: string; status: string; updatedAt: string }>('order:status_changed'); }
  onOrderItemCancelled() { return this.on<{ orderId: string; itemId: string; status: string }>('order:item_cancelled'); }
  onOrderCancelled() { return this.on<{ orderId: string; tableId: string; reason: string }>('order:cancelled'); }
  onOrderSplit() { return this.on<{ originalOrderId: string; newOrderId: string }>('order:split'); }
  onTableStatusChanged() { return this.on<{ tableId: string; status: string }>('table:status_changed'); }
  onBillingCompleted() { return this.on<{ tableId: string; billId: string; orderId?: string }>('billing:completed'); }
  onMenuItemAvailabilityChanged() { return this.on<{ itemId: string; available: boolean }>('menu:item_availability_changed'); }

  ngOnDestroy(): void { this.disconnect(); }
}
