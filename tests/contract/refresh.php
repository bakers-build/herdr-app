<?php

/**
 * @file
 * Contract and E2E tests only: `drush php:script refresh.php` gives the claimed and running runs
 * that have a lease an hour from now, as the server's seed-test-world.sh does. The prepared server
 * (tests/server/prepare.ts) may be older than that hour.
 */

$storage = \Drupal::entityTypeManager()->getStorage('bb_run');
$ids = $storage->getQuery()->accessCheck(FALSE)
  ->condition('state', ['claimed', 'running'], 'IN')
  ->exists('claim_expires_at')
  ->execute();
$until = \Drupal::time()->getRequestTime() + 3600;
foreach ($storage->loadMultiple($ids) as $run) {
  $run->set('claim_expires_at', $until)->save();
}
print count($ids) . "\n";
