import { Component, OnInit, ChangeDetectionStrategy, ChangeDetectorRef } from '@angular/core';
import { MatDialog } from '@angular/material/dialog';
import { MatSnackBar } from '@angular/material/snack-bar';
import { UserService } from '../user.service';
import { UserFormComponent } from '../user-form/user-form.component';
import { ConfirmDialogComponent } from '../../../shared/components/confirm-dialog/confirm-dialog.component';
import { PasswordResetDialogComponent } from '../password-reset-dialog/password-reset-dialog.component';

@Component({
  selector: 'app-user-list',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div style="padding:24px">
      <div style="display:flex;align-items:center;margin-bottom:16px">
        <h2 style="margin:0">Users</h2>
        <span class="spacer"></span>
        <mat-form-field appearance="outline" style="width:140px;margin-right:8px">
          <mat-label>Role</mat-label>
          <mat-select [(ngModel)]="roleFilter" (ngModelChange)="load()">
            <mat-option value="">All</mat-option>
            <mat-option value="admin">Admin</mat-option>
            <mat-option value="waiter">Waiter</mat-option>
            <mat-option value="chef">Chef</mat-option>
            <mat-option value="counter_staff">Counter Staff</mat-option>
          </mat-select>
        </mat-form-field>
        <button mat-raised-button color="primary" (click)="openForm()">
          <mat-icon>person_add</mat-icon> Add User
        </button>
      </div>

      <mat-table [dataSource]="users">
        <ng-container matColumnDef="name">
          <mat-header-cell *matHeaderCellDef>Name</mat-header-cell>
          <mat-cell *matCellDef="let u">{{ u.name }}</mat-cell>
        </ng-container>
        <ng-container matColumnDef="email">
          <mat-header-cell *matHeaderCellDef>Email</mat-header-cell>
          <mat-cell *matCellDef="let u">{{ u.email }}</mat-cell>
        </ng-container>
        <ng-container matColumnDef="role">
          <mat-header-cell *matHeaderCellDef>Role</mat-header-cell>
          <mat-cell *matCellDef="let u"><app-status-badge [status]="u.role?.name || u.role"></app-status-badge></mat-cell>
        </ng-container>
        <ng-container matColumnDef="status">
          <mat-header-cell *matHeaderCellDef>Status</mat-header-cell>
          <mat-cell *matCellDef="let u"><app-status-badge [status]="u.isActive ? 'active' : 'inactive'"></app-status-badge></mat-cell>
        </ng-container>
        <ng-container matColumnDef="actions">
          <mat-header-cell *matHeaderCellDef>Actions</mat-header-cell>
          <mat-cell *matCellDef="let u">
            <button mat-icon-button (click)="openForm(u)" matTooltip="Edit"><mat-icon>edit</mat-icon></button>
            <button mat-icon-button (click)="changePassword(u)" matTooltip="Change password"><mat-icon>key</mat-icon></button>
            <button mat-icon-button (click)="deactivate(u)" matTooltip="Deactivate" [disabled]="!u.isActive"><mat-icon>block</mat-icon></button>
            <button mat-icon-button color="warn" (click)="delete(u)" matTooltip="Delete"><mat-icon>delete</mat-icon></button>
          </mat-cell>
        </ng-container>
        <mat-header-row *matHeaderRowDef="cols"></mat-header-row>
        <mat-row *matRowDef="let row; columns: cols"></mat-row>
      </mat-table>
      <mat-paginator [pageSize]="20" [pageSizeOptions]="[10,20,50]"></mat-paginator>
    </div>
  `,
})
export class UserListComponent implements OnInit {
  users: any[] = [];
  cols = ['name', 'email', 'role', 'status', 'actions'];
  roleFilter = '';

  constructor(
    private userService: UserService,
    private dialog: MatDialog,
    private snack: MatSnackBar,
    private cdr: ChangeDetectorRef,
  ) {}

  ngOnInit(): void { this.load(); }

  load(): void {
    const params: Record<string, string> = {};
    if (this.roleFilter) params['role'] = this.roleFilter;
    this.userService.getUsers(params).subscribe(res => {
      this.users = (res.data as any) || [];
      this.cdr.markForCheck();
    });
  }

  openForm(user?: any): void {
    const ref = this.dialog.open(UserFormComponent, { width: '440px', data: user });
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
      if (ok) this.userService.deactivateUser(user._id).subscribe(() => { this.snack.open('User deactivated', 'OK', { duration: 3000 }); this.load(); });
    });
  }

  delete(user: any): void {
    const ref = this.dialog.open(ConfirmDialogComponent, {
      data: { title: 'Delete User', message: `Permanently delete ${user.name}?` },
    });
    ref.afterClosed().subscribe(ok => {
      if (ok) this.userService.deleteUser(user._id).subscribe(() => { this.snack.open('User deleted', 'OK', { duration: 3000 }); this.load(); });
    });
  }
}
