import { Injectable } from "@nestjs/common";
import { RuleThreshold, RuleTypeEnum } from "./rule.data";

@Injectable()
export class RuleService {
    constructor() {}

    async test(a: RuleThreshold) {
        if (a.type === RuleTypeEnum.THRESHOLD) {
            
        }
    }
}
