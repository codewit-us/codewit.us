describe('Manage Users role dropdown', () => {
  let candidate: { uid: number; email: string };

  before(() => {
    cy.request('/api/__test/fixtures').then(response => { candidate = response.body.roleCandidate; });
  });

  beforeEach(() => {
    cy.request('POST', '/api/__test/login/admin');
    cy.visit('/usermanagement');
    cy.get('input[placeholder="Search by email"]').type(candidate.email);
    cy.get('input[placeholder="Search by email"]').parent().find('button').click();
    cy.contains('tr', candidate.email).should('be.visible');
  });

  afterEach(() => {
    cy.request('POST', '/api/__test/login/admin');
    cy.request('PATCH', `/api/users/${candidate.uid}`, { isAdmin: false });
    cy.request('PATCH', `/api/users/${candidate.uid}`, { isTeacher: false });
  });

  it('switches roles, cancels safely, and retains the selected role after a change', () => {
    cy.contains('tr', candidate.email).as('row');
    cy.get('@row').contains('button', 'Make Teacher').should('be.visible');
    cy.get('@row').find(`button[aria-label="Choose role for ${candidate.email}"]`).click();
    cy.get('@row').contains('[role="menuitem"]', 'Make Admin').click();
    cy.get('@row').contains('button', 'Make Admin').click();
    cy.contains('button', 'Cancel').click();
    cy.request(`/api/users/${candidate.email}`).its('body.isAdmin').should('eq', false);

    cy.intercept('PATCH', `/api/users/${candidate.uid}`).as('updateRole');
    cy.get('@row').contains('button', 'Make Admin').click();
    cy.contains('button', 'Confirm').click();
    cy.wait('@updateRole').its('request.body').should('deep.equal', { isAdmin: true });
    cy.get('@row').contains('button', 'Remove Admin').should('be.visible');
    cy.get('@row').find(`button[aria-label="Choose role for ${candidate.email}"]`).click();
    cy.get('@row').contains('[role="menuitem"]', 'Make Teacher').click();
    cy.get('@row').contains('button', 'Make Teacher').click();
    cy.contains('button', 'Confirm').click();
    cy.wait('@updateRole').its('request.body').should('deep.equal', { isTeacher: true });
    cy.get('@row').contains('button', 'Remove Teacher').should('be.visible');
    cy.request(`/api/users/${candidate.email}`).its('body').should('include', { isAdmin: true, isTeacher: true });
  });

  it('keeps the dropdown usable at a narrow viewport and restores focus on Escape', { viewportWidth: 320, viewportHeight: 700 }, () => {
    cy.contains('tr', candidate.email).as('row');
    cy.get('@row').find(`button[aria-label="Choose role for ${candidate.email}"]`).scrollIntoView();
    cy.get('@row').find(`button[aria-label="Choose role for ${candidate.email}"]`).focus();
    cy.get('@row').find(`button[aria-label="Choose role for ${candidate.email}"]`).click();
    cy.get('@row').contains('[role="menuitem"]', 'Make Teacher').should('be.visible').then($item => {
      const bounds = $item[0].getBoundingClientRect();
      expect(bounds.left).to.be.at.least(0);
      expect(bounds.right).to.be.at.most(320);
    });
    cy.get('@row').contains('[role="menuitem"]', 'Make Teacher').type('{esc}');
    cy.get('@row').find(`button[aria-label="Choose role for ${candidate.email}"]`)
      .should('have.attr', 'aria-expanded', 'false').and('be.focused');
  });
});
