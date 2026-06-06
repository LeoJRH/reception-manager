// ===== STATE =====
let globalBookmarkTree = [];
let allFolders = [];
let selectedIds = new Set();
let lastClickedId = null;
let pendingMoveIds = [];
let dragSourceIds = null;
let dedupData = [];
let starredIds = new Set();
let searchQuery = '';
let currentSort = '';
let isStarredView = false;
let isRecentView = false;
let isCardView = false;
let isCheckingLinks = false;

// ===== INIT =====
document.addEventListener('DOMContentLoaded', () => {
  addListener('starBtn', 'click', toggleStarredView);
  addListener('recentBtn', 'click', toggleRecentView);
  addListener('darkModeBtn', 'click', toggleDarkMode);
  addListener('shortcutsBtn', 'click', () => document.getElementById('shortcutsModal').classList.remove('hidden'));
  addListener('closeShortcuts', 'click', () => document.getElementById('shortcutsModal').classList.add('hidden'));
  addListener('expandAllBtn', 'click', expandAll);
  addListener('collapseAllBtn', 'click', collapseAll);
  addListener('sortSelect', 'change', onSortChange);
  addListener('dedupBtn', 'click', openDedupModal);
  addListener('checkLinksBtn', 'click', checkAllLinks);
  addListener('exportBtn', 'click', exportBookmarks);
  addListener('importBtn', 'click', () => document.getElementById('importFile').click());
  addListener('importFile', 'change', importBookmarks);
  addListener('viewToggleBtn', 'click', toggleView);
  addListener('searchInput', 'input', onSearch);
  document.getElementById('searchInput').addEventListener('keydown', (e) => {
    if (e.key === 'Escape') { e.target.value = ''; onSearch(); e.target.blur(); }
  });
  addListener('closeModal', 'click', closeMoveModal);
  addListener('cancelMoveBtn', 'click', closeMoveModal);
  addListener('confirmMoveBtn', 'click', confirmMove);
  addListener('newFolderBtn', 'click', createNewFolder);
  addListener('batchStarBtn', 'click', onBatchStar);
  addListener('batchMoveBtn', 'click', onBatchMove);
  addListener('batchDeleteBtn', 'click', onBatchDelete);
  addListener('clearSelectionBtn', 'click', clearSelection);
  addListener('closeDedup', 'click', closeDedupModal);
  addListener('closeDedupBtn', 'click', closeDedupModal);
  addListener('selectAllDedup', 'click', () => toggleAllDedup(true));
  addListener('deselectAllDedup', 'click', () => toggleAllDedup(false));
  addListener('deleteSelectedDedup', 'click', deleteSelectedDedup);
  addListener('closeConfirm', 'click', closeConfirm);
  addListener('cancelConfirmBtn', 'click', closeConfirm);
  addListener('okConfirmBtn', 'click', confirmAction);
  document.addEventListener('click', onDocClick);
  document.addEventListener('keydown', onGlobalKeyDown);
  document.addEventListener('dragend', onGlobalDragEnd);
  document.getElementById('bookmarkTree').addEventListener('mousedown', onTreeMouseDown);
  document.addEventListener('mousemove', onTreeMouseMove);
  document.addEventListener('mouseup', onTreeMouseUp);

  // Sticky header compact on scroll
  document.addEventListener('scroll', () => {
    document.querySelector('header').classList.toggle('scrolled', window.scrollY > 40);
  }, { passive: true });

  loadStars(() => {
    chrome.storage.local.get('darkMode', (data) => {
      if (data.darkMode) {
        document.documentElement.setAttribute('data-dark', 'true');
        document.getElementById('darkModeBtn').textContent = '☀️';
      }
    });
    loadBookmarks();
  });
});

function addListener(id, event, fn) {
  const el = document.getElementById(id);
  if (el) el.addEventListener(event, fn);
}

// ===== DATA LOADING =====
function loadStars(cb) {
  chrome.storage.local.get('starredIds', (data) => {
    if (data.starredIds) starredIds = new Set(data.starredIds);
    if (cb) cb();
  });
}

function saveStars() {
  chrome.storage.local.set({ starredIds: Array.from(starredIds) });
}

function loadBookmarks() {
  showLoading(true);
  chrome.bookmarks.getTree((tree) => {
    globalBookmarkTree = tree;
    allFolders = [];
    collectFolders(tree, 0);
    render();
    showLoading(false);
  });
}

function collectFolders(nodes, depth) {
  for (const n of nodes) {
    if (n.children) {
      allFolders.push({ id: n.id, title: n.title, depth, parentId: n.parentId });
      collectFolders(n.children, depth + 1);
    }
  }
}

function findNodeById(nodes, id) {
  for (const node of nodes) {
    if (node.id === id) return node;
    if (node.children) { const f = findNodeById(node.children, id); if (f) return f; }
  }
  return null;
}

// ===== RENDERING =====
const faviconCache = new Map();
function render() {
  const container = document.getElementById('bookmarkTree');
  container.innerHTML = '';
  const emptyState = document.getElementById('emptyState');
  emptyState.classList.add('hidden');

  const root = globalBookmarkTree[0];
  if (!root || !root.children) { showEmpty('书签数据为空'); return; }

  if (isStarredView) { renderStarredView(container); return; }
  if (isRecentView) { renderRecentView(container); return; }

  let bookmarksBar = null;
  let otherBar = null;
  for (const child of root.children) {
    if (child.id === '1') bookmarksBar = child;
    else if (child.id === '2') otherBar = child;
  }

  const sections = [];
  const orphanBookmarks = [];

  if (bookmarksBar && bookmarksBar.children) {
    for (const child of bookmarksBar.children) {
      if (child.children) sections.push(child);
      else if (child.url) orphanBookmarks.push(child);
    }
  }
  if (otherBar && otherBar.children) {
    const otherBookmarks = [];
    for (const child of otherBar.children) {
      if (child.children) sections.push(child);
      else if (child.url) otherBookmarks.push(child);
    }
    if (otherBookmarks.length > 0) {
      orphanBookmarks.push(...otherBookmarks);
    }
  }

  let rendered = false;

  if (sections.length > 0) {
    const sorted = sortSections(sections);
    for (const folder of sorted) {
      renderFolder(folder, container, 0);
      rendered = true;
    }
  }

  if (orphanBookmarks.length > 0) {
    const sortedBm = sortBookmarks(orphanBookmarks);
    const section = document.createElement('div');
    section.className = 'root-section folder-section';
    section.style.background = 'rgba(255,255,255,0.45)';
    const label = document.createElement('div');
    label.className = 'section-label';
    label.textContent = '📌 未分类';
    section.appendChild(label);
    const grid = createBookmarkGrid(sortedBm);
    section.appendChild(grid);
    container.appendChild(section);
    rendered = true;
  }

  if (!rendered) { showEmpty('📭 书库空空如也\n去 Chrome 收藏一些书签吧'); return; }
}

function renderFolder(folderNode, container, depth) {
  const isRootLevel = depth === 0;
  const wrapper = document.createElement('div');
  wrapper.className = isRootLevel ? 'folder-section' : 'nested-section';
  wrapper.dataset.folderId = folderNode.id;
  wrapper.dataset.depth = depth;

  const header = document.createElement('div');
  header.className = 'folder-header';

  const icon = document.createElement('span');
  icon.className = 'folder-icon';
  icon.textContent = '📁';
  header.appendChild(icon);

  const name = document.createElement('span');
  name.className = 'folder-name';
  name.textContent = folderNode.title || '未命名';
  header.appendChild(name);

  // Count children
  const bmChildren = folderNode.children ? folderNode.children.filter(c => c.url) : [];
  const subFolders = folderNode.children ? folderNode.children.filter(c => c.children) : [];
  const count = bmChildren.length + subFolders.length;

  const countEl = document.createElement('span');
  countEl.className = 'folder-count';
  countEl.textContent = count + ' 项';
  header.appendChild(countEl);

  const chevron = document.createElement('span');
  chevron.className = 'folder-chevron';
  chevron.textContent = '▼';
  header.appendChild(chevron);

  header.addEventListener('click', (e) => {
    e.stopPropagation();
    toggleCollapse(wrapper);
  });

  header.addEventListener('dblclick', (e) => {
    e.stopPropagation();
    startRename(folderNode.id, folderNode.title, wrapper);
  });

  wrapper.appendChild(header);

  const body = document.createElement('div');
  body.className = 'folder-body';
  wrapper.appendChild(body);

  // Render contents
  renderFolderContents(folderNode, body, depth);

  container.appendChild(wrapper);
}

function renderFolderContents(folderNode, body, depth) {
  if (!folderNode.children) return;

  const bmChildren = folderNode.children.filter(c => c.url);
  const subFolders = folderNode.children.filter(c => c.children);

  if (bmChildren.length > 0) {
    const sorted = sortBookmarks(bmChildren);
    const grid = createBookmarkGrid(sorted);
    body.appendChild(grid);
  }

  const sortedSub = sortSections(subFolders);
  for (const sub of sortedSub) {
    renderFolder(sub, body, depth + 1);
  }
}

function createBookmarkGrid(bookmarks) {
  const grid = document.createElement('div');
  grid.className = 'bookmark-grid';

  for (const bm of bookmarks) {
    const tile = createBookmarkTile(bm);
    grid.appendChild(tile);
  }

  return grid;
}

function createBookmarkTile(bm) {
  const tile = document.createElement('div');
  tile.className = 'bookmark-tile';
  tile.dataset.id = bm.id;
  tile.dataset.url = bm.url || '';
  tile.dataset.title = bm.title || '';
  if (bm.dateAdded) {
    tile.title = new Date(bm.dateAdded).toLocaleString('zh-CN');
  }
  tile.draggable = true;

  // Star indicator
  const starInd = document.createElement('span');
  starInd.className = 'tile-star-indicator' + (starredIds.has(bm.id) ? ' active' : '');
  starInd.textContent = '⭐';
  tile.appendChild(starInd);

  // Favicon
  const fw = document.createElement('div');
  fw.className = 'favicon-wrap';
  try {
    const url = new URL(bm.url);
    const host = url.hostname;
    if (faviconCache.has(host)) {
      fw.innerHTML = faviconCache.get(host);
    } else {
      const html = `<img src="https://www.google.com/s2/favicons?domain=${host}&sz=32" alt="" loading="lazy" style="border-radius:4px" onerror="this.style.display='none';this.parentNode.textContent='🌐'">`;
      faviconCache.set(host, html);
      fw.innerHTML = html;
    }
  } catch {
    fw.textContent = '🌐';
  }
  tile.appendChild(fw);

  // Title
  const title = document.createElement('span');
  title.className = 'bm-title';
  title.textContent = bm.title || '无标题';
  tile.appendChild(title);

  // Hover actions
  const actions = document.createElement('div');
  actions.className = 'tile-actions';

  const starBtn = document.createElement('button');
  starBtn.className = 'star-btn' + (starredIds.has(bm.id) ? ' active' : '');
  starBtn.textContent = starredIds.has(bm.id) ? '⭐' : '☆';
  starBtn.title = '切换星标';
  starBtn.addEventListener('click', (e) => { e.stopPropagation(); toggleStar(bm.id); });
  actions.appendChild(starBtn);

  const delBtn = document.createElement('button');
  delBtn.className = 'del-btn';
  delBtn.textContent = '🗑️';
  delBtn.title = '删除';
  delBtn.addEventListener('click', (e) => { e.stopPropagation(); confirmDelete([bm.id]); });
  actions.appendChild(delBtn);

  tile.appendChild(actions);

  // Events
  tile.addEventListener('click', onTileClick);
  tile.addEventListener('contextmenu', onTileContextMenu);
  tile.addEventListener('dragstart', (e) => onDragStart(e, bm.id, !!bm.children));

  return tile;
}

// ===== TILE CLICK =====
function onTileClick(e) {
  if (e.defaultPrevented) return;
  const tile = e.currentTarget;
  const id = tile.dataset.id;

  // Middle-click opens in background tab
  if (e.button === 1) {
    const url = tile.dataset.url;
    if (url) { e.preventDefault(); chrome.tabs.create({ url, active: false }); }
    return;
  }

  if (e.ctrlKey || e.metaKey) {
    toggleSelect(id, tile);
    return;
  }

  if (e.shiftKey && lastClickedId) {
    // Range select - for simplicity, just toggle
    toggleSelect(id, tile);
    return;
  }

  // If there are selected items and clicking a non-selected item, maybe open
  if (selectedIds.size > 0) {
    if (!selectedIds.has(id)) {
      clearSelection();
    } else {
      // Open selected items
      return;
    }
  }

  // Open bookmark
  const url = tile.dataset.url;
  if (url) chrome.tabs.create({ url });
}

// ===== SELECTION =====
function toggleSelect(id, tile) {
  if (selectedIds.has(id)) {
    selectedIds.delete(id);
    tile.classList.remove('selected');
  } else {
    selectedIds.add(id);
    tile.classList.add('selected');
  }
  lastClickedId = id;
  updateSelectionUI();
}

function updateSelectionUI() {
  const bar = document.getElementById('selectionBar');
  const count = selectedIds.size;
  if (count === 0) {
    bar.classList.add('hidden');
    return;
  }
  bar.classList.remove('hidden');
  document.getElementById('selectionCount').textContent = '已选 ' + count + ' 项';
  document.getElementById('batchStarBtn').disabled = false;
  document.getElementById('batchMoveBtn').disabled = false;
  document.getElementById('batchDeleteBtn').disabled = false;
}

function clearSelection() {
  selectedIds.clear();
  lastClickedId = null;
  document.querySelectorAll('.bookmark-tile.selected').forEach(el => el.classList.remove('selected'));
  updateSelectionUI();
}

function onBatchMove() {
  if (selectedIds.size === 0) return;
  pendingMoveIds = Array.from(selectedIds);
  openMoveModal();
}

function onBatchDelete() {
  if (selectedIds.size === 0) return;
  const ids = Array.from(selectedIds);
  confirmDelete(ids);
}

// ===== SEARCH =====
let searchTimer = null;
function onSearch() {
  clearTimeout(searchTimer);
  searchTimer = setTimeout(() => {
    searchQuery = document.getElementById('searchInput').value.trim().toLowerCase();
    filterBySearch(searchQuery);
  }, 200);
}

function parseQuery(q) {
  const tokens = q.match(/(?:[^\s"']+|"[^"]*"|'[^']*')+/g) || [];
  const must = [];
  const mustNot = [];
  for (let t of tokens) {
    t = t.replace(/^["']|["']$/g, '');
    if (!t) continue;
    if (t.startsWith('-')) {
      const rest = t.slice(1);
      if (rest) mustNot.push(rest.toLowerCase());
    } else {
      must.push(t.toLowerCase());
    }
  }
  return { must, mustNot };
}

function filterBySearch(q) {
  const tiles = document.querySelectorAll('.bookmark-tile');
  const sections = document.querySelectorAll('.folder-section, .nested-section');

  // Clear all existing highlights first
  tiles.forEach(t => {
    const titleEl = t.querySelector('.bm-title');
    if (titleEl) titleEl.textContent = t.dataset.title || '无标题';
  });

  if (!q) {
    sections.forEach(s => {
      s.style.display = '';
      const body = s.querySelector('.folder-body, .nested-body');
      if (body) body.classList.remove('collapsed');
      const ch = s.querySelector('.folder-chevron');
      if (ch) ch.classList.remove('collapsed');
    });
    tiles.forEach(t => t.style.display = '');
    document.getElementById('emptyState').classList.add('hidden');
    return;
  }

  const { must, mustNot } = parseQuery(q);
  if (must.length === 0 && mustNot.length === 0) {
    tiles.forEach(t => t.style.display = '');
    sections.forEach(s => s.style.display = '');
    document.getElementById('emptyState').classList.add('hidden');
    return;
  }

  // Check which folders match by name
  const matchedFolderIds = new Set();
  sections.forEach(s => {
    const nameEl = s.querySelector('.folder-name');
    if (!nameEl) return;
    const name = (nameEl.textContent || '').toLowerCase();
    const passesMust = must.length === 0 || must.every(w => name.includes(w));
    const passesMustNot = mustNot.length === 0 || mustNot.every(w => !name.includes(w));
    if (passesMust && passesMustNot) matchedFolderIds.add(s.dataset.folderId);
  });

  let matchCount = 0;
  tiles.forEach(t => {
    const title = (t.dataset.title || '').toLowerCase();
    const url = (t.dataset.url || '').toLowerCase();
    const text = title + ' ' + url;
    const passesMust = must.length === 0 || must.every(w => text.includes(w));
    const passesMustNot = mustNot.length === 0 || mustNot.every(w => !text.includes(w));
    const match = passesMust && passesMustNot;
    t.style.display = match ? '' : 'none';
    if (match) matchCount++;
  });

  sections.forEach(s => {
    const sectionTiles = s.querySelectorAll('.bookmark-tile');
    const folderMatch = matchedFolderIds.has(s.dataset.folderId);
    let hasTileMatch = false;
    for (const t of sectionTiles) {
      if (t.style.display !== 'none') { hasTileMatch = true; break; }
    }
    if (sectionTiles.length === 0) hasTileMatch = true;
    const visible = hasTileMatch || folderMatch;
    s.style.display = visible ? '' : 'none';
    const body = s.querySelector('.folder-body, .nested-body');
    if (body && visible) {
      body.classList.remove('collapsed');
      const ch = s.querySelector('.folder-chevron');
      if (ch) ch.classList.remove('collapsed');
    }
    // If folder name matched, reveal all tiles inside
    if (folderMatch) {
      sectionTiles.forEach(t => {
        if (t.style.display === 'none') { t.style.display = ''; matchCount++; }
      });
    }
  });

  // Highlight matching terms in visible tiles
  const words = q ? q.toLowerCase().split(/\s+/).filter(Boolean).filter(w => !w.startsWith('-')) : [];
  if (words.length > 0) {
    tiles.forEach(t => {
      if (t.style.display === 'none') return;
      const titleEl = t.querySelector('.bm-title');
      if (!titleEl) return;
      let html = titleEl.textContent;
      words.forEach(w => {
        const re = new RegExp('(' + w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + ')', 'gi');
        html = html.replace(re, '<mark>$1</mark>');
      });
      titleEl.innerHTML = html;
    });
  }

  const emptyState = document.getElementById('emptyState');
  if (matchCount === 0) {
    emptyState.classList.remove('hidden');
    document.getElementById('emptyMsg').textContent = '🔍 没有找到匹配的书签';
  } else {
    emptyState.classList.add('hidden');
  }
}

// ===== SORT =====
function onSortChange() {
  currentSort = document.getElementById('sortSelect').value;
  if (searchQuery) {
    // Re-render is simpler than in-place reorder
    render();
    filterBySearch(searchQuery);
  } else {
    render();
  }
}

function sortBookmarks(bookmarks) {
  if (!currentSort) return bookmarks;
  const arr = [...bookmarks];
  switch (currentSort) {
    case 'name-asc': arr.sort((a, b) => (a.title || '').localeCompare(b.title || '')); break;
    case 'name-desc': arr.sort((a, b) => (b.title || '').localeCompare(a.title || '')); break;
    case 'date-desc': arr.sort((a, b) => (b.dateAdded || 0) - (a.dateAdded || 0)); break;
    case 'date-asc': arr.sort((a, b) => (a.dateAdded || 0) - (b.dateAdded || 0)); break;
  }
  return arr;
}

function sortSections(folders) {
  if (!currentSort || currentSort === 'name-asc') {
    return [...folders].sort((a, b) => (a.title || '').localeCompare(b.title || ''));
  }
  if (currentSort === 'name-desc') {
    return [...folders].sort((a, b) => (b.title || '').localeCompare(a.title || ''));
  }
  return folders;
}

// ===== STAR =====
function toggleStar(id) {
  const node = findNodeById(globalBookmarkTree, id);
  if (!node) return;

  const wasStarred = starredIds.has(id);
  if (wasStarred) {
    starredIds.delete(id);
  } else {
    starredIds.add(id);
  }
  saveStars();

  const tiles = document.querySelectorAll(`.bookmark-tile[data-id="${id}"]`);
  tiles.forEach(t => {
    const ind = t.querySelector('.tile-star-indicator');
    if (ind) ind.classList.toggle('active', starredIds.has(id));
    const btn = t.querySelector('.star-btn');
    if (btn) {
      btn.textContent = starredIds.has(id) ? '⭐' : '☆';
      btn.classList.toggle('active', starredIds.has(id));
    }
  });

  if (!wasStarred) {
    triggerSparkle(id);
    showToast('✨ 已收藏宝物！');
  } else {
    showToast('已取消星标');
  }
}

function toggleStarredView() {
  isStarredView = !isStarredView;
  if (isStarredView) isRecentView = false;
  document.getElementById('starBtn').textContent = isStarredView ? '⭐' : '☆';
  document.getElementById('recentBtn').classList.remove('active');
  clearSearch();
  render();
}

function renderStarredView(container) {
  const all = [];
  function collect(nodes, parentTitle) {
    for (const n of nodes) {
      if (n.url && starredIds.has(n.id)) all.push({ ...n, parentTitle });
      if (n.children) collect(n.children, n.title);
    }
  }
  collect(globalBookmarkTree, '');

  if (all.length === 0) {
    showEmpty('💎 还没有收藏宝物\n点击 ⭐ 标记书签');
    return;
  }

  // Group by parent folder
  const groups = {};
  for (const bm of all) {
    const key = bm.parentTitle || '未分类';
    if (!groups[key]) groups[key] = [];
    groups[key].push(bm);
  }

  // Starred header
  const header = document.createElement('div');
  header.className = 'recent-header';
  header.innerHTML = `⭐ 星标书签（${all.length} 个）`;
  container.appendChild(header);

  for (const [folder, items] of Object.entries(groups)) {
    const section = document.createElement('div');
    section.className = 'folder-section';
    section.style.padding = '12px 18px 16px';

    const label = document.createElement('div');
    label.className = 'section-label';
    label.textContent = '📁 ' + folder;
    section.appendChild(label);

    const grid = createBookmarkGrid(sortBookmarks(items));
    section.appendChild(grid);
    container.appendChild(section);
  }

}

// ===== COLLAPSE / EXPAND =====
function toggleCollapse(el) {
  const body = el.querySelector('.folder-body, .nested-body');
  const chevron = el.querySelector('.folder-chevron');
  if (!body) return;
  body.classList.toggle('collapsed');
  if (chevron) chevron.classList.toggle('collapsed', body.classList.contains('collapsed'));
}

// ===== CONTEXT MENU =====
function onTileContextMenu(e) {
  e.preventDefault();
  const tile = e.currentTarget;
  const id = tile.dataset.id;
  const node = findNodeById(globalBookmarkTree, id);
  if (!node) return;

  const menu = document.getElementById('contextMenu');
  menu.innerHTML = '';
  menu.classList.remove('hidden');

  if (node.url) {
    addMenuItem(menu, '🔗 打开', () => chrome.tabs.create({ url: node.url }));
    addMenuItem(menu, '📋 复制链接', () => copyUrl(node.url));
    addMenuSep(menu);
    addMenuItem(menu, '✏️ 重命名', () => startRename(id, node.title, tile));
    addMenuItem(menu, '📦 移动', () => { pendingMoveIds = [id]; openMoveModal(); });
    addMenuItem(menu, starredIds.has(id) ? '⭐ 取消星标' : '⭐ 加星标', () => toggleStar(id));
    addMenuSep(menu);
    addMenuItem(menu, '🗑️ 删除', () => confirmDelete([id]), 'danger');
  } else {
    addMenuItem(menu, '📂 展开/收起', () => {
      const wrapper = tile.closest('.folder-section, .nested-section');
      if (wrapper) toggleCollapse(wrapper);
    });
    addMenuItem(menu, '🚀 全部打开', () => openAllInFolder(node));
    addMenuSep(menu);
    addMenuItem(menu, '✏️ 重命名', () => {
      const wrapper = tile.closest('.folder-section, .nested-section');
      startRename(id, node.title, wrapper || tile);
    });
    addMenuItem(menu, '📦 移动', () => { pendingMoveIds = [id]; openMoveModal(); });
    addMenuSep(menu);
    addMenuItem(menu, '🗑️ 删除', () => confirmDelete([id]), 'danger');
  }

  positionMenu(menu, e.clientX, e.clientY);
}

function addMenuItem(menu, label, action, className) {
  const item = document.createElement('div');
  item.className = 'menu-item' + (className ? ' ' + className : '');
  item.textContent = label;
  item.addEventListener('click', () => { closeContextMenu(); action(); });
  menu.appendChild(item);
}

function addMenuSep(menu) {
  const sep = document.createElement('div');
  sep.className = 'menu-separator';
  menu.appendChild(sep);
}

function positionMenu(menu, x, y) {
  const pw = document.documentElement.clientWidth;
  const ph = document.documentElement.clientHeight;
  const mw = menu.offsetWidth || 160;
  const mh = menu.offsetHeight || 200;
  menu.style.left = (x + mw > pw ? pw - mw - 8 : x) + 'px';
  menu.style.top = (y + mh > ph ? ph - mh - 8 : y) + 'px';
}

function openAllInFolder(node) {
  const urls = [];
  function collect(n) {
    if (n.url) urls.push(n.url);
    if (n.children) n.children.forEach(collect);
  }
  collect(node);
  const MAX_TABS = 20;
  const toOpen = urls.slice(0, MAX_TABS);
  toOpen.forEach(url => chrome.tabs.create({ url }));
  const extra = urls.length - MAX_TABS;
  const suffix = extra > 0 ? `（前 ${MAX_TABS} 个，还有 ${extra} 个未打开）` : '';
  showToast(`🚀 已打开 ${toOpen.length} 个标签页${suffix}`);
}

function toggleRecentView() {
  isRecentView = !isRecentView;
  if (isRecentView) isStarredView = false;
  document.getElementById('recentBtn').classList.toggle('active', isRecentView);
  clearSearch();
  render();
}

function renderRecentView(container) {
  const all = [];
  function collect(nodes, parentTitle) {
    for (const n of nodes) {
      if (n.url) all.push({ ...n, parentTitle });
      if (n.children) collect(n.children, n.title);
    }
  }
  collect(globalBookmarkTree, '');
  all.sort((a, b) => (b.dateAdded || 0) - (a.dateAdded || 0));
  const recent = all.slice(0, 50);

  if (recent.length === 0) {
    showEmpty('🕐 还没有书签');
    return;
  }

  const header = document.createElement('div');
  header.className = 'recent-header';
  header.innerHTML = `🕐 最近添加（${recent.length} 个）`;
  container.appendChild(header);

  // Group by parent folder
  const groups = {};
  for (const bm of recent) {
    const key = bm.parentTitle || '未分类';
    if (!groups[key]) groups[key] = [];
    groups[key].push(bm);
  }

  for (const [folder, items] of Object.entries(groups)) {
    const section = document.createElement('div');
    section.className = 'folder-section';
    section.style.padding = '12px 18px 16px';

    const label = document.createElement('div');
    label.className = 'section-label';
    label.textContent = '📁 ' + folder;
    section.appendChild(label);

    const grid = createBookmarkGrid(sortBookmarks(items));
    section.appendChild(grid);
    container.appendChild(section);
  }
}

function toggleView() {
  isCardView = !isCardView;
  document.getElementById('app').classList.toggle('card-view', isCardView);
  document.getElementById('viewToggleBtn').textContent = isCardView ? '≡' : '⊞';
}

function toggleDarkMode() {
  const html = document.documentElement;
  const isDark = html.getAttribute('data-dark') === 'true';
  html.setAttribute('data-dark', isDark ? 'false' : 'true');
  document.getElementById('darkModeBtn').textContent = isDark ? '🌙' : '☀️';
  chrome.storage.local.set({ darkMode: !isDark });
}

function onBatchStar() {
  if (selectedIds.size === 0) return;
  const ids = Array.from(selectedIds);
  const before = new Set(starredIds);
  let starred = 0;
  ids.forEach(id => {
    if (!starredIds.has(id)) {
      starredIds.add(id);
      starred++;
    }
  });
  saveStars();
  // Update UI
  ids.forEach(id => {
    const tiles = document.querySelectorAll(`.bookmark-tile[data-id="${id}"]`);
    tiles.forEach(t => {
      const ind = t.querySelector('.tile-star-indicator');
      if (ind) ind.classList.add('active');
      const btn = t.querySelector('.star-btn');
      if (btn) { btn.textContent = '⭐'; btn.classList.add('active'); }
    });
  });
  showUndoToast(`⭐ 已星标 ${starred} 个书签`, () => {
    starredIds = before;
    saveStars();
    ids.forEach(id => {
      const tiles = document.querySelectorAll(`.bookmark-tile[data-id="${id}"]`);
      tiles.forEach(t => {
        const ind = t.querySelector('.tile-star-indicator');
        if (ind) ind.classList.toggle('active', starredIds.has(id));
        const btn = t.querySelector('.star-btn');
        if (btn) {
          btn.textContent = starredIds.has(id) ? '⭐' : '☆';
          btn.classList.toggle('active', starredIds.has(id));
        }
      });
    });
    showToast('已撤销星标');
  });
  clearSelection();
}

function expandAll() {
  document.querySelectorAll('.folder-body, .nested-body').forEach(body => {
    body.classList.remove('collapsed');
  });
  document.querySelectorAll('.folder-chevron').forEach(ch => {
    ch.classList.remove('collapsed');
  });
}

function collapseAll() {
  document.querySelectorAll('.folder-body, .nested-body').forEach(body => {
    body.classList.add('collapsed');
  });
  document.querySelectorAll('.folder-chevron').forEach(ch => {
    ch.classList.add('collapsed');
  });
}

function closeContextMenu() {
  document.getElementById('contextMenu').classList.add('hidden');
}

function onDocClick(e) {
  const menu = document.getElementById('contextMenu');
  if (!menu.classList.contains('hidden') && !e.target.closest('#contextMenu')) {
    closeContextMenu();
  }
  // Click outside tile to deselect (but not on tiles)
  if (!e.target.closest('.bookmark-tile') && !e.target.closest('.tile-actions') && !e.target.closest('#contextMenu') && !e.target.closest('.modal')) {
    clearSelection();
  }
  // Click on modal backdrop to close
  if (e.target.classList.contains('modal')) {
    const moveModal = document.getElementById('moveModal');
    const dedupModal = document.getElementById('dedupModal');
    const confirmModal = document.getElementById('confirmModal');
    if (e.target === moveModal) closeMoveModal();
    if (e.target === dedupModal) closeDedupModal();
    if (e.target === confirmModal) closeConfirm();
    if (e.target === document.getElementById('shortcutsModal')) document.getElementById('shortcutsModal').classList.add('hidden');
  }
}

// ===== CRUD =====
function startRename(id, currentTitle, el) {
  const newTitle = prompt('重命名：', currentTitle || '');
  if (!newTitle || newTitle.trim() === currentTitle) return;
  chrome.bookmarks.update(id, { title: newTitle.trim() }, () => {
    // Refresh this bookmark's tile
    const tiles = document.querySelectorAll(`.bookmark-tile[data-id="${id}"]`);
    tiles.forEach(t => {
      const titleEl = t.querySelector('.bm-title');
      if (titleEl) titleEl.textContent = newTitle.trim();
      t.dataset.title = newTitle.trim();
    });
    // Also update folder headers
    const sections = document.querySelectorAll(`[data-folder-id="${id}"]`);
    sections.forEach(s => {
      const nameEl = s.querySelector('.folder-name');
      if (nameEl) nameEl.textContent = newTitle.trim();
    });
    showToast('✏️ 已重命名');
  });
}

function confirmDelete(ids) {
  if (ids.length === 0) return;
  const node = findNodeById(globalBookmarkTree, ids[0]);
  const isFolder = node && node.children;

  let msg = '';
  if (ids.length === 1) {
    msg = isFolder ? `确定删除文件夹「${node.title}」及其所有内容？` : `确定删除「${node.title}」？`;
  } else {
    msg = `确定删除选中的 ${ids.length} 个项目？`;
  }

  document.getElementById('confirmMsg').textContent = msg;
  document.getElementById('confirmModal').classList.remove('hidden');
  document.getElementById('okConfirmBtn').dataset.ids = JSON.stringify(ids);
}

function confirmAction() {
  const ids = JSON.parse(document.getElementById('okConfirmBtn').dataset.ids || '[]');
  closeConfirm();

  // Collect parent folders to check for cleanup
  const parentIds = new Set();
  for (const id of ids) {
    const node = findNodeById(globalBookmarkTree, id);
    if (node && node.parentId) parentIds.add(node.parentId);
  }

  let completed = 0;
  const total = ids.length;
  for (const id of ids) {
    const node = findNodeById(globalBookmarkTree, id);
    const isFolder = node && node.children;
    const api = isFolder ? chrome.bookmarks.removeTree : chrome.bookmarks.remove;
    api(id, () => {
      completed++;
      if (completed === total) {
        // Clean up empty parent folders
        for (const pid of parentIds) {
          chrome.bookmarks.getChildren(pid, (children) => {
            if (children.length === 0 && pid !== '1' && pid !== '2') {
              chrome.bookmarks.removeTree(pid, () => {});
            }
          });
        }
        showUndoToast(`⚔️ 已删除 ${total} 个项目`, () => {
          showToast('请在 Chrome 书签管理器中恢复');
        });
        loadBookmarks();
      }
    });
  }
}

function closeConfirm() {
  document.getElementById('confirmModal').classList.add('hidden');
}

// ===== MOVE MODAL =====
function openMoveModal() {
  document.getElementById('confirmMoveBtn').disabled = true;
  document.getElementById('confirmMoveBtn').dataset.targetId = '';
  document.getElementById('confirmMoveBtn').dataset.positionIndex = '';
  document.getElementById('positionSection').classList.add('hidden');
  document.getElementById('moveModal').classList.remove('hidden');
  renderFolderList();
}

function closeMoveModal() {
  document.getElementById('moveModal').classList.add('hidden');
  pendingMoveIds = [];
}

function renderFolderList() {
  const container = document.getElementById('folderList');
  container.innerHTML = '<div style="padding:20px;text-align:center;color:#aeaeb2;">加载中…</div>';

  chrome.bookmarks.getTree((tree) => {
    globalBookmarkTree = tree;
    allFolders = [];
    collectFolders(tree, 0);

    let skipIds = new Set(pendingMoveIds);

    let items = allFolders.filter(f => !skipIds.has(f.id) && f.id !== '0' && f.id !== '1');

    if (items.length === 0) {
      items = allFolders.filter(f => f.id !== '0' && f.id !== '1');
    }

    container.innerHTML = '';
    for (const folder of items) {
      const item = document.createElement('div');
      item.className = 'folder-item';
      item.dataset.id = folder.id;
      const indent = folder.depth > 2 ? '　'.repeat(folder.depth - 2) : '';
      item.innerHTML = indent + '📁 ' + (folder.title || '未命名');
      item.addEventListener('click', () => {
        document.querySelectorAll('.folder-item').forEach(el => el.classList.remove('selected'));
        item.classList.add('selected');
        renderPositionList(folder.id);
      });
      container.appendChild(item);
    }
  });
}

function renderPositionList(folderId) {
  const section = document.getElementById('positionSection');
  const list = document.getElementById('positionList');
  list.innerHTML = '<div style="padding:16px;text-align:center;color:#aeaeb2;">加载中…</div>';
  section.classList.remove('hidden');
  document.getElementById('confirmMoveBtn').disabled = true;

  chrome.bookmarks.getChildren(folderId, (children) => {
    list.innerHTML = '';

    function selectPosition(index) {
      document.querySelectorAll('.pos-slot').forEach(el => el.classList.remove('selected'));
      const slots = document.querySelectorAll('.pos-slot');
      if (slots[index]) slots[index].classList.add('selected');
      document.getElementById('confirmMoveBtn').disabled = false;
      document.getElementById('confirmMoveBtn').dataset.targetId = folderId;
      document.getElementById('confirmMoveBtn').dataset.positionIndex = index;
    }

    // Insert at beginning
    const topSlot = document.createElement('div');
    topSlot.className = 'pos-slot';
    topSlot.innerHTML = '⬇ 插入到开头';
    topSlot.addEventListener('click', () => selectPosition(0));
    list.appendChild(topSlot);

    children.forEach((child, i) => {
      const item = document.createElement('div');
      item.className = 'pos-item';
      const icon = child.children ? '📁' : '🔗';
      item.innerHTML = icon + ' ' + (child.title || child.url || '未命名');
      list.appendChild(item);

      const slot = document.createElement('div');
      slot.className = 'pos-slot';
      slot.innerHTML = '⬇ 插入到这里';
      slot.addEventListener('click', () => selectPosition(i + 1));
      list.appendChild(slot);
    });

    // Auto-select end if no children
    if (children.length === 0) {
      topSlot.innerHTML = '⬇ 插入到末尾（空文件夹）';
      selectPosition(0);
    }
  });
}

function createNewFolder() {
  const name = prompt('请输入新文件夹名称：');
  if (!name || !name.trim()) return;
  const selected = document.querySelector('.folder-item.selected');
  const parentId = selected ? selected.dataset.id : '2';
  chrome.bookmarks.create({ parentId, title: name.trim() }, () => {
    showToast(`已创建「${name.trim()}」`);
    renderFolderList();
  });
}

function confirmMove() {
  const targetId = document.getElementById('confirmMoveBtn').dataset.targetId;
  const positionIndex = document.getElementById('confirmMoveBtn').dataset.positionIndex;
  if (!targetId || positionIndex === '' || pendingMoveIds.length === 0) return;

  let index = parseInt(positionIndex, 10);
  const undoData = pendingMoveIds.map(id => {
    const n = findNodeById(globalBookmarkTree, id);
    return n ? { id: n.id, oldParentId: n.parentId, oldIndex: n.index } : null;
  }).filter(Boolean);

  let completed = 0;
  let domFailed = false;
  const total = pendingMoveIds.length;
  for (const id of pendingMoveIds) {
    chrome.bookmarks.move(id, { parentId: targetId, index }, () => {
      const node = findNodeById(globalBookmarkTree, id);
      if (node) {
        moveNodeInTree(node, targetId, index);
        if (!moveTileInDOM(id, targetId)) domFailed = true;
      }
      completed++;
      if (completed === total) {
        closeMoveModal();
        rebuildAllFolders();
        updateFolderCounts();
        if (domFailed) loadBookmarks();
        showUndoToast(`📦 已移动 ${total} 个项目`, () => {
          undoBookmarkMove(undoData);
        });
      }
    });
  }
}

// ===== DRAG & DROP =====
function flipAnimate(el, duration) {
  duration = duration || 350;
  const first = el.getBoundingClientRect();
  requestAnimationFrame(() => {
    const last = el.getBoundingClientRect();
    const dx = first.left - last.left;
    const dy = first.top - last.top;
    if (dx === 0 && dy === 0) return;
    el.style.transition = 'none';
    el.style.transform = `translate(${dx}px, ${dy}px)`;
    el.style.pointerEvents = 'none';
    requestAnimationFrame(() => {
      el.style.transition = `transform ${duration}ms cubic-bezier(0.25,0.8,0.25,1)`;
      el.style.transform = '';
      el.classList.add('moved-highlight');
      setTimeout(() => {
        el.style.transition = '';
        el.style.pointerEvents = '';
        el.classList.remove('moved-highlight');
      }, duration + 50);
    });
  });
}

function moveNodeInTree(node, targetParentId, targetIndex) {
  const oldParentId = node.parentId;
  // Remove node from old parent
  function removeFromParent(nodes, id) {
    for (const n of nodes) {
      if (n.children) {
        const idx = n.children.findIndex(c => c.id === id);
        if (idx !== -1) {
          const removed = n.children.splice(idx, 1)[0];
          // Same-parent: adjust targetIndex if removing before target
          if (id === node.id && oldParentId === targetParentId && typeof targetIndex === 'number' && idx < targetIndex) {
            targetIndex--;
          }
          return removed;
        }
        const found = removeFromParent(n.children, id);
        if (found) return found;
      }
    }
    return null;
  }
  const moved = removeFromParent(globalBookmarkTree, node.id);
  if (!moved) return;
  // Add to new parent
  const newParent = findNodeById(globalBookmarkTree, targetParentId);
  if (!newParent) return;
  if (!newParent.children) newParent.children = [];
  if (typeof targetIndex === 'number') {
    newParent.children.splice(targetIndex, 0, moved);
  } else {
    newParent.children.push(moved);
  }
  // Update parentId
  moved.parentId = targetParentId;
}

function moveTileInDOM(id, targetFolderId) {
  const tile = document.querySelector(`.bookmark-tile[data-id="${id}"]`);
  if (tile) {
    const oldParentGrid = tile.closest('.bookmark-grid');
    const targetSection = document.querySelector(`[data-folder-id="${targetFolderId}"]`);
    if (!targetSection) return false;
    let targetBody = targetSection.querySelector('.folder-body, .nested-body');
    if (!targetBody) return false;
    let targetGrid = targetBody.querySelector('.bookmark-grid');
    if (!targetGrid) {
      targetGrid = createBookmarkGrid([]);
      targetBody.insertBefore(targetGrid, targetBody.firstChild);
    }
    // Insert at correct position based on current tree state
    const parentNode = findNodeById(globalBookmarkTree, targetFolderId);
    if (parentNode && parentNode.children) {
      const currentIdx = parentNode.children.findIndex(c => c.id === id);
      if (currentIdx !== -1) {
        let gridPos = 0;
        for (let i = 0; i < currentIdx; i++) {
          if (parentNode.children[i].url) gridPos++;
        }
        const refTile = targetGrid.children[gridPos];
        if (refTile) {
          targetGrid.insertBefore(tile, refTile);
        } else {
          targetGrid.appendChild(tile);
        }
      } else {
        targetGrid.appendChild(tile);
      }
    } else {
      targetGrid.appendChild(tile);
    }
    if (oldParentGrid && oldParentGrid !== targetGrid && oldParentGrid.children.length === 0) {
      oldParentGrid.remove();
    }
    flipAnimate(tile);
    return true;
  }
  // Folder tile
  const folderEl = document.querySelector(`.nested-section[data-folder-id="${id}"], .folder-section[data-folder-id="${id}"]`);
  if (folderEl) {
    const oldParentBody = folderEl.closest('.folder-body, .nested-body');
    const targetSection = document.querySelector(`[data-folder-id="${targetFolderId}"]`);
    if (!targetSection) return false;
    let targetBody = targetSection.querySelector('.folder-body, .nested-body');
    if (!targetBody) return false;
    targetBody.appendChild(folderEl);
    if (oldParentBody && oldParentBody.querySelectorAll('.bookmark-tile, .nested-section, .folder-section').length === 0) {
      const emptySection = oldParentBody.closest('.folder-section, .nested-section');
      if (emptySection && parseInt(emptySection.dataset.depth || '99') > 0) emptySection.remove();
    }
    flipAnimate(folderEl);
    return true;
  }
  // Tile not found in DOM yet (e.g. collapsed folder not rendered)
  return false;
}

function updateFolderCounts() {
  document.querySelectorAll('.folder-section, .nested-section').forEach(s => {
    const body = s.querySelector('.folder-body, .nested-body');
    const countEl = s.querySelector('.folder-count');
    if (!body || !countEl) return;
    const tiles = body.querySelectorAll('.bookmark-tile').length;
    const subFolders = body.querySelectorAll('.nested-section').length;
    countEl.textContent = (tiles + subFolders) + ' 项';
  });
}

function rebuildAllFolders() {
  allFolders = [];
  collectFolders(globalBookmarkTree, 0);
}
function onDragStart(e, nodeId, isFolder) {
  if (selectedIds.has(nodeId)) {
    dragSourceIds = Array.from(selectedIds);
  } else {
    dragSourceIds = [nodeId];
  }
  e.dataTransfer.effectAllowed = 'move';
  e.dataTransfer.setData('text/plain', JSON.stringify(dragSourceIds));
  e.dataTransfer.setData('application/x-bookmark-ids', JSON.stringify(dragSourceIds));
  setTimeout(() => {
    dragSourceIds.forEach(id => {
      document.querySelectorAll(`.bookmark-tile[data-id="${id}"]`).forEach(el => el.classList.add('dragging'));
    });
  }, 0);
  document.getElementById('dragHint').classList.remove('hidden');
}

function onGlobalDragEnd() {
  document.querySelectorAll('.bookmark-tile.dragging').forEach(el => el.classList.remove('dragging'));
  document.querySelectorAll('.folder-section.drag-over, .nested-section.drag-over').forEach(el => el.classList.remove('drag-over'));
  document.getElementById('dragHint').classList.add('hidden');
  dragSourceIds = null;
}

document.addEventListener('dragover', (e) => {
  if (!dragSourceIds) return;
  e.preventDefault();
  e.dataTransfer.dropEffect = 'move';

  // Find folder section under cursor
  const target = e.target.closest('.folder-section, .nested-section');
  document.querySelectorAll('.folder-section.drag-over, .nested-section.drag-over').forEach(el => {
    if (el !== target) el.classList.remove('drag-over');
  });
  if (target) target.classList.add('drag-over');
});

document.addEventListener('dragleave', (e) => {
  const target = e.target.closest('.folder-section, .nested-section');
  if (target && !target.contains(e.relatedTarget)) {
    target.classList.remove('drag-over');
  }
});

document.addEventListener('drop', (e) => {
  if (!dragSourceIds) return;
  e.preventDefault();

  const target = e.target.closest('.folder-section, .nested-section');
  if (!target) { onGlobalDragEnd(); return; }

  const targetFolderId = target.dataset.folderId;
  if (!targetFolderId) { onGlobalDragEnd(); return; }

  let ids = dragSourceIds;
  // Prevent dropping folder onto itself
  ids = ids.filter(id => id !== targetFolderId);
  if (ids.length === 0) { showToast('不能将文件夹拖入自身'); onGlobalDragEnd(); return; }
  // Prevent dropping into descendant
  ids = ids.filter(id => !isAncestorOf(globalBookmarkTree, id, targetFolderId));
  if (ids.length === 0) { showToast('不能将文件夹拖入子文件夹'); onGlobalDragEnd(); return; }

  const targetNode = findNodeById(globalBookmarkTree, targetFolderId);
  const draggedNode = findNodeById(globalBookmarkTree, ids[0]);
  const isSameParent = draggedNode && draggedNode.parentId === targetFolderId;

  // Only filter existing IDs for cross-folder moves (same-folder = reorder)
  if (!isSameParent && targetNode && targetNode.children) {
    const existingIds = new Set(targetNode.children.map(c => c.id));
    ids = ids.filter(id => !existingIds.has(id));
    if (ids.length === 0) { showToast('已在目标文件夹中'); onGlobalDragEnd(); return; }
  }

  // Calculate target index for drop position
  let targetIndex;
  if (targetNode && targetNode.children) {
    const children = targetNode.children;
    // Try to find which child the cursor is over
    const dropTile = e.target.closest('.bookmark-tile');
    const dropSection = e.target.closest('.nested-section');
    if (dropTile) {
      const dropId = dropTile.dataset.id;
      const ci = children.findIndex(c => c.id === dropId);
      if (ci !== -1) {
        const rect = dropTile.getBoundingClientRect();
        targetIndex = e.clientY < rect.top + rect.height / 2 ? ci : ci + 1;
      } else {
        targetIndex = children.length;
      }
    } else if (dropSection && dropSection !== target) {
      const dropId = dropSection.dataset.folderId;
      const ci = children.findIndex(c => c.id === dropId);
      targetIndex = ci !== -1 ? ci : children.length;
    } else {
      targetIndex = children.length;
    }
  }

  const undoData = ids.map(id => {
    const n = findNodeById(globalBookmarkTree, id);
    return n ? { id: n.id, oldParentId: n.parentId, oldIndex: n.index } : null;
  }).filter(Boolean);

  // Sort by current index descending so removals don't shift remaining indices
  const sortedIds = [...ids].sort((a, b) => {
    const na = findNodeById(globalBookmarkTree, a);
    const nb = findNodeById(globalBookmarkTree, b);
    return (nb ? nb.index : 0) - (na ? na.index : 0);
  });

  let completed = 0;
  let domFailed = false;
  const total = sortedIds.length;
  for (const id of sortedIds) {
    const opts = { parentId: targetFolderId };
    if (targetIndex !== undefined) opts.index = targetIndex;
    chrome.bookmarks.move(id, opts, () => {
      const node = findNodeById(globalBookmarkTree, id);
      if (node) {
        moveNodeInTree(node, targetFolderId, targetIndex);
        if (!moveTileInDOM(id, targetFolderId)) domFailed = true;
      }
      completed++;
      if (completed === total) {
        rebuildAllFolders();
        updateFolderCounts();
        if (domFailed) loadBookmarks();
        showUndoToast(`已移动 ${total} 个项目`, () => {
          undoBookmarkMove(undoData);
        });
      }
    });
  }

  onGlobalDragEnd();
});

function isAncestorOf(nodes, ancestorId, targetId) {
  const ancestor = findNodeById(nodes, ancestorId);
  if (!ancestor || !ancestor.children) return false;
  function search(node) {
    for (const child of node.children || []) {
      if (child.id === targetId) return true;
      if (search(child)) return true;
    }
    return false;
  }
  return search(ancestor);
}

// ===== BOX SELECT =====
let isBoxSelecting = false;
let boxSelectStart = null;
const BOX_DRAG_THRESHOLD = 4;

function onTreeMouseDown(e) {
  if (e.button !== 0) return;
  if (e.target.closest('.bookmark-tile') || e.target.closest('.folder-header') ||
      e.target.closest('.tile-actions') || e.target.closest('#contextMenu') ||
      e.target.closest('.modal') || e.target.tagName === 'BUTTON' || e.target.tagName === 'INPUT') return;

  isBoxSelecting = true;
  boxSelectStart = { x: e.clientX, y: e.clientY };
  const rect = document.getElementById('selectionRect');
  rect.style.left = e.clientX + 'px';
  rect.style.top = e.clientY + 'px';
  rect.style.width = '0px'; rect.style.height = '0px';
}

function onTreeMouseMove(e) {
  if (!isBoxSelecting || !boxSelectStart) return;
  const dx = e.clientX - boxSelectStart.x, dy = e.clientY - boxSelectStart.y;
  if (Math.abs(dx) < BOX_DRAG_THRESHOLD && Math.abs(dy) < BOX_DRAG_THRESHOLD) return;
  const rect = document.getElementById('selectionRect');
  rect.classList.add('active');
  rect.style.left = Math.min(boxSelectStart.x, e.clientX) + 'px';
  rect.style.top = Math.min(boxSelectStart.y, e.clientY) + 'px';
  rect.style.width = Math.abs(dx) + 'px';
  rect.style.height = Math.abs(dy) + 'px';
}

function onTreeMouseUp(e) {
  if (!isBoxSelecting) return;
  isBoxSelecting = false;
  const rect = document.getElementById('selectionRect');
  rect.classList.remove('active');
  if (!boxSelectStart) return;
  const dx = e.clientX - boxSelectStart.x, dy = e.clientY - boxSelectStart.y;
  if (Math.abs(dx) < BOX_DRAG_THRESHOLD && Math.abs(dy) < BOX_DRAG_THRESHOLD) { boxSelectStart = null; return; }
  const sL = Math.min(boxSelectStart.x, e.clientX), sT = Math.min(boxSelectStart.y, e.clientY);
  const sR = Math.max(boxSelectStart.x, e.clientX), sB = Math.max(boxSelectStart.y, e.clientY);
  boxSelectStart = null;

  const hitIds = [];
  document.querySelectorAll('.bookmark-tile').forEach(t => {
    const r = t.getBoundingClientRect();
    if (r.left < sR && r.right > sL && r.top < sB && r.bottom > sT) {
      const id = t.dataset.id;
      if (id) hitIds.push(id);
    }
  });

  const allHitSelected = hitIds.length > 0 && hitIds.every(id => selectedIds.has(id));
  for (const id of hitIds) {
    const tile = document.querySelector(`.bookmark-tile[data-id="${id}"]`);
    if (!tile) continue;
    if (allHitSelected) { selectedIds.delete(id); tile.classList.remove('selected'); }
    else { selectedIds.add(id); tile.classList.add('selected'); }
  }
  updateSelectionUI();
}

// ===== DEDUP =====
function openDedupModal() {
  showLoading(true);
  chrome.bookmarks.getTree((tree) => {
    const all = [];
    function collect(nodes, parentTitle) {
      for (const n of nodes) {
        if (n.url) all.push({ ...n, parentTitle });
        if (n.children) collect(n.children, n.title);
      }
    }
    collect(tree, '');
    const groups = {};
    for (const bm of all) {
      const key = bm.url.toLowerCase();
      if (!groups[key]) groups[key] = [];
      groups[key].push(bm);
    }
    dedupData = [];
    for (const [url, items] of Object.entries(groups)) {
      if (items.length > 1) dedupData.push({ url: items[0].url, items });
    }
    dedupData.sort((a, b) => b.items.length - a.items.length);

    const container = document.getElementById('dedupList');
    container.innerHTML = '';
    if (dedupData.length === 0) {
      container.innerHTML = '<div style="padding:30px;text-align:center;color:#aeaeb2;">🎉 没有发现重复书签</div>';
      document.getElementById('deleteSelectedDedup').disabled = true;
    } else {
      const total = dedupData.reduce((s, g) => s + g.items.length, 0);
      container.innerHTML = `<div style="padding:4px 8px;font-size:12px;color:var(--text-secondary);">发现 ${total} 个重复书签（${dedupData.length} 组）</div>`;
      for (const group of dedupData) {
        const gDiv = document.createElement('div');
        gDiv.className = 'dedup-group';
        const h4 = document.createElement('h4');
        h4.textContent = `${group.items[0].title || '无标题'}（${group.items.length} 个重复）`;
        gDiv.appendChild(h4);
        for (const item of group.items) {
          const dItem = document.createElement('div');
          dItem.className = 'dedup-item';
          const cb2 = document.createElement('input');
          cb2.type = 'checkbox';
          cb2.dataset.id = item.id;
          cb2.checked = true;
          dItem.appendChild(cb2);
          const t = document.createElement('span');
          t.className = 'dedup-title';
          t.textContent = item.title || '未命名';
          dItem.appendChild(t);
          const f = document.createElement('span');
          f.className = 'dedup-folder';
          f.textContent = item.parentTitle || '根目录';
          dItem.appendChild(f);
          gDiv.appendChild(dItem);
        }
        container.appendChild(gDiv);
      }
      document.getElementById('deleteSelectedDedup').disabled = false;
    }
    document.getElementById('dedupModal').classList.remove('hidden');
    showLoading(false);
  });
}

function closeDedupModal() {
  document.getElementById('dedupModal').classList.add('hidden');
  dedupData = [];
}

function toggleAllDedup(checked) {
  document.querySelectorAll('#dedupList input[type="checkbox"]').forEach(cb => cb.checked = checked);
}

function deleteSelectedDedup() {
  const ids = [];
  document.querySelectorAll('#dedupList input[type="checkbox"]:checked').forEach(cb => {
    if (cb.dataset.id) ids.push(cb.dataset.id);
  });
  if (ids.length === 0) { showToast('请选择要删除的重复项'); return; }
  closeDedupModal();
  confirmDelete(ids);
}

// ===== LINK CHECK =====
async function checkAllLinks() {
  if (isCheckingLinks) return;
  isCheckingLinks = true;
  document.getElementById('progressBar').classList.remove('hidden');

  const tiles = document.querySelectorAll('.bookmark-tile[data-url]');
  const ids = Array.from(tiles).map(el => el.dataset.id).filter(Boolean);
  const uniqueIds = [...new Set(ids)];
  const progressFill = document.getElementById('progressFill');

  let valid = 0, invalid = 0;
  for (let i = 0; i < uniqueIds.length; i++) {
    const id = uniqueIds[i];
    progressFill.style.width = ((i + 1) / uniqueIds.length * 100) + '%';

    const tile = document.querySelector(`.bookmark-tile[data-id="${id}"]`);
    if (!tile) continue;

    const url = tile.dataset.url;
    if (!url) continue;

    // Show checking state on favicon
    const fw = tile.querySelector('.favicon-wrap');
    const origHtml = fw.innerHTML;

    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 8000);
      await fetch(url, { method: 'HEAD', mode: 'no-cors', signal: controller.signal });
      clearTimeout(timer);
      valid++;
      fw.innerHTML = origHtml;
    } catch {
      invalid++;
      fw.style.border = '2px solid #ff3b30';
      fw.style.borderRadius = '8px';
    }
  }

  progressFill.style.width = '100%';
  setTimeout(() => { document.getElementById('progressBar').classList.add('hidden'); }, 800);
  isCheckingLinks = false;
  const total = valid + invalid;
  const pct = total > 0 ? Math.round(valid / total * 100) : 100;
  updateCheckBar(pct);
  showToast(`检测完成：${valid}/${total} 有效`);
  // Reset visual indicators after a delay
  setTimeout(() => {
    document.querySelectorAll('.favicon-wrap[style*="border"]').forEach(el => {
      el.style.border = '';
      el.style.borderRadius = '';
    });
  }, 5000);
}

// ===== IMPORT/EXPORT =====
function exportBookmarks() {
  chrome.bookmarks.getTree((tree) => {
    const data = JSON.stringify(tree, null, 2);
    const blob = new Blob([data], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `bookmarks_${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
    showToast('书签已导出');
  });
}

function importBookmarks(e) {
  const file = e.target.files[0];
  if (!file) return;
  const reader = new FileReader();
  reader.onload = (evt) => {
    try {
      const data = JSON.parse(evt.target.result);
      if (!Array.isArray(data)) { showToast('无效的导入文件'); return; }
      const skipDup = confirm('是否跳过重复书签？\n点击"确定"跳过已有URL，点击"取消"全部导入。');
      showLoading(true);
      importNodes(data, '2', skipDup, () => {
        showLoading(false);
        showToast('导入完成');
        loadBookmarks();
      });
    } catch { showToast('文件解析失败'); }
  };
  reader.readAsText(file);
  e.target.value = '';
}

function importNodes(nodes, parentId, skipDup, callback) {
  let idx = 0;
  const total = nodes.length;
  if (total === 0) { if (callback) callback(); return; }
  function processNode() {
    if (idx >= total) { if (callback) callback(); return; }
    const node = nodes[idx++];
    if (node.url) {
      if (skipDup) {
        chrome.bookmarks.getChildren(parentId, (children) => {
          const exists = children.some(c => c.url === node.url);
          if (exists) { processNode(); return; }
          chrome.bookmarks.create({ parentId, title: node.title || '', url: node.url }, () => processNode());
        });
      } else {
        chrome.bookmarks.create({ parentId, title: node.title || '', url: node.url }, () => processNode());
      }
    } else if (node.children) {
      chrome.bookmarks.create({ parentId, title: node.title || '未命名' }, (newFolder) => {
        if (newFolder) importNodes(node.children, newFolder.id, skipDup, processNode);
        else processNode();
      });
    } else { processNode(); }
  }
  processNode();
}

// ===== TOAST =====
function showToast(msg) {
  const old = document.querySelector('.toast');
  if (old) old.remove();
  const el = document.createElement('div');
  el.className = 'toast';
  el.textContent = msg;
  document.body.appendChild(el);
  setTimeout(() => { if (el.parentNode) el.remove(); }, 2200);
}

function showUndoToast(msg, onUndo) {
  const old = document.querySelector('.toast');
  if (old) old.remove();
  const el = document.createElement('div');
  el.className = 'toast';
  const textSpan = document.createElement('span');
  textSpan.textContent = msg;
  el.appendChild(textSpan);
  const undoBtn = document.createElement('button');
  undoBtn.className = 'undo-btn';
  undoBtn.textContent = '撤销';
  undoBtn.addEventListener('click', () => { el.remove(); onUndo(); });
  el.appendChild(undoBtn);
  document.body.appendChild(el);
  setTimeout(() => { if (el.parentNode) el.remove(); }, 4000);
}

// ===== KEYBOARD =====
function onGlobalKeyDown(e) {
  if (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA') return;
  if (document.querySelector('.modal:not(.hidden)')) return;

  if (e.key === 'Delete' || e.key === 'Backspace') {
    const ids = Array.from(selectedIds);
    if (ids.length > 0) confirmDelete(ids);
  } else if (e.key === '/') {
    e.preventDefault();
    document.getElementById('searchInput').focus();
  } else if ((e.ctrlKey || e.metaKey) && e.key === 'a') {
    e.preventDefault();
    document.querySelectorAll('.bookmark-tile:not([style*="display: none"])').forEach(t => {
      selectedIds.add(t.dataset.id);
      t.classList.add('selected');
    });
    updateSelectionUI();
  } else if (e.key === 'Escape') {
    clearSelection();
    closeContextMenu();
    document.getElementById('shortcutsModal').classList.add('hidden');
  } else if (e.key === '?' && !e.ctrlKey && !e.metaKey) {
    document.getElementById('shortcutsModal').classList.remove('hidden');
  }
}

// ===== HELPERS =====
function showLoading(show) {
  document.getElementById('loading').classList.toggle('hidden', !show);
}

function showEmpty(msg) {
  const empty = document.getElementById('emptyState');
  empty.classList.remove('hidden');
  document.getElementById('emptyMsg').innerHTML = msg.replace(/\n/g, '<br>');
}

// Placeholder for future stats

function clearSearch() {
  searchQuery = '';
  document.getElementById('searchInput').value = '';
  document.querySelectorAll('.bookmark-tile').forEach(t => t.style.display = '');
  document.querySelectorAll('.folder-section, .nested-section').forEach(s => {
    s.style.display = '';
    const body = s.querySelector('.folder-body, .nested-body');
    if (body) body.classList.remove('collapsed');
    const ch = s.querySelector('.folder-chevron');
    if (ch) ch.classList.remove('collapsed');
  });
  document.getElementById('emptyState').classList.add('hidden');
}

function undoBookmarkMove(undoData) {
  let done = 0;
  let domFailed = false;
  const total = undoData.length;
  for (const entry of undoData) {
    const node = findNodeById(globalBookmarkTree, entry.id);
    chrome.bookmarks.move(entry.id, { parentId: entry.oldParentId, index: entry.oldIndex }, () => {
      if (node) {
        moveNodeInTree(node, entry.oldParentId, entry.oldIndex);
        if (!moveTileInDOM(entry.id, entry.oldParentId)) domFailed = true;
      }
      done++;
      if (done === total) {
        rebuildAllFolders();
        updateFolderCounts();
        if (domFailed) loadBookmarks();
        showToast('已撤销移动');
      }
    });
  }
}

function updateCheckBar(pct) {
  const row = document.getElementById('resultBar');
  const fill = document.getElementById('checkFill');
  const text = document.getElementById('checkText');
  if (!row || !fill || !text) return;
  row.classList.remove('hidden');
  pct = Math.max(0, Math.min(100, pct));
  fill.style.width = pct + '%';
  fill.className = 'check-fill' + (pct < 30 ? ' low' : pct < 60 ? ' medium' : '');
  text.textContent = pct + '%';
}

function triggerSparkle(id) {
  document.querySelectorAll(`.bookmark-tile[data-id="${id}"]`).forEach(t => {
    t.classList.remove('sparkle');
    void t.offsetWidth;
    t.classList.add('sparkle');
    setTimeout(() => t.classList.remove('sparkle'), 600);
  });
}

function copyUrl(url) {
  navigator.clipboard.writeText(url).then(() => showToast('链接已复制'))
    .catch(() => {
      const ta = document.createElement('textarea');
      ta.value = url;
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      ta.remove();
      showToast('链接已复制');
    });
}
