export enum UserRoleEnum {
    SUPPER_ADMIN = 'SUPPER_ADMIN',
    ADMIN = 'ADMIN',
    USER = 'USER',
}

export const UserRoleMap = {
    SUPPER_ADMIN: 1,
    ADMIN: 2,
    USER: 3
}

export const UserRoles = [ 'SUPPER_ADMIN', 'ADMIN', 'USER' ];

export enum UserStatusEnum {
    ACTIVE = 'ACTIVE',
    INACTIVE = 'INACTIVE',
    SUSPENDED = 'SUSPENDED',
    FORCE_CHANGE = 'FORCE_CHANGE'
};
