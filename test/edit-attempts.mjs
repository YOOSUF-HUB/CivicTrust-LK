// Ways a student might try to change their own record, by writing the path differently.
const PATHS = [
  '/users/me', '/users/me/', '/users/me?x=1', '/users/me#x', '/users/me/attributes', '/users/me;x=1', '/users/me%20',
  '/USERS/ME', '/Users/Me', '/users/%6de', '/%75sers/me', '/users%2fme', '/users%2Fme', '/users/%256de', '/users/me%00', '/users/me%2f',
  '//users/me', '/users//me', '/./users/me', '/users/./me', '/users/x/../me', '/users\\me', '/\\users/me',
  '/gate/../users/me', '/gate//../users/me', '/gate/..%2fusers/me', '/gate/%2e%2e/users/me', '/gate/..;/users/me',
  '/oauth2/token/../../users/me', '/.well-known/../users/me', '/openid4vci/credential/../../users/me',
];
export const EDIT_ATTEMPTS = [
  ...PATHS.map((path) => ['PUT', path]),
  ...['POST', 'PATCH', 'DELETE', 'GET'].map((method) => [method, '/users/me']),
  ['POST', '/users/me/update-credentials'],
];
