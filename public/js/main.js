// TaskFlow frontend.
// Tasks and categories are loaded from and saved to the Node.js API.
// The backend stores the data in data/db.json.

const $ = (selector) => document.querySelector(selector);

const el = {
  title: $("#page-title"),
  welcome: $("#welcome-section"),
  dashboardStats: $("#dashboard-stats"),
  tasksSection: $("#tasks-section"),
  taskSectionTitle: $("#task-section-title"),
  taskSectionDescription: $("#task-section-description"),
  taskList: $("#task-list"),

  taskSearch: $("#task-search"),
  globalSearch: $("#global-search"),

  categoryFilter: $("#category-filter"),
  priorityFilter: $("#priority-filter"),
  statusFilter: $("#status-filter"),

  quickFilters: document.querySelectorAll("[data-task-filter]"),
  quickCountAll: $("#quick-count-all"),
  quickCountOverdue: $("#quick-count-overdue"),
  quickCountToday: $("#quick-count-today"),
  quickCountUpcoming: $("#quick-count-upcoming"),

  addTask: $("#add-task-btn"),
  dialog: $("#task-dialog"),
  form: $("#task-form"),
  dialogTitle: $("#task-dialog-title"),
  submit: $("#task-submit"),
  taskTitle: $("#task-title"),
  description: $("#task-description"),
  taskCategory: $("#task-category"),
  priority: $("#task-priority"),
  dueDate: $("#task-date"),
  dueTime: $("#task-time"),

  categoriesView: $("#categories-view"),
  statisticsView: $("#statistics-view"),

  categoryForm: $("#category-form"),
  newCategory: $("#new-category"),
  categoryList: $("#category-list"),
  categoryStats: $("#category-statistics"),

  total: $("#total-tasks"),
  pending: $("#pending-tasks"),
  completed: $("#completed-tasks"),
  overdue: $("#overdue-tasks"),
  completionRate: $("#completion-rate"),
  highPriority: $("#high-priority-count"),

  cancel: $("#cancel-task"),
  close: $("#close-dialog"),
  clearFilters: $("#clear-filters-btn")
};

// The quick-filter buttons share a row; hide that row on Today's Tasks.
const quickFilterContainer = el.quickFilters[0]?.parentElement || null;

const DEFAULT_CATEGORIES = ["Study", "Personal", "Work"];

let tasks = [];
let categories = [...DEFAULT_CATEGORIES];
let editingTaskId = null;
let currentView = "dashboard";
let activeQuickFilter = "all";

// Send a request to the backend and handle JSON responses/errors consistently.
async function apiRequest(endpoint, options = {}) {
  const response = await fetch(endpoint, {
    ...options,
    headers: {
      ...(options.body ? { "Content-Type": "application/json" } : {}),
      ...options.headers
    }
  });

  const contentType = response.headers.get("content-type") || "";
  const result = contentType.includes("application/json")
    ? await response.json()
    : await response.text();

  if (!response.ok) {
    const message =
      result && typeof result === "object" && result.error
        ? result.error
        : `Request failed (${response.status}).`;

    throw new Error(message);
  }

  return result;
}

function showError(error, action) {
  console.error(`TaskFlow could not ${action}:`, error);
  alert(error.message || `Something went wrong while trying to ${action}.`);
}

async function loadTasks() {
  const data = await apiRequest("/api/tasks");

  if (!Array.isArray(data)) {
    throw new Error("The server returned an invalid tasks list.");
  }

  tasks = data;
}

async function loadCategories() {
  const data = await apiRequest("/api/categories");

  if (!Array.isArray(data) || data.length === 0) {
    throw new Error("The server returned an invalid categories list.");
  }

  categories = data;
}

// Return today's date in local YYYY-MM-DD format.
function todayString() {
  const d = new Date();

  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

// Convert a stored 24-hour time such as "19:00" to "7:00 PM".
function formatTime(time) {
  if (!time) return "";

  const [hours, minutes] = time.split(":").map(Number);
  const period = hours >= 12 ? "PM" : "AM";
  const displayHours = hours % 12 || 12;

  return `${displayHours}:${String(minutes).padStart(2, "0")} ${period}`;
}

// Display the due date and time together.
function formatDueDate(task) {
  if (!task.dueDate) return "No due date";

  const time = formatTime(task.dueTime);

  return time ? `${task.dueDate} · ${time}` : task.dueDate;
}

// Convert a task's date and time into a local Date object.
function getTaskDeadline(task) {
  if (!task.dueDate || !task.dueTime) return null;

  const [year, month, day] = task.dueDate.split("-").map(Number);
  const [hours, minutes] = task.dueTime.split(":").map(Number);

  return new Date(year, month - 1, day, hours, minutes);
}

// Check whether a task's deadline has passed.
// Completed tasks are included only when the caller explicitly requests it.
function isTaskOverdue(task, includeCompleted = false) {
  if (task.completed && !includeCompleted) return false;

  const deadline = getTaskDeadline(task);

  if (!deadline || Number.isNaN(deadline.getTime())) {
    return false;
  }

  return deadline < new Date();
}

// Check whether a task has a future calendar date.
// Completed tasks are included only when the caller explicitly requests it.
function isTaskUpcoming(task, includeCompleted = false) {
  if ((task.completed && !includeCompleted) || !task.dueDate) return false;

  return task.dueDate > todayString();
}

// Create a local Date object from a YYYY-MM-DD date string.
function getLocalDate(dateString) {
  const [year, month, day] = dateString.split("-").map(Number);

  return new Date(year, month - 1, day);
}

// Format a date heading for grouped task sections.
function formatGroupDate(dateString, filterType) {
  const date = getLocalDate(dateString);
  const today = todayString();

  // Calculate tomorrow's date.
  const tomorrow = new Date();
  tomorrow.setDate(tomorrow.getDate() + 1);

  const tomorrowString =
    `${tomorrow.getFullYear()}-${String(tomorrow.getMonth() + 1).padStart(2, "0")}-${String(tomorrow.getDate()).padStart(2, "0")}`;

  // Calculate yesterday's date.
  const yesterday = new Date();
  yesterday.setDate(yesterday.getDate() - 1);

  const yesterdayString =
    `${yesterday.getFullYear()}-${String(yesterday.getMonth() + 1).padStart(2, "0")}-${String(yesterday.getDate()).padStart(2, "0")}`;

  // Display Today.
  if (dateString === today) {
    return `Today · ${date.toLocaleDateString(undefined, {
      month: "long",
      day: "numeric"
    })}`;
  }

  // Display Tomorrow in Upcoming.
  if (dateString === tomorrowString) {
    return `Tomorrow · ${date.toLocaleDateString(undefined, {
      month: "long",
      day: "numeric"
    })}`;
  }

  // Display Yesterday in Overdue.
  if (dateString === yesterdayString) {
    return `Yesterday · ${date.toLocaleDateString(undefined, {
      month: "long",
      day: "numeric"
    })}`;
  }

  // Display all other dates normally.
  return date.toLocaleDateString(undefined, {
    weekday: "long",
    month: "long",
    day: "numeric",
    year: "numeric"
  });
}

// Update the numbers displayed beside the quick filters.
function updateQuickFilterCounts() {
  const today = todayString();

  const allCount = tasks.length;

  const includeCompletedInQuickFilters = currentView === "completed";

  const overdueCount = tasks.filter(
    (task) => isTaskOverdue(task, includeCompletedInQuickFilters)
  ).length;

  const todayCount = tasks.filter(
    (task) => task.dueDate === today
  ).length;

  const upcomingCount = tasks.filter(
    (task) => isTaskUpcoming(task, includeCompletedInQuickFilters)
  ).length;

  el.quickCountAll.textContent = allCount;
  el.quickCountOverdue.textContent = overdueCount;
  el.quickCountToday.textContent = todayCount;
  el.quickCountUpcoming.textContent = upcomingCount;
}

// Highlight the selected quick filter.
function updateQuickFilterSelection() {
  el.quickFilters.forEach((button) => {
    const isActive = button.dataset.taskFilter === activeQuickFilter;

    button.classList.toggle("active", isActive);
    button.setAttribute("aria-pressed", String(isActive));
  });
}

// Apply the selected quick filter.
function setQuickFilter(filter) {
  activeQuickFilter = filter;

  updateQuickFilterSelection();
  renderTasks();
}

// Build category dropdown options.
function renderCategories() {
  const selectedTaskCategory = el.taskCategory.value;
  const selectedFilter = el.categoryFilter.value;

  el.taskCategory.replaceChildren();
  el.categoryFilter.replaceChildren();

  const all = document.createElement("option");
  all.value = "All";
  all.textContent = "All Categories";
  el.categoryFilter.append(all);

  categories.forEach((category) => {
    const option = document.createElement("option");
    option.value = category;
    option.textContent = category;
    el.taskCategory.append(option);

    const filterOption = document.createElement("option");
    filterOption.value = category;
    filterOption.textContent = category;
    el.categoryFilter.append(filterOption);
  });

  el.taskCategory.value = categories.includes(selectedTaskCategory)
    ? selectedTaskCategory
    : categories[0];

  el.categoryFilter.value = categories.includes(selectedFilter)
    ? selectedFilter
    : "All";
}

// Apply quick filters, page filters, and existing dropdown filters together.
function visibleTasks() {
  const search = el.taskSearch.value.trim().toLowerCase();
  const category = el.categoryFilter.value;
  const priority = el.priorityFilter.value;
  const status = el.statusFilter.value;
  const today = todayString();

  return tasks.filter((task) => {
    const searchMatch =
      (task.title || "").toLowerCase().includes(search) ||
      (task.description || "").toLowerCase().includes(search);

    const categoryMatch =
      category === "All" || task.category === category;

    const priorityMatch =
      priority === "All" || task.priority === priority;

    const statusMatch =
      status === "All" ||
      (status === "Completed" && task.completed) ||
      (status === "Pending" && !task.completed);

    // Today's Tasks always shows tasks due today.
    // On Completed, All Tasks shows completed tasks by default. Selecting
    // another quick filter displays all tasks matching that selected filter.
    const viewMatch =
      currentView === "today" ? task.dueDate === today :
      currentView === "completed" && activeQuickFilter === "all"
        ? task.completed
        : true;

    const quickFilterMatch =
      activeQuickFilter === "all" ? true :
      activeQuickFilter === "overdue"
        ? isTaskOverdue(task, currentView === "completed") :
      activeQuickFilter === "today" ? task.dueDate === today :
      activeQuickFilter === "upcoming"
        ? isTaskUpcoming(task, currentView === "completed") :
      true;

    return (
      searchMatch &&
      categoryMatch &&
      priorityMatch &&
      statusMatch &&
      viewMatch &&
      quickFilterMatch
    );
  });
}

// Create an individual task card.
function createTaskCard(task) {
  const card = document.createElement("article");
  card.className = "task-card";

  const info = document.createElement("div");
  info.className = "task-info";

  const titleRow = document.createElement("div");
  titleRow.className = "task-title-row";

  const title = document.createElement("h3");
  title.textContent = task.title;

  if (task.completed) {
    title.classList.add("completed-title");
  }

  // Show the current completion status beside every task title.
  const statusBadge = document.createElement("span");
  statusBadge.className = task.completed
    ? "task-status completed"
    : "task-status uncompleted";
  statusBadge.textContent = task.completed ? "Completed" : "Uncompleted";
  statusBadge.setAttribute("aria-label", `Task status: ${statusBadge.textContent}`);

  titleRow.append(title, statusBadge);

  const description = document.createElement("p");
  description.textContent =
    `${task.description || "No description"} · ${task.category || "Uncategorized"}`;

  info.append(titleRow, description);

  const meta = document.createElement("div");
  meta.className = "task-meta";

  if (isTaskOverdue(task, currentView === "completed")) {
    const overdueBadge = document.createElement("span");
    overdueBadge.className = "overdue-badge";
    overdueBadge.textContent = "⚠ OVERDUE";
    overdueBadge.setAttribute("aria-label", "This task is overdue");

    meta.append(overdueBadge);
  }

  const badge = document.createElement("span");
  badge.className = `priority ${(task.priority || "Medium").toLowerCase()}`;
  badge.textContent = task.priority || "Medium";

  const date = document.createElement("span");
  date.className = "task-date";
  date.textContent = formatDueDate(task);

  if (isTaskOverdue(task, currentView === "completed")) {
    date.classList.add("overdue-date");
  }

  const makeButton = (label, action) => {
    const button = document.createElement("button");

    button.type = "button";
    button.className = "task-action";
    button.textContent = label;
    button.addEventListener("click", action);

    return button;
  };

  meta.append(
    badge,
    date,
    makeButton("Edit", () => openEditDialog(task.id)),
    makeButton(task.completed ? "Undo" : "Complete", () => toggleTask(task.id)),
    makeButton("Delete", () => deleteTask(task.id))
  );

  card.append(info, meta);

  return card;
}

// Sort tasks by date and then by time.
function sortTasksByTime(a, b) {
  return (
    (a.dueDate || "").localeCompare(b.dueDate || "") ||
    (a.dueTime || "23:59").localeCompare(b.dueTime || "23:59")
  );
}

// Create a grouped section for one deadline date.
function createDateGroup(dateString, groupTasks, filterType) {
  const group = document.createElement("section");
  group.className = "task-date-group";

  const heading = document.createElement("div");
  heading.className = "task-date-heading";

  const headingTitle = document.createElement("h3");
  headingTitle.textContent = formatGroupDate(dateString, filterType);

  const taskCount = document.createElement("span");
  taskCount.className = "task-date-count";
  taskCount.textContent =
    `${groupTasks.length} ${groupTasks.length === 1 ? "task" : "tasks"}`;

  heading.append(headingTitle, taskCount);
  group.append(heading);

  const groupList = document.createElement("div");
  groupList.className = "task-date-group-list";

  groupTasks
    .sort(sortTasksByTime)
    .forEach((task) => {
      groupList.append(createTaskCard(task));
    });

  group.append(groupList);

  return group;
}

// Render tasks grouped by deadline date.
function renderGroupedTasks(list, filterType) {
  const groups = new Map();

  list.forEach((task) => {
    if (!groups.has(task.dueDate)) {
      groups.set(task.dueDate, []);
    }

    groups.get(task.dueDate).push(task);
  });

  let dates = [...groups.keys()];

  // Upcoming: nearest date first.
  // Overdue: most recently missed date first.
  dates.sort((a, b) => {
    return filterType === "overdue"
      ? b.localeCompare(a)
      : a.localeCompare(b);
  });

  dates.forEach((dateString) => {
    const group = createDateGroup(
      dateString,
      groups.get(dateString),
      filterType
    );

    el.taskList.append(group);
  });
}

// Render tasks on the page.
function renderTasks() {
  el.taskList.replaceChildren();

  const list = visibleTasks();

  if (!list.length) {
    const empty = document.createElement("p");
    empty.className = "empty-state";

    if (tasks.length === 0) {
      empty.textContent =
        "No tasks yet. Select “Add Task” to create your first task.";
    } else if (activeQuickFilter === "overdue") {
      empty.textContent = "Great! You have no overdue tasks.";
    } else if (activeQuickFilter === "upcoming") {
      empty.textContent = "You have no upcoming tasks.";
    } else {
      empty.textContent =
        "No tasks match your current search or filters.";
    }

    el.taskList.append(empty);
  } else if (
    activeQuickFilter === "overdue" ||
    activeQuickFilter === "upcoming"
  ) {
    renderGroupedTasks(list, activeQuickFilter);
  } else {
    [...list]
      .sort((a, b) => {
        // Dashboard, All Tasks, and Today's Tasks:
        // sort strictly by deadline, regardless of completion status.
        if (
          currentView === "dashboard" ||
          currentView === "all-tasks" ||
          currentView === "today"
        ) {
          return sortTasksByTime(a, b);
        }

        // Preserve the existing completion-first sorting on other pages.
        return (
          Number(a.completed) - Number(b.completed) ||
          sortTasksByTime(a, b)
        );
      })
      .forEach((task) => {
        el.taskList.append(createTaskCard(task));
      });
  }

  updateDashboardStats();
  updateQuickFilterCounts();
}

// Update dashboard statistics.
function updateDashboardStats() {
  const completedCount = tasks.filter(
    (task) => task.completed
  ).length;

  const overdueCount = tasks.filter(
    (task) => isTaskOverdue(task)
  ).length;

  el.total.textContent = tasks.length;
  el.pending.textContent = tasks.length - completedCount;
  el.completed.textContent = completedCount;
  el.overdue.textContent = overdueCount;
}

// Open the new task dialog.
function openNewDialog() {
  if (!categories.length) {
    alert("Add a category before creating a task.");
    return;
  }

  editingTaskId = null;

  el.form.reset();
  renderCategories();

  el.dialogTitle.textContent = "Add New Task";
  el.submit.textContent = "Save Task";

  el.dialog.showModal();
  el.taskTitle.focus();
}

// Open the edit task dialog.
function openEditDialog(id) {
  const task = tasks.find((item) => item.id === id);

  if (!task) return;

  editingTaskId = id;

  el.form.reset();
  renderCategories();

  el.taskTitle.value = task.title;
  el.description.value = task.description || "";
  el.taskCategory.value = categories.includes(task.category)
    ? task.category
    : categories[0];

  el.priority.value = task.priority || "Medium";
  el.dueDate.value = task.dueDate || "";
  el.dueTime.value = task.dueTime || "";

  el.dialogTitle.textContent = "Edit Task";
  el.submit.textContent = "Update Task";

  el.dialog.showModal();
  el.taskTitle.focus();
}

// Save a new task or update an existing task.
async function submitTask(event) {
  event.preventDefault();

  const data = {
    title: el.taskTitle.value.trim(),
    description: el.description.value.trim(),
    category: el.taskCategory.value,
    priority: el.priority.value,
    dueDate: el.dueDate.value,
    dueTime: el.dueTime.value
  };

  if (
    !data.title ||
    !data.dueDate ||
    !data.dueTime ||
    !data.category
  ) {
    alert("Please complete the task title, category, due date, and due time.");
    return;
  }

  el.submit.disabled = true;
  el.submit.textContent = "Please wait...";

  try {
    if (editingTaskId === null) {
      await apiRequest("/api/tasks", {
        method: "POST",
        body: JSON.stringify(data)
      });
    } else {
      const existingTask = tasks.find(
        (task) => task.id === editingTaskId
      );

      await apiRequest(
        `/api/tasks/${encodeURIComponent(editingTaskId)}`,
        {
          method: "PUT",
          body: JSON.stringify({
            ...data,
            completed: Boolean(existingTask?.completed)
          })
        }
      );
    }

    await refreshData();

    el.dialog.close();
    el.form.reset();
    editingTaskId = null;

  } catch (error) {
    showError(error, "save the task");

  } finally {
    el.submit.disabled = false;
    el.submit.textContent =
      editingTaskId === null ? "Save Task" : "Update Task";
  }
}

// Complete or undo a task.
async function toggleTask(id) {
  const task = tasks.find((item) => item.id === id);

  if (!task) return;

  try {
    await apiRequest(
      `/api/tasks/${encodeURIComponent(id)}`,
      {
        method: "PUT",
        body: JSON.stringify({
          title: task.title,
          description: task.description || "",
          category: task.category,
          priority: task.priority,
          dueDate: task.dueDate,
          dueTime: task.dueTime,
          completed: !task.completed
        })
      }
    );

    await refreshData();

  } catch (error) {
    showError(error, "update the task status");
  }
}

// Delete a task.
async function deleteTask(id) {
  if (!confirm("Are you sure you want to delete this task?")) {
    return;
  }

  try {
    await apiRequest(
      `/api/tasks/${encodeURIComponent(id)}`,
      { method: "DELETE" }
    );

    await refreshData();

  } catch (error) {
    showError(error, "delete the task");
  }
}

// Add a category.
async function addCategory(event) {
  event.preventDefault();

  const name = el.newCategory.value.trim();

  if (!name) return;

  try {
    await apiRequest("/api/categories", {
      method: "POST",
      body: JSON.stringify({ name })
    });

    await loadCategories();

    el.categoryForm.reset();

    renderCategories();
    renderCategoryList();
    renderStatistics();

  } catch (error) {
    showError(error, "add the category");
  }
}

// Delete a category.
async function deleteCategory(name) {
  if (tasks.some((task) => task.category === name)) {
    alert("This category is assigned to tasks. Reassign those tasks before deleting it.");
    return;
  }

  if (categories.length <= 1) {
    alert("Keep at least one category.");
    return;
  }

  if (!confirm(`Delete the "${name}" category?`)) {
    return;
  }

  try {
    await apiRequest(
      `/api/categories/${encodeURIComponent(name)}`,
      { method: "DELETE" }
    );

    await loadCategories();

    renderCategories();
    renderCategoryList();
    renderStatistics();

  } catch (error) {
    showError(error, "delete the category");
  }
}

// Render the category management page.
function renderCategoryList() {
  el.categoryList.replaceChildren();

  categories.forEach((category) => {
    const row = document.createElement("div");
    row.className = "category-row";

    const name = document.createElement("strong");
    name.textContent = category;

    const count = document.createElement("span");

    const numberOfTasks = tasks.filter(
      (task) => task.category === category
    ).length;

    count.textContent =
      `${numberOfTasks} ${numberOfTasks === 1 ? "task" : "tasks"}`;

    const button = document.createElement("button");
    button.type = "button";
    button.className = "task-action";
    button.textContent = "Delete";

    button.addEventListener("click", () => deleteCategory(category));

    const right = document.createElement("div");
    right.className = "task-meta";

    right.append(count, button);
    row.append(name, right);

    el.categoryList.append(row);
  });
}

// Render statistics.
function renderStatistics() {
  const completedCount = tasks.filter(
    (task) => task.completed
  ).length;

  el.completionRate.textContent =
    `${tasks.length ? Math.round((completedCount / tasks.length) * 100) : 0}%`;

  el.highPriority.textContent = tasks.filter(
    (task) => task.priority === "High" && !task.completed
  ).length;

  el.categoryStats.replaceChildren();

  categories.forEach((category) => {
    const row = document.createElement("p");
    row.className = "category-stat-row";

    const label = document.createElement("span");
    label.textContent = category;

    const count = document.createElement("strong");

    count.textContent = tasks.filter(
      (task) => task.category === category
    ).length;

    row.append(label, count);
    el.categoryStats.append(row);
  });
}

// Refresh category and statistics pages when necessary.
function refreshSecondaryViews() {
  if (currentView === "categories") {
    renderCategoryList();
  }

  if (currentView === "statistics") {
    renderStatistics();
  }
}

// Switch between main navigation pages.
function setView(view) {
  currentView = view;

  activeQuickFilter = "all";
  updateQuickFilterSelection();

  const titles = {
    dashboard: "Dashboard",
    "all-tasks": "All Tasks",
    today: "Today's Tasks",
    completed: "Completed Tasks",
    categories: "Categories",
    statistics: "Statistics"
  };

  el.title.textContent = titles[view] || "Dashboard";

  el.welcome.hidden = view !== "dashboard";
  el.dashboardStats.hidden = view !== "dashboard";

  el.tasksSection.hidden =
    !["dashboard", "all-tasks", "today", "completed"].includes(view);

  if (quickFilterContainer) {
    quickFilterContainer.hidden = view === "today";
  }

  el.categoriesView.hidden = view !== "categories";
  el.statisticsView.hidden = view !== "statistics";

  el.addTask.hidden =
    ["categories", "statistics"].includes(view);

  const copy = {
    dashboard: [
      "Recent Tasks",
      "Keep track of your latest work."
    ],

    "all-tasks": [
      "All Tasks",
      "Browse and manage all your tasks."
    ],

    today: [
      "Today's Tasks",
      "Tasks with a due date of today."
    ],

    completed: [
      "Completed Tasks",
      "Tasks you have finished."
    ]
  };

  if (copy[view]) {
    el.taskSectionTitle.textContent = copy[view][0];
    el.taskSectionDescription.textContent = copy[view][1];
  }

  document.querySelectorAll(".nav-link").forEach((link) => {
    link.classList.toggle("active", link.dataset.view === view);
  });

  renderTasks();
  refreshSecondaryViews();
}

// Clear all existing filters and return to All Tasks.
function clearFilters() {
  el.taskSearch.value = "";
  el.globalSearch.value = "";

  el.categoryFilter.value = "All";
  el.priorityFilter.value = "All";
  el.statusFilter.value = "All";

  setQuickFilter("all");
}

// Refresh data from the backend.
async function refreshData() {
  await Promise.all([
    loadTasks(),
    loadCategories()
  ]);

  renderCategories();
  renderTasks();
  refreshSecondaryViews();
}

// Initialize TaskFlow.
async function initializeTaskFlow() {
  try {
    await refreshData();
    setView("dashboard");

  } catch (error) {
    console.error("TaskFlow could not load data:", error);

    el.taskList.replaceChildren();

    const message = document.createElement("p");
    message.className = "empty-state";

    message.textContent =
      "Could not connect to the TaskFlow server. Make sure the Node.js server is running, then refresh the page.";

    el.taskList.append(message);

    alert(
      "TaskFlow could not load your data. Check that the server is running at http://localhost:3000 and refresh the page."
    );
  }
}

// Event listeners

el.addTask.addEventListener("click", openNewDialog);

el.form.addEventListener("submit", submitTask);

el.cancel.addEventListener("click", () => el.dialog.close());

el.close.addEventListener("click", () => el.dialog.close());

el.categoryForm.addEventListener("submit", addCategory);

el.clearFilters.addEventListener("click", clearFilters);

// Quick filter buttons
el.quickFilters.forEach((button) => {
  button.addEventListener("click", () => {
    if (currentView === "today") return;
    setQuickFilter(button.dataset.taskFilter);
  });
});

// Existing search and dropdown filters
[
  el.taskSearch,
  el.categoryFilter,
  el.priorityFilter,
  el.statusFilter
].forEach((control) => {
  control.addEventListener(
    control.tagName === "INPUT" ? "input" : "change",
    renderTasks
  );
});

// Global search
el.globalSearch.addEventListener("input", () => {
  el.taskSearch.value = el.globalSearch.value;

  if (!["dashboard", "all-tasks", "today", "completed"].includes(currentView)) {
    setView("all-tasks");
  } else {
    renderTasks();
  }
});

// Sidebar navigation
document.querySelectorAll("[data-view]").forEach((link) => {
  link.addEventListener("click", (event) => {
    event.preventDefault();
    setView(link.dataset.view);
  });
});

// Recheck deadlines and quick filter counts every 30 seconds.
setInterval(() => {
  renderTasks();
}, 30 * 1000);

// Load the current data from the backend when the page opens.
initializeTaskFlow();