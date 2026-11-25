export type ImportConfirmation = { id: string; revision: string };
export type ImportResponse =
  | { id: string; status: 'added' | 'updated' | 'unchanged' | 'skipped' }
  | { id: string; status: 'confirmation_required'; existing: ImportConfirmation & { title: string } };
