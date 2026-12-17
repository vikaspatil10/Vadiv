import { Component, OnInit, ChangeDetectionStrategy, inject, signal } from '@angular/core';
import { Router } from '@angular/router';
import { ButtonModule } from 'primeng/button';
import { CardModule } from 'primeng/card';
import { DialogService } from 'primeng/dynamicdialog';
import { TableModule } from 'primeng/table';
import { TagModule } from 'primeng/tag';
import { TooltipModule } from 'primeng/tooltip';
import { BranchService } from '../branch.service';
import { AuthService } from '../../../core/services/auth.service';
import { SocketService } from '../../../core/services/socket.service';
import { AppSettingsService } from '../../../core/services/app-settings.service';
import { ToastService } from '../../../core/services/toast.service';
import { BranchFormComponent } from '../branch-form/branch-form.component';
import { ConfirmDialogComponent } from '../../../shared/components/confirm-dialog/confirm-dialog.component';
import { LoadingSpinnerComponent } from '../../../shared/components/loading-spinner/loading-spinner.component';
import { StatusBadgeComponent } from '../../../shared/components/status-badge/status-badge.component';
import { Branch } from '../../../core/models/user.model';

@Component({
  selector: 'app-branch-list',
  standalone: true,
  imports: [
    ButtonModule,
    CardModule,
    TableModule,
    TagModule,
    TooltipModule,
    LoadingSpinnerComponent,
    StatusBadgeComponent,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './branch-list.component.html',
  styleUrls: ['./branch-list.component.scss'],
})
export class BranchListComponent implements OnInit {
  private readonly branchService = inject(BranchService);
  private readonly authService = inject(AuthService);
  private readonly socketService = inject(SocketService);
  private readonly appSettings = inject(AppSettingsService);
  private readonly router = inject(Router);
  private readonly dialog = inject(DialogService);
  private readonly toast = inject(ToastService);

  readonly branches = signal<Branch[]>([]);
  readonly loading = signal(true);
  readonly busyBranchId = signal<string | null>(null);
  readonly activeBranchId = this.authService.activeBranchId;

  ngOnInit(): void {
    this.load();
  }

  load(): void {
    this.loading.set(true);
    this.branchService.getBranches().subscribe({
      next: res => {
        this.branches.set(res.data || []);
        this.loading.set(false);
        this.authService.loadBranches().subscribe();
      },
      error: () => this.loading.set(false),
    });
  }

  switchToBranch(branch: Branch): void {
    this.authService.setActiveBranch(branch._id);
    this.socketService.switchBranch(branch._id);
    this.appSettings.reload();
    this.toast.success(`Switched to ${branch.name} (${branch.code})`);
    this.router.navigate(['/orders']);
  }

  openForm(branch?: Branch): void {
    const ref = this.dialog.open(BranchFormComponent, {
      header: branch ? 'Edit Branch' : 'Add Branch',
      width: '480px',
      modal: true,
      dismissableMask: true,
      data: branch,
    });
    ref?.onClose.subscribe(ok => {
      if (ok) {
        this.toast.success(branch ? 'Branch updated' : 'Branch created');
        this.load();
      }
    });
  }

  delete(branch: Branch): void {
    const ref = this.dialog.open(ConfirmDialogComponent, {
      header: 'Delete Branch',
      width: '400px',
      modal: true,
      data: {
        title: 'Delete Branch',
        message: `Deactivate and remove ${branch.name} (${branch.code})?`,
      },
    });
    ref?.onClose.subscribe(ok => {
      if (!ok) return;
      this.busyBranchId.set(branch._id);
      this.branchService.deleteBranch(branch._id).subscribe({
        next: () => {
          this.busyBranchId.set(null);
          this.toast.success('Branch removed');
          this.load();
        },
        error: () => this.busyBranchId.set(null),
      });
    });
  }
}
