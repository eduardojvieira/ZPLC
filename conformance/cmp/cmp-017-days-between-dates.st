PROGRAM DaysBetween
VAR
  march : DATE := D#2024-03-01;
  january : DATE := D#2024-01-01;
  late : DATE := D#2040-01-01;
  early : DATE := D#2037-01-01;
  days AT %QD0 : DINT;
  back AT %QD1 : DINT;
  across AT %QD2 : DINT;
END_VAR
  days := (UDINT_TO_DINT(march) - UDINT_TO_DINT(january)) / 86400;
  back := (UDINT_TO_DINT(january) - UDINT_TO_DINT(march)) / 86400;
  across := (UDINT_TO_DINT(late) - UDINT_TO_DINT(early)) / 86400;
END_PROGRAM
