<?php

/**
 * @file
 * Contract and E2E tests only: `drush php:script failed.php -- <ticket uuid or identifier> <none|lines|line> <minutes>`
 * gives the ticket a run that failed so many minutes ago, with a made-up error log: none, about 1 MB in
 * lines with color codes, or one line of 100,000 characters without a space. Prints the run's uuid.
 */

[$id, $what, $ago] = $extra + [NULL, 'none', 1];
$etm = \Drupal::entityTypeManager();
$ticket = reset($etm->getStorage('bb_ticket')->loadByProperties([preg_match('/^[0-9a-f-]{36}$/', $id) ? 'uuid' : 'identifier' => $id])) ?: throw new \RuntimeException("No ticket $id.");
$end = \Drupal::time()->getRequestTime() - 60 * (int) $ago;
$run = $etm->getStorage('bb_run')->create([
  $etm->getDefinition('bb_run')->getKey('bundle') => 'ticket',
  'ticket_id' => $ticket->id(),
  'state' => 'failed',
  'agent' => 'claude',
  'started_at' => $end - 30,
  'closed' => TRUE,
  'closed_date' => $end,
]);
$run->save();
$text = match ($what) {
  'none' => '',
  'lines' => implode('', array_map(fn ($n) => "\e[31mmade-up line $n\e[0m " . str_repeat('.', 80) . "\r\n", range(1, 10000))),
  'line' => str_repeat('0123456789', 10000),
};
if ($text !== '') {
  $file = \Drupal::service(\Drupal\bb_core\RunLog\RunLogStore::class)->write($run, $text, 'error_log');
  $run->set('error_log_file', $file)->set('error_log_bytes', strlen($text))->save();
}
print $run->uuid();
