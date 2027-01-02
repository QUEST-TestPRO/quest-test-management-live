<?php
// The admin dashboard. The page holds no numbers itself: admin.js asks api.php, which checks the admin again.
declare(strict_types=1);
require __DIR__ . '/lib.php';
try {
    $user = quest_user();
} catch (Throwable $e) {
    error_log('QUEST accounts: ' . $e->getMessage());
    http_response_code(503);
    exit('QUEST is not available right now. Please try again in a few minutes.');
}
if (!$user) {
    header('Location: login.html?next=account%2Fadmin.php', true, 302);
    exit;
}
if (!$user['is_admin']) {
    http_response_code(403);
    exit('Only QUEST admins can open this page.');
}
?>
<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Admin dashboard | QUEST - TestPRO</title>
<link rel="icon" type="image/svg+xml" href="../assets/favicon.svg"><link rel="stylesheet" href="account.css"><link rel="stylesheet" href="admin.css">
<script src="request.js" defer></script><script src="account.js" defer></script><script src="admin.js" defer></script>
</head>
<body>
<header><a href="../index.html"><img src="../assets/quest-logo-v1.webp" alt="QUEST, powered by TestPRO"></a></header>
<main class="dash">
<div class="top"><div><h1>Admin dashboard</h1><p id="since" class="lead"></p></div>
<div class="range" role="group" aria-label="Period"><button type="button" data-days="7">7 days</button><button type="button" data-days="30">30 days</button><button type="button" data-days="90">90 days</button><button type="button" data-days="365">12 months</button></div></div>
<p id="message" class="message" role="alert"></p>
<div id="content" hidden>
<section class="card switch"><p id="loginState"></p><button type="button" id="loginSwitch"></button></section>
<h2>Registered users</h2><div class="tiles" id="memberTiles"></div>
<section class="card"><h3>Visits by registered users</h3><div class="chart" id="visitsChart"></div></section>
<div class="three"><section class="card"><h3>Top pages <small>times opened</small></h3><div id="pages"></div></section><section class="card"><h3>Where they came from <small>visits</small></h3><div id="sources"></div></section><section class="card"><h3>Device <small>visits</small></h3><div id="devices"></div></section></div>
<h2>Visitors without login</h2><p class="lead">These numbers are less exact. They can include robots, and a browser that does not keep cookies counts as a new visitor on each page.</p><div class="tiles" id="guestTiles"></div>
<h2>Registrations</h2><div class="tiles" id="userTiles"></div>
<section class="card"><h3>New registrations</h3><div class="chart" id="joinChart"></div></section>
<section class="card"><h3>Latest registrations</h3><div class="scroll"><table id="recent"></table></div></section>
<h2>Activity</h2><div class="tiles" id="activityTiles"></div>
<details class="card"><summary>Numbers by date</summary><div class="scroll"><table id="table"></table></div></details>
</div>
</main>
</body>
</html>
