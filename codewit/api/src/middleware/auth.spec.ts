import 'passport';
import { sequelize } from '../models';
import { checkInstructorOrAdmin, checkTeacherOrAdmin } from './auth';

jest.mock('../models', () => ({ sequelize: { query: jest.fn() } }));

describe('teacher authorization', () => {
  const response = () => ({
    status: jest.fn().mockReturnThis(),
    json: jest.fn().mockReturnThis(),
    redirect: jest.fn(),
  });

  it('allows teachers and admins through the teacher gate', () => {
    for (const user of [{ isAdmin: false, isTeacher: true }, { isAdmin: true, isTeacher: false }]) {
      const next = jest.fn();
      checkTeacherOrAdmin({ user } as never, response() as never, next);
      expect(next).toHaveBeenCalledTimes(1);
    }
  });

  it('rejects ordinary users at the teacher gate', () => {
    const res = response();
    const next = jest.fn();
    checkTeacherOrAdmin({ user: { isAdmin: false, isTeacher: false } } as never, res as never, next);
    expect(next).not.toHaveBeenCalled();
    expect(res.status).toHaveBeenCalledWith(403);
  });

  it('allows a teacher assigned to the course', async () => {
    jest.mocked(sequelize.query).mockResolvedValue([{ is_instructor: true }] as never);
    const next = jest.fn();
    await checkInstructorOrAdmin(
      { user: { uid: 1, isAdmin: false, isTeacher: true }, params: { uid: 'course' } } as never,
      response() as never,
      next,
    );
    expect(next).toHaveBeenCalledTimes(1);
  });

  it('rejects an assigned user whose teacher role was removed', async () => {
    const res = response();
    const next = jest.fn();
    await checkInstructorOrAdmin(
      { user: { uid: 1, isAdmin: false, isTeacher: false }, params: { uid: 'course' } } as never,
      res as never,
      next,
    );
    expect(next).not.toHaveBeenCalled();
    expect(res.status).toHaveBeenCalledWith(403);
  });
});
