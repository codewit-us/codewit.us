import { QueryTypes, Transaction } from 'sequelize';
import { sequelize } from '../models';

// Serialize instructor assignments with explicit Teacher-role revocation.
export async function lockInstructorChanges(transaction: Transaction): Promise<void> {
  await sequelize.query('SELECT pg_advisory_xact_lock(181)', { transaction });
}

export async function canManageCourse(userUid: number, courseId: string, transaction: Transaction): Promise<boolean> {
  const [user] = await sequelize.query<{ allowed: boolean }>(`
    SELECT users."isAdmin" OR (
      users."isTeacher" AND EXISTS (
        SELECT 1 FROM "CourseInstructors"
        WHERE "userUid" = users.uid AND "courseId" = $2
      )
    ) AS allowed
    FROM users WHERE uid = $1
  `, { bind: [userUid, courseId], type: QueryTypes.SELECT, transaction });
  return user?.allowed === true;
}
