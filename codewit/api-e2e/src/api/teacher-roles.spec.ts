/* eslint-disable @nx/enforce-module-boundaries -- This integration test exercises the API routes directly. */
import type {} from '../../../api/src/typings';
import 'passport';
import express from 'express';
import type { Server } from 'http';
import { Course, Exercise, Language, User, sequelize } from '../../../api/src/models';
import courseRouter from '../../../api/src/routes/course';
import exerciseRouter from '../../../api/src/routes/exercise';
import userRouter from '../../../api/src/routes/user';
import demoRouter from '../../../api/src/routes/demo';
import moduleRouter from '../../../api/src/routes/module';
import resourceRouter from '../../../api/src/routes/resource';
import { checkAuth } from '../../../api/src/middleware/auth';
import { catchError } from '../../../api/src/middleware/catch';
import { executeCodeEvaluation } from '../../../api/src/utils/codeEvalService';

jest.mock('../../../api/src/utils/codeEvalService', () => ({
  executeCodeEvaluation: jest.fn().mockResolvedValue({ state: 'complete', passed: 1 }),
}));
jest.mock('../../../api/src/utils/id_generator', () => ({
  generate_id: () => [true, `created-${Date.now()}`, 1],
  commit_id: jest.fn(),
  rollback_id: jest.fn(),
}));

describe('Teacher permissions against PostgreSQL', () => {
  let server: Server;
  let baseUrl: string;
  let teacher: User;
  let otherTeacher: User;
  let student: User;
  let admin: User;
  let candidate: User;
  let exercise: Exercise;
  let testDatabaseConfirmed = false;
  const suffix = `${Date.now()}-${Math.random().toString(36).slice(2)}`;
  const courseIds = [`teacher-${suffix}`, `private-${suffix}`, `open-${suffix}`];

  async function request(user: User, path: string, method = 'GET', body?: unknown) {
    const response = await fetch(`${baseUrl}${path}`, {
      method,
      headers: { 'content-type': 'application/json', 'x-test-user': String(user.uid) },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    return { status: response.status, data: await response.json() };
  }

  beforeAll(async () => {
    if (process.env.DB_NAME !== 'codewit_issue181' || process.env.TEACHER_ROLE_TEST_DB !== 'yes') {
      throw new Error('Use an isolated codewit_issue181 test database and set TEACHER_ROLE_TEST_DB=yes');
    }
    testDatabaseConfirmed = true;

    const makeUser = (name: string, isAdmin = false, isTeacher = false) => User.create({
      username: name, email: `${name}-${suffix}@example.test`, googleId: `${name}-${suffix}`, isAdmin, isTeacher,
    });
    [teacher, otherTeacher, student, admin, candidate] = await Promise.all([
      makeUser('teacher', false, true), makeUser('other', false, true),
      makeUser('student'), makeUser('admin', true), makeUser('candidate'),
    ]);
    const [language] = await Language.findOrCreate({ where: { name: 'python' } });
    for (const [index, id] of courseIds.entries()) {
      const course = await Course.create({ id, title: id, enrolling: index === 2, auto_enroll: false });
      await course.setLanguage(language);
      await course.setInstructors([index === 0 ? teacher.uid : otherTeacher.uid]);
      if (index === 1) await course.setRoster([student.uid]);
    }
    exercise = await Exercise.create({
      topic: 'variable', prompt: 'Saved prompt', referenceTest: 'saved test', starterCode: '',
      languageUid: language.uid, title: `Exercise ${suffix}`, difficulty: null,
    });

    const app = express();
    app.use(express.json());
    // Test harness supplies a DB-backed principal; all application authorization is real.
    app.use(async (req, _res, next) => {
      const uid = Number(req.header('x-test-user'));
      if (uid) req.user = await User.findByPk(uid);
      next();
    });
    app.use('/courses', checkAuth, courseRouter);
    app.use('/users', checkAuth, userRouter);
    app.use('/exercises', checkAuth, exerciseRouter);
    app.use('/demos', checkAuth, demoRouter);
    app.use('/modules', checkAuth, moduleRouter);
    app.use('/resources', checkAuth, resourceRouter);
    app.use(catchError);
    server = await new Promise(resolve => {
      const listener = app.listen(0, '127.0.0.1', () => resolve(listener));
    });
    const address = server.address();
    if (!address || typeof address === 'string') throw new Error('No test server address');
    baseUrl = `http://127.0.0.1:${address.port}`;
  });

  afterAll(async () => {
    if (server) await new Promise<void>((resolve, reject) => server.close(error => error ? reject(error) : resolve()));
    if (testDatabaseConfirmed) {
      if (exercise) await exercise.destroy();
      await Course.destroy({ where: { id: courseIds } });
      await User.destroy({ where: { uid: [teacher, otherTeacher, student, admin, candidate].filter(Boolean).map(user => user.uid) } });
    }
    await sequelize.close();
  });

  it('scopes course lists, details and progress while preserving student and admin access', async () => {
    const list = await request(teacher, '/courses');
    expect(list.status).toBe(200);
    expect(list.data.map((course: { id: string }) => course.id)).toEqual([courseIds[0]]);
    expect((await request(teacher, `/courses/${courseIds[1]}`)).status).toBe(404);
    expect((await request(teacher, `/courses/${courseIds[1]}/progress`)).status).toBe(403);
    expect((await request(teacher, `/courses/${courseIds[2]}`)).data.type).toBe('Enrolling');
    expect((await request(student, `/courses/${courseIds[1]}`)).data.type).toBe('StudentView');
    expect((await request(admin, `/courses/${courseIds[1]}`)).data.type).toBe('TeacherView');
    expect((await request(admin, `/courses/${courseIds[1]}/progress`)).status).toBe(200);
    expect((await request(teacher, `/courses/student/by-uid/${student.uid}`)).status).toBe(403);
    expect((await request(teacher, `/courses/teacher/${otherTeacher.googleId}`)).status).toBe(403);
  });

  it('allows exact instructor lookup but not user administration', async () => {
    const result = await request(teacher, `/users/instructor-lookup?email=${encodeURIComponent(candidate.email)}`);
    expect(result.data).toEqual({ uid: candidate.uid, username: candidate.username, email: candidate.email });
    expect((await request(teacher, '/users')).status).toBe(401);
    expect((await request(student, `/users/instructor-lookup?email=${encodeURIComponent(candidate.email)}`)).status).toBe(403);
  });

  it('preserves registration and enrollment controls for assigned instructors', async () => {
    expect((await request(teacher, `/courses/${courseIds[0]}/enrollment`, 'PATCH', {
      enrolling: true, auto_enroll: false,
    })).status).toBe(200);
    expect((await request(student, `/courses/${courseIds[0]}/register`, 'POST')).data.type).toBe('Registered');
    const registrations = await request(teacher, `/courses/${courseIds[0]}/registrations`);
    expect(registrations.data.map((user: { uid: number }) => user.uid)).toContain(student.uid);
    expect((await request(teacher, `/courses/${courseIds[0]}/registrations/bulk`, 'POST', {
      action: 'enroll', uids: [student.uid],
    })).status).toBe(200);
    expect((await request(student, `/courses/${courseIds[0]}`)).data.type).toBe('StudentView');
    expect((await request(teacher, `/courses/${courseIds[1]}/enrollment`, 'PATCH', {
      enrolling: true, auto_enroll: false,
    })).status).toBe(403);
  });

  it('grants Teacher on assignment, prevents an instructorless course, and revokes assignments explicitly', async () => {
    expect((await request(teacher, `/courses/${courseIds[0]}`, 'PATCH', { instructors: [] })).status).toBe(409);
    expect((await request(teacher, `/courses/${courseIds[1]}`, 'PATCH', { title: 'Forbidden' })).status).toBe(403);
    expect((await request(teacher, `/courses/${courseIds[0]}`, 'PATCH', { instructors: [teacher.uid, candidate.uid] })).status).toBe(200);
    expect((await candidate.reload()).isTeacher).toBe(true);
    expect((await request(admin, `/users/${candidate.uid}`, 'PATCH', { isTeacher: false })).status).toBe(200);
    expect((await candidate.reload()).isTeacher).toBe(false);
    const course = await Course.findByPk(courseIds[0]);
    expect((await course.getInstructors()).map(user => user.uid)).not.toContain(candidate.uid);
    expect((await request(teacher, `/courses/${courseIds[0]}`, 'PATCH', {
      instructors: [teacher.uid, candidate.uid, 2147483647],
    })).status).toBe(400);
    expect((await candidate.reload()).isTeacher).toBe(false);
    expect((await course.getInstructors()).map(user => user.uid)).not.toContain(candidate.uid);
  });

  it('creates a course with the teacher automatically assigned', async () => {
    const result = await request(teacher, '/courses', 'POST', {
      title: 'Teacher-created course', language: 'python', instructors: [],
    });
    expect(result.status).toBe(200);
    courseIds.push(result.data.id);
    expect(result.data.instructors.map((user: { uid: number }) => user.uid)).toContain(teacher.uid);
    await Course.destroy({ where: { id: result.data.id } });
  });

  it('keeps role and assignment consistent when revocation races with assignment', async () => {
    const results = await Promise.all([
      request(teacher, `/courses/${courseIds[0]}`, 'PATCH', { instructors: [teacher.uid, candidate.uid] }),
      request(admin, `/users/${candidate.uid}`, 'PATCH', { isTeacher: false }),
    ]);
    expect(results.map(result => result.status)).toEqual([200, 200]);
    const course = await Course.findByPk(courseIds[0]);
    const assigned = (await course.getInstructors()).some(user => user.uid === candidate.uid);
    expect(!assigned || (await candidate.reload()).isTeacher).toBe(true);
  });

  it('keeps Teacher after the last assignment is removed and denies course deletion', async () => {
    expect((await request(admin, `/courses/${courseIds[0]}`, 'PATCH', { instructors: [] })).status).toBe(200);
    expect((await teacher.reload()).isTeacher).toBe(true);
    expect((await request(teacher, `/courses/${courseIds[0]}`, 'DELETE')).status).toBe(401);
  });

  it('runs saved exercise tests without accepting client-supplied test configuration', async () => {
    const result = await request(teacher, `/exercises/${exercise.uid}/test`, 'POST', { code: 'solution' });
    expect(result.status).toBe(200);
    expect(executeCodeEvaluation).toHaveBeenCalledWith({
      language: 'python', code: 'solution', testCode: 'saved test', runTests: true,
    });
    expect((await request(teacher, `/exercises/${exercise.uid}/test`, 'POST', { code: 'solution', reference_test: 'tampered' })).status).toBe(400);
    expect((await request(student, `/exercises/${exercise.uid}/test`, 'POST', { code: 'solution' })).status).toBe(403);
    expect((await request(teacher, `/exercises/${exercise.uid}`, 'PATCH', { prompt: 'Changed' })).status).toBe(401);
    expect((await exercise.reload()).prompt).toBe('Saved prompt');
  });

  it('rejects shared-content mutations for Teachers', async () => {
    for (const resource of ['demos', 'modules', 'resources', 'exercises']) {
      expect((await request(teacher, `/${resource}`, 'POST', {})).status).toBe(401);
      expect((await request(teacher, `/${resource}/1`, 'PATCH', {})).status).toBe(401);
      expect((await request(teacher, `/${resource}/1`, 'DELETE')).status).toBe(401);
    }
  });
});
