/// <reference types="cypress" />

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Cypress {
    interface Chainable {
      loginAs(email: string, password?: string): Chainable<void>;
    }
  }
}

Cypress.Commands.add('loginAs', (email: string, password = 'Sanad!2026') => {
  cy.visit('/login');
  cy.get('input[type="email"]').clear().type(email);
  cy.get('input[type="password"]').clear().type(password, { log: false });
  cy.contains('button', /دخول|Sign in/).click();
  cy.location('pathname', { timeout: 20000 }).should('not.eq', '/login');
});

export {};
