<?php
// The numbers behind the admin dashboard. Used by api.php, after it has checked that the user is an admin.
declare(strict_types=1);

// The views of 1 January 2027 are our own tests, most of them on the trial copy. They stay in the table and are left out of every number.
const QUEST_COUNT_FROM = '2027-01-02';
// The account used to test the emails, as a hash of its address. It is left out too.
const QUEST_NOT_TEST = "SHA2(email, 256) <> 'fe281cbf319542356f0ea0a9e87026da3b995ecaa2018d8ff0e8e28dd563915b'";

function quest_stats(int $days): array {
    $from = quest_day(1 - $days);
    $before = quest_day(1 - 2 * $days);
    $real = " v.day >= '" . QUEST_COUNT_FROM . "' ";
    // A browser that has ever logged in belongs to a registered user, also for the pages it opened before the login.
    $views = "quest_views v LEFT JOIN (SELECT DISTINCT v.visitor FROM quest_views v WHERE v.user_id IS NOT NULL AND $real) m ON m.visitor = v.visitor";
    $member = ' AND m.visitor IS NOT NULL ';
    $guest = ' AND m.visitor IS NULL ';
    $one = function (string $sql, array $values = []): int { return (int)quest_run($sql, $values)->fetchColumn(); };
    $traffic = function (string $who, string $start, string $end) use ($views, $real): array {
        $r = quest_run("SELECT COUNT(DISTINCT v.user_id) people, COUNT(DISTINCT v.visitor) visitors, COALESCE(SUM(v.new_visit), 0) visits, COUNT(*) pages
            FROM $views WHERE $real $who AND v.day >= ? AND v.day < ?", [$start, $end])->fetch();
        return array_map('intval', $r);
    };
    $seen = function (string $day) use ($one, $real): int {
        return $one("SELECT COUNT(DISTINCT v.user_id) FROM quest_views v WHERE $real AND v.day >= ?", [$day]);
    };
    $top = function (string $what, string $who, string $more) use ($views, $real, $from): array {
        return quest_run("SELECT $what name, COUNT(*) count FROM $views WHERE $real $who AND v.day >= ? $more", [$from])->fetchAll();
    };
    $daily = function (string $who) use ($views, $real, $from): array {
        return quest_run("SELECT v.day, SUM(v.new_visit) FROM $views WHERE $real $who AND v.day >= ? GROUP BY v.day", [$from])->fetchAll(PDO::FETCH_KEY_PAIR);
    };

    // Registrations are stored in UTC and shown by the date in Cairo.
    $cairo = new DateTimeZone('Africa/Cairo');
    $utc = new DateTimeZone('UTC');
    $local = function (string $time) use ($cairo, $utc): string {
        return (new DateTimeImmutable($time, $utc))->setTimezone($cairo)->format('Y-m-d');
    };
    $start = (new DateTimeImmutable($before, $cairo))->setTimezone($utc)->format('Y-m-d H:i:s');
    $joined = [];
    foreach (quest_run('SELECT created_at FROM quest_users WHERE created_at >= ? AND ' . QUEST_NOT_TEST, [$start]) as $r) {
        $day = $local($r['created_at']);
        $joined[$day] = ($joined[$day] ?? 0) + 1;
    }
    $visits = $daily($member);
    $guestVisits = $daily($guest);
    $series = [];
    $new = $newBefore = 0;
    for ($i = 1 - $days; $i <= 0; $i++) {
        $day = quest_day($i);
        $series[] = ['day' => $day, 'visits' => (int)($visits[$day] ?? 0), 'guestVisits' => (int)($guestVisits[$day] ?? 0), 'registrations' => $joined[$day] ?? 0];
        $new += $joined[$day] ?? 0;
        $newBefore += $joined[quest_day($i - $days)] ?? 0;
    }
    $status = quest_run('SELECT status, COUNT(*) FROM quest_users WHERE ' . QUEST_NOT_TEST . ' GROUP BY status')->fetchAll(PDO::FETCH_KEY_PAIR);
    $since = quest_run("SELECT MIN(v.day) FROM quest_views v WHERE $real")->fetchColumn() ?: null;
    $recent = [];
    foreach (quest_run('SELECT name, email, company, job_role, status, created_at FROM quest_users WHERE ' . QUEST_NOT_TEST . ' ORDER BY created_at DESC, id DESC LIMIT 10') as $r)
        $recent[] = ['day' => $local($r['created_at'])] + $r;

    return [
        'days' => $days,
        'since' => $since,
        'members' => $traffic($member, $from, quest_day(1)),
        'guests' => $traffic($guest, $from, quest_day(1)),
        // Only a full earlier period is a fair comparison.
        'membersBefore' => $since !== null && $since <= $before ? $traffic($member, $before, $from) : null,
        'guestsBefore' => $since !== null && $since <= $before ? $traffic($guest, $before, $from) : null,
        'series' => $series,
        'pages' => $top('v.page', $member, 'GROUP BY v.page ORDER BY count DESC, v.page LIMIT 10'),
        'sources' => $top('v.source', $member, 'AND v.new_visit = 1 GROUP BY v.source ORDER BY count DESC, v.source LIMIT 8'),
        'devices' => $top('v.device', $member, 'AND v.new_visit = 1 GROUP BY v.device ORDER BY count DESC'),
        'users' => [
            'total' => array_sum($status),
            'confirmed' => (int)($status['active'] ?? 0),
            'waiting' => (int)($status['pending'] ?? 0),
            'paused' => (int)($status['blocked'] ?? 0),
            'new' => $new,
            'newBefore' => $since !== null && $since <= $before ? $newBefore : null,
            'today' => $seen(quest_day()),
            'week' => $seen(quest_day(-6)),
            'month' => $seen(quest_day(-29)),
            'quiet' => $one("SELECT COUNT(*) FROM quest_users u WHERE status = 'active' AND last_login_at < ?
                AND NOT EXISTS (SELECT 1 FROM quest_views v WHERE v.user_id = u.id AND v.day >= ?)", [quest_time(-30 * 86400), quest_day(-29)]),
        ],
        'recent' => $recent,
    ];
}
