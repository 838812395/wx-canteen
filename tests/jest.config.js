module.exports = {
  testEnvironment: 'node',
  testMatch: ['**/*.test.js'],
  verbose: true,
  collectCoverageFrom: [
    '**/*.js',
    '!jest.config.js',
    '!node_modules/**'
  ]
};
