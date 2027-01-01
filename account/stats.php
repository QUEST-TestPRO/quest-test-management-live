<?php
// The numbers behind the admin dashboard. Used by api.php, after it has checked that the user is an admin.
declare(strict_types=1);

function quest_stats(int $days): array {
    $from = quest_day(1 - $days);
    $before = quest_day(1 - 2 * $days);
    $one = function (string $sql, array $values = []): int { return (int)quest_run($sql, $values)->fetchColumn(); };
    $traffic = function (string $start, string $end): array {
        $r = quest_run('SELECT COALESCE(SUM(new_visit), 0) visits, COUNT(DISTINCT visitor) visitors, COUNT(*) pages,
            COUNT(DISTINCT IF(user_id IS NULL, NULL, visitor)) members FROM quest_views WHERE day >= ? AND day < ?', [$start, $end])->fetch();
        return array_map('intval', $r);
    };
    $seen = function (string $day) use ($one): int {
        return $one('SELECT COUNT(DISTINCT user_id) FROM quest_views WHERE day >= ? AND user_id IS NOT NULL', [$day]);
    };

    // Registrations are stored in UTC and shown by the date in Cairo.
    $cairo = new DateTimeZone('Africa/Cairo');
    $utc = new DateTimeZone('UTC');
    $local = function (string $time) use ($cairo, $utc): string {
        return (new DateTimeImmutable($time, $utc))->setTimezone($cairo)->format('Y-m-d');
    };
    $start = (new DateTimeImmutable($before, $cairo))->setTimezone($utc)->format('Y-m-d H:i:s');
    $joined = [];
    foreach (quest_run('SELECT created_at FROM quest_users WHERE created_at >= ?', [$start]) as $r) {
        $day = $local($r['created_at']);
        $joined[$day] = ($joined[$day] ?? 0) + 1;
    }
    $visits = quest_run('SELECT day, SUM(new_visit) FROM quest_views WHERE day >= ? GROUP BY day', [$from])->fetchAll(PDO::FETCH_KEY_PAIR);
    $series = [];
    $new = $newBefore = 0;
    for ($i = 1 - $days; $i <= 0; $i++) {
        $day = quest_day($i);
        $series[] = ['day' => $day, 'visits' => (int)($visits[$day] ?? 0), 'registrations' => $joined[$day] ?? 0];
        $new += $joined[$day] ?? 0;
        $newBefore += $joined[quest_day($i - $days)] ?? 0;
    }
    $status = quest_run('SELECT status, COUNT(*) FROM quest_users GROUP BY status')->fetchAll(PDO::FETCH_KEY_PAIR);
    $since = quest_run('SELECT MIN(day) FROM quest_views')->fetchColumn() ?: null;
    $recent = [];
    foreach (quest_run('SELECT name, email, company, job_role, status, created_at FROM quest_users ORDER BY created_at DESC, id DESC LIMIT 10') as $r)
        $recent[] = ['day' => $local($r['created_at'])] + $r;

    return [
        'days' => $days,
        'since' => $since,
        'traffic' => $traffic($from, quest_day(1)),
        // Only a full earlier period is a fair comparison.
        'trafficBefore' => $since !== null && $since <= $before ? $traffic($before, $from) : null,
        'series' => $series,
        'pages' => quest_run('SELECT page name, COUNT(*) count FROM quest_views WHERE day >= ? GROUP BY page ORDER BY count DESC, page LIMIT 10', [$from])->fetchAll(),
        'sources' => quest_run('SELECT source name, COUNT(*) count FROM quest_views WHERE day >= ? AND new_visit = 1 GROUP BY source ORDER BY count DESC, source LIMIT 8', [$from])->fetchAll(),
        'devices' => quest_run('SELECT device name, COUNT(*) count FROM quest_views WHERE day >= ? AND new_visit = 1 GROUP BY device ORDER BY count DESC', [$from])->fetchAll(),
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
