import { Component, HostListener, OnInit, ChangeDetectionStrategy, ChangeDetectorRef } from '@angular/core';
import { Router, NavigationEnd } from '@angular/router';
import { filter } from 'rxjs/operators';
import { AuthService } from './core/services/auth.service';
import { AppSettingsService } from './core/services/app-settings.service';
import { SocketService } from './core/services/socket.service';

@Component({
  selector: 'app-root',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <ng-container *ngIf="isAuthPage; else appShell">
      <router-outlet></router-outlet>
    </ng-container>

    <ng-template #appShell>
      <mat-sidenav-container class="app-shell" style="background-color:#e5ff9091">
        <!-- Sidebar -->
        <mat-sidenav #sideNav [mode]="isMobile ? 'over' : 'side'" [opened]="!isMobile || mobileNavOpen"
          (closedStart)="mobileNavOpen = false" class="app-sidebar">
          <div style="padding:14px;color:#fff;border-bottom:1px solid rgba(255,255,255,0.15)">
            <div style="font-size:16px;font-weight:700">{{ settings.restaurantName }}</div>
            <div style="font-size:11px;opacity:0.6;margin-top:2px">Restaurant POS</div>
          </div>
          <div style="padding:8px 0;color:rgba(255,255,255,0.6);font-size:11px;padding-left:16px;margin-top:8px;text-transform:uppercase;letter-spacing:1px">
            {{ user?.role | titlecase }}
          </div>
          <mat-nav-list>
            <!-- Admin only -->
            <ng-container *ngIf="user?.role === 'admin'">
              <a mat-list-item routerLink="/dashboard" routerLinkActive="active-nav" (click)="closeMobileNav()">
                <mat-icon style="color:#fff;margin-right:8px">dashboard</mat-icon>
                <span style="color:#fff">Dashboard</span>
              </a>
              <a mat-list-item routerLink="/settings" routerLinkActive="active-nav" (click)="closeMobileNav()">
                <mat-icon style="color:#fff;margin-right:8px">settings</mat-icon>
                <span style="color:#fff">Settings</span>
              </a>
              <a mat-list-item routerLink="/users" routerLinkActive="active-nav" (click)="closeMobileNav()">
                <mat-icon style="color:#fff;margin-right:8px">people</mat-icon>
                <span style="color:#fff">Users</span>
              </a>
              <a mat-list-item routerLink="/reports" routerLinkActive="active-nav" (click)="closeMobileNav()">
                <mat-icon style="color:#fff;margin-right:8px">bar_chart</mat-icon>
                <span style="color:#fff">Reports</span>
              </a>
              <a mat-list-item routerLink="/audit" routerLinkActive="active-nav" (click)="closeMobileNav()">
                <mat-icon style="color:#fff;margin-right:8px">history</mat-icon>
                <span style="color:#fff">Audit Logs</span>
              </a>
            </ng-container>

            <!-- All roles -->
            <a mat-list-item routerLink="/tables" routerLinkActive="active-nav" (click)="closeMobileNav()">
              <mat-icon style="color:#fff;margin-right:8px">table_restaurant</mat-icon>
              <span style="color:#fff">Tables</span>
            </a>
            <a mat-list-item routerLink="/menu" routerLinkActive="active-nav" (click)="closeMobileNav()">
              <mat-icon style="color:#fff;margin-right:8px">restaurant_menu</mat-icon>
              <span style="color:#fff">Menu</span>
            </a>

            <!-- Waiter -->
            <ng-container *ngIf="user?.role === 'waiter' || user?.role === 'admin'">
              <a mat-list-item routerLink="/orders" routerLinkActive="active-nav" (click)="closeMobileNav()">
                <mat-icon style="color:#fff;margin-right:8px">receipt_long</mat-icon>
                <span style="color:#fff">Orders</span>
              </a>
            </ng-container>

            <!-- Chef -->
            <ng-container *ngIf="user?.role === 'chef' || user?.role === 'admin'">
              <a mat-list-item routerLink="/kds" routerLinkActive="active-nav" (click)="closeMobileNav()">
                <mat-icon style="color:#fff;margin-right:8px">kitchen</mat-icon>
                <span style="color:#fff">Kitchen Display</span>
              </a>
            </ng-container>

            <!-- Counter staff -->
            <ng-container *ngIf="user?.role === 'counter_staff' || user?.role === 'admin'">
              <a mat-list-item routerLink="/billing" routerLinkActive="active-nav" (click)="closeMobileNav()">
                <mat-icon style="color:#fff;margin-right:8px">payments</mat-icon>
                <span style="color:#fff">Billing</span>
              </a>
            </ng-container>
          </mat-nav-list>

          <!-- Logout -->
          <div style="position:absolute;bottom:0;width:100%;padding:16px;box-sizing:border-box">
            <button mat-stroked-button style="width:100%;color:#fff;border-color:rgba(255,255,255,0.4)" (click)="logout()">
              <mat-icon>logout</mat-icon> Logout
            </button>
          </div>
        </mat-sidenav>

        <!-- Main content -->
        <mat-sidenav-content>
          <!-- Top bar -->
          <mat-toolbar color="primary" style="position:sticky;top:0;z-index:100;background: #6a4101;">
            <button *ngIf="isMobile" mat-icon-button aria-label="Open navigation" (click)="toggleMobileNav()">
              <mat-icon>menu</mat-icon>
            </button>
            <span>{{ pageTitle }}</span>
            <span class="spacer"></span>
            <span class="user-label">{{ user?.name }} ({{ user?.role | titlecase }})</span>
          </mat-toolbar>
          <router-outlet></router-outlet>
        </mat-sidenav-content>
      </mat-sidenav-container>
    </ng-template>
  `,
  styles: [`
    .active-nav { background: rgba(255,255,255,0.15) !important; border-left: 3px solid #fff; }
    mat-nav-list a { border-radius: 0 !important; }
    .app-shell { height: 100dvh; }
    .app-sidebar { width: 220px; background: #6a4101; }
    .user-label { font-size: 13px; opacity: 0.8; }
    @media (max-width: 600px) {
      .app-sidebar { width: min(280px, 82vw); }
      .user-label { max-width: 42vw; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
      mat-toolbar { gap: 6px; padding-inline: 8px; }
    }
  `],
})
export class AppComponent implements OnInit {
  isAuthPage = true;
  isMobile = window.innerWidth <= 760;
  mobileNavOpen = false;
  user: any = null;
  settings: any = { restaurantName: 'Restaurant POS', currencySymbol: '₹' };

  get pageTitle(): string {
    const titles: Record<string, string> = {
      '/dashboard': 'Dashboard',
      '/settings': 'Settings',
      '/orders': 'Order Management',
      '/kds': 'Kitchen Display',
      '/billing': 'Billing',
      '/tables': 'Tables',
      '/menu': 'Menu',
      '/users': 'User Management',
      '/reports': 'Reports',
      '/audit': 'Audit Logs',
    };
    const path = window.location.pathname;
    return Object.entries(titles).find(([k]) => path.startsWith(k))?.[1] || 'Restaurant POS';
  }

  constructor(
    private router: Router,
    private authService: AuthService,
    private appSettings: AppSettingsService,
    private socketService: SocketService,
    private cdr: ChangeDetectorRef,
  ) {}

  ngOnInit(): void {
    // Subscribe to settings changes
    this.appSettings.settings$.subscribe(s => {
      this.settings = s;
      this.cdr.markForCheck();
    });

    this.router.events.pipe(filter(e => e instanceof NavigationEnd)).subscribe((e: any) => {
      this.isAuthPage = e.url.startsWith('/auth') || e.url === '/';
      this.user = this.authService.getCurrentUser();
      this.cdr.markForCheck();
    });
    this.authService.currentUser$.subscribe(u => {
      this.user = u;
      if (u) {
        this.appSettings.load();
        this.socketService.connect();
      } else {
        this.socketService.disconnect();
      }
      this.cdr.markForCheck();
    });
  }

  @HostListener('window:resize')
  onResize(): void {
    this.isMobile = window.innerWidth <= 760;
    if (!this.isMobile) this.mobileNavOpen = false;
    this.cdr.markForCheck();
  }

  toggleMobileNav(): void { this.mobileNavOpen = !this.mobileNavOpen; }
  closeMobileNav(): void { if (this.isMobile) this.mobileNavOpen = false; }
  logout(): void { this.closeMobileNav(); this.authService.logout(); }
}
