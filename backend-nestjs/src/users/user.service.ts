import { ForbiddenException, HttpException, HttpStatus, Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { In, Repository } from 'typeorm';
import { User } from './entities/user.entity';
import * as bcrypt from 'bcrypt';
import { CreateUserDto } from './user.dto';
import { UserRoleEnum, UserRoleMap, UserRoles } from './user.data';
import { SafeUser } from '@/auth/auth.dto';
import { PaginationResponse } from '@/shared/dtos/pagination-response.dto';

@Injectable()
export class UserService {
  constructor(
    @InjectRepository(User)
    private userRepository: Repository<User>,
  ) {}

  async findByEmail(email: string): Promise<User | null> {
    return this.userRepository.findOne({ where: { email } });
  }

  async createUser(createUserDto: CreateUserDto, currentRole: UserRoleEnum): Promise<SafeUser> {
    if (UserRoleMap[currentRole] >= UserRoleMap[createUserDto.role]) {
      throw new ForbiddenException(`The '${currentRole}' role account does not have sufficient authority to create an account with the '${createUserDto.role}' role.`);
    }
    const { email, name, password, role } = createUserDto;
    const usedEmailUser = await this.findByEmail(email);
    if (usedEmailUser) {
      throw new HttpException("this email has been use, please use other email", HttpStatus.FORBIDDEN);
    }
    const salt = bcrypt.genSaltSync(10);
    const hashedPassword = await bcrypt.hash(password, salt);
    const newAdmin = this.userRepository.create({
        email: email,
        name: name,
        passwordHash: hashedPassword,
        role: role
    });
    const newUser = await this.userRepository.save(newAdmin);
    const { passwordHash, ...dataUser } = newUser;
    return dataUser;
  }

  async findById(id: string): Promise<User | null> {
    return this.userRepository.findOne({ where: { id } });
  }

  async rename(id: string, newName: string, currentRole: UserRoleEnum): Promise<SafeUser> {
    const user = await this.findById(id);
    if (!user) {
      throw new HttpException("user id is now available", HttpStatus.NOT_FOUND);
    }
    if (UserRoleMap[currentRole] > UserRoleMap[user.role]) {
      throw new ForbiddenException(`The '${currentRole}' role account does not have sufficient authority to rename the account with the '${user.role}' role.`);
    }
    const res = await this.userRepository.update(id, { name: newName });
    if (res.affected === 0) {
      throw new HttpException("update user name failed", HttpStatus.BAD_REQUEST);
    }
    let { passwordHash, ...userData } = user;
    userData.name = newName;
    return userData;
  }

  async getUserInfo(id: string): Promise<SafeUser> {
    const user = await this.findById(id);
    if (!user) {
      throw new HttpException("id account is not found", HttpStatus.NOT_FOUND);
    }
    const { passwordHash, ...userInfo } = user;
    return userInfo;
  }

  async getUsers(currentRole: UserRoleEnum, page: number, limit: number): Promise<{ data: SafeUser[], pagination: PaginationResponse }> {
    const validRoles = currentRole === UserRoleEnum.SUPPER_ADMIN ?
      UserRoles :
      UserRoles.filter(role => UserRoleMap[role] > UserRoleMap[currentRole]);
    const total = await this.userRepository.count({
      where: {
        role: In(validRoles)
      }
    });
    if (!total) {
      return {
        data: [],
        pagination: {
          page: page,
          limit: limit,
          totalPage: 0,
          totalItem: 0,
          canNext: false,
          canPrev: false,
        }
      };
    }
    const totalPage = Math.ceil(total / limit);
    const offset = (page - 1) * limit;
    if (offset >= total) {
      throw new HttpException(`Page ${page} is out of range. Total pages: ${totalPage}`, HttpStatus.BAD_REQUEST);
    }
    const users = await this.userRepository.find({
      where: {
        role: In(validRoles)
      },
      take: limit,
      skip: offset,
    });
    const usersResult = users.map(user => {
      const { passwordHash, ...userInfo } = user;
      return userInfo;
    });
    return {
      data: usersResult,
      pagination: {
        page: page,
        limit: limit,
        totalPage: totalPage,
        totalItem: total,
        canNext: page * limit < total,
        canPrev: page > 1,
      }
    }
  }

  async deleteUser(id: string, currentRole: UserRoleEnum): Promise<boolean> {
    const deletingUser = await this.findById(id);
    if (!deletingUser) {
      throw new HttpException("user id is not available", HttpStatus.NOT_FOUND);
    }
    if (UserRoleMap[currentRole] > UserRoleMap[deletingUser.role]) {
      throw new ForbiddenException(`The '${currentRole}' role account does not have sufficient authority to delete an account with the '${deletingUser.role}' role.`);
    }
    const res = await this.userRepository.delete(id);
    if (res.affected === 0) {
      throw new HttpException("delete user failed", HttpStatus.BAD_REQUEST);
    }
    return true;
  }

  async changePassword(id: string, oldPassword: string, newPassword: string): Promise<boolean> {
    const user = await this.findById(id);
    if (!user) {
      throw new HttpException("user id is not available", HttpStatus.NOT_FOUND);
    }
    if (oldPassword === newPassword) {
      throw new HttpException("old password and new password must be difference", HttpStatus.FORBIDDEN);
    }
    if (!bcrypt.compareSync(oldPassword, user.passwordHash)) {
      throw new HttpException("wrong old password", HttpStatus.FORBIDDEN);
    }
    const salt = bcrypt.genSaltSync(10);
    const hashedPassword = await bcrypt.hash(newPassword, salt);
    user.passwordHash = hashedPassword;
    await this.userRepository.save(user);
    return true;
  }

  async validateAndGetUser(id: string): Promise<User> {
    const user = await this.findById(id);
    if (!user) {
      throw new HttpException("user id is not available", HttpStatus.NOT_FOUND);
    }
    return user;
  }
}
