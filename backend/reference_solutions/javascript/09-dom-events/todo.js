// Reference solution — Module 9: Todo App

export function itemsLeftLabel(count) {
  return `${count} ${count === 1 ? "item" : "items"} left`;
}

function load(storage, key) {
  try {
    const parsed = JSON.parse(storage.getItem(key) ?? "[]");
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function mountTodoApp(root, { storage = window.localStorage, key = "todos" } = {}) {
  let todos = load(storage, key);
  let nextId = todos.reduce((max, t) => Math.max(max, Number(t.id) || 0), 0) + 1;

  const form = document.createElement("form");
  form.className = "todo-form";
  const input = document.createElement("input");
  input.name = "title";
  input.placeholder = "What needs doing?";
  const add = document.createElement("button");
  add.type = "submit";
  add.textContent = "Add";
  form.append(input, add);

  const list = document.createElement("ul");
  list.className = "todo-list";
  const count = document.createElement("p");
  count.className = "todo-count";
  root.replaceChildren(form, list, count);

  const save = () => {
    try { storage.setItem(key, JSON.stringify(todos)); } catch { /* storage full or blocked */ }
  };

  const render = () => {
    list.replaceChildren(...todos.map((todo) => {
      const li = document.createElement("li");
      li.dataset.id = String(todo.id);
      li.classList.toggle("done", todo.done);
      const toggle = document.createElement("input");
      toggle.type = "checkbox";
      toggle.className = "toggle";
      toggle.checked = todo.done;
      const title = document.createElement("span");
      title.className = "title";
      title.textContent = todo.title;
      const del = document.createElement("button");
      del.className = "delete";
      del.type = "button";
      del.textContent = "Delete";
      li.append(toggle, title, del);
      return li;
    }));
    count.textContent = itemsLeftLabel(todos.filter((t) => !t.done).length);
  };

  const update = (next) => {
    todos = next;
    save();
    render();
  };

  form.addEventListener("submit", (event) => {
    event.preventDefault();
    const title = input.value.trim();
    input.value = "";
    if (!title) return;
    update([...todos, { id: nextId++, title, done: false }]);
  });

  list.addEventListener("click", (event) => {
    const li = event.target.closest("li");
    if (!li) return;
    const id = li.dataset.id;
    if (event.target.closest(".toggle")) {
      update(todos.map((t) => (String(t.id) === id ? { ...t, done: !t.done } : t)));
    } else if (event.target.closest(".delete")) {
      update(todos.filter((t) => String(t.id) !== id));
    }
  });

  render();
  return { getTodos: () => todos.map((t) => ({ ...t })) };
}
