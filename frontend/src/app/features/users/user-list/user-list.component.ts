import { Component, OnInit, ChangeDetectionStrategy, ChangeDetectorRef } from '@angular/core';
import { MatDialog } from '@angular/material/dialog';
import { MatSnackBar } from '@angular/material/snack-bar';
import { UserService } from '../user.service';
import { AuthService } from '../../../core/services/auth.service';
import { UserFormComponent } from '../user-form/user-form.component';
import { ConfirmDialogComponent } from '../../../shared/components/confirm-dialog/confirm-dialog.component';
import { PasswordResetDialogComponent } from '../password-reset-dialog/password-reset-dialog.component';

@Component({
  selector: 'app-user-list',
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl:'./userlist.html',
})
export class UserListComponent implements OnInit {
  users: any[] = [];
  loading = true;
  busyUserId: string | null = null;
  isSuperAdmin = false;
  cols = ['name', 'email', 'role', 'status', 'actions'];
  roleFilter = '';

  constructor(
    private userService: UserService,
    private authService: AuthService,
    private dialog: MatDialog,
    private snack: MatSnackBar,
    private cdr: ChangeDetectorRef,
  ) {}

  ngOnInit(): void {
    this.isSuperAdmin = this.authService.isSuperAdmin();
    if (this.isSuperAdmin) {
      this.cols = ['name', 'email', 'branch', 'role', 'status', 'actions'];
    }
    this.load();
  }

  load(): void {
    this.loading = true;
    this.cdr.markForCheck();
    const params: Record<string, string> = {};
    if (this.roleFilter) params['role'] = this.roleFilter;
    this.userService.getUsers(params).subscribe({
      next: res => {
        this.users = (res.data as any) || [];
        this.loading = false;
        this.cdr.markForCheck();
      },
      error: () => {
        this.loading = false;
        this.cdr.markForCheck();
      },
    });
  }

  openForm(user?: any): void {
    const ref = this.dialog.open(UserFormComponent, {
      width: '440px',
      maxWidth: 'calc(100vw - 32px)',
      data: user,
    });
    ref.afterClosed().subscribe(ok => { if (ok) this.load(); });
  }

  changePassword(user: any): void {
    const ref = this.dialog.open(PasswordResetDialogComponent, {
      width: '420px',
      maxWidth: 'calc(100vw - 32px)',
      data: user,
    });
    ref.afterClosed().subscribe(changed => {
      if (changed) this.snack.open('Password updated and existing sessions revoked', 'OK', { duration: 3500 });
    });
  }

  deactivate(user: any): void {
    const ref = this.dialog.open(ConfirmDialogComponent, {
      data: { title: 'Deactivate User', message: `Deactivate ${user.name}?`, confirmLabel: 'Deactivate' },
    });
    ref.afterClosed().subscribe(ok => {
      if (ok) {
        this.busyUserId = user._id;
        this.cdr.markForCheck();
        this.userService.deactivateUser(user._id).subscribe({
          next: () => {
            this.busyUserId = null;
            this.snack.open('User deactivated', 'OK', { duration: 3000 });
            this.load();
          },
          error: () => {
            this.busyUserId = null;
            this.cdr.markForCheck();
          },
        });
      }
    });
  }

  delete(user: any): void {
    const ref = this.dialog.open(ConfirmDialogComponent, {
      data: { title: 'Delete User', message: `Permanently delete ${user.name}?` },
    });
    ref.afterClosed().subscribe(ok => {
      if (ok) {
        this.busyUserId = user._id;
        this.cdr.markForCheck();
        this.userService.deleteUser(user._id).subscribe({
          next: () => {
            this.busyUserId = null;
            this.snack.open('User deleted', 'OK', { duration: 3000 });
            this.load();
          },
          error: () => {
            this.busyUserId = null;
            this.cdr.markForCheck();
          },
        });
      }
    });
  }
}
