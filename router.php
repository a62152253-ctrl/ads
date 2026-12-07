<?php

declare(strict_types=1);

header('X-Content-Type-Options: nosniff');
header('X-Frame-Options: SAMEORIGIN');
header('Referrer-Policy: strict-origin-when-cross-origin');

$uriPath = parse_url((string) ($_SERVER['REQUEST_URI'] ?? '/'), PHP_URL_PATH) ?: '/';

// Route API requests to PHP backend
if (str_starts_with($uriPath, '/api/')) {
    require __DIR__ . '/api/index.php';
    return true;
}

// Reverse-proxy /ollama-local/* to local Ollama daemon (prevents CORS and avoids SPA HTML fallback)
if (str_starts_with($uriPath, '/ollama-local/')) {
    $ollamaTargetPath = substr($uriPath, strlen('/ollama-local'));
    $query = $_SERVER['QUERY_STRING'] ?? '';
    $targetUrl = 'http://127.0.0.1:11434' . $ollamaTargetPath . ($query !== '' ? '?' . $query : '');
    $method = strtoupper((string) ($_SERVER['REQUEST_METHOD'] ?? 'GET'));
    $rawBody = $method === 'GET' || $method === 'HEAD' ? '' : (string) file_get_contents('php://input');

    $respBody = false;
    $respStatus = 502;
    $respCt = 'application/json; charset=utf-8';

    if (function_exists('curl_init')) {
        $ch = curl_init($targetUrl);
        if ($ch !== false) {
            curl_setopt($ch, CURLOPT_CUSTOMREQUEST, $method);
            curl_setopt($ch, CURLOPT_RETURNTRANSFER, true);
            curl_setopt($ch, CURLOPT_CONNECTTIMEOUT, 2);
            curl_setopt($ch, CURLOPT_TIMEOUT, 60);
            if ($rawBody !== '') {
                curl_setopt($ch, CURLOPT_POSTFIELDS, $rawBody);
                curl_setopt($ch, CURLOPT_HTTPHEADER, ['Content-Type: application/json']);
            }
            $out = curl_exec($ch);
            $code = (int) curl_getinfo($ch, CURLINFO_HTTP_CODE);
            $ct = (string) curl_getinfo($ch, CURLINFO_CONTENT_TYPE);
            curl_close($ch);
            if ($out !== false && $code > 0) {
                $respBody = (string) $out;
                $respStatus = $code;
                if ($ct !== '') $respCt = $ct;
            }
        }
    } else {
        $opts = [
            'http' => [
                'method' => $method,
                'header' => $rawBody !== '' ? "Content-Type: application/json\r\n" : '',
                'content' => $rawBody,
                'timeout' => 15,
                'ignore_errors' => true,
            ],
        ];
        $ctx = stream_context_create($opts);
        $out = @file_get_contents($targetUrl, false, $ctx);
        if ($out !== false) {
            $respBody = $out;
            $respStatus = 200;
            if (isset($http_response_header[0]) && preg_match('/\s(\d{3})\b/', $http_response_header[0], $m)) {
                $respStatus = (int) $m[1];
            }
        }
    }

    if ($respBody === false) {
        http_response_code(502);
        header('Content-Type: application/json; charset=utf-8');
        echo json_encode(['error' => 'Local Ollama daemon unreachable on 127.0.0.1:11434']);
        return true;
    }

    http_response_code($respStatus);
    header('Content-Type: ' . $respCt);
    echo $respBody;
    return true;
}

// Block direct access to internal storage, test scripts, archives, PHP sources, DB files, or dotfiles
if (
    preg_match('#^/(storage|tests|node_modules|src)(/|$)#', $uriPath)
    || str_contains($uriPath, '/.')
    || preg_match('/\.(php|sqlite|db|sql|log|zip|bak|env|ts|tsx|mjs|map)$/i', $uriPath)
) {
    http_response_code(404);
    header('Content-Type: text/plain; charset=utf-8');
    echo 'Not found';
    return true;
}

$distDir = realpath(__DIR__ . '/dist');
$rootDir = realpath(__DIR__);
$serveRoot = ($distDir !== false && is_file($distDir . DIRECTORY_SEPARATOR . 'index.html'))
    ? $distDir
    : $rootDir;
$rootPrefix = $serveRoot !== false ? rtrim($serveRoot, DIRECTORY_SEPARATOR) . DIRECTORY_SEPARATOR : '';
$filePath = $serveRoot !== false ? realpath($serveRoot . $uriPath) : false;

if (
    $uriPath !== '/'
    && $filePath !== false
    && $rootPrefix !== ''
    && str_starts_with($filePath, $rootPrefix)
    && is_file($filePath)
) {
    $ext = strtolower(pathinfo($filePath, PATHINFO_EXTENSION));
    $mimeTypes = [
        'html' => 'text/html; charset=utf-8',
        'css' => 'text/css; charset=utf-8',
        'js' => 'application/javascript; charset=utf-8',
        'mjs' => 'application/javascript; charset=utf-8',
        'json' => 'application/json; charset=utf-8',
        'svg' => 'image/svg+xml',
        'png' => 'image/png',
        'jpg' => 'image/jpeg',
        'woff2' => 'font/woff2',
        'ico' => 'image/x-icon',
    ];

    if (isset($mimeTypes[$ext])) {
        header('Content-Type: ' . $mimeTypes[$ext]);
        if (str_starts_with($uriPath, '/assets/')) {
            header('Cache-Control: public, max-age=31536000, immutable');
        } elseif ($ext === 'html') {
            header('Cache-Control: no-cache');
        }
        readfile($filePath);
        return true;
    }

    return false;
}

// Do not fall back to index.html for missing asset files or internal directories
if (
    pathinfo($uriPath, PATHINFO_EXTENSION) !== ''
    || str_starts_with($uriPath, '/src/')
    || str_starts_with($uriPath, '/storage/')
    || str_starts_with($uriPath, '/tests/')
) {
    http_response_code(404);
    header('Content-Type: text/plain; charset=utf-8');
    echo 'Not found';
    return true;
}

$indexFile = $serveRoot !== false ? $serveRoot . DIRECTORY_SEPARATOR . 'index.html' : __DIR__ . '/index.html';
header('Content-Type: text/html; charset=utf-8');
header('Cache-Control: no-cache');
readfile($indexFile);
return true;
