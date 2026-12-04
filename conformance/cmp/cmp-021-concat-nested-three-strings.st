PROGRAM NestedConcat
VAR
  a : STRING[10] := 'AB';
  b : STRING[10] := 'CD';
  c : STRING[10] := 'EF';
  r : STRING[40];
  total AT %QW0 : INT;
  isJoined AT %QX2.0 : BOOL;
  keptA AT %QX2.1 : BOOL;
END_VAR
  r := CONCAT(CONCAT(a, b), c);
  total := LEN(r);
  isJoined := EQ_STRING(r, 'ABCDEF');
  keptA := EQ_STRING(a, 'AB');
END_PROGRAM
