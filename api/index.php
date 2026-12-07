<?php

declare(strict_types=1);

$config = require __DIR__ . '/config.php';
require_once __DIR__ . '/db.php';
require_once __DIR__ . '/helpers.php';
require_once __DIR__ . '/canvas_helpers.php';
require_once __DIR__ . '/workspace_helpers.php';

$corsOrigin = (string) ($config['cors_origin'] ?? '*');
$maxBodyBytes = (int) ($config['max_body_bytes'] ?? 8388608);
header("Access-Control-Allow-Origin: {$corsOrigin}");
header('Access-Control-Allow-Headers: Content-Type, Authorization, Accept');
header('Access-Control-Allow-Methods: GET, POST, PUT, DELETE, OPTIONS');
header('X-Content-Type-Options: nosniff');
header('X-Frame-Options: DENY');
header('Referrer-Policy: no-referrer');
header('Cache-Control: no-store, no-cache, must-revalidate, max-age=0');
header('Pragma: no-cache');

if (($_SERVER['REQUEST_METHOD'] ?? 'GET') === 'OPTIONS') {
    http_response_code(204);
    exit;
}

$method = strtoupper((string) ($_SERVER['REQUEST_METHOD'] ?? 'GET'));
$requestPath = parse_url((string) ($_SERVER['REQUEST_URI'] ?? '/'), PHP_URL_PATH) ?: '/';

// Normalize relative path when hosted in a subdirectory (e.g. /api/auth/login -> /auth/login)
$apiPos = strpos($requestPath, '/api');
$route = $apiPos !== false ? substr($requestPath, $apiPos + 4) : $requestPath;
$route = '/' . ltrim($route, '/');

try {
    $pdo = createAuthPdo((string) $config['db_path']);

    if ($method === 'GET' && $route === '/health') {
        [$status, $payload] = handleHealth($pdo);
        sendJson($status, $payload);
    }

    if ($method === 'POST' && $route === '/auth/register') {
        [$status, $payload] = handleRegister($pdo, readJsonBody($maxBodyBytes), $config);
        if ($status === 201 && isset($payload['accessToken'])) {
            syncSessionCookie((string) $payload['accessToken'], (int) ($config['token_ttl_remember'] ?? 604800));
        }
        sendJson($status, $payload);
    }

    if ($method === 'POST' && $route === '/auth/login') {
        $body = readJsonBody($maxBodyBytes);
        [$status, $payload] = handleLogin($pdo, $body, $config);
        if ($status === 200 && isset($payload['accessToken'])) {
            $remember = (bool) ($body['rememberMe'] ?? true);
            $ttl = $remember
                ? (int) ($config['token_ttl_remember'] ?? 604800)
                : (int) ($config['token_ttl_default'] ?? 86400);
            syncSessionCookie((string) $payload['accessToken'], $ttl);
        }
        sendJson($status, $payload);
    }

    if ($method === 'GET' && $route === '/auth/me') {
        [$status, $payload] = handleMe($pdo, getBearerToken());
        sendJson($status, $payload);
    }

    if ($method === 'PUT' && $route === '/auth/profile') {
        [$status, $payload] = handleUpdateProfile($pdo, getBearerToken(), readJsonBody($maxBodyBytes));
        sendJson($status, $payload);
    }

    if ($method === 'GET' && $route === '/auth/sessions') {
        [$status, $payload] = handleListSessions($pdo, getBearerToken());
        sendJson($status, $payload);
    }

    if ($method === 'POST' && $route === '/auth/logout-others') {
        [$status, $payload] = handleLogoutOtherSessions($pdo, getBearerToken());
        sendJson($status, $payload);
    }

    if ($method === 'DELETE' && $route === '/auth/account') {
        [$status, $payload] = handleDeleteAccount($pdo, getBearerToken(), readJsonBody($maxBodyBytes));
        if ($status === 204) {
            syncSessionCookie(null);
        }
        sendJson($status, $payload);
    }

    if ($method === 'POST' && $route === '/auth/logout') {
        [$status, $payload] = handleLogout($pdo, getBearerToken());
        syncSessionCookie(null);
        sendJson($status, $payload);
    }

    if ($method === 'GET' && $route === '/canvases') {
        [$status, $payload] = handleListCanvases($pdo, getBearerToken());
        sendJson($status, $payload);
    }

    if ($method === 'POST' && $route === '/canvases') {
        [$status, $payload] = handleCreateCanvas($pdo, getBearerToken(), readJsonBody($maxBodyBytes));
        sendJson($status, $payload);
    }

    if ($method === 'POST' && preg_match('#^/canvases/(\d+)/duplicate$#', $route, $matches)) {
        $canvasId = (int) $matches[1];
        [$status, $payload] = handleDuplicateCanvas($pdo, getBearerToken(), $canvasId);
        sendJson($status, $payload);
    }

    if (preg_match('#^/canvases/(\d+)$#', $route, $matches)) {
        $canvasId = (int) $matches[1];

        if ($method === 'GET') {
            [$status, $payload] = handleGetCanvas($pdo, getBearerToken(), $canvasId);
            sendJson($status, $payload);
        }

        if ($method === 'PUT') {
            [$status, $payload] = handleUpdateCanvas($pdo, getBearerToken(), $canvasId, readJsonBody($maxBodyBytes));
            sendJson($status, $payload);
        }

        if ($method === 'DELETE') {
            [$status, $payload] = handleDeleteCanvas($pdo, getBearerToken(), $canvasId);
            sendJson($status, $payload);
        }
    }

    // Unified Workspace Objects API (Projects, Notes, Databases, IDE, Keep, Canvases)
    if ($method === 'GET' && $route === '/workspace/objects') {
        [$status, $payload] = handleListWorkspaceObjects($pdo, getBearerToken(), $_GET);
        sendJson($status, $payload);
    }

    if ($method === 'POST' && $route === '/workspace/objects') {
        [$status, $payload] = handleCreateWorkspaceObject($pdo, getBearerToken(), readJsonBody($maxBodyBytes));
        sendJson($status, $payload);
    }

    if ($method === 'POST' && preg_match('#^/workspace/objects/([a-zA-Z0-9_-]+)/duplicate$#', $route, $matches)) {
        [$status, $payload] = handleDuplicateWorkspaceObject($pdo, getBearerToken(), $matches[1]);
        sendJson($status, $payload);
    }

    if ($method === 'GET' && preg_match('#^/workspace/objects/([a-zA-Z0-9_-]+)/versions$#', $route, $matches)) {
        [$status, $payload] = handleListWorkspaceObjectVersions($pdo, getBearerToken(), $matches[1]);
        sendJson($status, $payload);
    }

    if ($method === 'POST' && preg_match('#^/workspace/objects/([a-zA-Z0-9_-]+)/restore/([a-zA-Z0-9_-]+)$#', $route, $matches)) {
        [$status, $payload] = handleRestoreWorkspaceObjectVersion($pdo, getBearerToken(), $matches[1], $matches[2]);
        sendJson($status, $payload);
    }

    if (preg_match('#^/workspace/objects/([a-zA-Z0-9_-]+)$#', $route, $matches)) {
        $objId = $matches[1];

        if ($method === 'GET') {
            [$status, $payload] = handleGetWorkspaceObject($pdo, getBearerToken(), $objId);
            sendJson($status, $payload);
        }

        if ($method === 'PUT') {
            [$status, $payload] = handleUpdateWorkspaceObject($pdo, getBearerToken(), $objId, readJsonBody($maxBodyBytes));
            sendJson($status, $payload);
        }

        if ($method === 'DELETE') {
            [$status, $payload] = handleDeleteWorkspaceObject($pdo, getBearerToken(), $objId);
            sendJson($status, $payload);
        }
    }

    if ($method === 'GET' && $route === '/workspace/relations') {
        [$status, $payload] = handleListWorkspaceRelations($pdo, getBearerToken(), $_GET);
        sendJson($status, $payload);
    }

    if ($method === 'POST' && $route === '/workspace/relations') {
        [$status, $payload] = handleCreateWorkspaceRelation($pdo, getBearerToken(), readJsonBody($maxBodyBytes));
        sendJson($status, $payload);
    }

    if ($method === 'DELETE' && preg_match('#^/workspace/relations/([a-zA-Z0-9_-]+)$#', $route, $matches)) {
        [$status, $payload] = handleDeleteWorkspaceRelation($pdo, getBearerToken(), $matches[1]);
        sendJson($status, $payload);
    }

    sendJson(404, [
        'message' => "Nie znaleziono endpointu: {$method} {$route}",
        'code' => 'NOT_FOUND',
    ]);
} catch (Throwable $e) {
    sendJson(500, [
        'message' => 'Wystąpił wewnętrzny błąd serwera PHP.',
        'code' => 'INTERNAL_ERROR',
    ]);
}
