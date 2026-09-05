import { ForbiddenException, Injectable, NotFoundException } from "@nestjs/common";
import { CreateRuleDto, UpdateRuleDto } from "./rule.dto";
import { CurrentUserDto } from "@/users/user.dto";
import { DeviceService } from "@/devices/device.service";
import { InjectDataSource, InjectRepository } from "@nestjs/typeorm";
import { Rule } from "./entities/rule.entity";
import { Repository } from "typeorm";
import { RuleAction } from "./entities/rule-action.entity";
import { DataSource } from "typeorm/browser";
import { UserService } from "@/users/user.service";
import { RuleActionTypeEnum, RuleConditionTypeEnum } from "./rule.data";

@Injectable()
export class RuleService {
    constructor(
        @InjectRepository(Rule)
        private ruleRepository: Repository<Rule>,
        @InjectRepository(RuleAction)
        private ruleActionRepository: Repository<RuleAction>,
        @InjectDataSource()
        private dataSource: DataSource,
        private deviceService: DeviceService,
        private userService: UserService,
    ) {}

    async createNewRule(payload: CreateRuleDto, currentUser: CurrentUserDto): Promise<Rule> {
        await this.userService.validateUserManager(currentUser, payload.userId);
        return await this.dataSource.transaction(async (manager) => {
            if (payload.condition.type === RuleConditionTypeEnum.THRESHOLD) {
                const ruleCondition = payload.condition;
                await this.deviceService.validateDeviceOwnership(ruleCondition.deviceId, currentUser);
            }
            const newRule = manager.create(Rule, {
                userId: payload.userId,
                name: payload.name,
                condition: payload.condition,
                maxInterval: payload.maxInterval,
            });
            const ruleActionRcordAsync = payload.ruleActions.map(async (ruleAction, index) => {
                if (ruleAction.actionType === RuleActionTypeEnum.SET_DATA) {
                    const actionConfig = ruleAction.actionConfig;
                    this.deviceService.validateDeviceOwnership(actionConfig.deviceId, currentUser);
                }
                return manager.create(RuleAction, {
                    actionType: ruleAction.actionType,
                    subCondition: ruleAction.subCondition,
                    actionConfig: ruleAction.actionConfig,
                    executionOrder: index,
                });
            });
            const ruleActionRecords = await Promise.all(ruleActionRcordAsync);
            const newRuleSaved = await manager.save(newRule);
            if (ruleActionRecords.length > 0) {
                await manager.insert(RuleAction, ruleActionRecords.map(action => {
                    action.ruleId = newRuleSaved.id;
                    return action;
                }));
            }
            newRuleSaved.ruleActions = ruleActionRecords;
            return newRuleSaved;
        });
    }

    async getRuleById(id: string, currentUser?: CurrentUserDto): Promise<Rule> {
        if (currentUser) {
            await this.validateRuleOwnership(id, currentUser);
        }
        const rule = await this.ruleRepository
            .createQueryBuilder('rule')
            .leftJoinAndSelect('rule.ruleActions', 'actions')
            .where('rule.id = :id', { id })
            .getOne();
        if (!rule) {
            throw new NotFoundException('rule not found');
        }
        return rule;
    }

    async getRulesByUserId(userId: string|undefined, currentUser: CurrentUserDto): Promise<Rule[]> {
        if (userId) {
            await this.userService.validateUserManager(currentUser, userId);
        }
        return await this.ruleRepository
            .createQueryBuilder('rule')
            .leftJoinAndSelect('rule.ruleActions', 'actions')
            .where('rule.userId = :userId', { userId: userId || currentUser.id })
            .getMany();
    }

    async updateRule(id: string, payload: UpdateRuleDto, currentUser: CurrentUserDto): Promise<Rule> {
        await this.userService.validateUserManager(currentUser, payload.userId);
        return await this.dataSource.transaction(async (manager) => {
            if (payload.condition.type === RuleConditionTypeEnum.THRESHOLD) {
                const ruleCondition = payload.condition;
                await this.deviceService.validateDeviceOwnership(ruleCondition.deviceId, currentUser);
            }
            await manager.delete(RuleAction, {
                ruleId: id,
            });
            const updatedRule = await manager.save(Rule, {
                id: id,
                userId: payload.userId,
                name: payload.name,
                condition: payload.condition,
                maxInterval: payload.maxInterval,
            });
            const ruleActionRcordAsync = payload.ruleActions.map(async (ruleAction, index) => {
                if (ruleAction.actionType === RuleActionTypeEnum.SET_DATA) {
                    const actionConfig = ruleAction.actionConfig;
                    this.deviceService.validateDeviceOwnership(actionConfig.deviceId, currentUser);
                }
                return manager.create(RuleAction, {
                    ruleId: updatedRule.id,
                    actionType: ruleAction.actionType,
                    subCondition: ruleAction.subCondition,
                    actionConfig: ruleAction.actionConfig,
                    executionOrder: index,
                });
            });
            const ruleActionRecords = await Promise.all(ruleActionRcordAsync);
            if (ruleActionRecords.length > 0) {
                await manager.insert(RuleAction, ruleActionRecords);
            }
            updatedRule.ruleActions = ruleActionRecords;
            return updatedRule;
        });
    }

    async deleteRule(ruleId: string, currentUser: CurrentUserDto): Promise<void> {
        await this.validateRuleOwnership(ruleId, currentUser);
        const res = await this.ruleRepository.delete({
            id: ruleId,
        });
        if (res.affected === 0) {
            throw new ForbiddenException('delete rule failed');
        }
    }

    async validateRuleOwnership(ruleId: string, currentUser: CurrentUserDto): Promise<Rule> {
        const rule = await this.ruleRepository.findOne({
            where: {
                id: ruleId,
            }
        });
        if (!rule) {
            throw new ForbiddenException('You do not have the authority to perform this action for this userId.');
        }
        await this.userService.validateUserManager(currentUser, rule.userId);
        return rule;
    }
}
