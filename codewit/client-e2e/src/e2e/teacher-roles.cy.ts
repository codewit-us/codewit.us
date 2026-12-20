describe('Teacher permissions', () => {
  let fixtures: {
    teacher: { uid: number, email: string };
    candidate: { uid: number, email: string };
    owned: { id: string, title: string };
    privateCourse: { id: string };
    exercise: { uid: number, title: string };
  };
  let createdCourseId: string;

  before(() => {
    cy.request('/api/__test/fixtures').then(response => { fixtures = response.body; });
  });

  it('lets a Teacher manage only their courses and add an instructor by email', () => {
    cy.request('POST', '/api/__test/login/teacher');
    cy.request({ url: `/api/courses/${fixtures.privateCourse.id}`, failOnStatusCode: false })
      .its('status').should('eq', 404);
    cy.visit('/create/course');
    cy.contains(fixtures.owned.title).should('be.visible');
    cy.contains('Delete').should('not.exist');
    cy.contains('tr', fixtures.owned.title).contains('Edit').click();
    cy.get('[aria-label="Instructor email"]').type(fixtures.candidate.email);
    cy.contains('button', 'Add instructor').click();
    cy.contains('button', 'Update').click();
    cy.contains('Course successfully updated!').should('be.visible');
    cy.request(`/api/courses/${fixtures.owned.id}`).its('body.instructors')
      .should('deep.include', { uid: fixtures.candidate.uid, username: 'candidate', email: fixtures.candidate.email });
  });

  it('assigns the Teacher to a newly created course', () => {
    cy.request('POST', '/api/__test/login/teacher');
    cy.intercept('POST', '/api/courses').as('createCourse');
    cy.visit('/create/course');
    cy.contains('button', 'Create Course').click();
    cy.get('input[name="title"]').type('Teacher-created E2E course');
    cy.get('[data-testid="submit-button"]').click();
    cy.wait('@createCourse').then(({ response }) => {
      expect(response.statusCode).to.eq(200);
      createdCourseId = response.body.id;
      expect(response.body.instructors.map((user: { uid: number }) => user.uid)).to.include(fixtures.teacher.uid);
    });
  });

  it('shows saved exercises read-only and tests against the saved reference', () => {
    cy.request('POST', '/api/__test/login/teacher');
    cy.visit('/create/exercise');
    cy.contains('Create Exercise').should('not.exist');
    cy.contains(fixtures.exercise.title).click();
    cy.contains('A saved exercise').should('be.visible');
    cy.contains('saved reference test').should('be.visible');
    cy.contains('button', 'Submit').click();
    cy.contains('passed: 1').should('be.visible');
    cy.request('/api/__test/evaluation').its('body.testCode').should('eq', 'saved reference test');
    cy.request({
      method: 'PATCH', url: `/api/exercises/${fixtures.exercise.uid}`,
      body: { prompt: 'Changed' }, failOnStatusCode: false,
    }).its('status').should('eq', 401);
  });

  it('lets an Admin revoke Teacher and removes their course assignment', () => {
    cy.request('POST', '/api/__test/login/admin');
    cy.visit('/usermanagement');
    cy.contains('tr', fixtures.candidate.email).contains('Remove Teacher').click();
    cy.contains('button', 'Confirm').click();
    cy.contains('tr', fixtures.candidate.email).contains('Make Teacher').should('be.visible');
    cy.request(`/api/courses/${fixtures.owned.id}`).its('body.instructors')
      .should('not.deep.include', { uid: fixtures.candidate.uid, username: 'candidate', email: fixtures.candidate.email });
    if (createdCourseId) cy.request('DELETE', `/api/courses/${createdCourseId}`).its('status').should('eq', 200);
  });
});
