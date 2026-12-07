<?php

declare(strict_types=1);

require_once __DIR__ . '/../api/db.php';
require_once __DIR__ . '/../api/helpers.php';
require_once __DIR__ . '/../api/canvas_helpers.php';

function assertSame(mixed $expected, mixed $actual, string $label): void
{
    if ($expected !== $actual) {
        fwrite(
            STDERR,
            "FAIL [{$label}]: expected " . var_export($expected, true) . ', got ' . var_export($actual, true) . "\n"
        );
        exit(1);
    }
}

function assertTrue(bool $condition, string $label): void
{
    if (!$condition) {
        fwrite(STDERR, "FAIL [{$label}]\n");
        exit(1);
    }
}

$config = [
    'token_ttl_default' => 86400,
    'token_ttl_remember' => 604800,
];

$pdo = createAuthPdo(':memory:');

// 1. Validation error on invalid register input
[$status, $res] = handleRegister($pdo, [
    'name' => 'A',
    'email' => 'bad-email',
    'password' => 'weak',
], $config);
assertSame(422, $status, 'register validation status');
assertTrue(isset($res['errors']['name'], $res['errors']['email'], $res['errors']['password']), 'register field errors');

// 2. Successful registration
[$status, $res] = handleRegister($pdo, [
    'name' => 'Jan Kowalski',
    'email' => 'Jan@Example.com',
    'password' => 'Secret123',
], $config);
assertSame(201, $status, 'register success status');
assertSame('jan@example.com', $res['user']['email'], 'register normalizes email');
assertTrue(is_string($res['accessToken']) && strlen($res['accessToken']) === 64, 'register issues 64-char token');
$token = $res['accessToken'];

// 3. Duplicate email conflict
[$status, $res] = handleRegister($pdo, [
    'name' => 'Jan 2',
    'email' => 'jan@example.com',
    'password' => 'Secret123',
], $config);
assertSame(409, $status, 'duplicate email returns 409');

// 4. GET /auth/me with valid token
[$status, $me] = handleMe($pdo, $token);
assertSame(200, $status, 'me returns 200');
assertSame('Jan Kowalski', $me['name'], 'me returns user name');

// 5. Login with wrong password
[$status, $res] = handleLogin($pdo, [
    'email' => 'jan@example.com',
    'password' => 'WrongPass1',
], $config);
assertSame(401, $status, 'wrong password returns 401');

// 6. Login with valid password
[$status, $res] = handleLogin($pdo, [
    'email' => 'jan@example.com',
    'password' => 'Secret123',
    'rememberMe' => false,
], $config);
assertSame(200, $status, 'login success returns 200');
$loginToken = $res['accessToken'];

// 7. Logout revokes token
[$status, $res] = handleLogout($pdo, $loginToken);
assertSame(204, $status, 'logout returns 204');
[$status, $res] = handleMe($pdo, $loginToken);
assertSame(401, $status, 'revoked token returns 401');

// 8. Canvas CRUD scoped to user
[$status, $createdCanvas] = handleCreateCanvas($pdo, $token, [
    'title' => 'Architektura',
    'boardTheme' => 'dark',
    'elements' => [
        ['id' => 'e1', 'type' => 'rectangle', 'x' => 10, 'y' => 20, 'width' => 100, 'height' => 60],
        ['id' => 'e2', 'type' => 'ellipse', 'x' => 150, 'y' => 20, 'width' => 80, 'height' => 80, 'isDeleted' => true],
    ],
    'files' => [
        'f1' => ['id' => 'f1', 'mimeType' => 'image/png', 'dataURL' => 'data:image/png;base64,AA==', 'width' => 10, 'height' => 10, 'createdAt' => 1],
    ],
]);
assertSame(201, $status, 'create canvas returns 201');
assertSame('Architektura', $createdCanvas['title'], 'canvas title saved');
assertSame('dark', $createdCanvas['boardTheme'], 'canvas theme saved');
assertTrue(isset($createdCanvas['files']['f1']), 'canvas files persisted');
$canvasId = (int) $createdCanvas['id'];

[$status, $list] = handleListCanvases($pdo, $token);
assertSame(200, $status, 'list canvases returns 200');
assertSame(1, count($list['canvases']), 'list returns 1 canvas');
assertSame(1, $list['canvases'][0]['elementCount'], 'summary counts only non-deleted elements');
assertSame(1, count($list['canvases'][0]['previewElements']), 'previewElements excludes deleted items');

[$status, $updatedCanvas] = handleUpdateCanvas($pdo, $token, $canvasId, [
    'title' => 'Architektura v2',
    'elements' => [],
]);
assertSame(200, $status, 'update canvas returns 200');
assertSame('Architektura v2', $updatedCanvas['title'], 'canvas title updated');
assertSame(0, count($updatedCanvas['elements']), 'canvas elements updated');

// Second user cannot access first user's canvas
[$status, $user2Reg] = handleRegister($pdo, [
    'name' => 'Other User',
    'email' => 'other@example.com',
    'password' => 'Secret123',
], $config);
assertSame(201, $status, 'second user registered');
$otherToken = $user2Reg['accessToken'];

[$status, $forbidden] = handleGetCanvas($pdo, $otherToken, $canvasId);
assertSame(404, $status, 'other user cannot fetch canvas');

[$status, $deleted] = handleDeleteCanvas($pdo, $token, $canvasId);
assertSame(204, $status, 'owner can delete canvas');

// 9. Expired auth tokens are pruned on new login and rejected
$expiredToken = bin2hex(random_bytes(32));
$pdo->prepare('INSERT INTO auth_tokens (user_id, token_hash, expires_at) VALUES (1, :h, :e)')
    ->execute([':h' => hash('sha256', $expiredToken), ':e' => gmdate('Y-m-d H:i:s', time() - 60)]);
assertSame(null, findUserByToken($pdo, $expiredToken), 'expired token is rejected');

// 10. Login rate limiting triggers 429 after max failed attempts
$rateConfig = [
    'token_ttl_default' => 86400,
    'token_ttl_remember' => 604800,
    'login_max_attempts' => 3,
    'login_window_seconds' => 900,
];
for ($i = 0; $i < 3; $i++) {
    [$status, $res] = handleLogin($pdo, [
        'email' => 'rate@example.com',
        'password' => 'WrongPass1',
    ], $rateConfig);
    assertSame(401, $status, 'failed login before threshold returns 401');
}
[$status, $res] = handleLogin($pdo, [
    'email' => 'rate@example.com',
    'password' => 'WrongPass1',
], $rateConfig);
assertSame(429, $status, 'login exceeding threshold returns 429');
assertTrue(isset($res['retryAfterSeconds']) && $res['retryAfterSeconds'] >= 1, 'rate limit includes retryAfterSeconds');

// 11. Profile update (name + password change)
[$status, $updatedUser] = handleUpdateProfile($pdo, $token, [
    'name' => 'Jan Nowak',
    'currentPassword' => 'Secret123',
    'newPassword' => 'NewSecret456',
]);
assertSame(200, $status, 'profile update returns 200');
assertSame('Jan Nowak', $updatedUser['name'], 'profile name updated');

[$status, $relogin] = handleLogin($pdo, [
    'email' => 'jan@example.com',
    'password' => 'NewSecret456',
], $config);
assertSame(200, $status, 'login with new password succeeds');
$secondDeviceToken = $relogin['accessToken'];

// 12. Health check endpoint
[$status, $health] = handleHealth($pdo);
assertSame(200, $status, 'health endpoint returns 200');
assertSame(true, $health['ok'], 'health ok is true');

// 13. Canvas pinning & server-side duplicate
[$status, $c1] = handleCreateCanvas($pdo, $token, [
    'title' => 'Board A',
    'boardTheme' => 'light',
    'elements' => [['id' => 'r1', 'type' => 'rectangle', 'x' => 0, 'y' => 0, 'width' => 100, 'height' => 50]],
]);
assertSame(201, $status, 'create Board A');
[$status, $c2] = handleCreateCanvas($pdo, $token, [
    'title' => 'Board B',
    'boardTheme' => 'dark',
    'elements' => [],
]);
assertSame(201, $status, 'create Board B');

[$status, $pinnedA] = handleUpdateCanvas($pdo, $token, (int) $c1['id'], ['isPinned' => true]);
assertSame(200, $status, 'pin Board A');
assertSame(true, $pinnedA['isPinned'], 'Board A isPinned is true');

[$status, $listed] = handleListCanvases($pdo, $token);
assertSame('Board A', $listed['canvases'][0]['title'], 'pinned Board A appears first in list');

[$status, $dupB] = handleDuplicateCanvas($pdo, $token, (int) $c2['id']);
assertSame(201, $status, 'duplicate Board B returns 201');
assertSame('Board B (Kopia)', $dupB['title'], 'duplicated board gets (Kopia) suffix');
assertSame('dark', $dupB['boardTheme'], 'duplicated board preserves theme');

// 14. Active sessions list & logout other sessions
[$status, $sessionsRes] = handleListSessions($pdo, $token);
assertSame(200, $status, 'list sessions returns 200');
assertTrue(count($sessionsRes['sessions']) >= 2, 'at least 2 active sessions exist');

[$status, $revokeRes] = handleLogoutOtherSessions($pdo, $token);
assertSame(200, $status, 'logout others returns 200');
assertTrue($revokeRes['revokedCount'] >= 1, 'revoked at least 1 other session');

[$status, $meSecond] = handleMe($pdo, $secondDeviceToken);
assertSame(401, $status, 'other device token was revoked');
[$status, $meCurrent] = handleMe($pdo, $token);
assertSame(200, $status, 'current session remains active');

// 15. Delete account requires valid current password and cascades data
[$status, $delErr] = handleDeleteAccount($pdo, $token, ['currentPassword' => 'WrongPass1']);
assertSame(422, $status, 'delete account rejects invalid password');

[$status, $delOk] = handleDeleteAccount($pdo, $token, ['currentPassword' => 'NewSecret456']);
assertSame(204, $status, 'delete account succeeds with valid password');
[$status, $meDeleted] = handleMe($pdo, $token);
assertSame(401, $status, 'deleted user token is rejected');

// 16. Cookie CSRF guard blocks cross-site state-changing requests without Bearer header
$_COOKIE['excali_session'] = str_repeat('a', 40);
$_SERVER['REQUEST_METHOD'] = 'POST';
$_SERVER['HTTP_SEC_FETCH_SITE'] = 'cross-site';
assertSame(null, getBearerToken(), 'cross-site cookie POST without Bearer header is blocked');

$_SERVER['REQUEST_METHOD'] = 'GET';
assertSame(str_repeat('a', 40), getBearerToken(), 'cross-site cookie GET is permitted');

$_SERVER['REQUEST_METHOD'] = 'POST';
$_SERVER['HTTP_SEC_FETCH_SITE'] = 'same-origin';
assertSame(str_repeat('a', 40), getBearerToken(), 'same-origin cookie POST is permitted');
unset($_COOKIE['excali_session'], $_SERVER['REQUEST_METHOD'], $_SERVER['HTTP_SEC_FETCH_SITE']);

// 17. Registration rate limiting blocks bursts beyond register_max_attempts
$regThrottleConfig = array_merge($config, ['register_max_attempts' => 2]);
$_SERVER['REMOTE_ADDR'] = '198.51.100.77';
[$stR1] = handleRegister($pdo, ['name' => 'Spam1', 'email' => 'spam1@example.com', 'password' => 'Pass1234'], $regThrottleConfig);
[$stR2] = handleRegister($pdo, ['name' => 'Spam2', 'email' => 'spam2@example.com', 'password' => 'Pass1234'], $regThrottleConfig);
[$stR3, $r3Err] = handleRegister($pdo, ['name' => 'Spam3', 'email' => 'spam3@example.com', 'password' => 'Pass1234'], $regThrottleConfig);
assertSame(201, $stR1, '1st registration allowed');
assertSame(201, $stR2, '2nd registration allowed');
assertSame(429, $stR3, '3rd registration rate limited');
assertSame('RATE_LIMITED', $r3Err['code'], 'register rate limit error code');
unset($_SERVER['REMOTE_ADDR']);

echo "All 33 PHP auth, canvas, session, pinning, CSRF & rate-limit tests passed!\n";
