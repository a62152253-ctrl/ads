<?php

declare(strict_types=1);

return [
    'db_path' => __DIR__ . '/../storage/auth.sqlite',
    'token_ttl_default' => 86400,       // 24 hours
    'token_ttl_remember' => 604800,     // 7 days
    'cors_origin' => '*',
    'max_body_bytes' => 8388608,        // 8 MB
    'login_max_attempts' => 10,
    'login_window_seconds' => 900,      // 15 minutes
];
