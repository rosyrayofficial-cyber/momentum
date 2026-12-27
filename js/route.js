// The climb: one curve from the gate at the foot of the mountain to the temple door, in the same
// 900 by 1200 units the pictures are drawn in. tools/art.py carves the stairs along it, and
// mountain.js draws the ribbon on it, so the two always line up.
export const WIDTH = 900;
export const HEIGHT = 1200;
export const ROUTE = 'M250 1100 C420 1100 662 1066 645 988 C630 926 335 932 332 856 '
  + 'C330 792 590 806 592 737 C594 676 372 682 372 622 C372 566 545 574 542 520 '
  + 'C540 476 452 470 454 432 C455 408 480 408 481 392';
export const TEMPLE = { x: 481, y: 300 };      // the light at the summit comes from here
