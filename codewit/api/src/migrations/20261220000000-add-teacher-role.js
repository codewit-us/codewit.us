'use strict';

module.exports = {
  up: (queryInterface, Sequelize) => queryInterface.sequelize.transaction(async transaction => {
    await queryInterface.addColumn('users', 'isTeacher', {
      type: Sequelize.BOOLEAN,
      allowNull: false,
      defaultValue: false,
    }, { transaction });
    await queryInterface.sequelize.query(`
      UPDATE users SET "isTeacher" = true
      WHERE uid IN (SELECT "userUid" FROM "CourseInstructors")
    `, { transaction });
  }),
  down: (queryInterface) => queryInterface.sequelize.transaction(async transaction => {
    await queryInterface.removeColumn('users', 'isTeacher', { transaction });
  }),
};
