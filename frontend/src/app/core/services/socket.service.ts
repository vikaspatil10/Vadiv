import { Injectable, OnDestroy } from '@angular/core';
import { BehaviorSubject, Observable, Subject } from 'rxjs';
import { io, Socket } from 'socket.io-client';
import { environment } from '../../../environments/environment';
import { AuthService } from './auth.service';

@Injectable({ providedIn: 'root' })
export class SocketService implements OnDestroy {
  private socket!: Socket;
  private connectedToken: string | null = null;
  private refreshingSocketToken = false;
  private connected$ = new BehaviorSubject<boolean>(false);
  private eventSubjects = new Map<string, Subject<unknown>>();

  connected = this.connected$.asObservable();

  constructor(private authService: AuthService) {}

  connect(): void {
    const token = this.authService.token;
    if (!token) return;

    if (this.socket?.connected && this.connectedToken === token) return;
    this.socket?.disconnect();
    this.connectedToken = token;

    const socket = io(environment.socketUrl, {
      auth: { token },
      transports: ['websocket'],
      reconnectionDelay: 1000,
      reconnectionDelayMax: 30000,
    });
    this.socket = socket;

    this.socket.on('connect', () => this.connected$.next(true));
    this.socket.on('disconnect', () => this.connected$.next(false));
    this.socket.onAny((event: string, payload: unknown) => {
      this.eventSubjects.get(event)?.next(payload);
    });
    this.socket.on('connect_error', (error: Error) => {
      if (!/invalid or expired token/i.test(error.message) || this.refreshingSocketToken) return;
      this.refreshingSocketToken = true;
      this.authService.refresh().subscribe({
        next: (res) => {
          this.refreshingSocketToken = false;
          if (this.socket !== socket) return;
          this.connectedToken = res.data.accessToken;
          socket.auth = { token: res.data.accessToken };
          socket.connect();
        },
        error: () => {
          this.refreshingSocketToken = false;
          this.authService.logout();
        },
      });
    });
  }

  disconnect(): void {
    this.socket?.disconnect();
    this.connectedToken = null;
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
