<?php

declare(strict_types=1);

require_once __DIR__ . '/../api/db.php';
require_once __DIR__ . '/../api/helpers.php';
require_once __DIR__ . '/../api/workspace_helpers.php';

$passed = 0;
$failed = 0;

function assertTrue(bool $condition, string $label): void
{
    global $passed, $failed;
    if ($condition) {
        $passed++;
        return;
    }
    $failed++;
    fwrite(STDERR, "FAIL: {$label}\n");
}

function assertSameValue(mixed $expected, mixed $actual, string $label): void
{
    global $passed, $failed;
    if ($expected === $actual) {
        $passed++;
        return;
    }
    $failed++;
    $e = var_export($expected, true);
    $a = var_export($actual, true);
    fwrite(STDERR, "FAIL: {$label} (expected {$e}, got {$a})\n");
}

$config = [
    'token_ttl_seconds' => 3600,
    'rate_limit_window_seconds' => 600,
    'rate_limit_max_attempts' => 20,
];

$pdo = createAuthPdo(':memory:');

// 1. Register User A and User B
[$stA, $resA] = handleRegister($pdo, [
    'name' => 'Alicja',
    'email' => 'alicja@example.com',
    'password' => 'StrongPass123!',
], $config);
assertSameValue(201, $stA, 'User A registration returns 201');
$tokenA = (string) ($resA['accessToken'] ?? '');
assertTrue($tokenA !== '', 'User A received bearer token');

[$stB, $resB] = handleRegister($pdo, [
    'name' => 'Bartek',
    'email' => 'bartek@example.com',
    'password' => 'StrongPass456!',
], $config);
assertSameValue(201, $stB, 'User B registration returns 201');
$tokenB = (string) ($resB['accessToken'] ?? '');
assertTrue($tokenB !== '', 'User B received bearer token');

// 2. HttpOnly cookie fallback in getBearerToken()
$origAuth = $_SERVER['HTTP_AUTHORIZATION'] ?? null;
$origCookie = $_COOKIE['excali_session'] ?? null;
unset($_SERVER['HTTP_AUTHORIZATION']);
$_COOKIE['excali_session'] = $tokenA;
assertSameValue($tokenA, getBearerToken(), 'getBearerToken falls back to excali_session cookie');
$_SERVER['HTTP_AUTHORIZATION'] = 'Bearer header-override-token';
assertSameValue('header-override-token', getBearerToken(), 'Authorization header takes precedence over cookie');
if ($origAuth === null) {
    unset($_SERVER['HTTP_AUTHORIZATION']);
} else {
    $_SERVER['HTTP_AUTHORIZATION'] = $origAuth;
}
if ($origCookie === null) {
    unset($_COOKIE['excali_session']);
} else {
    $_COOKIE['excali_session'] = $origCookie;
}

// 3. Create Project, Note, Database, IDE Project, Keep
[$stProj, $projRes] = handleCreateWorkspaceObject($pdo, $tokenA, [
    'kind' => 'project',
    'title' => 'AI Workspace Core',
    'description' => 'Główny projekt',
    'tags' => ['core', 'mvp'],
    'data' => ['status' => 'active', 'goal' => 'Unified AI studio', 'attachedPlanIds' => [], 'checklist' => []],
]);
assertSameValue(201, $stProj, 'Project created');
$projectId = (string) ($projRes['id'] ?? '');
assertTrue($projectId !== '', 'Project has generated ID');

[$stNote, $noteRes] = handleCreateWorkspaceObject($pdo, $tokenA, [
    'kind' => 'note',
    'projectId' => $projectId,
    'title' => 'Architektura API',
    'data' => [
        'blocks' => [
            ['id' => 'b1', 'type' => 'heading1', 'content' => 'Wersja v1', 'props' => []],
        ],
    ],
]);
assertSameValue(201, $stNote, 'Note created inside project');
$noteId = (string) ($noteRes['id'] ?? '');
assertSameValue(1, $noteRes['version'] ?? 0, 'Initial note version is 1');

[$stIde, $ideRes] = handleCreateWorkspaceObject($pdo, $tokenA, [
    'kind' => 'ide',
    'projectId' => $projectId,
    'title' => 'Frontend IDE',
    'data' => [
        'activeFilePath' => 'src/App.tsx',
        'files' => [
            'src/App.tsx' => ['path' => 'src/App.tsx', 'language' => 'tsx', 'content' => 'export const App = () => <div />;'],
        ],
    ],
]);
assertSameValue(201, $stIde, 'IDE project created');
$ideId = (string) ($ideRes['id'] ?? '');

// 4. Versioning & Restore
[$stUpd, $updNote] = handleUpdateWorkspaceObject($pdo, $tokenA, $noteId, [
    'title' => 'Architektura API v2',
    'summary' => 'Dodano endpointy REST',
    'saveVersion' => true,
    'data' => [
        'blocks' => [
            ['id' => 'b1', 'type' => 'heading1', 'content' => 'Wersja v2', 'props' => []],
            ['id' => 'b2', 'type' => 'paragraph', 'content' => 'Nowa treść', 'props' => []],
        ],
    ],
]);
assertSameValue(200, $stUpd, 'Note update succeeds');
assertSameValue(2, $updNote['version'] ?? 0, 'Updated note version increments to 2');

[$stVers, $versRes] = handleListWorkspaceObjectVersions($pdo, $tokenA, $noteId);
assertSameValue(200, $stVers, 'List versions succeeds');
$versions = $versRes['versions'] ?? [];
assertTrue(count($versions) >= 2, 'At least 2 versions recorded for updated note');
$v1Id = '';
foreach ($versions as $ver) {
    if ((int) ($ver['version'] ?? 0) === 1) {
        $v1Id = (string) $ver['id'];
    }
}
assertTrue($v1Id !== '', 'Version 1 snapshot found');

[$stRestore, $restoreRes] = handleRestoreWorkspaceObjectVersion($pdo, $tokenA, $noteId, $v1Id);
assertSameValue(200, $stRestore, 'Restore version 1 succeeds');
assertSameValue('Architektura API', $restoreRes['title'] ?? '', 'Restored title matches version 1');
assertSameValue(3, $restoreRes['version'] ?? 0, 'Restored note creates version 3');
assertSameValue('Wersja v1', $restoreRes['data']['blocks'][0]['content'] ?? '', 'Restored blocks match version 1');

// 5. Filtering, search, and duplication
[$stList, $listRes] = handleListWorkspaceObjects($pdo, $tokenA, [
    'projectId' => $projectId,
    'q' => 'Frontend',
]);
assertSameValue(200, $stList, 'Filtered list succeeds');
assertSameValue(1, count($listRes['objects'] ?? []), 'Query filter narrows to Frontend IDE');

[$stDup, $dupRes] = handleDuplicateWorkspaceObject($pdo, $tokenA, $noteId);
assertSameValue(201, $stDup, 'Duplicate note succeeds');
assertTrue(($dupRes['id'] ?? '') !== $noteId && ($dupRes['id'] ?? '') !== '', 'Duplicated object receives distinct ID');

// 6. Relations CRUD & cross-user isolation
[$stRel, $relRes] = handleCreateWorkspaceRelation($pdo, $tokenA, [
    'sourceId' => $noteId,
    'targetId' => $ideId,
    'relationType' => 'plan_for',
    'metadata' => ['attachedFrom' => 'ide-plan'],
]);
assertSameValue(201, $stRel, 'Workspace relation created');
$relId = (string) ($relRes['id'] ?? '');

[$stRelList, $relListRes] = handleListWorkspaceRelations($pdo, $tokenA, ['targetId' => $ideId]);
assertSameValue(200, $stRelList, 'List relations succeeds');
assertSameValue(1, count($relListRes['relations'] ?? []), 'Target IDE has 1 incoming relation');

// User B isolation checks
[$stBGet] = handleGetWorkspaceObject($pdo, $tokenB, $noteId);
assertSameValue(404, $stBGet, 'User B cannot read User A workspace object');

[$stBUpd] = handleUpdateWorkspaceObject($pdo, $tokenB, $noteId, ['title' => 'Hijack']);
assertSameValue(404, $stBUpd, 'User B cannot update User A workspace object');

[$stBRel] = handleCreateWorkspaceRelation($pdo, $tokenB, [
    'sourceId' => $noteId,
    'targetId' => $ideId,
    'relationType' => 'references',
]);
assertSameValue(404, $stBRel, 'User B cannot create relation pointing to User A objects');

// 7. Delete relation & delete object cleans up versions/relations
[$stDelRel] = handleDeleteWorkspaceRelation($pdo, $tokenA, $relId);
assertSameValue(204, $stDelRel, 'Owner deletes relation');

[$stDelObj] = handleDeleteWorkspaceObject($pdo, $tokenA, $noteId);
assertSameValue(204, $stDelObj, 'Owner deletes note object');
[$stAfterDel] = handleGetWorkspaceObject($pdo, $tokenA, $noteId);
assertSameValue(404, $stAfterDel, 'Deleted object is no longer retrievable');

// 8. Cross-user projectId cannot be linked and deleting project clears child projectId
[$stCrossProj, $crossChild] = handleCreateWorkspaceObject($pdo, $tokenB, [
    'kind' => 'note',
    'projectId' => $projectId,
    'title' => 'User B isolated note',
    'data' => ['blocks' => []],
]);
assertSameValue(201, $stCrossProj, 'User B note created');
assertSameValue(null, $crossChild['projectId'] ?? null, 'Cross-user projectId is nullified');

[$stDelProj] = handleDeleteWorkspaceObject($pdo, $tokenA, $projectId);
assertSameValue(204, $stDelProj, 'Owner deletes project');
[$stIdeAfterProjDel, $ideAfterProjDel] = handleGetWorkspaceObject($pdo, $tokenA, $ideId);
assertSameValue(200, $stIdeAfterProjDel, 'Child IDE survives project deletion');
assertSameValue(null, $ideAfterProjDel['projectId'] ?? null, 'Deleted projectId is cleared on child IDE');

echo "Workspace PHP tests: {$passed} passed, {$failed} failed.\n";
exit($failed > 0 ? 1 : 0);
