/**
 * DoTick - Pure HTML/CSS/JS To-Do App
 * Data persisted in localStorage: tasks, categories, settings
 */

(function () {
  'use strict';

  const APP_NAME = 'DoTick';

  // ===== Constants =====
  const STORAGE_KEYS = {
    tasks: 'tasks',
    categories: 'categories',
    settings: 'settings',
  };

  const DEFAULT_CATEGORIES = [
    { id: 'cat-personal', name: 'Personal', color: '#4f8ef7' },
    { id: 'cat-work', name: 'Work', color: '#8b5cf6' },
    { id: 'cat-shopping', name: 'Shopping', color: '#f59e0b' },
    { id: 'cat-health', name: 'Health', color: '#10b981' },
    { id: 'cat-learning', name: 'Learning', color: '#ec4899' },
  ];

  const CATEGORY_COLORS = [
    '#4f8ef7', '#8b5cf6', '#f59e0b', '#10b981', '#ec4899',
    '#ef4444', '#06b6d4', '#6366f1', '#84cc16', '#f97316',
  ];

  const FILTER_TITLES = {
    all: 'All Tasks',
    today: 'Today',
    upcoming: 'Upcoming',
    todo: 'To Do',
    done: 'Done',
  };

  const EMPTY_MESSAGES = {
    all: 'Add your first task to get started.',
    today: 'Nothing scheduled for today. Enjoy your day!',
    upcoming: 'No upcoming tasks. Plan ahead when you are ready.',
    todo: 'You are all caught up! Add a new task anytime.',
    done: 'No completed tasks yet. Finish one to see it here.',
  };

  // ===== State =====
  let tasks = [];
  let categories = [];
  let settings = { soundEnabled: true, notificationsEnabled: true };
  let activeFilter = 'all';
  let activeCategoryId = null;
  let editingTaskId = null;
  let editingCategoryId = null;
  let pendingDeleteTaskId = null;
  let pendingDeleteCategoryId = null;
  let selectedCategoryColor = CATEGORY_COLORS[0];
  let selectedTaskId = null;
  let reminderIntervalId = null;

  // ===== DOM References =====
  const $ = (sel) => document.querySelector(sel);
  const $$ = (sel) => document.querySelectorAll(sel);

  const els = {
    sidebar: $('#sidebar'),
    sidebarOverlay: $('#sidebar-overlay'),
    menuBtn: $('#menu-btn'),
    pageTitle: $('#page-title'),
    taskList: $('#task-list'),
    emptyState: $('#empty-state'),
    emptyMessage: $('#empty-message'),
    taskModal: $('#task-modal'),
    taskForm: $('#task-form'),
    modalTitle: $('#modal-title'),
    categoryModal: $('#category-modal'),
    categoryForm: $('#category-form'),
    categoryModalTitle: $('#category-modal-title'),
    deleteModal: $('#delete-modal'),
    deleteCategoryModal: $('#delete-category-modal'),
    categoryList: $('#category-list'),
    colorPicker: $('#color-picker'),
    toastContainer: $('#toast-container'),
    soundToggle: $('#sound-toggle'),
    soundIcon: $('#sound-icon'),
    soundLabel: $('#sound-label'),
    notifToggle: $('#notif-toggle'),
    notifLabel: $('#notif-label'),
    quickAddInput: $('#quick-add-input'),
    detailContent: $('#detail-content'),
  };

  // ===== Utilities =====
  function generateId(prefix) {
    return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
  }

  function todayISO() {
    const d = new Date();
    return d.toISOString().slice(0, 10);
  }

  function parseDate(dateStr) {
    if (!dateStr) return null;
    const [y, m, d] = dateStr.split('-').map(Number);
    return new Date(y, m - 1, d);
  }

  function isSameDay(dateStr, refDate) {
    if (!dateStr) return false;
    const d = parseDate(dateStr);
    const r = refDate || new Date();
    return (
      d.getFullYear() === r.getFullYear() &&
      d.getMonth() === r.getMonth() &&
      d.getDate() === r.getDate()
    );
  }

  function isOverdue(task) {
    if (task.status === 'done' || !task.dueDate) return false;
    const due = parseDate(task.dueDate);
    const now = new Date();
    now.setHours(0, 0, 0, 0);
    return due < now;
  }

  function isToday(task) {
    return task.dueDate && isSameDay(task.dueDate);
  }

  function isUpcoming(task) {
    if (!task.dueDate || task.status === 'done') return false;
    const due = parseDate(task.dueDate);
    const now = new Date();
    now.setHours(0, 0, 0, 0);
    const tomorrow = new Date(now);
    tomorrow.setDate(tomorrow.getDate() + 1);
    return due >= tomorrow;
  }

  function formatDate(dateStr) {
    if (!dateStr) return '';
    const d = parseDate(dateStr);
    const today = new Date();
    const tomorrow = new Date(today);
    tomorrow.setDate(tomorrow.getDate() + 1);

    if (isSameDay(dateStr, today)) return 'Today';
    if (isSameDay(dateStr, tomorrow)) return 'Tomorrow';

    return d.toLocaleDateString(undefined, {
      month: 'short',
      day: 'numeric',
      year: d.getFullYear() !== today.getFullYear() ? 'numeric' : undefined,
    });
  }

  function formatTime(timeStr) {
    if (!timeStr) return '';
    const [h, m] = timeStr.split(':').map(Number);
    const d = new Date();
    d.setHours(h, m);
    return d.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });
  }

  function buildReminderISO(dateStr, timeStr) {
    if (!dateStr || !timeStr) return null;
    return `${dateStr}T${timeStr}`;
  }

  function getCategoryById(id) {
    return categories.find((c) => c.id === id) || categories[0];
  }

  function escapeHtml(str) {
    const div = document.createElement('div');
    div.textContent = str;
    return div.innerHTML;
  }

  /** Open a dialog centered on screen (moved to body for reliable positioning). */
  function openModal(dialog) {
    if (!dialog) return;
    if (dialog.parentElement !== document.body) {
      document.body.appendChild(dialog);
    }
    if (typeof dialog.showModal === 'function') {
      dialog.showModal();
    } else {
      dialog.setAttribute('open', '');
    }
  }

  function closeModal(dialog) {
    if (!dialog) return;
    if (typeof dialog.close === 'function') {
      dialog.close();
    } else {
      dialog.removeAttribute('open');
    }
  }

  // ===== localStorage =====
  function loadData() {
    try {
      const storedTasks = localStorage.getItem(STORAGE_KEYS.tasks);
      const storedCategories = localStorage.getItem(STORAGE_KEYS.categories);
      const storedSettings = localStorage.getItem(STORAGE_KEYS.settings);

      tasks = storedTasks ? JSON.parse(storedTasks) : [];
      categories = storedCategories ? JSON.parse(storedCategories) : [];
      settings = storedSettings
        ? { ...settings, ...JSON.parse(storedSettings) }
        : settings;

      if (categories.length === 0) {
        categories = [...DEFAULT_CATEGORIES];
        saveCategories();
      }
    } catch (e) {
      console.error('Failed to load data', e);
      tasks = [];
      categories = [...DEFAULT_CATEGORIES];
    }
  }

  function saveTasks() {
    localStorage.setItem(STORAGE_KEYS.tasks, JSON.stringify(tasks));
  }

  function saveCategories() {
    localStorage.setItem(STORAGE_KEYS.categories, JSON.stringify(categories));
  }

  function saveSettings() {
    localStorage.setItem(STORAGE_KEYS.settings, JSON.stringify(settings));
  }

  // ===== Tick Sound (Web Audio API) =====
  function playTick() {
    if (!settings.soundEnabled) return;
    try {
      const ctx = new (window.AudioContext || window.webkitAudioContext)();
      const oscillator = ctx.createOscillator();
      const gain = ctx.createGain();
      oscillator.connect(gain);
      gain.connect(ctx.destination);
      oscillator.type = 'sine';
      oscillator.frequency.setValueAtTime(880, ctx.currentTime);
      gain.gain.setValueAtTime(0.3, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.3);
      oscillator.start(ctx.currentTime);
      oscillator.stop(ctx.currentTime + 0.3);
    } catch (e) {
      console.warn('Audio playback failed', e);
    }
  }

  // ===== Notifications =====
  async function requestNotificationPermission() {
    if (!('Notification' in window)) return false;
    if (Notification.permission === 'granted') return true;
    if (Notification.permission === 'denied') return false;
    const result = await Notification.requestPermission();
    return result === 'granted';
  }

  function showBrowserNotification(title, body) {
    if (!settings.notificationsEnabled) return;
    if (!('Notification' in window) || Notification.permission !== 'granted') return;
    try {
      new Notification(title, {
        body,
        icon: 'data:image/svg+xml,<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><circle cx="12" cy="12" r="10" fill="%234f46e5"/><path d="M7 12l3 3 7-7" stroke="white" stroke-width="2" fill="none"/></svg>',
      });
    } catch (e) {
      console.warn('Notification failed', e);
    }
  }

  function showToast(message, type = 'info', duration = 5000) {
    const toast = document.createElement('div');
    toast.className = `toast ${type}`;
    toast.innerHTML = `<span>${escapeHtml(message)}</span>`;
    els.toastContainer.appendChild(toast);
    setTimeout(() => {
      toast.style.opacity = '0';
      toast.style.transform = 'translateY(8px)';
      toast.style.transition = '0.3s ease';
      setTimeout(() => toast.remove(), 300);
    }, duration);
  }

  function triggerReminder(task) {
    const msg = `Reminder: ${task.title}`;
    showBrowserNotification(`${APP_NAME} Reminder`, msg);
    showToast(msg, 'reminder', 8000);
    task.reminderTriggered = true;
    saveTasks();
  }

  function checkReminders() {
    const now = new Date();
    tasks.forEach((task) => {
      if (
        task.status === 'todo' &&
        task.reminderAt &&
        !task.reminderTriggered
      ) {
        const reminderTime = new Date(task.reminderAt);
        if (reminderTime <= now) {
          triggerReminder(task);
        }
      }
    });
  }

  function startReminderChecker() {
    if (reminderIntervalId) clearInterval(reminderIntervalId);
    checkReminders();
    reminderIntervalId = setInterval(checkReminders, 60 * 1000);
  }

  // ===== Filtering =====
  function getFilteredTasks() {
    let filtered = [...tasks];

    if (activeCategoryId) {
      filtered = filtered.filter((t) => t.categoryId === activeCategoryId);
    }

    switch (activeFilter) {
      case 'todo':
        filtered = filtered.filter((t) => t.status === 'todo');
        break;
      case 'done':
        filtered = filtered.filter((t) => t.status === 'done');
        break;
      case 'today':
        filtered = filtered.filter(
          (t) => t.status === 'todo' && (isToday(t) || isOverdue(t))
        );
        break;
      case 'upcoming':
        filtered = filtered.filter((t) => t.status === 'todo' && isUpcoming(t));
        break;
      default:
        break;
    }

    filtered.sort((a, b) => {
      if (a.status !== b.status) return a.status === 'todo' ? -1 : 1;
      if (a.dueDate && b.dueDate) return a.dueDate.localeCompare(b.dueDate);
      if (a.dueDate) return -1;
      if (b.dueDate) return 1;
      return new Date(b.createdAt) - new Date(a.createdAt);
    });

    return filtered;
  }

  function getCategoryTaskCount(categoryId) {
    return tasks.filter((t) => t.categoryId === categoryId).length;
  }

  function updateFilterCounts() {
    const all = tasks.length;
    const todo = tasks.filter((t) => t.status === 'todo').length;
    const done = tasks.filter((t) => t.status === 'done').length;
    const today = tasks.filter(
      (t) => t.status === 'todo' && (isToday(t) || isOverdue(t))
    ).length;
    const upcoming = tasks.filter((t) => t.status === 'todo' && isUpcoming(t)).length;

    $('#count-all').textContent = all;
    $('#count-todo').textContent = todo;
    $('#count-done').textContent = done;
    $('#count-today').textContent = today;
    $('#count-upcoming').textContent = upcoming;
  }

  // ===== Render =====
  function renderCategoryList() {
    const allItem = `
      <li class="category-item ${activeCategoryId === null ? 'active' : ''}" data-category-id="">
        <span class="category-dot" style="background: var(--text-muted)"></span>
        <span class="category-name">All Categories</span>
        <span class="category-count">${tasks.length}</span>
      </li>`;

    const items = categories
      .map((cat) => {
        const count = getCategoryTaskCount(cat.id);
        const isActive = activeCategoryId === cat.id;
        const canDelete = categories.length > 1;
        return `
          <li class="category-item ${isActive ? 'active' : ''}" data-category-id="${cat.id}">
            <span class="category-dot" style="background: ${cat.color}"></span>
            <span class="category-name">${escapeHtml(cat.name)}</span>
            <span class="category-count">${count}</span>
            <div class="category-actions">
              <button type="button" class="cat-action-btn cat-edit" data-id="${cat.id}" title="Rename">Edit</button>
              ${canDelete ? `<button type="button" class="cat-action-btn cat-delete" data-id="${cat.id}" title="Delete">Del</button>` : ''}
            </div>
          </li>`;
      })
      .join('');

    els.categoryList.innerHTML = allItem + items;
  }

  function renderTaskCard(task) {
    const cat = getCategoryById(task.categoryId);
    const overdue = isOverdue(task);
    const today = isToday(task);
    const done = task.status === 'done';

    let dueLabel = '';
    if (task.dueDate) {
      const label = formatDate(task.dueDate);
      const timePart = task.dueTime ? ` ${formatTime(task.dueTime)}` : '';
      const cls = overdue ? 'overdue' : today ? 'today' : '';
      dueLabel = `<span class="meta-item due ${cls}">${escapeHtml(label)}${timePart ? escapeHtml(timePart) : ''}</span>`;
    }

    const reminderLabel = task.reminderAt
      ? `<span class="meta-item reminder-icon" title="Reminder set">${escapeHtml(formatDate(task.reminderAt.slice(0, 10)))} ${escapeHtml(formatTime(task.reminderAt.slice(11, 16)))}</span>`
      : '';

    const classes = [
      'task-card',
      done ? 'done' : '',
      overdue ? 'overdue' : '',
      today && !overdue ? 'today-highlight' : '',
      task.id === selectedTaskId ? 'selected' : '',
    ]
      .filter(Boolean)
      .join(' ');

    return `
      <article class="${classes}" data-task-id="${task.id}" role="listitem">
        <div class="task-checkbox">
          <button type="button" class="checkbox ${done ? 'checked' : ''}" data-action="toggle" aria-label="${done ? 'Mark as to do' : 'Mark as done'}"></button>
        </div>
        <div class="task-body">
          <h4 class="task-title">${escapeHtml(task.title)}</h4>
          ${task.description ? `<p class="task-description">${escapeHtml(task.description)}</p>` : ''}
          <div class="task-meta">
            <span class="category-badge" style="background: ${cat.color}">${escapeHtml(cat.name)}</span>
            ${dueLabel}
            ${reminderLabel}
          </div>
        </div>
        <div class="task-actions">
          <button type="button" class="task-action-btn" data-action="edit" title="Edit">Edit</button>
          <button type="button" class="task-action-btn delete" data-action="delete" title="Delete">Delete</button>
        </div>
      </article>`;
  }

  function renderTasks() {
    const filtered = getFilteredTasks();
    updateFilterCounts();
    renderCategoryList();

    els.pageTitle.textContent = activeCategoryId
      ? `${FILTER_TITLES[activeFilter]} - ${getCategoryById(activeCategoryId).name}`
      : FILTER_TITLES[activeFilter];

    if (filtered.length === 0) {
      els.taskList.innerHTML = '';
      els.emptyState.hidden = false;
      els.emptyMessage.textContent = EMPTY_MESSAGES[activeFilter] || EMPTY_MESSAGES.all;
      if (selectedTaskId && !tasks.find((t) => t.id === selectedTaskId)) {
        selectedTaskId = null;
      }
    } else {
      els.emptyState.hidden = true;
      els.taskList.innerHTML = filtered.map(renderTaskCard).join('');
      if (!selectedTaskId || !filtered.find((t) => t.id === selectedTaskId)) {
        selectedTaskId = filtered[0].id;
      }
    }

    renderDetailPanel();
  }

  function selectTask(taskId) {
    selectedTaskId = taskId;
    renderTasks();
  }

  function formatDateTime(isoStr) {
    if (!isoStr) return '';
    const d = new Date(isoStr);
    return d.toLocaleString(undefined, {
      month: 'short',
      day: 'numeric',
      year: 'numeric',
      hour: 'numeric',
      minute: '2-digit',
    });
  }

  function getOverviewStats() {
    const todo = tasks.filter((t) => t.status === 'todo').length;
    const done = tasks.filter((t) => t.status === 'done').length;
    const todayCount = tasks.filter(
      (t) => t.status === 'todo' && (isToday(t) || isOverdue(t))
    ).length;
    const overdueCount = tasks.filter((t) => t.status === 'todo' && isOverdue(t)).length;
    const total = tasks.length;
    const pct = total ? Math.round((done / total) * 100) : 0;

    const upNext = tasks
      .filter((t) => t.status === 'todo' && t.dueDate)
      .sort((a, b) => {
        const da = `${a.dueDate} ${a.dueTime || '00:00'}`;
        const db = `${b.dueDate} ${b.dueTime || '00:00'}`;
        return da.localeCompare(db);
      })
      .slice(0, 5);

    return { todo, done, todayCount, overdueCount, total, pct, upNext };
  }

  function renderOverviewPanel() {
    const s = getOverviewStats();

    const upNextHtml =
      s.upNext.length > 0
        ? `<ul class="up-next-list">
            ${s.upNext
              .map((t) => {
                const dateLabel = formatDate(t.dueDate);
                const timePart = t.dueTime ? ` ${formatTime(t.dueTime)}` : '';
                return `<li>
                  <button type="button" class="up-next-item" data-select-task="${t.id}">
                    <span class="up-next-title">${escapeHtml(t.title)}</span>
                    <span class="up-next-date">${escapeHtml(dateLabel)}${escapeHtml(timePart)}</span>
                  </button>
                </li>`;
              })
              .join('')}
          </ul>`
        : '<p class="detail-empty-hint">No scheduled tasks yet. Add due dates to see them here.</p>';

    els.detailContent.innerHTML = `
      <div>
        <p class="detail-heading">Overview</p>
        <h3 class="detail-title" style="font-size:1.1rem;margin-top:0.25rem">Your productivity</h3>
      </div>
      <div class="stats-grid">
        <div class="stat-card accent">
          <div class="stat-value">${s.todo}</div>
          <div class="stat-label">To Do</div>
        </div>
        <div class="stat-card success">
          <div class="stat-value">${s.done}</div>
          <div class="stat-label">Done</div>
        </div>
        <div class="stat-card">
          <div class="stat-value">${s.todayCount}</div>
          <div class="stat-label">Due Today</div>
        </div>
        <div class="stat-card ${s.overdueCount ? 'warning' : ''}">
          <div class="stat-value">${s.overdueCount}</div>
          <div class="stat-label">Overdue</div>
        </div>
      </div>
      <div class="progress-section">
        <div class="progress-header">
          <span>Completion</span>
          <span>${s.pct}%</span>
        </div>
        <div class="progress-bar">
          <div class="progress-fill" style="width:${s.pct}%"></div>
        </div>
      </div>
      <div>
        <p class="detail-heading">Up next</p>
        ${upNextHtml}
      </div>
      <p class="detail-empty-hint">Select a task from the list to view full details here.</p>
    `;
  }

  function renderTaskDetailPanel(task) {
    const cat = getCategoryById(task.categoryId);
    const done = task.status === 'done';
    const overdue = isOverdue(task);

    let dueValue = 'Not set';
    let dueClass = 'muted';
    if (task.dueDate) {
      dueValue = formatDate(task.dueDate);
      if (task.dueTime) dueValue += ` at ${formatTime(task.dueTime)}`;
      if (overdue && !done) dueClass = 'overdue';
      else dueClass = '';
    }

    let reminderValue = 'Not set';
    let reminderClass = 'muted';
    if (task.reminderAt) {
      reminderValue = `${formatDate(task.reminderAt.slice(0, 10))} at ${formatTime(task.reminderAt.slice(11, 16))}`;
      reminderClass = task.reminderTriggered ? 'muted' : '';
      if (!task.reminderTriggered) reminderValue += ' (pending)';
    }

    els.detailContent.innerHTML = `
      <div>
        <p class="detail-heading">Task details</p>
        <span class="detail-status ${done ? 'done' : 'todo'}">${done ? 'Completed' : 'To Do'}</span>
      </div>
      <h3 class="detail-title">${escapeHtml(task.title)}</h3>
      ${task.description ? `<p class="detail-description">${escapeHtml(task.description)}</p>` : ''}
      <div class="detail-fields">
        <div class="detail-field">
          <span class="detail-field-label">Category</span>
          <span class="category-badge" style="background:${cat.color}">${escapeHtml(cat.name)}</span>
        </div>
        <div class="detail-field">
          <span class="detail-field-label">Due</span>
          <span class="detail-field-value ${dueClass}">${escapeHtml(dueValue)}</span>
        </div>
        <div class="detail-field">
          <span class="detail-field-label">Reminder</span>
          <span class="detail-field-value ${reminderClass}">${escapeHtml(reminderValue)}</span>
        </div>
        <div class="detail-field">
          <span class="detail-field-label">Created</span>
          <span class="detail-field-value">${escapeHtml(formatDateTime(task.createdAt))}</span>
        </div>
        ${
          task.completedAt
            ? `<div class="detail-field">
                <span class="detail-field-label">Completed</span>
                <span class="detail-field-value">${escapeHtml(formatDateTime(task.completedAt))}</span>
              </div>`
            : ''
        }
      </div>
      <div class="detail-actions">
        <button type="button" class="btn-primary" data-detail-action="toggle">
          ${done ? 'Mark as To Do' : 'Mark as Done'}
        </button>
        <button type="button" class="btn-secondary" data-detail-action="edit">Edit Task</button>
        <button type="button" class="btn-danger" data-detail-action="delete">Delete Task</button>
      </div>
    `;
  }

  function renderDetailPanel() {
    if (!els.detailContent) return;

    if (selectedTaskId) {
      const task = tasks.find((t) => t.id === selectedTaskId);
      if (task) {
        renderTaskDetailPanel(task);
        return;
      }
      selectedTaskId = null;
    }

    renderOverviewPanel();
  }

  function populateCategorySelect(selectedId) {
    const select = $('#task-category');
    select.innerHTML = categories
      .map(
        (c) =>
          `<option value="${c.id}" ${c.id === selectedId ? 'selected' : ''}>${escapeHtml(c.name)}</option>`
      )
      .join('');
  }

  function renderColorPicker() {
    els.colorPicker.innerHTML = CATEGORY_COLORS.map(
      (color) =>
        `<button type="button" class="color-swatch ${color === selectedCategoryColor ? 'selected' : ''}" data-color="${color}" style="background:${color}" aria-label="Color ${color}"></button>`
    ).join('');
  }

  function updateSoundToggleUI() {
    const on = settings.soundEnabled;
    els.soundToggle.setAttribute('aria-pressed', String(on));
    els.soundIcon.className = `toggle-icon ${on ? 'icon-volume' : 'icon-volume-muted'}`;
    els.soundLabel.textContent = on ? 'Sound on' : 'Sound off';
  }

  function updateNotifToggleUI() {
    const on = settings.notificationsEnabled;
    els.notifToggle.setAttribute('aria-pressed', String(on));
    els.notifLabel.textContent = on ? 'Notifications on' : 'Notifications off';
  }

  // ===== Task CRUD =====
  function openTaskModal(taskId = null) {
    editingTaskId = taskId;
    const isEdit = !!taskId;
    els.modalTitle.textContent = isEdit ? 'Edit Task' : 'Add Task';

    const task = isEdit ? tasks.find((t) => t.id === taskId) : null;

    $('#task-title').value = task?.title || '';
    $('#task-description').value = task?.description || '';
    $('#task-due-date').value = task?.dueDate || '';
    $('#task-due-time').value = task?.dueTime || '';

    if (task?.reminderAt) {
      $('#task-reminder-date').value = task.reminderAt.slice(0, 10);
      $('#task-reminder-time').value = task.reminderAt.slice(11, 16);
    } else {
      $('#task-reminder-date').value = '';
      $('#task-reminder-time').value = '';
    }

    populateCategorySelect(task?.categoryId || categories[0]?.id);
    openModal(els.taskModal);
    $('#task-title').focus();
  }

  function closeTaskModal() {
    closeModal(els.taskModal);
    editingTaskId = null;
    els.taskForm.reset();
  }

  function saveTaskFromForm(e) {
    e.preventDefault();

    const title = $('#task-title').value.trim();
    if (!title) return;

    const reminderDate = $('#task-reminder-date').value;
    const reminderTime = $('#task-reminder-time').value;
    const reminderAt =
      reminderDate && reminderTime
        ? buildReminderISO(reminderDate, reminderTime)
        : '';

    const payload = {
      title,
      description: $('#task-description').value.trim(),
      categoryId: $('#task-category').value,
      dueDate: $('#task-due-date').value || '',
      dueTime: $('#task-due-time').value || '',
      reminderAt,
      reminderTriggered: false,
    };

    const isNewTask = !editingTaskId;

    if (editingTaskId) {
      const task = tasks.find((t) => t.id === editingTaskId);
      if (task) {
        const reminderChanged = task.reminderAt !== payload.reminderAt;
        Object.assign(task, payload);
        if (reminderChanged) task.reminderTriggered = false;
      }
    } else {
      tasks.push({
        id: generateId('task'),
        ...payload,
        status: 'todo',
        createdAt: new Date().toISOString(),
        completedAt: null,
      });
    }

    saveTasks();
    closeTaskModal();
    if (isNewTask && tasks.length) {
      selectedTaskId = tasks[tasks.length - 1].id;
    }
    renderTasks();
  }

  function quickAddTask() {
    const title = els.quickAddInput.value.trim();
    if (!title) return;

    tasks.push({
      id: generateId('task'),
      title,
      description: '',
      categoryId: activeCategoryId || categories[0]?.id,
      dueDate: '',
      dueTime: '',
      reminderAt: '',
      reminderTriggered: false,
      status: 'todo',
      createdAt: new Date().toISOString(),
      completedAt: null,
    });

    els.quickAddInput.value = '';
    saveTasks();
    selectedTaskId = tasks[tasks.length - 1].id;
    renderTasks();
    showToast('Task added');
  }

  function toggleTaskDone(taskId) {
    const task = tasks.find((t) => t.id === taskId);
    if (!task) return;

    const card = document.querySelector(`[data-task-id="${taskId}"]`);
    const wasTodo = task.status === 'todo';

    if (wasTodo) {
      task.status = 'done';
      task.completedAt = new Date().toISOString();
      playTick();
    } else {
      task.status = 'todo';
      task.completedAt = null;
    }

    saveTasks();

    if (card && wasTodo) {
      card.classList.add('completing');
      setTimeout(() => renderTasks(), 350);
    } else {
      renderTasks();
    }
  }

  function confirmDeleteTask(taskId) {
    pendingDeleteTaskId = taskId;
    openModal(els.deleteModal);
  }

  function deleteTask(taskId) {
    if (selectedTaskId === taskId) selectedTaskId = null;

    const card = document.querySelector(`[data-task-id="${taskId}"]`);
    if (card) {
      card.classList.add('removing');
      setTimeout(() => {
        tasks = tasks.filter((t) => t.id !== taskId);
        saveTasks();
        renderTasks();
        showToast('Task deleted');
      }, 300);
    } else {
      tasks = tasks.filter((t) => t.id !== taskId);
      saveTasks();
      renderTasks();
    }
  }

  // ===== Category CRUD =====
  function openCategoryModal(categoryId = null) {
    editingCategoryId = categoryId;
    const isEdit = !!categoryId;
    els.categoryModalTitle.textContent = isEdit ? 'Rename Category' : 'Add Category';

    if (isEdit) {
      const cat = categories.find((c) => c.id === categoryId);
      $('#category-name').value = cat?.name || '';
      selectedCategoryColor = cat?.color || CATEGORY_COLORS[0];
    } else {
      $('#category-name').value = '';
      selectedCategoryColor = CATEGORY_COLORS[categories.length % CATEGORY_COLORS.length];
    }

    renderColorPicker();
    openModal(els.categoryModal);
    $('#category-name').focus();
  }

  function closeCategoryModal() {
    closeModal(els.categoryModal);
    editingCategoryId = null;
  }

  function saveCategoryFromForm(e) {
    e.preventDefault();
    const name = $('#category-name').value.trim();
    if (!name) return;

    if (editingCategoryId) {
      const cat = categories.find((c) => c.id === editingCategoryId);
      if (cat) {
        cat.name = name;
        cat.color = selectedCategoryColor;
      }
    } else {
      categories.push({
        id: generateId('cat'),
        name,
        color: selectedCategoryColor,
      });
    }

    const wasEdit = !!editingCategoryId;
    saveCategories();
    closeModal(els.categoryModal);
    editingCategoryId = null;
    renderTasks();
    showToast(wasEdit ? 'Category updated' : 'Category created');
  }

  function confirmDeleteCategory(categoryId) {
    pendingDeleteCategoryId = categoryId;
    const cat = categories.find((c) => c.id === categoryId);
    $('#delete-cat-message').textContent = cat
      ? `Are you sure you want to delete "${cat.name}"? Tasks in this category will be moved to Personal.`
      : 'Are you sure you want to delete this category?';
    openModal(els.deleteCategoryModal);
  }

  function deleteCategory(categoryId) {
    const fallback = categories.find((c) => c.id === 'cat-personal') || categories[0];
    tasks.forEach((t) => {
      if (t.categoryId === categoryId) t.categoryId = fallback.id;
    });
    categories = categories.filter((c) => c.id !== categoryId);
    if (activeCategoryId === categoryId) activeCategoryId = null;
    saveTasks();
    saveCategories();
    renderTasks();
    showToast('Category deleted');
  }

  // ===== Filter / Navigation =====
  function setFilter(filter) {
    activeFilter = filter;
    $$('.filter-btn').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.filter === filter);
    });
    closeSidebarMobile();
    renderTasks();
  }

  function setCategoryFilter(categoryId) {
    activeCategoryId = categoryId || null;
    closeSidebarMobile();
    renderTasks();
  }

  function closeSidebarMobile() {
    els.sidebar.classList.remove('open');
    els.sidebarOverlay.classList.remove('visible');
    els.sidebarOverlay.hidden = true;
  }

  function toggleSidebarMobile() {
    const open = els.sidebar.classList.toggle('open');
    els.sidebarOverlay.classList.toggle('visible', open);
    els.sidebarOverlay.hidden = !open;
  }

  // ===== Event Listeners =====
  function bindEvents() {
    // Filters
    $$('.filter-btn').forEach((btn) => {
      btn.addEventListener('click', () => setFilter(btn.dataset.filter));
    });

    // Add task
    $('#btn-add-task').addEventListener('click', () => openTaskModal());
    $('#empty-add-btn').addEventListener('click', () => openTaskModal());
    $('#quick-add-btn').addEventListener('click', quickAddTask);
    els.quickAddInput.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        quickAddTask();
      }
    });

    // Task modal
    els.taskForm.addEventListener('submit', saveTaskFromForm);
    $('#modal-close').addEventListener('click', closeTaskModal);
    $('#modal-cancel').addEventListener('click', closeTaskModal);

    // Task list delegation
    els.taskList.addEventListener('click', (e) => {
      const card = e.target.closest('[data-task-id]');
      if (!card) return;
      const taskId = card.dataset.taskId;
      const btn = e.target.closest('[data-action]');

      if (btn) {
        const action = btn.dataset.action;
        if (action === 'toggle') toggleTaskDone(taskId);
        else if (action === 'edit') openTaskModal(taskId);
        else if (action === 'delete') confirmDeleteTask(taskId);
        return;
      }

      selectTask(taskId);
    });

    // Detail panel actions
    els.detailContent.addEventListener('click', (e) => {
      const upNext = e.target.closest('[data-select-task]');
      if (upNext) {
        selectTask(upNext.dataset.selectTask);
        return;
      }

      const btn = e.target.closest('[data-detail-action]');
      if (!btn || !selectedTaskId) return;

      const action = btn.dataset.detailAction;
      if (action === 'toggle') toggleTaskDone(selectedTaskId);
      else if (action === 'edit') openTaskModal(selectedTaskId);
      else if (action === 'delete') confirmDeleteTask(selectedTaskId);
    });

    // Delete modal
    $('#delete-confirm').addEventListener('click', () => {
      if (pendingDeleteTaskId) deleteTask(pendingDeleteTaskId);
      pendingDeleteTaskId = null;
      closeModal(els.deleteModal);
    });
    $('#delete-cancel').addEventListener('click', () => closeModal(els.deleteModal));
    $('#delete-close').addEventListener('click', () => closeModal(els.deleteModal));

    // Categories
    $('#btn-add-category').addEventListener('click', () => openCategoryModal());
    els.categoryForm.addEventListener('submit', saveCategoryFromForm);
    $('#category-modal-close').addEventListener('click', closeCategoryModal);
    $('#category-cancel').addEventListener('click', closeCategoryModal);

    els.categoryList.addEventListener('click', (e) => {
      const editBtn = e.target.closest('.cat-edit');
      const deleteBtn = e.target.closest('.cat-delete');
      const item = e.target.closest('.category-item');

      if (editBtn) {
        e.stopPropagation();
        openCategoryModal(editBtn.dataset.id);
        return;
      }
      if (deleteBtn) {
        e.stopPropagation();
        confirmDeleteCategory(deleteBtn.dataset.id);
        return;
      }
      if (item) {
        setCategoryFilter(item.dataset.categoryId || null);
      }
    });

    els.colorPicker.addEventListener('click', (e) => {
      const swatch = e.target.closest('.color-swatch');
      if (!swatch) return;
      selectedCategoryColor = swatch.dataset.color;
      renderColorPicker();
    });

    $('#delete-cat-confirm').addEventListener('click', () => {
      if (pendingDeleteCategoryId) deleteCategory(pendingDeleteCategoryId);
      pendingDeleteCategoryId = null;
      closeModal(els.deleteCategoryModal);
    });
    $('#delete-cat-cancel').addEventListener('click', () => closeModal(els.deleteCategoryModal));
    $('#delete-cat-close').addEventListener('click', () => closeModal(els.deleteCategoryModal));

    // Sound toggle
    els.soundToggle.addEventListener('click', () => {
      settings.soundEnabled = !settings.soundEnabled;
      saveSettings();
      updateSoundToggleUI();
      if (settings.soundEnabled) playTick();
    });

    // Notification toggle
    els.notifToggle.addEventListener('click', async () => {
      if (!settings.notificationsEnabled) {
        const granted = await requestNotificationPermission();
        if (!granted) {
          showToast('Enable notifications in your browser settings.', 'reminder');
          return;
        }
      }
      settings.notificationsEnabled = !settings.notificationsEnabled;
      saveSettings();
      updateNotifToggleUI();
    });

    // Mobile menu
    els.menuBtn.addEventListener('click', toggleSidebarMobile);
    els.sidebarOverlay.addEventListener('click', closeSidebarMobile);

    // Keyboard: Escape closes modals (native dialog handles this)
    document.addEventListener('keydown', (e) => {
      if (e.key === 'n' && (e.metaKey || e.ctrlKey)) {
        e.preventDefault();
        openTaskModal();
      }
    });

    // Close modals on backdrop click
    [els.taskModal, els.categoryModal, els.deleteModal, els.deleteCategoryModal].forEach(
      (dialog) => {
        dialog.addEventListener('click', (e) => {
          if (e.target === dialog) closeModal(dialog);
        });
      }
    );
  }

  // ===== Init =====
  async function init() {
    loadData();
    bindEvents();
    renderColorPicker();
    updateSoundToggleUI();
    updateNotifToggleUI();
    renderTasks();
    renderDetailPanel();
    startReminderChecker();

    // Ask for notification permission on first use (nicely, after a short delay)
    if (settings.notificationsEnabled && 'Notification' in window) {
      if (Notification.permission === 'default') {
        setTimeout(async () => {
          const granted = await requestNotificationPermission();
          if (!granted) {
            showToast('You can enable reminders anytime via the bell toggle.', 'info', 6000);
          }
        }, 1500);
      }
    }
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
