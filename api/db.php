<?php

declare(strict_types=1);

/**
 * Opens a SQLite PDO connection and ensures the auth schema exists.
 */
function createAuthPdo(string $dbPath): PDO
{
    if ($dbPath !== ':memory:') {
        $dir = dirname($dbPath);
        if (!is_dir($dir) && !mkdir($dir, 0755, true) && !is_dir($dir)) {
            throw new RuntimeException("Nie można utworzyć katalogu bazy danych: {$dir}");
        }
    }

    $pdo = new PDO('sqlite:' . $dbPath, null, null, [
        PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION,
        PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC,
        PDO::ATTR_EMULATE_PREPARES => false,
    ]);

    $pdo->exec('PRAGMA foreign_keys = ON;');
    $pdo->exec('PRAGMA busy_timeout = 5000;');
    if ($dbPath !== ':memory:') {
        $pdo->exec('PRAGMA journal_mode = WAL;');
    }

    $pdo->exec(
        "CREATE TABLE IF NOT EXISTS users (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            name TEXT NOT NULL,
            email TEXT NOT NULL UNIQUE,
            password_hash TEXT NOT NULL,
            role TEXT NOT NULL DEFAULT 'user',
            created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
        )"
    );

    $pdo->exec(
        'CREATE TABLE IF NOT EXISTS auth_tokens (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            user_id INTEGER NOT NULL,
            token_hash TEXT NOT NULL UNIQUE,
            expires_at TEXT NOT NULL,
            created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
            FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
        )'
    );

    $pdo->exec(
        'CREATE TABLE IF NOT EXISTS login_attempts (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            rate_key TEXT NOT NULL,
            attempted_at INTEGER NOT NULL
        )'
    );
    $pdo->exec('CREATE INDEX IF NOT EXISTS idx_login_attempts_key_time ON login_attempts (rate_key, attempted_at)');
    $pdo->exec('CREATE INDEX IF NOT EXISTS idx_auth_tokens_expires ON auth_tokens (expires_at)');

    $pdo->exec(
        "CREATE TABLE IF NOT EXISTS canvases (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            user_id INTEGER NOT NULL,
            title TEXT NOT NULL,
            elements_json TEXT NOT NULL DEFAULT '[]',
            files_json TEXT NOT NULL DEFAULT '{}',
            board_theme TEXT NOT NULL DEFAULT 'light',
            is_pinned INTEGER NOT NULL DEFAULT 0,
            updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
            created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
            FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
        )"
    );
    $pdo->exec('CREATE INDEX IF NOT EXISTS idx_canvases_user_updated ON canvases (user_id, updated_at)');

    // Safe migration for existing SQLite databases created before files_json or is_pinned
    $cols = $pdo->query('PRAGMA table_info(canvases)')->fetchAll();
    $colNames = array_column($cols, 'name');
    if (!in_array('files_json', $colNames, true)) {
        $pdo->exec("ALTER TABLE canvases ADD COLUMN files_json TEXT NOT NULL DEFAULT '{}'");
    }
    if (!in_array('is_pinned', $colNames, true)) {
        $pdo->exec('ALTER TABLE canvases ADD COLUMN is_pinned INTEGER NOT NULL DEFAULT 0');
    }
    $pdo->exec('CREATE INDEX IF NOT EXISTS idx_canvases_user_pinned_updated ON canvases (user_id, is_pinned, updated_at)');

    // Unified Excali Studio 3.0 Workspace tables (Projects, Notes, Databases, IDE, Keep, Canvases, Relations)
    $pdo->exec(
        "CREATE TABLE IF NOT EXISTS workspace_objects (
            id TEXT PRIMARY KEY,
            user_id INTEGER NOT NULL,
            project_id TEXT NULL,
            kind TEXT NOT NULL,
            title TEXT NOT NULL,
            description TEXT NOT NULL DEFAULT '',
            icon TEXT NOT NULL DEFAULT '',
            color TEXT NOT NULL DEFAULT '',
            tags_json TEXT NOT NULL DEFAULT '[]',
            data_json TEXT NOT NULL DEFAULT '{}',
            linked_canvas_id INTEGER NULL,
            is_pinned INTEGER NOT NULL DEFAULT 0,
            is_archived INTEGER NOT NULL DEFAULT 0,
            version INTEGER NOT NULL DEFAULT 1,
            updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
            created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
            FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
            FOREIGN KEY (linked_canvas_id) REFERENCES canvases(id) ON DELETE SET NULL
        )"
    );
    $pdo->exec('CREATE INDEX IF NOT EXISTS idx_wo_user_kind_updated ON workspace_objects (user_id, kind, is_pinned, updated_at)');
    $pdo->exec('CREATE INDEX IF NOT EXISTS idx_wo_user_project ON workspace_objects (user_id, project_id)');

    $pdo->exec(
        "CREATE TABLE IF NOT EXISTS workspace_object_versions (
            id TEXT PRIMARY KEY,
            object_id TEXT NOT NULL,
            user_id INTEGER NOT NULL,
            version INTEGER NOT NULL,
            title TEXT NOT NULL,
            summary TEXT NOT NULL DEFAULT '',
            data_json TEXT NOT NULL DEFAULT '{}',
            created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
            FOREIGN KEY (object_id) REFERENCES workspace_objects(id) ON DELETE CASCADE,
            FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
        )"
    );
    $pdo->exec('CREATE INDEX IF NOT EXISTS idx_wov_object_version ON workspace_object_versions (object_id, version DESC)');

    $pdo->exec(
        "CREATE TABLE IF NOT EXISTS workspace_relations (
            id TEXT PRIMARY KEY,
            user_id INTEGER NOT NULL,
            source_id TEXT NOT NULL,
            target_id TEXT NOT NULL,
            relation_type TEXT NOT NULL,
            metadata_json TEXT NOT NULL DEFAULT '{}',
            created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
            FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
        )"
    );
    $pdo->exec('CREATE INDEX IF NOT EXISTS idx_wr_user_source ON workspace_relations (user_id, source_id)');
    $pdo->exec('CREATE INDEX IF NOT EXISTS idx_wr_user_target ON workspace_relations (user_id, target_id)');

    return $pdo;
}
