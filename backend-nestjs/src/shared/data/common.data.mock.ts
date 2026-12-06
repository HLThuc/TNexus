export type MockTransactionManager = {
  query: jest.Mock;
  count: jest.Mock;
  save: jest.Mock;
  update: jest.Mock;
  createQueryBuilder: jest.Mock;
};
export type QbMock = {
  select: jest.Mock<QbMock, [unknown]>;
  where: jest.Mock<QbMock, [string, Record<string, unknown>?]>;
  andWhere: jest.Mock<QbMock, [string, Record<string, unknown>?]>;
  take: jest.Mock<QbMock, [number]>;
  orderBy: jest.Mock<QbMock, [string, 'ASC' | 'DESC']>;
  leftJoinAndSelect: jest.Mock<QbMock, [string, string]>;
  getRawOne: jest.Mock<Promise<unknown>, []>;
  getOne: jest.Mock<Promise<unknown>, []>;
  getMany: jest.Mock<Promise<unknown[]>, []>;
  getCount: jest.Mock<Promise<number>, []>;
  insert: jest.Mock<QbMock, []>;
  into: jest.Mock<QbMock, [unknown]>;
  values: jest.Mock<QbMock, [unknown]>;
  orUpdate: jest.Mock<QbMock, [unknown, unknown, unknown?]>;
  execute: jest.Mock<Promise<unknown>, []>;
  withDeleted: jest.Mock<QbMock, []>;
};
