<?php
// Serves QUEST pages. Tool pages need a login; the pages listed here are open to everyone.
declare(strict_types=1);
require __DIR__ . '/lib.php';

const QUEST_OPEN_PAGES = ['index.html', 'move-work.html'];

$page = is_string($_GET['page'] ?? null) && $_GET['page'] !== '' ? $_GET['page'] : 'index.html';
$file = dirname(__DIR__) . '/' . $page;
if (!preg_match('#^(?:[A-Za-z0-9_-]+/)*[A-Za-z0-9_-]+\.html$#D', $page) || !is_file($file)) {
    http_response_code(404);
    exit('Page not found.');
}
$up = str_repeat('../', substr_count($page, '/'));
$open = in_array($page, QUEST_OPEN_PAGES, true);
$user = null;
try {
    $user = quest_user();
    if ($open || $user) quest_count_view($page, $user);
} catch (Throwable $e) {
    error_log('QUEST accounts: ' . $e->getMessage());
    // A problem with counting must not close a page that is already allowed.
    if (!$open && !$user) {
        http_response_code(503);
        exit('QUEST is not available right now. Please try again in a few minutes.');
    }
}
if (!$open && !$user) {
    header('Location: ' . dirname($_SERVER['SCRIPT_NAME']) . '/login.html?next=' . rawurlencode($page), true, 302);
    exit;
}
header('Content-Type: text/html; charset=utf-8');
$html = (string)file_get_contents($file);
$script = '<script src="' . $up . 'account/request.js" defer></script><script src="' . $up . 'account/account.js" defer></script>';
$at = stripos($html, '<title>'); // every QUEST page has one, in its head
echo $at === false ? $html : substr($html, 0, $at) . $script . substr($html, $at);
