import { Component, OnInit, ChangeDetectionStrategy, ChangeDetectorRef } from '@angular/core';
import { Router } from '@angular/router';
import { MatDialog } from '@angular/material/dialog';
import { MatSnackBar } from '@angular/material/snack-bar';
import { BranchService } from '../branch.service';
import { AuthService } from '../../../core/services/auth.service';
import { SocketService } from '../../../core/services/socket.service';
import { AppSettingsService } from '../../../core/services/app-settings.service';
import { BranchFormComponent } from '../branch-form/branch-form.component';
import { ConfirmDialogComponent } from '../../../shared/components/confirm-dialog/confirm-dialog.component';
import { Branch } from '../../../core/models/user.model';

@Component({
  selector: 'app-branch-list',
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './branch-list.component.html',
  styleUrls: ['./branch-list.component.scss'],
})
export class BranchListComponent implements OnInit {
  branches: Branch[] = [];
  loading = true;
  busyBranchId: string | null = null;
  activeBranchId: string | null = null;
  cols = ['code', 'name', 'address', 'status', 'actions'];

  constructor(
    private branchService: BranchService,
    private authService: AuthService,
    private socketService: SocketService,
    private appSettings: AppSettingsService,
    private router: Router,
    private dialog: MatDialog,
    private snack: MatSnackBar,
    private cdr: ChangeDetectorRef,
  ) {}

  ngOnInit(): void {
    this.authService.activeBranchId$.subscribe(id => {
      this.activeBranchId = id;
      this.cdr.markForCheck();
    });
    this.load();
  }

  load(): void {
    this.loading = true;
    this.cdr.markForCheck();
    this.branchService.getBranches().subscribe({
      next: res => {
        this.branches = res.data || [];
        this.loading = false;
        this.authService.loadBranches().subscribe();
        this.cdr.markForCheck();
      },
      error: () => {
        this.loading = false;
        this.cdr.markForCheck();
      },
    });
  }

  switchToBranch(branch: Branch): void {
    this.authService.setActiveBranch(branch._id);
    this.socketService.switchBranch(branch._id);
    this.appSettings.reload();
    this.snack.open(`Switched to ${branch.name} (${branch.code})`, 'OK', { duration: 2500 });
    this.router.navigate(['/dashboard']);
  }

  openForm(branch?: Branch): void {
    const ref = this.dialog.open(BranchFormComponent, {
      width: '480px',
      maxWidth: 'calc(100vw - 32px)',
      data: branch,
    });
    ref.afterClosed().subscribe(ok => {
      if (ok) {
        this.snack.open(branch ? 'Branch updated' : 'Branch created', 'OK', { duration: 3000 });
        this.load();
      }
    });
  }

  delete(branch: Branch): void {
    const ref = this.dialog.open(ConfirmDialogComponent, {
      data: {
        title: 'Delete Branch',
        message: `Deactivate and remove ${branch.name} (${branch.code})?`,
      },
    });
    ref.afterClosed().subscribe(ok => {
      if (ok) {
        this.busyBranchId = branch._id;
        this.cdr.markForCheck();
        this.branchService.deleteBranch(branch._id).subscribe({
          next: () => {
            this.busyBranchId = null;
            this.snack.open('Branch removed', 'OK', { duration: 3000 });
            this.load();
          },
          error: () => {
            this.busyBranchId = null;
            this.cdr.markForCheck();
          },
        });
      }
    });
  }
}
