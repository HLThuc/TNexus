import { ForbiddenException, HttpException, HttpStatus, Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { User } from './entities/user.entity';
import * as bcrypt from 'bcrypt';
import { CreateUserDto } from './user.dto';
import { UserRoleMap } from './user.data';
import { SafeUser } from 'src/auth/auth.dto';

@Injectable()
export class UserService {
  constructor(
    @InjectRepository(User)
    private userRepository: Repository<User>,
  ) {}

  async findByEmail(email: string): Promise<User | null> {
    return this.userRepository.findOne({ where: { email } });
  }

  async createUser(createUserDto: CreateUserDto, currentRole: string): Promise<User> {
    if (UserRoleMap[currentRole] >= UserRoleMap[createUserDto.role]) {
      throw new ForbiddenException(`The '${currentRole}' role account does not have sufficient authority to create an account with the '${createUserDto.role}' role.`);
    }
    const { email, name, password, role } = createUserDto;
    const usedEmailUser = await this.findByEmail(email);
    if (usedEmailUser) {
      throw new HttpException("this email has been use, please use other email", HttpStatus.FORBIDDEN);
    }
    const salt = bcrypt.genSaltSync(10);
    const passwordHash = await bcrypt.hash(password, salt);
    const newAdmin = this.userRepository.create({
        email: email,
        name: name,
        passwordHash: passwordHash,
        role: role
    });
    return this.userRepository.save(newAdmin);
  }

  async findById(id: number): Promise<User | null> {
    return this.userRepository.findOne({ where: { id } });
  }

  async rename(id: number, newName: string, currentRole: string): Promise<SafeUser> {
    const user = await this.findById(id);
    if (!user) {
      throw new HttpException("user id is now available", HttpStatus.NOT_FOUND);
    }
    if (UserRoleMap[currentRole] > UserRoleMap[user.role]) {
      throw new ForbiddenException(`The '${currentRole}' role account does not have sufficient authority to rename the account with the '${user.role}' role.`);
    }
    const res = await this.userRepository.update(id, { name: newName });
    if (res.affected === 0) {
      throw new HttpException("update user name failed", HttpStatus.BAD_GATEWAY);
    }
    let { passwordHash, ...userData } = user;
    userData.name = newName;
    return userData;
  }

}
