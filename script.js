'use strict';

(() => {
  const STORAGE_KEY = 'localnote_workspace_v2';
  const LEGACY_KEY = 'localnote_notes_v1';
  const DEFAULT_FOLDERS = ['Shaxsiy', 'O‘qish', 'Loyihalar'];
  const COLORS = ['default', 'yellow', 'green', 'blue', 'pink', 'purple'];
  const $ = (selector) => document.querySelector(selector);

  const el = {
    sidebar: $('#sidebar'), newNote: $('#new-note-btn'), emptyCreate: $('#empty-create-btn'), search: $('#search-input'),
    notesList: $('#notes-list'), allCount: $('#all-count'), favoritesCount: $('#favorites-count'), trashCount: $('#trash-count'),
    folderList: $('#folder-list'), addFolder: $('#add-folder-btn'), navItems: [...document.querySelectorAll('.nav-item')],
    listHeading: $('#list-heading'), listEyebrow: $('#list-eyebrow'), visibleCount: $('#visible-count'), sort: $('#sort-select'),
    listFooterText: $('#list-footer-text'), emptyTrash: $('#empty-trash-btn'), breadcrumb: $('#breadcrumb-title'), saveStatus: $('#save-status'), saveStatusText: $('#save-status-text'),
    editor: $('#editor-wrap'), emptyState: $('#empty-state'), title: $('#note-title'), content: $('#note-content'), tags: $('#tags-input'),
    noteDate: $('#note-date'), createdDate: $('#note-created-date'), wordCount: $('#word-count'), charCount: $('#char-count'),
    footerSaveText: $('#footer-save-text'), pin: $('#pin-btn'), favorite: $('#favorite-btn'), folderSelect: $('#note-folder-select'),
    colorBtn: $('#color-btn'), colorDot: $('#current-color-dot'), colorPopover: $('#color-popover'), colorOptions: $('#color-options'),
    previewBtn: $('#preview-btn'), preview: $('#markdown-preview'), print: $('#print-btn'), download: $('#download-btn'),
    delete: $('#delete-btn'), restore: $('#restore-btn'), more: $('#more-btn'), moreMenu: $('#more-menu'), duplicate: $('#duplicate-btn'),
    downloadMd: $('#download-md-btn'), copy: $('#copy-note-btn'), printMenu: $('#print-menu-btn'), exportBackup: $('#export-backup-btn'),
    importBackup: $('#import-backup-btn'), importFile: $('#import-file-input'), theme: $('#theme-btn'), themeSymbol: $('#theme-symbol'), themeLabel: $('#theme-label'),
    folderModal: $('#folder-modal'), folderForm: $('#folder-form'), folderName: $('#folder-name-input'), cancelFolder: $('#cancel-folder-btn'),
    confirmModal: $('#confirm-modal'), confirmTitle: $('#confirm-title'), confirmMessage: $('#confirm-message'), confirmAccept: $('#confirm-accept-btn'),
    toastRegion: $('#toast-region'), openSidebar: $('#open-sidebar-btn'), closeSidebar: $('#close-sidebar-btn'), mobileBack: $('#mobile-back-btn')
  };

  let state = loadState();
  let activeNoteId = null;
  let currentView = 'all';
  let currentFolder = null;
  let saveTimer = null;
  let isPreview = false;
  let confirmResolver = null;
  let lastSavedSnapshot = '';

  function uid() {
    if (window.crypto && typeof window.crypto.randomUUID === 'function') return window.crypto.randomUUID();
    return `note-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
  }

  function normalizeNote(note) {
    const source = note && typeof note === 'object' ? note : {};
    const now = Date.now();
    const createdAt = Number(source.createdAt) || now;
    const tags = Array.isArray(source.tags)
      ? [...new Set(source.tags.filter((tag) => typeof tag === 'string').map((tag) => tag.trim().replace(/^#/, '').slice(0, 24)).filter(Boolean))].slice(0, 20)
      : [];
    return {
      id: typeof source.id === 'string' && source.id.trim() ? source.id : uid(),
      title: typeof source.title === 'string' ? source.title.slice(0, 160) : '',
      content: typeof source.content === 'string' ? source.content : '',
      tags,
      folder: typeof source.folder === 'string' ? source.folder.trim() : '',
      color: COLORS.includes(source.color) ? source.color : 'default',
      pinned: Boolean(source.pinned),
      favorite: Boolean(source.favorite),
      createdAt,
      updatedAt: Number(source.updatedAt) || createdAt,
      deletedAt: Number(source.deletedAt) || null
    };
  }

  function loadState() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && Array.isArray(parsed.notes)) {
          return {
            notes: parsed.notes.filter((note) => note && typeof note === 'object').map(normalizeNote),
            folders: Array.isArray(parsed.folders) ? [...new Set(parsed.folders.filter((f) => typeof f === 'string' && f.trim()).map((f) => f.trim()))].slice(0, 50) : [...DEFAULT_FOLDERS],
            settings: { theme: parsed.settings?.theme === 'light' ? 'light' : 'dark', sort: ['updated', 'created', 'title', 'oldest'].includes(parsed.settings?.sort) ? parsed.settings.sort : 'updated' }
          };
        }
      }
      // Old LocalNote versions stored a plain array under this key. Import it automatically.
      const legacyRaw = localStorage.getItem(LEGACY_KEY);
      if (legacyRaw) {
        const oldNotes = JSON.parse(legacyRaw);
        if (Array.isArray(oldNotes)) {
          const migrated = oldNotes.filter((note) => note && typeof note === 'object').map((note) => normalizeNote(note));
          const migratedState = { notes: migrated, folders: [...DEFAULT_FOLDERS], settings: { theme: 'dark', sort: 'updated' } };
          localStorage.setItem(STORAGE_KEY, JSON.stringify(migratedState));
          return migratedState;
        }
      }
    } catch (error) {
      console.error('LocalNote ma’lumotlarini o‘qib bo‘lmadi:', error);
      setTimeout(() => toast('Saqlangan ma’lumotlarni o‘qishda xatolik yuz berdi.', 'error'), 0);
    }
    return { notes: [], folders: [...DEFAULT_FOLDERS], settings: { theme: 'dark', sort: 'updated' } };
  }

  function persist(showStatus = true) {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
      if (showStatus) setSaveStatus('saved');
      return true;
    } catch (error) {
      console.error('LocalNote saqlash xatosi:', error);
      if (showStatus) setSaveStatus('error');
      toast('Saqlash amalga oshmadi. Brauzer xotirasi to‘lgan bo‘lishi mumkin.', 'error');
      return false;
    }
  }

  function activeNote() { return state.notes.find((note) => note.id === activeNoteId) || null; }
  function aliveNotes() { return state.notes.filter((note) => !note.deletedAt); }
  function trashedNotes() { return state.notes.filter((note) => note.deletedAt); }
  function titleOf(note) { return note.title.trim() || firstLine(note.content) || 'Sarlavhasiz qayd'; }
  function firstLine(value) { return String(value || '').split(/\r?\n/).map((line) => line.trim()).find(Boolean)?.replace(/^#+\s*/, '').slice(0, 80) || ''; }
  function escapeHtml(value) { return String(value).replace(/[&<>"']/g, (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[char])); }
  function formatDate(timestamp, options = {}) {
    if (!timestamp) return '—';
    return new Intl.DateTimeFormat('uz-UZ', { day: 'numeric', month: 'short', year: options.year === false ? undefined : 'numeric', ...options }).format(new Date(timestamp));
  }
  function formatListDate(timestamp) {
    const date = new Date(timestamp);
    const now = new Date();
    if (date.toDateString() === now.toDateString()) return new Intl.DateTimeFormat('uz-UZ', { hour: '2-digit', minute: '2-digit' }).format(date);
    return new Intl.DateTimeFormat('uz-UZ', { day: 'numeric', month: 'short' }).format(date);
  }
  function toast(message, type = 'success') {
    const node = document.createElement('div');
    node.className = `toast${type === 'error' ? ' error' : ''}`;
    node.textContent = message;
    el.toastRegion.append(node);
    window.setTimeout(() => node.remove(), 3000);
  }
  function setSaveStatus(status) {
    const labels = { saved: 'Saqlandi', saving: 'Saqlanmoqda...', error: 'Saqlanmadi', ready: 'Tayyor' };
    el.saveStatus.classList.toggle('saving', status === 'saving');
    el.saveStatus.classList.toggle('error', status === 'error');
    el.saveStatusText.textContent = labels[status] || labels.ready;
    const note = activeNote();
    el.footerSaveText.textContent = status === 'error'
      ? 'Saqlashda muammo yuz berdi'
      : status === 'saving'
        ? 'O‘zgarishlar saqlanmoqda...'
        : note && note.deletedAt
          ? 'Bu qayd savatda. Uni tiklash yoki butunlay o‘chirish mumkin.'
          : 'Barcha o‘zgarishlar avtomatik saqlanadi';
    el.saveStatus.title = status === 'error' ? 'Brauzer xotirasiga yozib bo‘lmadi.' : '';
  }

  function filteredNotes() {
    const query = el.search.value.trim().toLocaleLowerCase('uz-UZ');
    let list = state.notes.filter((note) => {
      if (currentView === 'trash') return Boolean(note.deletedAt);
      if (note.deletedAt) return false;
      if (currentView === 'favorites' && !note.favorite) return false;
      if (currentView === 'folder' && note.folder !== currentFolder) return false;
      return true;
    });
    if (query) list = list.filter((note) => `${note.title} ${note.content} ${note.tags.join(' ')} ${note.folder}`.toLocaleLowerCase('uz-UZ').includes(query));
    const sort = el.sort.value;
    list.sort((a, b) => {
      if (currentView !== 'trash' && a.pinned !== b.pinned) return Number(b.pinned) - Number(a.pinned);
      if (sort === 'title') return titleOf(a).localeCompare(titleOf(b), 'uz');
      if (sort === 'created') return b.createdAt - a.createdAt;
      if (sort === 'oldest') return a.updatedAt - b.updatedAt;
      return (currentView === 'trash' ? b.deletedAt - a.deletedAt : b.updatedAt - a.updatedAt);
    });
    return list;
  }

  function renderNav() {
    const alive = aliveNotes();
    el.allCount.textContent = alive.length;
    el.favoritesCount.textContent = alive.filter((note) => note.favorite).length;
    el.trashCount.textContent = trashedNotes().length;
    el.navItems.forEach((button) => button.classList.toggle('active', button.dataset.view === currentView));
    el.folderList.replaceChildren();
    state.folders.forEach((folder) => {
      const row = document.createElement('div');
      row.className = `folder-row${currentView === 'folder' && currentFolder === folder ? ' active' : ''}`;
      const open = document.createElement('button');
      open.type = 'button'; open.className = 'folder-open';
      const glyph = document.createElement('span'); glyph.className = 'folder-glyph'; glyph.textContent = '▰';
      const name = document.createElement('span'); name.textContent = folder;
      open.append(glyph, name);
      open.addEventListener('click', () => { ensureSaved(); currentView = 'folder'; currentFolder = folder; activeNoteId = null; renderAll(); closeMobileSidebar(); revealEditorOnMobile(); });
      const count = document.createElement('span'); count.className = 'folder-count'; count.textContent = alive.filter((note) => note.folder === folder).length;
      const remove = document.createElement('button'); remove.type = 'button'; remove.className = 'folder-remove'; remove.textContent = '×'; remove.title = `${folder} papkasini o‘chirish`; remove.setAttribute('aria-label', remove.title);
      remove.addEventListener('click', async (event) => {
        event.stopPropagation();
        ensureSaved();
        const destination = state.folders.find((item) => item !== folder) || '';
        const destinationLabel = destination ? `“${destination}” papkasiga` : '“Umumiy” bo‘limiga';
        const ok = await askConfirm('Papkani o‘chirish', `“${folder}” papkasi o‘chiriladi. Ichidagi qaydlar ${destinationLabel} ko‘chiriladi.`, 'O‘chirish');
        if (!ok) return;
        state.folders = state.folders.filter((item) => item !== folder);
        state.notes.forEach((note) => { if (note.folder === folder) note.folder = destination; });
        if (currentFolder === folder) { currentView = 'all'; currentFolder = null; }
        persist(); renderAll(); toast('Papka o‘chirildi.');
      });
      row.append(open, count, remove); el.folderList.append(row);
    });
  }

  function renderList() {
    const labels = currentView === 'favorites' ? ['SEVIMLILAR', 'Sevimlilar'] : currentView === 'trash' ? ['O‘CHIRILGANLAR', 'Savat'] : currentView === 'folder' ? ['PAPKA', currentFolder || 'Papka'] : ['ISH JOYI', 'Barcha qaydlar'];
    el.listEyebrow.textContent = labels[0]; el.listHeading.textContent = labels[1];
    el.notesList.replaceChildren();
    const notes = filteredNotes();
    el.visibleCount.textContent = `${notes.length} ta qayd`;
    el.listFooterText.textContent = currentView === 'trash' ? 'Savatdagi qaydlarni tiklashingiz mumkin' : 'Qaydlar shu qurilmada saqlanadi';
    el.emptyTrash.hidden = currentView !== 'trash' || trashedNotes().length === 0;
    el.sort.hidden = currentView === 'trash' && notes.length === 0;
    if (currentView !== 'trash') el.listHeading.textContent = labels[1];
    if (!notes.length) {
      const empty = document.createElement('div'); empty.className = 'note-card-empty';
      const icon = document.createElement('span'); icon.className = 'empty-small-icon'; icon.textContent = currentView === 'trash' ? '▱' : el.search.value.trim() ? '⌕' : '✎';
      const text = document.createElement('span');
      text.textContent = el.search.value.trim() ? 'Qidiruv bo‘yicha hech narsa topilmadi.' : currentView === 'trash' ? 'Savat bo‘sh. O‘chirilgan qaydlar shu yerda ko‘rinadi.' : currentView === 'favorites' ? 'Hozircha sevimli qayd yo‘q.' : 'Bu yerda hali qayd yo‘q. Yangi qayd yarating.';
      empty.append(icon, text); el.notesList.append(empty); return;
    }
    notes.forEach((note) => {
      const button = document.createElement('button'); button.type = 'button'; button.className = `note-card${note.id === activeNoteId ? ' active' : ''}`; button.dataset.color = note.color; button.setAttribute('aria-label', titleOf(note));
      const top = document.createElement('div'); top.className = 'note-card-top';
      const title = document.createElement('span'); title.className = 'note-card-title'; title.textContent = titleOf(note);
      const flags = document.createElement('span'); flags.className = 'note-card-flags';
      if (note.pinned && !note.deletedAt) { const pin = document.createElement('span'); pin.textContent = '⌃'; pin.title = 'Mahkamlangan'; flags.append(pin); }
      if (note.favorite && !note.deletedAt) { const fav = document.createElement('span'); fav.textContent = '★'; fav.title = 'Sevimli'; flags.append(fav); }
      top.append(title, flags);
      const preview = document.createElement('span'); preview.className = 'note-card-preview'; preview.textContent = note.content.trim().replace(/\s+/g, ' ') || 'Bo‘sh qayd';
      const bottom = document.createElement('span'); bottom.className = 'note-card-bottom';
      const tags = document.createElement('span'); tags.className = 'note-card-tags'; tags.textContent = note.tags.length ? `# ${note.tags.slice(0, 2).join(' · ')}` : (note.folder || 'Umumiy');
      const date = document.createElement('span'); date.textContent = formatListDate(note.deletedAt || note.updatedAt);
      bottom.append(tags, date); button.append(top, preview, bottom);
      button.addEventListener('click', () => selectNote(note.id)); el.notesList.append(button);
    });
  }

  function renderFolderSelect(note) {
    el.folderSelect.replaceChildren();
    const general = document.createElement('option'); general.value = ''; general.textContent = 'Umumiy'; el.folderSelect.append(general);
    state.folders.forEach((folder) => { const option = document.createElement('option'); option.value = folder; option.textContent = folder; el.folderSelect.append(option); });
    el.folderSelect.value = note.folder || '';
    el.folderSelect.disabled = Boolean(note.deletedAt);
  }

  function renderEditor() {
    const note = activeNote();
    const valid = Boolean(note);
    el.editor.hidden = !valid; el.emptyState.hidden = valid;
    if (!note) { el.breadcrumb.textContent = 'Qayd tanlanmagan'; setSaveStatus('ready'); return; }
    el.breadcrumb.textContent = titleOf(note);
    el.title.value = note.title; el.content.value = note.content; el.tags.value = note.tags.join(', ');
    const readOnly = Boolean(note.deletedAt);
    el.title.disabled = readOnly; el.content.disabled = readOnly; el.tags.disabled = readOnly;
    el.footerSaveText.textContent = readOnly ? 'Bu qayd savatda. Uni tiklash yoki butunlay o‘chirish mumkin.' : 'Barcha o‘zgarishlar avtomatik saqlanadi';
    el.pin.disabled = readOnly; el.favorite.disabled = readOnly; el.colorBtn.disabled = readOnly;
    el.restore.hidden = !readOnly;
    el.noteDate.textContent = `Tahrirlangan: ${formatDate(note.updatedAt)}`;
    el.createdDate.textContent = `Yaratilgan: ${formatDate(note.createdAt)}`;
    el.pin.classList.toggle('is-on', note.pinned); el.pin.innerHTML = `<span>⌃</span><span class="toolbar-label">${note.pinned ? 'Mahkamlangan' : 'Mahkamlash'}</span>`;
    el.favorite.classList.toggle('is-on', note.favorite); el.favorite.innerHTML = `<span>${note.favorite ? '★' : '☆'}</span><span class="toolbar-label">${note.favorite ? 'Sevimlidan olish' : 'Sevimliga qo‘shish'}</span>`;
    el.colorDot.dataset.color = note.color; el.colorOptions.querySelectorAll('.color-option').forEach((button) => button.classList.toggle('selected', button.dataset.color === note.color));
    renderFolderSelect(note); updateCounts();
    el.content.hidden = isPreview; el.preview.hidden = !isPreview; el.previewBtn.classList.toggle('is-on', isPreview);
    if (isPreview) renderPreview();
    setSaveStatus('saved');
    lastSavedSnapshot = snapshot(note);
  }

  function updateCounts() {
    const content = el.content.value;
    const words = content.trim() ? content.trim().split(/\s+/u).length : 0;
    el.wordCount.textContent = `${words} so‘z`;
    el.charCount.textContent = `${content.length} belgi`;
  }

  function snapshot(note) { return JSON.stringify({ title: note.title, content: note.content, tags: note.tags, folder: note.folder, color: note.color, pinned: note.pinned, favorite: note.favorite }); }

  function flushSave() {
    if (saveTimer) { clearTimeout(saveTimer); saveTimer = null; }
    const note = activeNote(); if (!note || note.deletedAt) return;
    const next = {
      title: el.title.value,
      content: el.content.value,
      tags: [...new Set(el.tags.value.split(',').map((tag) => tag.trim().replace(/^#/, '').slice(0, 24)).filter(Boolean))].slice(0, 20)
    };
    const changed = note.title !== next.title || note.content !== next.content || JSON.stringify(note.tags) !== JSON.stringify(next.tags);
    note.title = next.title; note.content = next.content; note.tags = next.tags;
    if (changed) note.updatedAt = Date.now();
    const saved = persist();
    if (saved) {
      lastSavedSnapshot = snapshot(note);
      el.breadcrumb.textContent = titleOf(note);
      el.noteDate.textContent = `Tahrirlangan: ${formatDate(note.updatedAt)}`;
      updateCounts(); renderList(); renderNav();
      if (isPreview) renderPreview();
    }
  }

  function scheduleSave() {
    setSaveStatus('saving'); updateCounts();
    const current = activeNote(); if (current) el.breadcrumb.textContent = el.title.value.trim() || firstLine(el.content.value) || 'Sarlavhasiz qayd';
    if (saveTimer) clearTimeout(saveTimer);
    saveTimer = window.setTimeout(flushSave, 350);
  }

  function ensureSaved() {
    if (saveTimer) flushSave();
  }

  function renderAll() { renderNav(); renderList(); renderEditor(); }

  function selectNote(id) {
    ensureSaved(); activeNoteId = id; isPreview = false; renderAll(); closeMobileSidebar(); revealEditorOnMobile();
  }

  function createNote() {
    ensureSaved();
    const now = Date.now();
    const note = normalizeNote({ id: uid(), title: '', content: '', folder: currentView === 'folder' ? currentFolder : '', createdAt: now, updatedAt: now });
    state.notes.unshift(note); activeNoteId = note.id; currentView = 'all'; currentFolder = null; isPreview = false; el.search.value = '';
    persist(); renderAll(); closeMobileSidebar(); revealEditorOnMobile(); el.title.focus(); toast('Yangi qayd yaratildi.');
  }

  async function moveToTrash() {
    ensureSaved(); const note = activeNote(); if (!note) return;
    if (currentView === 'trash') {
      const ok = await askConfirm('Butunlay o‘chirish', 'Bu qaydni butunlay o‘chirsangiz, uni tiklab bo‘lmaydi.', 'Butunlay o‘chirish');
      if (!ok) return;
      state.notes = state.notes.filter((item) => item.id !== note.id);
      toast('Qayd butunlay o‘chirildi.');
    } else {
      note.deletedAt = Date.now(); note.updatedAt = Date.now();
      toast('Qayd savatga ko‘chirildi.');
    }
    activeNoteId = null; persist(); renderAll();
  }

  function restoreNote(id) {
    const note = state.notes.find((item) => item.id === id); if (!note) return;
    note.deletedAt = null; note.updatedAt = Date.now(); currentView = 'all'; currentFolder = null; activeNoteId = note.id; el.search.value = '';
    persist(); renderAll(); revealEditorOnMobile(); toast('Qayd tiklandi.');
  }

  async function emptyTrash() {
    const count = trashedNotes().length;
    if (!count) return;
    const ok = await askConfirm('Savatni bo‘shatish', `${count} ta qayd butunlay o‘chiriladi. Bu amalni ortga qaytarib bo‘lmaydi.`, 'Butunlay o‘chirish');
    if (!ok) return;
    const trashedIds = new Set(trashedNotes().map((note) => note.id));
    state.notes = state.notes.filter((note) => !trashedIds.has(note.id));
    if (trashedIds.has(activeNoteId)) activeNoteId = null;
    persist(); renderAll(); toast('Savat bo‘shatildi.');
  }

  function renderTrashActions() {
    // Trash item cards open in the editor; the main toolbar changes its delete action into permanent delete.
    const note = activeNote();
    el.delete.title = currentView === 'trash' ? 'Butunlay o‘chirish' : 'Savatga ko‘chirish';
    el.delete.setAttribute('aria-label', el.delete.title);
    el.restore.hidden = !(note && note.deletedAt);
    if (note && note.deletedAt) {
      el.delete.classList.add('danger-icon');
      el.footerSaveText.textContent = 'Bu qayd savatda. Uni tiklash yoki butunlay o‘chirish mumkin.';
    }
  }

  function addFolder() { ensureSaved(); el.folderName.value = ''; el.folderModal.showModal(); window.setTimeout(() => el.folderName.focus(), 50); }
  function saveFolder(event) {
    event.preventDefault(); const value = el.folderName.value.trim().replace(/\s+/g, ' ');
    if (!value) { toast('Papka nomini kiriting.', 'error'); el.folderName.focus(); return; }
    if (state.folders.some((folder) => folder.toLocaleLowerCase('uz') === value.toLocaleLowerCase('uz'))) { toast('Bu nomdagi papka allaqachon mavjud.', 'error'); return; }
    if (state.folders.length >= 50) { toast('Papka limiti (50 ta) to‘ldi.', 'error'); return; }
    state.folders.push(value); currentView = 'folder'; currentFolder = value; activeNoteId = null; isPreview = false; el.search.value = '';
    persist(); el.folderModal.close(); renderAll(); closeMobileSidebar(); revealEditorOnMobile(); toast('Papka yaratildi.');
  }

  function changeFolder() {
    ensureSaved();
    const note = activeNote(); if (!note || note.deletedAt) return;
    note.folder = el.folderSelect.value; note.updatedAt = Date.now();
    persist();
    // If a note leaves the folder currently being viewed, switch back to all notes
    // so the editor and the visible list never appear out of sync.
    if (currentView === 'folder' && note.folder !== currentFolder) { currentView = 'all'; currentFolder = null; }
    renderAll();
    toast('Papka yangilandi.');
  }

  function changeColor(color) {
    ensureSaved();
    const note = activeNote(); if (!note || note.deletedAt || !COLORS.includes(color)) return;
    note.color = color; note.updatedAt = Date.now(); persist();
    el.colorDot.dataset.color = color;
    el.colorOptions.querySelectorAll('.color-option').forEach((button) => button.classList.toggle('selected', button.dataset.color === color));
    renderList(); el.colorPopover.hidden = true; toast('Qayd rangi o‘zgartirildi.');
  }

  function toggleProperty(key) {
    ensureSaved(); const note = activeNote(); if (!note) return;
    note[key] = !note[key]; note.updatedAt = Date.now(); persist(); renderAll();
    toast(key === 'pinned' ? (note.pinned ? 'Qayd mahkamlandi.' : 'Mahkamlash olib tashlandi.') : (note.favorite ? 'Sevimlilarga qo‘shildi.' : 'Sevimlilardan olib tashlandi.'));
  }

  function markdownToHtml(markdown) {
    // Escape all raw HTML first. Markdown output is therefore safe to assign to innerHTML.
    const source = escapeHtml(markdown || '');
    const lines = source.split(/\r?\n/);
    const output = [];
    let inCode = false; let codeLines = []; let listType = null;
    const inline = (text) => text
      .replace(/`([^`]+)`/g, '<code>$1</code>')
      .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
      .replace(/\*([^*]+)\*/g, '<em>$1</em>')
      .replace(/~~([^~]+)~~/g, '<del>$1</del>')
      .replace(/\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g, '<a href="$2" target="_blank" rel="noopener noreferrer">$1</a>');
    const closeList = () => { if (listType) { output.push(`</${listType}>`); listType = null; } };
    const openList = (type) => { if (listType !== type) { closeList(); output.push(`<${type}>`); listType = type; } };

    for (let index = 0; index < lines.length; index += 1) {
      const line = lines[index];
      if (line.trim().startsWith('```')) {
        closeList();
        if (inCode) { output.push(`<pre><code>${codeLines.join('\n')}</code></pre>`); codeLines = []; inCode = false; }
        else inCode = true;
        continue;
      }
      if (inCode) { codeLines.push(line); continue; }
      if (!line.trim()) { closeList(); continue; }
      const heading = line.match(/^(#{1,3})\s+(.+)$/);
      const bullet = line.match(/^\s*[-*+]\s+(.+)$/);
      const ordered = line.match(/^\s*\d+[.)]\s+(.+)$/);
      const quote = line.match(/^\s*&gt;\s?(.+)$/);
      if (heading) { closeList(); const level = heading[1].length; output.push(`<h${level}>${inline(heading[2])}</h${level}>`); }
      else if (/^\s*(---|___|\*\*\*)\s*$/.test(line)) { closeList(); output.push('<hr>'); }
      else if (bullet) { openList('ul'); output.push(`<li>${inline(bullet[1])}</li>`); }
      else if (ordered) { openList('ol'); output.push(`<li>${inline(ordered[1])}</li>`); }
      else if (quote) { closeList(); output.push(`<blockquote>${inline(quote[1])}</blockquote>`); }
      else { closeList(); output.push(`<p>${inline(line)}</p>`); }
    }
    closeList();
    if (inCode) output.push(`<pre><code>${codeLines.join('\n')}</code></pre>`);
    return output.join('\n') || '<p class="muted-preview">Ko‘rish uchun matn kiriting.</p>';
  }

  function renderPreview() { el.preview.innerHTML = markdownToHtml(el.content.value); }
  function togglePreview() {
    ensureSaved(); if (!activeNote()) return;
    isPreview = !isPreview; el.content.hidden = isPreview; el.preview.hidden = !isPreview;
    el.previewBtn.classList.toggle('is-on', isPreview);
    if (isPreview) renderPreview(); else el.content.focus();
  }

  function safeFilename(title, extension) {
    const clean = (title || 'localnote-qayd').trim().replace(/[\\/:*?"<>|\u0000-\u001f]/g, '-').replace(/\s+/g, '-').slice(0, 70) || 'localnote-qayd';
    return `${clean}.${extension}`;
  }

  function downloadBlob(content, mime, filename) {
    const blob = new Blob([content], { type: `${mime};charset=utf-8` });
    const url = URL.createObjectURL(blob); const link = document.createElement('a');
    link.href = url; link.download = filename; document.body.append(link); link.click(); link.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  function downloadNote(extension = 'txt') {
    ensureSaved(); const note = activeNote(); if (!note) return;
    const title = titleOf(note);
    const text = extension === 'md' ? `# ${title}\n\n${note.tags.length ? note.tags.map((tag) => `#${tag}`).join(' ') + '\n\n' : ''}${note.content}` : `${title}\n${'='.repeat(Math.min(title.length, 60))}\n\n${note.content}`;
    downloadBlob(text, 'text/plain', safeFilename(title, extension)); toast(`Qayd .${extension} formatida yuklab olindi.`);
  }

  function downloadBackup() {
    ensureSaved();
    const backup = { app: 'LocalNote', version: 2, exportedAt: new Date().toISOString(), notes: state.notes, folders: state.folders, settings: state.settings };
    downloadBlob(JSON.stringify(backup, null, 2), 'application/json', `localnote-backup-${new Date().toISOString().slice(0, 10)}.json`);
    toast('Zaxira nusxa tayyor.');
  }

  async function importBackup(file) {
    if (!file) return;
    try {
      const parsed = JSON.parse(await file.text());
      const incomingNotes = Array.isArray(parsed) ? parsed : parsed.notes;
      if (!Array.isArray(incomingNotes)) throw new Error('Noto‘g‘ri zaxira fayli.');
      const cleanNotes = incomingNotes.filter((item) => item && (typeof item.title === 'string' || typeof item.content === 'string')).map(normalizeNote);
      const incomingFolders = Array.isArray(parsed.folders)
        ? [...new Set(parsed.folders.filter((item) => typeof item === 'string' && item.trim()).map((item) => item.trim()))]
        : [];
      const incomingSettings = parsed.settings && typeof parsed.settings === 'object' ? parsed.settings : null;
      const ok = await askConfirm('Zaxira nusxani import qilish', `${cleanNotes.length} ta qayd import qilinadi. Mavjud qaydlar saqlanadi; bir xil ID bo‘lsa, zaxiradagi nusxa yangisini almashtiradi. Zaxirada mavjud bo‘lsa, ko‘rinish sozlamalari ham tiklanadi.`, 'Import qilish');
      if (!ok) return;
      const map = new Map(state.notes.map((note) => [note.id, note]));
      cleanNotes.forEach((note) => map.set(note.id, note));
      state.notes = [...map.values()];
      incomingFolders.forEach((folder) => { if (!state.folders.includes(folder) && state.folders.length < 50) state.folders.push(folder); });
      state.notes.forEach((note) => {
        if (note.folder && !state.folders.includes(note.folder)) {
          if (state.folders.length < 50) state.folders.push(note.folder);
          else note.folder = '';
        }
      });
      if (incomingSettings) {
        if (['dark', 'light'].includes(incomingSettings.theme)) setTheme(incomingSettings.theme);
        if (['updated', 'created', 'title', 'oldest'].includes(incomingSettings.sort)) state.settings.sort = incomingSettings.sort;
        el.sort.value = state.settings.sort;
      }
      persist(); renderAll(); toast(`${cleanNotes.length} ta qayd import qilindi.`);
    } catch (error) {
      console.error(error); toast('Faylni import qilib bo‘lmadi. JSON zaxira faylini tanlang.', 'error');
    } finally { el.importFile.value = ''; }
  }

  async function duplicateNote() {
    ensureSaved(); const note = activeNote(); if (!note) return;
    const copy = normalizeNote({ ...note, id: uid(), title: `${titleOf(note)} (nusxa)`, pinned: false, favorite: false, createdAt: Date.now(), updatedAt: Date.now(), deletedAt: null });
    state.notes.unshift(copy); activeNoteId = copy.id; persist(); renderAll(); toast('Qayd nusxalandi.');
  }

  async function copyNote() {
    ensureSaved(); const note = activeNote(); if (!note) return;
    const text = `${titleOf(note)}\n\n${note.content}`;
    try {
      if (navigator.clipboard && window.isSecureContext) await navigator.clipboard.writeText(text);
      else {
        const temporary = document.createElement('textarea'); temporary.value = text; temporary.style.position = 'fixed'; temporary.style.opacity = '0'; document.body.append(temporary); temporary.select();
        const copied = document.execCommand('copy'); temporary.remove(); if (!copied) throw new Error('Clipboard unavailable');
      }
      toast('Qayd matni nusxalandi.');
    } catch { toast('Nusxalash imkoni bo‘lmadi. Matnni qo‘lda belgilang.', 'error'); }
  }

  function askConfirm(title, message, acceptText = 'Tasdiqlash') {
    el.confirmTitle.textContent = title; el.confirmMessage.textContent = message; el.confirmAccept.textContent = acceptText;
    el.confirmModal.showModal();
    return new Promise((resolve) => { confirmResolver = resolve; });
  }

  function setTheme(theme) {
    state.settings.theme = theme; document.documentElement.dataset.theme = theme;
    el.themeSymbol.textContent = theme === 'dark' ? '☼' : '☾';
    el.themeLabel.textContent = theme === 'dark' ? 'Yorug‘ rejim' : 'Qorong‘i rejim';
    const meta = document.querySelector('meta[name="theme-color"]'); if (meta) meta.content = theme === 'dark' ? '#0b0e14' : '#f3f5f8';
  }

  function toggleTheme() { setTheme(state.settings.theme === 'dark' ? 'light' : 'dark'); persist(false); }
  function closeMobileSidebar() { el.sidebar.classList.remove('open'); }
  function revealEditorOnMobile() {
    if (!window.matchMedia('(max-width: 850px)').matches) return;
    window.setTimeout(() => document.querySelector('.main-panel').scrollIntoView({ behavior: 'smooth', block: 'start' }), 0);
  }


  function setView(view) { ensureSaved(); currentView = view; currentFolder = null; activeNoteId = null; renderAll(); closeMobileSidebar(); }

  function bindEvents() {
    el.newNote.addEventListener('click', createNote); el.emptyCreate.addEventListener('click', createNote);
    el.search.addEventListener('input', renderList);
    el.title.addEventListener('input', scheduleSave); el.content.addEventListener('input', scheduleSave); el.tags.addEventListener('input', scheduleSave);
    el.title.addEventListener('blur', ensureSaved); el.content.addEventListener('blur', ensureSaved); el.tags.addEventListener('blur', ensureSaved);
    el.navItems.forEach((button) => button.addEventListener('click', () => setView(button.dataset.view)));
    el.sort.value = state.settings.sort; el.sort.addEventListener('change', () => { state.settings.sort = el.sort.value; persist(false); renderList(); });
    el.pin.addEventListener('click', () => toggleProperty('pinned')); el.favorite.addEventListener('click', () => toggleProperty('favorite'));
    el.folderSelect.addEventListener('change', changeFolder); el.addFolder.addEventListener('click', addFolder); el.folderForm.addEventListener('submit', saveFolder);
    el.cancelFolder.addEventListener('click', () => el.folderModal.close());
    el.colorBtn.addEventListener('click', (event) => { event.stopPropagation(); el.colorPopover.hidden = !el.colorPopover.hidden; });
    el.colorOptions.addEventListener('click', (event) => { const button = event.target.closest('[data-color]'); if (button) changeColor(button.dataset.color); });
    document.addEventListener('click', (event) => { if (!el.colorPopover.contains(event.target) && !el.colorBtn.contains(event.target)) el.colorPopover.hidden = true; if (!el.moreMenu.contains(event.target) && !el.more.contains(event.target)) el.moreMenu.hidden = true; });
    el.previewBtn.addEventListener('click', togglePreview); el.print.addEventListener('click', () => { ensureSaved(); if (activeNote()) renderPreview(); window.print(); });
    el.download.addEventListener('click', () => downloadNote('txt')); el.downloadMd.addEventListener('click', () => { el.moreMenu.hidden = true; downloadNote('md'); });
    el.delete.addEventListener('click', moveToTrash); el.restore.addEventListener('click', () => restoreNote(activeNoteId));
    el.emptyTrash.addEventListener('click', emptyTrash);
    el.more.addEventListener('click', (event) => { event.stopPropagation(); el.moreMenu.hidden = !el.moreMenu.hidden; });
    el.duplicate.addEventListener('click', () => { el.moreMenu.hidden = true; duplicateNote(); }); el.copy.addEventListener('click', () => { el.moreMenu.hidden = true; copyNote(); });
    el.printMenu.addEventListener('click', () => { el.moreMenu.hidden = true; ensureSaved(); if (activeNote()) renderPreview(); window.print(); });
    el.exportBackup.addEventListener('click', downloadBackup); el.importBackup.addEventListener('click', () => el.importFile.click());
    el.importFile.addEventListener('change', () => importBackup(el.importFile.files?.[0])); el.theme.addEventListener('click', toggleTheme);
    el.confirmModal.addEventListener('close', () => { if (confirmResolver) { confirmResolver(el.confirmModal.returnValue === 'confirm'); confirmResolver = null; } });
    el.confirmAccept.addEventListener('click', () => { /* dialog form closes with value=confirm */ });
    el.openSidebar.addEventListener('click', () => el.sidebar.classList.add('open')); el.closeSidebar.addEventListener('click', closeMobileSidebar);
    el.mobileBack.addEventListener('click', () => { /* Notes remain visible above the editor on mobile. */ document.querySelector('.notes-panel').scrollIntoView({ behavior: 'smooth', block: 'start' }); });

    document.addEventListener('keydown', (event) => {
      const modifier = event.ctrlKey || event.metaKey;
      if (event.key === 'Escape') { el.colorPopover.hidden = true; el.moreMenu.hidden = true; closeMobileSidebar(); }
      if (!modifier) return;
      const key = event.key.toLowerCase();
      if (key === 's') { event.preventDefault(); ensureSaved(); toast('Qayd saqlandi.'); }
      if (key === 'n' || (key === 'enter' && modifier)) { event.preventDefault(); createNote(); }
      if (key === 'f') { event.preventDefault(); el.search.focus(); el.search.select(); }
      if (key === 'd' && activeNote()) { event.preventDefault(); duplicateNote(); }
    });
    window.addEventListener('beforeunload', () => { if (saveTimer) flushSave(); });
    window.addEventListener('pagehide', () => { if (saveTimer) flushSave(); });
    document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden' && saveTimer) flushSave(); });
    // Tab inserts indentation instead of moving focus away from the writing area.
    el.content.addEventListener('keydown', (event) => {
      if (event.key !== 'Tab' || event.ctrlKey || event.metaKey || event.altKey) return;
      event.preventDefault();
      const start = el.content.selectionStart; const end = el.content.selectionEnd;
      el.content.setRangeText('  ', start, end, 'end');
      scheduleSave();
    });
  }

  function initialize() {
    setTheme(state.settings.theme);
    if (!state.folders.length) state.folders = [...DEFAULT_FOLDERS];
    state.notes.forEach((note) => {
      if (note.folder && !state.folders.includes(note.folder)) {
        if (state.folders.length < 50) state.folders.push(note.folder);
        else note.folder = '';
      }
    });
    bindEvents();
    renderAll();
    renderTrashActions();
    if (state.notes.some((note) => note.folder === '')) {
      // Leave uncategorized notes in the general section; folder assignment is optional.
    }
  }

  // Keep the trash action label correct whenever the selected note or view changes.
  const originalRenderAll = renderAll;
  renderAll = function wrappedRenderAll() { originalRenderAll(); renderTrashActions(); };

  initialize();
})();
