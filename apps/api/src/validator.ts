import * as XLSX from 'xlsx';

export type LetterType = 'offer_letter' | 'appointment_letter';

export interface ValidatedRecipient {
  employeeId: string;
  name: string;
  email: string;
  pdfFilename: string;
}

export interface CampaignValidationReport {
  valid: boolean;
  errors: string[];
  warnings: string[];
  recipients: ValidatedRecipient[];
}

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function normalizeHeader(key: string): string {
  return key.trim().toLowerCase().replace(/[\s_-]+/g, '');
}

function getField(row: Record<string, unknown>, candidates: string[]): string {
  for (const [rawKey, rawValue] of Object.entries(row)) {
    if (candidates.includes(normalizeHeader(rawKey))) {
      return String(rawValue ?? '').trim();
    }
  }
  return '';
}

function toSafeSlug(value: string): string {
  return value
    .trim()
    .replace(/[^a-zA-Z0-9_-]+/g, '_')
    .replace(/^_+|_+$/g, '') || 'Candidate';
}

/**
 * Validates candidate/employee rows from Excel/CSV and generates safe per-recipient PDF filenames.
 */
export function validateCampaignSpreadsheet(
  spreadsheetBuffer: Buffer,
  letterType: LetterType = 'offer_letter'
): CampaignValidationReport {
  const errors: string[] = [];
  const warnings: string[] = [];
  const recipients: ValidatedRecipient[] = [];

  let rows: Record<string, unknown>[] = [];
  try {
    const workbook = XLSX.read(spreadsheetBuffer, { type: 'buffer' });
    const firstSheetName = workbook.SheetNames[0];
    if (!firstSheetName) {
      return {
        valid: false,
        errors: ['Spreadsheet contains no worksheets.'],
        warnings,
        recipients,
      };
    }
    const sheet = workbook.Sheets[firstSheetName];
    rows = XLSX.utils.sheet_to_json<Record<string, unknown>>(sheet, { defval: '' });
  } catch (err) {
    return {
      valid: false,
      errors: [`Failed to parse spreadsheet: ${(err as Error).message}`],
      warnings,
      recipients,
    };
  }

  if (rows.length === 0) {
    return {
      valid: false,
      errors: ['Spreadsheet contains no recipient rows.'],
      warnings,
      recipients,
    };
  }

  const seenEmployeeIds = new Set<string>();
  const seenEmails = new Set<string>();
  const seenFilenames = new Set<string>();

  rows.forEach((row, index) => {
    const rowNumber = index + 2;
    const employeeId = getField(row, ['employeeid', 'empid', 'id']);
    const name = getField(row, ['name', 'candidatename', 'fullname', 'employeename']);
    const email = getField(row, ['email', 'emailaddress', 'mail']).toLowerCase();

    if (!employeeId) {
      errors.push(`Row ${rowNumber}: Missing Employee_ID.`);
    } else if (seenEmployeeIds.has(employeeId)) {
      errors.push(`Row ${rowNumber}: Duplicate Employee_ID "${employeeId}".`);
    } else {
      seenEmployeeIds.add(employeeId);
    }

    if (!name) {
      errors.push(`Row ${rowNumber}: Missing candidate Name.`);
    }

    if (!email || !EMAIL_REGEX.test(email)) {
      errors.push(`Row ${rowNumber}: Invalid or missing Email "${email}".`);
    } else if (seenEmails.has(email)) {
      errors.push(`Row ${rowNumber}: Duplicate Email "${email}".`);
    } else {
      seenEmails.add(email);
    }

    if (employeeId && name && email) {
      const filePrefix = letterType === 'appointment_letter' ? 'Appointment_Letter' : 'Offer_Letter';
      let baseFilename = `${filePrefix}_${toSafeSlug(employeeId)}_${toSafeSlug(name)}.pdf`;
      let counter = 2;
      while (seenFilenames.has(baseFilename)) {
        baseFilename = `${filePrefix}_${toSafeSlug(employeeId)}_${toSafeSlug(name)}_${counter}.pdf`;
        counter++;
      }
      seenFilenames.add(baseFilename);

      recipients.push({
        employeeId,
        name,
        email,
        pdfFilename: baseFilename,
      });
    }
  });

  return {
    valid: errors.length === 0,
    errors,
    warnings,
    recipients,
  };
}
