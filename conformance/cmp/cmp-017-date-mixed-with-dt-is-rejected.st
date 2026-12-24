PROGRAM DateMixed
VAR
  day : DATE := D#2024-01-02;
  moment : DT := DT#2024-01-01-00:00:00;
  later : BOOL;
END_VAR
  later := day > moment;
  moment := MAX(day, moment);
END_PROGRAM
