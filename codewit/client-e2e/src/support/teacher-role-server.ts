/* eslint-disable @nx/enforce-module-boundaries -- The test-only server hosts the real API routes. */
import express from 'express';
import session from 'express-session';
import passport from 'passport';
import { Course, Exercise, Language, User, sequelize } from '../../../api/src/models';
import courseRouter from '../../../api/src/routes/course';
import exerciseRouter from '../../../api/src/routes/exercise';
import moduleRouter from '../../../api/src/routes/module';
import userRouter from '../../../api/src/routes/user';
import authRouter from '../../../api/src/routes/auth';
import { checkAuth } from '../../../api/src/middleware/auth';
import { catchError } from '../../../api/src/middleware/catch';
import { init } from '../../../api/src/utils/id_generator';

async function main() {
  if (process.env.DB_NAME !== 'codewit_issue181' || process.env.TEACHER_ROLE_TEST_DB !== 'yes'
      || !process.env.TEST_SESSION_SECRET || !process.env.TEST_API_PORT) {
    throw new Error('Teacher E2E requires the isolated test database, an explicit port and a test session secret');
  }

  const suffix = `${Date.now()}-${Math.random().toString(36).slice(2)}`;
  const makeUser = (name: string, isAdmin = false, isTeacher = false) => User.create({
    username: name, email: `${name}-${suffix}@example.test`, googleId: `${name}-${suffix}`, isAdmin, isTeacher,
  });
  const teacher = await makeUser('teacher', false, true);
  const otherTeacher = await makeUser('other', false, true);
  const student = await makeUser('student');
  const admin = await makeUser('admin', true);
  const candidate = await makeUser('candidate');
  const roleCandidate = await makeUser('role-target');
  const users = { teacher, otherTeacher, student, admin, candidate, roleCandidate };
  const [language] = await Language.findOrCreate({ where: { name: 'python' } });
  const owned = await Course.create({ id: `own-${suffix}`, title: `My course ${suffix}`, enrolling: false, auto_enroll: false });
  const privateCourse = await Course.create({ id: `private-${suffix}`, title: `Private course ${suffix}`, enrolling: false, auto_enroll: false });
  await owned.setLanguage(language);
  await privateCourse.setLanguage(language);
  await owned.setInstructors([teacher.uid]);
  await privateCourse.setInstructors([otherTeacher.uid]);
  const exercise = await Exercise.create({
    topic: 'variable', prompt: 'A saved exercise', referenceTest: 'saved reference test', starterCode: 'print(1)',
    languageUid: language.uid, title: `Exercise ${suffix}`, difficulty: null,
  });
  await init();

  const app = express();
  app.use(express.json());
  app.use(session({ secret: process.env.TEST_SESSION_SECRET, resave: false, saveUninitialized: false }));
  passport.serializeUser((user: User, done) => done(null, user.uid));
  passport.deserializeUser(async (uid: number, done) => {
    try { done(null, await User.findByPk(uid)); } catch (error) { done(error); }
  });
  app.use(passport.initialize());
  app.use(passport.session());

  let lastEvaluation: unknown = null;
  app.post('/execute', (req, res) => {
    lastEvaluation = req.body;
    res.json({ state: 'complete', passed: 1, failed: 0, tests_run: 1 });
  });
  app.get('/__test/fixtures', (_req, res) => res.json({
    teacher: { uid: teacher.uid, email: teacher.email },
    candidate: { uid: candidate.uid, email: candidate.email },
    roleCandidate: { uid: roleCandidate.uid, email: roleCandidate.email },
    owned: { id: owned.id, title: owned.title },
    privateCourse: { id: privateCourse.id },
    exercise: { uid: exercise.uid, title: exercise.title },
  }));
  app.get('/__test/evaluation', (_req, res) => res.json(lastEvaluation));
  app.post('/__test/login/:role', (req, res, next) => {
    const user = users[req.params.role as keyof typeof users];
    if (!user) return res.sendStatus(404);
    req.logIn(user, error => error ? next(error) : res.sendStatus(204));
  });
  app.use('/oauth2', authRouter);
  app.use('/courses', checkAuth, courseRouter);
  app.use('/exercises', checkAuth, exerciseRouter);
  app.use('/modules', checkAuth, moduleRouter);
  app.use('/users', checkAuth, userRouter);
  app.use(catchError);

  const server = app.listen(Number(process.env.TEST_API_PORT), '127.0.0.1', () => {
    console.log(`Teacher E2E server ready on ${process.env.TEST_API_PORT}`);
  });
  const shutdown = () => {
    server.close(async () => {
      try {
        await Exercise.destroy({ where: { uid: exercise.uid } });
        await Course.destroy({ where: { id: [owned.id, privateCourse.id] } });
        await User.destroy({ where: { uid: Object.values(users).map(user => user.uid) } });
        await sequelize.close();
        process.exit(0);
      } catch (error) {
        console.error('Failed to clean up teacher E2E fixtures', error);
        process.exit(1);
      }
    });
  };
  process.on('SIGTERM', shutdown);
  process.on('SIGINT', shutdown);
}

main().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
