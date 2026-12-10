import { Injectable, OnDestroy } from '@angular/core';
import { Observable, Subject } from 'rxjs';
import { io, Socket } from 'socket.io-client';
import { environment } from '../../../environments/environment';
import { AuthService } from './auth.service';

@Injectable({ providedIn: 'root' })
export class SocketService implements OnDestroy {
  private socket!: Socket;
  private connected$ = new Subject<boolean>();

  connected = this.connected$.asObservable();

  constructor(private authService: AuthService) {}

  connect(): void {
    const token = this.authService.token;
    if (!token) return;

    this.socket = io(environment.socketUrl, {
      auth: { token },
      transports: ['websocket'],
      reconnectionDelay: 1000,
      reconnectionDelayMax: 30000,
    });

    this.socket.on('connect', () => this.connected$.next(true));
    this.socket.on('disconnect', () => this.connected$.next(false));
  }

  disconnect(): void {
    this.socket?.disconnect();
  }

  on<T>(event: string): Observable<T> {
    return new Observable(observer => {
      this.socket?.on(event, (data: T) => observer.next(data));
      return () => this.socket?.off(event);
    });
  }

  emit(event: string, data?: unknown): void {
    this.socket?.emit(event, data);
  }

  // Typed event observables for all 9 catalog events
  onOrderNew() { return this.on<{ order: unknown }>('order:new'); }
  onOrderUpdated() { return this.on<{ orderId: string; changes: unknown }>('order:updated'); }
  onOrderStatusChanged() { return this.on<{ orderId: string; status: string; updatedAt: string }>('order:status_changed'); }
  onOrderItemCancelled() { return this.on<{ orderId: string; itemId: string; status: string }>('order:item_cancelled'); }
  onOrderCancelled() { return this.on<{ orderId: string; tableId: string; reason: string }>('order:cancelled'); }
  onOrderSplit() { return this.on<{ originalOrderId: string; newOrderId: string }>('order:split'); }
  onTableStatusChanged() { return this.on<{ tableId: string; status: string }>('table:status_changed'); }
  onBillingCompleted() { return this.on<{ tableId: string; billId: string }>('billing:completed'); }
  onMenuItemAvailabilityChanged() { return this.on<{ itemId: string; available: boolean }>('menu:item_availability_changed'); }

  ngOnDestroy(): void { this.disconnect(); }
}
