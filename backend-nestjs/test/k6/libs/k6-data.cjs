const { randomUUID } = require('node:crypto');
const {
  closeDataSource,
  createDataSource,
  createRedisClient,
  ensureDatabase,
  loadTestConfig,
  resetDatabase,
  runMigration,
  runSuperadminSeed,
} = require('./test-db.cjs');

const RESET_CONFIRMATION = 'RESET TEST DATABASE';

function quoteIdentifier(identifier) {
  return `"${identifier.replaceAll('"', '""')}"`;
}

function metadataFor(entities, tableName) {
  const metadata = entities.find((entity) => entity.tableName === tableName);
  if (!metadata)
    throw new Error(`Entity metadata for table "${tableName}" is missing from the built test application.`);
  return metadata;
}

function columnFor(metadata, propertyName) {
  const column = metadata.columns.find((item) => item.propertyName === propertyName);
  if (!column) throw new Error(`Required column "${propertyName}" is not present on table "${metadata.tableName}".`);
  return column;
}

function enumMember(column, desired) {
  const members = Array.isArray(column.enum) ? column.enum.map(String) : [];
  const match = members.find((member) => member.toLowerCase() === desired.toLowerCase());
  if (!match) throw new Error(`Could not resolve ${desired} from the enum metadata for "${column.propertyName}".`);
  return match;
}

function setValue(metadata, values, propertyName, value) {
  columnFor(metadata, propertyName);
  values[propertyName] = value;
}

async function insertEntity(dataSource, metadata, initialValues) {
  const values = { ...initialValues };
  const now = new Date();

  for (const column of metadata.columns) {
    if (column.isCreateDate || column.isUpdateDate) values[column.propertyName] ??= now;
    if (column.isPrimary && column.isGenerated && column.generationStrategy === 'uuid') {
      values[column.propertyName] ??= randomUUID();
    }
  }

  const missingRequired = metadata.columns.filter(
    (column) =>
      !column.isNullable &&
      !column.isPrimary &&
      !column.isGenerated &&
      column.default === undefined &&
      !(column.propertyName in values),
  );
  if (missingRequired.length > 0) {
    throw new Error(
      `Cannot safely insert into "${metadata.tableName}"; required columns were not identified: ${missingRequired
        .map((column) => column.propertyName)
        .join(', ')}.`,
    );
  }

  const columns = metadata.columns.filter((column) => column.propertyName in values);
  const parameters = columns.map((column) => values[column.propertyName]);
  const table = `${quoteIdentifier(metadata.schema || 'public')}.${quoteIdentifier(metadata.tableName)}`;
  const columnSql = columns.map((column) => quoteIdentifier(column.databaseName)).join(', ');
  const placeholders = parameters.map((_, index) => `$${index + 1}`).join(', ');
  const rows = await dataSource.query(
    `INSERT INTO ${table} (${columnSql}) VALUES (${placeholders}) RETURNING *`,
    parameters,
  );
  if (rows.length !== 1) throw new Error(`Insert into "${metadata.tableName}" did not return exactly one row.`);
  return rows[0];
}

async function waitForApi(baseUrl) {
  const deadline = Date.now() + 15000;
  while (Date.now() < deadline) {
    try {
      const response = await fetch(`${baseUrl}/internal/health/ready`);
      if (response.status < 500) return;
    } catch {
      // The test API may still be starting.
    }
    await new Promise((resolve) => setTimeout(resolve, 500));
  }
  throw new Error(`Test API did not become ready at ${baseUrl}/internal/health/ready.`);
}

async function jsonRequest(url, body) {
  return fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
}

async function changeSeededAdminPassword(baseUrl, email, newPassword, redis) {
  const forgotResponse = await jsonRequest(`${baseUrl}/auth/forgot-password`, { email });
  if (forgotResponse.status !== 202) {
    throw new Error(`Forgot-password request failed with HTTP ${forgotResponse.status}.`);
  }
  const token = await redis.get(`token:${email}`);
  if (!token) throw new Error('Could not get token.');
  const resetResponse = await jsonRequest(`${baseUrl}/auth/reset-password`, { email, newPassword, token });
  if (resetResponse.status === 200) return;
  throw new Error('Could not reset the seeded superadmin password using the token stored in test Redis.');
}

/** Reset all test database tables. Requires explicit confirmation to protect against accidental data loss. */
async function resetDb({ confirmation, config = loadTestConfig() } = {}) {
  if (confirmation !== RESET_CONFIRMATION) {
    throw new Error(`Refusing database reset. Pass { confirmation: '${RESET_CONFIRMATION}' } explicitly.`);
  }

  const dataSource = createDataSource(config);
  try {
    ensureDatabase();
    runMigration();
    await resetDatabase(dataSource);
    return { success: true };
  } finally {
    await closeDataSource(dataSource);
  }
}

/** Reset and seed the test DB, rotate the seeded superadmin password, then create one normal user and N owned devices. */
async function prepareK6Data(options = {}) {
  const config = options.config || loadTestConfig();
  const {
    confirmation,
    adminEmail = config.SUPERADMIN_EMAIL,
    newPassword,
    userEmail = 'k6-user@example.com',
    userName = 'k6 load user',
    deviceCount = 10,
    devicePrefix = 'k6-device',
    baseUrl = 'http://api.localhost/api/v1',
  } = options;
  const redis = createRedisClient(config);
  await redis.flushdb();
  await redis.publish('cache-clear', 'clear');

  if (confirmation !== RESET_CONFIRMATION) {
    throw new Error(`Refusing database reset. Pass { confirmation: '${RESET_CONFIRMATION}' } explicitly.`);
  }
  if (!adminEmail) throw new Error('Pass adminEmail or provide SUPERADMIN_EMAIL in the test config file.');
  if (typeof newPassword !== 'string' || newPassword.length === 0) throw new Error('newPassword is required.');
  if (!Number.isSafeInteger(deviceCount) || deviceCount < 1) throw new Error('deviceCount must be a positive integer.');
  if (userEmail.toLowerCase() === adminEmail.toLowerCase()) {
    throw new Error('userEmail must differ from adminEmail.');
  }

  const dataSource = createDataSource(config);
  try {
    ensureDatabase();
    await waitForApi(baseUrl.replace(/\/api\/v1\/?$/, ''));
    runMigration();
    await resetDatabase(dataSource);
    runSuperadminSeed();
    await changeSeededAdminPassword(baseUrl, adminEmail, newPassword, redis);

    const userMetadata = metadataFor(dataSource.entityMetadatas, 'users');
    const deviceMetadata = metadataFor(dataSource.entityMetadatas, 'devices');
    const emailColumn = columnFor(userMetadata, 'email');
    const passwordColumn = userMetadata.columns.find((column) => /^password(hash)?$/i.test(column.propertyName));
    if (!passwordColumn) throw new Error('Could not identify the password-hash column on the users entity.');

    const table = `${quoteIdentifier(userMetadata.schema || 'public')}.${quoteIdentifier(userMetadata.tableName)}`;
    const adminRows = await dataSource.query(
      `SELECT * FROM ${table} WHERE ${quoteIdentifier(emailColumn.databaseName)} = $1 LIMIT 1`,
      [adminEmail],
    );
    const seededAdmin = adminRows[0];
    if (!seededAdmin) throw new Error('Seeded superadmin row was not found after running the seed command.');
    const userPrimaryColumn = userMetadata.primaryColumns[0];
    if (!userPrimaryColumn) throw new Error('Users entity metadata has no primary key.');
    const parentId = seededAdmin[userPrimaryColumn.databaseName];
    const passwordHash = seededAdmin[passwordColumn.databaseName];
    if (parentId === undefined || typeof passwordHash !== 'string' || passwordHash.length === 0) {
      throw new Error('Could not read the seeded superadmin ID and password hash from the database.');
    }

    const userValues = {};
    setValue(userMetadata, userValues, 'email', userEmail);
    setValue(userMetadata, userValues, 'name', userName);
    setValue(userMetadata, userValues, passwordColumn.propertyName, passwordHash);
    setValue(userMetadata, userValues, 'parentId', parentId);
    setValue(userMetadata, userValues, 'role', enumMember(columnFor(userMetadata, 'role'), 'USER'));
    setValue(userMetadata, userValues, 'status', enumMember(columnFor(userMetadata, 'status'), 'ACTIVE'));
    const userRow = await insertEntity(dataSource, userMetadata, userValues);
    const userId = userRow[userPrimaryColumn.databaseName];
    if (userId === undefined) throw new Error('Inserted load user did not return its primary key.');

    const statusColumn = columnFor(deviceMetadata, 'status');
    const deviceIdColumn = deviceMetadata.primaryColumns[0];
    if (!deviceIdColumn) throw new Error('Devices entity metadata has no primary key.');
    const deviceIds = [];
    const deviceTokens = [];
    for (let index = 1; index <= deviceCount; index += 1) {
      const deviceValues = {};
      const deviceToken = randomUUID();
      setValue(deviceMetadata, deviceValues, 'name', `${devicePrefix}-${index}`);
      setValue(deviceMetadata, deviceValues, 'status', enumMember(statusColumn, 'OFFLINE'));
      setValue(deviceMetadata, deviceValues, 'token', deviceToken);
      setValue(deviceMetadata, deviceValues, 'userId', userId);
      const deviceRow = await insertEntity(dataSource, deviceMetadata, deviceValues);
      if (String(deviceRow[columnFor(deviceMetadata, 'userId').databaseName]) !== String(userId)) {
        throw new Error('A generated device was not assigned to the newly created user.');
      }
      const id = deviceRow[deviceIdColumn.databaseName];
      if (id === undefined) throw new Error(`Inserted device ${index} did not return its primary key.`);
      deviceIds.push(String(id));
      deviceTokens.push(deviceToken);
    }

    return {
      adminEmail,
      user: { id: String(userId), email: userEmail },
      deviceIds,
      deviceTokens,
    };
  } finally {
    await redis.quit();
    await closeDataSource(dataSource);
  }
}

module.exports = { RESET_CONFIRMATION, prepareK6Data, resetDb };
