PROGRAM StringEquality
VAR
  a : STRING[20] := 'ABC';
  same : STRING[20] := 'ABC';
  other : STRING[20] := 'ABD';
  prefix : STRING[20] := 'AB';
  empty : STRING[20] := '';
  small : STRING[5] := 'ABC';
  eqSame AT %QX0.0 : BOOL;
  neSame AT %QX0.1 : BOOL;
  eqOther AT %QX0.2 : BOOL;
  neOther AT %QX0.3 : BOOL;
  eqPrefix AT %QX0.4 : BOOL;
  nePrefix AT %QX0.5 : BOOL;
  eqEmpty AT %QX0.6 : BOOL;
  neEmpty AT %QX0.7 : BOOL;
  eqVsEmpty AT %QX1.0 : BOOL;
  neVsEmpty AT %QX1.1 : BOOL;
  eqSizes AT %QX1.2 : BOOL;
  neSizes AT %QX1.3 : BOOL;
  eqLiteral AT %QX1.4 : BOOL;
  neLiteral AT %QX1.5 : BOOL;
END_VAR
  eqSame := a = same;
  neSame := a <> same;
  eqOther := a = other;
  neOther := a <> other;
  eqPrefix := a = prefix;
  nePrefix := a <> prefix;
  eqEmpty := empty = '';
  neEmpty := empty <> '';
  eqVsEmpty := a = empty;
  neVsEmpty := a <> empty;
  eqSizes := a = small;
  neSizes := a <> small;
  eqLiteral := a = 'ABC';
  neLiteral := a <> 'ABC';
END_PROGRAM
