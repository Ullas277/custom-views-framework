import { DynamicFilterToken, FilterValue } from './models';

export interface DynamicFilterContext {
  currentCohort: string;
  activeStatus: string;
}

export const DEFAULT_DYNAMIC_CONTEXT: DynamicFilterContext = {
  currentCohort: 'C1',
  activeStatus: 'Active',
};

export function resolveFilterValue(
  filter: FilterValue,
  context: DynamicFilterContext = DEFAULT_DYNAMIC_CONTEXT,
): string | string[] {
  if (filter.kind === 'static') {
    return filter.value;
  }

  switch (filter.token) {
    case 'currentCohort':
      return context.currentCohort;
    case 'activeStatus':
      return context.activeStatus;
    default: {
      const _exhaustive: never = filter.token;
      return _exhaustive;
    }
  }
}

export function dynamicTokenLabel(token: DynamicFilterToken): string {
  switch (token) {
    case 'currentCohort':
      return 'Current cohort';
    case 'activeStatus':
      return 'Active status';
    default: {
      const _exhaustive: never = token;
      return _exhaustive;
    }
  }
}

export function suggestViewName(filters: Record<string, FilterValue>): string {
  const entries = Object.entries(filters);
  if (entries.length === 0) {
    return 'My view';
  }

  const [field, value] = entries[0];
  const fieldLabel = field.charAt(0).toUpperCase() + field.slice(1);
  if (value.kind === 'dynamic') {
    return `${fieldLabel}: ${dynamicTokenLabel(value.token)}`;
  }

  const staticValue = Array.isArray(value.value)
    ? value.value.join(', ')
    : value.value;
  return `${fieldLabel}: ${staticValue}`;
}
