export const environment = {
  production: true,
  // CI serves the built app on 127.0.0.1:4300 and starts the real ASP.NET Core API
  // on 127.0.0.1:5099, so the Cypress specs exercise the actual HTTP layer.
  apiBaseUrl: 'http://127.0.0.1:5099',
};
