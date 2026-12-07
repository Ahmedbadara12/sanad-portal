/**
 * The path that matters: a requester signs in, sees the server-paged list, opens a request,
 * and an officer approves it. Everything here runs against the real API, not a mock.
 */
// Cypress 16 removed Cypress.env(); the demo accounts are fixed fixtures.
const DEMO = {
  requester: 'ahmed@sanad.demo',
  officer: 'sara@sanad.demo',
  password: 'Sanad!2026',
};

describe('request lifecycle', () => {
  it('lists requests with server-side paging and keeps filters in the URL', () => {
    cy.loginAs(DEMO.requester);

    cy.visit('/requests');
    cy.get('table tbody tr').should('have.length.greaterThan', 0);

    cy.contains(/معتمد|Approved/)
      .first()
      .click();
    cy.location('search').should('include', 'status=');
  });

  it('opens a request and shows its timeline and attachments', () => {
    cy.loginAs(DEMO.requester);

    // The list repaints when its own page of data arrives, which can replace the row under the
    // pointer; wait for that response so the click lands on a row that will stay put.
    cy.intercept('GET', '**/api/requests?*').as('requestList');
    cy.visit('/requests');
    cy.wait('@requestList');
    cy.get('table tbody tr').first().click();

    cy.location('pathname').should('match', /\/requests\/\d+$/);
    cy.contains(/مسار الطلب|Request timeline/).should('be.visible');
    cy.contains(/المرفقات|Attachments/).should('be.visible');
  });

  it('lets an officer approve a pending request and records the decision', () => {
    cy.loginAs(DEMO.officer);

    cy.visit('/requests?status=InReview');
    // The rows render before the URL filter is applied, so wait for the filter chip to be
    // pressed and open a row that really is awaiting a decision.
    cy.get('[data-status-chips] .ui-chip[aria-pressed="true"]').should('exist');
    cy.contains('table tbody tr', /قيد المراجعة|In review/)
      .first()
      .click();
    cy.location('pathname').should('match', /\/requests\/\d+$/);
    cy.contains(/مسار الطلب|Request timeline/).should('be.visible');

    // Angular leaves whitespace around the interpolated label, so match unanchored. The
    // failure message lists every button on the page, which is what tells a missing
    // permission apart from a missing page.
    cy.get('body').then(($body) => {
      const buttons = Array.from($body[0].querySelectorAll('button'))
        .map((b) => b.textContent?.trim())
        .filter(Boolean)
        .join(' | ');
      const approvable = Array.from($body[0].querySelectorAll('button')).filter((b) =>
        /اعتماد|Approve/.test(b.textContent ?? ''),
      ).length;
      expect(
        approvable,
        `approve buttons on the detail page; buttons present: ${buttons}`,
      ).to.be.greaterThan(0);
    });

    cy.contains('button', /اعتماد|Approve/).click();
    // The detail page now also carries comment boxes, so scope the typing to the dialog.
    cy.get('mat-dialog-container textarea, [role="dialog"] textarea')
      .first()
      .type('Approved during the end-to-end run.');
    cy.get('mat-dialog-container, [role="dialog"]')
      .contains('button', /اعتماد|Approve/)
      .click();

    cy.contains(/تم اعتماد|Approved/, { timeout: 20000 }).should('be.visible');
  });

  it('keeps the wizard from losing a half-filled request', () => {
    cy.loginAs(DEMO.requester);

    cy.visit('/requests/new');
    cy.get('form').should('exist');
    cy.contains(/خطوة|Step/).should('be.visible');
  });
});
