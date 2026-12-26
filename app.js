const API_BASE = "http://127.0.0.1:8000";
const PAGE_SIZE = 8;

const state = { students: [], filtered: [], page: 1, sortBy: "name", order: "asc", editingId: null };
const $ = (id) => document.getElementById(id);

const rows = $("studentRows");
const modal = $("studentModal");
const form = $("studentForm");

async function api(path, options = {}) {
  const response = await fetch(`${API_BASE}${path}`, {
    ...options,
    headers: { "Content-Type": "application/json", ...(options.headers || {}) }
  });
  const raw = await response.text();
  let payload = {};
  try { payload = raw ? JSON.parse(raw) : {}; } catch { payload = { detail: raw || "Unexpected server response." }; }
  if (!response.ok) {
    const detail = payload.detail;
    const message = Array.isArray(detail)
      ? detail.map(item => `${item.loc?.slice(-1)[0] || "Field"}: ${item.msg}`).join(" • ")
      : (detail || `Request failed (${response.status})`);
    throw new Error(message);
  }
  return payload;
}

function initials(name = "") {
  return name.trim().split(/\s+/).slice(0, 2).map(part => part[0]?.toUpperCase() || "").join("");
}
function gradeClass(grade) {
  if (grade === "F") return "grade-f";
  if (grade === "B" || grade === "C") return "grade-b";
  return "";
}
function calculateGrade(marks) {
  if (marks >= 90) return "A+";
  if (marks >= 70) return "B";
  if (marks >= 60) return "C";
  return "F";
}
function toast(message, type = "success") {
  const node = document.createElement("div");
  node.className = `toast ${type === "error" ? "error" : ""}`;
  node.textContent = message;
  $("toastRegion").appendChild(node);
  setTimeout(() => node.remove(), 3600);
}
function setConnection(connected) {
  $("connectionText").textContent = connected ? "Connected to FastAPI" : "API unavailable";
  $("statusText").textContent = connected ? "System operational" : "Server offline";
  document.querySelector(".system-status i").style.background = connected ? "var(--green)" : "#ff7185";
  document.querySelector(".system-status i").style.boxShadow = connected ? "0 0 10px #55d6a5" : "0 0 10px #ff7185";
}

async function loadStudents() {
  rows.innerHTML = '<tr><td colspan="7" class="table-message">Loading student records...</td></tr>';
  try {
    const result = await api("/student");
    state.students = Array.isArray(result) ? result : Object.entries(result).map(([id, item]) => ({ id, ...item }));
    setConnection(true);
    updateStats();
    populateCourses();
    applyFilters();
  } catch (error) {
    setConnection(false);
    rows.innerHTML = `<tr><td colspan="7" class="table-message">Could not load students. ${escapeHtml(error.message)}<br><br>Check that FastAPI is running at ${API_BASE}.</td></tr>`;
    toast(error.message, "error");
  }
}
function updateStats() {
  const list = state.students;
  const average = list.length ? Math.round(list.reduce((sum, s) => sum + Number(s.marks || 0), 0) / list.length) : 0;
  $("totalStudents").textContent = list.length.toString().padStart(2, "0");
  $("averageMarks").textContent = `${average}`;
  $("totalCourses").textContent = new Set(list.map(s => s.course)).size.toString().padStart(2, "0");
  $("topPerformers").textContent = list.filter(s => Number(s.marks) >= 90).length.toString().padStart(2, "0");
  $("sideCount").textContent = list.length.toString().padStart(2, "0");
}
function populateCourses() {
  const select = $("courseFilter");
  const selected = select.value;
  const courses = [...new Set(state.students.map(s => s.course).filter(Boolean))].sort();
  select.innerHTML = '<option value="">All courses</option>' + courses.map(course => `<option value="${escapeHtml(course)}">${escapeHtml(course)}</option>`).join("");
  select.value = courses.includes(selected) ? selected : "";
}
function applyFilters() {
  const query = $("searchInput").value.trim().toLowerCase();
  const course = $("courseFilter").value.toLowerCase();
  state.filtered = state.students.filter(s => {
    const haystack = [s.id, s.name, s.email, s.course].join(" ").toLowerCase();
    return haystack.includes(query) && (!course || (s.course || "").toLowerCase() === course);
  });
  state.filtered.sort((a, b) => {
    const x = a[state.sortBy], y = b[state.sortBy];
    const compare = typeof x === "string" ? String(x).localeCompare(String(y)) : Number(x) - Number(y);
    return state.order === "asc" ? compare : -compare;
  });
  state.page = 1;
  renderRows();
}
function renderRows() {
  const total = state.filtered.length;
  const pages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  state.page = Math.min(state.page, pages);
  const start = (state.page - 1) * PAGE_SIZE;
  const visible = state.filtered.slice(start, start + PAGE_SIZE);
  $("resultCount").textContent = total;
  $("showingText").textContent = total ? `Showing ${start + 1}–${Math.min(start + PAGE_SIZE, total)} of ${total} students` : "No students found";
  $("pageText").textContent = `${state.page} / ${pages}`;
  $("prevPage").disabled = state.page <= 1;
  $("nextPage").disabled = state.page >= pages;

  if (!visible.length) {
    rows.innerHTML = '<tr><td colspan="7" class="table-message">No matching students. Try another search or add a student.</td></tr>';
    return;
  }
  rows.innerHTML = visible.map((s, index) => {
    const grade = s.grade || calculateGrade(Number(s.marks));
    return `<tr style="animation-delay:${index * 35}ms">
      <td><div class="student-cell"><div class="student-avatar">${escapeHtml(initials(s.name))}</div><div><div class="student-name">${escapeHtml(s.name)}</div><div class="student-email">${escapeHtml(s.email)}</div></div></div></td>
      <td><span class="id-code">${escapeHtml(s.id)}</span></td>
      <td><span class="course-chip">${escapeHtml(s.course)}</span></td>
      <td>${escapeHtml(s.age)}</td><td class="mark-cell">${escapeHtml(s.marks)} <span style="color:#66728e;font-weight:400">/ 500</span></td>
      <td><span class="grade ${gradeClass(grade)}">${escapeHtml(grade)}</span></td>
      <td><div class="row-actions"><button class="icon-btn" title="Edit student" data-edit="${escapeHtml(s.id)}">✎</button><button class="icon-btn delete" title="Delete student" data-delete="${escapeHtml(s.id)}">⌫</button></div></td>
    </tr>`;
  }).join("");
}
function escapeHtml(value) {
  return String(value ?? "").replace(/[&<>"']/g, char => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[char]));
}
function openModal(student = null) {
  state.editingId = student?.id || null;
  form.reset();
  $("formError").textContent = "";
  $("modalTitle").textContent = student ? "Update student" : "Add a student";
  $("modalEyebrow").textContent = student ? `EDIT RECORD · ${student.id}` : "NEW RECORD";
  $("saveStudentBtn").innerHTML = student ? 'Save changes <span>↗</span>' : 'Save student <span>↗</span>';
  $("idField").style.display = student ? "none" : "flex";
  $("studentId").disabled = !!student;
  if (student) {
    $("studentId").value = student.id;
    $("studentName").value = student.name;
    $("studentAge").value = student.age;
    $("studentCourse").value = student.course;
    $("studentMarks").value = student.marks;
    $("studentEmail").value = student.email;
  }
  modal.classList.add("open");
  modal.setAttribute("aria-hidden", "false");
  setTimeout(() => $(student ? "studentName" : "studentId").focus(), 100);
}
function closeModal() {
  modal.classList.remove("open");
  modal.setAttribute("aria-hidden", "true");
  state.editingId = null;
}
async function submitStudent(event) {
  event.preventDefault();
  const payload = {
    name: $("studentName").value.trim(),
    age: Number($("studentAge").value),
    course: $("studentCourse").value.trim(),
    marks: Number($("studentMarks").value),
    email: $("studentEmail").value.trim()
  };
  const isEditing = Boolean(state.editingId);
  if (!isEditing) payload.id = $("studentId").value.trim();
  $("saveStudentBtn").disabled = true;
  $("saveStudentBtn").textContent = isEditing ? "Updating..." : "Creating...";
  $("formError").textContent = "";
  try {
    const path = isEditing ? `/update/${encodeURIComponent(state.editingId)}` : "/create";
    const method = isEditing ? "PUT" : "POST";
    await api(path, { method, body: JSON.stringify(payload) });
    closeModal();
    toast(isEditing ? "Student updated successfully." : "Student created successfully.");
    await loadStudents();
  } catch (error) {
    $("formError").textContent = error.message;
    toast(error.message, "error");
  } finally {
    $("saveStudentBtn").disabled = false;
    $("saveStudentBtn").innerHTML = isEditing ? 'Save changes <span>↗</span>' : 'Save student <span>↗</span>';
  }
}
async function editStudent(id) {
  try {
    const student = await api(`/students/${encodeURIComponent(id)}`);
    openModal(student);
  } catch (error) { toast(error.message, "error"); }
}
async function deleteStudent(id) {
  const student = state.students.find(item => item.id === id);
  if (!confirm(`Delete ${student?.name || id} (${id})? This action cannot be undone.`)) return;
  try {
    await api(`/delete/${encodeURIComponent(id)}`, { method: "DELETE" });
    toast("Student deleted successfully.");
    await loadStudents();
  } catch (error) { toast(error.message, "error"); }
}

$("addStudentBtn").addEventListener("click", () => openModal());
$("closeModal").addEventListener("click", closeModal);
$("cancelModal").addEventListener("click", closeModal);
modal.addEventListener("click", event => { if (event.target === modal) closeModal(); });
document.addEventListener("keydown", event => { if (event.key === "Escape") closeModal(); });
form.addEventListener("submit", submitStudent);
$("refreshBtn").addEventListener("click", loadStudents);
$("searchInput").addEventListener("input", applyFilters);
$("courseFilter").addEventListener("change", applyFilters);
$("sortField").addEventListener("change", event => { state.sortBy = event.target.value; applyFilters(); });
$("sortOrder").addEventListener("click", () => {
  state.order = state.order === "asc" ? "dsc" : "asc";
  $("sortOrder").textContent = state.order === "asc" ? "↑" : "↓";
  applyFilters();
});
$("prevPage").addEventListener("click", () => { state.page--; renderRows(); });
$("nextPage").addEventListener("click", () => { state.page++; renderRows(); });
rows.addEventListener("click", event => {
  const editButton = event.target.closest("[data-edit]");
  const deleteButton = event.target.closest("[data-delete]");
  if (editButton) editStudent(editButton.dataset.edit);
  if (deleteButton) deleteStudent(deleteButton.dataset.delete);
});

loadStudents();
