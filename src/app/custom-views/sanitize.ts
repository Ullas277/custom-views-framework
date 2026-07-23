import {
  ApplyViewResult,
  createExxatDefaultState,
  GridViewState,
  LOCATION_COLUMN_IDS,
} from './models';

const ALLOWED_FILTER_FIELDS = new Set([
  'status',
  'state',
  'city',
  'site',
  'cohort',
  'programs',
  'contract',
  'tags',
  'categories',
  'linkedExxatOne',
]);

const ALLOWED_PAGE_SIZES = new Set([25, 50, 100, 200]);

/**
 * Apply a saved view against the current grid schema.
 * Missing columns/filters are ignored with warnings (graceful degrade).
 */
export function sanitizeViewState(
  incoming: GridViewState,
  availableColumns: readonly string[] = LOCATION_COLUMN_IDS,
): ApplyViewResult {
  const warnings: string[] = [];
  const defaults = createExxatDefaultState();
  const available = new Set(availableColumns);

  const columns = incoming.columns.filter((id) => available.has(id));
  const removedColumns = incoming.columns.filter((id) => !available.has(id));
  if (removedColumns.length > 0) {
    warnings.push(
      `Ignored removed columns: ${removedColumns.join(', ')}.`,
    );
  }
  if (columns.length === 0) {
    columns.push(...defaults.columns.filter((id) => available.has(id)));
    warnings.push('No valid columns remained; restored default columns.');
  }

  const filters: GridViewState['filters'] = {};
  for (const [field, value] of Object.entries(incoming.filters ?? {})) {
    if (!ALLOWED_FILTER_FIELDS.has(field)) {
      warnings.push(`Ignored unavailable filter: ${field}.`);
      continue;
    }
    filters[field] = value;
  }

  let sort = incoming.sort;
  if (sort && !available.has(sort.columnId)) {
    warnings.push(`Ignored sort on removed column: ${sort.columnId}.`);
    sort = defaults.sort;
  }

  let pageSize = incoming.pageSize;
  if (!ALLOWED_PAGE_SIZES.has(pageSize)) {
    warnings.push(`Unsupported page size ${pageSize}; using ${defaults.pageSize}.`);
    pageSize = defaults.pageSize;
  }

  return {
    state: {
      filters,
      searchTerm: incoming.searchTerm ?? '',
      columns,
      sort,
      pageSize,
    },
    warnings,
  };
}
