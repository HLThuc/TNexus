import { UserModule } from '@/users/user.module';
import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { DashboardController } from './dashboard.controller';
import { DashboardService } from './dashboard.service';
import { CustomDashboard } from './entities/custom-dashboard.entity';
import { Dashboard } from './entities/dashboard.entity';
import { PresetDashboard } from './entities/preset-dashboard.entity';

@Module({
  imports: [TypeOrmModule.forFeature([Dashboard, CustomDashboard, PresetDashboard]), UserModule],
  controllers: [DashboardController],
  providers: [DashboardService],
})
export class DashboardModule {}
