import { BaseItemKind, CollectionType, ItemFields, ItemSortBy } from '@jellyfin/sdk/lib/generated-client/models';
import { describeConnectionError, NoUsersError, UnexpectedResponseError } from './connection-error';
import { createApis } from './create-apis';
import type { EditField } from './edit-field';
import { FolderTree, type FolderSource } from './folder-tree';
import { escapeHtml } from './html';
import { ItemFieldUpdater, type UpdateOutcome } from './item-update';
import { buildLastAction, type LastAction } from './last-action';
import type { MediaItem } from './media-item';
import { mergeValues } from './merge';
import { MergeDialog, type MergeResult } from './merge-dialog';
import { revertTagFilters } from './tag-filters';
import { revertValues } from './undo';

// 1. Initialize SDK
const { itemsApi, updateApi, systemApi, userApi, userViewsApi, imageUrl: primaryImageUrl } = await createApis();
const itemUpdater = new ItemFieldUpdater(itemsApi, updateApi, () => currentUserId);

const editableItemTypes = [BaseItemKind.Movie, BaseItemKind.Series, BaseItemKind.BoxSet, BaseItemKind.Video] as BaseItemKind[];

type SourceLibrary = {
    id: string;
    name: string;
};

let allItems: MediaItem[] = [];
let filteredItems: MediaItem[] = [];
let sourceLibraries: SourceLibrary[] = [];
let folderTree = new FolderTree();
let selectedFolderId = 'all';
let folderMembersCache = new Map<string, Set<string>>();
let pendingFolderLoads = new Set<string>();
let folderGeneration = 0;
let selectedIds = new Set<string>();
let currentUserId = '';
let proposedTags: string[] = [];
let proposedGenres: string[] = [];
let lastAction: LastAction | null = null;
let updateInFlight = false;

// Tag filter: tags in `includeTagFilters` must be present on an item, tags in
// `excludeTagFilters` must be absent. A tag can only be in one set at a time.
let includeTagFilters = new Set<string>();
let excludeTagFilters = new Set<string>();

// Which metadata field the sidebar edits. Tags and genres share the same editor.
let editTarget: EditField = 'Tags';

function getProposed(): string[] {
    return editTarget === 'Genres' ? proposedGenres : proposedTags;
}

function getItemValues(item: MediaItem): string[] {
    return (editTarget === 'Genres' ? item.Genres : item.Tags) || [];
}

// Lowercase singular noun for the active field, used in placeholders/messages.
function targetNoun(): string {
    return editTarget === 'Genres' ? 'genre' : 'tag';
}

// 2. DOM Elements
const gridEl = document.getElementById('media-grid') as HTMLDivElement;
const loadingEl = document.getElementById('loading-indicator') as HTMLDivElement;
const sidebarEl = document.getElementById('tag-editor-sidebar') as HTMLDivElement;
const sidebarOverlay = document.getElementById('sidebar-overlay') as HTMLDivElement;
const searchInput = document.getElementById('search-input') as HTMLInputElement;
const refreshBtn = document.getElementById('refresh-btn') as HTMLButtonElement;
const selectAllBtn = document.getElementById('select-all-btn') as HTMLButtonElement;
const sortSelect = document.getElementById('sort-select') as HTMLSelectElement;
const sourceLibrarySelect = document.getElementById('source-library-select') as HTMLSelectElement;
const folderSelect = document.getElementById('folder-select') as HTMLSelectElement;
const folderBreadcrumb = document.getElementById('folder-breadcrumb') as HTMLDivElement;
const parentalRatingSelect = document.getElementById('parental-rating-select') as HTMLSelectElement;
const sidebarToggle = document.getElementById('sidebar-toggle') as HTMLButtonElement;
const sidebarClose = document.getElementById('sidebar-close') as HTMLButtonElement;
const tagFilterToggle = document.getElementById('tag-filter-toggle') as HTMLButtonElement;
const tagFilterPanel = document.getElementById('tag-filter-panel') as HTMLDivElement;
const tagFilterList = document.getElementById('tag-filter-list') as HTMLDivElement;
const tagFilterCount = document.getElementById('tag-filter-count') as HTMLSpanElement;
const tagFilterClear = document.getElementById('tag-filter-clear') as HTMLButtonElement;
const tagFilterSearch = document.getElementById('tag-filter-search') as HTMLInputElement;
const tagFilterSearchStatus = document.getElementById('tag-filter-search-status') as HTMLSpanElement;
const tagFilterMerge = document.getElementById('tag-filter-merge') as HTMLButtonElement;
const undoBtn = document.getElementById('undo-btn') as HTMLButtonElement;
const sidebarUndoBtn = document.createElement('button');
sidebarUndoBtn.type = 'button';
sidebarUndoBtn.id = 'sidebar-undo-btn';
sidebarUndoBtn.className = 'tag-filter-clear-btn sidebar-undo-btn';

const mergeDialog = new MergeDialog(
    document.getElementById('merge-dialog') as HTMLDialogElement,
    itemUpdater,
    {
        getAllItems: () => allItems,
        getSelectedIds: () => selectedIds,
        getViewIds: () => filteredItems.map(item => item.Id),
        onMerged: handleMerged
    }
);

function openSidebar() {
    sidebarEl.classList.add('open');
    sidebarOverlay.classList.add('visible');
    document.body.style.overflow = 'hidden';
}

function closeSidebar() {
    sidebarEl.classList.remove('open');
    sidebarOverlay.classList.remove('visible');
    document.body.style.overflow = '';
}

sidebarToggle?.addEventListener('click', openSidebar);
sidebarClose?.addEventListener('click', closeSidebar);
sidebarOverlay?.addEventListener('click', closeSidebar);

// On narrow screens the filter and sort controls are collapsed by default to
// free up vertical space; this button reveals them.
const filtersToggle = document.getElementById('filters-toggle');
const headerActions = document.querySelector('.header-actions');
filtersToggle?.addEventListener('click', () => {
    headerActions?.classList.toggle('show');
    filtersToggle.classList.toggle('active');
});

function openTagFilterPanel() {
    tagFilterPanel.classList.add('open');
    tagFilterToggle.classList.add('active');
    tagFilterSearch.focus();
}

function closeTagFilterPanel() {
    tagFilterPanel.classList.remove('open');
    tagFilterToggle.classList.remove('active');
    if (tagFilterSearch.value) {
        tagFilterSearch.value = '';
        renderTagFilterPanel();
    }
}

tagFilterToggle.addEventListener('click', (e) => {
    e.stopPropagation();
    if (tagFilterPanel.classList.contains('open')) {
        closeTagFilterPanel();
    } else {
        openTagFilterPanel();
    }
});

tagFilterPanel.addEventListener('click', (e) => e.stopPropagation());

document.addEventListener('click', () => closeTagFilterPanel());

tagFilterClear.addEventListener('click', () => {
    includeTagFilters.clear();
    excludeTagFilters.clear();
    tagFilterSearch.value = '';
    renderTagFilterPanel();
    filterAndRender();
});

tagFilterSearch.addEventListener('input', () => renderTagFilterPanel());

tagFilterMerge.addEventListener('click', () => {
    closeTagFilterPanel();
    mergeDialog.open('Tags');
});

tagFilterList.addEventListener('click', (e) => {
    const chip = (e.target as HTMLElement).closest('[data-tag-filter]');
    if (!chip) return;
    cycleTagFilter(chip.getAttribute('data-tag-filter')!);
});

// Every known tag across the whole library, independent of the current
// filters, so a tag stays choosable even while it's actively excluded.
let knownTagsCache: string[] = [];
let knownTagsCacheSource: MediaItem[] | null = null;

function getAllKnownTags(): string[] {
    if (knownTagsCacheSource === allItems) {
        return knownTagsCache;
    }
    const tags = new Set<string>();
    allItems.forEach(item => (item.Tags || []).forEach(t => tags.add(t)));
    knownTagsCache = Array.from(tags).sort((a, b) => a.localeCompare(b));
    knownTagsCacheSource = allItems;
    return knownTagsCache;
}

function invalidateKnownTags() {
    knownTagsCacheSource = null;
}

function applyUpdatedValues(field: EditField, updated: Map<string, string[]>) {
    if (updated.size === 0) return;
    allItems.forEach(item => {
        const values = updated.get(item.Id);
        if (!values) return;
        if (field === 'Genres') item.Genres = [...values];
        else item.Tags = [...values];
    });
    invalidateKnownTags();
    renderTagFilterPanel();
}

function replaceMerged(values: Set<string>, sources: ReadonlySet<string>, target: string): boolean {
    let replaced = false;
    sources.forEach(source => {
        if (values.delete(source)) replaced = true;
    });
    if (replaced) values.add(target);
    return replaced;
}

function recordLastAction(field: EditField, description: string, outcome: UpdateOutcome) {
    lastAction = buildLastAction(field, description, outcome);
    renderUndoButton();
}

function renderUndoButton() {
    undoBtn.style.display = lastAction ? '' : 'none';
    undoBtn.disabled = updateInFlight;
    sidebarUndoBtn.classList.toggle('visible', lastAction !== null);
    sidebarUndoBtn.disabled = updateInFlight;
    if (lastAction) {
        undoBtn.title = `Undo: ${lastAction.description}`;
        undoBtn.setAttribute('aria-label', undoBtn.title);
        sidebarUndoBtn.textContent = undoBtn.title;
    }
}

function setSidebarHtml(html: string) {
    sidebarEl.innerHTML = html;
    sidebarEl.prepend(sidebarUndoBtn);
}

function setUndoLabel(text: string) {
    undoBtn.innerText = text;
    sidebarUndoBtn.innerText = text;
}

async function runUndo() {
    const action = lastAction;
    if (!action || updateInFlight) return;

    updateInFlight = true;
    undoBtn.disabled = true;
    try {
        const ids = Array.from(action.changes.keys());
        const outcome = await itemUpdater.updateItems(ids, action.field, (currentValues, id) => {
            const change = action.changes.get(id)!;
            return revertValues(currentValues, change.before, change.after);
        }, {
            onProgress: ({ index, total }) => {
                setUndoLabel(`Undoing ${index + 1}/${total}...`);
            }
        });

        lastAction = null;
        applyUpdatedValues(action.field, outcome.updated);
        if (action.field === 'Tags') {
            revertTagFilters(includeTagFilters, excludeTagFilters, new Set(getAllKnownTags()), action.filterSwap);
            renderTagFilterPanel();
        }
        filterAndRender();

        const successCount = outcome.updated.size + outcome.unchangedIds.length;
        const failedItems = outcome.failedIds.map(id => allItems.find(i => i.Id === id)?.Name || id);
        if (failedItems.length === 0) {
            alert(`Undid the change to ${action.field.toLowerCase()} on ${successCount} items!`);
        } else {
            const preview = failedItems.slice(0, 10).join(', ');
            const remaining = failedItems.length > 10 ? ` (+${failedItems.length - 10} more)` : '';
            alert(
                `Undid ${successCount}/${ids.length} items. Failed: ${failedItems.length}.\n` +
                `Failed items: ${preview}${remaining}`
            );
        }
    } finally {
        updateInFlight = false;
        setUndoLabel('Undo');
        renderUndoButton();
    }
}

undoBtn.addEventListener('click', runUndo);
sidebarUndoBtn.addEventListener('click', runUndo);

function handleMerged({ field, sources, target, outcome }: MergeResult) {
    recordLastAction(field, `${sources.size === 1 ? 'rename' : 'merge'} of ${field.toLowerCase()} into "${target}"`, outcome);
    applyUpdatedValues(field, outcome.updated);

    if (field === 'Tags') {
        const gone = new Set(sources);
        allItems.forEach(item => (item.Tags || []).forEach(tag => gone.delete(tag)));
        if (gone.size > 0) {
            const swappedInclude = Array.from(gone).filter(source => includeTagFilters.has(source));
            const swappedExclude = Array.from(gone).filter(source => excludeTagFilters.has(source));
            if (lastAction) {
                lastAction.filterSwap = {
                    target,
                    include: swappedInclude,
                    exclude: swappedExclude
                };
            }
            if (replaceMerged(includeTagFilters, gone, target)) {
                excludeTagFilters.delete(target);
                gone.forEach(source => excludeTagFilters.delete(source));
            } else if (replaceMerged(excludeTagFilters, gone, target) && includeTagFilters.has(target)) {
                excludeTagFilters.delete(target);
            }
        }
    }

    const proposed = field === 'Genres' ? proposedGenres : proposedTags;
    if (proposed.some(value => sources.has(value))) {
        proposed.splice(0, proposed.length, ...mergeValues(proposed, sources, target));
    }

    renderTagFilterPanel();
    filterAndRender();
}

// Cycles a tag through: unfiltered -> must have -> must not have -> unfiltered.
function cycleTagFilter(tag: string) {
    if (includeTagFilters.has(tag)) {
        includeTagFilters.delete(tag);
        excludeTagFilters.add(tag);
    } else if (excludeTagFilters.has(tag)) {
        excludeTagFilters.delete(tag);
    } else {
        includeTagFilters.add(tag);
    }
    renderTagFilterPanel();
    filterAndRender();
}

function renderTagFilterPanel() {
    const knownTags = getAllKnownTags();
    const activeCount = includeTagFilters.size + excludeTagFilters.size;

    tagFilterCount.textContent = String(activeCount);
    tagFilterCount.classList.toggle('visible', activeCount > 0);
    tagFilterToggle.classList.toggle('active', activeCount > 0);

    if (knownTags.length === 0) {
        tagFilterList.innerHTML = `<span class="tag-filter-empty-msg">No tags in your library yet.</span>`;
        tagFilterSearchStatus.textContent = '';
        return;
    }

    const isActive = (tag: string) => includeTagFilters.has(tag) || excludeTagFilters.has(tag);
    const searchText = tagFilterSearch.value.trim().toLowerCase();

    // Pinned tags come first so an active include/exclude filter stays visible
    // even when it doesn't match the current search text.
    const pinnedTags = knownTags.filter(isActive);
    const matchingTags = knownTags.filter(tag => !isActive(tag) && (!searchText || tag.toLowerCase().includes(searchText)));
    const visibleTags = [...pinnedTags, ...matchingTags];

    if (visibleTags.length === 0) {
        tagFilterList.innerHTML = `<span class="tag-filter-empty-msg">No tags match your search.</span>`;
        tagFilterSearchStatus.textContent = 'No tags match your search.';
        return;
    }

    tagFilterSearchStatus.textContent = searchText && matchingTags.length === 0
        ? 'No other tags match your search.'
        : '';

    tagFilterList.innerHTML = visibleTags.map(tag => {
        const state = includeTagFilters.has(tag) ? 'include' : excludeTagFilters.has(tag) ? 'exclude' : '';
        const prefix = state === 'include' ? '✓ ' : state === 'exclude' ? '✗ ' : '';
        return `<span data-tag-filter="${escapeHtml(tag)}" class="tag-filter-chip ${state}">${prefix}${escapeHtml(tag)}</span>`;
    }).join('');
}

// 3. Core Logic
async function init() {
    try {
        const infoRes = await systemApi.getPublicSystemInfo();
        if (!infoRes.data || typeof infoRes.data !== 'object') {
            throw new UnexpectedResponseError('/System/Info/Public did not return JSON.');
        }

        const usersRes = await userApi.getUsers();
        if (!Array.isArray(usersRes.data)) {
            throw new UnexpectedResponseError('/Users did not return a list of users.');
        }
        if (usersRes.data.length === 0) {
            throw new NoUsersError('/Users returned an empty list.');
        }

        // Prefer an administrator account. The first user returned by the API may
        // be a restricted account whose limited library access would hide most items.
        const adminUser = usersRes.data.find(u => u.Policy?.IsAdministrator);
        currentUserId = (adminUser || usersRes.data[0]).Id as string;

        await fetchItems();
    } catch (err) {
        console.error(err);
        const { title, hint } = describeConnectionError(err);
        loadingEl.innerHTML = `
            <div class="connection-error" role="alert">
                <h3 class="error-message">${escapeHtml(title)}</h3>
                <p>${escapeHtml(hint)}</p>
            </div>
        `;
    }
}

async function fetchItems() {
    loadingEl.innerHTML = `<h3>Loading your library...</h3>`;
    loadingEl.style.display = 'flex';
    gridEl.style.display = 'none';
    folderGeneration++;
    folderMembersCache = new Map();
    pendingFolderLoads = new Set();
    folderTree = new FolderTree();

    try {
        const viewsRes = await userViewsApi.getUserViews({ userId: currentUserId });
        const views = (viewsRes.data.Items || []).filter(v => v.Id && v.Name && v.CollectionType !== CollectionType.Folders);

        sourceLibraries = views.map(v => ({
            id: v.Id as string,
            name: v.Name as string
        }));
        renderSourceLibraryOptions();

        const allItemsById = new Map<string, MediaItem>();
        let loadedFolders: FolderSource[] = [];

        if (sourceLibraries.length === 0) {
            const fallbackRes = await itemsApi.getItems({
                userId: currentUserId,
                recursive: true,
                collapseBoxSetItems: false,
                includeItemTypes: editableItemTypes,
                fields: [ItemFields.Tags, ItemFields.Genres, ItemFields.DateCreated] as ItemFields[]
            });

            (fallbackRes.data.Items || []).forEach(item => {
                if (!item.Id) return;
                allItemsById.set(item.Id, item as MediaItem);
            });
        } else {
            const libraryResults = await Promise.all(sourceLibraries.map(async (library) => {
                const [res, foldersRes] = await Promise.all([
                    itemsApi.getItems({
                        userId: currentUserId,
                        parentId: library.id,
                        recursive: true,
                        collapseBoxSetItems: false,
                        includeItemTypes: editableItemTypes,
                        fields: [ItemFields.Tags, ItemFields.Genres, ItemFields.DateCreated] as ItemFields[]
                    }),
                    itemsApi.getItems({
                        userId: currentUserId,
                        parentId: library.id,
                        recursive: true,
                        includeItemTypes: [BaseItemKind.Folder],
                        fields: [ItemFields.ParentId, ItemFields.ChildCount, ItemFields.RecursiveItemCount],
                        sortBy: [ItemSortBy.SortName]
                    }).catch(err => {
                        console.error(`Could not load folders for library ${library.name}.`, err);
                        return null;
                    })
                ]);

                const folders = (foldersRes?.data.Items || []).filter(folder => folder.Id).map(folder => ({
                    id: folder.Id as string,
                    name: folder.Name || '',
                    parentId: folder.ParentId || null,
                    libraryId: library.id,
                    itemCount: folder.RecursiveItemCount ?? folder.ChildCount ?? 0
                }));

                const items = (res.data.Items || []).map(item => ({
                    ...(item as MediaItem),
                    SourceLibraryId: library.id,
                    SourceLibraryName: library.name
                }));

                return { items, folders };
            }));

            loadedFolders = libraryResults.flatMap(result => result.folders);

            libraryResults.flatMap(result => result.items).forEach(item => {
                if (!item.Id) return;
                if (!allItemsById.has(item.Id)) {
                    allItemsById.set(item.Id, item);
                }
            });
        }

        allItems = Array.from(allItemsById.values());
        if (sourceLibraries.length > 0) {
            const usedLibraryIds = new Set(allItems.map(item => item.SourceLibraryId));
            sourceLibraries = sourceLibraries.filter(library => usedLibraryIds.has(library.id));
            renderSourceLibraryOptions();
        }
        const libraryIds = new Set(sourceLibraries.map(library => library.id));
        folderTree = new FolderTree(loadedFolders.filter(folder => libraryIds.has(folder.libraryId)));
        renderFolderOptions();
        renderParentalRatingFilterOptions();
        renderTagFilterPanel();

        filterAndRender();
    } catch (err) {
        console.error(err);
        loadingEl.innerHTML = `<h3 class="error-message">Error fetching items. Check console.</h3>`;
    }
}

function renderSourceLibraryOptions() {
    const previousValue = sourceLibrarySelect.value;

    sourceLibrarySelect.innerHTML = `
        <option value="all">All Libraries</option>
        ${sourceLibraries.map(library => `<option value="${escapeHtml(library.id)}">${escapeHtml(library.name)}</option>`).join('')}
    `;

    const canRestoreSelection = sourceLibraries.some(library => library.id === previousValue);
    sourceLibrarySelect.value = canRestoreSelection ? previousValue : 'all';
}

function renderFolderOptions() {
    const libraryId = sourceLibrarySelect.value;
    const folders = folderTree.flattenForSelect(libraryId);
    const libraryNames = new Map(sourceLibraries.map(library => [library.id, library.name]));

    if (!folders.some(folder => folder.id === selectedFolderId)) {
        selectedFolderId = 'all';
    }

    folderSelect.innerHTML = `
        <option value="all">All Folders</option>
        ${folders.map(folder => {
            const indent = '\u00a0'.repeat(folder.depth * 4);
            const libraryPrefix = libraryId === 'all' ? `${libraryNames.get(folder.libraryId) ?? ''} › ` : '';
            return `<option value="${escapeHtml(folder.id)}">${indent}${escapeHtml(libraryPrefix + folder.name)}</option>`;
        }).join('')}
    `;
    folderSelect.value = selectedFolderId;
    folderSelect.style.display = folders.length === 0 ? 'none' : '';
}

function selectFolder(folderId: string) {
    selectedFolderId = folderId;
    renderFolderOptions();
    filterAndRender();
}

function renderFolderBreadcrumb() {
    const folder = folderTree.get(selectedFolderId);
    if (!folder) {
        folderBreadcrumb.style.display = 'none';
        folderBreadcrumb.innerHTML = '';
        return;
    }

    const libraryName = sourceLibraries.find(library => library.id === folder.libraryId)?.name ?? '';
    const crumbs = [
        `<button type="button" class="folder-crumb" data-folder-library="${escapeHtml(folder.libraryId)}">${escapeHtml(libraryName)}</button>`,
        ...folderTree.pathTo(folder.id).map(step => {
            const current = step.id === folder.id ? ' aria-current="page"' : '';
            return `<button type="button" class="folder-crumb" data-folder-nav="${escapeHtml(step.id)}"${current}>${escapeHtml(step.name)}</button>`;
        })
    ];
    const chips = folderTree.childrenOf(folder.id).map(child =>
        `<button type="button" class="tag-filter-chip folder-chip" data-folder-nav="${escapeHtml(child.id)}">${escapeHtml(child.name)}</button>`
    );

    folderBreadcrumb.innerHTML = `
        <nav class="folder-breadcrumb-path" aria-label="Folder path">${crumbs.join('<span class="folder-crumb-sep" aria-hidden="true">›</span>')}</nav>
        ${chips.length > 0 ? `<div class="folder-chips">${chips.join('')}</div>` : ''}
    `;
    folderBreadcrumb.style.display = 'flex';
}

async function loadFolderMembers(folderId: string) {
    if (pendingFolderLoads.has(folderId)) return;
    pendingFolderLoads.add(folderId);
    const generation = folderGeneration;

    try {
        const res = await itemsApi.getItems({
            userId: currentUserId,
            parentId: folderId,
            recursive: true,
            collapseBoxSetItems: false,
            includeItemTypes: editableItemTypes
        });
        if (generation !== folderGeneration) return;
        folderMembersCache.set(folderId, new Set((res.data.Items || []).map(item => item.Id as string)));
        if (selectedFolderId === folderId) filterAndRender();
    } catch (err) {
        console.error(err);
        if (generation === folderGeneration && selectedFolderId === folderId) {
            loadingEl.innerHTML = `<h3 class="error-message">Error loading folder. Check console.</h3>`;
        }
    } finally {
        if (generation === folderGeneration) pendingFolderLoads.delete(folderId);
    }
}

function renderParentalRatingFilterOptions() {
    const previousParentalValue = parentalRatingSelect.value;

    const parentalRatings = Array.from(new Set(
        allItems
            .map(item => item.OfficialRating?.trim())
            .filter((rating): rating is string => Boolean(rating))
    )).sort((a, b) => a.localeCompare(b));

    parentalRatingSelect.innerHTML = `
        <option value="all">All Parental Ratings</option>
        ${parentalRatings.map(rating => `<option value="${escapeHtml(rating)}">${escapeHtml(rating)}</option>`).join('')}
    `;

    parentalRatingSelect.value = parentalRatings.includes(previousParentalValue) ? previousParentalValue : 'all';
}

function renderGrid(itemsToRender: MediaItem[]) {
    gridEl.innerHTML = '';

    if (itemsToRender.length === 0) {
        loadingEl.style.display = 'flex';
        loadingEl.innerHTML = `<h3>No items found.</h3>`;
        return;
    }

    loadingEl.style.display = 'none';
    gridEl.style.display = 'grid';

    const fragment = document.createDocumentFragment();

    itemsToRender.forEach(item => {
        const isSelected = selectedIds.has(item.Id);

        const card = document.createElement('div');
        card.className = isSelected ? 'glass-panel media-card selected' : 'glass-panel media-card';

        card.onclick = () => toggleSelection(item.Id);

        let imgHtml = `<div class="media-no-image">No Image</div>`;
        if (item.ImageTags && item.ImageTags.Primary) {
            const imageUrl = primaryImageUrl(item.Id, item.ImageTags.Primary, 400);
            imgHtml = `<img src="${imageUrl}" class="media-image" loading="lazy" />`;
        }

        const tagsHtml = (item.Tags || []).map((t: string) =>
            `<span class="media-tag">${escapeHtml(t)}</span>`
        ).join('');

        const checkHtml = isSelected ? `<div class="media-card-check">✓</div>` : '';

        card.innerHTML = `
            ${checkHtml}
            <div class="media-card-image-wrapper">
                ${imgHtml}
            </div>
            <div class="media-card-info">
                <div class="media-card-title">${escapeHtml(item.Name)}</div>
                <div class="media-card-type">${escapeHtml(item.Type)}${item.SourceLibraryName ? ` • ${escapeHtml(item.SourceLibraryName)}` : ''}</div>
                <div class="media-card-tags">
                    ${tagsHtml}
                </div>
            </div>
        `;

        fragment.appendChild(card);
    });

    gridEl.appendChild(fragment);
    updateSidebar();
}

function toggleSelection(id: string) {
    if (selectedIds.has(id)) {
        selectedIds.delete(id);
    } else {
        selectedIds.add(id);
    }
    filterAndRender();
}

function clearSelection() {
    selectedIds.clear();
    filterAndRender();
}

function selectAllFiltered() {
    filteredItems.forEach(item => selectedIds.add(item.Id));
    filterAndRender();
}

function filterAndRender() {
    renderFolderBreadcrumb();

    const folderMembers = selectedFolderId === 'all' ? null : folderMembersCache.get(selectedFolderId);
    if (selectedFolderId !== 'all' && !folderMembers) {
        filteredItems = [];
        gridEl.style.display = 'none';
        loadingEl.innerHTML = `<h3>Loading folder...</h3>`;
        loadingEl.style.display = 'flex';
        loadFolderMembers(selectedFolderId);
        return;
    }

    const q = searchInput.value.toLowerCase();
    const selectedLibraryId = sourceLibrarySelect.value;
    const selectedParentalRating = parentalRatingSelect.value;

    let filtered = allItems.filter(i => {
        const itemTags = i.Tags || [];
        return (selectedLibraryId === 'all' || i.SourceLibraryId === selectedLibraryId) &&
            (!folderMembers || folderMembers.has(i.Id)) &&
            (selectedParentalRating === 'all' || (i.OfficialRating || '').trim() === selectedParentalRating) &&
            (
                (i.Name || '').toLowerCase().includes(q) ||
                itemTags.some((t: string) => t.toLowerCase().includes(q))
            ) &&
            Array.from(includeTagFilters).every(t => itemTags.includes(t)) &&
            Array.from(excludeTagFilters).every(t => !itemTags.includes(t));
    });

    const sortVal = sortSelect.value;
    filtered.sort((a, b) => {
        if (sortVal === 'name-asc') {
            return (a.Name || '').localeCompare(b.Name || '');
        } else if (sortVal === 'name-desc') {
            return (b.Name || '').localeCompare(a.Name || '');
        } else if (sortVal === 'date-desc') {
            const dA = new Date(a.DateCreated || 0).getTime();
            const dB = new Date(b.DateCreated || 0).getTime();
            return dB - dA;
        } else if (sortVal === 'date-asc') {
            const dA = new Date(a.DateCreated || 0).getTime();
            const dB = new Date(b.DateCreated || 0).getTime();
            return dA - dB;
        }
        return 0;
    });

    filteredItems = filtered;
    renderGrid(filteredItems);
}

// 4. Sidebar Logic
function updateSidebar() {
    if (selectedIds.size === 0) {
        setSidebarHtml(`
            <div class="sidebar-header">
                <h3 class="sidebar-title">Tag Editor</h3>
                <button id="sidebar-close" class="sidebar-close-btn mobile-only">&times;</button>
            </div>
            <p class="sidebar-empty-msg">Select items from the grid to edit their tags and genres.</p>
            <button id="sidebar-merge-btn" type="button" class="tag-filter-clear-btn sidebar-merge-btn">Merge or rename tags and genres...</button>
        `);
        const closeBtn = document.getElementById('sidebar-close');
        closeBtn?.addEventListener('click', closeSidebar);
        document.getElementById('sidebar-merge-btn')?.addEventListener('click', () => mergeDialog.open(editTarget));
        closeSidebar();
        return;
    }

    // Count the values already present on the selection for the active field.
    const selectedItems = allItems.filter(i => selectedIds.has(i.Id));

    const valueCounts: Record<string, number> = {};
    selectedItems.forEach(i => {
        getItemValues(i).forEach((v: string) => {
            valueCounts[v] = (valueCounts[v] || 0) + 1;
        });
    });

    renderSidebarEditor(valueCounts);
}

function renderSidebarEditor(valueCounts: Record<string, number>) {
    const selectedItems = allItems.filter(i => selectedIds.has(i.Id));
    const applyButtonLabel = getApplyButtonLabel();
    const proposed = getProposed();

    setSidebarHtml(`
        <div>
            <div class="sidebar-top-bar">
                <h3 class="sidebar-title" style="margin: 0;">Edit ${editTarget}</h3>
                <div class="sidebar-actions-group">
                    <span class="sidebar-selection-count">
                        ${selectedIds.size} selected
                    </span>
                    <button id="sidebar-close" class="sidebar-close-btn mobile-only">&times;</button>
                </div>
            </div>
            <button id="clear-btn" class="clear-btn">
                Clear Selection
            </button>
        </div>

            <div class="edit-target-toggle">
                <button type="button" class="edit-target-btn ${editTarget === 'Tags' ? 'active' : ''}" data-target="Tags">Tags</button>
                <button type="button" class="edit-target-btn ${editTarget === 'Genres' ? 'active' : ''}" data-target="Genres">Genres</button>
            </div>

            <h4 class="section-subtitle">${editTarget} to Apply</h4>
            <div id="proposed-tags-container" class="proposed-tags-container">
                ${proposed.length === 0 ? `<span class="no-tags-msg">No ${targetNoun()}s</span>` : ''}
                ${proposed.map(t => `
                    <div class="proposed-tag">
                        ${escapeHtml(t)}
                        <span data-remove-tag="${escapeHtml(t)}" class="proposed-tag-remove">&times;</span>
                    </div>
                `).join('')}
            </div>

            <form id="add-tag-form" class="add-tag-form">
                <input id="new-tag-input" type="text" class="glass-input" placeholder="Add new ${targetNoun()}..." autocomplete="off" />
                <button type="submit" class="glass-button add-tag-btn">+</button>
            </form>

            ${Object.keys(valueCounts).length > 0 ? `
                <div class="existing-tags-section">
                    <h4 class="existing-tags-title">Existing ${editTarget} in Selection:</h4>
                    <div class="existing-tags-list">
                        ${Object.entries(valueCounts).map(([t, count]) => {
        const isStaged = proposed.includes(t);
        const hint = isStaged ? 'Staged — click to unstage' : `Present on ${count} item(s) — click to stage`;
        return `
                            <span data-add-tag="${escapeHtml(t)}" title="${hint}" class="existing-tag${isStaged ? ' staged' : ''}">
                                ${escapeHtml(t)} <span class="existing-tag-count">(${count})</span>
                            </span>
                        `;
    }).join('')}
                    </div>
                    <p class="existing-tag-hint">Click a tag to stage it for all selected items, then Apply. Click again to unstage.</p>
                </div>
            ` : ''}
        </div>

        <button id="sidebar-merge-btn" type="button" class="tag-filter-clear-btn sidebar-merge-btn">Merge or rename in selection...</button>

        <div style="display: flex; gap: 16px; margin-bottom: 12px; margin-top: 12px; padding: 0 4px;">
            <label style="display: flex; align-items: center; gap: 6px; font-size: 0.85rem; cursor: pointer; color: var(--text-main);">
                <input type="radio" name="apply-mode" value="append" checked style="accent-color: var(--jelly-blue);" /> Append
            </label>
            <label style="display: flex; align-items: center; gap: 6px; font-size: 0.85rem; cursor: pointer; color: var(--text-main);">
                <input type="radio" name="apply-mode" value="replace" style="accent-color: var(--jelly-blue);" /> Replace
            </label>
            <label style="display: flex; align-items: center; gap: 6px; font-size: 0.85rem; cursor: pointer; color: var(--text-main);">
                <input type="radio" name="apply-mode" value="remove" style="accent-color: var(--jelly-blue);" /> Remove
            </label>
        </div>
        <button id="apply-btn" class="glass-button apply-btn">
            ${applyButtonLabel} ${selectedIds.size} Items
        </button>

        <div class="selected-items-section">
            <h4 class="section-subtitle">Selected Items</h4>
            <div id="selected-items-list" class="selected-items-list">
                ${selectedItems.map(item => {
        let thumbHtml = `<div class="selected-item-thumb-placeholder">${escapeHtml(item.Type?.charAt(0) ?? '?')}</div>`;
        if (item.ImageTags && item.ImageTags.Primary) {
            const thumbUrl = primaryImageUrl(item.Id, item.ImageTags.Primary, 80);
            thumbHtml = `<img src="${thumbUrl}" class="selected-item-thumb-img" />`;
        }
        return `
                        <div data-deselect="${escapeHtml(item.Id)}" class="selected-item-card">
                            ${thumbHtml}
                            <div class="selected-item-info">
                                <div class="selected-item-name">${escapeHtml(item.Name)}</div>
                                <div class="selected-item-type">${escapeHtml(item.Type)}</div>
                            </div>
                            <span class="selected-item-remove">&times;</span>
                        </div>
                    `;
    }).join('')}
            </div>
    `);

    document.getElementById('clear-btn')?.addEventListener('click', clearSelection);
    document.getElementById('sidebar-merge-btn')?.addEventListener('click', () => mergeDialog.open(editTarget));

    document.getElementById('sidebar-close')?.addEventListener('click', closeSidebar);

    document.querySelectorAll('[data-target]').forEach(el => {
        el.addEventListener('click', (e) => {
            const target = (e.currentTarget as HTMLElement).getAttribute('data-target') as EditField;
            if (target !== editTarget) {
                editTarget = target;
                updateSidebar();
            }
        });
    });

    document.getElementById('add-tag-form')?.addEventListener('submit', (e) => {
        e.preventDefault();
        const input = document.getElementById('new-tag-input') as HTMLInputElement;
        const val = input.value.trim();
        const proposed = getProposed();
        if (val && !proposed.includes(val)) {
            proposed.push(val);
            renderSidebarEditor(valueCounts);
        }
    });

    document.querySelectorAll('input[name="apply-mode"]').forEach(el => {
        el.addEventListener('change', () => {
            const applyBtn = document.getElementById('apply-btn') as HTMLButtonElement | null;
            if (applyBtn) {
                applyBtn.innerText = `${getApplyButtonLabel()} ${selectedIds.size} Items`;
            }
        });
    });

    document.querySelectorAll('[data-remove-tag]').forEach(el => {
        el.addEventListener('click', (e) => {
            const value = (e.currentTarget as HTMLElement).getAttribute('data-remove-tag')!;
            const proposed = getProposed();
            proposed.splice(proposed.indexOf(value), 1);
            renderSidebarEditor(valueCounts);
        });
    });

    document.querySelectorAll('[data-add-tag]').forEach(el => {
        el.addEventListener('click', (e) => {
            const value = (e.currentTarget as HTMLElement).getAttribute('data-add-tag')!;
            const proposed = getProposed();
            const idx = proposed.indexOf(value);
            if (idx === -1) proposed.push(value);
            else proposed.splice(idx, 1);
            renderSidebarEditor(valueCounts);
        });
    });

    document.querySelectorAll('[data-deselect]').forEach(el => {
        el.addEventListener('click', (e) => {
            const id = (e.currentTarget as HTMLElement).getAttribute('data-deselect')!;
            selectedIds.delete(id);
            filterAndRender();
        });
    });

    document.getElementById('apply-btn')?.addEventListener('click', async (e) => {
        const btn = e.currentTarget as HTMLButtonElement;
        btn.innerText = 'Saving...';
        btn.disabled = true;
        btn.classList.add('apply-btn-disabled');
        updateInFlight = true;
        renderUndoButton();

        const modeInput = document.querySelector('input[name="apply-mode"]:checked') as HTMLInputElement | null;
        const mode = modeInput ? modeInput.value : 'append';

        try {
            const ids = Array.from(selectedIds);
            const field = editTarget;
            const proposed = [...getProposed()];
            const outcome = await itemUpdater.updateItems(ids, field, currentValues => mode === 'append'
                ? Array.from(new Set([...currentValues, ...proposed]))
                : mode === 'remove'
                    ? currentValues.filter((value: string) => !proposed.includes(value))
                    : [...proposed], {
                onProgress: ({ index, total }) => {
                    btn.innerText = `Saving ${index + 1}/${total}...`;
                }
            });

            recordLastAction(field, `${mode} ${field.toLowerCase()} on ${outcome.updated.size} items`, outcome);
            applyUpdatedValues(field, outcome.updated);
            const successCount = outcome.updated.size + outcome.unchangedIds.length;
            const failedItems = outcome.failedIds.map(id => allItems.find(i => i.Id === id)?.Name || id);

            if (successCount > 0) {
                clearSelection();
            }

            if (failedItems.length === 0) {
                alert(`Successfully updated ${field.toLowerCase()} for ${successCount} items!`);
            } else {
                const preview = failedItems.slice(0, 10).join(', ');
                const remaining = failedItems.length > 10 ? ` (+${failedItems.length - 10} more)` : '';
                alert(
                    `Updated ${successCount}/${ids.length} items. Failed: ${failedItems.length}.\n` +
                    `Failed items: ${preview}${remaining}`
                );
            }
        } finally {
            updateInFlight = false;
            renderUndoButton();
            btn.innerText = `${getApplyButtonLabel()} ${selectedIds.size} Items`;
            btn.disabled = false;
            btn.classList.remove('apply-btn-disabled');
        }
    });
}

function getApplyButtonLabel() {
    const modeInput = document.querySelector('input[name="apply-mode"]:checked') as HTMLInputElement | null;
    const mode = modeInput ? modeInput.value : 'append';

    if (mode === 'replace') {
        return 'Replace on';
    }

    if (mode === 'remove') {
        return 'Remove from';
    }

    return 'Append to';
}

// 5. Setup Listeners
searchInput.addEventListener('input', filterAndRender);
refreshBtn.addEventListener('click', fetchItems);
selectAllBtn.addEventListener('click', selectAllFiltered);
sortSelect.addEventListener('change', filterAndRender);
sourceLibrarySelect.addEventListener('change', () => {
    renderFolderOptions();
    filterAndRender();
});
folderSelect.addEventListener('change', () => selectFolder(folderSelect.value));
folderBreadcrumb.addEventListener('click', (e) => {
    const target = (e.target as HTMLElement).closest('button');
    if (!target) return;
    const libraryId = target.getAttribute('data-folder-library');
    if (libraryId) {
        sourceLibrarySelect.value = libraryId;
        selectFolder('all');
        return;
    }
    const folderId = target.getAttribute('data-folder-nav');
    if (folderId) selectFolder(folderId);
});
parentalRatingSelect.addEventListener('change', filterAndRender);

// Boot
init();

if ('serviceWorker' in navigator) {
    window.addEventListener('load', () => {
        navigator.serviceWorker.register('/sw.js');
    });
}
