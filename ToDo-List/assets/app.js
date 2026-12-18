const taskForm = document.querySelector("#task-form");
const taskInput = document.querySelector("#task-input");
const taskList = document.querySelector("#task-list");
const emptyState = document.querySelector("#empty-state");
const progressCount = document.querySelector("#progress-count");
const progressTrack = document.querySelector("#progress-track");
const progressFill = document.querySelector("#progress-fill");
const formMessage = document.querySelector("#form-message");
const apiError = document.querySelector("#api-error");
const themeToggle = document.querySelector("#theme-toggle");
const celebration = document.querySelector("#celebration");
const celebrationCanvas = document.querySelector("#celebration-canvas");
const csrfToken = document.querySelector('meta[name="csrf-token"]').content;

let celebrationFrame = null;
let celebrationTimeout = null;

function showError(message) {
    apiError.textContent = message;
    apiError.hidden = false;
}

function applyTheme(theme) {
    const isDark = theme === "dark";
    document.documentElement.dataset.theme = isDark ? "dark" : "light";
    themeToggle.textContent = isDark ? "Light mode" : "Dark mode";
    themeToggle.setAttribute("aria-label", `Switch to ${isDark ? "light" : "dark"} mode`);
    themeToggle.setAttribute("aria-pressed", String(isDark));
    document.querySelector('meta[name="theme-color"]').content = isDark ? "#24212e" : "#f5f3fa";
}

function hideCelebration() {
    if (celebrationFrame !== null) {
        cancelAnimationFrame(celebrationFrame);
        celebrationFrame = null;
    }
    if (celebrationTimeout !== null) {
        window.clearTimeout(celebrationTimeout);
        celebrationTimeout = null;
    }
    celebration.hidden = true;
}

function showCelebration() {
    hideCelebration();
    celebration.hidden = false;

    const context = celebrationCanvas.getContext("2d");
    const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (!context || reducedMotion) {
        celebrationTimeout = window.setTimeout(hideCelebration, 4500);
        return;
    }

    const width = window.innerWidth;
    const height = window.innerHeight;
    const pixelRatio = Math.min(window.devicePixelRatio || 1, 2);
    celebrationCanvas.width = width * pixelRatio;
    celebrationCanvas.height = height * pixelRatio;
    context.setTransform(pixelRatio, 0, 0, pixelRatio, 0, 0);

    const colors = ["#8d78c5", "#b9a8e8", "#e7a6bf", "#f0c879", "#8bc9b1", "#83aee0"];
    const particles = Array.from({ length: 120 }, () => ({
        x: Math.random() * width,
        y: Math.random() * height * 0.8,
        speedX: (Math.random() - 0.5) * 3.5,
        speedY: Math.random() * 2 + 1,
        size: Math.random() * 6 + 4,
        rotation: Math.random() * Math.PI,
        spin: (Math.random() - 0.5) * 0.12,
        color: colors[Math.floor(Math.random() * colors.length)],
    }));

    const startTime = performance.now();
    function animate(time) {
        const elapsed = time - startTime;
        context.clearRect(0, 0, width, height);

        particles.forEach((particle) => {
            particle.x += particle.speedX;
            particle.y += particle.speedY;
            particle.rotation += particle.spin;
            context.save();
            context.translate(particle.x, particle.y);
            context.rotate(particle.rotation);
            context.fillStyle = particle.color;
            context.fillRect(-particle.size / 2, -particle.size / 2, particle.size, particle.size * 0.65);
            context.restore();
        });

        if (elapsed < 3500) {
            celebrationFrame = requestAnimationFrame(animate);
        } else {
            celebrationFrame = null;
            context.clearRect(0, 0, width, height);
        }
    }

    celebrationFrame = requestAnimationFrame(animate);
    celebrationTimeout = window.setTimeout(hideCelebration, 4500);
}

function tasksAreAllCompleted() {
    const items = [...taskList.querySelectorAll(".task-item")];
    return items.length > 0 && items.every((item) => item.querySelector(".task-checkbox").checked);
}

let wasAllTasksCompleted = tasksAreAllCompleted();

function updateProgress() {
    const tasks = [...taskList.querySelectorAll(".task-item")];
    const completed = tasks.filter((task) => task.querySelector(".task-checkbox").checked).length;
    const total = tasks.length;
    const percentage = total === 0 ? 0 : Math.round((completed / total) * 100);
    const allCompleted = total > 0 && completed === total;

    progressCount.textContent = `${completed}/${total} completed`;
    progressTrack.setAttribute("aria-valuenow", String(percentage));
    progressTrack.setAttribute("aria-valuetext", `${completed} of ${total} tasks completed`);
    progressFill.style.width = `${percentage}%`;
    emptyState.hidden = total !== 0;

    if (allCompleted && !wasAllTasksCompleted) {
        showCelebration();
    } else if (!allCompleted && wasAllTasksCompleted) {
        hideCelebration();
    }
    wasAllTasksCompleted = allCompleted;
}

function createActionButton(className, label, icon) {
    const button = document.createElement("button");
    button.className = className;
    button.type = "button";
    button.setAttribute("aria-label", label);

    const iconElement = document.createElement("span");
    iconElement.textContent = icon;
    iconElement.setAttribute("aria-hidden", "true");
    button.append(iconElement);
    return button;
}

function renderTasks(tasks) {
    taskList.replaceChildren();

    tasks.forEach((task) => {
        const item = document.createElement("li");
        item.className = `task-item${task.completed ? " is-completed" : ""}`;
        item.dataset.id = task.id;

        const label = document.createElement("label");
        label.className = "task-label";

        const checkbox = document.createElement("input");
        checkbox.className = "task-checkbox";
        checkbox.type = "checkbox";
        checkbox.checked = task.completed;

        const checkmark = document.createElement("span");
        checkmark.className = "custom-check";
        checkmark.setAttribute("aria-hidden", "true");

        const title = document.createElement("span");
        title.className = "task-title";
        title.textContent = task.title;

        label.append(checkbox, checkmark, title);

        const actions = document.createElement("div");
        actions.className = "task-actions";
        actions.append(
            createActionButton("edit-button", `Edit ${task.title}`, "✎"),
            createActionButton("delete-button", `Delete ${task.title}`, "×"),
        );

        item.append(label, actions);
        taskList.append(item);
    });

    updateProgress();
}

async function sendAction(payload) {
    apiError.hidden = true;

    const response = await fetch("index.php?api=1", {
        method: "POST",
        headers: {
            "Content-Type": "application/json",
            "X-CSRF-Token": csrfToken,
        },
        body: JSON.stringify(payload),
    });
    const result = await response.json();

    if (!response.ok) {
        throw new Error(result.error || "Something went wrong. Please try again.");
    }

    renderTasks(result.tasks);
}

function beginEditing(item) {
    if (item.classList.contains("is-editing")) return;

    const label = item.querySelector(".task-label");
    const actions = item.querySelector(".task-actions");
    const input = document.createElement("input");
    input.className = "edit-input";
    input.type = "text";
    input.maxLength = 200;
    input.value = item.querySelector(".task-title").textContent;
    input.setAttribute("aria-label", "Edit task name");

    const form = document.createElement("form");
    form.className = "edit-form";
    form.append(input);

    const saveButton = document.createElement("button");
    saveButton.className = "save-button";
    saveButton.type = "submit";
    saveButton.textContent = "Save";

    const cancelButton = document.createElement("button");
    cancelButton.className = "cancel-button";
    cancelButton.type = "button";
    cancelButton.textContent = "Cancel";
    form.append(saveButton, cancelButton);

    label.hidden = true;
    actions.hidden = true;
    item.classList.add("is-editing");
    item.insertBefore(form, actions);
    input.focus();
    input.select();
}

function cancelEditing(form) {
    const item = form.closest(".task-item");
    item.querySelector(".task-label").hidden = false;
    item.querySelector(".task-actions").hidden = false;
    item.classList.remove("is-editing");
    form.remove();
}

taskForm.addEventListener("submit", async (event) => {
    event.preventDefault();
    const title = taskInput.value.trim();
    if (!title) {
        formMessage.textContent = "Please enter a task first.";
        taskInput.focus();
        return;
    }

    formMessage.textContent = "";
    try {
        await sendAction({ action: "add", title });
        taskInput.value = "";
        taskInput.focus();
    } catch (error) {
        showError(error.message);
    }
});

taskList.addEventListener("change", async (event) => {
    if (!event.target.matches(".task-checkbox")) return;

    const item = event.target.closest(".task-item");
    const checkbox = event.target;
    const completed = checkbox.checked;
    const previousCompleted = !completed;
    item.classList.toggle("is-completed", completed);
    updateProgress();
    try {
        await sendAction({
            action: "toggle",
            id: item.dataset.id,
            completed,
        });
    } catch (error) {
        checkbox.checked = previousCompleted;
        item.classList.toggle("is-completed", previousCompleted);
        updateProgress();
        showError(error.message);
    }
});

taskList.addEventListener("submit", async (event) => {
    const form = event.target.closest(".edit-form");
    if (!form) return;
    event.preventDefault();

    const input = form.querySelector(".edit-input");
    const title = input.value.trim();
    if (!title) {
        showError("Enter a task of 1 to 200 characters.");
        input.focus();
        return;
    }

    const item = form.closest(".task-item");
    if (title === item.querySelector(".task-title").textContent) {
        cancelEditing(form);
        return;
    }

    try {
        await sendAction({ action: "edit", id: item.dataset.id, title });
    } catch (error) {
        showError(error.message);
        input.focus();
    }
});

taskList.addEventListener("click", async (event) => {
    const cancelButton = event.target.closest(".cancel-button");
    if (cancelButton) {
        cancelEditing(cancelButton.closest(".edit-form"));
        return;
    }

    const editButton = event.target.closest(".edit-button");
    if (editButton) {
        beginEditing(editButton.closest(".task-item"));
        return;
    }

    const deleteButton = event.target.closest(".delete-button");
    if (!deleteButton) return;

    const item = deleteButton.closest(".task-item");
    try {
        await sendAction({ action: "delete", id: item.dataset.id });
    } catch (error) {
        showError(error.message);
    }
});

taskList.addEventListener("keydown", (event) => {
    if (event.key !== "Escape" || !event.target.matches(".edit-input")) return;
    cancelEditing(event.target.closest(".edit-form"));
});

themeToggle.addEventListener("click", () => {
    const theme = document.documentElement.dataset.theme === "dark" ? "light" : "dark";
    applyTheme(theme);
    try {
        window.localStorage.setItem("todo-list-theme", theme);
    } catch (error) {
        showError(`Theme changed, but could not be saved: ${error.message}`);
    }
});

try {
    applyTheme(window.localStorage.getItem("todo-list-theme") === "dark" ? "dark" : "light");
} catch (error) {
    applyTheme("light");
    showError(`Could not load the saved theme: ${error.message}`);
}

taskInput.addEventListener("input", () => {
    formMessage.textContent = "";
});
