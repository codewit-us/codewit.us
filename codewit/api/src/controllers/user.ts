import { User, sequelize } from '../models';
import { lockInstructorChanges } from '../utils/instructorChanges';

export async function createUser(
  username: string,
  email: string,
  googleId: string,
  isAdmin?: boolean,
  isTeacher?: boolean
): Promise<User> {
  const user = await User.create({
    username,
    email,
    googleId,
    isAdmin: isAdmin || false,
    isTeacher: isTeacher || false,
  });

  return user;
}

export async function getAllUsers(): Promise<User[]> {
  const users = await User.findAll();
  return users;
}

export async function getUserByEmail(email: string): Promise<User | null> {
  const user = await User.findOne({ where: { email } });
  return user;
}

export async function updateUser(
  uid: number,
  username?: string,
  email?: string,
  isAdmin?: boolean,
  isTeacher?: boolean
): Promise<User | null> {
  return sequelize.transaction(async transaction => {
    if (isTeacher !== undefined || isAdmin !== undefined) await lockInstructorChanges(transaction);
    const user = await User.findByPk(uid, { transaction, lock: transaction.LOCK.UPDATE });

    if (!user) return null;

    if (username) user.username = username;
    if (email) user.email = email;
    if (isAdmin !== undefined) user.isAdmin = isAdmin;
    if (isTeacher !== undefined) {
      user.isTeacher = isTeacher;
      if (!isTeacher) {
        await sequelize.query('DELETE FROM "CourseInstructors" WHERE "userUid" = $1', {
          bind: [uid],
          transaction,
        });
      }
    }
    await user.save({ transaction });
    await user.reload({ transaction });

    return user;
  });
}

export async function deleteUser(uid: number): Promise<boolean> {
  const user = await User.findByPk(uid);

  if (!user) {
    return false;
  }

  await user.destroy();
  return true;
}
