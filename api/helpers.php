<?php

declare(strict_types=1);

/**
 * Sends a JSON HTTP response and terminates execution.
 */
function sendJson(int $status, mixed $payload = null): never
{
    http_response_code($status);
    header('Content-Type: application/json; charset=utf-8');

    if ($status === 204 || $payload === null) {
        exit;
    }

    echo json_encode($payload, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
    exit;
}

/**
 * Reads and decodes a JSON request body.
 *
 * @return array<string, mixed>
 */
function readJsonBody(int $maxBytes = 8388608): array
{
    $contentLength = (int) ($_SERVER['CONTENT_LENGTH'] ?? 0);
    if ($contentLength > $maxBytes) {
        sendJson(413, [
            'message' => 'Żądanie przekracza maksymalny dopuszczalny rozmiar (8 MB).',
            'code' => 'PAYLOAD_TOO_LARGE',
        ]);
    }

    $raw = file_get_contents('php://input', false, null, 0, $maxBytes + 1);
    if ($raw === false || trim($raw) === '') {
        return [];
    }

    if (strlen($raw) > $maxBytes) {
        sendJson(413, [
            'message' => 'Żądanie przekracza maksymalny dopuszczalny rozmiar (8 MB).',
            'code' => 'PAYLOAD_TOO_LARGE',
        ]);
    }

    $decoded = json_decode($raw, true, 64);
    if (!is_array($decoded)) {
        sendJson(400, [
            'message' => 'Nieprawidłowy format JSON w treści żądania.',
            'code' => 'INVALID_JSON',
        ]);
    }

    return $decoded;
}

/**
 * Extracts the Bearer token from the Authorization header or HttpOnly session cookie.
 */
function getBearerToken(): ?string
{
    $header = $_SERVER['HTTP_AUTHORIZATION'] ?? $_SERVER['REDIRECT_HTTP_AUTHORIZATION'] ?? '';

    if ($header === '' && function_exists('getallheaders')) {
        $headers = getallheaders();
        foreach ($headers as $key => $value) {
            if (strcasecmp((string) $key, 'Authorization') === 0) {
                $header = (string) $value;
                break;
            }
        }
    }

    if (preg_match('/^\s*Bearer\s+([A-Za-z0-9._-]+)\s*$/i', $header, $matches)) {
        return $matches[1];
    }

    $cookieToken = $_COOKIE['excali_session'] ?? '';
    if (is_string($cookieToken) && preg_match('/^[A-Za-z0-9._-]{32,128}$/', $cookieToken)) {
        $method = strtoupper((string) ($_SERVER['REQUEST_METHOD'] ?? 'GET'));
        $secFetchSite = strtolower((string) ($_SERVER['HTTP_SEC_FETCH_SITE'] ?? ''));
        if (!in_array($method, ['GET', 'HEAD', 'OPTIONS'], true) && $secFetchSite === 'cross-site') {
            return null;
        }
        return $cookieToken;
    }

    return null;
}

/**
 * Sets or clears an HttpOnly session cookie when running in an HTTP SAPI.
 */
function syncSessionCookie(?string $token, int $ttlSeconds = 604800): void
{
    if (PHP_SAPI === 'cli' || headers_sent()) {
        return;
    }

    $forwardedProto = strtolower((string) ($_SERVER['HTTP_X_FORWARDED_PROTO'] ?? ''));
    $isHttps =
        (!empty($_SERVER['HTTPS']) && $_SERVER['HTTPS'] !== 'off') ||
        $forwardedProto === 'https' ||
        ((int) ($_SERVER['SERVER_PORT'] ?? 80) === 443);

    if ($token === null || $token === '') {
        setcookie('excali_session', '', [
            'expires' => time() - 3600,
            'path' => '/',
            'httponly' => true,
            'secure' => $isHttps,
            'samesite' => 'Lax',
        ]);
        return;
    }

    setcookie('excali_session', $token, [
        'expires' => time() + max(60, $ttlSeconds),
        'path' => '/',
        'httponly' => true,
        'secure' => $isHttps,
        'samesite' => 'Lax',
    ]);
}

/**
 * Maps a database user row to a public User object (without password_hash).
 *
 * @param array<string, mixed> $row
 * @return array<string, string>
 */
function formatUser(array $row): array
{
    return [
        'id' => (string) $row['id'],
        'name' => (string) $row['name'],
        'email' => (string) $row['email'],
        'role' => (string) ($row['role'] ?? 'user'),
        'createdAt' => (string) ($row['created_at'] ?? ''),
    ];
}

/**
 * Creates a cryptographically random access token and stores its SHA-256 hash.
 */
function issueAuthToken(PDO $pdo, int $userId, int $ttlSeconds): string
{
    $nowUtc = gmdate('Y-m-d H:i:s');
    $cleanup = $pdo->prepare('DELETE FROM auth_tokens WHERE expires_at < :now');
    $cleanup->execute([':now' => $nowUtc]);

    $plainToken = bin2hex(random_bytes(32));
    $tokenHash = hash('sha256', $plainToken);
    $expiresAt = gmdate('Y-m-d H:i:s', time() + $ttlSeconds);

    $stmt = $pdo->prepare(
        'INSERT INTO auth_tokens (user_id, token_hash, expires_at) VALUES (:user_id, :token_hash, :expires_at)'
    );
    $stmt->execute([
        ':user_id' => $userId,
        ':token_hash' => $tokenHash,
        ':expires_at' => $expiresAt,
    ]);

    return $plainToken;
}

/**
 * Computes a rate-limit key for login attempts.
 */
function buildLoginRateKey(string $email): string
{
    $ip = (string) ($_SERVER['REMOTE_ADDR'] ?? 'cli');
    return hash('sha256', $ip . '|' . $email);
}

/**
 * Finds the user associated with a valid, non-expired Bearer token.
 *
 * @return array<string, mixed>|null
 */
function findUserByToken(PDO $pdo, string $plainToken): ?array
{
    $tokenHash = hash('sha256', $plainToken);
    $stmt = $pdo->prepare(
        'SELECT u.id, u.name, u.email, u.role, u.created_at, t.expires_at
         FROM auth_tokens t
         INNER JOIN users u ON u.id = t.user_id
         WHERE t.token_hash = :token_hash
         LIMIT 1'
    );
    $stmt->execute([':token_hash' => $tokenHash]);
    $row = $stmt->fetch();

    if (!$row) {
        return null;
    }

    if (strtotime((string) $row['expires_at'] . ' UTC') < time()) {
        $del = $pdo->prepare('DELETE FROM auth_tokens WHERE token_hash = :token_hash');
        $del->execute([':token_hash' => $tokenHash]);
        return null;
    }

    return $row;
}

/**
 * Handles POST /api/auth/register.
 *
 * @param array<string, mixed> $input
 * @param array<string, mixed> $config
 * @return array{0: int, 1: array<string, mixed>}
 */
function handleRegister(PDO $pdo, array $input, array $config): array
{
    $name = trim((string) ($input['name'] ?? ''));
    $email = mb_strtolower(trim((string) ($input['email'] ?? '')));
    $password = (string) ($input['password'] ?? '');

    $errors = [];

    if ($name === '') {
        $errors['name'] = 'Imię lub nazwa użytkownika jest wymagana.';
    } elseif (mb_strlen($name) < 2) {
        $errors['name'] = 'Nazwa musi mieć co najmniej 2 znaki.';
    } elseif (mb_strlen($name) > 60) {
        $errors['name'] = 'Nazwa może mieć maksymalnie 60 znaków.';
    }

    if ($email === '') {
        $errors['email'] = 'Adres e-mail jest wymagany.';
    } elseif (!filter_var($email, FILTER_VALIDATE_EMAIL)) {
        $errors['email'] = 'Podaj poprawny adres e-mail.';
    }

    if ($password === '') {
        $errors['password'] = 'Hasło jest wymagane.';
    } elseif (strlen($password) < 8) {
        $errors['password'] = 'Hasło musi mieć co najmniej 8 znaków.';
    } elseif (strlen($password) > 128) {
        $errors['password'] = 'Hasło może mieć maksymalnie 128 znaków.';
    } elseif (!preg_match('/[A-Z]/', $password) || !preg_match('/\d/', $password)) {
        $errors['password'] = 'Hasło musi zawierać co najmniej jedną wielką literę oraz jedną cyfrę.';
    }

    if ($errors !== []) {
        return [
            422,
            [
                'message' => 'Popraw błędy w formularzu rejestracji.',
                'code' => 'VALIDATION_ERROR',
                'errors' => $errors,
            ],
        ];
    }

    $regMaxAttempts = (int) ($config['register_max_attempts'] ?? 20);
    $regWindowSeconds = (int) ($config['login_window_seconds'] ?? 900);
    $regIp = (string) ($_SERVER['REMOTE_ADDR'] ?? 'cli');
    $regRateKey = hash('sha256', 'register|' . $regIp);
    $regWindowStart = time() - $regWindowSeconds;

    $pruneReg = $pdo->prepare('DELETE FROM login_attempts WHERE attempted_at < :cutoff');
    $pruneReg->execute([':cutoff' => $regWindowStart]);

    $countRegStmt = $pdo->prepare(
        'SELECT COUNT(*) AS cnt, MIN(attempted_at) AS oldest_at FROM login_attempts WHERE rate_key = :rate_key AND attempted_at >= :cutoff'
    );
    $countRegStmt->execute([':rate_key' => $regRateKey, ':cutoff' => $regWindowStart]);
    $regStats = $countRegStmt->fetch();
    if ((int) ($regStats['cnt'] ?? 0) >= $regMaxAttempts) {
        $oldestAt = (int) ($regStats['oldest_at'] ?? time());
        $retryAfter = max(1, ($oldestAt + $regWindowSeconds) - time());
        return [
            429,
            [
                'message' => 'Zbyt wiele prób rejestracji z tego adresu. Spróbuj ponownie za chwilę.',
                'code' => 'RATE_LIMITED',
                'retryAfterSeconds' => $retryAfter,
            ],
        ];
    }

    $regAttemptStmt = $pdo->prepare(
        'INSERT INTO login_attempts (rate_key, attempted_at) VALUES (:rate_key, :attempted_at)'
    );
    $regAttemptStmt->execute([':rate_key' => $regRateKey, ':attempted_at' => time()]);

    $existingStmt = $pdo->prepare('SELECT id FROM users WHERE email = :email LIMIT 1');
    $existingStmt->execute([':email' => $email]);
    if ($existingStmt->fetch()) {
        return [
            409,
            [
                'message' => 'Konto z tym adresem e-mail już istnieje.',
                'code' => 'EMAIL_EXISTS',
                'errors' => ['email' => 'Ten adres e-mail jest już zajęty.'],
            ],
        ];
    }

    $passwordHash = password_hash($password, PASSWORD_DEFAULT);
    $insertStmt = $pdo->prepare(
        'INSERT INTO users (name, email, password_hash) VALUES (:name, :email, :password_hash)'
    );
    $insertStmt->execute([
        ':name' => $name,
        ':email' => $email,
        ':password_hash' => $passwordHash,
    ]);

    $userId = (int) $pdo->lastInsertId();
    $userStmt = $pdo->prepare('SELECT id, name, email, role, created_at FROM users WHERE id = :id');
    $userStmt->execute([':id' => $userId]);
    $userRow = $userStmt->fetch();

    if (!$userRow) {
        return [500, ['message' => 'Nie udało się odczytać utworzonego użytkownika.']];
    }

    $ttl = (int) ($config['token_ttl_remember'] ?? 604800);
    $accessToken = issueAuthToken($pdo, $userId, $ttl);

    return [
        201,
        [
            'user' => formatUser($userRow),
            'accessToken' => $accessToken,
        ],
    ];
}

/**
 * Handles POST /api/auth/login.
 *
 * @param array<string, mixed> $input
 * @param array<string, mixed> $config
 * @return array{0: int, 1: array<string, mixed>}
 */
function handleLogin(PDO $pdo, array $input, array $config): array
{
    $email = mb_strtolower(trim((string) ($input['email'] ?? '')));
    $password = (string) ($input['password'] ?? '');
    $rememberMe = (bool) ($input['rememberMe'] ?? true);

    $errors = [];
    if ($email === '') {
        $errors['email'] = 'Adres e-mail jest wymagany.';
    } elseif (!filter_var($email, FILTER_VALIDATE_EMAIL)) {
        $errors['email'] = 'Podaj poprawny adres e-mail.';
    }

    if ($password === '') {
        $errors['password'] = 'Hasło jest wymagane.';
    }

    if ($errors !== []) {
        return [
            422,
            [
                'message' => 'Popraw dane logowania.',
                'code' => 'VALIDATION_ERROR',
                'errors' => $errors,
            ],
        ];
    }

    $maxAttempts = (int) ($config['login_max_attempts'] ?? 10);
    $windowSeconds = (int) ($config['login_window_seconds'] ?? 900);
    $rateKey = buildLoginRateKey($email);
    $windowStart = time() - $windowSeconds;

    $pruneAttempts = $pdo->prepare('DELETE FROM login_attempts WHERE attempted_at < :cutoff');
    $pruneAttempts->execute([':cutoff' => $windowStart]);

    $countStmt = $pdo->prepare(
        'SELECT COUNT(*) AS cnt, MIN(attempted_at) AS oldest_at FROM login_attempts WHERE rate_key = :rate_key AND attempted_at >= :cutoff'
    );
    $countStmt->execute([':rate_key' => $rateKey, ':cutoff' => $windowStart]);
    $attemptStats = $countStmt->fetch();
    if ((int) ($attemptStats['cnt'] ?? 0) >= $maxAttempts) {
        $oldestAt = (int) ($attemptStats['oldest_at'] ?? time());
        $retryAfter = max(1, ($oldestAt + $windowSeconds) - time());
        return [
            429,
            [
                'message' => 'Zbyt wiele nieudanych prób logowania. Odczekaj kilka minut i spróbuj ponownie.',
                'code' => 'RATE_LIMITED',
                'retryAfterSeconds' => $retryAfter,
            ],
        ];
    }

    $stmt = $pdo->prepare(
        'SELECT id, name, email, password_hash, role, created_at FROM users WHERE email = :email LIMIT 1'
    );
    $stmt->execute([':email' => $email]);
    $userRow = $stmt->fetch();

    if (!$userRow || !password_verify($password, (string) $userRow['password_hash'])) {
        $failStmt = $pdo->prepare(
            'INSERT INTO login_attempts (rate_key, attempted_at) VALUES (:rate_key, :attempted_at)'
        );
        $failStmt->execute([':rate_key' => $rateKey, ':attempted_at' => time()]);

        return [
            401,
            [
                'message' => 'Nieprawidłowy adres e-mail lub hasło.',
                'code' => 'INVALID_CREDENTIALS',
            ],
        ];
    }

    $clearStmt = $pdo->prepare('DELETE FROM login_attempts WHERE rate_key = :rate_key');
    $clearStmt->execute([':rate_key' => $rateKey]);

    $ttl = $rememberMe
        ? (int) ($config['token_ttl_remember'] ?? 604800)
        : (int) ($config['token_ttl_default'] ?? 86400);
    $accessToken = issueAuthToken($pdo, (int) $userRow['id'], $ttl);

    return [
        200,
        [
            'user' => formatUser($userRow),
            'accessToken' => $accessToken,
        ],
    ];
}

/**
 * Handles GET /api/auth/me.
 *
 * @return array{0: int, 1: array<string, mixed>}
 */
function handleMe(PDO $pdo, ?string $token): array
{
    if ($token === null || $token === '') {
        return [401, ['message' => 'Brak tokenu autoryzacyjnego.', 'code' => 'UNAUTHORIZED']];
    }

    $userRow = findUserByToken($pdo, $token);
    if (!$userRow) {
        return [401, ['message' => 'Sesja wygasła lub token jest nieprawidłowy.', 'code' => 'UNAUTHORIZED']];
    }

    return [200, formatUser($userRow)];
}

/**
 * Handles POST /api/auth/logout.
 *
 * @return array{0: int, 1: array<string, mixed>|null}
 */
function handleLogout(PDO $pdo, ?string $token): array
{
    if ($token !== null && $token !== '') {
        $tokenHash = hash('sha256', $token);
        $stmt = $pdo->prepare('DELETE FROM auth_tokens WHERE token_hash = :token_hash');
        $stmt->execute([':token_hash' => $tokenHash]);
    }

    return [204, null];
}

/**
 * Handles PUT /api/auth/profile.
 *
 * @param array<string, mixed> $input
 * @return array{0: int, 1: array<string, mixed>}
 */
function handleUpdateProfile(PDO $pdo, ?string $token, array $input): array
{
    if ($token === null || $token === '') {
        return [401, ['message' => 'Brak tokenu autoryzacyjnego.', 'code' => 'UNAUTHORIZED']];
    }

    $userRow = findUserByToken($pdo, $token);
    if (!$userRow) {
        return [401, ['message' => 'Sesja wygasła lub token jest nieprawidłowy.', 'code' => 'UNAUTHORIZED']];
    }

    $userId = (int) $userRow['id'];
    $errors = [];
    $nextName = (string) $userRow['name'];

    if (array_key_exists('name', $input)) {
        $candidate = trim((string) $input['name']);
        if ($candidate === '') {
            $errors['name'] = 'Imię lub nazwa użytkownika jest wymagana.';
        } elseif (mb_strlen($candidate) < 2) {
            $errors['name'] = 'Nazwa musi mieć co najmniej 2 znaki.';
        } elseif (mb_strlen($candidate) > 60) {
            $errors['name'] = 'Nazwa może mieć maksymalnie 60 znaków.';
        } else {
            $nextName = $candidate;
        }
    }

    $newPasswordHash = null;
    if (array_key_exists('newPassword', $input) && (string) $input['newPassword'] !== '') {
        $currentPassword = (string) ($input['currentPassword'] ?? '');
        $newPassword = (string) $input['newPassword'];

        $pwStmt = $pdo->prepare('SELECT password_hash FROM users WHERE id = :id LIMIT 1');
        $pwStmt->execute([':id' => $userId]);
        $pwRow = $pwStmt->fetch();

        if (!$pwRow || !password_verify($currentPassword, (string) $pwRow['password_hash'])) {
            $errors['currentPassword'] = 'Obecne hasło jest nieprawidłowe.';
        }

        if (strlen($newPassword) < 8) {
            $errors['newPassword'] = 'Nowe hasło musi mieć co najmniej 8 znaków.';
        } elseif (strlen($newPassword) > 128) {
            $errors['newPassword'] = 'Nowe hasło może mieć maksymalnie 128 znaków.';
        } elseif (!preg_match('/[A-Z]/', $newPassword) || !preg_match('/\d/', $newPassword)) {
            $errors['newPassword'] = 'Nowe hasło musi zawierać co najmniej jedną wielką literę oraz jedną cyfrę.';
        }

        if (!isset($errors['currentPassword']) && !isset($errors['newPassword'])) {
            $newPasswordHash = password_hash($newPassword, PASSWORD_DEFAULT);
        }
    }

    if ($errors !== []) {
        return [
            422,
            [
                'message' => 'Popraw błędy w ustawieniach konta.',
                'code' => 'VALIDATION_ERROR',
                'errors' => $errors,
            ],
        ];
    }

    if ($newPasswordHash !== null) {
        $upd = $pdo->prepare('UPDATE users SET name = :name, password_hash = :hash WHERE id = :id');
        $upd->execute([':name' => $nextName, ':hash' => $newPasswordHash, ':id' => $userId]);
    } else {
        $upd = $pdo->prepare('UPDATE users SET name = :name WHERE id = :id');
        $upd->execute([':name' => $nextName, ':id' => $userId]);
    }

    $fresh = $pdo->prepare('SELECT id, name, email, role, created_at FROM users WHERE id = :id LIMIT 1');
    $fresh->execute([':id' => $userId]);
    $updatedRow = $fresh->fetch();
    if (!$updatedRow) {
        return [500, ['message' => 'Nie udało się odczytać zaktualizowanego profilu.']];
    }

    return [200, formatUser($updatedRow)];
}

/**
 * Handles GET /api/health.
 *
 * @return array{0: int, 1: array<string, mixed>}
 */
function handleHealth(PDO $pdo): array
{
    $pdo->query('SELECT 1')->fetchColumn();
    return [
        200,
        [
            'ok' => true,
            'status' => 'ready',
            'db' => 'sqlite',
            'serverTime' => gmdate('c'),
        ],
    ];
}

/**
 * Handles GET /api/auth/sessions.
 *
 * @return array{0: int, 1: array<string, mixed>}
 */
function handleListSessions(PDO $pdo, ?string $token): array
{
    if ($token === null || $token === '') {
        return [401, ['message' => 'Brak tokenu autoryzacyjnego.', 'code' => 'UNAUTHORIZED']];
    }

    $userRow = findUserByToken($pdo, $token);
    if (!$userRow) {
        return [401, ['message' => 'Sesja wygasła lub token jest nieprawidłowy.', 'code' => 'UNAUTHORIZED']];
    }

    $currentHash = hash('sha256', $token);
    $nowUtc = gmdate('Y-m-d H:i:s');
    $cleanup = $pdo->prepare('DELETE FROM auth_tokens WHERE expires_at < :now');
    $cleanup->execute([':now' => $nowUtc]);

    $stmt = $pdo->prepare(
        'SELECT id, token_hash, expires_at, created_at
         FROM auth_tokens
         WHERE user_id = :user_id
         ORDER BY created_at DESC, id DESC'
    );
    $stmt->execute([':user_id' => (int) $userRow['id']]);
    $rows = $stmt->fetchAll();

    $sessions = array_map(static function (array $row) use ($currentHash): array {
        return [
            'id' => (string) $row['id'],
            'createdAt' => (string) $row['created_at'],
            'expiresAt' => (string) $row['expires_at'],
            'isCurrent' => hash_equals($currentHash, (string) $row['token_hash']),
        ];
    }, $rows);

    return [200, ['sessions' => $sessions]];
}

/**
 * Handles POST /api/auth/logout-others.
 *
 * @return array{0: int, 1: array<string, mixed>}
 */
function handleLogoutOtherSessions(PDO $pdo, ?string $token): array
{
    if ($token === null || $token === '') {
        return [401, ['message' => 'Brak tokenu autoryzacyjnego.', 'code' => 'UNAUTHORIZED']];
    }

    $userRow = findUserByToken($pdo, $token);
    if (!$userRow) {
        return [401, ['message' => 'Sesja wygasła lub token jest nieprawidłowy.', 'code' => 'UNAUTHORIZED']];
    }

    $currentHash = hash('sha256', $token);
    $stmt = $pdo->prepare(
        'DELETE FROM auth_tokens WHERE user_id = :user_id AND token_hash != :current_hash'
    );
    $stmt->execute([
        ':user_id' => (int) $userRow['id'],
        ':current_hash' => $currentHash,
    ]);

    return [200, ['revokedCount' => $stmt->rowCount()]];
}

/**
 * Handles DELETE /api/auth/account.
 *
 * @param array<string, mixed> $input
 * @return array{0: int, 1: array<string, mixed>|null}
 */
function handleDeleteAccount(PDO $pdo, ?string $token, array $input): array
{
    if ($token === null || $token === '') {
        return [401, ['message' => 'Brak tokenu autoryzacyjnego.', 'code' => 'UNAUTHORIZED']];
    }

    $userRow = findUserByToken($pdo, $token);
    if (!$userRow) {
        return [401, ['message' => 'Sesja wygasła lub token jest nieprawidłowy.', 'code' => 'UNAUTHORIZED']];
    }

    $currentPassword = (string) ($input['currentPassword'] ?? '');
    $pwStmt = $pdo->prepare('SELECT password_hash FROM users WHERE id = :id LIMIT 1');
    $pwStmt->execute([':id' => (int) $userRow['id']]);
    $pwRow = $pwStmt->fetch();

    if (!$pwRow || $currentPassword === '' || !password_verify($currentPassword, (string) $pwRow['password_hash'])) {
        return [
            422,
            [
                'message' => 'Podaj poprawne obecne hasło, aby usunąć konto.',
                'code' => 'VALIDATION_ERROR',
                'errors' => ['currentPassword' => 'Obecne hasło jest nieprawidłowe.'],
            ],
        ];
    }

    $del = $pdo->prepare('DELETE FROM users WHERE id = :id');
    $del->execute([':id' => (int) $userRow['id']]);

    return [204, null];
}
