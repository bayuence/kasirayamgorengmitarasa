<?php
header('Content-Type: application/json; charset=utf-8');
header('Access-Control-Allow-Origin: *');
header('Access-Control-Allow-Methods: POST, OPTIONS');
header('Access-Control-Allow-Headers: Authorization, Content-Type, Accept');

if ($_SERVER['REQUEST_METHOD'] === 'OPTIONS') {
    http_response_code(204);
    exit;
}

if ($_SERVER['REQUEST_METHOD'] !== 'POST') {
    http_response_code(405);
    echo json_encode(['ok' => false, 'message' => 'Method not allowed']);
    exit;
}

$expectedToken = 'donattour-kasir-2026-rahasia';
$authHeader = $_SERVER['HTTP_AUTHORIZATION'] ?? $_SERVER['REDIRECT_HTTP_AUTHORIZATION'] ?? '';
if (strpos($authHeader, 'Bearer ') !== 0 || substr($authHeader, 7) !== $expectedToken) {
    http_response_code(401);
    echo json_encode(['ok' => false, 'message' => 'Unauthorized']);
    exit;
}

$raw = file_get_contents('php://input');
$body = json_decode($raw, true);
if (!is_array($body) || empty($body['sql'])) {
    http_response_code(400);
    echo json_encode(['ok' => false, 'message' => 'Invalid JSON body']);
    exit;
}

$sql = trim($body['sql']);
$params = isset($body['params']) && is_array($body['params']) ? $body['params'] : [];
$mode = isset($body['mode']) ? $body['mode'] : 'select';

try {
    $pdo = new PDO(
        'mysql:host=localhost;dbname=donattou_ayam;charset=utf8mb4',
        'donattou_ayam',
        '354.Mbahman+',
        [
            PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION,
            PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC,
        ]
    );

    $stmt = $pdo->prepare($sql);
    $stmt->execute($params);

    if ($mode === 'select') {
        $rows = $stmt->fetchAll();
        echo json_encode(['ok' => true, 'rows' => $rows]);
    } else {
        echo json_encode([
            'ok' => true,
            'affectedRows' => $stmt->rowCount(),
            'lastInsertId' => $pdo->lastInsertId(),
        ]);
    }
} catch (Throwable $e) {
    http_response_code(500);
    echo json_encode(['ok' => false, 'message' => $e->getMessage()]);
}
