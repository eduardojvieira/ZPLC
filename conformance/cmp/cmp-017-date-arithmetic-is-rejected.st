PROGRAM DateArithmetic
VAR
  day : DATE := D#2024-01-02;
  gap : TIME;
  late : BOOL;
END_VAR
  gap := day - D#2024-01-01;
  late := (day + T#90s) >= D#2024-01-03;
  day := day + 1;
END_PROGRAM
