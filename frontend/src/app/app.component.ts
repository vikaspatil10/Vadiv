import { Component, HostListener, OnInit, ChangeDetectionStrategy, ChangeDetectorRef } from '@angular/core';
import { Router, NavigationEnd } from '@angular/router';
import { MatDialog } from '@angular/material/dialog';
import { MatSnackBar } from '@angular/material/snack-bar';
import { filter } from 'rxjs/operators';
import { AuthService } from './core/services/auth.service';
import { AppSettingsService } from './core/services/app-settings.service';
import { LoadingService } from './core/services/loading.service';
import { SocketService } from './core/services/socket.service';
import { Branch, User } from './core/models/user.model';
import { ChangePasswordDialogComponent } from './shared/components/change-password-dialog/change-password-dialog.component';
import { PrinterSettingsDialogComponent } from './shared/components/printer-settings-dialog/printer-settings-dialog.component';

@Component({
  selector: 'app-root',
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './app.component.html',
  styleUrls: ['./app.component.scss'],
})
export class AppComponent implements OnInit {
  isAuthPage = true;
  isMobile = window.innerWidth <= 960;
  mobileNavOpen = false;
  user: User | null = null;
  branches: Branch[] = [];
  activeBranchId: string | null = null;
  settings: any = { restaurantName: 'Restaurant POS', currencySymbol: '₹' };
  loading$ = this.loadingService.loading$;

  get isAdminOrSuper(): boolean {
    return this.user?.role === 'admin' || this.user?.role === 'super_admin';
  }

  get isAdminOrCounter(): boolean {
    return this.isAdminOrSuper || this.user?.role === 'counter_staff';
  }

  get activeBranchLabel(): string {
    return this.authService.getActiveBranchName();
  }

  get pageTitle(): string {
    const titles: Record<string, string> = {
      '/branches': 'Branches',
      '/dashboard': 'Dashboard',
      '/settings': 'Settings',
      '/orders/new': 'New Order',
      '/orders': 'Orders',
      '/kds': 'Kitchen',
      '/billing': 'Billing',
      '/tables': 'Tables',
      '/menu': 'Menu',
      '/users': 'Users',
      '/reports': 'Reports',
      '/audit': 'Audit Logs',
    };
    const path = this.router.url || window.location.pathname;
    return Object.entries(titles).find(([k]) => path.startsWith(k))?.[1] || 'Restaurant POS';
  }

  constructor(
    private router: Router,
    private authService: AuthService,
    private appSettings: AppSettingsService,
    private loadingService: LoadingService,
    private socketService: SocketService,
    private dialog: MatDialog,
    private snack: MatSnackBar,
    private cdr: ChangeDetectorRef,
  ) {}

  ngOnInit(): void {
    this.appSettings.settings$.subscribe(s => {
      this.settings = s;
      this.cdr.markForCheck();
    });

    this.router.events.pipe(filter(e => e instanceof NavigationEnd)).subscribe((e: any) => {
      const url = e.urlAfterRedirects || e.url || '';
      this.isAuthPage = url.startsWith('/auth') || url === '/';
      this.user = this.authService.getCurrentUser();
      this.cdr.markForCheck();
    });

    this.authService.branches$.subscribe(branches => {
      this.branches = branches;
      this.cdr.markForCheck();
    });

    this.authService.activeBranchId$.subscribe(branchId => {
      this.activeBranchId = branchId;
      if (branchId && this.authService.getCurrentUser()) {
        this.appSettings.load();
        this.socketService.connect();
      }
      this.cdr.markForCheck();
    });

    this.authService.currentUser$.subscribe(u => {
      this.user = u;
      if (u) {
        if (u.role === 'super_admin') {
          this.authService.loadBranches().subscribe();
        }
        if (this.authService.getActiveBranchId()) {
          this.appSettings.load();
          this.socketService.connect();
        }
      } else {
        this.socketService.disconnect();
      }
      this.cdr.markForCheck();
    });
  }

  onBranchChange(branchId: string): void {
    this.authService.setActiveBranch(branchId);
    this.socketService.switchBranch(branchId);
    this.appSettings.reload();

    const currentUrl = this.router.url;
    if (!currentUrl.startsWith('/branches')) {
      const prevReuse = this.router.routeReuseStrategy.shouldReuseRoute;
      this.router.routeReuseStrategy.shouldReuseRoute = () => false;
      this.router.onSameUrlNavigation = 'reload';
      this.router.navigateByUrl(currentUrl).finally(() => {
        this.router.routeReuseStrategy.shouldReuseRoute = prevReuse;
        this.router.onSameUrlNavigation = 'ignore';
      });
    }
  }

  @HostListener('window:resize')
  onResize(): void {
    this.isMobile = window.innerWidth <= 960;
    if (!this.isMobile) this.mobileNavOpen = false;
    this.cdr.markForCheck();
  }

  toggleMobileNav(): void { this.mobileNavOpen = !this.mobileNavOpen; }
  closeMobileNav(): void { if (this.isMobile) this.mobileNavOpen = false; }
  openPrinterSettings(): void {
    this.closeMobileNav();
    this.dialog.open(PrinterSettingsDialogComponent, {
      width: '460px',
      maxWidth: 'calc(100vw - 32px)',
    });
  }
  openChangePassword(): void {
    this.closeMobileNav();
    const ref = this.dialog.open(ChangePasswordDialogComponent, {
      width: '420px',
      maxWidth: 'calc(100vw - 32px)',
    });
    ref.afterClosed().subscribe(changed => {
      if (changed) {
        this.snack.open('Password updated successfully', 'OK', { duration: 3500 });
      }
    });
  }
  logout(): void { this.closeMobileNav(); this.authService.logout(); }
}
