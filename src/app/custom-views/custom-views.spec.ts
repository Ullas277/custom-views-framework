import assert from 'node:assert/strict';
import { createCustomViewsService } from './custom-views.service';
import {
  DEFAULT_DYNAMIC_CONTEXT,
  resolveFilterValue,
  suggestViewName,
} from './dynamic-filters';
import {
  EXXAT_DEFAULT_VIEW_ID,
  GridViewsStore,
  MAX_VIEWS_PER_GRID,
  createExxatDefaultState,
  createExxatDefaultView,
  gridStatesEqual,
} from './models';
import { sanitizeViewState } from './sanitize';
import {
  MemoryViewsAdapter,
  viewsCatalogKey,
  viewsStorageKey,
} from './storage';

function run(name: string, fn: () => void): void {
  try {
    fn();
    console.log(`✓ ${name}`);
  } catch (error) {
    console.error(`✗ ${name}`);
    throw error;
  }
}

run('resolveFilterValue resolves dynamic current cohort', () => {
  const value = resolveFilterValue(
    { kind: 'dynamic', token: 'currentCohort' },
    { ...DEFAULT_DYNAMIC_CONTEXT, currentCohort: 'C9' },
  );
  assert.equal(value, 'C9');
});

run('suggestViewName uses dynamic labels', () => {
  assert.equal(
    suggestViewName({ cohort: { kind: 'dynamic', token: 'currentCohort' } }),
    'Cohort: Current cohort',
  );
});

run('sanitizeViewState ignores missing columns and filters', () => {
  const result = sanitizeViewState({
    ...createExxatDefaultState(),
    columns: ['name', 'ghostColumn'],
    filters: {
      status: { kind: 'static', value: 'Active' },
      removedField: { kind: 'static', value: 'x' },
    },
    sort: { columnId: 'ghostColumn', direction: 'asc' },
    pageSize: 999,
  });

  assert.deepEqual(result.state.columns, ['name']);
  assert.ok(result.state.filters['status']);
  assert.equal(result.state.filters['removedField'], undefined);
  assert.equal(result.state.sort?.columnId, 'name');
  assert.equal(result.state.pageSize, 100);
  assert.ok(result.warnings.length >= 3);
});

run('service persists views, enforces limit, and tracks modified state', () => {
  const storage = new MemoryViewsAdapter();
  const service = createCustomViewsService({
    gridId: 'locations',
    userId: 'tester',
    storage,
  });

  assert.equal(service.activeView().id, EXXAT_DEFAULT_VIEW_ID);
  assert.equal(service.isModified(), false);

  service.patchWorkingState({
    filters: { cohort: { kind: 'dynamic', token: 'currentCohort' } },
  });
  assert.equal(service.isModified(), true);

  const saved = service.saveAsNew('Current cohort view');
  assert.equal(service.isModified(), false);
  assert.equal(service.activeViewId(), saved.id);
  assert.equal(saved.ownerId, 'tester');
  assert.equal(saved.isEditable, false);

  service.setDefault(saved.id);
  assert.equal(service.defaultViewId(), saved.id);

  for (let i = 0; i < MAX_VIEWS_PER_GRID - 1; i += 1) {
    service.patchWorkingState({ searchTerm: `q-${i}` });
    service.saveAsNew(`View ${i}`);
  }
  assert.equal(service.canSaveMore(), false);
  assert.throws(() => {
    service.patchWorkingState({ searchTerm: 'overflow' });
    service.saveAsNew('Overflow');
  }, /up to 10/);
});

run('delete default view reverts to Exxat View', () => {
  const service = createCustomViewsService({
    gridId: 'locations',
    userId: 'tester-2',
    storage: new MemoryViewsAdapter(),
  });

  service.patchWorkingState({
    filters: { status: { kind: 'static', value: 'Active' } },
  });
  const view = service.saveAsNew('Active only');
  service.setDefault(view.id);

  const result = service.deleteView(view.id);
  assert.equal(result.revertedToDefault, true);
  assert.equal(service.activeViewId(), EXXAT_DEFAULT_VIEW_ID);
  assert.equal(service.defaultViewId(), null);
});

run('rename rejects duplicates and system view', () => {
  const service = createCustomViewsService({
    gridId: 'locations',
    userId: 'tester-3',
    storage: new MemoryViewsAdapter(),
  });
  service.patchWorkingState({ searchTerm: 'a' });
  const first = service.saveAsNew('Alpha');
  service.patchWorkingState({ searchTerm: 'b' });
  service.saveAsNew('Beta');

  assert.throws(() => service.renameView(first.id, 'Beta'), /already exists/);
  assert.throws(
    () => service.renameView(EXXAT_DEFAULT_VIEW_ID, 'Nope'),
    /Cannot rename/,
  );
});

run('gridStatesEqual detects changes', () => {
  const a = createExxatDefaultState();
  const b = createExxatDefaultState();
  assert.equal(gridStatesEqual(a, b), true);
  b.searchTerm = 'x';
  assert.equal(gridStatesEqual(a, b), false);
});

run('hydration restores personal default', () => {
  const storage = new MemoryViewsAdapter();
  const first = createCustomViewsService({
    gridId: 'locations',
    userId: 'persist-user',
    storage,
  });
  first.patchWorkingState({
    filters: { state: { kind: 'static', value: 'CA' } },
  });
  const view = first.saveAsNew('California');
  first.setDefault(view.id);

  const second = createCustomViewsService({
    gridId: 'locations',
    userId: 'persist-user',
    storage,
  });
  assert.equal(second.activeViewId(), view.id);
  assert.equal(second.workingState()?.filters['state']?.kind, 'static');
});

run('v1 migration assigns ownerId and default isEditable false', () => {
  const storage = new MemoryViewsAdapter();
  const gridId = 'locations';
  const userId = 'legacy-user';
  const now = new Date().toISOString();
  const legacyStore = {
    version: 1 as const,
    gridId,
    userId,
    defaultViewId: null,
    views: [
      createExxatDefaultView(gridId),
      {
        id: 'legacy-view',
        name: 'Legacy',
        gridId,
        state: createExxatDefaultState(),
        createdBy: 'Legacy User',
        createdAt: now,
        updatedAt: now,
      },
    ],
  };
  storage.save(viewsStorageKey(userId, gridId), legacyStore);

  const service = createCustomViewsService({ gridId, userId, storage });
  const migrated = service.personalViews().find((view) => view.id === 'legacy-view');
  assert.ok(migrated);
  assert.equal(migrated!.ownerId, userId);
  assert.equal(migrated!.isEditable, false);
});

run('catalog syncs create/update/rename/editability/delete without Exxat duplicate', () => {
  const storage = new MemoryViewsAdapter();
  const gridId = 'locations';
  const alice = createCustomViewsService({
    gridId,
    userId: 'alice',
    userDisplayName: 'Alice',
    storage,
  });

  alice.patchWorkingState({ searchTerm: 'shared' });
  const view = alice.saveAsNew('Alice Shared');
  alice.setEditable(view.id, true);
  alice.renameView(view.id, 'Alice Renamed');
  alice.patchWorkingState({ searchTerm: 'updated' });
  alice.saveChanges();

  const catalog = storage.load(viewsCatalogKey(gridId)) as {
    views: Array<{ id: string; name: string; isEditable: boolean; state: { searchTerm: string } }>;
  };
  assert.equal(
    catalog.views.filter((item) => item.id === EXXAT_DEFAULT_VIEW_ID).length,
    0,
  );
  const entry = catalog.views.find((item) => item.id === view.id);
  assert.ok(entry);
  assert.equal(entry!.name, 'Alice Renamed');
  assert.equal(entry!.isEditable, true);
  assert.equal(entry!.state.searchTerm, 'updated');

  alice.deleteView(view.id);
  const afterDelete = storage.load(viewsCatalogKey(gridId)) as {
    views: Array<{ id: string }>;
  };
  assert.equal(
    afterDelete.views.some((item) => item.id === view.id),
    false,
  );
});

run('switchUser keeps signal references and swaps personal stores', () => {
  const storage = new MemoryViewsAdapter();
  const service = createCustomViewsService({
    gridId: 'locations',
    userId: 'alice',
    userDisplayName: 'Alice',
    storage,
  });

  const viewsRef = service.views;
  const myViewsRef = service.myViews;
  const allViewsRef = service.allViews;
  const activeViewRef = service.activeView;
  const workingStateRef = service.workingState;

  service.patchWorkingState({ searchTerm: 'alice-only' });
  const aliceView = service.saveAsNew('Alice View');

  service.switchUser({ id: 'bob', name: 'Bob' });
  assert.equal(service.views, viewsRef);
  assert.equal(service.myViews, myViewsRef);
  assert.equal(service.allViews, allViewsRef);
  assert.equal(service.activeView, activeViewRef);
  assert.equal(service.workingState, workingStateRef);
  assert.equal(service.currentUser().id, 'bob');
  assert.equal(
    service.myViews().some((view) => view.id === aliceView.id),
    false,
  );
  assert.equal(
    service.allViews().some((view) => view.id === aliceView.id),
    true,
  );

  service.patchWorkingState({ searchTerm: 'bob-only' });
  const bobView = service.saveAsNew('Bob View');
  assert.equal(bobView.ownerId, 'bob');

  service.switchUser({ id: 'alice', name: 'Alice' });
  assert.equal(
    service.myViews().some((view) => view.id === aliceView.id),
    true,
  );
  assert.equal(
    service.myViews().some((view) => view.id === bobView.id),
    false,
  );
});

run('views alias matches myViews; allViews dedupes owned canonical copies', () => {
  const storage = new MemoryViewsAdapter();
  const service = createCustomViewsService({
    gridId: 'locations',
    userId: 'alice',
    userDisplayName: 'Alice',
    storage,
  });
  service.patchWorkingState({ searchTerm: 'a' });
  const owned = service.saveAsNew('Owned');

  service.switchUser({ id: 'bob', name: 'Bob' });
  service.patchWorkingState({ searchTerm: 'b' });
  const foreign = service.saveAsNew('Foreign');

  service.switchUser({ id: 'alice', name: 'Alice' });
  assert.deepEqual(
    service.views().map((view) => view.id),
    service.myViews().map((view) => view.id),
  );
  assert.equal(
    service.myViews().some((view) => view.id === foreign.id),
    false,
  );
  assert.equal(
    service.allViews().filter((view) => view.id === owned.id).length,
    1,
  );
  assert.equal(
    service.allViews().some((view) => view.id === foreign.id),
    true,
  );
  assert.equal(
    service.allViews().filter((view) => view.id === EXXAT_DEFAULT_VIEW_ID)
      .length,
    1,
  );
});

run('foreign editable allows patch and saveChanges; non-editable rejects mutations', () => {
  const storage = new MemoryViewsAdapter();
  const service = createCustomViewsService({
    gridId: 'locations',
    userId: 'alice',
    userDisplayName: 'Alice',
    storage,
  });
  service.patchWorkingState({ searchTerm: 'seed' });
  const shared = service.saveAsNew('Editable Shared');
  service.setEditable(shared.id, true);

  service.switchUser({ id: 'bob', name: 'Bob' });
  service.applyView(shared.id);
  assert.equal(service.ownsActiveView(), false);
  assert.equal(service.canEditActiveView(), true);
  assert.equal(service.canSaveChangesToActive(), true);
  assert.equal(service.activeViewReadOnly(), false);

  service.patchWorkingState({ searchTerm: 'bob-edit' });
  assert.equal(service.isModified(), true);
  const saved = service.saveChanges();
  assert.equal(saved.state.searchTerm, 'bob-edit');
  assert.equal(service.isModified(), false);
  const renamed = service.renameView(shared.id, 'Shared Renamed');
  assert.equal(renamed.name, 'Shared Renamed');
  service.setDefault(shared.id);
  assert.equal(service.defaultViewId(), shared.id);
  assert.throws(() => service.setEditable(shared.id, false), /Only the owner/);

  const catalog = storage.load(viewsCatalogKey('locations')) as {
    views: Array<{ id: string; state: { searchTerm: string } }>;
  };
  assert.equal(
    catalog.views.find((view) => view.id === shared.id)?.state.searchTerm,
    'bob-edit',
  );

  const aliceStore = storage.load(viewsStorageKey('alice', 'locations')) as GridViewsStore;
  assert.equal(
    aliceStore.views.find((view) => view.id === shared.id)?.state.searchTerm,
    'bob-edit',
  );

  service.switchUser({ id: 'alice', name: 'Alice' });
  service.setEditable(shared.id, false);

  service.switchUser({ id: 'bob', name: 'Bob' });
  service.applyView(shared.id);
  assert.equal(service.activeViewReadOnly(), true);
  assert.equal(service.canEditActiveView(), false);
  assert.equal(service.canSaveChangesToActive(), false);
  assert.throws(() => service.renameView(shared.id, 'Nope'), /Only the owner/);
  // Read-only foreign views can still explore filters/columns in working state.
  service.patchWorkingState({ searchTerm: 'explore-ro' });
  assert.equal(service.isModified(), true);
  assert.equal(service.workingState()?.searchTerm, 'explore-ro');
  service.setWorkingState(createExxatDefaultState());
  assert.equal(service.isModified(), true);
  service.discardChanges();
  assert.equal(service.isModified(), false);
});

run('saveAsNew forks foreign working state into owned non-editable view', () => {
  const storage = new MemoryViewsAdapter();
  const service = createCustomViewsService({
    gridId: 'locations',
    userId: 'alice',
    userDisplayName: 'Alice',
    storage,
  });
  service.patchWorkingState({ searchTerm: 'original' });
  const original = service.saveAsNew('Original');
  service.setEditable(original.id, true);

  service.switchUser({ id: 'bob', name: 'Bob' });
  service.applyView(original.id);
  service.patchWorkingState({ searchTerm: 'forked' });
  const fork = service.saveAsNew('Bob Fork');

  assert.notEqual(fork.id, original.id);
  assert.equal(fork.ownerId, 'bob');
  assert.equal(fork.isEditable, false);
  assert.equal(fork.state.searchTerm, 'forked');
  assert.equal(service.activeViewId(), fork.id);

  const catalog = storage.load(viewsCatalogKey('locations')) as {
    views: Array<{ id: string; ownerId: string; state: { searchTerm: string } }>;
  };
  const originalCatalog = catalog.views.find((view) => view.id === original.id);
  assert.ok(originalCatalog);
  assert.equal(originalCatalog!.ownerId, 'alice');
  assert.equal(originalCatalog!.state.searchTerm, 'original');
});

run('isNameTaken and suggestUniqueName handle collisions', () => {
  const storage = new MemoryViewsAdapter();
  const service = createCustomViewsService({
    gridId: 'locations',
    userId: 'alice',
    userDisplayName: 'Alice',
    storage,
  });
  service.patchWorkingState({ searchTerm: 'a' });
  service.saveAsNew('My Filters');
  assert.equal(service.isNameTaken('my filters'), true);
  assert.equal(service.isNameTaken('Other'), false);
  assert.equal(service.suggestUniqueName('My Filters'), 'My Filters (2)');
  service.patchWorkingState({ searchTerm: 'b' });
  service.saveAsNew('My Filters (2)');
  assert.equal(service.suggestUniqueName('My Filters'), 'My Filters (3)');
  assert.throws(() => service.saveAsNew('My Filters'), /already exists/);
});

run('findViewWithSameState detects duplicate filter configurations', () => {
  const storage = new MemoryViewsAdapter();
  const service = createCustomViewsService({
    gridId: 'locations',
    userId: 'alice',
    userDisplayName: 'Alice',
    storage,
  });
  service.patchWorkingState({
    searchTerm: 'dup',
    filters: { status: { kind: 'static', value: 'Active' } },
  });
  const first = service.saveAsNew('Active Dup');
  service.applyView(EXXAT_DEFAULT_VIEW_ID);
  service.patchWorkingState({
    searchTerm: 'dup',
    filters: { status: { kind: 'static', value: 'Active' } },
  });
  const match = service.findViewWithSameState();
  assert.ok(match);
  assert.equal(match!.id, first.id);
  assert.equal(service.findViewWithSameState(first.id), null);
});

run('applyView replaces dirty working state without guard at service layer', () => {
  const storage = new MemoryViewsAdapter();
  const service = createCustomViewsService({
    gridId: 'locations',
    userId: 'alice',
    userDisplayName: 'Alice',
    storage,
  });
  service.patchWorkingState({ searchTerm: 'dirty' });
  assert.equal(service.isModified(), true);
  service.applyView(EXXAT_DEFAULT_VIEW_ID);
  assert.equal(service.isModified(), false);
  assert.equal(service.workingState()?.searchTerm, '');
});

run('Exxat favourite preference persists per user across switchUser', () => {
  const storage = new MemoryViewsAdapter();
  const service = createCustomViewsService({
    gridId: 'locations',
    userId: 'alice',
    userDisplayName: 'Alice',
    storage,
  });

  const favourited = service.toggleFavourite(EXXAT_DEFAULT_VIEW_ID);
  assert.equal(favourited.isFavourite, true);
  assert.equal(
    service.myViews().find((view) => view.id === EXXAT_DEFAULT_VIEW_ID)?.isFavourite,
    true,
  );

  service.switchUser({ id: 'bob', name: 'Bob' });
  assert.equal(
    service.myViews().find((view) => view.id === EXXAT_DEFAULT_VIEW_ID)?.isFavourite,
    false,
  );

  service.switchUser({ id: 'alice', name: 'Alice' });
  assert.equal(
    service.myViews().find((view) => view.id === EXXAT_DEFAULT_VIEW_ID)?.isFavourite,
    true,
  );

  service.patchWorkingState({ searchTerm: 'own' });
  const owned = service.saveAsNew('Favourite Own');
  service.toggleFavourite(owned.id);
  assert.equal(
    service.myViews().find((view) => view.id === owned.id)?.isFavourite,
    true,
  );
});

run('foreign views can be favourited; delete foreign removes from catalog', () => {
  const storage = new MemoryViewsAdapter();
  const service = createCustomViewsService({
    gridId: 'locations',
    userId: 'alice',
    userDisplayName: 'Alice',
    storage,
  });
  service.patchWorkingState({ searchTerm: 'a' });
  const aliceView = service.saveAsNew('Alice Fav Target');

  service.switchUser({ id: 'bob', name: 'Bob' });
  const fav = service.toggleFavourite(aliceView.id);
  assert.equal(fav.isFavourite, true);
  assert.ok(service.favouriteViews().some((view) => view.id === aliceView.id));

  service.deleteView(aliceView.id);
  assert.equal(
    service.allViews().some((view) => view.id === aliceView.id),
    false,
  );

  service.switchUser({ id: 'alice', name: 'Alice' });
  assert.equal(
    service.myViews().some((view) => view.id === aliceView.id),
    false,
  );
});

run('MAX 10 counts owned personal views only', () => {
  const storage = new MemoryViewsAdapter();
  const service = createCustomViewsService({
    gridId: 'locations',
    userId: 'alice',
    userDisplayName: 'Alice',
    storage,
  });

  for (let i = 0; i < MAX_VIEWS_PER_GRID; i += 1) {
    service.patchWorkingState({ searchTerm: `a-${i}` });
    service.saveAsNew(`Alice ${i}`);
  }
  assert.equal(service.canSaveMore(), false);

  service.switchUser({ id: 'bob', name: 'Bob' });
  assert.equal(service.canSaveMore(), true);
  assert.equal(service.personalViews().length, 0);
  assert.ok(service.allViews().length > 1);

  for (let i = 0; i < MAX_VIEWS_PER_GRID; i += 1) {
    service.patchWorkingState({ searchTerm: `b-${i}` });
    service.saveAsNew(`Bob ${i}`);
  }
  assert.equal(service.canSaveMore(), false);
  assert.throws(() => {
    service.patchWorkingState({ searchTerm: 'overflow' });
    service.saveAsNew('Bob Overflow');
  }, /up to 10/);
});

run('deleting owned view removes catalog entry for other users', () => {
  const storage = new MemoryViewsAdapter();
  const service = createCustomViewsService({
    gridId: 'locations',
    userId: 'alice',
    userDisplayName: 'Alice',
    storage,
  });
  service.patchWorkingState({ searchTerm: 'gone' });
  const view = service.saveAsNew('Temp Shared');

  service.switchUser({ id: 'bob', name: 'Bob' });
  assert.ok(service.allViews().some((item) => item.id === view.id));

  service.switchUser({ id: 'alice', name: 'Alice' });
  service.deleteView(view.id);

  service.switchUser({ id: 'bob', name: 'Bob' });
  assert.equal(
    service.allViews().some((item) => item.id === view.id),
    false,
  );
});

run('persisted store shape includes migrated ownership fields', () => {
  const storage = new MemoryViewsAdapter();
  const service = createCustomViewsService({
    gridId: 'locations',
    userId: 'shape-user',
    userDisplayName: 'Shape',
    storage,
  });
  service.patchWorkingState({ searchTerm: 'x' });
  const view = service.saveAsNew('Shape View');

  const stored = storage.load(
    viewsStorageKey('shape-user', 'locations'),
  ) as GridViewsStore;
  const saved = stored.views.find((item) => item.id === view.id);
  assert.ok(saved);
  assert.equal(saved!.ownerId, 'shape-user');
  assert.equal(saved!.isEditable, false);
  assert.ok(Array.isArray(stored.favouriteViewIds));
  assert.ok(Array.isArray(stored.recentViewIds));
  assert.equal(stored.recentViewIds![0], view.id);
});

run('recentViews tracks apply order and caps at 5', () => {
  const storage = new MemoryViewsAdapter();
  const service = createCustomViewsService({
    gridId: 'locations',
    userId: 'recent-user',
    userDisplayName: 'Recent',
    storage,
  });

  const ids: string[] = [];
  for (let i = 0; i < 6; i += 1) {
    service.patchWorkingState({ searchTerm: `r-${i}` });
    ids.push(service.saveAsNew(`Recent ${i}`).id);
  }

  const recentIds = service.recentViews().map((view) => view.id);
  assert.equal(recentIds.length, 5);
  assert.deepEqual(recentIds, ids.slice().reverse().slice(0, 5));

  service.applyView(ids[0]);
  assert.equal(service.recentViews()[0]?.id, ids[0]);
});

console.log('\nAll custom views tests passed.');
