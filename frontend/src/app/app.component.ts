import { Component, HostListener, computed, effect, inject, signal, untracked, ChangeDetectionStrategy } from '@angular/core';
import { CommonModule, NgTemplateOutlet, TitleCasePipe } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Router, NavigationEnd, RouterOutlet, RouterLink, RouterLinkActive } from '@angular/router';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { filter } from 'rxjs/operators';
import { DialogService } from 'primeng/dynamicdialog';
import { ButtonModule } from 'primeng/button';
import { DrawerModule } from 'primeng/drawer';
import { ProgressBarModule } from 'primeng/progressbar';
import { SelectModule } from 'primeng/select';
import { ToastModule } from 'primeng/toast';
import { TooltipModule } from 'primeng/tooltip';
import { AuthService } from './core/services/auth.service';
import { AppSettingsService } from './core/services/app-settings.service';
import { LoadingService } from './core/services/loading.service';
import { OrderChangeRequestService } from './core/services/order-change-request.service';
import { SocketService } from './core/services/socket.service';
import { ToastService } from './core/services/toast.service';
import { ChangePasswordDialogComponent } from './shared/components/change-password-dialog/change-password-dialog.component';
import { ChangeRequestsQueueDialogComponent } from './shared/components/change-requests-queue-dialog/change-requests-queue-dialog.component';
import { PrinterSettingsDialogComponent } from './shared/components/printer-settings-dialog/printer-settings-dialog.component';

const ROUTE_TITLES: ReadonlyArray<readonly [string, string]> = [
  ['/branches', 'Branches'],
  ['/dashboard', 'Dashboard'],
  ['/settings', 'Settings'],
  ['/orders/new', 'Tables'],
  ['/orders', 'All Orders'],
  ['/kds', 'Kitchen'],
  ['/billing', 'Billing'],
  ['/tables', 'Add Table'],
  ['/menu', 'Menu'],
  ['/users', 'Users'],
  ['/reports', 'Reports'],
  ['/audit', 'Audit Logs'],
];

@Component({
  selector: 'app-root',
  standalone: true,
  imports: [
    CommonModule,
    NgTemplateOutlet,
    TitleCasePipe,
    FormsModule,
    RouterOutlet,
    RouterLink,
    RouterLinkActive,
    ButtonModule,
    DrawerModule,
    ProgressBarModule,
    SelectModule,
    ToastModule,
    TooltipModule,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './app.component.html',
  styleUrls: ['./app.component.scss'],
})
export class AppComponent {
  private readonly router = inject(Router);
  private readonly authService = inject(AuthService);
  private readonly appSettings = inject(AppSettingsService);
  private readonly loadingService = inject(LoadingService);
  private readonly changeReqService = inject(OrderChangeRequestService);
  private readonly socketService = inject(SocketService);
  private readonly dialog = inject(DialogService);
  private readonly toast = inject(ToastService);

  readonly pendingChangeCount = this.changeReqService.pendingCount;
  private notifyAudioCtx: AudioContext | null = null;

  readonly isAuthPage = signal(true);
  readonly isMobile = signal(window.innerWidth <= 960);
  readonly isCompactToolbar = signal(window.innerWidth <= 600);
  readonly mobileNavOpen = signal(false);
  readonly currentPath = signal(window.location.pathname);

  readonly loading = this.loadingService.loading;
  readonly user = this.authService.currentUser;
  readonly branches = this.authService.branches;
  readonly activeBranchId = this.authService.activeBranchId;
  readonly activeBranchLabel = this.authService.activeBranchName;
  readonly settings = this.appSettings.settings;

  readonly isAdminOrSuper = computed(() => {
    const role = this.user()?.role;
    return role === 'admin' || role === 'super_admin';
  });

  readonly isAdminOrCounter = computed(() => {
    const role = this.user()?.role;
    return role === 'admin' || role === 'super_admin' || role === 'counter_staff';
  });

  readonly pageTitle = computed(() => {
    const path = this.currentPath();
    return ROUTE_TITLES.find(([prefix]) => path.startsWith(prefix))?.[1] || 'Vadhiv Akkha Masoor';
  });

  constructor() {
    this.router.events.pipe(
      filter((e): e is NavigationEnd => e instanceof NavigationEnd),
      takeUntilDestroyed(),
    ).subscribe(e => {
      const url = e.urlAfterRedirects || e.url || '';
      this.currentPath.set(url);
      this.isAuthPage.set(url.startsWith('/auth') || url === '/');
    });

    effect(() => {
      const u = this.user();
      untracked(() => {
        if (u?.role === 'super_admin') {
          this.authService.loadBranches().subscribe();
        } else if (!u) {
          this.socketService.disconnect();
        }
      });
    });

    effect(() => {
      const u = this.user();
      const branchId = this.activeBranchId();
      if (u && branchId) {
        untracked(() => {
          this.appSettings.load();
          this.socketService.connect();
          if (u.role === 'admin' || u.role === 'super_admin') {
            this.changeReqService.refreshPendingCount();
          }
        });
      }
    });

    this.socketService.on<{ request: any }>('order:change_requested').pipe(
      takeUntilDestroyed(),
    ).subscribe(({ request }) => {
      if (this.isAdminOrSuper()) {
        this.changeReqService.refreshPendingCount();
        this.playChangeRequestSound();
        this.toast.info(`Change request on ${request?.orderNumber || 'order'} from ${request?.requestedByName || 'Waiter'}`);
      }
    });

    this.socketService.on('order:change_resolved').pipe(
      takeUntilDestroyed(),
    ).subscribe(() => {
      if (this.isAdminOrSuper()) {
        this.changeReqService.refreshPendingCount();
      }
    });
  }

  private branchReloadSeq = 0;
  private originalShouldReuseRoute: typeof this.router.routeReuseStrategy.shouldReuseRoute | null = null;

  onBranchChange(branchId: string): void {
    this.authService.setActiveBranch(branchId);
    this.socketService.switchBranch(branchId);
    this.appSettings.reload();

    const currentUrl = this.router.url;
    if (!currentUrl.startsWith('/branches')) {
      const seq = ++this.branchReloadSeq;
      if (!this.originalShouldReuseRoute) {
        this.originalShouldReuseRoute = this.router.routeReuseStrategy.shouldReuseRoute.bind(this.router.routeReuseStrategy);
      }
      this.router.routeReuseStrategy.shouldReuseRoute = () => false;
      this.router.onSameUrlNavigation = 'reload';
      this.router.navigateByUrl(currentUrl).finally(() => {
        if (this.branchReloadSeq === seq && this.originalShouldReuseRoute) {
          this.router.routeReuseStrategy.shouldReuseRoute = this.originalShouldReuseRoute;
          this.originalShouldReuseRoute = null;
          this.router.onSameUrlNavigation = 'ignore';
        }
      });
    }
  }

  @HostListener('window:resize')
  onResize(): void {
    const w = window.innerWidth;
    const mobile = w <= 960;
    this.isMobile.set(mobile);
    this.isCompactToolbar.set(w <= 600);
    if (!mobile) this.mobileNavOpen.set(false);
  }

  toggleMobileNav(): void { this.mobileNavOpen.update(v => !v); }
  closeMobileNav(): void { if (this.isMobile()) this.mobileNavOpen.set(false); }

  goToTables(): void {
    this.closeMobileNav();
    const url = this.router.url.split('?')[0];
    if (url === '/orders/new') {
      const seq = ++this.branchReloadSeq;
      if (!this.originalShouldReuseRoute) {
        this.originalShouldReuseRoute = this.router.routeReuseStrategy.shouldReuseRoute.bind(this.router.routeReuseStrategy);
      }
      this.router.routeReuseStrategy.shouldReuseRoute = () => false;
      this.router.onSameUrlNavigation = 'reload';
      this.router.navigate(['/orders/new']).finally(() => {
        if (this.branchReloadSeq === seq && this.originalShouldReuseRoute) {
          this.router.routeReuseStrategy.shouldReuseRoute = this.originalShouldReuseRoute;
          this.originalShouldReuseRoute = null;
          this.router.onSameUrlNavigation = 'ignore';
        }
      });
    } else {
      this.router.navigate(['/orders/new']);
    }
  }

  private playChangeRequestSound(): void {
    if (localStorage.getItem('notify_sound') === 'off') return;
    try {
      if (!this.notifyAudioCtx || this.notifyAudioCtx.state === 'closed') {
        this.notifyAudioCtx = new AudioContext();
      }
      const ctx = this.notifyAudioCtx;
      if (ctx.state === 'suspended') {
        ctx.resume().catch(() => { /* ignore autoplay restriction */ });
      }
      const now = ctx.currentTime;
      [660, 880].forEach((freq, i) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.value = freq;
        gain.gain.setValueAtTime(0.18, now + i * 0.16);
        gain.gain.exponentialRampToValueAtTime(0.001, now + i * 0.16 + 0.18);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(now + i * 0.16);
        osc.stop(now + i * 0.16 + 0.18);
      });
    } catch { /* ignore */ }
  }

  openChangeRequests(): void {
    this.closeMobileNav();
    this.dialog.open(ChangeRequestsQueueDialogComponent, {
      header: 'Order Change Requests',
      width: '520px',
      modal: true,
      dismissableMask: true,
    });
  }

  openPrinterSettings(): void {
    this.closeMobileNav();
    this.dialog.open(PrinterSettingsDialogComponent, {
      header: 'Thermal Printer Setup (This Device)',
      width: '460px',
      modal: true,
      dismissableMask: true,
    });
  }

  openChangePassword(): void {
    this.closeMobileNav();
    const ref = this.dialog.open(ChangePasswordDialogComponent, {
      header: 'Change My Password',
      width: '420px',
      modal: true,
      dismissableMask: true,
    });
    ref?.onClose.subscribe(changed => {
      if (changed) {
        this.toast.success('Password updated successfully');
      }
    });
  }

  logout(): void {
    this.closeMobileNav();
    this.authService.logout();
  }
}
