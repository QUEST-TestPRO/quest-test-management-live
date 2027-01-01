<?php
// Register, login, new code, log out, and "who am I". Every answer is JSON.
declare(strict_types=1);
require __DIR__ . '/lib.php';

function answer(int $status, array $data): void {
    http_response_code($status);
    header('Content-Type: application/json; charset=utf-8');
    echo json_encode($data, JSON_UNESCAPED_UNICODE);
    exit;
}
function refuse(int $status, string $message): void { answer($status, ['ok' => false, 'message' => $message]); }

function text_field(array $in, string $key, string $label, int $min, int $max): string {
    $v = $in[$key] ?? '';
    $v = is_string($v) ? trim((string)preg_replace('/[\x00-\x1F\x7F\s]+/u', ' ', $v)) : '';
    $n = preg_match_all('/./u', $v);
    if ($n < $min || $n > $max) refuse(422, $label);
    return $v;
}
function email_field(array $in): string {
    $v = is_string($in['email'] ?? null) ? strtolower(trim($in['email'])) : '';
    if (strlen($v) > 190 || !filter_var($v, FILTER_VALIDATE_EMAIL)) refuse(422, 'Enter a valid email address.');
    return $v;
}
/** Limits how many emails go out: per address, per network and in total, so the hosting limit of 200 an hour is never reached.
    A whole training class shares one network address, so the network limits leave room for about 100 people. */
function allow_mail(string $email, string $ip): void {
    if (!quest_allow("mail-ip:$ip", 120, 3600) || !quest_allow("mail-to:$email", 5, 3600) || !quest_allow('mail-all', 150, 3600))
        refuse(429, 'Too many codes were requested. Please wait an hour and try again.');
}

try {
    $action = $_GET['action'] ?? '';
    $ip = $_SERVER['REMOTE_ADDR'] ?? '';
    if ($action === 'me') {
        $user = quest_user();
        answer(200, ['ok' => true, 'user' => $user ? ['name' => $user['name'], 'admin' => (bool)$user['is_admin']] : null]);
    }
    if ($action === 'stats') {
        $user = quest_user();
        if (!$user || !$user['is_admin']) refuse(403, 'Only QUEST admins can see this.');
        require __DIR__ . '/stats.php';
        $days = (int)($_GET['days'] ?? 30);
        answer(200, ['ok' => true, 'loginOn' => quest_login_on()] + quest_stats(in_array($days, [7, 30, 90, 365], true) ? $days : 30));
    }
    // A page on another website cannot send this header, so it cannot act for a logged-in user.
    if ($_SERVER['REQUEST_METHOD'] !== 'POST' || ($_SERVER['HTTP_X_QUEST'] ?? '') !== '1') refuse(405, 'This request is not allowed.');
    $in = json_decode((string)file_get_contents('php://input', false, null, 0, 10000), true);
    if (!is_array($in)) $in = [];

    if ($action === 'switch') {
        $user = quest_user();
        if (!$user || !$user['is_admin']) refuse(403, 'Only QUEST admins can do this.');
        if (!is_bool($in['on'] ?? null)) refuse(422, 'Choose on or off.');
        if (!quest_switch_login($in['on'])) refuse(500, 'The change could not be saved.');
        answer(200, ['ok' => true, 'loginOn' => quest_login_on()]);
    }
    if ($action === 'register') {
        $name = text_field($in, 'name', 'Enter your full name.', 2, 100);
        $email = email_field($in);
        $company = text_field($in, 'company', 'Enter your company.', 2, 120);
        $role = $in['role'] ?? '';
        if (!in_array($role, QUEST_ROLES, true)) refuse(422, 'Choose your job role.');
        if (($in['privacy'] ?? false) !== true) refuse(422, 'Please agree to the privacy notice.');
        allow_mail($email, $ip);
        // An account already in use keeps its details. Only its owner can read the email, so the answer does not reveal it exists.
        quest_run("INSERT INTO quest_users (name, email, company, job_role, privacy_version, privacy_accepted_at, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)
            ON DUPLICATE KEY UPDATE name = IF(status = 'pending', VALUES(name), name), company = IF(status = 'pending', VALUES(company), company),
            job_role = IF(status = 'pending', VALUES(job_role), job_role)",
            [$name, $email, $company, $role, QUEST_PRIVACY_VERSION, quest_time(), quest_time()]);
    } elseif ($action === 'code') {
        $email = email_field($in);
        allow_mail($email, $ip);
    } elseif ($action === 'login') {
        $email = email_field($in);
        $code = is_string($in['code'] ?? null) ? (string)preg_replace('/[^A-Z0-9]/', '', strtoupper($in['code'])) : '';
        if (!quest_allow("login:$email:$ip", 6, 900) || !quest_allow("login-ip:$ip", 400, 900) || !quest_allow("login-email:$email", 60, 3600))
            refuse(429, 'Too many tries. Please wait 15 minutes and try again.');
        $user = quest_run('SELECT * FROM quest_users WHERE email = ?', [$email])->fetch() ?: null;
        $isNew = null;
        foreach ($user ? quest_run('SELECT id, code_hash FROM quest_codes WHERE user_id = ? AND expires_at > ? ORDER BY id DESC LIMIT 5', [$user['id'], quest_time()])->fetchAll() : [] as $sent)
            if (password_verify($code, $sent['code_hash'])) { $isNew = $sent; break; }
        // Without an account a code is still checked, so a quick answer does not reveal who is registered.
        if (!$isNew && !password_verify($code, $user['code_hash'] ?? '$2y$10$kcz8OaVzdd7c.bscfXyPbORXV//1ZhIH42d.nPdE7yqhASeMCUVd2'))
            refuse(401, 'The email or the code is not right. Each email address has its own code. Use the newest code sent to this address, or register if this address is new to QUEST.');
        if ($user['status'] === 'blocked') refuse(403, 'This account is paused. Please contact TestPRO.');
        if ($isNew) {
            quest_run("UPDATE quest_users SET code_hash = ?, status = 'active', confirmed_at = COALESCE(confirmed_at, ?) WHERE id = ?",
                [$isNew['code_hash'], quest_time(), $user['id']]);
            quest_run('DELETE FROM quest_codes WHERE user_id = ? AND id <= ?', [$user['id'], $isNew['id']]);
            quest_run('DELETE FROM quest_sessions WHERE user_id = ?', [$user['id']]); // the replaced code may have been seen by someone else
        }
        $admin = hash_equals(strtolower(quest_config()['admin_email']), $email) ? 1 : (int)$user['is_admin'];
        quest_run('UPDATE quest_users SET last_login_at = ?, is_admin = ? WHERE id = ?', [quest_time(), $admin, $user['id']]);
        quest_run('DELETE FROM quest_attempts WHERE bucket = ?', [hash('sha256', "login:$email:$ip")]);
        quest_start_session((int)$user['id'], ($in['stay'] ?? false) === true);
        answer(200, ['ok' => true]);
    } elseif ($action === 'logout') {
        $token = $_COOKIE[QUEST_COOKIE] ?? '';
        if (is_string($token) && $token !== '') quest_run('DELETE FROM quest_sessions WHERE token_hash = ?', [hash('sha256', $token)]);
        quest_set_cookie('', 1);
        answer(200, ['ok' => true]);
    } else {
        refuse(404, 'Unknown request.');
    }

    // Register and new code both end here.
    $user = quest_run("SELECT id FROM quest_users WHERE email = ? AND status <> 'blocked'", [$email])->fetch();
    if ($user && !quest_send_code((int)$user['id'], $email)) refuse(502, 'The email could not be sent. Please try again in a few minutes.');
    answer(200, ['ok' => true]);
} catch (Throwable $e) {
    error_log('QUEST accounts: ' . $e->getMessage());
    refuse(503, 'QUEST accounts are not available right now. Please try again in a few minutes.');
}
