import {
  uniqueNamesGenerator,
  adjectives,
  colors,
  animals,
} from 'unique-names-generator';
import { Op, QueryTypes, Transaction } from "sequelize";
import { StudentCourse } from "@codewit/interfaces";

import {
  Course,
  CourseModules,
  CourseRegistration,
  Language,
  Module,
  ModuleResources,
  Demo,
  Resource,
  UserDemoCompletion,
  UserModuleCompletion,
  User,
  sequelize
} from '../models';
import { CourseResponse } from '../typings/response.types';
import { formatCourseResponse } from '../utils/responseFormatter';
import { generate_id, commit_id, rollback_id } from "../utils/id_generator";
import { lockInstructorChanges } from '../utils/instructorChanges';

export class CourseAccessError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

async function setCourseInstructors(course: Course, instructors: number[], transaction: Transaction) {
  const uids = Array.from(new Set(instructors));
  const users = await User.findAll({ where: { uid: uids }, attributes: ['uid'], transaction });
  if (users.length !== uids.length) {
    throw new CourseAccessError(400, 'One or more instructors were not found');
  }
  await User.update({ isTeacher: true }, { where: { uid: uids }, transaction });
  await course.setInstructors(uids, { transaction });
}

async function createCourse(
  title: string,
  enrolling: boolean,
  auto_enroll: boolean,
  language?: string,
  modules?: number[],
  instructors?: number[],
  roster?: number[],
  actorUid?: number
): Promise<CourseResponse> {
  // will need to store the id of the generated name so that we can either
  // commit or rollback
  let id = 0;

  try {
    let result = await sequelize.transaction(async (transaction) => {
      await lockInstructorChanges(transaction);
      if (actorUid !== undefined) {
        const actor = await User.findByPk(actorUid, { transaction });
        if (!actor || (!actor.isAdmin && !actor.isTeacher)) {
          throw new CourseAccessError(403, 'Forbidden');
        }
        if (!actor.isAdmin) instructors = Array.from(new Set([...(instructors ?? []), actorUid]));
      }
      if (auto_enroll && !enrolling) {
        auto_enroll = false;
      }

      let [successful, name, gen_id] = generate_id();

      if (!successful) {
        // based on how the id is currently generated, it will only fail if we
        // reach the max attempts or if there are no more ids to generate
        throw new Error("failed to generate course id");
      }

      id = gen_id;

      const course = await Course.create(
        {
          id: name,
          title,
          enrolling,
          auto_enroll,
        },
        { transaction }
      );

      if (language) {
        const [lang] = await Language.findOrCreate({
          where: { name: language },
          transaction,
        });

        await course.setLanguage(lang, { transaction });
      }

      if (modules) {
        await Promise.all(
          modules.map(async (moduleId, idx) => {
            await course.addModule(moduleId, {
              through: { ordering: idx + 1 },
              transaction,
            });
          })
        );
      }

      if (instructors) {
        await setCourseInstructors(course, instructors, transaction);
      }

      if (roster) {
        await course.setRoster(roster, { transaction });
      }

      await course.reload({
        // eager load the instructors
        include: [
          Language,
          Module,
          { association: Course.associations.instructors },
          { association: Course.associations.roster },
        ],
        order: [[Module, CourseModules, 'ordering', 'ASC']],
        transaction,
      });

      return formatCourseResponse(course);
    });

    commit_id(id);

    return result;
  } catch(err) {
    // not going to deal with the error other than rollback the id generated if
    // one was made
    rollback_id(id);

    throw err;
  }
}

async function updateCourse(
  uid: string,
  title?: string,
  enrolling?: boolean,
  auto_enroll?: boolean,
  language?: string,
  modules?: number[],
  instructors?: number[],
  roster?: number[],
  actorUid?: number
): Promise<CourseResponse> {
  return sequelize.transaction(async (transaction) => {
    await lockInstructorChanges(transaction);
    const course = await Course.findByPk(uid, { transaction });

    if (!course) {
      return null;
    }

    if (actorUid !== undefined) {
      const actor = await User.findByPk(actorUid, { transaction });
      if (!actor) throw new CourseAccessError(403, 'Forbidden');
      if (!actor.isAdmin) {
        const currentInstructors = await course.getInstructors({ attributes: ['uid'], transaction });
        if (!actor.isTeacher || !currentInstructors.some(user => user.uid === actorUid)) {
          throw new CourseAccessError(403, 'Forbidden');
        }
        if (instructors && instructors.length === 0) {
          throw new CourseAccessError(409, 'A course must have at least one instructor');
        }
      }
    }

    if (title) {
      course.title = title;
    }

    if (typeof enrolling === "boolean") {
      course.enrolling = enrolling;

      if (!enrolling) {
        course.auto_enroll = false;
        await CourseRegistration.destroy({ where: { courseId: uid }, transaction });
      }
    }

    if (typeof auto_enroll === "boolean") {
      if (course.enrolling) {
        course.auto_enroll = auto_enroll;
      }
    }

    if (language) {
      const [lang] = await Language.findOrCreate({
        where: { name: language },
        transaction,
      });

      await course.setLanguage(lang, { transaction });
    }

    if (modules) {
      // Remove all existing module associations
      await course.setModules([], { transaction });

      await Promise.all(
        modules.map(async (moduleId, idx) => {
          await course.addModule(moduleId, {
            through: { ordering: idx + 1 },
            transaction,
          });
        })
      );
    }

    if (instructors) {
      await setCourseInstructors(course, instructors, transaction);
    }

    if (roster) {
      await course.setRoster(roster, { transaction });
    }

    await course.save({ transaction });
    await course.reload({
      include: [
        Language,
        Module,
        { association: Course.associations.instructors },
        { association: Course.associations.roster },
      ],
      order: [[Module, CourseModules, 'ordering', 'ASC']],
      transaction,
    });

    return formatCourseResponse(course);
  });
}

async function deleteCourse(uid: string): Promise<Course | null> {
  const course = await Course.findByPk(uid);

  if (!course) {
    return null;
  }

  await course.destroy();

  return course;
}

async function getCourse(uid: string): Promise<CourseResponse | null> {
  const course = await Course.findByPk(uid, {
    include: [
      Language,
      Module,
      { association: Course.associations.instructors },
      { association: Course.associations.roster },
    ],
    order: [[Module, CourseModules, 'ordering', 'ASC']],
  });

  return formatCourseResponse(course);
}

async function getAllCourses(): Promise<CourseResponse[]> {
  const courses = await Course.findAll({
    include: [
      Language,
      {
        association: Course.associations.modules,
        include: [Language, Resource],
        through: { attributes: ['ordering'] },
      },
      { association: Course.associations.instructors },
      { association: Course.associations.roster },
    ],
    order: [
      [Course.associations.modules, CourseModules, 'ordering', 'ASC'],
      [Course.associations.modules, Module.associations.resources, ModuleResources, 'ordering', 'ASC'],
    ],
  });
  return formatCourseResponse(courses);
}

async function getManageableCourses(userUid: number): Promise<CourseResponse[]> {
  const rows = await sequelize.query<{ courseId: string }>(
    'SELECT "courseId" FROM "CourseInstructors" WHERE "userUid" = $1',
    { bind: [userUid], type: QueryTypes.SELECT },
  );
  const courses = await Course.findAll({
    where: { id: { [Op.in]: rows.map(row => row.courseId) } },
    include: [
      Language,
      { association: Course.associations.modules, include: [Language, Resource], through: { attributes: ['ordering'] } },
      { association: Course.associations.instructors },
      { association: Course.associations.roster },
    ],
    order: [
      [Course.associations.modules, CourseModules, 'ordering', 'ASC'],
      [Course.associations.modules, Module.associations.resources, ModuleResources, 'ordering', 'ASC'],
    ],
  });
  return formatCourseResponse(courses);
}

async function getTeacherCourses(teacherId: string): Promise<CourseResponse[]> {

  const courses = await Course.findAll({
    include: [
      Language,
      {
        association: Course.associations.modules,
        include: [Language, Resource],
        through: { attributes: ['ordering'] },
      },
      { association: Course.associations.instructors, where: { googleId: teacherId } },
      { association: Course.associations.roster },
    ],
    order: [
      [Course.associations.modules, CourseModules, 'ordering', 'ASC'],
      [Course.associations.modules, Module.associations.resources, ModuleResources, 'ordering', 'ASC'],
    ],
  });

  return formatCourseResponse(courses);
}

async function getStudentCourses(studentId: string): Promise<CourseResponse[]> {
  const courses = await Course.findAll({
    include: [
      Language,
      {
        association: Course.associations.modules,
        include: [Language, Resource, Demo],
        through: { attributes: ['ordering'] },
      },
      { association: Course.associations.instructors },
      { association: Course.associations.roster, where: { googleId: studentId } },
    ],
    order: [
      [Course.associations.modules, CourseModules, 'ordering', 'ASC'],
      [Course.associations.modules, Module.associations.resources, ModuleResources, 'ordering', 'ASC'],
    ],
  });

  return formatCourseResponse(courses, true);
}

async function getStudentCoursesByUid(userUid: number): Promise<CourseResponse[]> {
  const courses = await Course.findAll({
    include: [
      Language,
      {
        association: Course.associations.modules,
        include: [Language, Resource, Demo],
        through: { attributes: ['ordering'] },
      },
      { association: Course.associations.instructors },
      { association: Course.associations.roster, where: { uid: userUid } },
    ],
    order: [
      [Course.associations.modules, CourseModules, 'ordering', 'ASC'],
      [Course.associations.modules, Module.associations.resources, ModuleResources, 'ordering', 'ASC'],
    ],
  });

  return formatCourseResponse(courses, true);
}

export async function getStudentCourse(
  course_id: string,
  userUid: number,
  transaction?: Transaction
): Promise<StudentCourse | null> {
  const course = await Course.findOne({
    where: { id: course_id },
    include: [
      Language,
      {
        association: Course.associations.modules,
        include: [
          Language,
          Resource,
          {
            association: "demos",
            include: [
              {
                model: UserDemoCompletion,
                where: { userUid },
                required: false,
              },
            ],
          },
          {
            model: UserModuleCompletion,
            where: { userUid },
            required: false,
          },
        ],
        through: { attributes: ['ordering'] },
      },
      { association: Course.associations.instructors },
    ],
    order: [
      [Course.associations.modules, CourseModules, 'ordering', 'ASC'],
      [Course.associations.modules, Module.associations.resources, ModuleResources, 'ordering', 'ASC'],
    ],
    transaction,
  });

  if (course == null) {
    return null;
  }

  let modules = [];
  let instructors = [];

  for (let course_module of course.modules) {
    let demos = [];
    let resources = [];

    for (let module_demo of course_module.demos) {
      //console.log("module demo:", module_demo);

      let completion = 0.0;

      if ((module_demo["UserDemoCompletions"]?.length ?? 0) !== 0) {
        completion = module_demo["UserDemoCompletions"][0].completion;
      }

      demos.push({
        uid: module_demo.uid,
        title: module_demo.title,
        youtube_id: module_demo.youtube_id,
        youtube_thumbnail: module_demo.youtube_thumbnail,
        completion,
      });
    }

    for (let module_resource of course_module.resources) {
      resources.push({
        uid: module_resource.uid,
        url: module_resource.url,
        title: module_resource.title,
        source: module_resource.source,
        likes: module_resource.likes,
      });
    }

    let completion = 0.0;

    if ((course_module["UserModuleCompletions"]?.length ?? 0) !== 0) {
      completion = course_module["UserModuleCompletions"][0].completion;
    }

    modules.push({
      uid: course_module.uid,
      topic: course_module.topic,
      language: course_module.language.name,
      demos,
      resources,
      completion,
    });
  }

  for (let course_instructor of course.instructors) {
    instructors.push({
      uid: course_instructor.uid,
      username: course_instructor.username,
      email: course_instructor.email,
    });
  }

  return {
    id: course.id,
    title: course.title,
    language: course.language.name,
    modules,
    instructors,
  };
}

export {
  createCourse,
  updateCourse,
  deleteCourse,
  getCourse,
  getAllCourses,
  getManageableCourses,
  getStudentCourses,
  getStudentCoursesByUid,
  getTeacherCourses
};
