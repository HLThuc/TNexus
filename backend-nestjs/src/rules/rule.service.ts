import { Injectable } from "@nestjs/common";
import { CreateRuleDto } from "./rule.dto";
import { CurrentUserDto } from "@/users/user.dto";

@Injectable()
export class RuleService {
    constructor() {}

    async createNewRule(createRuleDto: CreateRuleDto, currentUser: CurrentUserDto): Promise<void> {
        
    }
}
