<?php

/**
 * @file
 * Contract test only: `drush php:script expired.php -- <project uuid> <ticket uuid to leave alone>`
 * gives an open ticket of the project that has no run one that is expired and not closed, as the
 * server leaves a run whose lease ran out. Not in the prepared server: the screenshots and the window
 * tests count its runs. Prints the ticket's uuid.
 */

[$project, $taken] = [$extra[0] ?? throw new \RuntimeException('No project uuid.'), $extra[1] ?? ''];
$etm = \Drupal::entityTypeManager();
$runs = $etm->getStorage('bb_run');
$found = reset($etm->getStorage('bb_project')->loadByProperties(['uuid' => $project]));
$tickets = $etm->getStorage('bb_ticket')->loadByProperties(['project_id' => $found->id(), 'closed' => 0]);
foreach ($tickets as $ticket) {
  $has = $runs->getQuery()->accessCheck(FALSE)->condition('ticket_id', $ticket->id())->range(0, 1)->execute();
  if ($has || $ticket->uuid() === $taken) {
    continue;
  }
  $run = $runs->create([
    $etm->getDefinition('bb_run')->getKey('bundle') => 'ticket',
    'ticket_id' => $ticket->id(),
    'state' => 'expired',
    'started_at' => \Drupal::time()->getRequestTime() - 3600,
    'closed' => FALSE,
  ]);
  $run->save();
  $run = $runs->loadUnchanged($run->id());
  if ($run->get('state')->value !== 'expired' || $run->get('closed')->value) {
    throw new \RuntimeException('The server did not keep the run expired and open.');
  }
  print $ticket->uuid();
  return;
}
throw new \RuntimeException('No open ticket without a run.');
