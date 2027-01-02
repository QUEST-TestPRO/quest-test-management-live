<?php
// Accounts for QUEST: settings, database, codes, sessions and mail. Used by api.php and gate.php only.
declare(strict_types=1);

const QUEST_COOKIE = 'quest_session';
const QUEST_VISITOR_COOKIE = 'quest_visitor';
const QUEST_ROLES = ['Tester', 'Senior tester', 'Test lead', 'Test manager', 'Test automation engineer', 'Business analyst', 'Developer', 'Project or product manager', 'Student', 'Other'];
const QUEST_PRIVACY_VERSION = '2027-01-01';

function quest_config(): array {
    static $config = null;
    if ($config === null) {
        $file = __DIR__ . '/config.php'; // written by the upload, never kept in the repository
        if (!is_file($file)) throw new RuntimeException('QUEST settings file is missing.');
        $config = require $file;
    }
    return $config;
}

function quest_db(): PDO {
    static $db = null;
    if ($db !== null) return $db;
    $c = quest_config();
    $db = new PDO('mysql:host=' . $c['db_host'] . ';dbname=' . $c['db_name'] . ';charset=utf8mb4', $c['db_user'], $c['db_password'], [
        PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION,
        PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC,
        PDO::ATTR_EMULATE_PREPARES => false,
        PDO::ATTR_TIMEOUT => 4,
    ]);
    try {
        $db->query('SELECT 1 FROM quest_views LIMIT 1');
    } catch (PDOException $e) {
        if ($e->getCode() !== '42S02') throw $e; // anything but "table not found"
        quest_create_tables($db);
    }
    return $db;
}

function quest_create_tables(PDO $db): void {
    $end = ' ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci';
    $db->exec("CREATE TABLE IF NOT EXISTS quest_users (
        id INT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
        name VARCHAR(100) NOT NULL,
        email VARCHAR(190) NOT NULL UNIQUE,
        company VARCHAR(120) NOT NULL,
        job_role VARCHAR(60) NOT NULL,
        status ENUM('pending','active','blocked') NOT NULL DEFAULT 'pending',
        is_admin TINYINT(1) NOT NULL DEFAULT 0,
        code_hash VARCHAR(255) NULL,
        new_code_hash VARCHAR(255) NULL,
        new_code_expires DATETIME NULL,
        privacy_version VARCHAR(20) NOT NULL,
        privacy_accepted_at DATETIME NOT NULL,
        created_at DATETIME NOT NULL,
        confirmed_at DATETIME NULL,
        last_login_at DATETIME NULL)" . $end);
    $db->exec('CREATE TABLE IF NOT EXISTS quest_sessions (
        token_hash CHAR(64) NOT NULL PRIMARY KEY,
        user_id INT UNSIGNED NOT NULL,
        created_at DATETIME NOT NULL,
        expires_at DATETIME NOT NULL,
        KEY user_id (user_id),
        CONSTRAINT quest_sessions_user FOREIGN KEY (user_id) REFERENCES quest_users (id) ON DELETE CASCADE)' . $end);
    $db->exec('CREATE TABLE IF NOT EXISTS quest_attempts (
        id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
        bucket CHAR(64) NOT NULL,
        at DATETIME NOT NULL,
        KEY bucket_at (bucket, at))' . $end);
    // Codes that were emailed and not used yet. Each stays good for a day, so an earlier email still works after asking twice.
    $db->exec('CREATE TABLE IF NOT EXISTS quest_codes (
        id INT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
        user_id INT UNSIGNED NOT NULL,
        code_hash VARCHAR(255) NOT NULL,
        expires_at DATETIME NOT NULL,
        KEY user_id (user_id),
        CONSTRAINT quest_codes_user FOREIGN KEY (user_id) REFERENCES quest_users (id) ON DELETE CASCADE)' . $end);
    // The first version kept one unused code in quest_users.
    $db->exec('INSERT INTO quest_codes (user_id, code_hash, expires_at) SELECT id, new_code_hash, new_code_expires FROM quest_users WHERE new_code_hash IS NOT NULL');
    $db->exec('UPDATE quest_users SET new_code_hash = NULL, new_code_expires = NULL WHERE new_code_hash IS NOT NULL');
    // One row for each page opened. "visitor" is a random number kept in the visitor's browser, "day" is the date in Cairo.
    $db->exec("CREATE TABLE IF NOT EXISTS quest_views (
        id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
        at DATETIME NOT NULL,
        day DATE NOT NULL,
        page VARCHAR(100) NOT NULL,
        visitor CHAR(32) NOT NULL,
        user_id INT UNSIGNED NULL,
        new_visit TINYINT(1) NOT NULL,
        device ENUM('computer','phone','tablet') NOT NULL,
        source VARCHAR(100) NOT NULL DEFAULT '',
        KEY day (day),
        KEY visitor_at (visitor, at),
        KEY user_day (user_id, day),
        CONSTRAINT quest_views_user FOREIGN KEY (user_id) REFERENCES quest_users (id) ON DELETE SET NULL)" . $end);
}

function quest_run(string $sql, array $values = []): PDOStatement {
    $q = quest_db()->prepare($sql);
    $q->execute($values);
    return $q;
}

// Login can be switched off from the dashboard. A file remembers it, so it still counts when the database is down, and uploads leave it alone.
const QUEST_LOGIN_OFF = __DIR__ . '/login-off';
function quest_login_on(): bool { clearstatcache(true, QUEST_LOGIN_OFF); return !is_file(QUEST_LOGIN_OFF); }
function quest_switch_login(bool $on): bool {
    if ($on) return quest_login_on() || unlink(QUEST_LOGIN_OFF);
    return file_put_contents(QUEST_LOGIN_OFF, quest_time()) !== false;
}

/** UTC time, moved by a number of seconds. */
function quest_time(int $seconds = 0): string { return gmdate('Y-m-d H:i:s', time() + $seconds); }

/** Counts one attempt, and says whether it is still within the limit. Addresses are kept only as a hash, for one day. */
function quest_allow(string $what, int $max, int $seconds): bool {
    $bucket = hash('sha256', $what);
    if (random_int(1, 50) === 1) {
        quest_run('DELETE FROM quest_attempts WHERE at < ?', [quest_time(-86400)]);
        quest_run('DELETE FROM quest_sessions WHERE expires_at < ?', [quest_time()]);
        quest_run('DELETE FROM quest_codes WHERE expires_at < ?', [quest_time()]);
        // People who registered but never used their code are forgotten after 30 days.
        quest_run("DELETE FROM quest_users WHERE status = 'pending' AND created_at < ?", [quest_time(-30 * 86400)]);
    }
    quest_run('INSERT INTO quest_attempts (bucket, at) VALUES (?, ?)', [$bucket, quest_time()]);
    return (int)quest_run('SELECT COUNT(*) FROM quest_attempts WHERE bucket = ? AND at > ?', [$bucket, quest_time(-$seconds)])->fetchColumn() <= $max;
}

function quest_is_https(): bool {
    return (!empty($_SERVER['HTTPS']) && $_SERVER['HTTPS'] !== 'off') || ($_SERVER['HTTP_X_FORWARDED_PROTO'] ?? '') === 'https';
}

function quest_set_cookie(string $value, int $expires): void {
    setcookie(QUEST_COOKIE, $value, ['expires' => $expires, 'path' => '/', 'secure' => quest_is_https(), 'httponly' => true, 'samesite' => 'Lax']);
}

/** The logged-in user, or null. */
function quest_user(): ?array {
    $token = $_COOKIE[QUEST_COOKIE] ?? '';
    if (!is_string($token) || !preg_match('/^[a-f0-9]{64}$/', $token)) return null;
    $user = quest_run("SELECT u.id, u.name, u.email, u.is_admin FROM quest_sessions s JOIN quest_users u ON u.id = s.user_id
        WHERE s.token_hash = ? AND s.expires_at > ? AND u.status = 'active'", [hash('sha256', $token), quest_time()])->fetch();
    return $user ?: null;
}

function quest_start_session(int $userId, bool $stay): void {
    $token = bin2hex(random_bytes(32));
    $seconds = $stay ? 30 * 86400 : 12 * 3600;
    quest_run('INSERT INTO quest_sessions (token_hash, user_id, created_at, expires_at) VALUES (?, ?, ?, ?)',
        [hash('sha256', $token), $userId, quest_time(), quest_time($seconds)]);
    quest_set_cookie($token, $stay ? time() + $seconds : 0);
}

/** The date in Cairo, moved by a number of days. */
function quest_day(int $days = 0): string {
    return (new DateTimeImmutable('now', new DateTimeZone('Africa/Cairo')))->modify("$days days")->format('Y-m-d');
}

/** Counts one opened page. A visit ends after 30 minutes without opening a page. Never call it after output has started. */
function quest_count_view(string $page, ?array $user): void {
    if (substr(quest_config()['site_url'], -7) === '/trial/') return; // the trial copy shares the database, and is only for our own tests
    $agent = $_SERVER['HTTP_USER_AGENT'] ?? '';
    if (($_SERVER['REQUEST_METHOD'] ?? '') !== 'GET' || isset($_SERVER['HTTP_SEC_PURPOSE']) || $agent === ''
        || preg_match('/bot|crawl|spider|slurp|preview|monitor|headless|curl|wget|python|scan/i', $agent)) return;
    $visitor = $_COOKIE[QUEST_VISITOR_COOKIE] ?? '';
    if (!is_string($visitor) || !preg_match('/^[a-f0-9]{32}$/', $visitor)) $visitor = bin2hex(random_bytes(16));
    setcookie(QUEST_VISITOR_COOKIE, $visitor, ['expires' => time() + 365 * 86400, 'path' => '/', 'secure' => quest_is_https(), 'httponly' => true, 'samesite' => 'Lax']);
    $new = !quest_run('SELECT 1 FROM quest_views WHERE visitor = ? AND at > ? LIMIT 1', [$visitor, quest_time(-1800)])->fetchColumn();
    $device = preg_match('/iPad|Tablet|Android(?!.*Mobile)/i', $agent) ? 'tablet' : (preg_match('/Mobi|iPhone|Android/i', $agent) ? 'phone' : 'computer');
    $from = strtolower((string)parse_url($_SERVER['HTTP_REFERER'] ?? '', PHP_URL_HOST));
    $own = strtolower((string)parse_url(quest_config()['site_url'], PHP_URL_HOST));
    $source = $new && $from !== $own ? substr((string)preg_replace('/^www\./', '', $from), 0, 100) : '';
    quest_run('INSERT INTO quest_views (at, day, page, visitor, user_id, new_visit, device, source) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
        [quest_time(), quest_day(), $page, $visitor, $user['id'] ?? null, (int)$new, $device, $source]);
    if (random_int(1, 500) === 1) quest_run('DELETE FROM quest_views WHERE day < ?', [quest_day(-760)]);
}

function quest_new_code(): string {
    // Digits only, because letters such as V and Y were misread. The limits on wrong tries in api.php make guessing 8 digits hopeless.
    return str_pad((string)random_int(0, 99999999), 8, '0', STR_PAD_LEFT);
}

/** Makes a new code and emails it. Earlier codes keep working until a newer one is used, so nobody can lock a user out by asking for codes. */
function quest_send_code(int $userId, string $email): bool {
    $code = quest_new_code();
    quest_run('INSERT INTO quest_codes (user_id, code_hash, expires_at) VALUES (?, ?, ?)',
        [$userId, password_hash($code, PASSWORD_DEFAULT), quest_time(86400)]);
    $from = quest_config()['mail_from'];
    // The part after # stays in the browser: it fills in the form and is never sent to a server or kept in a log.
    $link = quest_config()['site_url'] . 'account/login.html#email=' . rawurlencode($email) . '&code=' . $code;
    $text = "Your QUEST login code is:\r\n\r\n    " . substr($code, 0, 4) . '-' . substr($code, 4) . "\r\n\r\nfor $email\r\n\r\n"
        . "On another computer, type this email and code on the QUEST login page.\r\n"
        . "On this device, open this link, then press Log in. Both are already filled in:\r\n$link\r\n\r\n"
        . "This code works only with this email address.\r\n"
        . "Use it within 24 hours the first time. After that, keep it: it is your code for every login.\r\n\r\n"
        . "If you did not ask for this, ignore this email.\r\n\r\nQUEST, powered by TestPRO\r\n";
    // Many mail apps do not make a link out of plain text, so the same message is also sent as HTML with a button.
    $e = function (string $v): string { return htmlspecialchars($v, ENT_QUOTES, 'UTF-8'); };
    $html = '<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Your QUEST login code</title></head>'
        . '<body style="margin:0;padding:12px;background:#f5f7fa;font-family:Segoe UI,Arial,sans-serif;font-size:16px;line-height:1.5;color:#182638">'
        . '<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center">'
        . '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:480px;background:#ffffff;border:1px solid #e3e9f0"><tr><td style="padding:24px 20px">'
        // The code comes first and large: many people read it on a phone and type it on a laptop.
        . '<p style="margin:0 0 4px;text-align:center">Your QUEST login code</p>'
        . '<p style="margin:0 0 4px;text-align:center;font-family:Consolas,Menlo,monospace;font-size:38px;line-height:1.3;font-weight:bold;white-space:nowrap;color:#0b1728">' . substr($code, 0, 4) . '-' . substr($code, 4) . '</p>'
        . '<p style="margin:0 0 20px;text-align:center;word-break:break-word">for <b>' . $e($email) . '</b></p>'
        . '<p style="margin:0 0 20px"><b>On another computer?</b> Type this email and code on the QUEST login page there.</p>'
        . '<p style="margin:0 0 10px"><b>On this device?</b> Press the button, then press Log in. Both are already filled in.</p>'
        . '<table role="presentation" cellpadding="0" cellspacing="0" width="100%" style="margin:0 0 24px"><tr><td align="center" bgcolor="#b8480a" style="border-radius:8px"><a href="' . $e($link) . '" style="display:block;padding:14px 20px;color:#ffffff;font-weight:bold;text-decoration:none">Log in to QUEST</a></td></tr></table>'
        . '<p style="margin:0 0 20px;font-size:14px">If the button does not open, copy this address into your browser:<br><a href="' . $e($link) . '" style="color:#a64208;word-break:break-all">' . $e($link) . '</a></p>'
        . '<p style="margin:0;font-size:14px;color:#55657a">This code works only with this email address. Use it within 24 hours the first time. After that, keep it: it is your code for every login.<br><br>If you did not ask for this, ignore this email.<br><br>QUEST, powered by TestPRO</p>'
        . '</td></tr></table></td></tr></table></body></html>';
    $mark = 'quest-' . bin2hex(random_bytes(12));
    $part = function (string $type, string $body) use ($mark): string {
        return "--$mark\r\nContent-Type: $type; charset=UTF-8\r\nContent-Transfer-Encoding: quoted-printable\r\n\r\n" . quoted_printable_encode($body) . "\r\n";
    };
    return mail($email, 'Your QUEST login code', $part('text/plain', $text) . $part('text/html', $html) . "--$mark--\r\n", implode("\r\n", [
        'From: QUEST <' . $from . '>', 'MIME-Version: 1.0', 'Content-Type: multipart/alternative; boundary="' . $mark . '"', 'Auto-Submitted: auto-generated',
    ]), '-f' . $from);
}
