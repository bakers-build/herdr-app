<?php

/**
 * @file
 * E2E tests and screenshots only: what a runner does to the runs the user sees. The seed's runners were last seen
 * long ago, so its active runs are on none that is online.
 *   drush php:script active-runs.php -- online <runner>            was seen now; prints its active runs of
 *                                                                  tickets, each as id, uuid, ticket and start
 *   drush php:script active-runs.php -- offline <runner>           was seen long ago, as in the seed
 *   drush php:script active-runs.php -- start <runner> <ticket>    a run of the ticket; prints it likewise
 *   drush php:script active-runs.php -- end <run uuid>             it is done
 *   drush php:script active-runs.php -- drop <run uuid>            it never was
 *   drush php:script active-runs.php -- thread <title>             a running thread beside the one of threads.php;
 *                                                                  prints its uuid
 *   drush php:script active-runs.php -- drop-thread <thread uuid>  it never was, nor its run
 */

[$what, $which, $identifier] = [$extra[0] ?? '', $extra[1] ?? '', $extra[2] ?? ''];
$etm = \Drupal::entityTypeManager();
$one = function (string $type, array $by) use ($etm) {
  $found = $etm->getStorage($type)->loadByProperties($by);
  return reset($found) ?: throw new \RuntimeException("No $type with " . json_encode($by));
};
$tell = fn ($run) => print implode(' ', [$run->id(), $run->uuid(), $run->get('ticket_id')->entity->get('identifier')->value, $run->get('started_at')->value]) . "\n";
$now = \Drupal::time()->getRequestTime();
$runs = $etm->getStorage('bb_run');

switch ($what) {
  case 'online':
  case 'offline':
    $runner = $one('bb_conductor', ['label' => $which]);
    $runner->set('status', 'online')->set('last_seen', $what === 'online' ? $now : 1781278580)->save();
    $active = ['type' => 'ticket', 'conductor_id' => $runner->id(), 'state' => ['claimed', 'running']];
    array_map($tell, $what === 'online' ? $runs->loadByProperties($active) : []);
    break;

  case 'start':
    $run = $runs->create([
      'type' => 'ticket',
      'ticket_id' => $one('bb_ticket', ['identifier' => $identifier])->id(),
      'conductor_id' => $one('bb_conductor', ['label' => $which])->id(),
      'state' => 'running',
      'started_at' => $now,
      'claim_expires_at' => $now + 3600,
    ]);
    $run->save();
    $tell($run);
    break;

  case 'end':
    $one('bb_run', ['uuid' => $which])->set('state', 'done')->set('closed', TRUE)->set('closed_date', $now)->save();
    break;

  case 'drop':
    $one('bb_run', ['uuid' => $which])->delete();
    break;

  case 'thread':
    $beside = $one('bb_thread', ['title' => 'Contract thread']);
    $thread = $etm->getStorage('bb_thread')->create([
      'type' => 'bb_thread',
      'uid' => $beside->getOwnerId(),
      'title' => $which,
      'project_id' => $beside->get('project_id')->target_id,
      'conductor_id' => $beside->get('conductor_id')->target_id,
      'state' => 'running',
    ]);
    $thread->save();
    $runs->create([
      'type' => 'thread',
      'uid' => $beside->getOwnerId(),
      'thread_id' => $thread->id(),
      'conductor_id' => $beside->get('conductor_id')->target_id,
      'state' => 'running',
      'executor' => 'herdr-core',
      'runtime' => 'host',
      'started_at' => $now,
      'claim_expires_at' => $now + 3600,
    ])->save();
    print $thread->uuid() . "\n";
    break;

  case 'drop-thread':
    $thread = $one('bb_thread', ['uuid' => $which]);
    $runs->delete($runs->loadByProperties(['thread_id' => $thread->id()]));
    $thread->delete();
    break;

  default:
    throw new \RuntimeException("Unknown: $what");
}
