export type MockTransactionManager = {
  query: jest.Mock;
  count: jest.Mock;
  save: jest.Mock;
  update: jest.Mock;
  createQueryBuilder: jest.Mock;
};
