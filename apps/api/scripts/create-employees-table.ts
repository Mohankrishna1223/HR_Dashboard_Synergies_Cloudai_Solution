import dotenv from 'dotenv';
import path from 'path';
import { ensureProductionEmployeeTable } from '../src/dynamodb.js';

dotenv.config({ path: path.resolve(process.cwd(), '.env') });
dotenv.config({ path: path.resolve(process.cwd(), 'apps/api/.env') });

async function main() {
  const status = await ensureProductionEmployeeTable();
  console.log('Production DynamoDB Employee table ready:');
  console.log(JSON.stringify(status, null, 2));
}

main().catch((err) => {
  console.error('Failed to provision DynamoDB Employee table:', err instanceof Error ? err.message : err);
  process.exit(1);
});
