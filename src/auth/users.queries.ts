import { Repository } from 'typeorm';

import { User } from '../core/entities/user.entity';

export const findUserWithPasswordHash = (
  users: Repository<User>,
  email: string,
) =>
  users
    .createQueryBuilder('user')
    .addSelect('user.passwordHash')
    .where('user.email = :email', { email })
    .getOne();
