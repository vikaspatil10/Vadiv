import { Component, OnInit, ChangeDetectionStrategy, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ButtonModule } from 'primeng/button';
import { CardModule } from 'primeng/card';
import { DialogService } from 'primeng/dynamicdialog';
import { PaginatorModule, PaginatorState } from 'primeng/paginator';
import { SelectModule } from 'primeng/select';
import { TableModule } from 'primeng/table';
import { TooltipModule } from 'primeng/tooltip';
import { UserService } from '../user.service';
import { AuthService } from '../../../core/services/auth.service';
import { ToastService } from '../../../core/services/toast.service';
import { UserFormComponent } from '../user-form/user-form.component';
import { ConfirmDialogComponent } from '../../../shared/components/confirm-dialog/confirm-dialog.component';
import { PasswordResetDialogComponent } from '../password-reset-dialog/password-reset-dialog.component';
import { LoadingSpinnerComponent } from '../../../shared/components/loading-spinner/loading-spinner.component';
import { StatusBadgeComponent } from '../../../shared/components/status-badge/status-badge.component';

@Component({
  selector: 'app-user-list',
  standalone: true,
  imports: [
    FormsModule,
    ButtonModule,
    CardModule,
    PaginatorModule,
    SelectModule,
    TableModule,
    TooltipModule,
    LoadingSpinnerComponent,
    StatusBadgeComponent,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './userlist.html',
  styleUrls: ['./user-list.component.scss'],
})
export class UserListComponent implements OnInit {
  private readonly userService = inject(UserService);
  private readonly authService = inject(AuthService);
  private readonly dialog = inject(DialogService);
  private readonly toast = inject(ToastService);

  readonly users = signal<any[]>([]);
  readonly loading = signal(true);
  readonly busyUserId = signal<string | null>(null);
  readonly first = signal(0);
  readonly rowsPerPage = signal(20);
  readonly pagedUsers = computed(() =>
    this.users().slice(this.first(), this.first() + this.rowsPerPage()),
  );
  readonly isSuperAdmin = this.authService.isSuperAdminSignal;
  readonly roleFilterOptions = computed(() => [
    { label: 'All Roles', value: '' },
    ...(this.isSuperAdmin() ? [{ label: 'Super Admin', value: 'super_admin' }] : []),
    { label: 'Admin', value: 'admin' },
    { label: 'Waiter', value: 'waiter' },
    { label: 'Chef', value: 'chef' },
    { label: 'Counter Staff', value: 'counter_staff' },
  ]);
  roleFilter = '';

  ngOnInit(): void {
    this.load();
  }

  load(): void {
    this.loading.set(true);
    const params: Record<string, string> = {};
    if (this.roleFilter) params['role'] = this.roleFilter;
    this.userService.getUsers(params).subscribe({
      next: res => {
        this.first.set(0);
        this.users.set((res.data as any) || []);
        this.loading.set(false);
      },
      error: () => this.loading.set(false),
    });
  }

  onPage(event: PaginatorState): void {
    this.first.set(event.first ?? 0);
    this.rowsPerPage.set(event.rows ?? 20);
  }

  openForm(user?: any): void {
    const ref = this.dialog.open(UserFormComponent, {
      header: user ? 'Edit User' : 'Add User',
      width: '440px',
      modal: true,
      dismissableMask: true,
      data: user,
    });
    ref?.onClose.subscribe(ok => { if (ok) this.load(); });
  }

  changePassword(user: any): void {
    const ref = this.dialog.open(PasswordResetDialogComponent, {
      header: 'Change password',
      width: '420px',
      modal: true,
      dismissableMask: true,
      data: user,
    });
    ref?.onClose.subscribe(changed => {
      if (changed) this.toast.success('Password updated and existing sessions revoked');
    });
  }

  deactivate(user: any): void {
    const ref = this.dialog.open(ConfirmDialogComponent, {
      header: 'Deactivate User',
      width: '380px',
      modal: true,
      data: { title: 'Deactivate User', message: `Deactivate ${user.name}?`, confirmLabel: 'Deactivate' },
    });
    ref?.onClose.subscribe(ok => {
      if (!ok) return;
      this.busyUserId.set(user._id);
      this.userService.deactivateUser(user._id).subscribe({
        next: () => {
          this.busyUserId.set(null);
          this.toast.success('User deactivated');
          this.load();
        },
        error: () => this.busyUserId.set(null),
      });
    });
  }

  delete(user: any): void {
    const ref = this.dialog.open(ConfirmDialogComponent, {
      header: 'Delete User',
      width: '380px',
      modal: true,
      data: { title: 'Delete User', message: `Permanently delete ${user.name}?` },
    });
    ref?.onClose.subscribe(ok => {
      if (!ok) return;
      this.busyUserId.set(user._id);
      this.userService.deleteUser(user._id).subscribe({
        next: () => {
          this.busyUserId.set(null);
          this.toast.success('User deleted');
          this.load();
        },
        error: () => this.busyUserId.set(null),
      });
    });
  }
}
