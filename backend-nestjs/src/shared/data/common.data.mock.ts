export type MockTransactionManager = {
  query: jest.Mock;
  count: jest.Mock;
  save: jest.Mock;
  createQueryBuilder: jest.Mock;
};
