<?php

declare(strict_types=1);

require_once __DIR__ . '/helpers.php';

/**
 * Formats a canvas DB row for list responses.
 *
 * @param array<string, mixed> $row
 * @return array<string, mixed>
 */
function formatCanvasSummary(array $row): array
{
    $decoded = json_decode((string) ($row['elements_json'] ?? '[]'), true);
    $items = is_array($decoded) ? $decoded : [];
    $active = array_values(array_filter(
        $items,
        static fn (mixed $el): bool => is_array($el) && empty($el['isDeleted'])
    ));
    $preview = array_slice($active, 0, 40);

    return [
        'id' => (string) $row['id'],
        'title' => (string) $row['title'],
        'elementCount' => count($active),
        'previewElements' => $preview,
        'boardTheme' => (string) ($row['board_theme'] ?? 'light'),
        'isPinned' => (bool) ((int) ($row['is_pinned'] ?? 0)),
        'updatedAt' => (string) ($row['updated_at'] ?? ''),
        'createdAt' => (string) ($row['created_at'] ?? ''),
    ];
}

/**
 * Formats a canvas DB row including full elements array.
 *
 * @param array<string, mixed> $row
 * @return array<string, mixed>
 */
function formatCanvasDetail(array $row): array
{
    $decoded = json_decode((string) ($row['elements_json'] ?? '[]'), true);
    $decodedFiles = json_decode((string) ($row['files_json'] ?? '{}'), true);

    return [
        'id' => (string) $row['id'],
        'title' => (string) $row['title'],
        'elements' => is_array($decoded) ? $decoded : [],
        'files' => is_array($decodedFiles) ? $decodedFiles : new stdClass(),
        'boardTheme' => (string) ($row['board_theme'] ?? 'light'),
        'isPinned' => (bool) ((int) ($row['is_pinned'] ?? 0)),
        'updatedAt' => (string) ($row['updated_at'] ?? ''),
        'createdAt' => (string) ($row['created_at'] ?? ''),
    ];
}

/**
 * Resolves the authenticated user ID or returns an error response tuple.
 *
 * @return array{0: int|null, 1: array{0: int, 1: array<string, mixed>}|null}
 */
function requireAuthUserId(PDO $pdo, ?string $token): array
{
    if ($token === null || $token === '') {
        return [null, [401, ['message' => 'Brak tokenu autoryzacyjnego.', 'code' => 'UNAUTHORIZED']]];
    }

    $user = findUserByToken($pdo, $token);
    if (!$user) {
        return [null, [401, ['message' => 'Sesja wygasła lub token jest nieprawidłowy.', 'code' => 'UNAUTHORIZED']]];
    }

    return [(int) $user['id'], null];
}

/**
 * @return array{0: int, 1: array<string, mixed>}
 */
function handleListCanvases(PDO $pdo, ?string $token): array
{
    [$userId, $authError] = requireAuthUserId($pdo, $token);
    if ($authError !== null) {
        return $authError;
    }

    $stmt = $pdo->prepare(
        'SELECT id, title, elements_json, board_theme, is_pinned, updated_at, created_at
         FROM canvases
         WHERE user_id = :user_id
         ORDER BY is_pinned DESC, updated_at DESC, id DESC'
    );
    $stmt->execute([':user_id' => $userId]);
    $rows = $stmt->fetchAll();

    return [
        200,
        ['canvases' => array_map('formatCanvasSummary', $rows)],
    ];
}

/**
 * @return array{0: int, 1: array<string, mixed>}
 */
function handleGetCanvas(PDO $pdo, ?string $token, int $canvasId): array
{
    [$userId, $authError] = requireAuthUserId($pdo, $token);
    if ($authError !== null) {
        return $authError;
    }

    $stmt = $pdo->prepare(
        'SELECT id, title, elements_json, files_json, board_theme, is_pinned, updated_at, created_at
         FROM canvases
         WHERE id = :id AND user_id = :user_id
         LIMIT 1'
    );
    $stmt->execute([':id' => $canvasId, ':user_id' => $userId]);
    $row = $stmt->fetch();

    if (!$row) {
        return [404, ['message' => 'Nie znaleziono tablicy.', 'code' => 'NOT_FOUND']];
    }

    return [200, formatCanvasDetail($row)];
}

/**
 * @param array<string, mixed> $input
 * @return array{0: int, 1: array<string, mixed>}
 */
function handleCreateCanvas(PDO $pdo, ?string $token, array $input): array
{
    [$userId, $authError] = requireAuthUserId($pdo, $token);
    if ($authError !== null) {
        return $authError;
    }

    $title = trim((string) ($input['title'] ?? 'Mój canvas'));
    if ($title === '') {
        $title = 'Mój canvas';
    }
    $title = mb_substr($title, 0, 120);

    $elements = is_array($input['elements'] ?? null) ? $input['elements'] : [];
    $files = is_array($input['files'] ?? null) ? $input['files'] : new stdClass();
    $boardTheme = ($input['boardTheme'] ?? 'light') === 'dark' ? 'dark' : 'light';
    $isPinned = !empty($input['isPinned']) ? 1 : 0;
    $elementsJson = json_encode($elements, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
    $filesJson = json_encode($files, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
    if ($elementsJson === false || $filesJson === false) {
        return [400, ['message' => 'Nieprawidłowe dane sceny (błąd kodowania JSON).', 'code' => 'INVALID_PAYLOAD']];
    }

    $stmt = $pdo->prepare(
        'INSERT INTO canvases (user_id, title, elements_json, files_json, board_theme, is_pinned)
         VALUES (:user_id, :title, :elements_json, :files_json, :board_theme, :is_pinned)'
    );
    $stmt->execute([
        ':user_id' => $userId,
        ':title' => $title,
        ':elements_json' => $elementsJson,
        ':files_json' => $filesJson,
        ':board_theme' => $boardTheme,
        ':is_pinned' => $isPinned,
    ]);

    $id = (int) $pdo->lastInsertId();
    [$getStatus, $created] = handleGetCanvas($pdo, $token, $id);
    if ($getStatus !== 200) {
        return [500, ['message' => 'Nie udało się zapisać tablicy.']];
    }

    return [201, $created];
}

/**
 * @param array<string, mixed> $input
 * @return array{0: int, 1: array<string, mixed>}
 */
function handleUpdateCanvas(PDO $pdo, ?string $token, int $canvasId, array $input): array
{
    [$userId, $authError] = requireAuthUserId($pdo, $token);
    if ($authError !== null) {
        return $authError;
    }

    $check = $pdo->prepare('SELECT id, title, elements_json, files_json, board_theme, is_pinned FROM canvases WHERE id = :id AND user_id = :user_id LIMIT 1');
    $check->execute([':id' => $canvasId, ':user_id' => $userId]);
    $existing = $check->fetch();

    if (!$existing) {
        return [404, ['message' => 'Nie znaleziono tablicy.', 'code' => 'NOT_FOUND']];
    }

    $contentTouched =
        array_key_exists('title', $input) ||
        array_key_exists('elements', $input) ||
        array_key_exists('files', $input) ||
        array_key_exists('boardTheme', $input);

    $title = array_key_exists('title', $input)
        ? trim((string) $input['title'])
        : (string) $existing['title'];
    if ($title === '') {
        $title = 'Mój canvas';
    }
    $title = mb_substr($title, 0, 120);

    $elementsJson = (string) $existing['elements_json'];
    if (array_key_exists('elements', $input)) {
        if (!is_array($input['elements'])) {
            return [422, ['message' => 'Pole elements musi być tablicą.', 'code' => 'VALIDATION_ERROR']];
        }
        $encodedElements = json_encode($input['elements'], JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
        if ($encodedElements === false) {
            return [400, ['message' => 'Nieprawidłowe dane elementów.', 'code' => 'INVALID_PAYLOAD']];
        }
        $elementsJson = $encodedElements;
    }

    $filesJson = (string) ($existing['files_json'] ?? '{}');
    if (array_key_exists('files', $input)) {
        if (!is_array($input['files'])) {
            return [422, ['message' => 'Pole files musi być obiektem.', 'code' => 'VALIDATION_ERROR']];
        }
        $encodedFiles = json_encode($input['files'], JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
        if ($encodedFiles === false) {
            return [400, ['message' => 'Nieprawidłowe dane załączników.', 'code' => 'INVALID_PAYLOAD']];
        }
        $filesJson = $encodedFiles;
    }

    $boardTheme = array_key_exists('boardTheme', $input)
        ? (($input['boardTheme'] === 'dark') ? 'dark' : 'light')
        : (string) $existing['board_theme'];

    $isPinned = array_key_exists('isPinned', $input)
        ? (!empty($input['isPinned']) ? 1 : 0)
        : (int) ($existing['is_pinned'] ?? 0);

    $sql = $contentTouched
        ? 'UPDATE canvases
           SET title = :title,
               elements_json = :elements_json,
               files_json = :files_json,
               board_theme = :board_theme,
               is_pinned = :is_pinned,
               updated_at = CURRENT_TIMESTAMP
           WHERE id = :id AND user_id = :user_id'
        : 'UPDATE canvases
           SET is_pinned = :is_pinned
           WHERE id = :id AND user_id = :user_id';

    $update = $pdo->prepare($sql);
    if ($contentTouched) {
        $update->execute([
            ':title' => $title,
            ':elements_json' => $elementsJson,
            ':files_json' => $filesJson,
            ':board_theme' => $boardTheme,
            ':is_pinned' => $isPinned,
            ':id' => $canvasId,
            ':user_id' => $userId,
        ]);
    } else {
        $update->execute([
            ':is_pinned' => $isPinned,
            ':id' => $canvasId,
            ':user_id' => $userId,
        ]);
    }

    return handleGetCanvas($pdo, $token, $canvasId);
}

/**
 * Duplicates a canvas on the server side without round-tripping scene JSON.
 *
 * @return array{0: int, 1: array<string, mixed>}
 */
function handleDuplicateCanvas(PDO $pdo, ?string $token, int $canvasId): array
{
    [$userId, $authError] = requireAuthUserId($pdo, $token);
    if ($authError !== null) {
        return $authError;
    }

    $stmt = $pdo->prepare(
        'SELECT title, elements_json, files_json, board_theme
         FROM canvases
         WHERE id = :id AND user_id = :user_id
         LIMIT 1'
    );
    $stmt->execute([':id' => $canvasId, ':user_id' => $userId]);
    $source = $stmt->fetch();

    if (!$source) {
        return [404, ['message' => 'Nie znaleziono tablicy do skopiowania.', 'code' => 'NOT_FOUND']];
    }

    $copyTitle = mb_substr(trim((string) $source['title']) . ' (Kopia)', 0, 120);
    $ins = $pdo->prepare(
        'INSERT INTO canvases (user_id, title, elements_json, files_json, board_theme, is_pinned)
         VALUES (:user_id, :title, :elements_json, :files_json, :board_theme, 0)'
    );
    $ins->execute([
        ':user_id' => $userId,
        ':title' => $copyTitle,
        ':elements_json' => (string) $source['elements_json'],
        ':files_json' => (string) ($source['files_json'] ?? '{}'),
        ':board_theme' => (string) ($source['board_theme'] ?? 'light'),
    ]);

    $newId = (int) $pdo->lastInsertId();
    [$getStatus, $created] = handleGetCanvas($pdo, $token, $newId);
    if ($getStatus !== 200) {
        return [500, ['message' => 'Nie udało się utworzyć kopii tablicy.']];
    }

    return [201, $created];
}

/**
 * @return array{0: int, 1: array<string, mixed>|null}
 */
function handleDeleteCanvas(PDO $pdo, ?string $token, int $canvasId): array
{
    [$userId, $authError] = requireAuthUserId($pdo, $token);
    if ($authError !== null) {
        return $authError;
    }

    $stmt = $pdo->prepare('DELETE FROM canvases WHERE id = :id AND user_id = :user_id');
    $stmt->execute([':id' => $canvasId, ':user_id' => $userId]);

    if ($stmt->rowCount() === 0) {
        return [404, ['message' => 'Nie znaleziono tablicy.', 'code' => 'NOT_FOUND']];
    }

    return [204, null];
}
