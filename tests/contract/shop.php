<?php

/**
 * @file
 * Shots only: `drush php:script shop.php -- runs` builds the world the boards of design/redesign/ show,
 * for a user of its own, Pascal Glass, who sees nothing else: the workspace Acme Inc with the projects
 * acme-api, acme-shop and customer-portal-frontend. `-- threads` adds what the board "Projekt, Runs" does
 * not have yet: the executor of the user's runner in acme-shop, its threads, which before are another
 * person's, the conversation, and two ended threads. `-- states`, after it, gives three more tickets of acme-shop a run, one of them only
 * claimed. `-- done` ends every run of a ticket on the user's runner in acme-shop. `-- failed` gives SHOP-60 two runs that failed, the newest with a long error log. `-- labels` gives API-12 many and long labels. Prints the project and a ticket, or the main thread and the other running one. What the statistics count of this month is of this month also on its
 * first day.
 */

$step = $extra[0] ?? throw new \RuntimeException('No step: runs, threads, states, done, failed or labels.');
$etm = \Drupal::entityTypeManager();
$now = \Drupal::time()->getRequestTime();
$first = function (string $type, array $by) use ($etm) {
  $found = $etm->getStorage($type)->loadByProperties($by);
  return reset($found) ?: NULL;
};
$one = fn (string $type, array $by) => $first($type, $by) ?? throw new \RuntimeException("No $type with " . json_encode($by));
// Refuses a field the server does not have.
$create = function (string $type, array $values, ?string $bundle = NULL) use ($etm) {
  $key = $etm->getDefinition($type)->getKey('bundle');
  $entity = $etm->getStorage($type)->create(($key && $bundle ? [$key => $bundle] : []) + $values);
  foreach (array_keys($values) as $field) {
    $entity->hasField($field) || throw new \RuntimeException("$type has no field $field");
  }
  $entity->save();
  return $entity;
};
// An online runner stays online however long the shots take.
$seen = $now + 86400;

if ($step === 'threads') {
  \Drupal::service('account_switcher')->switchTo($one('user', ['name' => 'Pascal Glass']));
  $runner = $one('bb_conductor', ['conductor_id' => 'cw-macbook-acme-shop']);
  $runner->set('executor', 'herdr-core')->save();
  $project = $one('bb_project', ['name' => 'acme-shop']);
  $other = $one('bb_conductor', ['conductor_id' => 'mara-acme-shop']);
  foreach (['bb_thread', 'bb_run'] as $type) {
    foreach ($etm->getStorage($type)->loadByProperties(['conductor_id' => $other->id()]) as $entity) {
      $entity->set('conductor_id', $runner->id())->save();
    }
  }
  $other->delete();
  $thread = $create('bb_thread', [
    'title' => 'Main thread',
    'project_id' => $project->id(),
    'conductor_id' => $runner->id(),
    'state' => 'running',
    'created' => $now - 90000,
  ]);
  $create('bb_run', [
    'thread_id' => $thread->id(),
    'conductor_id' => $runner->id(),
    'state' => 'running',
    'executor' => 'herdr-core',
    'runtime' => 'host',
  ], 'thread');
  $ended = [
    ['Compare search engines', 'cancelled', 172800, NULL],
    ['Upgrade the image library', 'failed', 259200, 'The worktree could not be created: the branch is checked out elsewhere.'],
  ];
  foreach ($ended as [$title, $state, $ago, $reason]) {
    $old = $create('bb_thread', [
      'title' => $title,
      'project_id' => $project->id(),
      'conductor_id' => $runner->id(),
      'state' => 'ended',
      'created' => $now - $ago,
    ]);
    $run = $create('bb_run', [
      'thread_id' => $old->id(),
      'conductor_id' => $runner->id(),
      'state' => $state,
      'executor' => 'herdr-core',
      'runtime' => 'host',
      'closed' => TRUE,
    ], 'thread');
    if ($reason) {
      $file = \Drupal::service(\Drupal\bb_core\RunLog\RunLogStore::class)->write($run, "Error: $reason\n", 'error_log');
      $run->set('error_log_file', $file)->set('error_log_bytes', strlen("Error: $reason\n"))->save();
    }
  }
  $build = $one('bb_thread', ['title' => 'Fix the build']);
  print json_encode(['thread' => $thread->uuid(), 'build' => $build->uuid()]) . "\n";
  return;
}

if ($step === 'states') {
  \Drupal::service('account_switcher')->switchTo($one('user', ['name' => 'Pascal Glass']));
  $runner = $one('bb_conductor', ['conductor_id' => 'cw-macbook-acme-shop']);
  $project = $one('bb_project', ['name' => 'acme-shop']);
  $runs = [];
  foreach ([57 => 'running', 58 => 'claimed', 59 => 'running'] as $number => $state) {
    $ticket = $one('bb_ticket', ['project_id' => $project->id(), 'number' => $number]);
    $runs["SHOP-$number"] = $create('bb_run', [
      'ticket_id' => $ticket->id(),
      'conductor_id' => $runner->id(),
      'state' => $state,
      'state_at_start' => $ticket->get('state')->value,
      'agent' => 'claude',
      'started_at' => $now - 300,
      'created' => $now - 300,
      'claim_expires_at' => $seen,
      'runtime' => 'host',
    ], 'ticket')->uuid();
  }
  print json_encode($runs) . "\n";
  return;
}

if ($step === 'failed') {
  \Drupal::service('account_switcher')->switchTo($one('user', ['name' => 'Pascal Glass']));
  $runner = $one('bb_conductor', ['conductor_id' => 'cw-macbook-acme-shop']);
  $project = $one('bb_project', ['name' => 'acme-shop']);
  $ticket = $one('bb_ticket', ['project_id' => $project->id(), 'number' => 60]);
  $steps = array_map(fn ($n) => "\e[2m[setup]\e[0m step $n of 340 done\r\n", range(1, 340));
  $log = implode('', $steps)
    . "\e[33mwarning:\e[0m the cache could not be restored from https://cache.acme.example/" . str_repeat('4f1c9a7be2d0', 24) . ".tar.gz\r\n\r\n"
    . "\e[31mError:\e[0m the search index could not be started\r\n"
    . "    at startIndex (/work/acme-shop/tools/search/start.ts:41:11)\r\n"
    . "    at setup (/work/acme-shop/tools/setup.ts:18:3)\r\n\r\n"
    . "The run ended before its agent began: exit code 1\r\n";
  foreach ([[7200, NULL], [900, $log]] as [$ago, $text]) {
    $run = $create('bb_run', [
      'ticket_id' => $ticket->id(),
      'conductor_id' => $runner->id(),
      'state' => 'failed',
      'state_at_start' => $ticket->get('state')->value,
      'agent' => 'claude',
      'started_at' => $now - $ago,
      'created' => $now - $ago,
      'closed' => TRUE,
      'closed_date' => $now - $ago + 95,
      'runtime' => 'host',
    ], 'ticket');
    if ($text) {
      $file = \Drupal::service(\Drupal\bb_core\RunLog\RunLogStore::class)->write($run, $text, 'error_log');
      $run->set('error_log_file', $file)->set('error_log_bytes', strlen($text))->save();
    }
  }
  print json_encode(['run' => $run->uuid()]) . "\n";
  return;
}

if ($step === 'labels') {
  \Drupal::service('account_switcher')->switchTo($one('user', ['name' => 'Pascal Glass']));
  $workspace = $one('bb_workspace', ['slug' => 'acme-inc']);
  $labels = [];
  foreach (['accessibility', 'backward-compatible-response', 'customer-request', 'documentation', 'mobile', 'needs-a-decision-by-the-product-team', 'performance', 'quick-win'] as $name) {
    $labels[$name] = $create('bb_term', ['name' => $name, 'workspace_id' => $workspace->id()], 'label');
  }
  $project = $one('bb_project', ['name' => 'acme-api']);
  $ticket = $one('bb_ticket', ['project_id' => $project->id(), 'number' => 12]);
  $ticket->set('labels', array_map(fn ($label) => $label->id(), array_values($labels)))->save();
  print json_encode(['ticket' => $ticket->uuid()]) . "\n";
  return;
}

if ($step === 'done') {
  $me = $one('user', ['name' => 'Pascal Glass']);
  $mine = $etm->getStorage('bb_conductor')->getQuery()->accessCheck(FALSE)->condition('owner_user_id', $me->id())->execute();
  $active = ['type' => 'ticket', 'conductor_id' => $mine, 'state' => ['claimed', 'running']];
  $ended = [];
  foreach ($etm->getStorage('bb_run')->loadByProperties($active) as $run) {
    $run->set('state', 'done')->set('closed', TRUE)->set('closed_date', $now)->save();
    $ended[$run->id()] = $run->uuid();
  }
  print json_encode($ended) . "\n";
  return;
}

$month = (new \DateTimeImmutable('first day of this month 00:00', new \DateTimeZone('UTC')))->getTimestamp();
$past = $month - 20 * 86400;
$this_month = fn (int $ago) => max($month, $now - $ago);

$user = fn (string $name) => $create('user', [
  'name' => $name,
  'mail' => strtolower(str_replace(' ', '.', $name)) . '@acme.example',
  'status' => 1,
]);
[$me, $mara, $agent] = array_map($user, ['Pascal Glass', 'Mara Lind', 'Claude Code']);

$workspace = $create('bb_workspace', ['name' => 'Acme Inc', 'slug' => 'acme-inc', 'owner_user_id' => $me->id()]);
$team = $create('bb_team', ['name' => 'Shop', 'workspace_id' => $workspace->id(), 'owner_user_id' => $me->id()]);
foreach (['bb_workspace' => $workspace, 'bb_team' => $team] as $type => $in) {
  foreach ([$me, $mara, $agent] as $member) {
    $by = ['entity_type' => $type, 'entity_id' => $in->id(), 'uid' => $member->id()];
    $first('og_membership', $by) ?? $create('og_membership', $by + ['entity_bundle' => $type, 'state' => 'active'], 'default');
  }
}
\Drupal::service('account_switcher')->switchTo($me);

$group = $create('bb_group', ['name' => 'Acme Inc', 'workspace_id' => $workspace->id(), 'owner_user_id' => $me->id()]);
$term = function (string $bundle, string $name) use ($first, $create, $workspace) {
  $by = ['name' => $name, 'workspace_id' => $workspace->id()];
  return ($first('bb_term', $by + ['vid' => $bundle]) ?? $create('bb_term', $by, $bundle))->id();
};
foreach (['checkout', 'mail', 'product', 'ready-to-test', 'search'] as $name) {
  $term('label', $name);
}

$project = fn (string $name, string $key, array $more = []) => $create('bb_project', $more + [
  'name' => $name,
  'key' => $key,
  'group_id' => $group->id(),
  'owner_user_id' => $me->id(),
  'teams' => [$team->id()],
]);
$shop = $project('acme-shop', 'SHOP', [
  'description' => 'The shop of acme: catalogue, cart and checkout.',
  'repository' => 'git@git.example:acme/shop.git',
]);
$api = $project('acme-api', 'API');
$portal = $project('customer-portal-frontend', 'PORTAL');
foreach ([['live', 'production', 'main', 'https://shop.example'], ['stage', 'staging', 'next', 'https://stage.shop.example']] as [$name, $tier, $branch, $url]) {
  $create('bb_environment', ['name' => $name, 'tier' => $tier, 'branch' => $branch, 'base_url' => $url, 'project_id' => $shop->id()]);
}

// This computer, as the test's window says to be (tests/e2e/session.ts), and another one.
$machine = fn (string $name, string $host, $owner, string $status) => $create('bb_machine', [
  'name' => $name,
  'host_key' => $host,
  'owner_user_id' => $owner->id(),
  'runner_status' => $status,
]);
$runner = fn (string $name, $machine, $project, $owner, array $more = []) => $create('bb_conductor', $more + [
  'conductor_id' => "$name-" . $project->label(),
  'label' => "$name · " . $project->label(),
  'owner_user_id' => $owner->id(),
  'project_id' => $project->id(),
  'machine' => $machine->id(),
  'active' => TRUE,
  'status' => 'online',
  'last_seen' => $seen,
]);
$macbook = $machine('cw-macbook', 'claim-capacity-host', $me, 'online');
$framework = $machine('cw-framework', 'cw-framework', $me, 'offline');
$mine = $runner('cw-macbook', $macbook, $shop, $me, ['workspace_root' => '/work/acme-shop', 'executor' => 'tmux']);
$runner('cw-framework', $framework, $shop, $me, [
  'workspace_root' => '/projects/acme-shop',
  'status' => 'offline',
  'last_seen' => $now - 90000,
]);
$maras = $machine('mara', 'mara', $mara, 'online');
$theirs = $runner('mara', $maras, $portal, $mara);
$other = $runner('mara', $maras, $shop, $mara);

$ticket = function ($project, int $number, string $title, string $state, array $more = []) use ($create, $term, $me, $now) {
  $closed = $more['closed_date'] ?? NULL;
  unset($more['closed_date']);
  foreach (['ticket_type' => 'type', 'recipe' => 'recipe'] as $field => $bundle) {
    if (isset($more[$field])) {
      $more[$field] = $term($bundle, $more[$field]);
    }
  }
  $labels = array_map(fn ($name) => $term('label', $name), $more['labels'] ?? []);
  $ticket = $create('bb_ticket', ['labels' => $labels] + $more + [
    'project_id' => $project->id(),
    'number' => $number,
    'workflow' => 'bb_work',
    'title' => $title,
    'owner_user_id' => $me->id(),
    'created' => $now - 86400,
  ]);
  $ticket->set('state', $state);
  if ($closed) {
    $ticket->markClosed($closed);
  }
  $ticket->save();
  return $ticket;
};
$run = fn ($ticket, $runner, int $ago, array $more = []) => $create('bb_run', $more + [
  'ticket_id' => $ticket->id(),
  'conductor_id' => $runner->id(),
  'state' => 'running',
  'state_at_start' => $ticket->get('state')->value,
  'agent' => 'claude',
  'started_at' => $now - $ago,
  'created' => $now - $ago,
  'claim_expires_at' => $seen,
  'runtime' => 'host',
], 'ticket');

$epics = [];
foreach ([
  33 => "Mails in the customer's language",
  40 => 'Checkout without an account',
  52 => 'Find products faster',
] as $number => $title) {
  $epics[$number] = $ticket($shop, $number, $title, 'working', ['ticket_type' => 'epic', 'created' => $past]);
}

// What is done: epic => the numbers of its closed tickets. Those from 53 on are also of this month.
$ratings = [5, 4, 4, 4, 5, 4];
$n = 0;
$finished = [];
foreach ([33 => [34, 35, 36], 40 => [42, 43, 44, 45, 46], 52 => [47, 53, 54, 55]] as $epic => $numbers) {
  foreach ($numbers as $number) {
    $done = $finished[$number] = $ticket($shop, $number, "Part $number", 'done', [
      'ticket_type' => 'feature',
      'parent_id' => $epics[$epic]->id(),
      'created' => $number >= 53 ? $this_month(8 * 86400) : $past,
      'closed_date' => $this_month(86400),
      'metrics' => $n % 2 ? [] : [['name' => 'job_rating.score', 'value' => $ratings[$n / 2]]],
    ]);
    // 15 runs, and two more that are live: 17 of 12 closed tickets.
    foreach (range(0, $n < 3 ? 1 : 0) as $_) {
      $run($done, $mine, 0, [
        'created' => $this_month(2 * 86400),
        'started_at' => $this_month(2 * 86400),
        'state' => 'done',
        'closed' => TRUE,
        'closed_date' => $this_month(86400),
      ]);
    }
    $n++;
  }
}

// The newest first, as the boards have them: 57, 60, 56, 41, 58, 59.
$new = ['created' => $this_month(3 * 86400)];
$created = fn (int $number) => ['created' => $new['created'] + 60 * (6 - array_search($number, [57, 60, 56, 41, 58, 59]))] + $new;
$checkout = $ticket($shop, 41, 'Checkout fails with an empty cart', 'working', $created(41) + [
  'description' => "Placing an order with an empty cart returns a 500 instead of a friendly page. Reported by support three times this week.\n\n**Acceptance**\n\n- An empty cart never reaches the checkout controller.\n- The customer sees a page, not an error.",
  'ticket_type' => 'bug',
  'recipe' => 'matt',
  'labels' => ['checkout', 'ready-to-test'],
  'assignee_user_id' => $me->id(),
  'reviewers' => [$mara->id()],
  'priority' => 2,
  'time_estimate' => 8 * 3600,
  'parent_id' => $epics[40]->id(),
  'conductor_id' => $mine->id(),
  'branch_name' => 'shop-41-checkout-empty-cart',
  'base_branch' => 'main',
  'links' => [
    ['uri' => 'https://git.example/acme/shop/-/merge_requests/91', 'title' => 'MR !91'],
    ['uri' => 'https://shop-41.preview.shop.example', 'title' => 'Preview'],
  ],
]);
$delivery = $ticket($shop, 56, 'Show delivery date on the product page', 'plan', $created(56) + [
  'ticket_type' => 'feature',
  'parent_id' => $epics[52]->id(),
  'labels' => ['product'],
  'conductor_id' => $mine->id(),
]);
$ticket($shop, 57, 'Filter the catalogue by size and colour', 'qualification', $created(57) + [
  'ticket_type' => 'feature', 'labels' => ['search'],
]);
$ticket($shop, 58, 'Order confirmation mail shows the wrong tax rate', 'working', $created(58) + [
  'ticket_type' => 'bug', 'labels' => ['mail'], 'parent_id' => $epics[33]->id(),
]);
$cart = $ticket($shop, 59, 'Remember the cart for signed-in customers', 'review', $created(59) + [
  'ticket_type' => 'feature', 'labels' => ['checkout'], 'parent_id' => $epics[40]->id(),
]);
$ticket($shop, 60, 'Slow search with more than 10,000 products', 'qualification', $created(60) + [
  'ticket_type' => 'bug', 'labels' => ['search'], 'parent_id' => $epics[52]->id(),
]);
// SHOP-41 is blocked by an open ticket and a done one, and blocks another.
$checkout->set('blocked_by', [$delivery->id(), $finished[42]->id()])->save();
$cart->set('blocked_by', [$checkout->id()])->save();
$ticket($api, 12, 'Return delivery dates in the product resource', 'plan', ['ticket_type' => 'feature']);
foreach (range(1, 12) as $number) {
  $open = $ticket($portal, $number, "Part $number of the portal", $number > 3 ? 'plan' : 'working', ['ticket_type' => 'feature']);
  if ($number <= 3) {
    $run($open, $theirs, 3600);
  }
}
$run($checkout, $mine, 35 * 60);
$run($delivery, $mine, 12 * 60);

// The list of epics begins with the one changed last.
foreach ([33 => 120, 52 => 60, 40 => 0] as $number => $ago) {
  $epics[$number]->set('changed', $now - $ago)->save();
}

$minutes = [
  'qualification' => [$agent, 120, 'Reproduced: POST /checkout with the id of an empty cart returns 500 from CheckoutController::total().'],
  'acceptance' => [$agent, 95, "- An empty cart never reaches the checkout controller.\n- The customer sees a page, not an error."],
  'plan' => [$agent, 80, "1. Guard the route with an empty-cart check.\n2. Show the empty-cart page.\n3. Cover both paths with a test."],
  'comment' => [$me, 65, 'Agreed, fix it in the checkout controller, not in the cart.'],
  'testing_instruction' => [$agent, 40, "1. Open the shop and empty the cart.\n2. Go to `/checkout`.\n3. The empty-cart page shows, not an error."],
  'question' => [$agent, 35, 'Should an empty cart redirect to the shop home, or show the empty-cart page with suggestions?'],
];
$comment = fn ($ticket, string $type, $author, int $ago, string $body) => $create('bb_comment', [
  'ticket_id' => $ticket->id(),
  'author' => $author->id(),
  'type' => $type,
  'body' => ['value' => $body, 'format' => 'plain_text'],
  'created' => $now - $ago * 60,
], 'bb_comment');
foreach ($minutes as $type => [$author, $ago, $body]) {
  $comment($checkout, $type, $author, $ago, $body);
}
$comment($cart, 'summary', $agent, 25, 'The cart of a signed-in customer is kept for 30 days.');

foreach ([['Try the new search index', 'new', 10800], ['Fix the build', 'running', 7200]] as [$title, $state, $ago]) {
  $thread = $create('bb_thread', [
    'title' => $title,
    'project_id' => $shop->id(),
    'conductor_id' => $other->id(),
    'state' => $state,
    'created' => $now - $ago,
  ]);
  if ($state === 'running') {
    $create('bb_run', [
      'thread_id' => $thread->id(),
      'conductor_id' => $other->id(),
      'state' => 'running',
      'executor' => 'herdr-core',
      'runtime' => 'host',
      'started_at' => $now - 7200,
    ], 'thread');
  }
}
print json_encode(['project' => $shop->uuid(), 'ticket' => $checkout->uuid()]) . "\n";
