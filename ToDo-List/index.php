<?php
ini_set('display_errors', '0');
ini_set('log_errors', '1');
error_reporting(E_ALL);
ini_set('session.use_strict_mode', '1');

$scriptDirectory = str_replace('\\', '/', dirname($_SERVER['SCRIPT_NAME'] ?? '/'));
$cookiePath = $scriptDirectory === '.' || $scriptDirectory === '/'
    ? '/'
    : rtrim($scriptDirectory, '/') . '/';
$isHttps = !empty($_SERVER['HTTPS'])
    && strtolower((string) $_SERVER['HTTPS']) !== 'off';

session_set_cookie_params([
    'lifetime' => 0,
    'path' => $cookiePath,
    'secure' => $isHttps,
    'httponly' => true,
    'samesite' => 'Lax',
]);
session_start();

if (!isset($_SESSION['tasks']) || !is_array($_SESSION['tasks'])) {
    $_SESSION['tasks'] = [];
}

if (!isset($_SESSION['csrf_token']) || !is_string($_SESSION['csrf_token'])) {
    $_SESSION['csrf_token'] = bin2hex(random_bytes(32));
}

$csrfToken = $_SESSION['csrf_token'];

function respond(array $tasks, int $status = 200): void
{
    http_response_code($status);
    header('Content-Type: application/json; charset=utf-8');
    echo json_encode(['tasks' => array_values($tasks)], JSON_UNESCAPED_UNICODE);
    exit;
}

function respond_error(string $message, int $status): void
{
    http_response_code($status);
    header('Content-Type: application/json; charset=utf-8');
    echo json_encode(['error' => $message], JSON_UNESCAPED_UNICODE);
    exit;
}

function validated_task_title(mixed $value): string
{
    if (!is_string($value)) {
        respond_error('Enter a task of 1 to 200 characters.', 422);
    }

    $title = trim($value);
    if (
        $title === ''
        || !mb_check_encoding($title, 'UTF-8')
        || mb_strlen($title, 'UTF-8') > 200
        || preg_match('/\A[\p{Z}\s]*\z/u', $title) === 1
        || preg_match('/[\x00-\x1F\x7F]/', $title) === 1
    ) {
        respond_error('Enter a task of 1 to 200 characters.', 422);
    }

    return $title;
}

function request_data(): array
{
    $data = json_decode(file_get_contents('php://input'), true);
    return is_array($data) ? $data : [];
}

if (isset($_GET['api'])) {
    if ($_SERVER['REQUEST_METHOD'] !== 'POST') {
        respond_error('Method not allowed.', 405);
    }

    $providedToken = $_SERVER['HTTP_X_CSRF_TOKEN'] ?? '';
    if (!is_string($providedToken) || !hash_equals($_SESSION['csrf_token'], $providedToken)) {
        respond_error('Invalid security token. Refresh the page and try again.', 403);
    }

    $data = request_data();
    $action = $data['action'] ?? '';

    if ($action === 'add') {
        $title = validated_task_title($data['title'] ?? null);

        $_SESSION['tasks'][] = [
            'id' => bin2hex(random_bytes(8)),
            'title' => $title,
            'completed' => false,
        ];
    } elseif ($action === 'toggle' || $action === 'delete' || $action === 'edit') {
        $id = $data['id'] ?? null;
        if (!is_string($id) || preg_match('/\A[a-f0-9]{16}\z/', $id) !== 1) {
            respond_error('Invalid task identifier.', 422);
        }

        $title = '';
        if ($action === 'edit') {
            $title = validated_task_title($data['title'] ?? null);
        } elseif ($action === 'toggle' && !is_bool($data['completed'] ?? null)) {
            respond_error('Invalid completion status.', 422);
        }

        $found = false;

        foreach ($_SESSION['tasks'] as $index => $task) {
            if ($task['id'] !== $id) {
                continue;
            }

            $found = true;
            if ($action === 'delete') {
                array_splice($_SESSION['tasks'], $index, 1);
            } elseif ($action === 'edit') {
                $_SESSION['tasks'][$index]['title'] = $title;
            } else {
                $_SESSION['tasks'][$index]['completed'] = (bool) ($data['completed'] ?? false);
            }
            break;
        }

        if (!$found) {
            respond_error('Task not found.', 404);
        }
    } else {
        respond_error('Invalid action.', 400);
    }

    respond($_SESSION['tasks']);
}

$tasks = $_SESSION['tasks'];
$completed_count = count(array_filter($tasks, static function ($task) {
    return $task['completed'];
}));
$total_count = count($tasks);
$progress = $total_count === 0 ? 0 : (int) round(($completed_count / $total_count) * 100);
?>
<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <meta name="theme-color" content="#f5f3fa">
    <meta name="csrf-token" content="<?= htmlspecialchars($csrfToken, ENT_QUOTES, 'UTF-8') ?>">
    <title>Daily Tasks — To-Do List</title>
    <link rel="stylesheet" href="assets/style.css">
</head>
<body>
    <main class="app-shell">
        <header class="page-header">
            <button class="theme-toggle" id="theme-toggle" type="button" aria-pressed="false">Dark mode</button>
            <p class="eyebrow">A little progress, every day</p>
            <h1>Daily Tasks</h1>
            <p class="subtitle">Make space for what matters.</p>
        </header>

        <section class="todo-card" aria-label="Your to-do list">
            <form class="task-form" id="task-form">
                <label class="sr-only" for="task-input">New task</label>
                <input id="task-input" name="title" type="text" maxlength="200"
                    placeholder="What needs to get done?" autocomplete="off" required>
                <button class="add-button" type="submit"><span aria-hidden="true">+</span> Add task</button>
            </form>

            <p class="form-message" id="form-message" role="status" aria-live="polite"></p>

            <section class="progress-section" aria-label="Task progress">
                <div class="progress-copy">
                    <span class="progress-title">Your progress</span>
                    <span class="progress-count" id="progress-count" aria-live="polite" aria-atomic="true"><?= $completed_count ?>/<?= $total_count ?> completed</span>
                </div>
                <div class="progress-track" id="progress-track" role="progressbar"
                    aria-label="Tasks completed" aria-valuemin="0" aria-valuemax="100"
                    aria-valuenow="<?= $progress ?>"
                    aria-valuetext="<?= $completed_count ?> of <?= $total_count ?> tasks completed">
                    <div class="progress-fill" id="progress-fill" style="width: <?= $progress ?>%"></div>
                </div>
            </section>

            <ul class="task-list" id="task-list">
                <?php foreach ($tasks as $task): ?>
                    <li class="task-item<?= $task['completed'] ? ' is-completed' : '' ?>" data-id="<?= htmlspecialchars($task['id'], ENT_QUOTES, 'UTF-8') ?>">
                        <label class="task-label">
                            <input class="task-checkbox" type="checkbox"<?= $task['completed'] ? ' checked' : '' ?>>
                            <span class="custom-check" aria-hidden="true"></span>
                            <span class="task-title"><?= htmlspecialchars($task['title'], ENT_QUOTES, 'UTF-8') ?></span>
                        </label>
                        <div class="task-actions">
                            <button class="edit-button" type="button" aria-label="Edit <?= htmlspecialchars($task['title'], ENT_QUOTES, 'UTF-8') ?>">
                                <span aria-hidden="true">&#9998;</span>
                            </button>
                            <button class="delete-button" type="button" aria-label="Delete <?= htmlspecialchars($task['title'], ENT_QUOTES, 'UTF-8') ?>">
                                <span aria-hidden="true">&times;</span>
                            </button>
                        </div>
                    </li>
                <?php endforeach; ?>
            </ul>
            <p class="empty-state" id="empty-state"<?= $total_count > 0 ? ' hidden' : '' ?>>
                <span class="empty-icon" aria-hidden="true">✦</span>
                <span>Your list is clear. Add a task to get started.</span>
            </p>
            <p class="api-error" id="api-error" role="alert" hidden></p>
        </section>

        <footer class="page-footer">
            <p class="footer-brand">Daily Tasks</p>
            <p class="footer-credit">Designed &amp; Developed by <span class="footer-author">Maria Mardoud</span></p>
            <p class="footer-copyright">© 2026 Daily Tasks. All Rights Reserved.</p>
            <p class="footer-tagline">Turning daily tasks into daily achievements.</p>
        </footer>
    </main>
    <div class="celebration" id="celebration" role="status" aria-live="polite" aria-atomic="true" hidden>
        <canvas id="celebration-canvas" aria-hidden="true"></canvas>
        <p class="celebration-message">Congratulations! All tasks completed!</p>
    </div>
    <script src="assets/app.js" defer></script>
</body>
</html>
