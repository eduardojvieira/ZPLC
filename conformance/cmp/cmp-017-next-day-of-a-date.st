PROGRAM NextDay
VAR
  leap : DATE := D#2024-02-28;
  last : DATE := D#2038-01-19;
  old : DATE := D#1969-12-31;
  day : DATE;
  leap_ok AT %QX0.0 : BOOL;
  last_ok AT %QX0.1 : BOOL;
  old_ok AT %QX0.2 : BOOL;
  back_ok AT %QX0.3 : BOOL;
END_VAR
  day := SEL(TRUE, leap, UDINT_TO_DINT(leap) + 86400);
  leap_ok := day = D#2024-02-29;
  day := SEL(TRUE, old, UDINT_TO_DINT(old) + 86400);
  old_ok := day = D#1970-01-01;
  day := SEL(TRUE, last, UDINT_TO_DINT(last) + 86400);
  last_ok := day = D#2038-01-20;
  day := SEL(TRUE, day, UDINT_TO_DINT(day) - 86400);
  back_ok := day = last;
END_PROGRAM
