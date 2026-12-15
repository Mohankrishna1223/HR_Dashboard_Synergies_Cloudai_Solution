import {
  CreateTableCommand,
  DescribeTableCommand,
  DynamoDBClient,
  ResourceNotFoundException,
  waitUntilTableExists,
} from '@aws-sdk/client-dynamodb';
import {
  DeleteCommand,
  DynamoDBDocumentClient,
  ScanCommand,
  UpdateCommand,
} from '@aws-sdk/lib-dynamodb';
import dotenv from 'dotenv';
import fs from 'fs';
import path from 'path';

const RUNTIME_DIR =
  typeof __dirname !== 'undefined' ? __dirname : path.resolve(process.cwd(), 'src');
const ENV_FILE_PATH = path.resolve(RUNTIME_DIR, '../.env');

function readRuntimeEnv(key: string): string {
  const fromProcess = (process.env[key] || '').trim();
  if (fromProcess) return fromProcess;
  if (fs.existsSync(ENV_FILE_PATH)) {
    const parsed = dotenv.parse(fs.readFileSync(ENV_FILE_PATH));
    return (parsed[key] || '').trim();
  }
  return '';
}

export interface EmployeeRecord {
  employee_id: string;
  name: string;
  email: string;
  department: string;
  designation: string;
  employment_type: 'Full-Time' | 'Probation' | 'Contract' | 'Internship';
  letter_type: 'offer_letter' | 'appointment_letter' | 'none';
  joining_date: string;
  compensation: string;
  monthly_salary?: string | null;
  work_location: string;
  reporting_to: string;
  status: 'ACTIVE' | 'OFFER_ISSUED' | 'APPOINTED' | 'INACTIVE';
  source_campaign_id: string | null;
  created_at: string;
  updated_at: string;
}

export interface EmployeeTableStatus {
  configured: boolean;
  region: string;
  tableName: string;
  exists: boolean;
  tableStatus: string;
  itemCount: number;
  billingMode: string;
  partitionKey: string;
  gsiName: string;
}

export function getDynamoConfig(): {
  region: string;
  tableName: string;
  accessKeyId: string;
  secretAccessKey: string;
  sessionToken: string;
  endpoint: string;
} {
  return {
    region: readRuntimeEnv('AWS_REGION') || 'ap-south-1',
    tableName: readRuntimeEnv('DYNAMODB_EMPLOYEES_TABLE') || 'synergy_hr_employees',
    accessKeyId: readRuntimeEnv('AWS_ACCESS_KEY_ID'),
    secretAccessKey: readRuntimeEnv('AWS_SECRET_ACCESS_KEY'),
    sessionToken: readRuntimeEnv('AWS_SESSION_TOKEN'),
    endpoint: readRuntimeEnv('DYNAMODB_ENDPOINT'),
  };
}

export function isDynamoConfigured(): boolean {
  const cfg = getDynamoConfig();
  return Boolean((cfg.accessKeyId && cfg.secretAccessKey) || cfg.endpoint);
}

let cachedClients: { cacheKey: string; raw: DynamoDBClient; doc: DynamoDBDocumentClient } | null = null;

function getDynamoClients(): { raw: DynamoDBClient; doc: DynamoDBDocumentClient; tableName: string; region: string } {
  const cfg = getDynamoConfig();
  if (!isDynamoConfigured()) {
    throw new Error(
      'AWS DynamoDB credentials are not configured. Set AWS_REGION, AWS_ACCESS_KEY_ID, AWS_SECRET_ACCESS_KEY, and DYNAMODB_EMPLOYEES_TABLE.'
    );
  }
  const cacheKey = `${cfg.region}|${cfg.tableName}|${cfg.accessKeyId}|${cfg.endpoint}`;
  if (cachedClients && cachedClients.cacheKey === cacheKey) {
    return {
      raw: cachedClients.raw,
      doc: cachedClients.doc,
      tableName: cfg.tableName,
      region: cfg.region,
    };
  }

  const raw = new DynamoDBClient({
    region: cfg.region,
    ...(cfg.endpoint ? { endpoint: cfg.endpoint } : {}),
    ...(cfg.accessKeyId && cfg.secretAccessKey
      ? {
          credentials: {
            accessKeyId: cfg.accessKeyId,
            secretAccessKey: cfg.secretAccessKey,
            ...(cfg.sessionToken ? { sessionToken: cfg.sessionToken } : {}),
          },
        }
      : {}),
  });
  const doc = DynamoDBDocumentClient.from(raw, {
    marshallOptions: { removeUndefinedValues: true },
  });
  cachedClients = { cacheKey, raw, doc };
  return { raw, doc, tableName: cfg.tableName, region: cfg.region };
}

/**
 * Inspects the production DynamoDB Employee table without modifying AWS state.
 */
export async function describeEmployeeTable(): Promise<EmployeeTableStatus> {
  const cfg = getDynamoConfig();
  const base: EmployeeTableStatus = {
    configured: isDynamoConfigured(),
    region: cfg.region,
    tableName: cfg.tableName,
    exists: false,
    tableStatus: isDynamoConfigured() ? 'UNKNOWN' : 'UNCONFIGURED',
    itemCount: 0,
    billingMode: 'PAY_PER_REQUEST',
    partitionKey: 'employee_id (String)',
    gsiName: 'email-index',
  };

  if (!base.configured) {
    return base;
  }

  const { raw, tableName } = getDynamoClients();
  try {
    const out = await raw.send(new DescribeTableCommand({ TableName: tableName }));
    const tbl = out.Table;
    return {
      ...base,
      exists: true,
      tableStatus: tbl?.TableStatus || 'ACTIVE',
      itemCount: tbl?.ItemCount ?? 0,
      billingMode: tbl?.BillingModeSummary?.BillingMode || 'PAY_PER_REQUEST',
    };
  } catch (err) {
    if (err instanceof ResourceNotFoundException || (err as { name?: string }).name === 'ResourceNotFoundException') {
      return {
        ...base,
        exists: false,
        tableStatus: 'NOT_FOUND',
      };
    }
    throw err;
  }
}

/**
 * Creates the production DynamoDB Employee table (on-demand billing + email GSI) if it does not exist.
 */
export async function ensureProductionEmployeeTable(): Promise<EmployeeTableStatus> {
  const current = await describeEmployeeTable();
  if (!current.configured) {
    throw new Error(
      'AWS DynamoDB credentials are not configured. Set AWS_REGION, AWS_ACCESS_KEY_ID, AWS_SECRET_ACCESS_KEY, and DYNAMODB_EMPLOYEES_TABLE.'
    );
  }
  if (current.exists) {
    return current;
  }

  const { raw, tableName } = getDynamoClients();
  await raw.send(
    new CreateTableCommand({
      TableName: tableName,
      BillingMode: 'PAY_PER_REQUEST',
      AttributeDefinitions: [
        { AttributeName: 'employee_id', AttributeType: 'S' },
        { AttributeName: 'email', AttributeType: 'S' },
      ],
      KeySchema: [{ AttributeName: 'employee_id', KeyType: 'HASH' }],
      GlobalSecondaryIndexes: [
        {
          IndexName: 'email-index',
          KeySchema: [{ AttributeName: 'email', KeyType: 'HASH' }],
          Projection: { ProjectionType: 'ALL' },
        },
      ],
      Tags: [
        { Key: 'Application', Value: 'SynergyHRMail' },
        { Key: 'Environment', Value: 'production' },
      ],
    })
  );

  await waitUntilTableExists({ client: raw, maxWaitTime: 60 }, { TableName: tableName });
  return describeEmployeeTable();
}

/**
 * Lists employee records from DynamoDB ordered by most recently updated.
 */
export async function listEmployeesFromDynamo(searchQuery = ''): Promise<EmployeeRecord[]> {
  const { doc, tableName } = getDynamoClients();
  const items: EmployeeRecord[] = [];
  let exclusiveStartKey: Record<string, unknown> | undefined;

  do {
    const res = await doc.send(
      new ScanCommand({
        TableName: tableName,
        ExclusiveStartKey: exclusiveStartKey,
      })
    );
    if (res.Items) {
      items.push(...(res.Items as EmployeeRecord[]));
    }
    exclusiveStartKey = res.LastEvaluatedKey as Record<string, unknown> | undefined;
  } while (exclusiveStartKey);

  const q = searchQuery.trim().toLowerCase();
  const filtered = q
    ? items.filter(
        (item) =>
          item.employee_id.toLowerCase().includes(q) ||
          item.name.toLowerCase().includes(q) ||
          item.email.toLowerCase().includes(q) ||
          item.designation.toLowerCase().includes(q) ||
          item.department.toLowerCase().includes(q)
      )
    : items;

  filtered.sort((a, b) => (b.updated_at || '').localeCompare(a.updated_at || ''));
  return filtered;
}

/**
 * Inserts or updates an employee record in the production DynamoDB Employee table.
 */
export async function upsertEmployeeInDynamo(
  input: Omit<EmployeeRecord, 'created_at' | 'updated_at' | 'source_campaign_id'> &
    Pick<Partial<EmployeeRecord>, 'source_campaign_id'>
): Promise<EmployeeRecord> {
  const { doc, tableName } = getDynamoClients();
  const now = new Date().toISOString();
  const { employee_id, ...fields } = input;
  const names: Record<string, string> = { '#created': 'created_at' };
  const values: Record<string, string | null> = { ':now': now };
  const updates = ['#created = if_not_exists(#created, :now)'];
  for (const [field, value] of Object.entries({
    ...fields,
    email: input.email.trim().toLowerCase(),
    updated_at: now,
  })) {
    if (value === undefined) continue;
    names[`#${field}`] = field;
    values[`:${field}`] = value;
    updates.push(`#${field} = :${field}`);
  }

  const result = await doc.send(
    new UpdateCommand({
      TableName: tableName,
      Key: { employee_id: employee_id.trim() },
      UpdateExpression: `SET ${updates.join(', ')}`,
      ExpressionAttributeNames: names,
      ExpressionAttributeValues: values,
      ReturnValues: 'ALL_NEW',
    })
  );

  return { source_campaign_id: null, ...result.Attributes } as EmployeeRecord;
}

/**
 * Deletes an employee record by employee_id from DynamoDB.
 */
export async function deleteEmployeeFromDynamo(employeeId: string): Promise<void> {
  const { doc, tableName } = getDynamoClients();
  await doc.send(
    new DeleteCommand({
      TableName: tableName,
      Key: { employee_id: employeeId.trim() },
    })
  );
}
