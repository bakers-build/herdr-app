<?php

/**
 * @file
 * Contract and E2E tests only: `drush php:script delete.php -- <ticket uuid or identifier>` deletes the
 * ticket, which no bakers tool does.
 */

$storage = \Drupal::entityTypeManager()->getStorage('bb_ticket');
$ids = $storage->getQuery()->accessCheck(FALSE);
$ids = $ids->condition($ids->orConditionGroup()->condition('uuid', $extra[0])->condition('identifier', $extra[0]))->execute();
if (count($ids) !== 1) {
  throw new \RuntimeException("No ticket $extra[0].");
}
$storage->delete($storage->loadMultiple($ids));
print "deleted\n";
