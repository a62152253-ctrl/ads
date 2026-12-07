<?php

declare(strict_types=1);

require_once __DIR__ . '/helpers.php';
require_once __DIR__ . '/canvas_helpers.php';

const ALLOWED_WORKSPACE_KINDS = ['project', 'note', 'database', 'canvas', 'ide', 'keep'];
const ALLOWED_RELATION_TYPES = [
    'references',
    'plan_for',
    'generated_from',
    'contains',
    'derived_from',
    'syncs_with',
];

function generateWorkspaceUuid(string $prefix = 'wo'): string
{
    return $prefix . '_' . bin2hex(random_bytes(8));
}

function isValidWorkspaceKind(string $kind): bool
{
    return in_array($kind, ALLOWED_WORKSPACE_KINDS, true);
}

function isValidRelationType(string $type): bool
{
    return in_array($type, ALLOWED_RELATION_TYPES, true);
}

/**
 * @param array<string, mixed> $row
 * @return array<string, mixed>
 */
function formatWorkspaceObjectSummary(array $row): array
{
    $tags = json_decode((string) ($row['tags_json'] ?? '[]'), true);
    $data = json_decode((string) ($row['data_json'] ?? '{}'), true);
    $dataArr = is_array($data) ? $data : [];

    $stats = [];
    $kind = (string) $row['kind'];
    if ($kind === 'note' && isset($dataArr['blocks']) && is_array($dataArr['blocks'])) {
        $stats['blockCount'] = count($dataArr['blocks']);
    } elseif ($kind === 'database') {
        $stats['propertyCount'] = isset($dataArr['properties']) && is_array($dataArr['properties']) ? count($dataArr['properties']) : 0;
        $stats['recordCount'] = isset($dataArr['records']) && is_array($dataArr['records']) ? count($dataArr['records']) : 0;
    } elseif ($kind === 'ide' && isset($dataArr['files']) && is_array($dataArr['files'])) {
        $stats['fileCount'] = count($dataArr['files']);
        $stats['planCount'] = isset($dataArr['attachedPlanIds']) && is_array($dataArr['attachedPlanIds']) ? count($dataArr['attachedPlanIds']) : 0;
    } elseif ($kind === 'keep') {
        $stats['itemCount'] = isset($dataArr['items']) && is_array($dataArr['items']) ? count($dataArr['items']) : 0;
    }

    return [
        'id' => (string) $row['id'],
        'projectId' => $row['project_id'] !== null ? (string) $row['project_id'] : null,
        'kind' => $kind,
        'title' => (string) $row['title'],
        'description' => (string) ($row['description'] ?? ''),
        'icon' => (string) ($row['icon'] ?? ''),
        'color' => (string) ($row['color'] ?? ''),
        'tags' => is_array($tags) ? array_values($tags) : [],
        'linkedCanvasId' => $row['linked_canvas_id'] !== null ? (string) $row['linked_canvas_id'] : null,
        'isPinned' => (bool) ((int) ($row['is_pinned'] ?? 0)),
        'isArchived' => (bool) ((int) ($row['is_archived'] ?? 0)),
        'version' => (int) ($row['version'] ?? 1),
        'stats' => $stats,
        'updatedAt' => (string) ($row['updated_at'] ?? ''),
        'createdAt' => (string) ($row['created_at'] ?? ''),
    ];
}

/**
 * @param array<string, mixed> $row
 * @return array<string, mixed>
 */
function formatWorkspaceObjectDetail(array $row): array
{
    $summary = formatWorkspaceObjectSummary($row);
    $decodedData = json_decode((string) ($row['data_json'] ?? '{}'), true);
    $summary['data'] = is_array($decodedData) ? $decodedData : new stdClass();
    return $summary;
}

/**
 * @param array<string, mixed> $row
 * @return array<string, mixed>
 */
function formatWorkspaceRelation(array $row): array
{
    $meta = json_decode((string) ($row['metadata_json'] ?? '{}'), true);
    return [
        'id' => (string) $row['id'],
        'sourceId' => (string) $row['source_id'],
        'targetId' => (string) $row['target_id'],
        'relationType' => (string) $row['relation_type'],
        'metadata' => is_array($meta) ? $meta : new stdClass(),
        'createdAt' => (string) ($row['created_at'] ?? ''),
    ];
}

function recordObjectVersionSnapshot(
    PDO $pdo,
    string $objectId,
    int $userId,
    int $version,
    string $title,
    string $dataJson,
    string $summary = ''
): void {
    $verId = generateWorkspaceUuid('wov');
    $stmt = $pdo->prepare(
        'INSERT INTO workspace_object_versions (id, object_id, user_id, version, title, summary, data_json)
         VALUES (:id, :object_id, :user_id, :version, :title, :summary, :data_json)'
    );
    $stmt->execute([
        ':id' => $verId,
        ':object_id' => $objectId,
        ':user_id' => $userId,
        ':version' => $version,
        ':title' => mb_substr($title, 0, 160),
        ':summary' => mb_substr($summary, 0, 240),
        ':data_json' => $dataJson,
    ]);

    // Retain latest 50 versions per object
    $prune = $pdo->prepare(
        'DELETE FROM workspace_object_versions
         WHERE object_id = :object_id AND user_id = :user_id AND id NOT IN (
             SELECT id FROM workspace_object_versions
             WHERE object_id = :object_id2 AND user_id = :user_id2
             ORDER BY version DESC, rowid DESC
             LIMIT 50
         )'
    );
    $prune->execute([
        ':object_id' => $objectId,
        ':user_id' => $userId,
        ':object_id2' => $objectId,
        ':user_id2' => $userId,
    ]);
}

/**
 * @param array<string, string> $query
 * @return array{0: int, 1: array<string, mixed>}
 */
function handleListWorkspaceObjects(PDO $pdo, ?string $token, array $query = []): array
{
    [$userId, $authError] = requireAuthUserId($pdo, $token);
    if ($authError !== null) {
        return $authError;
    }

    $where = ['user_id = :user_id'];
    $params = [':user_id' => $userId];

    if (!empty($query['kind'])) {
        $kind = (string) $query['kind'];
        if (!isValidWorkspaceKind($kind)) {
            return [422, ['message' => 'Nieprawidłowy typ obiektu workspace.', 'code' => 'VALIDATION_ERROR']];
        }
        $where[] = 'kind = :kind';
        $params[':kind'] = $kind;
    }

    if (array_key_exists('projectId', $query) && $query['projectId'] !== '') {
        $where[] = 'project_id = :project_id';
        $params[':project_id'] = (string) $query['projectId'];
    }

    $includeArchived = ($query['archived'] ?? '') === '1' || ($query['archived'] ?? '') === 'true';
    if (!$includeArchived) {
        $where[] = 'is_archived = 0';
    }

    if (!empty($query['q'])) {
        $where[] = '(LOWER(title) LIKE :q OR LOWER(description) LIKE :q2 OR LOWER(tags_json) LIKE :q3)';
        $like = '%' . mb_strtolower(trim((string) $query['q'])) . '%';
        $params[':q'] = $like;
        $params[':q2'] = $like;
        $params[':q3'] = $like;
    }

    $sql = 'SELECT id, project_id, kind, title, description, icon, color, tags_json, data_json, linked_canvas_id, is_pinned, is_archived, version, updated_at, created_at
            FROM workspace_objects
            WHERE ' . implode(' AND ', $where) . '
            ORDER BY is_pinned DESC, updated_at DESC, rowid DESC';

    $stmt = $pdo->prepare($sql);
    $stmt->execute($params);
    $rows = $stmt->fetchAll();

    $includeData = ($query['includeData'] ?? '') === '1' || ($query['includeData'] ?? '') === 'true';
    $objects = array_map(
        $includeData ? 'formatWorkspaceObjectDetail' : 'formatWorkspaceObjectSummary',
        $rows
    );

    return [200, ['objects' => $objects]];
}

/**
 * @return array{0: int, 1: array<string, mixed>}
 */
function handleGetWorkspaceObject(PDO $pdo, ?string $token, string $objectId): array
{
    [$userId, $authError] = requireAuthUserId($pdo, $token);
    if ($authError !== null) {
        return $authError;
    }

    $stmt = $pdo->prepare(
        'SELECT id, project_id, kind, title, description, icon, color, tags_json, data_json, linked_canvas_id, is_pinned, is_archived, version, updated_at, created_at
         FROM workspace_objects
         WHERE id = :id AND user_id = :user_id
         LIMIT 1'
    );
    $stmt->execute([':id' => $objectId, ':user_id' => $userId]);
    $row = $stmt->fetch();

    if (!$row) {
        return [404, ['message' => 'Nie znaleziono dokumentu workspace.', 'code' => 'NOT_FOUND']];
    }

    return [200, formatWorkspaceObjectDetail($row)];
}

/**
 * @param array<string, mixed> $input
 * @return array{0: int, 1: array<string, mixed>}
 */
function handleCreateWorkspaceObject(PDO $pdo, ?string $token, array $input): array
{
    [$userId, $authError] = requireAuthUserId($pdo, $token);
    if ($authError !== null) {
        return $authError;
    }

    $kind = trim((string) ($input['kind'] ?? 'note'));
    if (!isValidWorkspaceKind($kind)) {
        return [422, ['message' => 'Nieprawidłowy rodzaj dokumentu workspace.', 'code' => 'VALIDATION_ERROR']];
    }

    $title = trim((string) ($input['title'] ?? ''));
    if ($title === '') {
        $title = match ($kind) {
            'project' => 'Nowy projekt',
            'database' => 'Nowa baza danych',
            'ide' => 'Nowy projekt IDE',
            'keep' => 'Szybkie notatki Keep',
            'canvas' => 'Nowa tablica',
            default => 'Nowa notatka',
        };
    }
    $title = mb_substr($title, 0, 160);

    $rawId = trim((string) ($input['id'] ?? ''));
    $id = ($rawId !== '' && preg_match('/^[a-zA-Z0-9_-]{4,64}$/', $rawId))
        ? $rawId
        : generateWorkspaceUuid($kind);

    $projectId = isset($input['projectId']) && trim((string) $input['projectId']) !== ''
        ? trim((string) $input['projectId'])
        : null;
    if ($projectId !== null) {
        $chkProj = $pdo->prepare('SELECT id FROM workspace_objects WHERE id = :pid AND user_id = :uid LIMIT 1');
        $chkProj->execute([':pid' => $projectId, ':uid' => $userId]);
        if (!$chkProj->fetch()) {
            $projectId = null;
        }
    }
    $description = mb_substr(trim((string) ($input['description'] ?? '')), 0, 1000);
    $icon = mb_substr(trim((string) ($input['icon'] ?? '')), 0, 16);
    $color = mb_substr(trim((string) ($input['color'] ?? '')), 0, 32);

    $tags = is_array($input['tags'] ?? null)
        ? array_values(array_filter(array_map('strval', $input['tags']), static fn (string $t): bool => trim($t) !== ''))
        : [];
    $data = is_array($input['data'] ?? null) ? $input['data'] : new stdClass();
    $linkedCanvasId = isset($input['linkedCanvasId']) && is_numeric($input['linkedCanvasId'])
        ? (int) $input['linkedCanvasId']
        : null;
    $isPinned = !empty($input['isPinned']) ? 1 : 0;
    $isArchived = !empty($input['isArchived']) ? 1 : 0;

    if ($linkedCanvasId !== null) {
        $chkCanvas = $pdo->prepare('SELECT id FROM canvases WHERE id = :cid AND user_id = :uid LIMIT 1');
        $chkCanvas->execute([':cid' => $linkedCanvasId, ':uid' => $userId]);
        if (!$chkCanvas->fetch()) {
            $linkedCanvasId = null;
        }
    }

    $tagsJson = json_encode($tags, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
    $dataJson = json_encode($data, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
    if ($tagsJson === false || $dataJson === false) {
        return [400, ['message' => 'Nieprawidłowy ładunek JSON dokumentu.', 'code' => 'INVALID_PAYLOAD']];
    }

    $stmt = $pdo->prepare(
        'INSERT INTO workspace_objects
         (id, user_id, project_id, kind, title, description, icon, color, tags_json, data_json, linked_canvas_id, is_pinned, is_archived, version)
         VALUES (:id, :user_id, :project_id, :kind, :title, :description, :icon, :color, :tags_json, :data_json, :linked_canvas_id, :is_pinned, :is_archived, 1)'
    );
    $stmt->execute([
        ':id' => $id,
        ':user_id' => $userId,
        ':project_id' => $projectId,
        ':kind' => $kind,
        ':title' => $title,
        ':description' => $description,
        ':icon' => $icon,
        ':color' => $color,
        ':tags_json' => $tagsJson,
        ':data_json' => $dataJson,
        ':linked_canvas_id' => $linkedCanvasId,
        ':is_pinned' => $isPinned,
        ':is_archived' => $isArchived,
    ]);

    recordObjectVersionSnapshot($pdo, $id, $userId, 1, $title, $dataJson, 'Utworzenie dokumentu');

    [$getStatus, $created] = handleGetWorkspaceObject($pdo, $token, $id);
    if ($getStatus !== 200) {
        return [500, ['message' => 'Nie udało się odczytać utworzonego dokumentu.']];
    }

    return [201, $created];
}

/**
 * @param array<string, mixed> $input
 * @return array{0: int, 1: array<string, mixed>}
 */
function handleUpdateWorkspaceObject(PDO $pdo, ?string $token, string $objectId, array $input): array
{
    [$userId, $authError] = requireAuthUserId($pdo, $token);
    if ($authError !== null) {
        return $authError;
    }

    $check = $pdo->prepare(
        'SELECT id, project_id, kind, title, description, icon, color, tags_json, data_json, linked_canvas_id, is_pinned, is_archived, version
         FROM workspace_objects
         WHERE id = :id AND user_id = :user_id
         LIMIT 1'
    );
    $check->execute([':id' => $objectId, ':user_id' => $userId]);
    $existing = $check->fetch();

    if (!$existing) {
        return [404, ['message' => 'Nie znaleziono dokumentu workspace.', 'code' => 'NOT_FOUND']];
    }

    $title = array_key_exists('title', $input)
        ? mb_substr(trim((string) $input['title']) ?: (string) $existing['title'], 0, 160)
        : (string) $existing['title'];
    $description = array_key_exists('description', $input)
        ? mb_substr(trim((string) $input['description']), 0, 1000)
        : (string) $existing['description'];
    $icon = array_key_exists('icon', $input)
        ? mb_substr(trim((string) $input['icon']), 0, 16)
        : (string) $existing['icon'];
    $color = array_key_exists('color', $input)
        ? mb_substr(trim((string) $input['color']), 0, 32)
        : (string) $existing['color'];
    $projectId = array_key_exists('projectId', $input)
        ? (trim((string) $input['projectId']) !== '' ? trim((string) $input['projectId']) : null)
        : ($existing['project_id'] !== null ? (string) $existing['project_id'] : null);
    if ($projectId !== null && $projectId !== $objectId) {
        $chkProj = $pdo->prepare('SELECT id FROM workspace_objects WHERE id = :pid AND user_id = :uid LIMIT 1');
        $chkProj->execute([':pid' => $projectId, ':uid' => $userId]);
        if (!$chkProj->fetch()) {
            $projectId = null;
        }
    } elseif ($projectId === $objectId) {
        $projectId = null;
    }

    $tagsJson = (string) $existing['tags_json'];
    if (array_key_exists('tags', $input)) {
        if (!is_array($input['tags'])) {
            return [422, ['message' => 'Pole tags musi być tablicą.', 'code' => 'VALIDATION_ERROR']];
        }
        $cleanTags = array_values(array_filter(array_map('strval', $input['tags']), static fn (string $t): bool => trim($t) !== ''));
        $encodedTags = json_encode($cleanTags, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
        if ($encodedTags === false) {
            return [400, ['message' => 'Błąd kodowania tagów.', 'code' => 'INVALID_PAYLOAD']];
        }
        $tagsJson = $encodedTags;
    }

    $dataJson = (string) $existing['data_json'];
    $dataChanged = false;
    if (array_key_exists('data', $input)) {
        if (!is_array($input['data'])) {
            return [422, ['message' => 'Pole data musi być obiektem.', 'code' => 'VALIDATION_ERROR']];
        }
        $encodedData = json_encode($input['data'], JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
        if ($encodedData === false) {
            return [400, ['message' => 'Błąd kodowania danych dokumentu.', 'code' => 'INVALID_PAYLOAD']];
        }
        $dataChanged = ($encodedData !== $dataJson);
        $dataJson = $encodedData;
    }

    $linkedCanvasId = $existing['linked_canvas_id'] !== null ? (int) $existing['linked_canvas_id'] : null;
    if (array_key_exists('linkedCanvasId', $input)) {
        $linkedCanvasId = ($input['linkedCanvasId'] !== null && is_numeric($input['linkedCanvasId']))
            ? (int) $input['linkedCanvasId']
            : null;
        if ($linkedCanvasId !== null) {
            $chkCanvas = $pdo->prepare('SELECT id FROM canvases WHERE id = :cid AND user_id = :uid LIMIT 1');
            $chkCanvas->execute([':cid' => $linkedCanvasId, ':uid' => $userId]);
            if (!$chkCanvas->fetch()) {
                $linkedCanvasId = null;
            }
        }
    }

    $isPinned = array_key_exists('isPinned', $input)
        ? (!empty($input['isPinned']) ? 1 : 0)
        : (int) $existing['is_pinned'];
    $isArchived = array_key_exists('isArchived', $input)
        ? (!empty($input['isArchived']) ? 1 : 0)
        : (int) $existing['is_archived'];

    $contentTouched =
        $dataChanged ||
        array_key_exists('title', $input) ||
        array_key_exists('description', $input) ||
        array_key_exists('tags', $input) ||
        array_key_exists('projectId', $input);

    $nextVersion = (int) $existing['version'];
    $saveVersion = !empty($input['saveVersion']) || $dataChanged;
    if ($saveVersion) {
        $nextVersion += 1;
    }

    $sql = $contentTouched
        ? 'UPDATE workspace_objects
           SET project_id = :project_id,
               title = :title,
               description = :description,
               icon = :icon,
               color = :color,
               tags_json = :tags_json,
               data_json = :data_json,
               linked_canvas_id = :linked_canvas_id,
               is_pinned = :is_pinned,
               is_archived = :is_archived,
               version = :version,
               updated_at = CURRENT_TIMESTAMP
           WHERE id = :id AND user_id = :user_id'
        : 'UPDATE workspace_objects
           SET icon = :icon,
               color = :color,
               linked_canvas_id = :linked_canvas_id,
               is_pinned = :is_pinned,
               is_archived = :is_archived,
               version = :version
           WHERE id = :id AND user_id = :user_id';

    $upd = $pdo->prepare($sql);
    if ($contentTouched) {
        $upd->execute([
            ':project_id' => $projectId,
            ':title' => $title,
            ':description' => $description,
            ':icon' => $icon,
            ':color' => $color,
            ':tags_json' => $tagsJson,
            ':data_json' => $dataJson,
            ':linked_canvas_id' => $linkedCanvasId,
            ':is_pinned' => $isPinned,
            ':is_archived' => $isArchived,
            ':version' => $nextVersion,
            ':id' => $objectId,
            ':user_id' => $userId,
        ]);
    } else {
        $upd->execute([
            ':icon' => $icon,
            ':color' => $color,
            ':linked_canvas_id' => $linkedCanvasId,
            ':is_pinned' => $isPinned,
            ':is_archived' => $isArchived,
            ':version' => $nextVersion,
            ':id' => $objectId,
            ':user_id' => $userId,
        ]);
    }

    if ($saveVersion) {
        $summary = trim((string) ($input['versionSummary'] ?? 'Zapis wersji v' . $nextVersion));
        recordObjectVersionSnapshot($pdo, $objectId, $userId, $nextVersion, $title, $dataJson, $summary);
    }

    return handleGetWorkspaceObject($pdo, $token, $objectId);
}

/**
 * @return array{0: int, 1: array<string, mixed>}
 */
function handleDuplicateWorkspaceObject(PDO $pdo, ?string $token, string $objectId): array
{
    [$userId, $authError] = requireAuthUserId($pdo, $token);
    if ($authError !== null) {
        return $authError;
    }

    $stmt = $pdo->prepare(
        'SELECT project_id, kind, title, description, icon, color, tags_json, data_json
         FROM workspace_objects
         WHERE id = :id AND user_id = :user_id
         LIMIT 1'
    );
    $stmt->execute([':id' => $objectId, ':user_id' => $userId]);
    $src = $stmt->fetch();

    if (!$src) {
        return [404, ['message' => 'Nie znaleziono dokumentu do skopiowania.', 'code' => 'NOT_FOUND']];
    }

    $newId = generateWorkspaceUuid((string) $src['kind']);
    $copyTitle = mb_substr(trim((string) $src['title']) . ' (Kopia)', 0, 160);

    $ins = $pdo->prepare(
        'INSERT INTO workspace_objects
         (id, user_id, project_id, kind, title, description, icon, color, tags_json, data_json, is_pinned, is_archived, version)
         VALUES (:id, :user_id, :project_id, :kind, :title, :description, :icon, :color, :tags_json, :data_json, 0, 0, 1)'
    );
    $ins->execute([
        ':id' => $newId,
        ':user_id' => $userId,
        ':project_id' => $src['project_id'],
        ':kind' => $src['kind'],
        ':title' => $copyTitle,
        ':description' => $src['description'],
        ':icon' => $src['icon'],
        ':color' => $src['color'],
        ':tags_json' => $src['tags_json'],
        ':data_json' => $src['data_json'],
    ]);

    recordObjectVersionSnapshot($pdo, $newId, $userId, 1, $copyTitle, (string) $src['data_json'], 'Kopia dokumentu');

    [$getStatus, $created] = handleGetWorkspaceObject($pdo, $token, $newId);
    if ($getStatus !== 200) {
        return [500, ['message' => 'Nie udało się utworzyć kopii dokumentu.']];
    }

    return [201, $created];
}

/**
 * @return array{0: int, 1: array<string, mixed>|null}
 */
function handleDeleteWorkspaceObject(PDO $pdo, ?string $token, string $objectId): array
{
    [$userId, $authError] = requireAuthUserId($pdo, $token);
    if ($authError !== null) {
        return $authError;
    }

    $stmt = $pdo->prepare('DELETE FROM workspace_objects WHERE id = :id AND user_id = :user_id');
    $stmt->execute([':id' => $objectId, ':user_id' => $userId]);

    if ($stmt->rowCount() === 0) {
        return [404, ['message' => 'Nie znaleziono dokumentu workspace.', 'code' => 'NOT_FOUND']];
    }

    $relDel = $pdo->prepare(
        'DELETE FROM workspace_relations WHERE user_id = :user_id AND (source_id = :sid OR target_id = :tid)'
    );
    $relDel->execute([':user_id' => $userId, ':sid' => $objectId, ':tid' => $objectId]);

    $clearChildProj = $pdo->prepare(
        'UPDATE workspace_objects SET project_id = NULL WHERE user_id = :user_id AND project_id = :pid'
    );
    $clearChildProj->execute([':user_id' => $userId, ':pid' => $objectId]);

    return [204, null];
}

/**
 * @return array{0: int, 1: array<string, mixed>}
 */
function handleListWorkspaceObjectVersions(PDO $pdo, ?string $token, string $objectId): array
{
    [$userId, $authError] = requireAuthUserId($pdo, $token);
    if ($authError !== null) {
        return $authError;
    }

    $chk = $pdo->prepare('SELECT id FROM workspace_objects WHERE id = :id AND user_id = :user_id LIMIT 1');
    $chk->execute([':id' => $objectId, ':user_id' => $userId]);
    if (!$chk->fetch()) {
        return [404, ['message' => 'Nie znaleziono dokumentu workspace.', 'code' => 'NOT_FOUND']];
    }

    $stmt = $pdo->prepare(
        'SELECT id, object_id, version, title, summary, data_json, created_at
         FROM workspace_object_versions
         WHERE object_id = :object_id AND user_id = :user_id
         ORDER BY version DESC, rowid DESC'
    );
    $stmt->execute([':object_id' => $objectId, ':user_id' => $userId]);
    $rows = $stmt->fetchAll();

    $versions = array_map(static function (array $r): array {
        $decoded = json_decode((string) ($r['data_json'] ?? '{}'), true);
        return [
            'id' => (string) $r['id'],
            'objectId' => (string) $r['object_id'],
            'version' => (int) $r['version'],
            'title' => (string) $r['title'],
            'summary' => (string) ($r['summary'] ?? ''),
            'data' => is_array($decoded) ? $decoded : new stdClass(),
            'createdAt' => (string) $r['created_at'],
        ];
    }, $rows);

    return [200, ['versions' => $versions]];
}

/**
 * @return array{0: int, 1: array<string, mixed>}
 */
function handleRestoreWorkspaceObjectVersion(PDO $pdo, ?string $token, string $objectId, string $versionId): array
{
    [$userId, $authError] = requireAuthUserId($pdo, $token);
    if ($authError !== null) {
        return $authError;
    }

    $stmt = $pdo->prepare(
        'SELECT id, version, title, data_json
         FROM workspace_object_versions
         WHERE id = :vid AND object_id = :oid AND user_id = :uid
         LIMIT 1'
    );
    $stmt->execute([':vid' => $versionId, ':oid' => $objectId, ':uid' => $userId]);
    $verRow = $stmt->fetch();

    if (!$verRow) {
        return [404, ['message' => 'Nie znaleziono wskazanej wersji dokumentu.', 'code' => 'NOT_FOUND']];
    }

    $curStmt = $pdo->prepare('SELECT version FROM workspace_objects WHERE id = :oid AND user_id = :uid LIMIT 1');
    $curStmt->execute([':oid' => $objectId, ':uid' => $userId]);
    $curObj = $curStmt->fetch();
    if (!$curObj) {
        return [404, ['message' => 'Nie znaleziono dokumentu workspace.', 'code' => 'NOT_FOUND']];
    }

    $nextVersion = ((int) $curObj['version']) + 1;
    $upd = $pdo->prepare(
        'UPDATE workspace_objects
         SET title = :title,
             data_json = :data_json,
             version = :version,
             updated_at = CURRENT_TIMESTAMP
         WHERE id = :oid AND user_id = :uid'
    );
    $upd->execute([
        ':title' => (string) $verRow['title'],
        ':data_json' => (string) $verRow['data_json'],
        ':version' => $nextVersion,
        ':oid' => $objectId,
        ':uid' => $userId,
    ]);

    recordObjectVersionSnapshot(
        $pdo,
        $objectId,
        $userId,
        $nextVersion,
        (string) $verRow['title'],
        (string) $verRow['data_json'],
        'Przywrócono wersję v' . (string) $verRow['version']
    );

    return handleGetWorkspaceObject($pdo, $token, $objectId);
}

/**
 * @param array<string, string> $query
 * @return array{0: int, 1: array<string, mixed>}
 */
function handleListWorkspaceRelations(PDO $pdo, ?string $token, array $query = []): array
{
    [$userId, $authError] = requireAuthUserId($pdo, $token);
    if ($authError !== null) {
        return $authError;
    }

    $where = ['user_id = :user_id'];
    $params = [':user_id' => $userId];

    if (!empty($query['objectId'])) {
        $where[] = '(source_id = :oid1 OR target_id = :oid2)';
        $params[':oid1'] = (string) $query['objectId'];
        $params[':oid2'] = (string) $query['objectId'];
    }

    $stmt = $pdo->prepare(
        'SELECT id, source_id, target_id, relation_type, metadata_json, created_at
         FROM workspace_relations
         WHERE ' . implode(' AND ', $where) . '
         ORDER BY created_at DESC, rowid DESC'
    );
    $stmt->execute($params);
    $rows = $stmt->fetchAll();

    return [200, ['relations' => array_map('formatWorkspaceRelation', $rows)]];
}

function userOwnsWorkspaceEntity(PDO $pdo, int $userId, string $entityId): bool
{
    $stmt = $pdo->prepare('SELECT 1 FROM workspace_objects WHERE id = :id AND user_id = :uid LIMIT 1');
    $stmt->execute([':id' => $entityId, ':uid' => $userId]);
    if ($stmt->fetch()) {
        return true;
    }

    if (str_starts_with($entityId, 'canvas_')) {
        $cid = (int) substr($entityId, 7);
        if ($cid > 0) {
            $cStmt = $pdo->prepare('SELECT 1 FROM canvases WHERE id = :id AND user_id = :uid LIMIT 1');
            $cStmt->execute([':id' => $cid, ':uid' => $userId]);
            return (bool) $cStmt->fetch();
        }
    }

    return false;
}

/**
 * @param array<string, mixed> $input
 * @return array{0: int, 1: array<string, mixed>}
 */
function handleCreateWorkspaceRelation(PDO $pdo, ?string $token, array $input): array
{
    [$userId, $authError] = requireAuthUserId($pdo, $token);
    if ($authError !== null) {
        return $authError;
    }

    $sourceId = trim((string) ($input['sourceId'] ?? ''));
    $targetId = trim((string) ($input['targetId'] ?? ''));
    $relationType = trim((string) ($input['relationType'] ?? 'references'));

    if ($sourceId === '' || $targetId === '' || $sourceId === $targetId) {
        return [422, ['message' => 'Podaj dwa różne identyfikatory obiektów.', 'code' => 'VALIDATION_ERROR']];
    }

    if (!isValidRelationType($relationType)) {
        return [422, ['message' => 'Nieprawidłowy typ relacji workspace.', 'code' => 'VALIDATION_ERROR']];
    }

    if (!userOwnsWorkspaceEntity($pdo, $userId, $sourceId) || !userOwnsWorkspaceEntity($pdo, $userId, $targetId)) {
        return [404, ['message' => 'Nie znaleziono jednego z łączonych obiektów.', 'code' => 'NOT_FOUND']];
    }

    $existing = $pdo->prepare(
        'SELECT id, source_id, target_id, relation_type, metadata_json, created_at
         FROM workspace_relations
         WHERE user_id = :uid AND source_id = :sid AND target_id = :tid AND relation_type = :rt
         LIMIT 1'
    );
    $existing->execute([
        ':uid' => $userId,
        ':sid' => $sourceId,
        ':tid' => $targetId,
        ':rt' => $relationType,
    ]);
    $row = $existing->fetch();
    if ($row) {
        return [200, formatWorkspaceRelation($row)];
    }

    $id = generateWorkspaceUuid('wrel');
    $meta = is_array($input['metadata'] ?? null) ? $input['metadata'] : new stdClass();
    $metaJson = json_encode($meta, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES) ?: '{}';

    $ins = $pdo->prepare(
        'INSERT INTO workspace_relations (id, user_id, source_id, target_id, relation_type, metadata_json)
         VALUES (:id, :uid, :sid, :tid, :rt, :meta)'
    );
    $ins->execute([
        ':id' => $id,
        ':uid' => $userId,
        ':sid' => $sourceId,
        ':tid' => $targetId,
        ':rt' => $relationType,
        ':meta' => $metaJson,
    ]);

    $fetch = $pdo->prepare(
        'SELECT id, source_id, target_id, relation_type, metadata_json, created_at
         FROM workspace_relations WHERE id = :id LIMIT 1'
    );
    $fetch->execute([':id' => $id]);
    $created = $fetch->fetch();

    return [201, formatWorkspaceRelation($created ?: [
        'id' => $id,
        'source_id' => $sourceId,
        'target_id' => $targetId,
        'relation_type' => $relationType,
        'metadata_json' => $metaJson,
        'created_at' => gmdate('Y-m-d H:i:s'),
    ])];
}

/**
 * @return array{0: int, 1: array<string, mixed>|null}
 */
function handleDeleteWorkspaceRelation(PDO $pdo, ?string $token, string $relationId): array
{
    [$userId, $authError] = requireAuthUserId($pdo, $token);
    if ($authError !== null) {
        return $authError;
    }

    $stmt = $pdo->prepare('DELETE FROM workspace_relations WHERE id = :id AND user_id = :uid');
    $stmt->execute([':id' => $relationId, ':uid' => $userId]);

    if ($stmt->rowCount() === 0) {
        return [404, ['message' => 'Nie znaleziono relacji workspace.', 'code' => 'NOT_FOUND']];
    }

    return [204, null];
}
