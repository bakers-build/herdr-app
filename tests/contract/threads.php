<?php

/**
 * @file
 * Contract and E2E tests only: `drush php:script threads.php -- <project uuid> <user>` gives the
 * user's runner of the project the executor herdr-core, one on the user's own machine a checkout on
 * the computer of the test's window (tests/e2e/session.ts), creates the label agent:contract in the
 * project's workspace, and a running thread "Contract thread" on that runner with a run that tells
 * its executor and runtime. The user also gets such a runner in the seed's project "bakers.build
 * Platform", which has tickets and no thread. For the modal Spaces the user's runner
 * claim-capacity-online, on the one machine the user sees, gets a folder that exists everywhere, and the
 * ticket BB-142 an old ended run there and one in a VM on that machine's other runner. Prints the ids.
 */

[$uuid, $name] = [$extra[0] ?? throw new \RuntimeException('No project uuid.'), $extra[1] ?? 'fixture-agent'];
$etm = \Drupal::entityTypeManager();
$one = function (string $type, array $by) use ($etm) {
  $found = $etm->getStorage($type)->loadByProperties($by);
  return reset($found) ?: throw new \RuntimeException("No $type with " . json_encode($by));
};
// Refuses a field the server does not have, naming those it has.
$create = function (string $type, ?string $bundle, array $values) use ($etm) {
  $key = $etm->getDefinition($type)->getKey('bundle');
  if ($key && $bundle) {
    $values[$key] = $bundle;
  }
  $entity = $etm->getStorage($type)->create($values);
  foreach (array_keys($values) as $field) {
    if (!$entity->hasField($field)) {
      throw new \RuntimeException("$type has no field $field; it has: " . implode(',', array_keys($entity->getFields())));
    }
  }
  $entity->save();
  return $entity;
};

$project = $one('bb_project', ['uuid' => $uuid]);
$user = $one('user', ['name' => $name]);
\Drupal::service('account_switcher')->switchTo($user);

$runner = $one('bb_conductor', ['project_id' => $project->id(), 'owner_user_id' => $user->id()]);
$runner->set('executor', 'herdr-core')->save();

// The machine the window says to be: session.ts writes this host_key into its machine.config.js. The
// machine of the runner above belongs to another user, who alone sees it.
$here = $one('bb_machine', ['host_key' => 'claim-capacity-host', 'owner_user_id' => $user->id()]);
$one('bb_conductor', ['machine' => $here->id(), 'label' => 'claim-capacity-online'])
  ->set('workspace_root', '/tmp/herdr-checkout')
  ->save();

$other = $one('bb_project', ['uuid' => 'dbf00000-0000-4000-8000-000000000001']);
$create('bb_conductor', NULL, [
  'conductor_id' => 'bakers-e2e-platform',
  'label' => 'bakers-e2e-platform',
  'owner_user_id' => $user->id(),
  'project_id' => $other->id(),
  'machine' => $runner->get('machine')->target_id,
  'active' => TRUE,
  'executor' => 'herdr-core',
]);

$here = $one('bb_conductor', ['label' => 'claim-capacity-online']);
$here->set('workspace_root', '/tmp')->save();
$ticket = $one('bb_ticket', ['identifier' => 'BB-142']);
foreach (['host' => $here, 'microsandbox' => $one('bb_conductor', ['label' => 'claim-capacity-offline'])] as $runtime => $on) {
  $create('bb_run', 'ticket', [
    'ticket_id' => $ticket->id(),
    'conductor_id' => $on->id(),
    'state' => 'done',
    'runtime' => $runtime,
    'worktree_path' => '/tmp',
    'closed' => TRUE,
    'closed_date' => strtotime('2026-05-01T10:00:00Z'),
    'started_at' => strtotime('2026-05-01T09:00:00Z'),
  ]);
}

$workspace = $project->get('group_id')->entity->get('workspace_id')->target_id;
$label = $create('bb_term', 'label', ['name' => 'agent:contract', 'workspace_id' => $workspace]);
$thread = $create('bb_thread', 'bb_thread', [
  'title' => 'Contract thread',
  'project_id' => $project->id(),
  'conductor_id' => $runner->id(),
  'state' => 'running',
]);
$run = $create('bb_run', 'thread', [
  'thread_id' => $thread->id(),
  'conductor_id' => $runner->id(),
  'state' => 'running',
  'executor' => 'herdr-core',
  'runtime' => 'host',
]);
print 'runner=' . $runner->id() . ' label=' . $label->id() . ' thread=' . $thread->id() . ' run=' . $run->id() . "\n";
